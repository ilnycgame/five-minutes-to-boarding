#!/usr/bin/env python3
# Issue #24 除錯框：只在 ?debug=1 出現、欄位齊全、記錄每次重算；一般模式不受影響
# 用法：npx vite build && python3 tools/viewport_debug_playwright.py dist/index.html <截圖資料夾>
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/vd_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)[:400])); P += bool(c); F += (not c)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h, mob in [(844, 390, True), (1280, 720, False)]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, permissions=['clipboard-read', 'clipboard-write'])
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            tag = f'{w}x{h}'
            await pg.goto('file://' + SRC); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(500)
            check(f'{tag} 一般模式：沒有 debug 框、沒有寫入 debug 設定', await pg.locator('.viewport-debug').count() == 0 and await pg.evaluate("localStorage.getItem('fmb_debug_viewport')") is None)
            await pg.goto('file://' + SRC + '?debug=1'); await pg.wait_for_selector('.viewport-debug'); await pg.wait_for_timeout(2000)
            txt = await pg.inner_text('.viewport-debug')
            need = ['inner', 'client', 'vv', 'screen', 'avail', '畫布實際', '留白', '最後一次重算', 'canvas', 'safe-area', 'dpr', 'init', 'mount+0', 'mount+1600', 'sf']
            miss = [k for k in need if k not in txt]
            check(f'{tag} ?debug=1：debug 框出現，欄位齊全（innerWidth/Height、client、visualViewport、screen、safe-area、canvas、實際位置、觸發原因）', not miss, miss)
            n0 = txt.count('ms ')
            await pg.set_viewport_size({'width': w - 40, 'height': h}); await pg.wait_for_timeout(700)
            txt2 = await pg.inner_text('.viewport-debug')
            check(f'{tag} 視窗改變：新增 resize 紀錄，且標記版面有變（*）', 'resize' in txt2 and '*' in txt2.split('──')[-1])
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(500)
            await pg.screenshot(path=OUT + f'{tag}_debug.png')
            await pg.click('.viewport-debug button:has-text("複製")'); await pg.wait_for_timeout(300)
            clip = await pg.evaluate('navigator.clipboard.readText()')
            ok = False
            try: d = json.loads(clip); ok = 'log' in d and len(d['log']) >= 3 and 'live' in d and 'frame' in d
            except Exception: pass
            check(f'{tag} 「複製」把完整紀錄（JSON）放進剪貼簿', ok, clip[:200])
            await pg.click('.viewport-debug button:has-text("收合")'); await pg.wait_for_timeout(150)
            check(f'{tag} 「收合」後只剩小按鈕', 'inner' not in await pg.inner_text('.viewport-debug'))
            await pg.goto('file://' + SRC); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(400)
            check(f'{tag} 不帶參數重開：debug 仍顯示（主畫面圖示開啟時用）', await pg.locator('.viewport-debug').count() == 1)
            await pg.goto('file://' + SRC + '?debug=0'); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(400)
            check(f'{tag} ?debug=0：關閉並清掉設定', await pg.locator('.viewport-debug').count() == 0 and await pg.evaluate("localStorage.getItem('fmb_debug_viewport')") is None)
            check(f'{tag} 沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
