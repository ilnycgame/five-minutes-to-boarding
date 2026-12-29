#!/usr/bin/env python3
# Issue #28：航班選擇右側詳情太長時，「開始登機作業」不能被擠出畫面
# 設計檢查 #10 之後，主管挑戰開關在「航線細節」裡（預設收合），檢查前會先展開。
# 用法：npx vite build && python3 tools/flight_select_playwright.py dist/index.html <截圖資料夾> [修前 index.html]
# 給了修前版本時，另外比對低職級東京的開始按鈕位置（應該完全相同）。
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/fsel_qa').rstrip('/') + '/'
OLD = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
TOP = {'xp': 99999, 'flights': 80, 'coins': 500, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
LOW = {'xp': 0, 'flights': 1, 'coins': 0, 'tutorialSeen': True, 'tutorial': 'done'}
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False))); P += bool(c); F += (not c)
BTN = """(sel) => { const b = document.querySelector(sel); if (!b) return null; const r = b.getBoundingClientRect(); const f = document.querySelector('.frame').getBoundingClientRect();
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { inside: r.top >= f.top - 1 && r.bottom <= f.bottom + 1 && r.left >= f.left - 1 && r.right <= f.right + 1 && r.bottom <= innerHeight + 1, hit: !!e && b.contains(e), rect: [r.left, r.top, r.width, r.height].map((x) => Math.round(x)) }; }"""
async def open_select(b, src, save, w, h):
    mob = h <= 430
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src); await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    # 「今日執勤報到」：每個工作階段第一次進入選航班會自動彈出（新的 context＝新的工作階段），先按確認關掉；舊版建置（argv[3]）沒有這個視窗
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h in [(1280, 720), (1366, 768), (1920, 1080), (844, 390), (667, 375)]:
            ctx, pg, errs = await open_select(b, SRC, TOP, w, h)
            for city in ['巴黎', '紐約']:
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(250)
                await pg.evaluate("() => { const s = document.querySelector('.sd-scroll'); if (s) s.scrollTop = 0; }")
                r = await pg.evaluate(BTN, '.u-start')
                check(f'{w}x{h} 最高職級{city}：「開始登機作業」完整在畫面內、點得到', r and r['inside'] and r['hit'], r)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{city}.png')
                # 設計檢查 #10：主管挑戰開關收進「航線細節」（預設收合），先展開再檢查
                if await pg.locator('.sd-more').count(): await pg.evaluate("() => { document.querySelector('.sd-more').open = true; }")
                await pg.evaluate("() => { const s = document.querySelector('.sd-scroll'); s.scrollTop = s.scrollHeight; }"); await pg.wait_for_timeout(150)
                t = await pg.evaluate(BTN, '.sd-toggle')
                check(f'{w}x{h} 最高職級{city}：詳情捲到底，主管挑戰開關看得到、點得到', t and t['inside'] and t['hit'], t)
                before = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(150)
                after = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                check(f'{w}x{h} 最高職級{city}：主管挑戰開關可以切換', before != after, [before, after])
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(100)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{city}_scrolled.png')
            await pg.click('.u-start'); await pg.wait_for_timeout(400)
            check(f'{w}x{h} 按「開始登機作業」可以進入航班', await pg.locator('.game2').count() == 1)
            check(f'{w}x{h} 沒有程式錯誤', not errs, errs)
            await ctx.close()
            # 低職級東京：版面不變
            ctx, pg, errs = await open_select(b, SRC, LOW, w, h)
            r = await pg.evaluate(BTN, '.u-start')
            check(f'{w}x{h} 低職級東京：開始按鈕完整、點得到', r and r['inside'] and r['hit'], r)
            await pg.screenshot(path=OUT + f'{w}x{h}_low_tokyo.png')
            if OLD:
                c2, p2, _ = await open_select(b, OLD, LOW, w, h)
                r0 = await p2.evaluate(BTN, '.u-start')
                # 修後詳情區會填滿剩餘高度，按鈕貼齊卡片底部；修前內容下方剛好留 1px，所以容許 2px 內的差異
                check(f'{w}x{h} 低職級東京：開始按鈕位置與修前相同（±2px）', r0 and all(abs(a - c) <= 2 for a, c in zip(r0['rect'], r['rect'])), {'before': r0 and r0['rect'], 'after': r['rect']})
                await c2.close()
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
