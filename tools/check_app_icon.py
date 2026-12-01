"""手機主畫面圖示與 manifest 靜態檢查（Issue #6）
用法：python3 -I tools/check_app_icon.py <資料夾：public／dist／docs> [--index index.html] [--require-icons]
檢查 manifest 欄位與相對路徑、index.html 的 head 連結、圖示尺寸與不透明背景。
不加 --require-icons 時，圖示檔不存在只列為「待美術」，不算失敗（美術尚未定稿前使用）。
"""
import argparse, json, os, re, sys
from PIL import Image
sys_path = os.path.dirname(os.path.abspath(__file__))
import sys as _s; _s.path.insert(0, sys_path)
from prepare_icon_master import dark_corner_pixels

NAME = '登機前五分鐘'
ICONS = {'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512, 'icon-maskable-512.png': 512}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir'); ap.add_argument('--index'); ap.add_argument('--require-icons', action='store_true')
    a = ap.parse_args()
    fails, pend, oks = [], [], []
    def ok(c, msg): (oks if c else fails).append(msg); return c

    mpath = os.path.join(a.dir, 'manifest.webmanifest')
    if ok(os.path.exists(mpath), 'manifest.webmanifest 存在'):
        try: m = json.load(open(mpath, encoding='utf-8')); ok(True, 'manifest 可解析（JSON）')
        except Exception as e: m = None; ok(False, f'manifest 可解析（{e}）')
        if m:
            ok(m.get('name') == NAME and m.get('short_name') == NAME, f'name／short_name 為「{NAME}」')
            ok(m.get('start_url') == './' and m.get('scope') == './', 'start_url 與 scope 為相對路徑 ./（對應 GitHub Pages 子路徑）')
            ok(m.get('display') == 'standalone', 'display 為 standalone')
            ok(bool(re.fullmatch(r'#[0-9A-Fa-f]{6}', m.get('background_color', ''))) and bool(re.fullmatch(r'#[0-9A-Fa-f]{6}', m.get('theme_color', ''))), 'background_color、theme_color 為色碼')
            icons = m.get('icons', [])
            want = {('icon-192.png', '192x192', 'any'), ('icon-512.png', '512x512', 'any'), ('icon-maskable-512.png', '512x512', 'maskable')}
            have = {(i.get('src'), i.get('sizes'), i.get('purpose', 'any')) for i in icons}
            ok(want <= have, 'icons 含 192、512 與 maskable 512')
            ok(all(not str(i.get('src', '')).startswith(('/', 'http')) for i in icons), 'icons 的 src 都是相對路徑')

    if a.index:
        html = open(a.index, encoding='utf-8').read()
        for rel, href in [('apple-touch-icon', './apple-touch-icon.png'), ('icon', './icon-192.png'), ('manifest', './manifest.webmanifest')]:
            ok(re.search(rf'<link rel="{rel}"[^>]*href="{re.escape(href)}"', html) is not None, f'index.html 有 <link rel="{rel}" href="{href}">')
        ok(f'<meta name="apple-mobile-web-app-title" content="{NAME}"' in html, 'index.html 有 apple-mobile-web-app-title')
        ok('<meta name="theme-color" content="#A8D8EA"' in html and 'apple-mobile-web-app-capable' in html, '保留原本的 theme-color 與 iOS meta')
        ok(not re.search(r'<link rel="(apple-touch-icon|icon|manifest)"[^>]*href="/', html), 'head 連結沒有使用 / 開頭的絕對路徑')

    for name, size in ICONS.items():
        p = os.path.join(a.dir, name)
        if not os.path.exists(p):
            (fails if a.require_icons else pend).append(f'{name}（{size}×{size}）尚未提供'); continue
        im = Image.open(p)
        ok(im.format == 'PNG', f'{name} 是 PNG')
        ok(im.size == (size, size), f'{name} 尺寸 {size}×{size}（實際 {im.width}×{im.height}）')
        alpha_min = im.convert('RGBA').getchannel('A').getextrema()[0]
        ok(alpha_min == 255, f'{name} 背景完全不透明（最低 alpha {alpha_min}）')
        dark = dark_corner_pixels(im)
        ok(dark == 0, f'{name} 四角沒有深色像素（沒有預先裁圓角、黑角或灰邊；深色 {dark}）')

    for m in oks: print('PASS ' + m)
    for m in pend: print('PEND ' + m + '（待美術定稿）')
    for m in fails: print('FAIL ' + m)
    print(f'\nSUMMARY {len(oks)}/{len(oks) + len(fails)} passed' + (f'；待美術 {len(pend)} 項' if pend else ''))
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
