"""Final Call Phase 1 瀏覽器情境測試（Issue #5 C 節驗收案例）
用法：python3 tools/final_call_playwright.py <dist/index.html> <截圖資料夾>
使用 ?speed= 測試模式開放的 window.__fmb 操作遊戲狀態；按鈕一律透過畫面上的 .fc-call 觸發。
"""
import asyncio, json, re, sys
AUTO_CLOSE = "(() => { if (window.__acIv) return; window.__acIv = setInterval(() => { if (window.__fmb_result) { clearInterval(window.__acIv); return; } if (!window.__fmb || !__fmb.gateClose) return; const rep = document.querySelector('.gc-report:not([disabled])'); if (rep) { rep.click(); return; } const go = document.querySelector('.gc-row:not(.done) .gc-go'); if (go) { go.click(); return; } const who = [...document.querySelectorAll('.gc-row.open:not(.done) .gc-who')].find((b) => b.getAttribute('aria-expanded') !== 'true'); if (who) who.click(); }, 300); })()"  # Issue #45：所有航線停止登機後若有未登機旅客會先進關艙面板；這裡照玩家操作自動處理完名單再結算
from playwright.async_api import async_playwright

FILE, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
# 12/31：回訪玩家，已看過手機精簡小卡片首次自動展開（fcChipHint；首次展開另見 fc_chip_first_hint_playwright.py）
SAVE = {'xp': 5000, 'tutorialSeen': True, 'flights': 3, 'staff': 'm', 'coins': 50, 'fcChipHint': 'done'}
results = []
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

# 確保本班有 1 位可控制的遲到旅客；t 設在 Final Call 前一點點
SETUP = """(o) => { const g = __fmb;
  g.late = g.late.filter((l) => !l.unreachable); // Issue #45：叫不來的未到旅客（紐約以外 30%）另外在 gate_close_all 測；這支只測遲到旅客
  if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src));
    Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', boarded: false, scanned: false, line: undefined });
    g.late.push(p); }
  g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: o.respond, callTravel: o.travel, contacted: false }));
  g.t = g.baseTotal * 0.6 - 0.05; }"""
STATE = """() => { const g = __fmb; return { t: g.t, total: g.total, rpg: g.rpg, calls: g.manualCalls, finalLogs: g.log.filter((x) => x.startsWith('最後登機廣播')).length, fcReason: g.fcReason || null, stopBtn: !!document.querySelector('.u-stop'),
  callLogs: g.log.filter((x) => x.startsWith('再次廣播')).length, late: g.late.map((l) => ({ id: l.id, c: !!l.contacted, s: l.spawnAt })),
  lateInPax: g.pax.filter((p) => p.id === 9001 || p.issue === 'late' || p.origIssue === 'late').map((p) => ({ id: p.id, state: p.state, boarded: !!p.boarded })),
  ended: g.ended, gate: g.gate, warned: g.warned, modal: !!g.modal,
  card: !!document.querySelector('.fc-card'), btnDisabled: document.querySelector('.fc-call')?.disabled ?? null,
  why: document.querySelector('.fc-why')?.textContent || '', head: document.querySelector('.fc-head')?.innerText || '',
  fb: document.querySelector('.speech2, .fb2, .bubble-staff, [class*="speech"]')?.textContent || '' }; }"""

async def start(b, vp=None, mob=False, speed='0.5'):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(f'file://{FILE}?speed={speed}'); await pg.wait_for_timeout(200)
    await pg.evaluate(f"localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(SAVE)})); localStorage.setItem('fmb_seen_notice_stable','6.0.0'); localStorage.setItem('fmb_seen_notice_beta','6.0.0-beta.1')")
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
    await pg.wait_for_function("() => window.__fmb && __fmb.pax.some(p => p.state === 'counter')", timeout=15000)
    return ctx, pg, errs

async def click_call(pg):
    """同步點擊並回傳點擊前後的邏輯時鐘，用來精準量測時間成本"""
    return await pg.evaluate("() => { const b = document.querySelector('.fc-call'); const t0 = __fmb.t; const c0 = __fmb.manualCalls; if (b) b.click(); return { t0, t1: __fmb.t, c0, c1: __fmb.manualCalls }; }")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # ---- 1. 自動 Final Call、卡片出現時機、時間成本、冷卻、2 次上限、雙擊 ----
        ctx, pg, errs = await start(b)
        before = await pg.evaluate("() => ({ t: __fmb.t, card: !!document.querySelector('.fc-card') })")
        check('早於 60%：沒有最後登機卡片（不誘導點擊）', not before['card'])
        await pg.evaluate(SETUP, {'respond': 2, 'travel': 12}); await pg.wait_for_timeout(500)
        s = await pg.evaluate(STATE)
        check('60% 自動 Final Call 觸發一次並顯示卡片', s['finalLogs'] == 1 and s['card'], s['finalLogs'])
        check('卡片顯示尚未抵達與場內待處理（分開統計）', '尚未抵達1位' in s['head'].replace(' ', '').replace('\n', '') and '場內待處理' in s['head'], s['head'])
        await pg.screenshot(path=OUT + 'desktop_final_call_card.png')
        # 雙擊：只算一次
        r = await pg.evaluate("() => { const b = document.querySelector('.fc-call'); const t0 = __fmb.t; b.click(); b.click(); return { t0, t1: __fmb.t, calls: __fmb.manualCalls, rpg: __fmb.rpg }; }")
        cost = (r['t1'] - r['t0']) / r['rpg']
        check('連點兩下只廣播一次', r['calls'] == 1, r['calls'])
        check('一次廣播只花 8 遊戲秒（推進同一個邏輯時鐘）', abs(cost - 8) < 0.05, round(cost, 3))
        s = await pg.evaluate(STATE)
        check('第 1 次無回應（設定為第 2 次才回應）：不加入隊伍、未聯繫', not s['late'][0]['c'] and not s['lateInPax'], s['late'])
        check('冷卻中按鈕停用並顯示原因', s['btnDisabled'] and '冷卻' in s['why'], s['why'])
        # 冷卻結束後第 2 次 → 回應
        await pg.evaluate("() => { __fmb.t += (__fmb.rpg) * 12; }"); await pg.wait_for_timeout(300)
        r2 = await click_call(pg)
        s = await pg.evaluate(STATE)
        check('冷卻 12 秒後第 2 次廣播成功', r2['c1'] == 2, r2)
        check('第 2 次：旅客回應，排定抵達（尚未出現在隊伍）', s['late'] and s['late'][0]['c'] and not s['lateInPax'], s['late'])
        check('2 次後按鈕停用（次數用完或無待廣播旅客）', s['btnDisabled'] and ('次數' in s['why'] or '沒有需要' in s['why']), s['why'])
        check('每次手動廣播都記錄一筆，自動 Final Call 仍只有一次', s['callLogs'] == 2 and s['finalLogs'] == 1, (s['callLogs'], s['finalLogs']))
        # 等待抵達：走進隊伍、需要正常查驗，不會直接登機
        arrive_at = s['late'][0]['s']
        await pg.evaluate(f"() => {{ __fmb.t = {arrive_at} - 0.01; }}"); await pg.wait_for_timeout(600)
        s = await pg.evaluate(STATE)
        check('回應旅客依排定時間抵達，進入隊伍（非瞬移到櫃台、未直接登機）', s['lateInPax'] and s['lateInPax'][0]['state'] in ('queue', 'counter') and not s['lateInPax'][0]['boarded'], s['lateInPax'])
        check('抵達後只存在於一個集合（已從尚未抵達移除）', not s['late'], s['late'])
        await pg.screenshot(path=OUT + 'desktop_after_arrival.png')
        check('沒有程式錯誤（流程 1）', not errs, errs)
        await ctx.close()

        # ---- 2. 停用條件：無待廣播旅客、時間不足、事件視窗、暫停 ----
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12})
        await pg.evaluate("() => { __fmb.late.length = 0; }"); await pg.wait_for_timeout(500)
        s = await pg.evaluate(STATE)
        check('沒有尚未抵達的旅客：卡片仍正常、按鈕停用並說明原因', s['card'] and s['btnDisabled'] and '沒有需要' in s['why'], s['why'])
        await ctx.close()

        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(400)
        await pg.evaluate("() => { __fmb.t = __fmb.total - (__fmb.rpg) * 14; }"); await pg.wait_for_timeout(200)
        s = await pg.evaluate(STATE)
        check('剩餘不到 15 秒：按鈕停用（時間不足）', s['btnDisabled'] and '時間不足' in s['why'], s['why'])
        r = await click_call(pg)
        check('時間不足時點擊不會廣播、不扣時間', r['c1'] == 0 and r['t1'] == r['t0'], r)
        await ctx.close()

        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(400)
        if await pg.locator('.talk-first').count():  # v6.2：隨機到需要先對話的旅客時，先完成對話才有掃描按鈕
            await pg.click('.talk-first'); await pg.wait_for_timeout(150)
            i = await pg.evaluate("__fmb.modal.opts.findIndex((o) => o.good === 'best')")
            await pg.click(f'.ev2-opt >> nth={i}'); await pg.wait_for_timeout(150); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(200)
        await pg.click('.u-scan'); await pg.wait_for_timeout(50)
        s = await pg.evaluate(STATE)
        check('掃描中：按鈕停用（請先完成目前的作業）', s['btnDisabled'] and '先完成' in s['why'], s['why'])
        await pg.wait_for_timeout(2500)
        s = await pg.evaluate(STATE)
        if s['modal']:
            check('事件視窗開啟時：按鈕停用', s['btnDisabled'], s['why'])
        await ctx.close()

        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(400)
        await pg.click('.hpause'); await pg.wait_for_timeout(200)
        r = await click_call(pg)
        t_a = await pg.evaluate("__fmb.t"); await pg.wait_for_timeout(600); t_b = await pg.evaluate("__fmb.t")
        check('暫停中：不能廣播、不扣時間', r['c1'] == 0 and r['t1'] == r['t0'], r)
        check('暫停中：邏輯時鐘停止（冷卻與抵達排程一起停）', t_a == t_b, (t_a, t_b))
        await ctx.close()

        # ---- 3. 變更登機門後，廣播文字與卡片使用目前登機門 ----
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(400)
        await pg.evaluate("() => { __fmb.gate = 'B22'; }"); await pg.click('.fc-head'); await pg.wait_for_timeout(200)
        flight_line = await pg.evaluate("document.querySelector('.fc-flight')?.textContent || ''")
        check('卡片顯示目前登機門', 'B22' in flight_line and 'B16' not in flight_line, flight_line)
        await click_call(pg); await pg.wait_for_timeout(200)
        page_text = await pg.evaluate("document.body.innerText")
        check('再次廣播文字使用目前登機門與航班', 'B22 登機門' in page_text and 'FM 102' in page_text)
        check('回應旅客的姓名與「正在趕往登機門」狀態', '正在趕往登機門' in page_text)
        await pg.screenshot(path=OUT + 'desktop_reannounce_gate_change.png')
        await ctx.close()

        # ---- 4. 無回應：誠實回饋、不重骰、不加入隊伍；倒數歸零正常結算 ----
        ctx, pg, errs = await start(b, speed='3')
        seen0 = await pg.evaluate("[localStorage.getItem('fmb_seen_notice_stable'), localStorage.getItem('fmb_seen_notice_beta')]")
        await pg.evaluate(SETUP, {'respond': 0, 'travel': 12}); await pg.wait_for_timeout(300)
        await click_call(pg); await pg.wait_for_timeout(100)
        txt = await pg.evaluate("document.body.innerText")
        check('不會回應的旅客：顯示「已完成廣播，目前未收到回應」', '未收到回應' in txt)
        await pg.evaluate("() => { __fmb.t += (__fmb.rpg) * 12.5; }"); await pg.wait_for_timeout(150)
        await click_call(pg)
        s = await pg.evaluate(STATE)
        check('第 2 次仍不回應（固定條件，不重骰）', s['calls'] == 2 and s['late'] and not s['late'][0]['c'], s['late'])
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        await pg.wait_for_timeout(300)
        res = await pg.evaluate("() => { const r = window.__fmb_result; return r ? { total: r.total, boarded: r.boarded, boardable: r.boardable, notBoarded: r.waitingLeft, playerDenied: r.playerDenied, otherFlight: r.redirected, deniedDocs: r.validDenied, noShow: r.noShow, early: r.early, calls: r.manualCalls, sceneN: __fmb.pax.length } : null; }")
        ok_identity = res and res['boarded'] + res['notBoarded'] + res['playerDenied'] == res['boardable'] and res['boardable'] + res['otherFlight'] + res['deniedDocs'] == res['total']
        check('倒數歸零：正常結算一次，人數恆等式成立', bool(ok_identity), res)
        check('未抵達旅客列入結算：未抵達 1 位、含在未完成登機與應登機人數', res and res['noShow'] == 1 and res['total'] == res['sceneN'] + 1 and res['notBoarded'] >= 1, res)
        await pg.wait_for_timeout(1500)
        # 設計檢查 #6：分類人數在「本班細節」（預設收合），先點開再讀
        if await pg.locator('.r4-detail:not([open]) > summary').count(): await pg.click('.r4-detail > summary'); await pg.wait_for_timeout(200)
        page_txt = await pg.evaluate("document.body.innerText")
        check('結算畫面顯示「其中未抵達登機門 1」', '未抵達登機門 1' in page_txt)
        await pg.screenshot(path=OUT + 'desktop_result_noshow.png')
        lp = await pg.evaluate("__fmb.pax.some(p => p.id === 9001 || p.origIssue === 'late')")
        check('未抵達的旅客沒有被加入場內或登機', not lp)
        check('沒有程式錯誤（流程 4）', not errs, errs)
        saved = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1'))")
        check('存檔格式不變（沒有新增 Final Call 欄位）', not any(k in saved for k in ('manualCalls', 'lastManualAt', 'late', 'contacted')) and saved.get('flights') == 4, sorted(saved.keys()))
        seen = await pg.evaluate("[localStorage.getItem('fmb_seen_notice_stable'), localStorage.getItem('fmb_seen_notice_beta')]")
        check('整班遊玩與再次廣播不改動更新公告已讀紀錄', seen == seen0, (seen0, seen))
        await ctx.close()

        # ---- 5. 場內處理完、只剩不可能抵達的旅客：提早結束，不空等 ----
        ctx, pg, errs = await start(b, speed='3')
        await pg.evaluate(SETUP, {'respond': 0, 'travel': 12}); await pg.wait_for_timeout(200)
        await pg.evaluate("() => { const g = __fmb; g.manualCalls = 2; g.pax.forEach((p) => { if (['queue','counter','waiting'].includes(p.state)) { p.state = 'done'; p.boarded = true; p.status = 'boarded'; } }); }")
        await pg.wait_for_function("() => __fmb.ended || !!__fmb.gateClose", timeout=15000)  # Issue #45：未抵達的旅客先進關門名單
        check('只剩不會抵達、也不能再廣播的旅客：提早停止登機（進關門名單）', await pg.evaluate("(__fmb.ended || !!__fmb.gateClose) && __fmb.t < __fmb.total"))
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        r5 = await pg.evaluate("() => ({ early: __fmb_result.early, noShow: __fmb_result.noShow, score: __fmb_result.score, timeLeft: __fmb_result.timeLeft })")
        check('有旅客未抵達時：不算提前完成、沒有提前完成獎勵', r5['early'] is False and r5['noShow'] == 1, r5)
        await ctx.close()

        # ---- 5e. 廣播的 8 秒推進中發生機長事件（提前停止登機）：時間成本一致、以新截止時間判斷 ----
        # Issue #40：已聯繫的旅客在「停止登機＋延長登機 30 秒」前趕到都還能登機。
        # 趕路 78 秒：沒有機長事件時在延長登機上限前趕得上；機長事件讓停止登機提前後，超過新的上限才到 → 趕不上
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 78}); await pg.wait_for_timeout(400)
        await pg.evaluate("() => { const g = __fmb, R = g.rpg; g.t = g.total * 0.78; g.lastManualAt = null; g.globals.forEach((x) => x.fired = true); g.globals.push({ id: 'captain', at: g.t + 3 * R, fired: false }); }")
        await pg.wait_for_timeout(50)
        r = await pg.evaluate("() => { const g = __fmb, R = g.rpg; const b = document.querySelector('.fc-call'); const t0 = g.t, tot0 = g.total; b.click(); const expectTotal = Math.max(g.t + 20 * R, tot0 - 30 * R); return { cost: (g.t - t0) / R, totalShift: (tot0 - g.total) / R, expectShift: (tot0 - expectTotal) / R, modal: g.modal && g.modal.ev, spawn: g.late[0] && g.late[0].spawnAt, cutoff: g.total + 30, oldCutoff: tot0 + 30, calls: g.manualCalls }; }")
        await pg.wait_for_timeout(300)
        # 機長事件視窗開啟時對話泡泡不顯示；選擇選項、關閉視窗後，廣播結果才顯示
        await pg.click('.ev2-opt >> nth=0'); await pg.wait_for_timeout(400)
        for _ in range(3):
            nxt = pg.locator('.evcard2 .u-board')
            if await pg.evaluate("!!__fmb.modal") and await nxt.count(): await nxt.first.click(); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(400)
        txt = await pg.evaluate("document.body.innerText")
        check('機長事件視窗關閉後，才顯示廣播結果（不會被吃掉）', '最後登機通知' in txt, await pg.evaluate("!!__fmb.modal"))
        check('跨越機長事件：廣播仍只花 8 遊戲秒', abs(r['cost'] - 8) < 0.05, r)
        check('跨越機長事件：機長事件照常觸發，停止登機依既有規則提前（最多 30 秒、至少保留 20 秒）', r['modal'] == 'captain' and abs(r['totalShift'] - r['expectShift']) < 0.05 and r['totalShift'] > 0, r)
        check('跨越機長事件：原本延長登機趕得上，改以新的停止登機時間判斷為「恐怕連延長登機也趕不上」', r['spawn'] < r['oldCutoff'] and r['spawn'] >= r['cutoff'] and '恐怕連延長登機也趕不上' in txt, r)
        check('沒有程式錯誤（機長事件）', not errs, errs)
        await ctx.close()

        # ---- 5f. 剛好 60%：自動 Final Call 只觸發一次；預估抵達秒數 ----
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12})
        await pg.evaluate("() => { __fmb.t = __fmb.baseTotal * 0.6; }"); await pg.wait_for_timeout(400)
        s = await pg.evaluate(STATE)
        check('剛好 60%：自動 Final Call 觸發一次、卡片出現', s['finalLogs'] == 1 and s['card'], s['finalLogs'])
        await click_call(pg); await pg.click('.fc-head'); await pg.wait_for_timeout(200)
        eta = await pg.evaluate("document.querySelector('.fc-pax span')?.textContent || ''")
        check('卡片顯示已聯繫旅客的預估抵達秒數', '秒後抵達' in eta, eta)
        await pg.screenshot(path=OUT + 'desktop_eta.png')
        await ctx.close()

        # ---- 7. 時間平衡（PR #7 玩家實測回饋）：倒數 3:30、場內清空提早進入 Final Call、停止登機 ----
        ctx, pg, errs = await start(b)
        tm = await pg.evaluate("() => ({ txt: document.querySelector('.htime')?.textContent, sec: __fmb.flightSec, total: __fmb.total, rpg: __fmb.rpg })")
        check('東京倒數 3:00（Issue #45 由 3:30 縮短為 3:15；設計檢查方案 A 再縮短為 3:00；180 遊戲秒＝108 真實秒，1 遊戲秒＝0.6 真實秒不變）', tm['txt'] in ('03:00', '02:59') and tm['sec'] == 180 and abs(tm['total'] - 108) < 1e-9 and tm['rpg'] == 0.6, tm)
        await ctx.close()

        # 7a. 場內在 60% 前清空、仍有遲到旅客 → 提早進入最後登機（只一次），不瞬移；廣播後抵達、處理完正常結算
        CLEAR = "() => { const g = __fmb; g.globals.forEach((x) => x.fired = true); g.pax.forEach((p) => { if (['queue','counter','waiting'].includes(p.state)) { p.state = 'done'; p.boarded = true; p.status = 'boarded'; p.returnAt = undefined; p.denyAt = undefined; } }); }"
        EARLY = "(o) => { const g = __fmb; g.late = g.late.filter((l) => !l.unreachable); if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src)); Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', need: null, boarded: false, scanned: false, line: undefined }); g.late.push(p); } g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: o.respond, callTravel: o.travel, contacted: false, need: null })); g.t = g.baseTotal * o.at; }"
        ctx, pg, errs = await start(b)
        await pg.evaluate(EARLY, {'respond': 1, 'travel': 12, 'at': 0.45}); await pg.evaluate(CLEAR); await pg.wait_for_timeout(400)
        s = await pg.evaluate(STATE)
        check('60% 前場內清空、仍有遲到旅客：提早進入最後登機', s['finalLogs'] == 1 and s['fcReason'] == 'early' and s['card'], (s['finalLogs'], s['fcReason']))
        check('提早進入時遲到旅客不會瞬間出現（仍在尚未抵達名單）', s['late'] and not s['lateInPax'], s['late'])
        check('提早進入時卡片自動展開、可以再次廣播', await pg.evaluate("!!document.querySelector('.fc-card.open')") and s['btnDisabled'] is False, s['why'])
        check('提早進入時顯示「停止登機」按鈕', s['stopBtn'])
        txt = await pg.evaluate("document.body.innerText")
        check('提早廣播文字說明場內已處理完畢', '場內旅客已處理完畢' in txt)
        await pg.screenshot(path=OUT + 'desktop_early_final_call.png')
        await click_call(pg); await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT + 'desktop_early_called.png')
        await pg.wait_for_function("() => __fmb.pax.some((p) => p.id === 9001 || p.origIssue === 'late')", timeout=20000)
        s = await pg.evaluate(STATE)
        check('已聯繫的旅客依排定時間抵達、進入隊伍', s['lateInPax'] and s['lateInPax'][0]['state'] in ('queue', 'counter') and not s['lateInPax'][0]['boarded'], s['lateInPax'])
        await pg.evaluate("() => { __fmb.t = Math.max(__fmb.t, __fmb.baseTotal * 0.6 + 0.3); }"); await pg.wait_for_timeout(300)
        s = await pg.evaluate(STATE)
        check('之後跨過 60%：自動最後登機不會再觸發第二次', s['finalLogs'] == 1, s['finalLogs'])
        await pg.wait_for_function("() => __fmb.pax.some((p) => p.state === 'counter' && (p.id === 9001 || p.origIssue === 'late'))", timeout=15000)
        # v6.2（Issue #9）：遲到旅客屬於「有話想說」的旅客，先對話（選最佳回應）再掃描。
        # 依畫面實際狀態逐步處理（對話／事件視窗可能晚一點才出現），避免時間差造成點擊被擋住。
        for _ in range(40):
            if await pg.evaluate("!!window.__fmb_result"): break
            m = await pg.evaluate("() => __fmb.modal ? { phase: __fmb.modal.phase || '', best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
            if m:
                if await pg.locator('.ev2-opt').count():
                    await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
                elif await pg.locator('.ubtn.u-board.wide').count(): await pg.click('.ubtn.u-board.wide')
                elif await pg.locator('.evcard2 .u-board').count(): await pg.click('.evcard2 .u-board')
            elif await pg.evaluate("__fmb.scanning"): pass
            elif await pg.locator('.talk-first').count(): await pg.click('.talk-first')
            elif await pg.evaluate("(() => { const c = __fmb.pax.find((x) => x.state === 'counter'); return !!c && !c.scanned; })()") and await pg.locator('.act2 .u-scan').count():
                await pg.click('.act2 .u-scan')
            elif await pg.locator('.act-grid .u-board').count(): await pg.click('.act-grid .u-board')
            await pg.wait_for_timeout(250)
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        r7 = await pg.evaluate("() => { const r = __fmb_result; return { early: r.early, noShow: r.noShow, boarded: r.boarded, boardable: r.boardable, notBoarded: r.waitingLeft, playerDenied: r.playerDenied, total: r.total, otherFlight: r.redirected, deniedDocs: r.validDenied }; }")
        check('遲到旅客最後到場並完成登機：未抵達 0、人數恆等式成立', r7['noShow'] == 0 and r7['boarded'] + r7['notBoarded'] + r7['playerDenied'] == r7['boardable'] and r7['boardable'] + r7['otherFlight'] + r7['deniedDocs'] == r7['total'], r7)
        check('沒有程式錯誤（提早進入最後登機）', not errs, errs)
        await ctx.close()

        # 7b. 停止登機：不會回應的旅客，玩家自行停止登機 → 列為未抵達、無提前完成獎勵、人數恆等式成立
        ctx, pg, errs = await start(b)
        await pg.evaluate(EARLY, {'respond': 0, 'travel': 12, 'at': 0.45}); await pg.evaluate(CLEAR); await pg.wait_for_timeout(400)
        await click_call(pg); await pg.wait_for_timeout(300)
        s = await pg.evaluate(STATE)
        check('無回應後仍顯示「停止登機」，不必空等到倒數歸零', s['stopBtn'] and not s['ended'], s)
        await pg.screenshot(path=OUT + 'desktop_stop_boarding.png')
        t_before = await pg.evaluate("__fmb.t")
        await pg.click('.u-stop')
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        r = await pg.evaluate("() => { const r = __fmb_result; return { early: r.early, noShow: r.noShow, boarded: r.boarded, boardable: r.boardable, notBoarded: r.waitingLeft, playerDenied: r.playerDenied, total: r.total, otherFlight: r.redirected, deniedDocs: r.validDenied, timeLeft: r.timeLeft, log: r.log.filter((x) => x.includes('停止登機')) }; }")
        check('按「停止登機」立即結算一次', r['log'] and r['timeLeft'] > 0, r)
        check('停止登機：未抵達 1 位、不算提前完成（沒有提前完成獎勵）', r['noShow'] == 1 and r['early'] is False, r)
        check('停止登機：人數恆等式成立', r['boarded'] + r['notBoarded'] + r['playerDenied'] == r['boardable'] and r['boardable'] + r['otherFlight'] + r['deniedDocs'] == r['total'], r)
        check('沒有程式錯誤（停止登機）', not errs, errs)
        await ctx.close()

        # 7c. 沒有遲到旅客、場內在 60% 前清空 → 正常提早結算，不強制廣播
        ctx, pg, errs = await start(b)
        await pg.evaluate("() => { const g = __fmb; g.late.length = 0; g.t = g.baseTotal * 0.45; }"); await pg.evaluate(CLEAR)
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        r = await pg.evaluate("() => ({ early: __fmb_result.early, fc: !!__fmb.finalCalled, noShow: __fmb_result.noShow, timeLeft: __fmb_result.timeLeft })")
        check('沒有遲到旅客：場內清空即提前完成（有提前完成獎勵），不觸發最後登機', r['early'] is True and not r['fc'] and r['noShow'] == 0 and r['timeLeft'] > 0, r)
        await ctx.close()

        # 7d. 停止登機按鈕在手機橫向的位置與觸控高度
        for w, h in [(932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]:
            ctx, pg, errs = await start(b, {'width': w, 'height': h}, True)
            await pg.evaluate(EARLY, {'respond': 0, 'travel': 12, 'at': 0.45}); await pg.evaluate(CLEAR); await pg.wait_for_timeout(500)
            m = await pg.evaluate("""() => { const e = document.querySelector('.u-stop'); if (!e) return null; const r = e.getBoundingClientRect(); const c = document.querySelector('.fc-card').getBoundingClientRect();
              const hit = !(r.right <= c.left || c.right <= r.left || r.bottom <= c.top || c.bottom <= r.top);
              return { h: r.height, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hitCard: hit, font: parseFloat(getComputedStyle(e.querySelector('small')).fontSize) }; }""")
            check(f'{w}×{h}：「停止登機」在畫面內、不被卡片遮住、觸控高度 ≥ 44', m and m['inView'] and not m['hitCard'] and m['h'] >= 44, m)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_stop.png')
            check(f'{w}×{h}：沒有程式錯誤（停止登機）', not errs, errs)
            await ctx.close()

        # ---- 6. 5 種手機尺寸：卡片位置、觸控高度、不遮擋主要操作與地勤對話 ----
        for w, h in [(932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]:
            ctx, pg, errs = await start(b, {'width': w, 'height': h}, True)
            await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(500)
            m = await pg.evaluate("""() => {
              const r = (e) => e.getBoundingClientRect(); const card = r(document.querySelector('.fc-card'));
              const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
              const ctrls = [...document.querySelectorAll('.act2 .ubtn, .act-grid .ubtn, .panel2, .hpause, .hcard')].map(r);
              const bubble = document.querySelector('.say2, .speech, .staff-say, .sbubble');
              const btn = r(document.querySelector('.fc-call')), head = r(document.querySelector('.fc-head'));
              const fs = [...document.querySelectorAll('.fc-card b, .fc-card span, .fc-card small, .fc-card i')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) > 0).map(e => parseFloat(getComputedStyle(e).fontSize) * (r(e).height / (e.offsetHeight || 1)));
              const arrow = document.querySelector('.fc-head i'); if (arrow) { const af = parseFloat(getComputedStyle(arrow, '::after').fontSize); if (af > 0) fs.push(af * (r(document.querySelector('.fc-card')).height / (document.querySelector('.fc-card').offsetHeight || 1))); }
              return { inView: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight,
                       hitsCtrl: ctrls.some((c) => hit(card, c)), btnH: btn.height, btnW: btn.width, headH: head.height, minFont: Math.min(...fs),
                       // 12/30 Iris 精簡卡片：標籤「最後登機・未抵達／場內」＋喇叭圖示按鈕（aria-label 含剩餘次數）
                       tag: document.querySelector('.fc-head').innerText.replace(/\\s+/g, ''), tagAria: document.querySelector('.fc-head').getAttribute('aria-label') || '',
                       spk: document.querySelector('.fc-call').classList.contains('fc-spk'), aria: document.querySelector('.fc-call').getAttribute('aria-label') || '' };
            }""")
            check(f'{w}×{h}：卡片在畫面內', m['inView'])
            check(f'{w}×{h}：卡片不遮擋 HUD、操作按鈕與旅客資訊面板', not m['hitsCtrl'])
            # 12/30 Iris：大的「再次廣播」按鈕換成小喇叭圖示按鈕，點擊範圍 ≥ 32×32 CSS px；展開列（標籤）仍 ≥ 44
            check(f'{w}×{h}：喇叭按鈕點擊範圍 ≥ 32×32 CSS px、展開列觸控高度 ≥ 44 CSS px', m['spk'] and m['btnH'] >= 32 and m['btnW'] >= 32 and m['headH'] >= 44, (round(m['btnH'], 1), round(m['btnW'], 1), round(m['headH'], 1)))
            check(f'{w}×{h}：精簡卡片「最後登機・未抵達／場內」，標籤與喇叭有無障礙標籤', re.fullmatch(r'最後登機・\d+／\d+▾', m['tag']) and '未抵達' in m['tagAria'] and '場內' in m['tagAria'] and re.search(r'再次廣播（剩 \d+ 次）', m['aria']), (m['tag'], m['tagAria'], m['aria']))
            check(f'{w}×{h}：卡片文字 ≥ 12 CSS px', m['minFont'] >= 12, round(m['minFont'], 1))
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_card.png')
            await pg.click('.fc-head'); await pg.wait_for_timeout(200)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_open.png')
            mo = await pg.evaluate("""() => { const c = document.querySelector('.fc-card'); const r = c.getBoundingClientRect(); const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
              return { open: c.classList.contains('open'), body: c.querySelector('.fc-body')?.innerText || '', inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
                hitsCtrl: [...document.querySelectorAll('.act2 .ubtn, .act-grid .ubtn, .panel2, .hpause, .hcard')].some((e) => hit(r, e.getBoundingClientRect())) }; }""")
            check(f'{w}×{h}：展開詳情顯示未抵達／場內人數與廣播狀態，卡片在畫面內、不遮擋操作區', mo['open'] and re.search(r'未抵達 \d+ 位・場內 \d+ 位', mo['body']) and '再次廣播' in mo['body'] and mo['inView'] and not mo['hitsCtrl'], mo)
            await pg.click('.fc-head'); await pg.wait_for_timeout(100)
            await click_call(pg); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_called.png')
            check(f'{w}×{h}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
