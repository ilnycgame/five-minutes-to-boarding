#!/usr/bin/env python3
# Issue #30：航班選擇詳情區的捲動漸層提示
# 用法：npx vite build && python3 tools/scroll_fade_playwright.py dist/index.html <截圖資料夾> [修前 index.html]
# 給了修前版本時，另外比對低職級東京的版面（詳情區與開始按鈕位置應該相同）。
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/sf_qa').rstrip('/') + '/'
OLD = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
TOP = {'xp': 99999, 'flights': 80, 'coins': 500, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
LOW = {'xp': 0, 'flights': 1, 'coins': 0, 'tutorialSeen': True, 'tutorial': 'done'}
P = F = 0
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False))); P += bool(c); F += (not c)
STATE = """() => { const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((x) => Math.round(x)); };
  const fd = document.querySelector('.sd-fade'); const sc = document.querySelector('.sd-scroll'); const st = document.querySelector('.u-start');
  const fr = R(fd), br = R(st);
  // 漸層區中央那一點，最上層的元素不能是漸層本身（不接收點擊）
  let through = null; if (fd) { const e = document.elementFromPoint((fr[0] + fr[2]) / 2, (fr[1] + fr[3]) / 2); through = !!e && e !== fd; }
  return { fade: fd ? { on: fd.classList.contains('on'), op: +getComputedStyle(fd).opacity, pe: getComputedStyle(fd).pointerEvents, r: fr } : null,
    overflow: sc.scrollHeight - sc.clientHeight, scroll: R(sc), start: br, through,
    fadeOverStart: fr && br ? !(fr[3] <= br[1] || br[3] <= fr[1] || fr[2] <= br[0] || br[2] <= fr[0]) : null }; }"""
async def open_select(b, src, save, w, h):
    mob = h <= 430
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src); await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(350)
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h in [(1280, 720), (1366, 768), (1920, 1080), (844, 390), (667, 375), (932, 430)]:
            ctx, pg, errs = await open_select(b, SRC, TOP, w, h)
            for city in ['巴黎', '紐約']:
                tag = f'{w}x{h} 最高職級{city}'
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(400)
                s = await pg.evaluate(STATE)
                check(f'{tag}：內容放不下（需要捲動）', s['overflow'] > 2, s)
                check(f'{tag}：沒捲動時底部有漸層提示', s['fade'] and s['fade']['on'] and s['fade']['op'] > 0.9, s['fade'])
                check(f'{tag}：漸層不接收點擊、不蓋到開始按鈕、在詳情區底部', s['fade']['pe'] == 'none' and s['through'] and not s['fadeOverStart'] and s['fade']['r'][3] <= s['scroll'][3] + 1, s)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{"par" if city == "巴黎" else "nyc"}.png')
                await pg.evaluate("() => { const e = document.querySelector('.sd-scroll'); e.scrollTop = e.scrollHeight; }"); await pg.wait_for_timeout(400)
                s = await pg.evaluate(STATE)
                check(f'{tag}：捲到底漸層消失', s['fade'] and not s['fade']['on'] and s['fade']['op'] < 0.05, s['fade'])
                t = await pg.evaluate("() => { const b = document.querySelector('.sd-toggle'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }")
                before = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(200)
                after = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                check(f'{tag}：捲到底後主管挑戰開關點得到、可以切換', t and before != after, [t, before, after])
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(150)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{"par" if city == "巴黎" else "nyc"}_bottom.png')
                await pg.evaluate("() => { const e = document.querySelector('.sd-scroll'); e.scrollTop = Math.max(0, e.scrollTop - 60); }"); await pg.wait_for_timeout(400)
                s = await pg.evaluate(STATE)
                check(f'{tag}：往回捲一點，漸層又出現', s['fade']['on'], s['fade'])
            r = await pg.evaluate("() => { const b = document.querySelector('.u-start'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }")
            check(f'{w}x{h} 開始按鈕點得到（沒被漸層擋住）', r)
            await pg.click('.u-start'); await pg.wait_for_timeout(400)
            check(f'{w}x{h} 按「開始登機作業」可以進入航班', await pg.locator('.game2').count() == 1)
            check(f'{w}x{h} 沒有程式錯誤', not errs, errs)
            await ctx.close()
            # 低職級東京：內容放得下，不顯示漸層，版面與修前相同
            ctx, pg, errs = await open_select(b, SRC, LOW, w, h)
            s = await pg.evaluate(STATE)
            if h > 430:
                check(f'{w}x{h} 低職級東京：內容放得下、不顯示漸層', s['overflow'] <= 2 and not s['fade']['on'] and s['fade']['op'] < 0.05, s)
            else:
                # 手機橫向的詳情區比較矮，低職級東京也多出 35～62px（修前就藏在下面），所以這裡應該要有提示
                check(f'{w}x{h} 低職級東京：漸層只在放不下時出現（多出 {s["overflow"]}px）', s['fade']['on'] == (s['overflow'] > 2), s)
                await pg.evaluate("() => { const e = document.querySelector('.sd-scroll'); e.scrollTop = e.scrollHeight; }"); await pg.wait_for_timeout(400)
                s2 = await pg.evaluate(STATE)
                check(f'{w}x{h} 低職級東京：捲到底漸層消失', not s2['fade']['on'], s2['fade'])
                await pg.evaluate("() => { document.querySelector('.sd-scroll').scrollTop = 0; }"); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f'{w}x{h}_low_tyo.png')
            if OLD:
                c2, p2, _ = await open_select(b, OLD, LOW, w, h)
                o = await p2.evaluate("() => { const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((x) => Math.round(x)); }; return { scroll: R(document.querySelector('.sd-scroll')), start: R(document.querySelector('.u-start')) }; }")
                same = all(abs(a - b2) <= 1 for a, b2 in zip(o['scroll'] + o['start'], s['scroll'] + s['start']))
                check(f'{w}x{h} 低職級東京：詳情區與開始按鈕位置與修前相同（±1px）', same, {'before': o, 'after': {'scroll': s['scroll'], 'start': s['start']}})
                await p2.screenshot(path=OUT + f'{w}x{h}_low_tyo_before.png')
                await c2.close()
            check(f'{w}x{h} 低職級沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
