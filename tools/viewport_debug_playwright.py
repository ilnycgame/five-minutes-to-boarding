#!/usr/bin/env python3
# Issue #24 除錯框（靜默記錄）：只在 ?debug=1 出現、預設只有小按鈕且不定時量測、點開欄位齊全、記錄每次重算；一般模式不受影響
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
            # 靜默記錄：預設只有左下角小按鈕，收起時不重繪
            check(f'{tag} ?debug=1：預設只顯示小按鈕（資訊框收起）', await pg.locator('.viewport-debug-pill').count() == 1 and 'inner' not in await pg.inner_text('.viewport-debug'))
            muts = await pg.evaluate("""() => new Promise((res) => { let n = 0; const el = document.querySelector('.viewport-debug');
              const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
              setTimeout(() => { mo.disconnect(); res(n); }, 2000); })""")
            check(f'{tag} 收起時 2 秒內小按鈕完全沒有重繪（沒有定時量測）', muts == 0, muts)
            await pg.click('.viewport-debug-pill'); await pg.wait_for_timeout(200)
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
            try: d = json.loads(clip); ok = 'log' in d and len(d['log']) >= 3 and d.get('liveAtOpen') and 'frameAtOpen' in d
            except Exception: pass
            check(f'{tag} 「複製」把完整紀錄（JSON）放進剪貼簿', ok, clip[:200])
            check(f'{tag} 複製內容標明靜默模式、含打開時的量測', '"mode": "silent"' in clip and 'liveAtOpen' in clip and 'frameAtOpen' in clip)
            await pg.click('.viewport-debug button:has-text("收合")'); await pg.wait_for_timeout(150)
            check(f'{tag} 「收合」後只剩小按鈕', 'inner' not in await pg.inner_text('.viewport-debug') and await pg.locator('.viewport-debug-pill').count() == 1)
            await pg.goto('file://' + SRC); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(400)
            check(f'{tag} 不帶參數重開：一般玩家看不到 dbg 按鈕（不再記住 debug）', await pg.locator('.viewport-debug, .viewport-debug-pill').count() == 0)
            cons = []; pg.on('console', lambda m: cons.append(m.type + ':' + m.text))
            await pg.reload(); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(2000)
            await pg.evaluate("localStorage.setItem('fmb_debug_viewport', '1')"); await pg.reload(); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(400)
            check(f'{tag} 測試期間留下的舊設定不會再打開 debug，且會被清掉', await pg.locator('.viewport-debug').count() == 0 and await pg.evaluate("localStorage.getItem('fmb_debug_viewport')") is None)
            check(f'{tag} 一般模式整段沒有印任何 console 訊息', not cons, cons)
            check(f'{tag} 沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
