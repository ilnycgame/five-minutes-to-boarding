"""手機主畫面圖示：由 1024×1024 主圖產生各尺寸（Issue #6）
用法：
  python3 -I tools/make_app_icons.py --master original_assets/app_icon/icon_master_1024.png \
      [--maskable-master original_assets/app_icon/icon_maskable_master_1024.png] \
      [--out public] [--preview qa/app_icon/preview.png] [--bg "#A8D8EA"]

只做縮放、平鋪背景與預覽；不修改主視覺。
- apple-touch-icon.png 180、icon-192.png、icon-512.png：由主圖縮小，透明處以背景色填滿（輸出不透明）。
- icon-maskable-512.png：
  - 有 --maskable-master 就直接縮放（建議：美術以大留白構圖另外繪製）。
  - 沒有時，把主圖縮小（--maskable-scale，預設 0.8）置中，外圍用主圖邊緣的顏色延伸並羽化接縫；
    縮放比例要讓塔台與飛機的輪廓落在中央 80% 圓形（半徑 40%）內。可用 --write-maskable-master 保存 1024 版本供追溯。
- 預覽圖：主圖＋66% 安全區、iOS 圓角模擬、Android 圓形與方圓遮罩模擬、64／48 px 縮圖（淺色與深色桌布）。
"""
import argparse, sys
from PIL import Image, ImageDraw, ImageFont, ImageOps

def hex_rgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def load_square(path, bg):
    im = Image.open(path)
    if im.width != im.height:
        sys.exit(f'錯誤：{path} 不是正方形（{im.width}×{im.height}）')
    if im.width < 1024:
        sys.exit(f'錯誤：{path} 小於 1024×1024（{im.width}），請提供 1024 以上的主圖，不要放大小圖')
    im = im.convert('RGBA')
    flat = Image.new('RGBA', im.size, bg + (255,)); flat.alpha_composite(im)
    transparent = sum(im.getchannel('A').histogram()[:255])
    return flat.convert('RGB'), transparent

def edge_color(im):
    w, h = im.size; px = []
    for x in range(0, w, 8): px += [im.getpixel((x, 0)), im.getpixel((x, h - 1))]
    for y in range(0, h, 8): px += [im.getpixel((0, y)), im.getpixel((w - 1, y))]
    px.sort(key=lambda c: sum(c)); return px[len(px) // 2]

def rounded_mask(size, radius_ratio):
    m = Image.new('L', (size, size), 0); r = int(size * radius_ratio)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], r, fill=255); return m

def circle_mask(size, ratio=1.0):
    m = Image.new('L', (size, size), 0); d = size * ratio; o = (size - d) / 2
    ImageDraw.Draw(m).ellipse([o, o, o + d, o + d], fill=255); return m

def masked(im, mask, wall):
    out = Image.new('RGB', im.size, wall); out.paste(im, (0, 0), mask); return out

def font(sz):
    import subprocess
    try:
        path = subprocess.run(['fc-match', '-f', '%{file}', 'Noto Sans CJK TC'], capture_output=True, text=True).stdout.strip()
        if path: return ImageFont.truetype(path, sz)
    except (OSError, FileNotFoundError): pass
    for f in ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc']:
        try: return ImageFont.truetype(f, sz)
        except OSError: pass
    return ImageFont.load_default()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--master', required=True)
    ap.add_argument('--maskable-master')
    ap.add_argument('--out', default='public')
    ap.add_argument('--preview')
    ap.add_argument('--bg', default='#A8D8EA')
    ap.add_argument('--maskable-scale', type=float, default=0.8)
    ap.add_argument('--write-maskable-master')
    a = ap.parse_args()
    bg = hex_rgb(a.bg)
    master, tr = load_square(a.master, bg)
    import os as _os; sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
    from prepare_icon_master import dark_corner_pixels
    dk = dark_corner_pixels(master)
    if dk: sys.exit(f'錯誤：主圖四角有 {dk} 個深色像素，可能預先裁了圓角或有黑角／灰邊。請先用 tools/prepare_icon_master.py 裁切，或請美術提供完整方形背景。')
    if tr: print(f'注意：主圖有 {tr} 個非完全不透明像素，已用背景色 {a.bg} 填滿')
    outs = {}
    for name, size in [('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
        outs[name] = master.resize((size, size), Image.LANCZOS)
    if a.maskable_master:
        mm, tr2 = load_square(a.maskable_master, bg)
        if tr2: print(f'注意：maskable 主圖有 {tr2} 個非完全不透明像素，已用背景色填滿')
        outs['icon-maskable-512.png'] = mm.resize((512, 512), Image.LANCZOS)
        mask_note = '使用專用 maskable 主圖'
    else:
        fill = edge_color(master)
        S = 1024; k = a.maskable_scale; n = round(S * k); o = (S - n) // 2
        canvas = Image.new('RGB', (S, S), fill)
        inner = master.resize((n, n), Image.LANCZOS)
        feather = max(2, round(n * 0.03))  # 羽化接縫，避免天空漸層與填色之間出現硬邊
        fmask = Image.new('L', (n, n), 0); ImageDraw.Draw(fmask).rectangle([feather, feather, n - 1 - feather, n - 1 - feather], fill=255)
        from PIL import ImageFilter
        fmask = fmask.filter(ImageFilter.GaussianBlur(feather / 2))
        canvas.paste(inner, (o, o), fmask)
        if a.write_maskable_master: canvas.save(a.write_maskable_master, optimize=True); print(f'已保存 maskable 主圖 {a.write_maskable_master}')
        outs['icon-maskable-512.png'] = canvas.resize((512, 512), Image.LANCZOS)
        mask_note = f'由主圖縮到 {round(k * 100)}% 置中、邊緣色 {"#%02X%02X%02X" % fill} 延伸並羽化接縫，需目視確認'
    for name, im in outs.items():
        im.save(f'{a.out}/{name}', optimize=True)
        print(f'已輸出 {a.out}/{name}（{im.width}×{im.height}，不透明 RGB）')
    print(f'maskable：{mask_note}')

    if a.preview:
        W, H = 1560, 820; sheet = Image.new('RGB', (W, H), (250, 247, 243)); d = ImageDraw.Draw(sheet); f = font(22); fs = font(18)
        big = master.resize((420, 420), Image.LANCZOS).copy(); bd = ImageDraw.Draw(big)
        o = 420 * 0.17; bd.ellipse([o, o, 420 - o, 420 - o], outline=(224, 86, 107), width=3)
        sheet.paste(big, (30, 70)); d.text((30, 30), '主圖（紅圈＝中央 66% 安全區）', fill=(69, 85, 108), font=f)
        x = 490
        d.text((x, 30), 'iOS 圓角 180', fill=(69, 85, 108), font=f)
        sheet.paste(masked(outs['apple-touch-icon.png'], rounded_mask(180, 0.2237), (250, 247, 243)), (x, 70))
        d.text((x + 250, 30), 'Android 圓形', fill=(69, 85, 108), font=f)
        mk = outs['icon-maskable-512.png'].resize((180, 180), Image.LANCZOS)
        sheet.paste(masked(mk, circle_mask(180), (250, 247, 243)), (x + 250, 70))
        d.text((x + 500, 30), 'Android 方圓', fill=(69, 85, 108), font=f)
        sheet.paste(masked(mk, rounded_mask(180, 0.3), (250, 247, 243)), (x + 500, 70))
        d.text((x + 750, 30), 'maskable＋80% 安全區', fill=(69, 85, 108), font=f)
        mk2 = mk.copy(); ImageDraw.Draw(mk2).ellipse([18, 18, 162, 162], outline=(224, 86, 107), width=2); sheet.paste(mk2, (x + 750, 70))
        for row, (wall, label) in enumerate([((236, 242, 248), '淺色桌布'), ((40, 44, 58), '深色桌布')]):
            y = 290 + row * 230
            d.rectangle([x, y, W - 30, y + 200], fill=wall)
            d.text((x + 10, y + 8), label, fill=(120, 130, 150) if row == 0 else (200, 205, 215), font=fs)
            cx = x + 20
            for size in (64, 48):
                for shape, src in [('iOS', outs['apple-touch-icon.png']), ('Android', mk)]:
                    ic = src.resize((size, size), Image.LANCZOS)
                    m = rounded_mask(size, 0.2237) if shape == 'iOS' else circle_mask(size)
                    sheet.paste(masked(ic, m, wall), (cx, y + 50))
                    d.text((cx, y + 128), f'{shape} {size}', fill=(120, 130, 150) if row == 0 else (200, 205, 215), font=fs)
                    cx += max(size, 90) + 40
        d.text((30, 760), '檢查重點：48 px 時仍能分辨塔台與飛機；遮罩不裁到塔台或機翼；背景沒有透明灰邊。', fill=(69, 85, 108), font=fs)
        d.text((30, 788), f'maskable：{mask_note}', fill=(69, 85, 108), font=fs)
        sheet.save(a.preview); print(f'已輸出預覽 {a.preview}')

if __name__ == '__main__':
    main()
