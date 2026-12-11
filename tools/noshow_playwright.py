#!/usr/bin/env python3
# V6.5 未到旅客處理（Issue #15）瀏覽器情境測試：找人 → 關門 → 查托運 → 卸行李或拉掉
# 用法：python3 tools/noshow_playwright.py <dist/index.html> <截圖資料夾>
# 遊戲時間用 ?speed=3 加速並開放 window.__fmb；卸載回報與延誤以實際時間計算。
import asyncio, sys, os
from playwright.async_api import async_playwright

SRC = sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html'
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/noshow_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + os.path.abspath(SRC) + '?speed=3'
CHROME = '/usr/bin/google-chrome'
PASS = FAIL = 0

def check(name, cond, info=''):
    global PASS, FAIL
    if cond: PASS += 1; print('PASS', name)
    else: FAIL += 1; print('FAIL', name, info)

# 紐約需要「登機門督導」（1500 經驗）；娃娃車教學已完成，避免首次教學暫停倒數
SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'achievements': ['first', 'stroller']}

async def ctx_with(b, save=SV, vp=None, mob=False):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def ev(pg, js, arg=None): return await pg.evaluate(js, arg)
async def wait(pg, js, timeout=20000): await pg.wait_for_function(js, timeout=timeout)

async def start(pg, city):
    await pg.click('text=開始值勤'); await pg.click(f'.fb-row:has-text("{city}")'); await pg.click('text=開始登機作業')
    await wait(pg, "() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')")

async def handle_modal(pg):
    m = await ev(pg, "__fmb.modal ? { phase: __fmb.modal.phase, best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
    if not m: return False
    if m['phase'] == 'choose': await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
    else: await pg.click('.ubtn.u-board.wide')
    await pg.wait_for_timeout(180); return True

async def nyc_with_late(b, vp=None, mob=False, save=SV):
    """開一班有遲到旅客的紐約航班（約 7 成），讓遲到旅客不會自己出現、也不回應廣播（找人才有意義）"""
    for _ in range(12):
        ctx, pg, errs = await ctx_with(b, save, vp, mob)
        await start(pg, '紐約')
        if await ev(pg, "__fmb.late.length"):
            await ev(pg, "(() => { const l = __fmb.late[0]; l.spawnAt = 1e9; l.respondOnCall = 0; })()")
            return ctx, pg, errs
        await ctx.close()
    raise RuntimeError('紐約航班連續 12 次沒有遲到旅客')

async def to_final_call(pg):
    await ev(pg, "__fmb.t = Math.max(__fmb.t, 0.6 * __fmb.baseTotal + 0.05)")
    for _ in range(20):
        if await ev(pg, "!!__fmb.finalCalled"): break
        await handle_modal(pg); await pg.wait_for_timeout(150)
    while await handle_modal(pg): pass
    await pg.wait_for_timeout(300)

async def in_view(pg, sel):
    return await ev(pg, """(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: Math.round(r.width), h: Math.round(r.height) }; }""", sel)

async def leave_only(pg, keep):
    """只留下指定的場內旅客（其他人標記為已登機），讓關門名單固定、好驗證"""
    await ev(pg, """(keep) => { __fmb.pax.forEach((p) => { if (!keep.includes(p.id) && !p.boarded && p.origIssue !== 'wrongGate') { p.boarded = true; p.status = 'boarded'; p.state = 'boarded'; } }); }""", keep)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ===== 1. 線索、派人（找到）、找到的旅客仍要掃證、旅客到門口未掃就關門 → 進查托運 =====
        ctx, pg, errs = await nyc_with_late(b)
        check('紐約：每位旅客都有托運資料', await ev(pg, "[...__fmb.pax, ...__fmb.late].every((p) => Array.isArray(p.checkedBags))"))
        check('最後登機前：沒有線索', await ev(pg, "__fmb.clue === null") and await pg.locator('.fc-clue').count() == 0)
        await to_final_call(pg)
        clue = await ev(pg, "__fmb.clue"); name = await ev(pg, "__fmb.late[0].name")
        check('最後登機（第一次廣播）後：仍沒到的旅客出現線索', clue is not None and clue['paxId'] == await ev(pg, "__fmb.late[0].id") and not clue['used'])
        check('線索顯示地點與旅客姓名，派人前顯示預計時間（約 40 秒）', await pg.locator('.fc-clue').count() == 1 and name in await pg.inner_text('.fc-clue') and '約 40 秒' in await pg.inner_text('.fc-send'))
        await pg.screenshot(path=OUT + 'desktop_1_clue.png')
        await ev(pg, "__fmb.clue.found = true")
        r = await ev(pg, "() => { const b = document.querySelector('.fc-send'); const t0 = __fmb.t; b.click(); b.click(); return { t0, t1: __fmb.t, rpg: __fmb.rpg, crew: __fmb.crew }; }")
        cost = (r['t1'] - r['t0']) / r['rpg']
        check('派人：交代同事花 5 遊戲秒（派人不是白送的機會）', abs(cost - 5) < 0.6, cost)
        check('派人：連點只派一次，同事出發找人', r['crew']['kind'] == 'search' and await ev(pg, "__fmb.clue.used"))
        await pg.wait_for_timeout(250)
        check('派人中：畫面看得出同事在忙、約幾秒回報；派人按鈕消失', await pg.locator('.fc-clue.busy').count() == 1 and '秒後回報' in await pg.inner_text('.fc-crew') and await pg.locator('.fc-send').count() == 0)
        check('同事忙時仍可以再廣播', not await ev(pg, "document.querySelector('.fc-call').disabled"))
        await pg.screenshot(path=OUT + 'desktop_2_searching.png')
        await ev(pg, "__fmb.t = __fmb.crew.until - 0.01"); await pg.wait_for_timeout(400)
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        st = await ev(pg, "(() => { const id = __fmb.clue.paxId; const inScene = __fmb.pax.find((p) => p.id === id); return { crew: __fmb.crew.kind, result: __fmb.clue.result, arrived: !!inScene, boarded: inScene ? !!inScene.boarded : null, state: inScene ? inScene.state : null }; })()")
        check('找到：同事回到待命，旅客回到登機門', st['crew'] == 'idle' and st['result'] == 'found' and st['arrived'], st)
        check('找到的旅客仍要照常掃證（沒有直接登機）', st['boarded'] is False and st['state'] in ('queue', 'counter'), st)
        await pg.screenshot(path=OUT + 'desktop_3_found.png')
        # 旅客回到門口還沒掃、倒數就歸零 → 仍要進查托運流程
        lid = await ev(pg, "__fmb.clue.paxId")
        await ev(pg, "(id) => { const p = __fmb.pax.find((x) => x.id === id); p.checkedBags = ['FM 100001']; }", lid)
        await ev(pg, "__fmb.t = __fmb.total - 0.01"); await pg.wait_for_timeout(500)
        row = await ev(pg, "(id) => __fmb.gateClose && __fmb.gateClose.rows.find((r) => r.paxId === id)", lid)
        check('旅客剛回到門口還沒掃、倒數歸零：仍列入未登機名單、要查托運', row is not None and row['where'] == 'atGate' and row['bags'] == ['FM 100001'], row)
        check('關門：停止掃證（場內沒有掃描按鈕可按）、狀態顯示已關門', await pg.locator('.gc-sheet').count() == 1 and '已關門' in await pg.inner_text('.hstate'))
        check('沒有程式錯誤（找到）', not errs, errs)
        await ctx.close()

        # ===== 2. 沒找到 =====
        ctx, pg, errs = await nyc_with_late(b)
        await to_final_call(pg)
        await ev(pg, "__fmb.clue.found = false"); await pg.click('.fc-send'); await pg.wait_for_timeout(200)
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        st = await ev(pg, "({ crew: __fmb.crew.kind, result: __fmb.clue.result, late: __fmb.late.length, contacted: !!__fmb.late[0].contacted, spawn: __fmb.late[0].spawnAt })")
        check('沒找到：同事回到待命，旅客仍未抵達、維持原本排程', st['crew'] == 'idle' and st['result'] == 'notFound' and st['late'] == 1 and not st['contacted'] and st['spawn'] == 1e9, st)
        check('沒找到：卡片顯示結果，不能再派第二次', '沒找到' in await pg.inner_text('.fc-clue') and await pg.locator('.fc-send').count() == 0)
        check('沒找到：仍可以照原流程再廣播', not await ev(pg, "document.querySelector('.fc-call').disabled"))
        check('沒有程式錯誤（沒找到）', not errs, errs)
        await ctx.close()

        # ===== 3. 關門取消找人；查托運、拉客、卸載排隊、回報前不能結算、延誤扣分 =====
        ctx, pg, errs = await nyc_with_late(b)
        await to_final_call(pg)
        await pg.click('.fc-send'); await pg.wait_for_timeout(200)
        # 同事還在找人時就關門（找人時間設在停止登機之後；直接跳到倒數歸零時，原本的找人時間早已過了）
        await ev(pg, "__fmb.crew.until = __fmb.total + 100")
        ids = await ev(pg, "__fmb.pax.filter((p) => !p.boarded && p.origIssue !== 'wrongGate' && p.state !== 'boarded').slice(0, 2).map((p) => p.id)")
        await leave_only(pg, ids)
        await ev(pg, "(ids) => { __fmb.late[0].checkedBags = ['FM 200001', 'FM 200002']; const a = __fmb.pax.find((p) => p.id === ids[0]); a.checkedBags = []; const c = __fmb.pax.find((p) => p.id === ids[1]); c.checkedBags = ['FM 300003']; }", ids)
        score0 = await ev(pg, "__fmb.score")
        await ev(pg, "__fmb.t = __fmb.total - 0.01"); await pg.wait_for_timeout(500)
        gc = await ev(pg, "({ rows: __fmb.gateClose.rows.map((r) => [r.where, r.bags.length, r.status, r.checked]), crew: __fmb.crew.kind, result: __fmb.clue.result || null })")
        check('倒數歸零只關門、不結算：出現未登機名單', await pg.locator('.gc-sheet').count() == 1 and not await ev(pg, "!!window.__fmb_result"))
        check('關門取消找人並釋放同事（沒有找人結果）', gc['crew'] == 'idle' and gc['result'] is None, gc)
        check('名單：未抵達 1 位（2 件）＋在門口未登機 2 位（0 件、1 件），都還沒查', gc['rows'] == [['missing', 2, 'open', False], ['atGate', 0, 'open', False], ['atGate', 1, 'open', False]], gc['rows'])
        check('還沒點旅客：看不到件數與行李條，也沒有拉客／卸載按鈕', await pg.locator('.gc-tag').count() == 0 and await pg.locator('.gc-acts').count() == 0 and all('點這裡查托運' in t for t in await pg.locator('.gc-who em').all_inner_texts()))
        await pg.screenshot(path=OUT + 'desktop_4_closed.png')
        t_a = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(1000)
        check('關門後倒數停止（遊戲時間不再前進）', await ev(pg, "__fmb.t") == t_a)
        # 第 2 列（0 件）
        await pg.click('.gc-row >> nth=1 >> .gc-who'); await pg.wait_for_timeout(200)
        check('點旅客：顯示沒有托運', '沒有托運' in await pg.inner_text('.gc-row >> nth=1'))
        await pg.click('.gc-row >> nth=1 >> .gc-off'); await pg.wait_for_timeout(200)
        check('沒有托運卻派卸載：擋下並說明「直接拉掉」', '直接從名單拉掉' in await pg.inner_text('.gc-msg') and await ev(pg, "__fmb.gateClose.rows[1].status") == 'open')
        await pg.click('.gc-row >> nth=1 >> .gc-pull'); await pg.wait_for_timeout(200)
        check('沒有托運：直接拉掉', await ev(pg, "__fmb.gateClose.rows[1].status") == 'pulled')
        # 第 1 列（未抵達，2 件）
        await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(200)
        tags = await pg.locator('.gc-row >> nth=0 >> .gc-tag').all_inner_texts()
        check('點旅客：顯示托運件數與行李條號碼', tags == ['FM 200001', 'FM 200002'] and '托運 2 件' in await pg.inner_text('.gc-row >> nth=0'), tags)
        await pg.screenshot(path=OUT + 'desktop_5_checked.png')
        await pg.click('.gc-row >> nth=0 >> .gc-pull'); await pg.wait_for_timeout(200)
        check('有托運卻直接拉掉：擋下並說明要先卸行李', '有托運行李' in await pg.inner_text('.gc-msg') and await ev(pg, "__fmb.gateClose.rows[0].status") == 'open')
        t_off = await ev(pg, "performance.now()")
        await pg.click('.gc-row >> nth=0 >> .gc-off'); await pg.wait_for_timeout(200)
        check('有托運：派同事卸載，畫面看得出同事在卸誰的行李', await ev(pg, "__fmb.gateClose.rows[0].status") == 'offloading' and await ev(pg, "__fmb.crew.kind") == 'offload' and '卸' in await pg.inner_text('.gc-crew'))
        await pg.click('.gc-row >> nth=2 >> .gc-who'); await pg.wait_for_timeout(150)
        await pg.click('.gc-row >> nth=2 >> .gc-off'); await pg.wait_for_timeout(200)
        check('同事忙時再派卸載：排隊等卸載（不必等著再按）', await ev(pg, "__fmb.gateClose.rows[2].status") == 'queued' and '排隊' in await pg.inner_text('.gc-crew'))
        await pg.screenshot(path=OUT + 'desktop_6_offloading.png')
        await pg.wait_for_timeout(4000)
        check('卸載回報前（約 4 秒）：不能結算', not await ev(pg, "!!window.__fmb_result") and await ev(pg, "__fmb.gateClose.rows[0].status") == 'offloading')
        await wait(pg, "() => __fmb.gateClose.rows[0].status === 'offloaded'", 3000)
        el = (await ev(pg, "performance.now()") - t_off) / 1000
        check('派出後約 5 秒回報：行李已卸下＝完成拉客', 4.5 <= el <= 6.5, el)
        check('回報後：排隊的下一位自動接著卸', await ev(pg, "__fmb.gateClose.rows[2].status") == 'offloading')
        check('還有行李沒卸完：仍不能結算', not await ev(pg, "!!window.__fmb_result"))
        await wait(pg, "() => !!window.__fmb_result", 12000)
        res = await ev(pg, "window.__fmb_result")
        check('全部卸完才結算', res is not None)
        check('結算：卸下 3 件、處理 3 位未登機旅客、未抵達 1 位', res['offloadedBags'] == 3 and res['pulledPax'] == 3 and res['noShow'] == 1, {k: res.get(k) for k in ['offloadedBags', 'pulledPax', 'noShow']})
        exp_pen = min(150, round(max(0, res['closeDelay'] - 5) * 4))
        check('延誤只扣分：超過 5 秒寬限每秒 −4，分數照扣', res['closeDelay'] >= 10 and abs(res['delayPenalty'] - exp_pen) <= 1 and res['score'] == max(0, score0 - res['delayPenalty']), {'delay': res['closeDelay'], 'pen': res['delayPenalty'], 'score0': score0, 'score': res['score']})
        check('派人後關門：沒有找人結果', res['search'] is None)
        await pg.wait_for_timeout(900)
        sub = await pg.inner_text('.r4-sub')
        check('結算畫面：顯示關門後延誤、扣分與卸下件數', '關門後延誤' in sub and f"−{res['delayPenalty']} 分" in sub and '卸下行李 3 件' in sub, sub)
        await pg.screenshot(path=OUT + 'desktop_7_result.png')
        check('沒有程式錯誤（關門）', not errs, errs)
        await ctx.close()

        # ===== 4. 暫停時延誤不增加；全部沒有托運時很快結束 =====
        ctx, pg, errs = await nyc_with_late(b)
        await to_final_call(pg)
        await leave_only(pg, [])
        await ev(pg, "__fmb.late[0].checkedBags = []")
        await ev(pg, "__fmb.t = __fmb.total - 0.01"); await pg.wait_for_timeout(400)
        await ev(pg, "document.querySelector('.hpause').click()"); await pg.wait_for_timeout(3000)
        at0 = await ev(pg, "(performance.now() - __fmb.gateClose.at) / 1000")
        check('關門後暫停：延誤時間跟著暫停', at0 < 1.5, at0)
        await pg.click('.pause2 .u-start'); await pg.wait_for_timeout(200)
        await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.click('.gc-row >> nth=0 >> .gc-pull')
        await wait(pg, "() => !!window.__fmb_result", 6000)
        res = await ev(pg, "window.__fmb_result")
        check('沒有托運：拉掉後就結算，寬限內不扣分', res['delayPenalty'] == 0 and res['closeDelay'] < 5, res['closeDelay'])
        check('沒有程式錯誤（暫停）', not errs, errs)
        await ctx.close()

        # ===== 5. 機邊同事是共用人力：去找人時娃娃車要等他回來（首次教學不受影響） =====
        ctx, pg, errs = await ctx_with(b)
        await start(pg, '紐約')
        for _ in range(120):  # 一般旅客照流程處理到娃娃車旅客
            if await ev(pg, "!!__fmb.stroller"): break
            if await handle_modal(pg): continue
            c = await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { st: !!c.stroller, sc: c.scanned, need: c.need, grp: c.group } : null; })()")
            if not c: await pg.wait_for_timeout(250); continue
            if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(180); continue
            if not c['sc']:
                if await pg.locator('.act2 .u-scan:not([disabled])').count(): await pg.click('.act2 .u-scan'); await wait(pg, "() => !__fmb.scanning")
                await pg.wait_for_timeout(200); continue
            open_ = await ev(pg, "(g) => g <= 1 || __fmb.t >= ((g - 1) / 4) * 0.6 * __fmb.baseTotal", c['grp'])
            await pg.click('.act-grid .u-assist' if c['need'] else ('.act-grid .u-board' if open_ else '.act-grid .u-holdpink')); await pg.wait_for_timeout(320)
        await pg.click('.st-cart'); await pg.wait_for_timeout(200)
        bb = await pg.locator('.st-cart').bounding_box(); await pg.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2)
        await pg.mouse.down(); await pg.wait_for_timeout(3250); await pg.mouse.up(); await pg.wait_for_timeout(200)
        await ev(pg, "(() => { __fmb.clue = { paxId: -1, text: '測試', found: false, used: true }; __fmb.crew = { kind: 'search', paxId: -1, until: __fmb.t + 30 * __fmb.rpg, found: false }; })()")
        await pg.wait_for_timeout(400)
        give = await pg.inner_text('.st-give')
        check('同事去找人：娃娃車套好袋也不能交接，畫面顯示同事找人中', await ev(pg, "document.querySelector('.st-staff').disabled") and '找人中' in give and await pg.locator('.st-staff.away').count() == 1, give)
        await ev(pg, "document.querySelector('.st-staff').click()"); await pg.wait_for_timeout(200)
        check('同事不在：點了也不會交接', await ev(pg, "__fmb.strollerDone") == 0)
        await pg.screenshot(path=OUT + 'desktop_8_stroller_wait.png')
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        check('同事回來：可以交接', await ev(pg, "__fmb.crew.kind") == 'idle' and not await ev(pg, "document.querySelector('.st-staff').disabled"))
        await pg.click('.st-staff'); await wait(pg, "() => !__fmb.stroller", 4000)
        check('同事回來後完成娃娃車交接', await ev(pg, "__fmb.strollerDone") == 1)
        check('沒有程式錯誤（共用人力）', not errs, errs)
        await ctx.close()

        # ===== 6. 其他航線不受影響 =====
        for city in ['巴黎', '東京']:
            ctx, pg, errs = await ctx_with(b)
            await start(pg, city)
            check(f'{city}：沒有托運資料、不啟用未到旅客處理', await ev(pg, "!__fmb.noShow && __fmb.pax.every((p) => p.checkedBags === undefined)"))
            await to_final_call(pg)
            check(f'{city}：最後登機沒有線索', await pg.locator('.fc-clue').count() == 0 and await ev(pg, "__fmb.clue === null"))
            await ev(pg, "__fmb.t = __fmb.total - 0.01")
            await wait(pg, "() => !!window.__fmb_result", 10000)
            check(f'{city}：倒數歸零直接結算（沒有關門名單）', await pg.locator('.gc-sheet').count() == 0 and (await ev(pg, "window.__fmb_result")).get('closeDelay') is None)
            check(f'沒有程式錯誤（{city}）', not errs, errs)
            await ctx.close()

        # ===== 7. 鍵盤：關門名單 =====
        ctx, pg, errs = await nyc_with_late(b)
        await to_final_call(pg)
        ids = await ev(pg, "__fmb.pax.filter((p) => !p.boarded && p.origIssue !== 'wrongGate').slice(0, 1).map((p) => p.id)")
        await leave_only(pg, ids)
        await ev(pg, "(ids) => { __fmb.late[0].checkedBags = []; __fmb.pax.find((p) => p.id === ids[0]).checkedBags = []; }", ids)
        await ev(pg, "__fmb.t = __fmb.total - 0.01"); await pg.wait_for_timeout(500)
        FOC = "() => { const a = document.activeElement; const d = document.querySelector('.gc-sheet'); return { cls: a ? a.className : '', txt: a ? a.textContent : '', inSheet: !!(d && a && d.contains(a)) }; }"
        f = await ev(pg, FOC)
        check('鍵盤：關門名單開啟時焦點在第一位旅客', f['inSheet'] and 'gc-who' in f['cls'], f)
        seen = []
        for _ in range(4): await pg.keyboard.press('Tab'); seen.append(await ev(pg, FOC))
        check('鍵盤：Tab 焦點都留在名單內，不會跑到背景', all(x['inSheet'] for x in seen), [x['cls'][:12] for x in seen])
        await ev(pg, "document.querySelector('.gc-row .gc-who').focus()")
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check('鍵盤：Enter 查托運', await ev(pg, "__fmb.gateClose.rows[0].checked"))
        await ev(pg, "document.querySelector('.gc-row .gc-pull').focus()"); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check('鍵盤：Enter 拉掉沒有托運的旅客', await ev(pg, "__fmb.gateClose.rows[0].status") == 'pulled')
        check('沒有程式錯誤（鍵盤）', not errs, errs)
        await ctx.close()

        # ===== 8. 手機橫向與桌面版面 =====
        for (w, h) in [(1280, 720), (844, 390), (667, 375)]:
            mob = h <= 430; tag = f'{w}x{h}'
            ctx, pg, errs = await nyc_with_late(b, {'width': w, 'height': h}, mob)
            await to_final_call(pg)
            v = await in_view(pg, '.fc-send')
            check(f'{tag}：派人按鈕在畫面內且觸控 ≥ 44px', v and v['ok'] and v['h'] >= 44, v)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_clue.png')
            ids = await ev(pg, "__fmb.pax.filter((p) => !p.boarded && p.origIssue !== 'wrongGate').slice(0, 4).map((p) => p.id)")
            await leave_only(pg, ids)
            await ev(pg, "__fmb.late[0].checkedBags = ['FM 400001']")
            await ev(pg, "__fmb.t = __fmb.total - 0.01"); await pg.wait_for_timeout(500)
            await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(200)
            vis = await ev(pg, "(() => { const l = document.querySelector('.gc-list').getBoundingClientRect(); return [...document.querySelectorAll('.gc-row')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= l.top - 1 && b.bottom <= l.bottom + 1; }).length; })()")
            check(f'{tag}：名單至少完整看得到 3 位旅客', vis >= 3, vis)
            for sel in ['.gc-row .gc-who', '.gc-row .gc-pull', '.gc-row .gc-off']:
                v = await in_view(pg, sel)
                check(f'{tag}：{sel} 在畫面內且觸控 ≥ 44px', v and v['ok'] and v['h'] >= 44, v)
            hud = await ev(pg, "(() => { const s = document.querySelector('.gc-sheet').getBoundingClientRect(); const t = document.querySelector('.hcard.timer').getBoundingClientRect(); return s.top >= t.bottom - 1; })()")
            check(f'{tag}：名單不蓋住倒數（HUD）', hud)
            small = await ev(pg, "(() => { let m = 99; document.querySelectorAll('.gc-sheet *').forEach((e) => { if (e.children.length === 0 && e.textContent.trim() && getComputedStyle(e).display !== 'none' && e.offsetParent) m = Math.min(m, parseFloat(getComputedStyle(e).fontSize)); }); return m; })()")
            check(f'{tag}：名單文字 ≥ 12px', small >= 11.9, small)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_closed.png')
            check(f'沒有程式錯誤（{tag}）', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)

asyncio.run(main())
