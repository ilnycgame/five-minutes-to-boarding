"""Final Call Phase 1 瀏覽器情境測試（Issue #5 C 節驗收案例）
用法：python3 tools/final_call_playwright.py <dist/index.html> <截圖資料夾>
使用 ?speed= 測試模式開放的 window.__fmb 操作遊戲狀態；按鈕一律透過畫面上的 .fc-call 觸發。
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

FILE, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
SAVE = {'xp': 5000, 'tutorialSeen': True, 'flights': 3, 'staff': 'm', 'coins': 50}
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

# 確保本班有 1 位可控制的遲到旅客；t 設在 Final Call 前一點點
SETUP = """(o) => { const g = __fmb;
  if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src));
    Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', boarded: false, scanned: false, line: undefined });
    g.late.push(p); }
  g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: o.respond, callTravel: o.travel, contacted: false }));
  g.t = g.baseTotal * 0.7 - 0.05; }"""
STATE = """() => { const g = __fmb; return { t: g.t, total: g.total, rpg: g.baseTotal / 300, calls: g.manualCalls, finalLogs: g.log.filter((x) => x === '最後登機廣播').length,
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
    await pg.click('text=開始值勤'); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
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
        check('早於 70%：沒有最後登機卡片（不誘導點擊）', not before['card'])
        await pg.evaluate(SETUP, {'respond': 2, 'travel': 12}); await pg.wait_for_timeout(500)
        s = await pg.evaluate(STATE)
        check('70% 自動 Final Call 觸發一次並顯示卡片', s['finalLogs'] == 1 and s['card'], s['finalLogs'])
        check('卡片顯示尚未抵達與場內待處理（分開統計）', '尚未抵達1位' in s['head'].replace(' ', '').replace('\n', '') and '場內待處理' in s['head'], s['head'])
        await pg.screenshot(path=OUT + 'desktop_final_call_card.png')
        # 雙擊：只算一次
        r = await pg.evaluate("() => { const b = document.querySelector('.fc-call'); const t0 = __fmb.t; b.click(); b.click(); return { t0, t1: __fmb.t, calls: __fmb.manualCalls, rpg: __fmb.baseTotal / 300 }; }")
        cost = (r['t1'] - r['t0']) / r['rpg']
        check('連點兩下只廣播一次', r['calls'] == 1, r['calls'])
        check('一次廣播只花 8 遊戲秒（推進同一個邏輯時鐘）', abs(cost - 8) < 0.05, round(cost, 3))
        s = await pg.evaluate(STATE)
        check('第 1 次無回應（設定為第 2 次才回應）：不加入隊伍、未聯繫', not s['late'][0]['c'] and not s['lateInPax'], s['late'])
        check('冷卻中按鈕停用並顯示原因', s['btnDisabled'] and '冷卻' in s['why'], s['why'])
        # 冷卻結束後第 2 次 → 回應
        await pg.evaluate("() => { __fmb.t += (__fmb.baseTotal / 300) * 12; }"); await pg.wait_for_timeout(300)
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
        await pg.evaluate("() => { __fmb.t = __fmb.total - (__fmb.baseTotal / 300) * 14; }"); await pg.wait_for_timeout(200)
        s = await pg.evaluate(STATE)
        check('剩餘不到 15 秒：按鈕停用（時間不足）', s['btnDisabled'] and '時間不足' in s['why'], s['why'])
        r = await click_call(pg)
        check('時間不足時點擊不會廣播、不扣時間', r['c1'] == 0 and r['t1'] == r['t0'], r)
        await ctx.close()

        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12}); await pg.wait_for_timeout(400)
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
        await pg.evaluate("() => { __fmb.t += (__fmb.baseTotal / 300) * 12.5; }"); await pg.wait_for_timeout(150)
        await click_call(pg)
        s = await pg.evaluate(STATE)
        check('第 2 次仍不回應（固定條件，不重骰）', s['calls'] == 2 and s['late'] and not s['late'][0]['c'], s['late'])
        await pg.wait_for_function("() => !!window.__fmb_result", timeout=60000)
        await pg.wait_for_timeout(300)
        res = await pg.evaluate("() => { const r = window.__fmb_result; return r ? { total: r.total, boarded: r.boarded, boardable: r.boardable, notBoarded: r.waitingLeft, playerDenied: r.playerDenied, otherFlight: r.redirected, deniedDocs: r.validDenied, noShow: r.noShow, early: r.early, calls: r.manualCalls, sceneN: __fmb.pax.length } : null; }")
        ok_identity = res and res['boarded'] + res['notBoarded'] + res['playerDenied'] == res['boardable'] and res['boardable'] + res['otherFlight'] + res['deniedDocs'] == res['total']
        check('倒數歸零：正常結算一次，人數恆等式成立', bool(ok_identity), res)
        check('未抵達旅客列入結算：未抵達 1 位、含在未完成登機與應登機人數', res and res['noShow'] == 1 and res['total'] == res['sceneN'] + 1 and res['notBoarded'] >= 1, res)
        await pg.wait_for_timeout(1500)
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
        await pg.wait_for_function("() => __fmb.ended", timeout=15000)
        check('只剩不會抵達、也不能再廣播的旅客：提早結束登機', await pg.evaluate("__fmb.ended && __fmb.t < __fmb.total"))
        await pg.wait_for_function("() => !!window.__fmb_result", timeout=15000)
        r5 = await pg.evaluate("() => ({ early: __fmb_result.early, noShow: __fmb_result.noShow, score: __fmb_result.score, timeLeft: __fmb_result.timeLeft })")
        check('有旅客未抵達時：不算提前完成、沒有提前完成獎勵', r5['early'] is False and r5['noShow'] == 1, r5)
        await ctx.close()

        # ---- 5e. 廣播的 8 秒推進中發生機長事件（提前停止登機）：時間成本一致、以新截止時間判斷 ----
        # 趕路 18 秒：沒有機長事件時趕得上；機長事件讓停止登機變成「現在＋20 秒」後，截止前 6 秒才到 → 趕不上
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 18}); await pg.wait_for_timeout(400)
        await pg.evaluate("() => { const g = __fmb, R = g.baseTotal / 300; g.t = g.total * 0.85; g.lastManualAt = null; g.globals.forEach((x) => x.fired = true); g.globals.push({ id: 'captain', at: g.t + 3 * R, fired: false }); }")
        await pg.wait_for_timeout(50)
        r = await pg.evaluate("() => { const g = __fmb, R = g.baseTotal / 300; const b = document.querySelector('.fc-call'); const t0 = g.t, tot0 = g.total; b.click(); const expectTotal = Math.max(g.t + 20 * R, tot0 - 30 * R); return { cost: (g.t - t0) / R, totalShift: (tot0 - g.total) / R, expectShift: (tot0 - expectTotal) / R, modal: g.modal && g.modal.ev, spawn: g.late[0] && g.late[0].spawnAt, cutoff: g.total - 6 * R, oldCutoff: tot0 - 6 * R, calls: g.manualCalls }; }")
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
        check('跨越機長事件：原本趕得上，改以新的停止登機時間判斷為「恐怕趕不上」', r['spawn'] < r['oldCutoff'] and r['spawn'] >= r['cutoff'] and '恐怕趕不上' in txt, r)
        check('沒有程式錯誤（機長事件）', not errs, errs)
        await ctx.close()

        # ---- 5f. 剛好 70%：自動 Final Call 只觸發一次；預估抵達秒數 ----
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {'respond': 1, 'travel': 12})
        await pg.evaluate("() => { __fmb.t = __fmb.baseTotal * 0.7; }"); await pg.wait_for_timeout(400)
        s = await pg.evaluate(STATE)
        check('剛好 70%：自動 Final Call 觸發一次、卡片出現', s['finalLogs'] == 1 and s['card'], s['finalLogs'])
        await click_call(pg); await pg.click('.fc-head'); await pg.wait_for_timeout(200)
        eta = await pg.evaluate("document.querySelector('.fc-pax span')?.textContent || ''")
        check('卡片顯示已聯繫旅客的預估抵達秒數', '秒後抵達' in eta, eta)
        await pg.screenshot(path=OUT + 'desktop_eta.png')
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
                       hitsCtrl: ctrls.some((c) => hit(card, c)), btnH: btn.height, headH: head.height, minFont: Math.min(...fs) };
            }""")
            check(f'{w}×{h}：卡片在畫面內', m['inView'])
            check(f'{w}×{h}：卡片不遮擋 HUD、操作按鈕與旅客資訊面板', not m['hitsCtrl'])
            check(f'{w}×{h}：廣播鈕與展開列觸控高度 ≥ 44 CSS px', m['btnH'] >= 44 and m['headH'] >= 44, (round(m['btnH'], 1), round(m['headH'], 1)))
            check(f'{w}×{h}：卡片文字 ≥ 12 CSS px', m['minFont'] >= 12, round(m['minFont'], 1))
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_card.png')
            await pg.click('.fc-head'); await pg.wait_for_timeout(200)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_open.png')
            await pg.click('.fc-head'); await pg.wait_for_timeout(100)
            await click_call(pg); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_called.png')
            check(f'{w}×{h}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
