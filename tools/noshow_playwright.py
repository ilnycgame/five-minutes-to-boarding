#!/usr/bin/env python3
# V6.5 未到旅客處理（Issue #15）瀏覽器情境測試：協尋線索 → 派人／再廣播 → 關門 → 查托運 → 逐件卸載或拉客
# 用法：
#   npm run build:qa && npx vite build
#   python3 tools/noshow_playwright.py dist-qa/index.html dist/index.html <截圖資料夾>
# 第 1 個參數是 QA 建置（有 ?qa=noshow 固定情境）；第 2 個是正式建置（檢查固定情境不會出現在正式版、其他航線與舊存檔）。
# 遊戲時間用 ?speed 開放 window.__fmb；卸載回報與延誤以實際時間計算。
import asyncio, sys, os, re
from playwright.async_api import async_playwright

QA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html')
REL = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html')
OUT = (sys.argv[3] if len(sys.argv) > 3 else '/tmp/noshow_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
AUTO_CLOSE = "(() => { if (window.__acIv) return; window.__acIv = setInterval(() => { if (window.__fmb_result) { clearInterval(window.__acIv); return; } if (!window.__fmb || !__fmb.gateClose) return; const rep = document.querySelector('.gc-report:not([disabled])'); if (rep) { rep.click(); return; } const go = document.querySelector('.gc-row:not(.done) .gc-go'); if (go) { go.click(); return; } const who = [...document.querySelectorAll('.gc-row.open:not(.done) .gc-who')].find((b) => b.getAttribute('aria-expanded') !== 'true'); if (who) who.click(); }, 300); })()"  # Issue #45：所有航線停止登機後若有未登機旅客會先進關艙面板；這裡照玩家操作自動處理完名單再結算
PASS = FAIL = 0

async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    global PASS, FAIL
    if cond: PASS += 1; print('PASS', name)
    else: FAIL += 1; print('FAIL', name, info)

# 紐約需要「登機門督導」（1500 經驗）；娃娃車教學已完成，避免首次教學暫停倒數
# PR #95：fcChipHint＝已看過手機精簡最後登機卡片的首次自動展開（回訪玩家；首次展開本身在 fc_chip_first_hint_playwright.py 測）
SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'achievements': ['first', 'stroller'], 'fcChipHint': 'done'}

async def ctx_with(b, src, query='', save=SV, vp=None, mob=False, speed='1.001'):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src + f'?speed={speed}' + (('&' + query) if query else '')); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def ev(pg, js, arg=None): return await pg.evaluate(js, arg)
async def wait(pg, js, timeout=20000): await pg.wait_for_function(js, timeout=timeout)
async def report(pg, timeout=8000):
    """Issue #65：名單處理完不再自動結算，等「通報…並關艙」按鈕出現後按一次"""
    await wait(pg, "() => !!document.querySelector('.gc-report:not([disabled])')", timeout)
    await pg.click('.gc-report')

async def start(pg, city):
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click(f'.fb-row:has-text("{city}")'); await pg.click('text=開始登機作業')
    await wait(pg, "() => window.__fmb && __fmb.pax.length > 0")

async def fixture(b, query, vp=None, mob=False):
    """QA 固定情境：紐約、最後登機前 2 遊戲秒、同一位未到旅客。等到線索出現"""
    ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&' + query, vp=vp, mob=mob)
    await start(pg, '紐約')
    await wait(pg, "() => !!__fmb.clue", 10000); await pg.wait_for_timeout(250)
    return ctx, pg, errs

async def handle_modal(pg):
    m = await ev(pg, "__fmb.modal ? { phase: __fmb.modal.phase, best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
    if not m: return False
    if m['phase'] == 'choose': await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
    else: await pg.click('.ubtn.u-board.wide')
    await pg.wait_for_timeout(180); return True

async def board_counter(pg, pid=None):
    """照一般流程處理櫃檯上的旅客：掃描 → 確認登機（最後登機時各組都已開放）"""
    for _ in range(40):
        if await handle_modal(pg): continue
        c = await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { id: c.id, sc: c.scanned } : null; })()")
        if not c or (pid is not None and c['id'] != pid): await pg.wait_for_timeout(200); continue
        if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(200); continue
        if not c['sc']:
            await wait(pg, "() => !__fmb.scanning")
            if await pg.locator('.act2 .u-scan:not([disabled])').count(): await pg.click('.act2 .u-scan', timeout=3000); await wait(pg, "() => !__fmb.scanning")
            await pg.wait_for_timeout(150); continue
        await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300)
        return c['id']
    return None

async def to_close(pg, skip_overtime=True):
    """倒數歸零。Issue #40：場內還有旅客時會先延長登機（最多 30 秒）；這支測試看的是關門流程，
    預設把延長登機跳過（場內旅客視為已處理完、離開名單外），延長登機本身在 overtime_playwright.py 測"""
    if skip_overtime:
        await ev(pg, "__fmb.pax.forEach((p) => { if ((p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') && !p.boarded) { p.state = 'leaving'; p.returnAt = undefined; p.denyAt = undefined; } }); __fmb.late.forEach((l) => { if (l.contacted && l.spawnAt >= __fmb.total - 6 * __fmb.rpg) l.contacted = false; })")
    # 時鐘直接跳到停止登機：派出去找人的同事維持「還在找」（找人時間跟著往後移），不會因為跳時間瞬間找到
    await ev(pg, "(() => { const d = __fmb.total - 0.01 - __fmb.t; if (__fmb.crew.kind === 'search') __fmb.crew.until += d; __fmb.t += d; })()")
    await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result || !!__fmb.ot", 5000)
    if await ev(pg, "!!__fmb.ot && !__fmb.gateClose"): await ev(pg, "__fmb.t = __fmb.ot.cap - 0.01")
    await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 5000); await pg.wait_for_timeout(250)

async def in_view(pg, sel):
    return await ev(pg, """(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: Math.round(r.width), h: Math.round(r.height) }; }""", sel)

# 按鈕裡每一段文字都要留在按鈕框內（iPhone 實機曾出現「再次廣播 剩 2 次」溢出）；回傳溢出的按鈕文字
TEXT_FIT = """(sel) => { const bad = []; document.querySelectorAll(sel).forEach((b) => { if (!b.offsetParent) return; const r = b.getBoundingClientRect(); const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) { if (q.left < r.left - 1 || q.right > r.right + 1 || q.top < r.top - 1 || q.bottom > r.bottom + 1) { bad.push(b.textContent.trim()); return; } } } if (b.scrollWidth > b.clientWidth + 1) bad.push(b.textContent.trim() + '(scroll)'); }); return bad; }"""
MIN_FONT = """(sel) => { let m = 99; document.querySelectorAll(sel + ' *').forEach((e) => { if (e.children.length === 0 && e.textContent.trim() && getComputedStyle(e).display !== 'none' && e.offsetParent) m = Math.min(m, parseFloat(getComputedStyle(e).fontSize)); }); return m; }"""
# PR #94 起手機橫向的最後登機卡片是精簡小卡片（.fc-card.mini：標籤 .fc-tag、喇叭 .fc-call、放大鏡 .fc-cluebtn、狀態小行 .fc-status），
# 原本 calm 分支的狀態列 .fc-bar／詳情鈕 .fc-more 已不會渲染（calm 只在手機成立，而手機先走精簡卡片）。狀態取精簡卡片的 .fc-status；沒有這一行時回傳 None（檢查失敗，不中止整支測試）
FC_STATUS = "(() => { const e = document.querySelector('.fc-card.mini .fc-status'); return e ? e.innerText : null; })()"
# 櫃檯下方的提示（遊戲註明「和最後登機狀態列的建議一致」）：下一步建議「可以再次廣播」／「可以依線索選擇協尋方式」顯示在這裡
COUNTER_HINT = "(() => { const e = document.querySelector('.panel-empty > span'); return e ? e.innerText : null; })()"
LATE = "(() => { const id = __fmb.clue.paxId; const s = __fmb.pax.find((p) => p.id === id); const l = __fmb.late.find((p) => p.id === id); return { id, inScene: !!s, state: s ? s.state : (l ? l.state : null), boarded: s ? !!s.boarded : false, name: (s || l).name }; })()"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ===== 1. 固定情境：同一時間、同一位旅客；同事閒置 vs 正在推娃娃車 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2&find=1')
        a = await ev(pg, "({ name: __fmb.late[0].name, fcAt: __fmb.fcAt / __fmb.rpg, crew: __fmb.crew.kind, clue: __fmb.clue.text, globals: __fmb.globals.length })")
        check('固定情境：線索、未到旅客、時間點都固定', a['name'] == '林志明' and a['clue'] == '同事剛看到他往隔壁 B15 登機門的方向走' and a['globals'] == 0, a)
        card = await pg.inner_text('.fc-clue')
        check('同事閒置：顯示「協尋線索」、旅客姓名、地點與時間提示', '協尋線索' in card and '同事剛看到林志明往隔壁 B15 登機門的方向走' in card and '機邊同事：可派遣' in card and '30～50 秒' in card, card)
        check('同事閒置：兩個選擇都能按（再次廣播／選擇協尋方式）', not await ev(pg, "document.querySelector('.fc-call').disabled") and not await ev(pg, "document.querySelector('.fc-send').disabled") and '選擇協尋方式' in await pg.inner_text('.fc-send'))
        check('派人前說明：倒數繼續、不延長；選對更快且找到率更高', '不延長' in card and '找到率更高' in card)
        check('預設只用緊湊卡片顯示，未點開前沒有跳視窗（可以繼續掃證）', await pg.locator('[role=dialog]').count() == 0 and not await ev(pg, "!!__fmb.modal"))
        await pg.screenshot(path=OUT + 'desktop_1280x720_1_clue_idle.png')
        await ctx.close()
        ctx, pg, errs = await fixture(b, 'staff=stroller&bags=2&find=1')
        bz = await ev(pg, "({ name: __fmb.late[0].name, fcAt: __fmb.fcAt / __fmb.rpg, crew: __fmb.crew.kind })")
        check('同一時間、同一位旅客（同事閒置／忙碌兩個情境）', bz['name'] == a['name'] and abs(bz['fcAt'] - a['fcAt']) < 1.5 and bz['crew'] == 'stroller', [a, bz])
        card = await pg.inner_text('.fc-clue'); send = await pg.inner_text('.fc-send')
        check('同事忙碌：分開寫原因「交接娃娃車中」與回來的時間', '機邊同事：交接娃娃車中' in card and '秒後回來' in card, card)
        check('同事忙碌：不能派第二件事（目前無法派遣），仍可再次廣播', await ev(pg, "document.querySelector('.fc-send').disabled") and '目前無法派遣' in send and not await ev(pg, "document.querySelector('.fc-call').disabled"), send)
        await ev(pg, "document.querySelector('.fc-send').click()"); await pg.wait_for_timeout(200)
        check('同事忙碌時點派遣：不會派出', await ev(pg, "__fmb.crew.kind") == 'stroller' and not await ev(pg, "__fmb.clue.used"))
        await pg.screenshot(path=OUT + 'desktop_1280x720_2_clue_busy.png')
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(400)
        check('同事推完娃娃車回來：變成可派遣', await ev(pg, "__fmb.crew.kind") == 'idle' and not await ev(pg, "document.querySelector('.fc-send').disabled"))
        check('沒有程式錯誤（閒置／忙碌）', not errs, errs)
        await ctx.close()

        # ===== 2. 開啟協尋面板 → 選對方法（向鄰近登機門查詢）→ 協尋中繼續掃證 → 找到 → 登機 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2&find=1')
        await pg.screenshot(path=OUT + 'desktop_1280x720_banner.png')
        await pg.click('.fc-send'); await pg.wait_for_timeout(250)
        check('協尋面板：顯示 4 種協尋方法＋底部「再次廣播」共 5 種', await pg.locator('.sp-sheet').count() == 1 and await pg.locator('.sp-opt').count() == 4 and await pg.locator('.sp-call').count() == 1)
        await pg.screenshot(path=OUT + 'desktop_1280x720_search_panel.png')
        r = await ev(pg, "() => { const b = document.querySelector('.sp-opt[data-method=nearbyGate]'); const t0 = __fmb.t; b.click(); b.click(); return { t0, t1: __fmb.t, rpg: __fmb.rpg, crew: __fmb.crew }; }")
        cost = (r['t1'] - r['t0']) / r['rpg']
        check('派人：交代同事花 5 遊戲秒（派人不是白送的機會）', abs(cost - 5) < 0.6, cost)
        check('派人：連點只派一次，同事以所選方法出發協尋', r['crew']['kind'] == 'search' and r['crew']['method'] == 'nearbyGate' and r['crew']['matched'] is True and await ev(pg, "__fmb.clue.used"))
        await pg.wait_for_timeout(250)
        check('協尋中：卡片顯示「協尋中」與回報秒數，面板與派遣按鈕收起', '機邊同事：協尋中' in await pg.inner_text('.fc-crew') and '秒後回報' in await pg.inner_text('.fc-crew') and await pg.locator('.fc-send').count() == 0 and await pg.locator('.sp-sheet').count() == 0)
        check('找人中：仍可再次廣播', not await ev(pg, "document.querySelector('.fc-call').disabled"))
        bid = await board_counter(pg)
        check('找人中可以繼續掃證、讓其他旅客登機', bid is not None and await ev(pg, "(id) => __fmb.pax.find((p) => p.id === id).boarded", bid) and await ev(pg, "__fmb.crew.kind") == 'search')
        await pg.screenshot(path=OUT + 'desktop_1280x720_3_searching.png')
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        st = await ev(pg, LATE)
        check('找到：同事回到待命，旅客回到登機門但還沒登機（仍要掃證）', await ev(pg, "__fmb.crew.kind") == 'idle' and await ev(pg, "__fmb.clue.result") == 'found' and st['inScene'] and not st['boarded'], st)
        check('找到：卡片顯示結果', '找到 林志明' in await pg.inner_text('.fc-clue'))
        await pg.screenshot(path=OUT + 'desktop_1280x720_4_found.png')
        for _ in range(4):
            if await ev(pg, "(id) => !!__fmb.pax.find((p) => p.id === id && p.boarded)", st['id']): break
            await board_counter(pg)
        check('找到的旅客照常掃證後才登機', await ev(pg, "(id) => !!__fmb.pax.find((p) => p.id === id && p.boarded)", st['id']))
        await to_close(pg)
        res_or_rows = await ev(pg, "__fmb.gateClose ? __fmb.gateClose.rows.map((r) => r.name) : 'ended'")
        check('關門前掃到：不在未到名單', res_or_rows == 'ended' or '林志明' not in res_or_rows, res_or_rows)
        check('沒有程式錯誤（找到並登機）', not errs, errs)
        await ctx.close()

        # ===== 3. 找到但關門前沒掃 → 進查托運流程 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2&find=1')
        await pg.click('.fc-send'); await pg.wait_for_timeout(150); await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(200)
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        st = await ev(pg, LATE)
        await to_close(pg)
        row = await ev(pg, "(id) => __fmb.gateClose && __fmb.gateClose.rows.find((r) => r.paxId === id)", st['id'])
        check('找到但關門前沒掃：仍列入未到名單（在登機門未完成登機）、要查托運', row is not None and row['where'] == 'atGate' and row['bags'] == ['FM 004121', 'FM 004122'], row)
        check('關門：停止掃證、狀態顯示已關門', await pg.locator('.gc-sheet').count() == 1 and '已關門' in await pg.inner_text('.hstate'))
        check('沒有程式錯誤（找到沒掃）', not errs, errs)
        await ctx.close()

        # ===== 4. 沒找到；再廣播照原本規則 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2&find=0&resp=1')
        await pg.click('.fc-send'); await pg.wait_for_timeout(150); await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(200)
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        st = await ev(pg, LATE)
        check('沒找到：旅客仍未抵達，卡片顯示結果、不能再派', not st['inScene'] and await ev(pg, "__fmb.clue.result") == 'notFound' and '未找到' in await pg.inner_text('.fc-clue') and await pg.locator('.fc-send').count() == 0, st)
        await ev(pg, "__fmb.lastManualAt = null"); await pg.click('.fc-call'); await pg.wait_for_timeout(300)
        check('沒找到後仍可再廣播；這位旅客照原本機率回應（固定情境 resp=1）', await ev(pg, "__fmb.late[0] ? !!__fmb.late[0].contacted : true"))
        check('沒有程式錯誤（沒找到）', not errs, errs)
        await ctx.close()

        # ===== 5. 關門取消找人並釋放同事；晚回來也不能掃證 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=0&find=1')
        await pg.click('.fc-send'); await pg.wait_for_timeout(200)
        await ev(pg, "__fmb.crew.until = __fmb.total + 100")
        await to_close(pg)
        check('關門取消找人：同事回到待命、沒有找人結果', await ev(pg, "__fmb.crew.kind") == 'idle' and await ev(pg, "__fmb.clue.result || null") is None)
        t_a = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(1000)
        check('關門後倒數停止，旅客不會再回到登機門', await ev(pg, "__fmb.t") == t_a and not (await ev(pg, LATE))['inScene'])
        check('沒有程式錯誤（關門取消找人）', not errs, errs)
        await ctx.close()

        # ===== 6. 托運 0 件：直接拉客，不用派同事 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=0')
        await to_close(pg)
        check('倒數歸零只關門、不結算：出現未到名單', await pg.locator('.gc-sheet').count() == 1 and not await ev(pg, "!!window.__fmb_result"))
        check('還沒點旅客：看不到件數，也沒有動作按鈕', await pg.locator('.gc-bag').count() == 0 and await pg.locator('.gc-go').count() == 0 and '點這裡查托運' in await pg.inner_text('.gc-row >> nth=0'))
        await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(200)
        r0 = await pg.inner_text('.gc-row >> nth=0')
        check('0 件：顯示「托運 0 件」「沒有托運行李」、只有「從名單拉掉」', '托運 0 件' in r0 and '沒有托運行李' in r0 and await pg.locator('.gc-row >> nth=0 >> .gc-off').count() == 0 and await pg.locator('.gc-row >> nth=0 >> .gc-pull').count() == 1, r0)
        await pg.screenshot(path=OUT + 'desktop_1280x720_5_zero.png')
        await pg.click('.gc-row >> nth=0 >> .gc-pull'); await pg.wait_for_timeout(200)
        check('0 件：拉掉，不派同事', await ev(pg, "__fmb.gateClose.rows[0].status") == 'pulled' and await ev(pg, "__fmb.crew.kind") == 'idle')
        for i in range(1, await pg.locator('.gc-row').count()):
            await pg.click(f'.gc-row >> nth={i} >> .gc-who'); await pg.click(f'.gc-row >> nth={i} >> .gc-pull'); await pg.wait_for_timeout(120)
        await report(pg)
        await wait(pg, "() => !!window.__fmb_result", 6000)
        res = await ev(pg, "window.__fmb_result")
        check('全部沒有托運：拉完按通報督導就結算，寬限內不扣分', res['delayPenalty'] == 0 and res['offloadedBags'] == 0, {k: res.get(k) for k in ['delayPenalty', 'closeDelay', 'offloadedBags']})
        check('沒有程式錯誤（0 件）', not errs, errs)
        await ctx.close()

        # ===== 7. 托運 2 件：交出全部行李條、逐件回報、全部回報後按通報才結算（Issue #65）、重複點擊不重複結算 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2')
        score0 = await ev(pg, "__fmb.score")
        await to_close(pg)
        # 場內另外 2 位（沒有托運）先拉掉，只剩林志明
        for i in range(1, await pg.locator('.gc-row').count()):
            await pg.click(f'.gc-row >> nth={i} >> .gc-who'); await pg.click(f'.gc-row >> nth={i} >> .gc-pull'); await pg.wait_for_timeout(120)
        await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(200)
        r0 = await pg.inner_text('.gc-row >> nth=0')
        tags = await pg.locator('.gc-row >> nth=0 >> .gc-tagno').all_inner_texts()
        labels = [await pg.locator('.gc-row >> nth=0 >> .gc-bag').nth(k).get_attribute('aria-label') for k in range(await pg.locator('.gc-row >> nth=0 >> .gc-bag').count())]
        # 設計檢查 #5：行李條收成一行（號碼＋圖示），每件的狀態寫在 aria-label，整列一個「待卸載」
        check('2 件：每件行李條號碼與「待卸載」', tags == ['FM 004121', 'FM 004122'] and labels == ['行李條 FM 004121：待卸載', '行李條 FM 004122：待卸載'] and '待卸載' in r0 and '托運 2 件' in r0, (tags, labels, r0))
        check('2 件：只有「通知卸載 2 件」，沒有拉客按鈕', await pg.locator('.gc-row >> nth=0 >> .gc-pull').count() == 0 and '通知卸載 2 件' in await pg.inner_text('.gc-row >> nth=0 >> .gc-off'))
        await pg.screenshot(path=OUT + 'desktop_1280x720_6_ready.png')
        t_off = await ev(pg, "() => { const b = document.querySelector('.gc-row .gc-off'); const t = performance.now(); b.click(); b.click(); return t; }")
        await pg.wait_for_timeout(250)
        check('連點通知卸載：只派一次，兩件都變「卸載中」', await ev(pg, "__fmb.crew.kind") == 'offload' and await ev(pg, "__fmb.gateClose.rows[0].bagState.join()") == 'unloading,unloading' and await ev(pg, "__fmb.log.filter((x) => x.includes('通知機邊同事卸載')).length") == 1)
        # 設計檢查 #5：等待卸載、同事狀態、還有幾位合成一行進度（.gc-prog）
        check('等待中：進度行顯示「已回報 0／2 件」與卸完按通報的說明', '已回報 0／2 件' in await pg.inner_text('.gc-prog') and '通報' in await pg.inner_text('.gc-prog') and '自動結算' not in await pg.inner_text('.gc-prog'), await pg.inner_text('.gc-prog'))
        check('同事狀態：卸載中（同一行）', '機邊同事卸載中' in await pg.inner_text('.gc-prog .gc-crew'))
        await wait(pg, "() => __fmb.gateClose.rows[0].bagState[0] === 'done'", 4000)
        el1 = (await ev(pg, "performance.now()") - t_off) / 1000
        r0 = await pg.inner_text('.gc-row >> nth=0')
        check('第 1 件先回報（混合狀態：已卸載＋卸載中）', 2.0 <= el1 <= 3.5 and '已卸載' in r0 and '卸載中' in r0 and '已回報 1／2 件' in await pg.inner_text('.gc-prog'), (el1, r0))
        check('混合狀態：已卸載那件換成完成圖示', await pg.locator('.gc-bag.done img').count() == 1)
        await pg.screenshot(path=OUT + 'desktop_1280x720_7_partial.png')
        check('第 2 件還沒回報：不能結算', not await ev(pg, "!!window.__fmb_result") and not await ev(pg, "!!__fmb.gateClose.doneAt"))
        # 暫停時第 2 件不會回報、不會結算
        await ev(pg, "document.querySelector('.hpause').click()"); await pg.wait_for_timeout(3500)
        check('暫停中：第 2 件不回報、不結算', await ev(pg, "__fmb.gateClose.rows[0].bagState[1]") == 'unloading' and not await ev(pg, "!!window.__fmb_result"))
        await pg.click('.pause2 .u-start'); await pg.wait_for_timeout(100)
        await wait(pg, "() => __fmb.gateClose.rows[0].bagState[1] === 'done'", 5000)
        check('第 2 件回報：旅客完成拉客', await ev(pg, "__fmb.gateClose.rows[0].status") == 'offloaded')
        await pg.wait_for_timeout(1500)
        check('每件都回報後：停在「通報裝載組與督導並關艙」，不自動結算', not await ev(pg, "!!window.__fmb_result") and '通報裝載組與督導並關艙' in await pg.inner_text('.gc-report'))
        await ev(pg, "(() => { const b = document.querySelector('.gc-report'); b.click(); b.click(); })()")
        await wait(pg, "() => !!window.__fmb_result", 6000)
        res = await ev(pg, "window.__fmb_result")
        check('按通報後結算、記錄已通報', res is not None and res['offloadedBags'] == 2 and res.get('gateCloseReported') is True, res and {k: res.get(k) for k in ('offloadedBags', 'gateCloseReported')})
        grace = 5 if res.get('overtimeEntered') else 10  # noShow.ts delayGraceS（Iris 2026-12-28）：沒進延長登機 10 秒、進入過 5 秒
        exp_pen = min(250, round(max(0, res['closeDelay'] - grace) * 4))
        check(f'延誤只扣分：超過 {grace} 秒寬限每秒 −4', abs(res['delayPenalty'] - exp_pen) <= 1 and res['score'] == max(0, score0 - res['delayPenalty']), {'delay': res['closeDelay'], 'pen': res['delayPenalty'], 'score0': score0, 'score': res['score']})
        # 重複回呼：結算後再跑卸載回報、再呼叫一次，不會重複結算
        await pg.wait_for_timeout(2500)
        check('結算只發生一次（完成訊息與結果各一次）', await ev(pg, "__fmb.log.filter((x) => x.startsWith('未登機旅客處理完成')).length") == 1 and await pg.locator('.res4').count() <= 1)
        # 設計檢查 #6：分類人數與延誤明細在「本班細節」（預設收合），先點開再讀
        if await pg.locator('.r4-detail:not([open]) > summary').count(): await pg.click('.r4-detail > summary'); await pg.wait_for_timeout(200)
        sub = await pg.inner_text('.r4-sub') if await pg.locator('.r4-sub').count() else ''
        check('結算畫面：顯示關門後延誤與卸下件數', '關門後延誤' in sub and '卸下行李 2 件' in sub, sub)
        await pg.screenshot(path=OUT + 'desktop_1280x720_8_result.png')
        check('沒有程式錯誤（2 件）', not errs, errs)
        await ctx.close()

        # ===== 8. 鍵盤：卡片與關門名單 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=2')
        await ev(pg, "document.querySelector('.fc-send').focus()"); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        check('鍵盤：Enter 開啟協尋面板且焦點自動進面板', await pg.locator('.sp-sheet').count() == 1 and await ev(pg, "document.querySelector('.sp-sheet').contains(document.activeElement)"))
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250)
        check('鍵盤：Enter 選出協尋方法並啟動協尋', await ev(pg, "__fmb.crew.kind") == 'search')
        await to_close(pg)
        FOC = "() => { const a = document.activeElement; const d = document.querySelector('.gc-sheet'); return { cls: a ? a.className : '', inSheet: !!(d && a && d.contains(a)) }; }"
        f = await ev(pg, FOC)
        check('鍵盤：關門名單開啟時焦點在第一位旅客', f['inSheet'] and 'gc-who' in f['cls'], f)
        seen = []
        for _ in range(5): await pg.keyboard.press('Tab'); seen.append(await ev(pg, FOC))
        check('鍵盤：Tab 焦點都留在名單內', all(x['inSheet'] for x in seen), [x['cls'][:10] for x in seen])
        await ev(pg, "document.querySelector('.gc-row .gc-who').focus()"); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
        check('鍵盤：Enter 查托運', await ev(pg, "__fmb.gateClose.rows[0].checked"))
        await ev(pg, "document.querySelector('.gc-row .gc-off').focus()"); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        check('鍵盤：Enter 通知卸載後焦點仍在名單內', await ev(pg, "__fmb.gateClose.rows[0].status") == 'offloading' and (await ev(pg, FOC))['inSheet'])
        check('沒有程式錯誤（鍵盤）', not errs, errs)
        await ctx.close()

        # ===== 9. 版面：1280×720（完整卡片）、844×390／667×375（手機精簡最後登機小卡片，PR #94） =====
        for (w, h) in [(1280, 720), (844, 390), (667, 375)]:
            mob = h <= 430; tag = f'{w}x{h}'; pre = ('mobile_' if mob else 'desktop_') + tag
            for staff in ['idle', 'stroller']:
                ctx, pg, errs = await fixture(b, f'staff={staff}&bags=2', {'width': w, 'height': h}, mob)
                if mob:
                    # 強制同時出現：櫃檯旅客對話、排隊旅客對話、最後廣播、協尋線索
                    await ev(pg, "__fmb.pax.forEach((p) => { if (!p.boarded) p.line = p.state === 'counter' ? '這是我的登機證。' : '請問還要等多久？'; })")
                    await pg.wait_for_timeout(400)
                    bub = await ev(pg, "[...document.querySelectorAll('.bubble2')].filter((e) => e.offsetParent).length")
                    check(f'{tag} {staff}：排隊旅客的對話先隱藏，只留櫃檯這位（≤ 1 個泡泡）', bub <= 1, bub)
                    check(f'{tag} {staff}：最後廣播不另跳地勤訊息框', await pg.locator('.dlg.who-staff').count() == 0)
                    bar = await ev(pg, FC_STATUS)
                    check(f'{tag} {staff}：狀態列一句話顯示現況', bar is not None and (('有協尋線索' in bar) if staff == 'idle' else ('交接娃娃車' in bar)), bar)
                    check(f'{tag} {staff}：協尋卡預設收起（沒有線索全文）', await pg.locator('.fc-clue').count() == 0)
                    await pg.screenshot(path=OUT + f'{pre}_calm_{staff}.png')
                    if staff == 'idle':
                        await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(250)
                        sp_txt = await pg.inner_text('.sp-sheet')
                        check(f'{tag}：點開協尋線索：開啟 5 方法面板且含線索', '同事剛看到林志明往隔壁 B15 登機門的方向走' in sp_txt and await pg.locator('.sp-opt').count() == 4 and await pg.locator('.sp-call').count() == 1, sp_txt[:120])
                        for sel in ['.sp-sheet', '.sp-opt', '.sp-call', '.sp-close']:
                            v = await in_view(pg, sel)
                            check(f'{tag}：{sel} 完整在畫面內' + ('、觸控 ≥ 44px' if sel in ('.sp-opt', '.sp-call', '.sp-close') else ''), v and v['ok'] and (sel == '.sp-sheet' or v['h'] >= 44), v)
                        fit_sp = await ev(pg, TEXT_FIT, '.sp-sheet button')
                        check(f'{tag}：協尋面板按鈕的文字都在按鈕內', not fit_sp, fit_sp)
                        fs_sp = await ev(pg, MIN_FONT, '.sp-sheet')
                        check(f'{tag}：協尋面板文字 ≥ 12px', fs_sp >= 11.9, fs_sp)
                        await pg.screenshot(path=OUT + f'{pre}_search_panel.png')
                        await pg.click('.sp-close'); await pg.wait_for_timeout(150)
                    ov = await ev(pg, "(() => { const c = document.querySelector('.fc-card').getBoundingClientRect(); const e = document.querySelector('.act2, .act-grid'); if (!e) return true; const s = e.getBoundingClientRect(); return c.right <= s.left + 1 || c.bottom <= s.top + 1; })()")
                    check(f'{tag} {staff}：卡片不蓋住櫃檯按鈕', ov)
                    fit = await ev(pg, TEXT_FIT, '.fc-card button')
                    check(f'{tag} {staff}：最後登機卡按鈕的文字都在按鈕內', not fit, fit)
                    # 精簡卡片沒有 .secondary 樣式（PR #94 設計：手機卡片一律是收合的小標籤），「降成次要」改驗卡片是精簡小卡片且收合、沒有展開的詳情
                    check(f'{tag} {staff}：櫃檯有人：主按鈕上方「先處理眼前旅客」、左上卡片是收合的精簡小卡片（次要）', await pg.locator('.next-tag').count() == 1 and '先處理眼前旅客' in await pg.inner_text('.next-tag') and await pg.locator('.fc-card.mini:not(.open)').count() == 1 and await pg.locator('.fc-body').count() == 0)
                    ok_scan0 = await ev(pg, "(() => { const b = document.querySelector('.act2 .u-scan, .act2 .talk-first, .act-grid .u-board'); if (!b) return 'none'; const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(e) || (e && e.classList.contains('next-tag')); })()")
                    check(f'{tag} {staff}：櫃檯主按鈕沒被遮住、可以按', ok_scan0 is True, ok_scan0)
                    if staff == 'stroller':
                        await ev(pg, "__fmb.pax.forEach((p) => { if (!p.boarded && p.state !== 'done') { p.state = 'done'; p.boarded = true; p.status = 'boarded'; } })"); await pg.wait_for_timeout(400)
                        hint = await ev(pg, COUNTER_HINT); call_lb = await ev(pg, "(() => { const b = document.querySelector('.fc-card.mini .fc-call'); return b && !b.disabled ? b.getAttribute('aria-label') : null; })()")
                        # 建議「可再次廣播」：櫃檯提示；喇叭（再次廣播）可按且 aria-label 顯示剩餘次數；不再標「先處理眼前旅客」。精簡卡片的喇叭沒有主色（.suggest）樣式
                        check(f'{tag}：櫃檯空了、同事忙：建議「可再次廣播」（櫃檯提示），喇叭可按並顯示剩餘次數', hint is not None and '可以再次廣播' in hint and bool(call_lb) and call_lb.startswith('再次廣播（剩 ') and await pg.locator('.next-tag').count() == 0, (hint, call_lb))
                        await pg.screenshot(path=OUT + f'{pre}_calm_suggest_call.png')
                    fs = await ev(pg, MIN_FONT, '.fc-card')
                    check(f'{tag} {staff}：最後登機卡文字 ≥ 12px', fs >= 11.9, fs)
                    if staff == 'idle':
                        await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(150)
                        t0 = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(500)
                        check(f'{tag}：協尋面板開著時倒數繼續', await ev(pg, "__fmb.t") > t0)
                        await pg.click('.sp-close'); await pg.wait_for_timeout(150)
                        await ev(pg, "__fmb.pax.forEach((p) => { if (!p.boarded && p.state !== 'done') { p.state = 'done'; p.boarded = true; p.status = 'boarded'; } })"); await pg.wait_for_timeout(400)
                        hint = await ev(pg, COUNTER_HINT); bar = await ev(pg, FC_STATUS)
                        # 建議「可看線索協尋」：櫃檯提示；狀態小行「有協尋線索」；放大鏡（協尋線索）在。精簡卡片的放大鏡沒有主色（.suggest）樣式
                        check(f'{tag}：櫃檯空了、同事有空、時間夠：建議「可看線索協尋」（櫃檯提示＋狀態小行），放大鏡協尋鈕在', hint is not None and '可以依線索選擇協尋方式' in hint and bar is not None and '有協尋線索' in bar and await pg.locator('.fc-card.mini .fc-cluebtn').count() == 1 and await pg.locator('.next-tag').count() == 0, (hint, bar))
                        await pg.screenshot(path=OUT + f'{pre}_calm_suggest_send.png')
                        await pg.click('.fc-card.mini .fc-tag'); await pg.wait_for_timeout(250)
                        v1 = await in_view(pg, '.fc-cluebtn'); v2 = await in_view(pg, '.fc-call')
                        hint = await ev(pg, COUNTER_HINT); bar = await ev(pg, FC_STATUS)
                        check(f'{tag}：展開「詳情」時操作鈕還在、完整在畫面內', await pg.locator('.fc-body').count() == 1 and v1 and v1['ok'] and v2 and v2['ok'] and hint is not None and '可以依線索選擇協尋方式' in hint and bar is not None and '有協尋線索' in bar, (v1, v2, hint, bar))
                        ov2 = await ev(pg, "(() => { const c = document.querySelector('.fc-card').getBoundingClientRect(); const e = document.querySelector('.act2, .act-grid, .u-stop'); if (!e) return true; const s = e.getBoundingClientRect(); return c.right <= s.left + 1 || c.bottom <= s.top + 1; })()")
                        check(f'{tag}：展開「詳情」也不蓋住櫃檯區按鈕', ov2)
                        fit = await ev(pg, TEXT_FIT, '.fc-card button')
                        check(f'{tag}：展開「詳情」時按鈕文字都在框內', not fit, fit)
                        await pg.screenshot(path=OUT + f'{pre}_calm_detail.png')
                        await pg.click('.fc-card.mini .fc-tag'); await pg.wait_for_timeout(200)
                        check(f'{tag}：櫃檯下方的提示和狀態列一致（選擇協尋方式）', '選擇協尋方式' in await ev(pg, "document.body.innerText"))
                        await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(200)
                        await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(300)
                        bar = await ev(pg, FC_STATUS)
                        check(f'{tag}：選完自動收回，狀態列顯示協尋方法與秒數', await pg.locator('.sp-sheet').count() == 0 and bar is not None and re.search(r'鄰近登機門查詢 \d+秒', bar) is not None, bar)
                        ok_scan = await ev(pg, "(() => { const b = document.querySelector('.act2 .u-scan, .act2 .talk-first, .act-grid .u-board'); if (!b) return 'none'; const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(e); })()")
                        check(f'{tag}：櫃檯按鈕沒被遮住、可以按', ok_scan in (True, 'none'), ok_scan)
                else:
                    for sel in ['.fc-call', '.fc-send', '.fc-clue']:
                        v = await in_view(pg, sel)
                        check(f'{tag} {staff}：{sel} 完整在畫面內' + ('' if sel == '.fc-clue' else '、觸控 ≥ 44px'), v and v['ok'] and (sel == '.fc-clue' or v['h'] >= 44), v)
                    fs = await ev(pg, MIN_FONT, '.fc-clue')
                    check(f'{tag} {staff}：線索文字 ≥ 12px', fs >= 11.9, fs)
                    await pg.screenshot(path=OUT + f'{pre}_clue_{staff}.png')
                if staff == 'idle':
                    if mob:  # 上面把場內旅客都處理掉了；關門名單用新的一班（同一個固定情境）
                        check(f'沒有程式錯誤（{tag} {staff} 協尋）', not errs, errs)
                        await ctx.close()
                        ctx, pg, errs = await fixture(b, f'staff={staff}&bags=2', {'width': w, 'height': h}, mob)
                        await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(150); await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(200)
                    await to_close(pg)
                    check(f'{tag}：關門後收掉對話與協尋卡，只留未到名單', await pg.locator('.dlg').count() == 0 and await pg.locator('.fc-card').count() == 0 and await pg.locator('.gc-sheet').count() == 1)
                    await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(200)
                    for sel in ['.gc-row .gc-off', '.gc-row:nth-child(2) .gc-who']:
                        v = await in_view(pg, sel)
                        check(f'{tag}：{sel} 在畫面內且觸控 ≥ 44px', v and v['ok'] and v['h'] >= 44, v)
                    hud = await ev(pg, "(() => { const s = document.querySelector('.gc-sheet').getBoundingClientRect(); const t = document.querySelector('.hcard.timer').getBoundingClientRect(); return s.top >= t.bottom - 1; })()")
                    check(f'{tag}：名單不蓋住倒數（HUD）', hud)
                    await pg.screenshot(path=OUT + f'{pre}_close_ready.png')
                    await pg.click('.gc-row >> nth=0 >> .gc-off')
                    await wait(pg, "() => __fmb.gateClose.rows[0].bagState[0] === 'done'", 4000); await pg.wait_for_timeout(100)
                    fs = await ev(pg, MIN_FONT, '.gc-sheet')
                    check(f'{tag}：名單文字 ≥ 12px', fs >= 11.9, fs)
                    v = await in_view(pg, '.gc-prog')
                    check(f'{tag}：進度行（已回報幾件）在畫面內', v and v['ok'] and '已回報' in await pg.inner_text('.gc-prog'), v)
                    check(f'{tag}：還有人沒處理：提示「還有 N 位待處理」，不是只要等', '還有 2 位待處理' in await pg.inner_text('.gc-prog'), await pg.inner_text('.gc-prog'))
                    await pg.screenshot(path=OUT + f'{pre}_close_partial.png')
                check(f'沒有程式錯誤（{tag} {staff}）', not errs, errs)
                await ctx.close()

        # ===== 12. 關門：一位 2 件＋兩位 0 件，全部處理完才結算；一次只展開一位 =====
        for (w, h) in [(844, 390), (1280, 720)]:
            mob = h <= 430; tag = f'{w}x{h}'
            ctx, pg, errs = await fixture(b, 'staff=idle&bags=2', {'width': w, 'height': h}, mob)
            await to_close(pg)
            n = await pg.locator('.gc-row').count()
            await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.click('.gc-row >> nth=0 >> .gc-off')
            await pg.click('.gc-row >> nth=1 >> .gc-who'); await pg.wait_for_timeout(200)
            check(f'{tag}：一次只展開一位（點下一位，第一位收起）', await pg.locator('.gc-bags').count() == 0 and await pg.locator('.gc-row >> nth=1 >> .gc-none').count() == 1)
            check(f'{tag}：收起的那位仍看得到卸載進度', '已卸載' in await pg.inner_text('.gc-row >> nth=0'), await pg.inner_text('.gc-row >> nth=0'))
            await wait(pg, "() => __fmb.gateClose.rows[0].status === 'offloaded'", 7000); await pg.wait_for_timeout(1600)
            check(f'{tag}：2 件都卸完、還有 {n - 1} 位 0 件沒處理：不能結算', not await ev(pg, "!!window.__fmb_result") and not await ev(pg, "!!__fmb.gateClose.doneAt"))
            check(f'{tag}：提示還有幾位待處理（進度行）', f'還有 {n - 1} 位待處理' in await pg.inner_text('.gc-prog'), await pg.inner_text('.gc-prog'))
            await pg.click('.gc-row >> nth=1 >> .gc-pull'); await pg.wait_for_timeout(150)
            for i in range(2, n):
                await pg.click(f'.gc-row >> nth={i} >> .gc-who'); await pg.click(f'.gc-row >> nth={i} >> .gc-pull'); await pg.wait_for_timeout(150)
            await report(pg)
            await wait(pg, "() => !!window.__fmb_result", 6000)
            check(f'{tag}：全部處理完並通報才結算', (await ev(pg, "window.__fmb_result"))['offloadedBags'] == 2)
            check(f'沒有程式錯誤（{tag} 0＋2 件）', not errs, errs)
            await ctx.close()

        # ===== 13. 最後一件卸完、結算畫面出來前按暫停：等「繼續值勤」並通報才結算 =====
        ctx, pg, errs = await fixture(b, 'staff=idle&bags=1')
        await to_close(pg)
        n = await pg.locator('.gc-row').count()
        for i in range(1, n):
            await pg.click(f'.gc-row >> nth={i} >> .gc-who'); await pg.click(f'.gc-row >> nth={i} >> .gc-pull'); await pg.wait_for_timeout(120)
        await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.click('.gc-row >> nth=0 >> .gc-off')
        await wait(pg, "() => !!__fmb.gateClose.doneAt", 7000)
        await ev(pg, "document.querySelector('.hpause').click()"); await pg.wait_for_timeout(3000)
        check('全部處理完後按暫停：暫停中不會跳到結算', not await ev(pg, "!!window.__fmb_result") and await pg.locator('.pause2').count() == 1)
        await pg.click('.pause2 .u-start')
        await report(pg)
        await wait(pg, "() => !!window.__fmb_result", 5000)
        check('按「繼續值勤」並通報後才結算，且只結算一次', await ev(pg, "__fmb.log.filter((x) => x.startsWith('未登機旅客處理完成')).length") == 1)
        check('沒有程式錯誤（暫停結算）', not errs, errs)
        await ctx.close()

        # ===== 10. 正式版：沒有固定情境；其他航線不變；舊存檔 =====
        ctx, pg, errs = await ctx_with(b, REL, 'qa=noshow&staff=stroller&bags=0')
        await start(pg, '紐約')
        st = await ev(pg, "({ t: __fmb.t, fx: __fmb.fx === undefined || __fmb.fx === null, crew: __fmb.crew.kind, globals: __fmb.globals.length })")
        check('正式版：網址加 ?qa=noshow 也不會進固定情境（從 0 秒開始、同事待命）', st['t'] < 1 and st['fx'] and st['crew'] == 'idle', st)
        check('沒有程式錯誤（正式版紐約）', not errs, errs)
        await ctx.close()
        for city in ['曼谷', '東京']:
            ctx, pg, errs = await ctx_with(b, REL)
            await start(pg, city)
            # Issue #45：關艙行李核對推廣到所有航線（有托運資料、會進關門名單），協尋（線索、派人找）維持紐約限定
            check(f'{city}：有托運資料、會做關艙核對，但不啟用協尋', await ev(pg, "!__fmb.noShow && __fmb.gateCheck && __fmb.pax.every((p) => Array.isArray(p.checkedBags))"))
            await ev(pg, "__fmb.t = Math.max(__fmb.t, 0.6 * __fmb.baseTotal + 0.05)")
            await wait(pg, "() => __fmb.finalCalled || !!__fmb.modal", 5000)
            while await handle_modal(pg): pass
            await pg.wait_for_timeout(300)
            check(f'{city}：最後登機沒有線索', await pg.locator('.fc-clue').count() == 0 and await ev(pg, "__fmb.clue === null"))
            await ev(pg, "__fmb.t = __fmb.total - 0.01")
            await wait(pg, "() => !!window.__fmb_result || !!__fmb.ot", 10000)
            if await ev(pg, "!!__fmb.ot"): await ev(pg, "__fmb.t = __fmb.ot.cap - 0.01")  # Issue #40：場內有人時先延長登機（所有航線）
            await wait(pg, "() => !!window.__fmb_result || !!__fmb.gateClose", 10000)
            had_close = await ev(pg, "!!__fmb.gateClose")
            check(f'{city}：關門名單裡沒有協尋（同事待命、沒有線索）', not had_close or await ev(pg, "__fmb.crew.kind === 'idle' && __fmb.clue === null"))
            await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)
            rr = await ev(pg, "window.__fmb_result")
            check(f'{city}：倒數歸零後結算（有未登機旅客時先處理完關門名單）', rr is not None and (had_close or rr.get('closeDelay') is None or rr.get('closeDelay') == rr.get('overtimeSec')), {k: rr.get(k) for k in ('closeDelay', 'overtimeSec', 'pulledPax')})
            check(f'沒有程式錯誤（{city}）', not errs, errs)
            await ctx.close()
        old = {'xp': 2000, 'flights': 12, 'coins': 40, 'tutorialSeen': True}  # V6.3 以前的存檔：沒有教學、娃娃車欄位
        ctx, pg, errs = await ctx_with(b, REL, save=old)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '紐約')
        check('舊存檔：可以開紐約航班、有托運資料', await ev(pg, "__fmb.noShow && __fmb.pax.every((p) => Array.isArray(p.checkedBags))"))
        saved = await ev(pg, "JSON.parse(localStorage.getItem('fmb_save_v1'))")
        check('舊存檔：原本的經驗與遊戲幣沒被改動', saved['xp'] == 2000 and saved['coins'] == 40, saved)
        check('沒有程式錯誤（舊存檔）', not errs, errs)
        await ctx.close()

        # ===== 11. 共用人力：紐約娃娃車交接後，同事推車離開；找人中娃娃車要等同事回來 =====
        ctx, pg, errs = await ctx_with(b, REL)
        await start(pg, '紐約')
        for _ in range(120):
            if await ev(pg, "!!__fmb.stroller"): break
            if await handle_modal(pg): continue
            c = await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { sc: c.scanned, need: c.need, grp: c.group } : null; })()")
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
        check('同事去協尋：娃娃車套好袋也不能交接，顯示「同事協尋中」', await ev(pg, "document.querySelector('.st-staff').disabled") and '協尋中' in give and await pg.locator('.st-staff.away').count() == 1, give)
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
        await pg.click('.st-staff'); await wait(pg, "() => !__fmb.stroller", 4000)
        cr = await ev(pg, "({ kind: __fmb.crew.kind, eta: (__fmb.crew.until - __fmb.t) / __fmb.rpg, done: __fmb.strollerDone })")
        check('紐約：交接娃娃車後同事推車離開約 20 遊戲秒（共用人力）', cr['done'] == 1 and cr['kind'] == 'stroller' and 18 <= cr['eta'] <= 20.5, cr)
        check('沒有程式錯誤（共用人力）', not errs, errs)
        await ctx.close()

        # ===== 13. Issue #5 Phase 2：巴黎航線開放協尋＋選對／選錯差異（roll=0.6）＋ 740×360／568×320 版面 =====
        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&staff=idle&bags=1&roll=0.6&method=transferInfo')
        await start(pg, '巴黎')
        await wait(pg, "() => !!__fmb.clue", 10000); await pg.wait_for_timeout(200)
        await pg.click('.fc-send'); await pg.wait_for_timeout(200)
        check('巴黎：開啟 5 方法協尋面板', await pg.locator('.sp-sheet').count() == 1 and await pg.locator('.sp-opt').count() == 4)
        await pg.screenshot(path=OUT + 'paris_1280x720_search_panel.png')
        await pg.click('.sp-opt[data-method=transferInfo]'); await pg.wait_for_timeout(200)
        c_opt = await ev(pg, "({ kind: __fmb.crew.kind, matched: __fmb.crew.matched, found: __fmb.crew.found, dur: Math.round((__fmb.crew.until - __fmb.t) / __fmb.rpg) })")
        check('巴黎選對（roll=0.6）：25 秒且找到', c_opt['matched'] is True and c_opt['found'] is True and abs(c_opt['dur'] - 25) <= 1, c_opt)
        check('沒有程式錯誤（巴黎選對）', not errs, errs)
        await ctx.close()

        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&staff=idle&bags=1&roll=0.6&method=transferInfo')
        await start(pg, '巴黎')
        await wait(pg, "() => !!__fmb.clue", 10000); await pg.wait_for_timeout(200)
        await pg.click('.fc-send'); await pg.wait_for_timeout(200)
        await pg.click('.sp-opt[data-method=supervisor]'); await pg.wait_for_timeout(200)
        c_bad = await ev(pg, "({ kind: __fmb.crew.kind, matched: __fmb.crew.matched, found: __fmb.crew.found, dur: Math.round((__fmb.crew.until - __fmb.t) / __fmb.rpg) })")
        check('巴黎選錯（roll=0.6）：45 秒且沒找到', c_bad['matched'] is False and c_bad['found'] is False and abs(c_bad['dur'] - 45) <= 1, c_bad)
        check('沒有程式錯誤（巴黎選錯）', not errs, errs)
        await ctx.close()

        for (w, h) in [(740, 360), (568, 320)]:
            tag = f'{w}x{h}'
            ctx, pg, errs = await fixture(b, 'staff=idle&bags=2', {'width': w, 'height': h}, True)
            await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(250)
            for sel in ['.sp-sheet', '.sp-opt', '.sp-call', '.sp-close']:
                v = await in_view(pg, sel)
                check(f'{tag}：{sel} 完整在畫面內' + ('、觸控 ≥ 44px' if sel != '.sp-sheet' else ''), v and v['ok'] and (sel == '.sp-sheet' or v['h'] >= 44), v)
            fit_sp = await ev(pg, TEXT_FIT, '.sp-sheet button')
            check(f'{tag}：協尋面板按鈕文字不溢出', not fit_sp, fit_sp)
            fs_sp = await ev(pg, MIN_FONT, '.sp-sheet')
            check(f'{tag}：協尋面板文字 ≥ 12px', fs_sp >= 11.9, fs_sp)
            await pg.screenshot(path=OUT + f'mobile_{tag}_search_panel.png')
            check(f'沒有程式錯誤（{tag}）', not errs, errs)
            await ctx.close()

        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)

asyncio.run(main())
