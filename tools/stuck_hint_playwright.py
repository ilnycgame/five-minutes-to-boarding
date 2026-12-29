#!/usr/bin/env python3
# Issue #24 選項 B：主畫面模式橫向卡住時的「轉一下手機就能滿版」提示
# 用法：npx vite build && python3 tools/stuck_hint_playwright.py dist/index.html <截圖資料夾>
# 模擬：window.__stuck 為 true 時，innerHeight／visualViewport／clientHeight 都少 62px（實機 874×402 → 874×340）；
# 設成 false 並送 resize 事件 = 使用者轉一下手機、iOS 恢復滿版。
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/stuck_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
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
INIT = """([standalone, stuck]) => {
  window.__stuck = stuck;
  const D = () => document.documentElement;
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');
  const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
  if (standalone) Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
  Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { const v = ch.get.call(this); return this === D() && window.__stuck ? v - 62 : v; } });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get() { const v = ih.get.call(window); return window.__stuck ? v - 62 : v; } });
  if (window.VisualViewport) { const vh = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height');
    Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get() { const v = vh.get.call(this); return window.__stuck ? v - 62 : v; } }); } }"""
INFO = """() => { const els = [...document.querySelectorAll('.stuck-hint')]; const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
  const fr = R(document.querySelector('.frame'));
  return { n: els.length, cls: els.map((e) => e.className), rect: els.map(R), frame: fr, pe: els.map((e) => getComputedStyle(e).pointerEvents),
    text: els.map((e) => e.textContent), op: els.map((e) => +getComputedStyle(e).opacity), vw: innerWidth }; }"""
async def page(b, w, h, standalone, stuck, mob=True, q=''):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script('(' + INIT + ')(' + json.dumps([standalone, stuck]) + ')')
    await pg.goto('file://' + SRC + q); await pg.wait_for_selector('.frame')
    await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", SV)
    await pg.reload(); await pg.wait_for_selector('.frame')
    return ctx, pg, errs
async def set_stuck(pg, v):
    await pg.evaluate(f'window.__stuck = {"true" if v else "false"}; window.dispatchEvent(new Event("resize"))')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        # 1. 主畫面模式卡住：出現一次、在留白區、不攔點擊；恢復後消失；同一次開啟再卡住也不重複
        for w, h in [(874, 402), (844, 390), (932, 430)]:
            tag = f'{w}x{h}'
            ctx, pg, errs = await page(b, w, h, True, True)
            await pg.wait_for_timeout(400)
            i0 = await pg.evaluate(INFO)
            check(f'{tag} 主畫面卡住：0.4 秒內先不出現（避免啟動過渡值閃一下）', i0['n'] == 0, i0)
            await pg.wait_for_timeout(1400)
            i = await pg.evaluate(INFO)
            ok = i['n'] == 1 and 'side' in i['cls'][0] and '轉一下手機就能滿版' in i['text'][0]
            check(f'{tag} 主畫面卡住：顯示一則「轉一下手機就能滿版」', ok, i)
            if i['n']:
                r, fr = i['rect'][0], i['frame']
                check(f'{tag} 提示放在左右留白區，不蓋到遊戲畫面', r[2] <= fr[0] + 1 or r[0] >= fr[2] - 1, i)
                check(f'{tag} 提示在畫面內、完整看得到', r[0] >= 0 and r[2] <= w and r[1] >= 0 and r[3] <= h - 62, i)
                check(f'{tag} 提示不攔點擊（pointer-events: none）', i['pe'][0] == 'none', i)
            await pg.screenshot(path=OUT + f'{tag}_stuck_hint.png')
            # 卡住時遊戲照常能點
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(250)
            check(f'{tag} 提示顯示時按鈕照常可以點（進到選航班）', await pg.locator('.fb-row').count() > 0)
            await set_stuck(pg, False); await pg.wait_for_timeout(300)
            i = await pg.evaluate(INFO)
            check(f'{tag} 轉一下恢復滿版後，提示自動消失', i['n'] == 0, i)
            await set_stuck(pg, True); await pg.wait_for_timeout(1600)
            i = await pg.evaluate(INFO)
            check(f'{tag} 同一次開啟再卡住，不重複跳提示', i['n'] == 0, i)
            check(f'{tag} 沒有程式錯誤', not errs, errs)
            await ctx.close()
        # 2. 留白太窄的機型（667×375 → 卡住後畫布左右沒有留白）：改成上方小膠囊，6 秒內自己淡出
        ctx, pg, errs = await page(b, 667, 375, True, True)
        await pg.wait_for_timeout(1500)
        i = await pg.evaluate(INFO)
        check('667x375 留白太窄：改成上方小膠囊、不攔點擊', i['n'] == 1 and 'top' in i['cls'][0] and i['pe'][0] == 'none' and i['rect'][0][1] >= 0, i)
        await pg.screenshot(path=OUT + '667x375_stuck_hint_top.png')
        await pg.wait_for_timeout(6500)
        i = await pg.evaluate(INFO)
        check('667x375 上方小膠囊 6 秒後自己消失', i['n'] == 0, i)
        check('667x375 沒有程式錯誤', not errs, errs)
        await ctx.close()
        # 3. 卡住不到 0.8 秒就恢復（例如旋轉過渡）：不出現
        ctx, pg, errs = await page(b, 874, 402, True, True)
        await pg.wait_for_timeout(300); await set_stuck(pg, False); await pg.wait_for_timeout(1500)
        i = await pg.evaluate(INFO)
        check('874x402 短暫卡住 0.3 秒就恢復：不出現提示', i['n'] == 0, i)
        await ctx.close()
        # 4. 不該出現的情境
        cases = [
            ('主畫面模式正常滿版', 874, 402, True, False, True),
            ('一般 Safari（回報高度一樣少 62px）', 874, 402, False, True, True),
            ('一般 Safari 正常', 844, 390, False, False, True),
            ('電腦版 1280×720', 1280, 720, False, False, False),
            ('電腦版 1366×768 ＋ standalone（PWA 安裝到桌面）', 1366, 768, True, False, False),
            ('主畫面模式直向', 402, 874, True, True, True),
        ]
        for name, w, h, sa, st, mob in cases:
            ctx, pg, errs = await page(b, w, h, sa, st, mob)
            await pg.wait_for_timeout(2000)
            i = await pg.evaluate(INFO)
            check(f'{name}：不出現提示', i['n'] == 0, i)
            check(f'{name}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        # 5. ?debug=1 紀錄會標出 +stuck，方便實機對照
        ctx, pg, errs = await page(b, 874, 402, True, True, True, '?debug=1')
        await pg.wait_for_timeout(1800); await pg.click('.viewport-debug-pill'); await pg.wait_for_timeout(150)
        txt = await pg.inner_text('.viewport-debug')
        check('debug 紀錄標出卡住（+stuck）', '+stuck' in txt, txt[-300:])
        await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
