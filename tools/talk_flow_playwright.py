"""先對話再掃描（Issue #9）瀏覽器情境測試
用法：python3 tools/talk_flow_playwright.py <dist/index.html> <截圖資料夾>
用 ?speed=2 讓遊戲提供 window.__fmb（只在測試網址出現），把櫃檯旅客設定成指定情境後，只用畫面按鈕操作。
"""
import asyncio, json, os, sys
AUTO_CLOSE = "(() => { if (window.__acIv) return; window.__acIv = setInterval(() => { if (window.__fmb_result) { clearInterval(window.__acIv); return; } if (!window.__fmb || !__fmb.gateClose) return; const rep = document.querySelector('.gc-report:not([disabled])'); if (rep) { rep.click(); return; } const go = document.querySelector('.gc-row:not(.done) .gc-go'); if (go) { go.click(); return; } const who = [...document.querySelectorAll('.gc-row.open:not(.done) .gc-who')].find((b) => b.getAttribute('aria-expanded') !== 'true'); if (who) who.click(); }, 300); })()"  # Issue #45：所有航線停止登機後若有未登機旅客會先進關艙面板；這裡照玩家操作自動處理完名單再結算
from playwright.async_api import async_playwright

FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2].rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + FILE + '?speed=2'
SAVE = {'coins': 500, 'xp': 3500, 'flights': 20, 'tutorialSeen': True, 'staff': 'm'}
results = []
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

UI = """() => { const g = __fmb; const p = g.pax.find((x) => x.state === 'counter');
  const txt = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.trim());
  return { id: p && p.id, talked: p && !!p.talked, scanned: p && p.scanned, issue: p && p.issue, status: p && p.status, state: p && p.state,
    scanBtn: !!document.querySelector('.act2 .u-scan'), talkBtn: !!document.querySelector('.u-talk'), talkFirst: !!document.querySelector('.talk-first'),
    grid: txt('.act-grid .ubtn'), note: document.querySelector('.ps-note')?.textContent || '', steps: txt('.stepper .step'), cur: txt('.stepper .step.cur'), tag: document.querySelector('.step-tag')?.textContent || '',
    modal: g.modal ? { kind: g.modal.kind, phase: g.modal.phase } : null, score: g.score, talkTotal: g.talkTotal, talkGood: g.talkGood, scanning: !!g.scanning }; }"""

# 把目前櫃檯旅客改成指定情境（只改這位旅客的資料，不動其他旅客）
SETUP = """(o) => { const g = __fmb; g.globals.forEach((x) => x.fired = true); const p = g.pax.find((x) => x.state === 'counter');
  Object.assign(p, { featured: o.featured, featuredTitle: o.featured ? '測試故事' : undefined, need: o.need || null, issue: o.issue || null, origIssue: o.issue || null,
    talked: false, scanned: false, status: 'pending', group: o.group ?? 1, flightNo: g.pax[1].flightNo === p.flightNo ? p.flightNo : p.flightNo, line: '…' });
  if (o.issue !== 'wrongGate') { p.flightNo = g.pax.find((x) => x.origIssue !== 'wrongGate').flightNo; }
  return p.id; }"""

async def start(b, vp=None, mob=False):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(150)
    await pg.evaluate(f"localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(SAVE)})); localStorage.setItem('fmb_seen_notice_stable','9.9.9')")
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
    await pg.wait_for_function("() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')", timeout=15000)
    return ctx, pg, errs

async def pick(pg, good):
    """在目前的選擇視窗中，點指定好壞的選項（以遊戲資料找出它在畫面上的位置）"""
    i = await pg.evaluate("(g0) => __fmb.modal.opts.findIndex((o) => o.good === g0)", good)
    if i < 0: i = 0
    await pg.click(f'.ev2-opt >> nth={i}'); await pg.wait_for_timeout(150)

async def finish_pax(pg, prefer='best'):
    """用畫面按鈕把櫃檯旅客處理到離開櫃檯（掃描 → 事件 → 判斷），回傳最後狀態；過程中不會卡住"""
    pid = await pg.evaluate("__fmb.pax.find((x) => x.state === 'counter').id")
    for _ in range(25):
        s = await pg.evaluate(UI)
        if s['id'] != pid: break
        if s['modal']:
            if s['modal']['phase'] == 'choose': await pick(pg, prefer)
            else: await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(150)
            continue
        if s['scanning']: await pg.wait_for_timeout(300); continue
        if s['talkFirst']: await pg.click('.talk-first'); await pg.wait_for_timeout(150); continue
        if s['scanBtn']: await pg.click('.act2 .u-scan'); await pg.wait_for_timeout(200); continue
        if s['grid']:
            right = await pg.evaluate("() => { const g = __fmb; const p = g.pax.find((x) => x.state === 'counter'); const groups = Math.max(...g.pax.map((x) => x.group)); const openAt = p.group <= 1 ? 0 : ((p.group - 1) / groups) * 0.6 * g.baseTotal; return p.need ? 'assist' : g.t < openAt ? 'hold' : 'board'; }")
            await pg.click({'board': '.act-grid .u-board', 'hold': '.act-grid .u-holdpink', 'assist': '.act-grid .u-assist'}[right]); await pg.wait_for_timeout(250); continue
        await pg.wait_for_timeout(200)
    return await pg.evaluate("(id) => { const p = __fmb.pax.find((x) => x.id === id); return { state: p.state, status: p.status, boarded: !!p.boarded, talked: !!p.talked, scanned: p.scanned }; }", pid)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # 1. 一般旅客：只有掃描，沒有對話按鈕；掃描後 3 個處理按鈕，沒有對話
        ctx, pg, errs = await start(b)
        await pg.evaluate(SETUP, {})
        await pg.wait_for_timeout(200)
        s = await pg.evaluate(UI)
        check('一般旅客：只顯示「掃描登機證」', s['scanBtn'] and not s['talkBtn'] and not s['talkFirst'], s)
        # 設計檢查第 9 項：值勤中不再有獨立步驟列，步驟併進大按鈕的小字（例如「步驟 1/2」）
        check('一般旅客：步驟只有掃描與完成登機（沒有對話步驟）＝按鈕小字「步驟 1/2」、沒有獨立步驟列', not s['steps'] and s['tag'] == '步驟 1/2', [s['steps'], s['tag']])
        check('一般旅客：登機證提示「請先掃描登機證」', '請先掃描登機證' in s['note'], s['note'])
        await pg.screenshot(path=OUT + 'desktop_plain_before.png')
        score0 = s['score']
        await pg.click('.act2 .u-scan'); await pg.wait_for_function("() => { const p = __fmb.pax.find((x) => x.state === 'counter'); return p && p.scanned && !__fmb.scanning; }", timeout=10000)
        s = await pg.evaluate(UI)
        check('掃描後：3 個處理按鈕，沒有「與旅客對話」', s['grid'] == ['確認登機', '請旅客稍候', '安排登機協助'] and not s['talkBtn'], s['grid'])
        await pg.screenshot(path=OUT + 'desktop_plain_scanned.png')
        r = await finish_pax(pg)
        check('一般旅客：不對話也能正常完成登機', r['boarded'] and not r['talked'], r)
        s = await pg.evaluate(UI)
        check('一般旅客：沒有對話不會扣分（分數只來自正確處理）', s['score'] > score0 and s['talkTotal'] == 0, (score0, s['score']))
        check('沒有程式錯誤（一般旅客）', not errs, errs)
        await ctx.close()

        # 2. 需要對話的旅客：先對話（掃描暫時不出現）→ 最佳／普通／不佳都能繼續掃描並完成查驗
        # 方案 C（使用者選定）：今日故事 ★、語言／行動協助、輪椅才先對話
        cases = [
            ('今日故事：想坐在一起的情侶＋換座位（最佳回應）', {'featured': 'couple', 'issue': 'seatChange'}, 'best'),
            ('今日故事：想坐在一起的情侶＋換座位（普通回應）', {'featured': 'couple', 'issue': 'seatChange'}, 'ok'),
            ('今日故事：急著出差的旅客＋趕到登機門（不佳回應）', {'featured': 'business_trip', 'issue': 'late'}, 'bad'),
            ('今日故事：帶孩子的家長＋座位重複（最佳回應）', {'featured': 'family_trip', 'issue': 'dupSeat'}, 'best'),
            ('今日故事：外國旅客走錯登機門（最佳回應，對話後自動掃描）', {'featured': 'lost_foreigner', 'issue': 'wrongGate'}, 'best'),
            ('今日故事：第一次搭飛機的阿嬤（最佳回應）', {'featured': 'grandma', 'need': 'elderly', 'group': 0}, 'best'),
            ('語言協助（最佳回應）', {'need': 'language', 'group': 0}, 'best'),
            ('語言協助（不佳回應）', {'need': 'language', 'group': 0}, 'bad'),
            ('行動協助：年長旅客（普通回應）', {'need': 'elderly', 'group': 0}, 'ok'),
            ('輪椅協助（最佳回應）', {'issue': 'wheelchair', 'group': 0}, 'best'),
        ]
        for name, o, good in cases:
            ctx, pg, errs = await start(b)
            await pg.evaluate(SETUP, o); await pg.wait_for_timeout(200)
            s = await pg.evaluate(UI)
            check(f'{name}：進櫃檯只顯示「與旅客對話」，掃描暫時不出現', s['talkFirst'] and not s['scanBtn'] and not s['grid'], s)
            check(f'{name}：提示「旅客有話想說」', '旅客有話想說' in s['note'] and '旅客有話想說' in await pg.evaluate("document.querySelector('.talk-first')?.textContent || ''"), s['note'])
            check(f'{name}：步驟先「與旅客對話」（大按鈕是「與旅客對話」，小字「步驟 1/3」以上）', s['talkFirst'] and not s['steps'] and s['tag'].startswith('步驟 1/') and int(s['tag'].split('/')[1]) >= 3, [s['steps'], s['tag']])
            # 直接呼叫掃描也不會開始（防止繞過）
            await pg.keyboard.press('Space'); await pg.wait_for_timeout(100)
            check(f'{name}：對話前無法開始掃描', not (await pg.evaluate(UI))['scanning'] and not (await pg.evaluate(UI))['scanned'])
            if good == 'best' and 'couple' in json.dumps(o): await pg.screenshot(path=OUT + 'desktop_talk_before.png')
            sc0 = s['score']
            await pg.click('.talk-first'); await pg.wait_for_timeout(200)
            s = await pg.evaluate(UI)
            check(f'{name}：開啟對話（3 個選項）', s['modal'] == {'kind': 'talk', 'phase': 'choose'} and await pg.locator('.ev2-opt').count() == 3, s['modal'])
            if good == 'best' and 'couple' in json.dumps(o): await pg.screenshot(path=OUT + 'desktop_talk_choose.png')
            await pick(pg, good)
            if good == 'best' and 'couple' in json.dumps(o): await pg.screenshot(path=OUT + 'desktop_talk_result.png')
            nxt = await pg.evaluate("document.querySelector('.ev2-result .next-step')?.textContent || ''")
            check(f'{name}：結果說明下一步', ('掃描' in nxt) or ('協助' in nxt), nxt)
            await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(250)
            s = await pg.evaluate(UI)
            exp = {'best': 20, 'ok': 0, 'bad': -15}[good]
            check(f'{name}：對話計分（最佳 +20、普通 0、不佳 −15）', s['score'] - sc0 == exp and s['talkTotal'] == 1, (s['score'] - sc0, exp))
            check(f'{name}：對話後不再出現對話按鈕，可以掃描（或已自動開始掃描）', not s['talkFirst'] and not s['talkBtn'] and (s['scanBtn'] or s['scanning'] or s['scanned']), s)
            if good == 'best' and 'couple' in json.dumps(o): await pg.screenshot(path=OUT + 'desktop_talk_after.png')
            r = await finish_pax(pg, 'best')
            check(f'{name}：仍需完成查驗，旅客最後離開櫃檯（不會卡住）', r['scanned'] or r['state'] != 'counter', r)
            check(f'{name}：沒有程式錯誤', not errs, errs)
            await ctx.close()

        # 2b. 一般異常旅客（非今日故事、無協助需求）：直接掃描，掃描後才出現突發事件，照原本流程處理
        for name, iss in [('隨身行李超出限制', 'bigBag'), ('找不到護照', 'passport'), ('旅客趕到登機門', 'late'), ('登機證掃描失敗', 'scanFail'), ('旅客走錯登機門', 'wrongGate')]:
            ctx, pg, errs = await start(b)
            await pg.evaluate(SETUP, {'issue': iss}); await pg.wait_for_timeout(200)
            s = await pg.evaluate(UI)
            check(f'{name}（一般旅客）：直接顯示「掃描登機證」，不需要先對話', s['scanBtn'] and not s['talkFirst'] and not s['talkBtn'], s)
            await pg.click('.act2 .u-scan'); await pg.wait_for_function("() => __fmb.modal && __fmb.modal.phase === 'choose'", timeout=10000)
            check(f'{name}（一般旅客）：掃描後出現突發事件', (await pg.evaluate("__fmb.modal.kind")) == 'pax')
            if iss == 'bigBag': await pg.wait_for_selector('.evcard2'); await pg.wait_for_timeout(300); await pg.screenshot(path=OUT + 'desktop_issue_after_scan.png')
            r = await finish_pax(pg, 'best')
            check(f'{name}（一般旅客）：事件處理後離開櫃檯、沒有對話', r['state'] != 'counter' and not r['talked'], r)
            check(f'{name}（一般旅客）：沒有程式錯誤', not errs, errs)
            await ctx.close()

        # 3. 對話後請旅客稍候 → 回到櫃檯：不需要重做對話，直接掃描
        ctx, pg, errs = await start(b)
        groups = await pg.evaluate("Math.max(...__fmb.pax.map((x) => x.group))")
        await pg.evaluate(SETUP, {'featured': 'couple', 'issue': 'seatChange', 'group': groups}); await pg.wait_for_timeout(200)
        pid = (await pg.evaluate(UI))['id']
        await pg.click('.talk-first'); await pick(pg, 'best'); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(200)
        await pg.click('.act2 .u-scan'); await pg.wait_for_function("() => __fmb.modal && __fmb.modal.phase === 'choose'", timeout=10000)
        await pick(pg, 'best'); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(250)
        await pg.click('.act-grid .u-holdpink'); await pg.wait_for_timeout(300)
        st = await pg.evaluate("(id) => { const p = __fmb.pax.find((x) => x.id === id); return { state: p.state, talked: !!p.talked, scanned: p.scanned }; }", pid)
        check('需要對話的旅客：組別未開始 → 請旅客稍候，到候機區', st['state'] == 'waiting' and st['talked'], st)
        # 其他旅客都先處理掉，讓他回到櫃檯
        await pg.evaluate("(id) => { const g = __fmb; g.pax.forEach((p) => { if (p.id !== id && ['queue','counter'].includes(p.state)) { p.state = 'done'; p.boarded = true; p.status = 'boarded'; } }); const p = g.pax.find((x) => x.id === id); p.returnAt = g.t + 0.2; g.t = Math.max(g.t, g.baseTotal * 0.6); }", pid)
        await pg.wait_for_function("(id) => __fmb.pax.find((x) => x.id === id).state === 'counter'", arg=pid, timeout=15000)
        s = await pg.evaluate(UI)
        check('回到櫃檯：不需要重做同一段對話，直接顯示「掃描登機證」', s['id'] == pid and s['scanBtn'] and not s['talkFirst'] and s['talkTotal'] == 1, s)
        check('回到櫃檯：步驟顯示對話已完成（小字「步驟 2/…」）', s['tag'].startswith('步驟 2/'), [s['steps'], s['tag']])
        r = await finish_pax(pg)
        check('回到櫃檯後：掃描、確認登機完成', r['boarded'], r)
        check('沒有程式錯誤（稍候後回到櫃檯）', not errs, errs)
        await ctx.close()

        # 4. 一班完整遊玩：所有需要對話的旅客都先對話、一般旅客都沒對話，航班正常結算
        ctx, pg, errs = await start(b)
        await pg.evaluate("() => __fmb.globals.forEach((x) => x.fired = true)")
        need_cnt = await pg.evaluate("() => __fmb.pax.filter((p) => !!p.featured || !!p.need || p.origIssue === 'wheelchair').length")
        talked_plain = 0
        for _ in range(60):
            if await pg.evaluate("!!window.__fmb_result || __fmb.ended || !!__fmb.gateClose"): break
            has = await pg.evaluate("__fmb.pax.some((x) => x.state === 'counter')")
            if not has:
                await pg.evaluate("() => { const g = __fmb; const w = g.pax.filter((p) => p.state === 'waiting' && p.returnAt !== undefined); if (w.length) g.t = Math.max(g.t, Math.min(...w.map((p) => p.returnAt))); }")
                await pg.wait_for_timeout(300); continue
            await finish_pax(pg, 'best')
        await pg.evaluate(AUTO_CLOSE); await pg.wait_for_function("() => !!window.__fmb_result", timeout=120000)
        r = await pg.evaluate("() => ({ talkTotal: __fmb_result.talkTotal, talkGood: __fmb_result.talkGood, boarded: __fmb_result.boarded, boardable: __fmb_result.boardable, total: __fmb_result.total, missions: __fmb_result.missions })")
        plain_talked = await pg.evaluate("() => __fmb.pax.filter((p) => p.talked && !(p.featured || p.need || p.origIssue === 'wheelchair')).length")
        check('完整一班：對話次數＝需要對話的旅客人數，一般旅客都沒有對話', r['talkTotal'] == need_cnt and plain_talked == 0, (r['talkTotal'], need_cnt, plain_talked))
        check('完整一班：全部選最佳回應時 talkGood＝talkTotal', r['talkGood'] == r['talkTotal'], r)
        t3 = [m for m in r['missions'] if m['id'] == 'talk3']
        check('完整一班：若有對話任務，選最佳回應時可以完成', all(m['done'] for m in t3), t3)
        check('完整一班：結算正常（有旅客完成登機）', r['boarded'] > 0 and r['boardable'] <= r['total'], r)
        check('沒有程式錯誤（完整一班）', not errs, errs)
        await ctx.close()

        # 5. 舊存檔：v6.0 存檔（沒有任何新欄位）可以讀取並開始遊戲，存檔內容不被改寫
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}); pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        old = {'coins': 321, 'xp': 900, 'flights': 7, 'tutorialSeen': True, 'staff': 'm', 'records': [], 'best': {'tyo': 3}, 'stats': {'assisted': 4, 'stories': 2, 'routes': ['tyo', 'sel']}, 'ach': ['first', 'listener']}
        await pg.goto(URL); await pg.evaluate(f"localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(old)})); localStorage.setItem('fmb_seen_notice_stable','9.9.9')")
        before = await pg.evaluate("localStorage.getItem('fmb_save_v1')")
        await pg.reload(); await pg.wait_for_timeout(400)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(200)
        badge = await pg.evaluate("document.querySelector('.home-badges')?.textContent || ''")
        check('舊存檔：首頁正常顯示進度', '已執勤 7 班' in badge and '321' in badge, badge)
        await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
        await pg.wait_for_function("() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')", timeout=15000)
        check('舊存檔：可以開始遊戲，開始前存檔未被改寫', await pg.evaluate("localStorage.getItem('fmb_save_v1')") == before)
        check('沒有程式錯誤（舊存檔）', not errs, errs)
        await ctx.close()

        # 6. 5 種手機橫向尺寸：對話前／對話中／對話後／處理按鈕
        for w, h in [(932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]:
            ctx, pg, errs = await start(b, {'width': w, 'height': h}, True)
            await pg.evaluate(SETUP, {'featured': 'couple', 'issue': 'seatChange'}); await pg.wait_for_timeout(300)
            m = await pg.evaluate("""() => { const e = document.querySelector('.talk-first'); if (!e) return null; const r = e.getBoundingClientRect(); const sm = e.querySelector('small');
              return { h: r.height, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, small: sm && parseFloat(getComputedStyle(sm).fontSize) * (r.height / (e.offsetHeight || 1)), main: parseFloat(getComputedStyle(e).fontSize) * (r.height / (e.offsetHeight || 1)) }; }""")
            check(f'{w}×{h}：「與旅客對話」按鈕在畫面內、觸控高度 ≥ 44、提示文字 ≥ 12', m and m['inView'] and m['h'] >= 44 and m['small'] >= 12, m)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_talk_before.png')
            await pg.click('.talk-first'); await pg.wait_for_timeout(250)
            opts = await pg.evaluate("[...document.querySelectorAll('.ev2-opt')].map((e) => { const r = e.getBoundingClientRect(); return { h: r.height, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; })")
            check(f'{w}×{h}：對話 3 個選項都在畫面內、觸控高度 ≥ 44', len(opts) == 3 and all(o['inView'] and o['h'] >= 44 for o in opts), opts)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_talk_choose.png')
            await pick(pg, 'best'); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(250)
            s = await pg.evaluate(UI)
            check(f'{w}×{h}：對話後顯示「掃描登機證」', s['scanBtn'] and not s['talkFirst'], s)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_talk_after.png')
            await pg.click('.act2 .u-scan'); await pg.wait_for_function("() => __fmb.modal && __fmb.modal.phase === 'choose'", timeout=10000)
            await pick(pg, 'best'); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(300)
            g = await pg.evaluate("""() => { const bs = [...document.querySelectorAll('.act-grid .ubtn')].map((e) => e.getBoundingClientRect());
              const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
              return { n: bs.length, minH: Math.min(...bs.map((r) => r.height)), inView: bs.every((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight), overlap: bs.some((a, i) => bs.some((b, j) => j > i && hit(a, b))) }; }""")
            check(f'{w}×{h}：3 個處理按鈕不重疊、在畫面內、觸控高度 ≥ 44', g['n'] == 3 and g['inView'] and not g['overlap'] and g['minH'] >= 44, g)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_grid.png')
            check(f'{w}×{h}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
