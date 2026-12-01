"""主畫面圖示：把美術原圖整理成 1024×1024 主圖（Issue #6）
用法：python3 -I tools/prepare_icon_master.py --src original_assets/app_icon/source_chatgpt_1254.png --crop 56 --out original_assets/app_icon/icon_master_1024.png
只做「四邊等量裁切＋縮放」，不改畫。用途：原圖預先裁了圓角（四角填黑）時，裁掉四角深色區域。
裁切後檢查四角是否仍有深色像素；仍有時中止並提示加大 --crop。
"""
import argparse, sys
from PIL import Image

def dark_corner_pixels(im, box=12, ratio=0.6):
    """四角 box×box 內，亮度低於邊緣中位數 ratio 倍的像素數（偵測預先裁圓角／黑角／灰邊）"""
    im = im.convert('RGB'); w, h = im.size; px = im.load()
    edge = sorted(sum(px[x, 0]) for x in range(w // 4, w * 3 // 4, 4)) + sorted(sum(px[0, y]) for y in range(h // 4, h * 3 // 4, 4))
    ref = sorted(edge)[len(edge) // 2]
    n = 0
    for x0, y0 in [(0, 0), (w - box, 0), (0, h - box), (w - box, h - box)]:
        for x in range(x0, x0 + box):
            for y in range(y0, y0 + box):
                if sum(px[x, y]) < ref * ratio: n += 1
    return n

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--src', required=True); ap.add_argument('--crop', type=int, default=0); ap.add_argument('--out', required=True)
    a = ap.parse_args()
    src = Image.open(a.src).convert('RGB')
    if src.width != src.height: sys.exit(f'錯誤：原圖不是正方形（{src.width}×{src.height}）')
    print(f'原圖 {src.width}×{src.height}，四角深色像素 {dark_corner_pixels(src)}')
    c = src.crop((a.crop, a.crop, src.width - a.crop, src.height - a.crop))
    if c.width < 1024: sys.exit(f'錯誤：裁切後 {c.width} 小於 1024，不放大小圖')
    left = dark_corner_pixels(c)
    if left: sys.exit(f'錯誤：裁切 {a.crop}px 後四角仍有 {left} 個深色像素，請加大 --crop')
    c.resize((1024, 1024), Image.LANCZOS).save(a.out, optimize=True)
    print(f'已輸出 {a.out}（裁切四邊各 {a.crop}px → {c.width}×{c.width} → 1024×1024），四角深色像素 0')

if __name__ == '__main__':
    main()
