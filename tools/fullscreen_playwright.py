#!/usr/bin/env python3
# Issue #24／#25：手機橫向滿版（含長螢幕）、安全區、對話框不疊到右上資訊列
# 用法：npx vite build && python3 tools/fullscreen_playwright.py dist/index.html <截圖資料夾>
# 安全區（瀏海、Home 指示條）在 Chrome 量不到，用把 --safe-* 直接設成 iPhone 的數值來模擬版面。
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/fs_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
# (寬, 高, 模擬安全區 左/右/下 CSS px)
SIZES = [(568, 320, None), (667, 375, None), (740, 360, None), (844, 390, None), (844, 390, (47, 47, 21)), (896, 414, (44, 44, 21)), (932, 430, None), (932, 430, (59, 59, 21)), (1280, 720, None), (1366, 768, None)]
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
GEOM = """(safe) => { const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const fr = R(document.querySelector('.frame'));
  const ui = [...document.querySelectorAll('.hud2 > *, .panel2 button, .pcard2, .panel2 .bp2, .stepper')].filter((e) => e.offsetParent).map(R);
  const [l, r, b] = safe || [0, 0, 0];
  const els = [...document.querySelectorAll('.hud2 > *, .panel2 button, .pcard2, .panel2 .bp2, .stepper')].filter((e) => e.offsetParent);
  const bad = els.filter((e) => { const q = R(e); return q[0] < l - 1 || q[2] > document.documentElement.clientWidth - r + 1 || q[3] > document.documentElement.clientHeight - b + 1; });
  const outSafe = bad.length; const which = bad.map((e) => e.className.split(' ')[0] + ':' + R(e).map(Math.round).join(','));
  return { gaps: [fr[0], document.documentElement.clientWidth - fr[2], fr[1], document.documentElement.clientHeight - fr[3]].map((x) => Math.round(x)), outSafe, which }; }"""
TALK = """() => { const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const ov = (a, b) => !(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1);
  const hud = [...document.querySelectorAll('.hud2 > *')].filter((e) => e.offsetParent).map(R);
  const items = [...document.querySelectorAll('.dlg.who-staff, .dlg.who-pax')].filter((e) => e.offsetParent).map((e) => ({ who: e.className.includes('who-staff') ? 'staff' : 'pax', r: [...e.querySelectorAll('.dlg-body, .dlg-tag, .dlg-ava')].map(R) }));
  const cp = window.__fmb && __fmb.pax.find((p) => p.state === 'counter');
  const bub = [...document.querySelectorAll('.pax .bubble2, .bubble2')].filter((e) => e.offsetParent).map(R).filter((q) => q[0] > innerWidth * 0.3);
  return { items: items.map((i) => ({ who: i.who, hit: i.r.some((q) => hud.some((h) => ov(h, q))), inView: i.r.every((q) => q[0] >= 0 && q[2] <= innerWidth && q[1] >= 0) })), bubHit: bub.some((q) => hud.some((h) => ov(h, q))) }; }"""
async def modal(pg):
    m = await pg.evaluate("__fmb.modal ? { phase: __fmb.modal.phase, best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
    if not m: return False
    if m['phase'] == 'choose': await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
    else: await pg.click('.ubtn.u-board.wide')
    await pg.wait_for_timeout(150); return True
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h, safe in SIZES:
            mob = h <= 430; tag = f'{w}x{h}' + ('_safe' if safe else '')
            ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('file://' + SRC + '?speed=1.001'); await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", SV)
            await pg.reload(); await pg.wait_for_timeout(350)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            if safe: await pg.evaluate("([l, r, bt]) => { const f = document.querySelector('.frame'); const s = f.getBoundingClientRect().height / f.offsetHeight; f.style.setProperty('--safe-l', l / s + 'px'); f.style.setProperty('--safe-r', r / s + 'px'); f.style.setProperty('--safe-b', bt / s + 'px'); }", list(safe))
            g = await pg.evaluate(GEOM, None)
            if mob: check(f'{tag} 首頁：畫面填滿螢幕（左右上下沒有留白）', max(g['gaps']) <= 1, g['gaps'])
            else: check(f'{tag} 桌面：維持 16:9 置中（不加寬）', await pg.evaluate("document.querySelector('.frame').offsetWidth") == 1280, g)
            await pg.screenshot(path=OUT + f'{tag}_home.png')
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200); await pg.screenshot(path=OUT + f'{tag}_select.png')
            await pg.click('.fb-row:has-text("巴黎")'); await pg.click('text=開始登機作業')
            await pg.wait_for_function("() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')"); await pg.wait_for_timeout(300)
            g = await pg.evaluate(GEOM, list(safe) if safe else None)
            if mob: check(f'{tag} 遊戲：畫面填滿螢幕', max(g['gaps']) <= 1, g['gaps'])
            check(f'{tag} 遊戲：資訊列、旅客卡、按鈕都在安全區內', g['outSafe'] == 0, g)
            await pg.screenshot(path=OUT + f'{tag}_game.png')
            seen, hit, out, bub = set(), set(), set(), False
            for k in range(60):
                t = await pg.evaluate(TALK)
                bub = bub or t['bubHit']
                for i in t['items']:
                    if i['who'] not in seen: seen.add(i['who']); await pg.screenshot(path=OUT + f'{tag}_talk_{i["who"]}.png')
                    if i['hit']: hit.add(i['who'])
                    if not i['inView']: out.add(i['who'])
                if len(seen) == 2 and k > 20: break
                if await modal(pg): continue
                if await pg.locator('.talk-first').count(): await pg.locator('.talk-first').click(timeout=2000); continue
                if await pg.locator('.act2 .u-scan:not([disabled])').count(): await pg.locator('.act2 .u-scan').click(timeout=2000); await pg.wait_for_timeout(120); continue
                btn = pg.locator('.act-grid .ubtn:not([disabled])')
                if await btn.count() and not await pg.evaluate('!!__fmb.scanning'):
                    try: await btn.first.click(timeout=1500)
                    except Exception: pass
                await pg.wait_for_timeout(110)
            check(f'{tag} 對話框有出現（地勤／旅客）', seen == {'staff', 'pax'} or 'staff' in seen, sorted(seen))
            check(f'{tag} 地勤與旅客對話框不疊到右上資訊列', not hit, sorted(hit))
            check(f'{tag} 櫃檯旅客對話泡泡不疊到資訊列', not bub)
            check(f'{tag} 對話框都在畫面內', not out, sorted(out))
            check(f'{tag} 沒有程式錯誤', not errs, errs)
            await ctx.close()
        # 冷啟動（Issue #24 補充：第一次從主畫面開啟版面算錯、關掉重開才正常）：
        # 畫面第一次畫出來之前，innerHeight／visualViewport 回報錯的高度；畫完後恢復正確、但不觸發任何 resize 事件，
        # 版面要能自己重算回滿版。
        STALE = """() => { const bad = () => !window.__fmbViewportOk;
          const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
          Object.defineProperty(window, 'innerHeight', { configurable: true, get() { const v = ih.get.call(window); return bad() ? Math.round(v * 0.8) : v; } });
          if (window.VisualViewport) { const vh = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height');
            Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get() { const v = vh.get.call(this); return bad() ? Math.round(v * 0.8) : v; } }); } }"""
        for w, h in [(844, 390), (932, 430)]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script('(' + STALE + ')()')
            await pg.goto('file://' + SRC); await pg.wait_for_selector('.frame'); await pg.wait_for_timeout(300)
            g0 = await pg.evaluate(GEOM, None)
            check(f'{w}x{h} 冷啟動：測試確實先用錯的尺寸畫出畫面', max(g0['gaps']) > 1, g0['gaps'])
            await pg.evaluate('window.__fmbViewportOk = true'); await pg.wait_for_timeout(2500)
            g = await pg.evaluate(GEOM, None)
            check(f'{w}x{h} 冷啟動：開頭尺寸算錯、沒有 resize 事件，2.5 秒內自動重算成滿版', max(g['gaps']) <= 1, g['gaps'])
            await pg.screenshot(path=OUT + f'{w}x{h}_coldstart.png')
            # 旋轉到另一個橫向／直向再回來
            await pg.set_viewport_size({'width': h, 'height': w}); await pg.wait_for_timeout(600)
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(1800)
            g = await pg.evaluate(GEOM, None)
            check(f'{w}x{h} 轉直向再轉回橫向：仍然滿版', max(g['gaps']) <= 1, g['gaps'])
            check(f'{w}x{h} 冷啟動沒有程式錯誤', not errs, errs)
            await ctx.close()
        # Issue #24 修正：iPhone 主畫面模式（standalone）冷啟動時 innerWidth／visualViewport 是舊值（實測 750×340，
        # 約等於扣掉左右瀏海安全區），documentElement.clientWidth/Height 已經正確 → 主畫面模式改用 client 尺寸。
        STALE_SAFE = """(standalone) => { const bad = () => !window.__fmbViewportOk;
          if (standalone) { Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true }); }
          const iw = Object.getOwnPropertyDescriptor(window, 'innerWidth') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerWidth');
          const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
          Object.defineProperty(window, 'innerWidth', { configurable: true, get() { const v = iw.get.call(window); return bad() ? v - 124 : v; } });
          Object.defineProperty(window, 'innerHeight', { configurable: true, get() { const v = ih.get.call(window); return bad() ? v - 62 : v; } });
          if (window.VisualViewport) { const vw = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'width'); const vh = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height');
            Object.defineProperty(VisualViewport.prototype, 'width', { configurable: true, get() { const v = vw.get.call(this); return bad() ? v - 124 : v; } });
            Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get() { const v = vh.get.call(this); return bad() ? v - 62 : v; } }); } }"""
        for w, h in [(874, 402), (844, 390), (932, 430), (667, 375)]:
            for standalone in [True, False]:
                mode = '主畫面模式' if standalone else '一般 Safari'
                ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.add_init_script('(' + STALE_SAFE + ')(' + ('true' if standalone else 'false') + ')')
                await pg.goto('file://' + SRC); await pg.wait_for_selector('.frame')
                g0 = await pg.evaluate(GEOM, None)
                stale = await pg.evaluate('[innerWidth, innerHeight]')
                if standalone:
                    check(f'{w}x{h} {mode}冷啟動：inner 還是舊值 {stale[0]}×{stale[1]} 時，第一個畫面就滿版', max(g0['gaps']) <= 1 and stale[0] < w, {'gaps': g0['gaps'], 'inner': stale})
                    await pg.screenshot(path=OUT + f'{w}x{h}_standalone_first.png')
                else:
                    check(f'{w}x{h} {mode}冷啟動：照舊用 innerWidth（舊值期間會留白，行為沒變）', max(g0['gaps']) > 1, g0['gaps'])
                await pg.evaluate('window.__fmbViewportOk = true'); await pg.wait_for_timeout(2200)
                g1 = await pg.evaluate(GEOM, None)
                check(f'{w}x{h} {mode}：尺寸恢復後維持（或由分次重算回到）滿版', max(g1['gaps']) <= 1, g1['gaps'])
                check(f'{w}x{h} {mode} 沒有程式錯誤', not errs, errs)
                await ctx.close()
        # Issue #24 實機 35adb7f（2026-12-15 10:23）：先轉橫向冷啟動，inner／vv／client 最後全部卡在「高度少 62px」，
        # 沒有任何事件、轉一次直向才恢復。模擬：
        #   A：三種來源一直回報 (w, h-62)，永遠不恢復 → 照 iOS 給的高度排版，畫布完整放得下（d400621 實機：撐高會被切）
        #   B：一開始 client 是直向尺寸 (h, w)、inner 正確 → 第一個畫面就要用 inner（方向不對的不採用）
        STUCK = """([mode, standalone]) => {
          const D = () => document.documentElement;
          const cw = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'), ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');
          const iw = Object.getOwnPropertyDescriptor(window, 'innerWidth') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerWidth');
          const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
          window.__realW = () => cw.get.call(D()); window.__realH = () => ch.get.call(D());
          if (standalone) Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
          const sw = (o) => (mode === 'B' && !window.__fmbViewportOk ? o : null);
          Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get() { const v = cw.get.call(this); if (this !== D()) return v; return mode === 'A' ? v : (sw(1) ? ch.get.call(D()) : v); } });
          Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { const v = ch.get.call(this); if (this !== D()) return v; return mode === 'A' ? v - 62 : (sw(1) ? cw.get.call(D()) * 2 - 60 : v); } });
          Object.defineProperty(window, 'innerHeight', { configurable: true, get() { const v = ih.get.call(window); return mode === 'A' ? v - 62 : v; } });
          if (window.VisualViewport) { const vh = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height');
            Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get() { const v = vh.get.call(this); return mode === 'A' ? v - 62 : v; } }); } }"""
        REAL = """() => { const r = document.querySelector('.frame').getBoundingClientRect(); const W = window.__realW(), H = window.__realH();
          const vp = document.querySelector('.viewport').getBoundingClientRect();
          return { gaps: [r.left, W - r.right, r.top, H - r.bottom].map((x) => Math.round(x)), vpH: Math.round(vp.height), H, reported: [innerWidth, innerHeight, document.documentElement.clientHeight] }; }"""
        for w, h in [(874, 402), (844, 390), (932, 430)]:
            for mode, standalone in [('A', True), ('B', True), ('A', False)]:
                who = '主畫面模式' if standalone else '一般 Safari'
                ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.add_init_script('(' + STUCK + ')(' + json.dumps([mode, standalone]) + ')')
                await pg.goto('file://' + SRC + ('?debug=1' if standalone else '')); await pg.wait_for_selector('.frame')
                if mode == 'B':
                    g0 = await pg.evaluate(REAL)
                    check(f'{w}x{h} {who} B：client 回報直向尺寸時不採用，第一個畫面就滿版', max(g0['gaps']) <= 1, g0)
                    await pg.evaluate('window.__fmbViewportOk = true')
                await pg.wait_for_timeout(2500)
                g = await pg.evaluate(REAL)
                if standalone:
                    if mode == 'A':
                        # d400621 實機：卡住時 WebView 本身只有 340 高，撐高會切掉底部 → 只能照 iOS 給的高度排版（留白可以，切掉不行）
                        fit = await pg.evaluate("() => { const r = document.querySelector('.frame').getBoundingClientRect(); return { fh: Math.round(r.height), fw: Math.round(r.width), inlineH: document.querySelector('.viewport').style.height }; }")
                        check(f'{w}x{h} {who} A：卡在高度 {g["reported"][1]} 時，畫布高度不超過 iOS 給的高度（完整放得下、不會被切）', fit['fh'] <= g['reported'][1] + 1 and fit['fw'] <= w + 1 and fit['inlineH'] == '', {**fit, **g})
                        await pg.click('.viewport-debug-pill'); await pg.wait_for_timeout(150)
                        txt = await pg.inner_text('.viewport-debug')
                        check(f'{w}x{h} {who} A：不再強制撐高、也不再逼 iOS 重排（紀錄沒有 screen／nudge）', '[screen]' not in txt and 'nudge' not in txt, txt[-300:])
                        await pg.screenshot(path=OUT + f'{w}x{h}_stuckA_standalone.png')
                    else:
                        check(f'{w}x{h} {who} {mode}：最後滿版（以真正的螢幕尺寸量）', max(g['gaps']) <= 1, g)
                else:
                    forced = await pg.evaluate("document.querySelector('.viewport').style.height")
                    check(f'{w}x{h} {who} A：一般 Safari 不強制撐高、照舊依回報的尺寸排版（行為不變）', forced == '' and max(g['gaps']) > 1, {'inlineHeight': forced, **g})
                check(f'{w}x{h} {who} {mode} 沒有程式錯誤', not errs, errs)
                await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
