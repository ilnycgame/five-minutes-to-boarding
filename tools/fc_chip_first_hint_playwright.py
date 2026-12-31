#!/usr/bin/env python3
"""手機橫向精簡最後登機小卡片（PR #94「最後登機・N／M ▾」）首次自動展開（12/31 Iris）
用法：npm run build && python3 tools/fc_chip_first_hint_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。啟動方式與 staff_dlg_final_call_playwright.py 相同（?speed=1.001 開放 window.__fmb）。

1. 第一次最後登機（844×390、568×320，札幌）：小卡片自動展開，存檔寫入 fcChipHint='done'，約 3 秒後收起（量 .fc-card.open 的實際開／關時間）。
2. 第二次最後登機不再自動展開：同一個存檔開新航班；重新載入頁面（保留存檔）再開航班。
3. 自動展開期間：點標籤 → 收起並保持收起；點詳情 → 取消自動收起、保持開啟；按喇叭不影響自動收起。
4. 自動展開前自己點過標籤 → 記為已看過、不再自動展開。
5. 事件卡：最後登機開始時事件卡開著 → 不展開、不寫入；關掉事件卡後才展開。事件卡開著時離開這班 → 不寫入，下一班第一次最後登機才展開。
   自動展開期間突然出現事件卡／按暫停 → 立刻收起，關掉後不會再跳回來。
6. 舊存檔（沒有 fcChipHint）：第一次最後登機會展開。桌面 1280×720：卡片照舊、不消耗標記。
不用固定等待判斷結果：每 16ms 記錄卡片開關，等待條件成立（wait_for_function）後再檢查時間點。
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/fmbt-fc-chip').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

# 沒有 fcChipHint＝從來沒看過提示（其他教學都已完成，與 staff_dlg_final_call 相同）
FRESH = {'xp': 5000, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'flights': 20, 'staff': 'm', 'coins': 50,
         'achievements': ['first', 'stroller']}
# t 設在最後登機前一點點、遲到旅客不會自己出現；航班事件預設全部已觸發（個別情境再打開一個）
FC_SETUP = """() => { const g = __fmb; g.late = g.late.filter((l) => !l.unreachable);
  if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src));
    Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', boarded: false, scanned: false, line: undefined });
    g.late.push(p); }
  g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: 99, callTravel: 12, contacted: false }));
  g.globals.forEach((x) => { x.fired = true; });
  g.t = g.baseTotal * 0.6 - 0.05; }"""
# 每 16ms 記錄小卡片是否展開（performance.now()），用來量自動收起的時間、確認收起後沒有再跳回來
WATCH = """() => { if (window.__fcIv) clearInterval(window.__fcIv); window.__fcLog = []; let last = null;
  window.__fcIv = setInterval(() => { const c = document.querySelector('.fc-card'); const s = !c ? 'none' : c.classList.contains('open') ? 'open' : 'closed';
    if (s !== last) { window.__fcLog.push([s, performance.now()]); last = s; } }, 16); }"""
LOG = "() => window.__fcLog"
NOW = "() => performance.now()"
FLAG = "() => { try { return JSON.parse(localStorage.getItem('fmb_save_v1')).fcChipHint ?? null; } catch { return 'ERR'; } }"
OPEN = "() => { const c = document.querySelector('.fc-card'); return !!c && c.classList.contains('open'); }"
CLOSED = "() => { const c = document.querySelector('.fc-card'); return !!c && !c.classList.contains('open'); }"
# 等待時以開關紀錄為準（紀錄每 16ms 一次；直接看 DOM 可能比紀錄早一步，造成時間點找不到）
OPEN_W = "() => { const l = window.__fcLog; return !!l && l.length > 0 && l[l.length - 1][0] === 'open'; }"
CLOSED_W = "() => { const l = window.__fcLog; return !!l && l.length > 0 && l[l.length - 1][0] === 'closed'; }"
# 讓一個航班事件在下一步觸發（遊戲本身的觸發流程：g.t >= at → 開事件卡）
# 航班事件是隨機抽的（可能沒有）；沒有時補一個「登機門更換」（不會改航班時間的那一種）
FIRE_GLOBAL = """() => { const g = __fmb; let ge = g.globals.find((x) => x.id === 'gateChange');
  if (!ge) { ge = { id: 'gateChange', at: 0, fired: true }; g.globals.push(ge); } ge.fired = false; ge.at = g.t; return true; }"""
MODAL = "() => !!__fmb.modal && !!document.querySelector('.ev2-opt')"

async def new_ctx(b, w, h, save):
    mob = h <= 500
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, device_scale_factor=2)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + FILE + '?speed=1.001')
    await pg.evaluate("""(s) => { localStorage.clear(); if (s) localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", save)
    await pg.reload()
    return ctx, pg, errs

async def start_flight(pg, dest='札幌'):
    """首頁 → 開始值勤 →（今日執勤報到）→ 選航班 → 開始登機作業，再把時間設在最後登機前"""
    await pg.wait_for_selector('text=開始值勤', timeout=10000)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤')
    await pg.wait_for_selector('.fb-row, [data-ui="checkin-confirm"]', timeout=10000)
    if await pg.locator('[data-ui="checkin-confirm"]').count(): await pg.click('[data-ui="checkin-confirm"]')
    await pg.locator(f'.fb-row:has-text("{dest}")').first.click()
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && __fmb.pax.length > 0', timeout=10000)
    await pg.evaluate(FC_SETUP); await pg.evaluate(WATCH)

async def quit_flight(pg):
    await pg.click('.hpause'); await pg.locator('button:has-text("放棄本班")').click()
    await pg.wait_for_selector('text=開始值勤', timeout=10000)

async def card_up(pg):
    await pg.wait_for_function("() => !!document.querySelector('.fc-card')", timeout=10000)

async def never_opens(pg, ms=3800):
    """卡片出現後 ms 毫秒內一次都沒有展開（用頁面內的計時器等，不靠測試端 sleep）"""
    t0 = await pg.evaluate(NOW)
    await pg.wait_for_function(f"() => performance.now() - {t0} >= {ms}", timeout=ms + 5000, polling=100)
    lg = await pg.evaluate(LOG)
    return lg[-1][0] != 'open' and not any(s == 'open' and t >= t0 for s, t in lg)

async def first_time(b, w, h):
    tag = f'[{w}x{h}]'
    ctx, pg, errs = await new_ctx(b, w, h, FRESH)
    await start_flight(pg)
    check(f'{tag} 最後登機前：存檔還沒有 fcChipHint', await pg.evaluate(FLAG) is None)
    await card_up(pg)
    await pg.wait_for_function(OPEN_W, timeout=2000)
    lg = await pg.evaluate(LOG); t_card = next(t for s, t in lg if s != 'none'); t_open = next(t for s, t in lg if s == 'open')
    check(f'{tag} 第一次最後登機：小卡片自動展開（出現後 {t_open - t_card:.0f}ms 內）', t_open - t_card <= 500, lg)
    check(f'{tag} 展開時存檔寫入 fcChipHint=done', await pg.evaluate(FLAG) == 'done')
    st = await pg.evaluate("() => { const c = document.querySelector('.fc-card'); const h = c.querySelector('.fc-head');"
                           " return { exp: h.getAttribute('aria-expanded'), body: !!c.querySelector('.fc-body'), tag: h.innerText.replace(/\\s+/g, ''), mini: c.classList.contains('mini') }; }")
    check(f'{tag} 展開狀態：精簡卡片、aria-expanded=true、詳情可見、標籤改成 ▴', st['mini'] and st['exp'] == 'true' and st['body'] and st['tag'].endswith('▴'), st)
    await pg.wait_for_timeout(400)  # 截圖：等泡泡進場
    await pg.screenshot(path=f'{OUT}fc_chip_first_hint_open_{w}x{h}.png')
    await pg.wait_for_function(CLOSED_W, timeout=6000)
    lg = await pg.evaluate(LOG); t_close = next(t for s, t in lg if s == 'closed' and t > t_open)
    check(f'{tag} 約 3 秒後自動收起（實際 {t_close - t_open:.0f}ms，容許 2.8–3.8 秒）', 2800 <= t_close - t_open <= 3800, lg)
    await never_opens(pg, 2500)  # 只用來等 2.5 秒（log 前面有自動展開那一次）
    check(f'{tag} 收起後 2.5 秒內不再自動展開', not any(s == 'open' and t > t_close for s, t in await pg.evaluate(LOG)), await pg.evaluate(LOG))
    # 新航班（同一個存檔）
    await quit_flight(pg); await start_flight(pg); await card_up(pg)
    check(f'{tag} 第二次最後登機（新航班、同一存檔）：不自動展開', await never_opens(pg), await pg.evaluate(LOG))
    # 重新載入（保留存檔）
    await quit_flight(pg); await pg.reload(); await start_flight(pg); await card_up(pg)
    check(f'{tag} 重新載入頁面（保留存檔）後的最後登機：不自動展開', await never_opens(pg), await pg.evaluate(LOG))
    check(f'{tag} 重新載入後存檔標記仍在', await pg.evaluate(FLAG) == 'done')
    # 自動收起後玩家照常可以自己打開／收合
    await pg.click('.fc-card .fc-tag'); ok1 = await pg.evaluate(OPEN)
    await pg.click('.fc-card .fc-tag'); ok2 = await pg.evaluate(CLOSED)
    check(f'{tag} 之後玩家點標籤照常打開／收合', ok1 and ok2)
    check(f'{tag} 沒有頁面錯誤', not errs, errs)
    await ctx.close()

async def user_actions(b, w=844, h=390):
    tag = f'[{w}x{h}]'
    # 3a. 自動展開期間點標籤 → 收起並保持收起
    ctx, pg, errs = await new_ctx(b, w, h, FRESH)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    await pg.wait_for_timeout(500)
    await pg.click('.fc-card .fc-tag')
    check(f'{tag} 自動展開中點標籤：立即收起', await pg.evaluate(CLOSED))
    check(f'{tag} 自動展開中點標籤：之後不會再跳回來（4 秒內沒有再展開）', await never_opens(pg, 4000), await pg.evaluate(LOG))
    check(f'{tag} 存檔已記錄 fcChipHint', await pg.evaluate(FLAG) == 'done')
    await ctx.close()
    # 3b. 自動展開期間點詳情 → 取消自動收起、保持開啟
    ctx, pg, errs2 = await new_ctx(b, w, h, FRESH)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    await pg.wait_for_timeout(500)
    await pg.click('.fc-card .fc-body .fc-flight')
    t0 = await pg.evaluate(NOW)
    await pg.wait_for_function(f"() => performance.now() - {t0} >= 4000", timeout=9000, polling=100)
    lg = await pg.evaluate(LOG)
    check(f'{tag} 自動展開中點詳情：取消自動收起，4 秒後仍展開', await pg.evaluate(OPEN) and not any(s == 'closed' for s, t in lg if t > t0 - 600), lg)
    await pg.click('.fc-card .fc-tag')
    check(f'{tag} 之後玩家點標籤可以收起', await pg.evaluate(CLOSED))
    await ctx.close()
    # 3c. 自動展開期間按喇叭（再次廣播）：廣播照常，自動收起照常
    ctx, pg, errs3 = await new_ctx(b, w, h, FRESH)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    await pg.evaluate("() => { __fmb.lastManualAt = -1e9; }")  # 只清冷卻讓喇叭可按（與 staff_dlg_final_call 相同手法）
    lg = await pg.evaluate(LOG); t_open = next(t for s, t in lg if s == 'open')
    calls0 = await pg.evaluate("() => __fmb.manualCalls")
    await pg.click('.fc-card .fc-call')
    check(f'{tag} 自動展開中按喇叭：再次廣播照常（次數 +1）', await pg.evaluate("() => __fmb.manualCalls") == calls0 + 1)
    await pg.wait_for_function(CLOSED_W, timeout=6000)
    lg = await pg.evaluate(LOG); t_close = next(t for s, t in lg if s == 'closed' and t > t_open)
    check(f'{tag} 自動展開中按喇叭：仍約 3 秒後收起（{t_close - t_open:.0f}ms）', 2800 <= t_close - t_open <= 3800, lg)
    check(f'{tag} 使用者操作情境沒有頁面錯誤', not (errs + errs2 + errs3), errs + errs2 + errs3)
    await ctx.close()

async def blocked(b, w=844, h=390):
    tag = f'[{w}x{h}]'
    # 5a. 最後登機開始時事件卡開著：先觸發一個航班事件（遊戲流程開出事件卡並暫停計時），
    #     再把 finalCalled 設為 true（測試捷徑：模擬「事件卡開著時進入最後登機」；遊戲流程本身在事件卡開著時不會走到最後登機）
    ctx, pg, errs = await new_ctx(b, w, h, FRESH)
    await start_flight(pg)
    await pg.evaluate(FIRE_GLOBAL); await pg.wait_for_function(MODAL, timeout=5000)
    await pg.evaluate("() => { const g = __fmb; g.finalCalled = true; g.fcReason = 'time'; g.fcAt = g.t; }")
    await card_up(pg)
    check(f'{tag} 事件卡開著時：小卡片不自動展開（3.8 秒內）', await never_opens(pg), await pg.evaluate(LOG))
    check(f'{tag} 事件卡開著時：還沒寫入 fcChipHint', await pg.evaluate(FLAG) is None)
    await pg.screenshot(path=f'{OUT}fc_chip_blocked_by_event_{w}x{h}.png')
    await pg.locator('.ev2-opt').first.click(); await pg.locator('button:has-text("繼續")').click()
    await pg.wait_for_function("() => !__fmb.modal", timeout=5000)
    await pg.wait_for_function(OPEN_W, timeout=2000)
    check(f'{tag} 事件卡關掉、畫面淨空：自動展開並寫入 fcChipHint', await pg.evaluate(FLAG) == 'done')
    await pg.wait_for_function(CLOSED_W, timeout=6000)
    lg = await pg.evaluate(LOG); t_open = next(t for s, t in lg if s == 'open'); t_close = next(t for s, t in lg if s == 'closed' and t > t_open)
    check(f'{tag} 淨空後的自動展開約 3 秒後收起（{t_close - t_open:.0f}ms）', 2800 <= t_close - t_open <= 3800, lg)
    await ctx.close()
    # 5b. 事件卡開著時離開這班 → 不寫入；下一班第一次最後登機才展開
    ctx, pg, errs2 = await new_ctx(b, w, h, FRESH)
    await start_flight(pg)
    await pg.evaluate(FIRE_GLOBAL); await pg.wait_for_function(MODAL, timeout=5000)
    await pg.evaluate("() => { const g = __fmb; g.finalCalled = true; g.fcReason = 'time'; g.fcAt = g.t; }")
    await card_up(pg); await pg.wait_for_timeout(300)
    # 事件卡的遮罩蓋住暫停鈕，用 JS 觸發暫停鈕（測試捷徑：模擬「這一班的最後登機在事件卡開著時結束」）
    await pg.evaluate("() => document.querySelector('.hpause').click()")
    await pg.locator('button:has-text("放棄本班")').click(); await pg.wait_for_selector('text=開始值勤', timeout=10000)
    check(f'{tag} 被事件卡擋住、這班結束沒展開：不寫入 fcChipHint', await pg.evaluate(FLAG) is None)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    check(f'{tag} 下一班第一次最後登機：自動展開並寫入', await pg.evaluate(FLAG) == 'done')
    await ctx.close()
    # 5c. 自動展開期間突然出現事件卡 → 立刻收起；關掉事件卡後不會再跳回來
    ctx, pg, errs3 = await new_ctx(b, w, h, FRESH)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    await pg.evaluate(FIRE_GLOBAL); await pg.wait_for_function(MODAL, timeout=5000)
    check(f'{tag} 自動展開中出現事件卡：小卡片立刻收起', await pg.evaluate(CLOSED), await pg.evaluate(LOG))
    await pg.locator('.ev2-opt').first.click(); await pg.locator('button:has-text("繼續")').click()
    await pg.wait_for_function("() => !__fmb.modal", timeout=5000); await pg.evaluate(WATCH)
    check(f'{tag} 事件卡關掉後：不會再自動展開', await never_opens(pg), await pg.evaluate(LOG))
    await ctx.close()
    # 5d. 自動展開期間按暫停 → 收起；繼續值勤後不會再跳回來
    ctx, pg, errs4 = await new_ctx(b, w, h, FRESH)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    await pg.click('.hpause'); await pg.wait_for_function(CLOSED_W, timeout=2000)
    check(f'{tag} 自動展開中按暫停：小卡片收起', await pg.evaluate(CLOSED))
    await pg.locator('button:has-text("繼續值勤")').click(); await pg.evaluate(WATCH)
    check(f'{tag} 繼續值勤後：不會再自動展開', await never_opens(pg), await pg.evaluate(LOG))
    check(f'{tag} 事件卡情境沒有頁面錯誤', not (errs + errs2 + errs3 + errs4), errs + errs2 + errs3 + errs4)
    await ctx.close()

async def pre_click(b, w=844, h=390):
    # 4. 自動展開前玩家自己點過標籤（事件卡擋住時；卡片在事件卡底下，用 JS click 模擬玩家點到標籤）
    tag = f'[{w}x{h}]'
    ctx, pg, errs = await new_ctx(b, w, h, FRESH)
    await start_flight(pg)
    await pg.evaluate(FIRE_GLOBAL); await pg.wait_for_function(MODAL, timeout=5000)
    await pg.evaluate("() => { const g = __fmb; g.finalCalled = true; g.fcReason = 'time'; g.fcAt = g.t; }")
    await card_up(pg)
    await pg.evaluate("() => document.querySelector('.fc-card .fc-tag').click()")
    check(f'{tag} 自動展開前自己點過標籤：記錄 fcChipHint（視為已發現）', await pg.evaluate(FLAG) == 'done')
    await pg.evaluate("() => document.querySelector('.fc-card .fc-tag').click()")  # 玩家自己收起
    await pg.locator('.ev2-opt').first.click(); await pg.locator('button:has-text("繼續")').click()
    await pg.wait_for_function("() => !__fmb.modal", timeout=5000); await pg.evaluate(WATCH)
    check(f'{tag} 自動展開前自己點過：之後不再自動展開', await never_opens(pg), await pg.evaluate(LOG))
    check(f'{tag} 沒有頁面錯誤', not errs, errs)
    await ctx.close()

async def old_save(b, w=844, h=390):
    tag = f'[{w}x{h}]'
    old = {'xp': 5000, 'tutorialSeen': True, 'flights': 30, 'staff': 'f', 'coins': 40, 'version': 3}
    ctx, pg, errs = await new_ctx(b, w, h, old)
    await start_flight(pg); await card_up(pg); await pg.wait_for_function(OPEN_W, timeout=2000)
    sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1'))")
    check(f'{tag} 舊存檔（沒有 fcChipHint）：第一次最後登機自動展開、寫入標記、其他欄位不變', sv.get('fcChipHint') == 'done' and sv['xp'] == 5000 and sv['coins'] == 40 and sv['flights'] == 30, sv)
    await ctx.close()

async def desktop(b):
    tag = '[桌面 1280x720]'
    ctx, pg, errs = await new_ctx(b, 1280, 720, FRESH)
    await start_flight(pg); await card_up(pg)
    st = await pg.evaluate("() => { const c = document.querySelector('.fc-card'); return { mini: c.classList.contains('mini'), open: c.classList.contains('open'), m960: !!document.querySelector('.frame.m960') }; }")
    check(f'{tag} 桌面：完整最後登機卡片（不是精簡卡片），預設收合', not st['m960'] and not st['mini'] and not st['open'], st)
    check(f'{tag} 桌面：卡片出現後不自動展開', await never_opens(pg), await pg.evaluate(LOG))
    check(f'{tag} 桌面：不消耗 fcChipHint', await pg.evaluate(FLAG) is None)
    await pg.click('.fc-card .fc-head')
    check(f'{tag} 桌面：點「詳情」照常展開，且不寫入 fcChipHint', await pg.evaluate(OPEN) and await pg.evaluate(FLAG) is None)
    check(f'{tag} 沒有頁面錯誤', not errs, errs)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None)
        try:
            ua = await (await b.new_page()).evaluate('navigator.userAgent'); print('瀏覽器：' + ua)
            only = os.environ.get('FC_HINT_ONLY')
            for name, fn in [('first844', lambda: first_time(b, 844, 390)), ('first568', lambda: first_time(b, 568, 320)), ('user', lambda: user_actions(b)),
                             ('pre', lambda: pre_click(b)), ('blocked', lambda: blocked(b)), ('old', lambda: old_save(b)), ('desktop', lambda: desktop(b))]:
                if only and name not in only.split(','): continue
                try: await fn()
                except Exception as e: check(f'情境 {name} 執行完成', False, repr(e)[:1500])
        finally:
            await b.close()
    print(f'\n{P} passed, {F} failed'); sys.exit(1 if F else 0)

asyncio.run(main())
