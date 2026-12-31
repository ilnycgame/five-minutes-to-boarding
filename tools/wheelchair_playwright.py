#!/usr/bin/env python3
# V6.6 輪椅機邊交接（Issue #16）瀏覽器情境測試；V6.7 起含一般遊玩自然出現（Issue #22）
# 用法：
#   npm run build:qa && npx vite build
#   python3 tools/wheelchair_playwright.py dist-qa/index.html dist/index.html <截圖資料夾>
# 第 1 個參數是 QA 建置（晚段交會固定情境 ?qa=noshow&wc=1）；第 2 個是正式建置（?wc=1 測試參數、其他航線與舊存檔）。
import asyncio, json, sys, os
from playwright.async_api import async_playwright

QA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html')
REL = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html')
OUT = (sys.argv[3] if len(sys.argv) > 3 else '/tmp/wc_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
AUTO_CLOSE = "(() => { if (window.__acIv) return; window.__acIv = setInterval(() => { if (window.__fmb_result) { clearInterval(window.__acIv); return; } if (!window.__fmb || !__fmb.gateClose) return; const rep = document.querySelector('.gc-report:not([disabled])'); if (rep) { rep.click(); return; } const go = document.querySelector('.gc-row:not(.done) .gc-go'); if (go) { go.click(); return; } const who = [...document.querySelectorAll('.gc-row.open:not(.done) .gc-who')].find((b) => b.getAttribute('aria-expanded') !== 'true'); if (who) who.click(); }, 300); })()"  # Issue #45：所有航線停止登機後若有未登機旅客會先進關艙面板；這裡照玩家操作自動處理完名單再結算
PASS = FAIL = 0

def check(name, cond, info=''):
    global PASS, FAIL
    if cond: PASS += 1; print('PASS', name)
    else: FAIL += 1; print('FAIL', name, info)

SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'achievements': ['first', 'stroller']}
SV_DONE = {**SV, 'wheelchairTutorial': 'done', 'achievements': ['first', 'stroller', 'wheelchair_handover']}

async def ctx_with(b, src, query='', save=SV, vp=None, mob=False, keep_storage=None):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src + '?speed=1.001' + (('&' + query) if query else '')); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def ev(pg, js, arg=None): return await pg.evaluate(js, arg)
async def wait(pg, js, timeout=20000): await pg.wait_for_function(js, timeout=timeout)

async def start(pg, city):
    await pg.click('text=開始值勤')
    # 「今日執勤報到」：每個工作階段第一次進入選航班會自動彈出，先按確認關掉
    if await pg.locator('[data-ui="checkin-confirm"]').count(): await pg.click('[data-ui="checkin-confirm"]')
    await pg.click(f'.fb-row:has-text("{city}")'); await pg.click('text=開始登機作業')
    await wait(pg, "() => window.__fmb && __fmb.pax.length > 0")

async def handle_modal(pg):
    m = await ev(pg, "__fmb.modal ? { phase: __fmb.modal.phase, best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
    if not m: return False
    if m['phase'] == 'choose': await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
    else: await pg.click('.ubtn.u-board.wide')
    await pg.wait_for_timeout(200); return True

WC = "__fmb.pax.find((p) => p.wcFlow)"
async def to_wc_counter(pg):
    """把輪椅旅客前面的旅客都處理掉（不影響輪椅旅客本身），等他走到櫃檯"""
    await ev(pg, "(() => { const w = " + WC + "; for (const p of __fmb.pax) { if (p === w) break; if (p.state !== 'counter' && p.state !== 'queue') continue; p.state = 'done'; p.boarded = true; p.status = 'boarded'; __fmb.served.add(p.id); } })()")
    await wait(pg, "() => " + WC + ".state === 'counter'", 8000); await pg.wait_for_timeout(250)

async def talk_and_scan(pg):
    """實際對話（選合適回應）→ 掃描，等交接畫面開啟"""
    # 等掃描鈕可以按再按：對話選項、旅客走到櫃檯都可能慢一點（原本只等 6 輪，負載高時偶發逾時）
    for _ in range(80):
        if await handle_modal(pg): continue
        if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(250); continue
        # 12/31：輪椅旅客一定要先對話（Issue #9），對話完成（talked）才掃描，避免按到畫面重畫前殘留的掃描鈕（同第 6 節）
        # （需要對話＝今日故事、語言／行動協助、輪椅，同 src/talk.ts 預設規則 need）
        if await pg.locator('.act2 .u-scan:not([disabled])').count() and await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return !__fmb.modal && !__fmb.scanning && !!c && (!!c.talked || !(c.featured || c.need || c.origIssue === 'wheelchair')); })()"): break
        await pg.wait_for_timeout(150)
    await pg.click('.act2 .u-scan')
    try: await wait(pg, "() => !!__fmb.wc", 10000)
    except Exception:
        # 12/31：最終版本重跑時偶發一次「交接畫面 10 秒沒開」就中斷，沒有現場資料。照舊中斷，但先印出狀態以便追查
        print('DIAG talk_and_scan 交接畫面沒開：' + json.dumps(await ev(pg, """() => { const c = __fmb.pax.find((p) => p.state === 'counter');
          return { t: __fmb.t, modal: __fmb.modal && { kind: __fmb.modal.kind, ev: __fmb.modal.ev, phase: __fmb.modal.phase }, scanning: !!__fmb.scanning, wc: !!__fmb.wc,
            crew: __fmb.crew && __fmb.crew.kind, counter: c && { name: c.name, issue: c.issue, need: c.need, talked: c.talked, scanned: c.scanned, wcFlow: !!c.wcFlow, wcBoarded: !!c.wcBoarded },
            act2: (document.querySelector('.act2') || {}).innerText, fb: (document.querySelector('.dlg') || {}).innerText }; }"""), ensure_ascii=False), flush=True)
        raise
    await pg.wait_for_timeout(250)

async def board_counter(pg):
    """照一般流程處理櫃檯上的一般旅客：對話（若需要）→ 掃描 → 確認登機"""
    for _ in range(40):
        if await handle_modal(pg): continue
        c = await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { id: c.id, sc: c.scanned, wc: !!c.wcFlow } : null; })()")
        if not c: await pg.wait_for_timeout(200); continue
        if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(200); continue
        if not c['sc']:
            await wait(pg, "() => !__fmb.scanning")
            if await pg.locator('.act2 .u-scan:not([disabled])').count(): await pg.click('.act2 .u-scan'); await wait(pg, "() => !__fmb.scanning")
            await pg.wait_for_timeout(150); continue
        await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300)
        return c['id']
    return None

async def in_view(pg, sel):
    return await ev(pg, """(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: Math.round(r.width), h: Math.round(r.height) }; }""", sel)
TEXT_FIT = """(sel) => { const bad = []; document.querySelectorAll(sel).forEach((b) => { if (!b.offsetParent) return; const r = b.getBoundingClientRect(); const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) { if (q.left < r.left - 1 || q.right > r.right + 1 || q.top < r.top - 1 || q.bottom > r.bottom + 1) { bad.push(b.textContent.trim().slice(0, 20)); return; } } } }); return bad; }"""
OVERLAP = """([a, b]) => { const x = document.querySelector(a), y = document.querySelector(b); if (!x || !y) return false; const p = x.getBoundingClientRect(), q = y.getBoundingClientRect(); return !(p.right <= q.left + 1 || q.right <= p.left + 1 || p.bottom <= q.top + 1 || q.bottom <= p.top + 1); }"""
MIN_FONT = """(sel) => { let m = 99; document.querySelectorAll(sel + ' *').forEach((e) => { if (e.children.length === 0 && e.textContent.trim() && getComputedStyle(e).display !== 'none' && e.offsetParent) m = Math.min(m, parseFloat(getComputedStyle(e).fontSize)); }); return m; }"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ===== 1. 首次教學（東京、?wc=1）：停表、不能跳步、連點不重複、交接後續跑、重開不重教 =====
        ctx, pg, errs = await ctx_with(b, REL, 'wc=1')
        await start(pg, '東京')
        check('?wc=1：這班有一位輪椅交接旅客，排在後段', await ev(pg, "(() => { const k = __fmb.pax.findIndex((p) => p.wcFlow); return __fmb.pax.filter((p) => p.wcFlow).length === 1 && k >= Math.floor(__fmb.pax.length * 0.6); })()"))
        await to_wc_counter(pg)
        b0 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
        await talk_and_scan(pg)
        st = await ev(pg, "({ wc: __fmb.wc, issue: " + WC + ".issue, modal: !!__fmb.modal })")
        check('掃描通過：不跳「需要特殊登機協助」選項，開啟輪椅交接（教學）', st['wc'] and st['wc']['stage'] == 'tag' and st['wc']['teach'] and not st['modal'] and st['issue'] is None, st)
        check('教學：倒數暫停的標示', '倒數暫停' in await pg.inner_text('.hcard.timer') and '教學' in await pg.inner_text('.st-badge'))
        t0 = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(900)
        check('教學：倒數停住', await ev(pg, "__fmb.t") == t0)
        await ev(pg, "document.querySelector('.wc-pax').click()"); await pg.wait_for_timeout(150)
        check('貼標前點旅客：不能換乘、不計登機', await ev(pg, "__fmb.wc.stage") == 'tag' and await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == b0)
        await pg.screenshot(path=OUT + 'desktop_1280x720_1_tag.png')
        await ev(pg, "(() => { const c = document.querySelector('.wc-chair'); c.click(); c.click(); })()"); await pg.wait_for_timeout(200)
        check('貼行李條（連點只貼一次）→ 換乘', await ev(pg, "__fmb.wc.stage") == 'transfer' and await ev(pg, "__fmb.log.filter((x) => x.includes('自有輪椅貼上行李條')).length") == 1)
        check('換乘前：還沒登機、不能交接', await ev(pg, WC + ".boarded") is not True and await pg.locator('.wc-crew').count() == 0)
        await pg.screenshot(path=OUT + 'desktop_1280x720_2_transfer.png')
        s0 = await ev(pg, "__fmb.score")
        await ev(pg, "(() => { const c = document.querySelector('.wc-pax'); c.click(); c.click(); })()"); await pg.wait_for_timeout(300)
        b1 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
        check('換乘＝推往空橋：登機 +1（連點只算一次），不用再按確認登機', b1 == b0 + 1 and await ev(pg, WC + ".wcBoarded") is True and await ev(pg, "__fmb.log.filter((x) => x.includes('推往空橋')).length") == 1, (b0, b1))
        check('推往空橋時還沒發交接獎勵', await ev(pg, "__fmb.wcDone") == 0)
        await pg.wait_for_timeout(1300)
        check('教學：推往空橋後畫面留著，帶到交接', await ev(pg, "__fmb.wc && __fmb.wc.stage") == 'receive' and await pg.locator('.wc-crew.ready').count() == 1)
        await pg.screenshot(path=OUT + 'desktop_1280x720_3_receive.png')
        sc1 = await ev(pg, "__fmb.score")
        await ev(pg, "(() => { const c = document.querySelector('.wc-crew'); c.click(); c.click(); })()"); await pg.wait_for_timeout(200)
        check('交接輪椅：輪椅交接完成，+15 分只發一次', await ev(pg, "__fmb.wcDone") == 1 and await ev(pg, "__fmb.score") == sc1 + 15 and await ev(pg, WC + ".wcChairDone") is True)
        check('交接提示：解鎖成就「輪椅也登機」', '輪椅也登機' in await pg.inner_text('.st-toast'))
        tr = await ev(pg, "__fmb.t")
        check('交接後同事推輪椅離開（共用人力）', await ev(pg, "__fmb.crew.kind") == 'wheelchair')
        check('教學版：交接畫面裡已播同事推走輪椅，不再另外從角落滑出（Issue #23）', await pg.locator('.wc-exit').count() == 0)
        await pg.wait_for_timeout(1200)
        check('兩件都完成：畫面關閉、叫下一位', await ev(pg, "__fmb.wc") is None and await ev(pg, "!!__fmb.pax.find((p) => p.state === 'counter')"))
        t1 = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(700)
        check('教學全程停表，交接後從原本剩餘時間續跑（沒有重設）', abs(tr - t0) < 0.05 and await ev(pg, "__fmb.t") > t1 >= tr, (t0, tr, t1))
        sv = await ev(pg, "JSON.parse(localStorage.getItem('fmb_save_v1'))")
        check('存檔：教學完成、成就寫入', sv.get('wheelchairTutorial') == 'done' and 'wheelchair_handover' in sv['achievements'])
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()")  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)
        r = await ev(pg, "window.__fmb_result")
        check('結算：輪椅交接 1 位、+10 遊戲幣、沒有未交接', r['wheelchairs'] == 1 and r['wheelchairCoins'] == 10 and not r.get('wheelchairPending'), {k: r.get(k) for k in ['wheelchairs', 'wheelchairCoins', 'wheelchairPending']})
        check('結算：成就只算一次（中途解鎖）', r['midAch'].count('wheelchair_handover') == 1)
        check('沒有程式錯誤（教學）', not errs, errs)
        # 重開：不重教
        await pg.reload(); await pg.wait_for_timeout(400)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg)
        check('重開存檔：不再教學（倒數照走）', await ev(pg, "__fmb.wc.teach") is False and '倒數進行中' in await pg.inner_text('.st-badge'))
        await ctx.close()

        # ===== 2. 計時中：推往空橋後收合畫面、櫃檯照常、狀態列交接 =====
        for (w, h) in [(1280, 720), (844, 390), (667, 375), (740, 360), (932, 430)]:
            mob = h <= 430; tag = f'{w}x{h}'; pre = ('mobile_' if mob else 'desktop_') + tag
            ctx, pg, errs = await ctx_with(b, REL, 'wc=1', SV_DONE, {'width': w, 'height': h}, mob)
            await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg)
            for sel in ['.wc-chair']:
                v = await in_view(pg, sel)
                check(f'{tag}：交接畫面按鈕在畫面內、≥ 44px', v and v['ok'] and v['h'] >= 44, v)
            fit = await ev(pg, TEXT_FIT, '.wc-sheet button'); check(f'{tag}：交接畫面按鈕文字在框內', not fit, fit)
            fs = await ev(pg, MIN_FONT, '.wc-sheet'); check(f'{tag}：交接畫面文字 ≥ 12px', fs >= 11.9, fs)
            if w in (844, 1280): await pg.screenshot(path=OUT + f'{pre}_sheet_tag.png')
            await pg.click('.wc-chair'); await pg.wait_for_timeout(200)
            if w in (844, 1280): await pg.screenshot(path=OUT + f'{pre}_sheet_transfer.png')
            await pg.click('.wc-pax'); await pg.wait_for_timeout(1500)
            check(f'{tag}：計時中推往空橋後收合畫面、叫下一位', await ev(pg, "__fmb.wc") is None and await ev(pg, "!!__fmb.pax.find((p) => p.state === 'counter')"))
            check(f'{tag}：狀態列「輪椅待交接」＋「交接輪椅」（同事有空）', await pg.locator('.wc-row').count() == 1 and '輪椅待交接' in await pg.inner_text('.wc-row') and await pg.locator('.wc-row-btn').count() == 1)
            for sel in ['.wc-row', '.wc-row-btn']:
                v = await in_view(pg, sel); check(f'{tag}：{sel} 在畫面內' + ('、≥ 44px' if sel == '.wc-row-btn' else ''), v and v['ok'] and (sel != '.wc-row-btn' or v['h'] >= 44), v)
            fit = await ev(pg, TEXT_FIT, '.wc-row, .wc-row-btn'); check(f'{tag}：狀態列文字在框內', not fit, fit)
            ovs = await ev(pg, """() => { const w = document.querySelector('.wc-row').getBoundingClientRect(); const hit = []; document.querySelectorAll('.hcard, .act2, .act-grid, .panel2, .pc-serving').forEach((e) => { const q = e.getBoundingClientRect(); if (!(w.right <= q.left + 1 || q.right <= w.left + 1 || w.bottom <= q.top + 1 || q.bottom <= w.top + 1)) hit.push(e.className.split(' ')[0]); }); return hit; }""")
            check(f'{tag}：狀態列不蓋住人數、倒數、櫃檯面板與主按鈕', not ovs, ovs)
            ok_scan = await ev(pg, "(() => { const b = document.querySelector('.act2 .u-scan, .act2 .talk-first'); if (!b) return 'none'; const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(e); })()")
            check(f'{tag}：櫃檯主按鈕可以按（沒被擋）', ok_scan is True, ok_scan)
            await pg.screenshot(path=OUT + f'{pre}_pending.png')
            await pg.click('.wc-row-btn'); await pg.wait_for_timeout(300)
            check(f'{tag}：狀態列交接輪椅：完成、狀態列消失', await ev(pg, "__fmb.wcDone") == 1 and await pg.locator('.wc-row').count() == 0)
            # Issue #23：計時版交接完成後，「同事推走輪椅」從場景左下角滑過，不擋旅客卡、主按鈕、資訊列
            check(f'{tag}：同事推走輪椅從角落滑出（計時版）', await pg.locator('.wc-exit').count() == 1)
            await pg.wait_for_timeout(500)
            ex = await ev(pg, """() => { const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
              const ov = (a, b) => !(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1);
              const x = R(document.querySelector('.wc-exit')); const hit = [];
              document.querySelectorAll('.hud2, .panel2, .pcard2, .act2, .stepper, .wc-row-wrap, .fc-card').forEach((e) => { if (e.offsetParent && ov(x, R(e))) hit.push(e.className.split(' ')[0]); });
              const inView = x[0] >= -1 && x[2] <= innerWidth + 1 && x[1] >= -1 && x[3] <= innerHeight + 1;
              const b = document.querySelector('.act2 .u-scan, .act2 .talk-first, .act-grid .ubtn'); let click = 'none';
              if (b) { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); click = b.contains(e); }
              return { hit, inView, click, pe: getComputedStyle(document.querySelector('.wc-exit')).pointerEvents, h: Math.round(x[3] - x[1]) }; }""")
            check(f'{tag}：滑出的圖在畫面內、不擋資訊列／旅客卡／主按鈕、不接收點擊', not ex['hit'] and ex['inView'] and ex['pe'] == 'none' and ex['click'] is not False, ex)
            await pg.screenshot(path=OUT + f'{pre}_exit_slide.png')
            await pg.wait_for_timeout(2100)
            check(f'{tag}：約 2.4 秒後滑出的圖自動消失', await pg.locator('.wc-exit').count() == 0)
            check(f'沒有程式錯誤（{tag}）', not errs, errs)
            await ctx.close()

        # ===== 3. 晚段交會 A：先交接（QA 紐約固定情境，同事起始空閒、線索已出） =====
        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&wc=1&bags=0&find=1', SV_DONE)
        await start(pg, '紐約')
        await wait(pg, "() => !!__fmb.clue", 6000)
        check('A：線索已出、同事空閒、輪椅旅客在櫃檯', await ev(pg, "__fmb.crew.kind") == 'idle' and await ev(pg, WC + ".state") == 'counter' and await ev(pg, "!__fmb.clue.used"))
        await talk_and_scan(pg); await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(1400)
        await pg.click('.wc-row-btn'); await pg.wait_for_timeout(300)
        check('A：實際交接後同事忙碌（交接輪椅中）', await ev(pg, "__fmb.crew.kind") == 'wheelchair' and '交接輪椅中' in await pg.inner_text('.fc-clue'))
        check('A：同事忙時不能派協尋（目前無法派遣），仍可再廣播', await ev(pg, "document.querySelector('.fc-send').disabled") and '目前無法派遣' in await pg.inner_text('.fc-send') and not await ev(pg, "document.querySelector('.fc-call').disabled"))
        await pg.screenshot(path=OUT + 'desktop_1280x720_A_busy.png')
        await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(400)
        check('A：同事回來後可以派協尋', await ev(pg, "__fmb.crew.kind") == 'idle' and not await ev(pg, "document.querySelector('.fc-send').disabled"))
        await pg.click('.fc-send'); await pg.wait_for_timeout(150)  # Issue #5 Phase 2：先開協尋面板，選方法才派出
        check('A：按派遣先開協尋面板', await pg.locator('.sp-sheet').count() == 1)
        await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(200)
        check('A：派出協尋（只派一次）、面板收起', await ev(pg, "__fmb.crew.kind") == 'search' and await ev(pg, "__fmb.log.filter((x) => x.startsWith('以「') && x.includes('協尋')).length") == 1 and await pg.locator('.sp-sheet').count() == 0)
        check('沒有程式錯誤（A）', not errs, errs)
        await ctx.close()

        # ===== 4. 晚段交會 B：先派協尋 → 輪椅旅客推往空橋 → 處理下一位一般旅客 → 同事回來再交接 =====
        for (w, h, mob) in [(1280, 720, False), (844, 390, True)]:
            tag = f'{w}x{h}'
            ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&wc=1&bags=0&find=1', SV_DONE, {'width': w, 'height': h}, mob)
            await start(pg, '紐約'); await wait(pg, "() => !!__fmb.clue", 6000)
            if mob: await pg.click('.fc-cluebtn'); await pg.wait_for_timeout(150)  # 手機版「協尋線索」直接開協尋面板
            if not await pg.locator('.sp-sheet').count(): await pg.click('.fc-send'); await pg.wait_for_timeout(150)
            check(f'B {tag}：開啟協尋面板', await pg.locator('.sp-sheet').count() == 1)
            await pg.click('.sp-opt[data-method=nearbyGate]'); await pg.wait_for_timeout(250)
            check(f'B {tag}：先派協尋，同事找人中、面板收起', await ev(pg, "__fmb.crew.kind") == 'search' and await pg.locator('.sp-sheet').count() == 0)
            await talk_and_scan(pg); await pg.click('.wc-chair'); await pg.wait_for_timeout(150)
            bb = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length"); sc = await ev(pg, "__fmb.score")
            await pg.click('.wc-pax'); await pg.wait_for_timeout(1400)
            check(f'B {tag}：同事找人時仍可推往空橋（+1）', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == bb + 1 and await ev(pg, WC + ".wcBoarded") is True)
            row = await pg.inner_text('.wc-row')
            check(f'B {tag}：狀態列「輪椅待交接｜同事協尋中」、沒有交接按鈕', '輪椅待交接' in row and '協尋中' in row and await pg.locator('.wc-row-btn').count() == 0, row)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_B_pending_search.png')
            nb = await board_counter(pg)
            check(f'B {tag}：實際掃證並讓下一位一般旅客登機', nb is not None and await ev(pg, "(id) => __fmb.pax.find((p) => p.id === id).boarded", nb) and await ev(pg, "__fmb.crew.kind") == 'search')
            check(f'B {tag}：還沒交接：不發交接獎勵、不重複算人頭', await ev(pg, "__fmb.wcDone") == 0 and await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == bb + 2)
            await ev(pg, "__fmb.t = __fmb.crew.until + 0.02"); await pg.wait_for_timeout(500)
            check(f'B {tag}：同事回來：狀態列變成「交接輪椅」', await ev(pg, "__fmb.crew.kind") == 'idle' and await pg.locator('.wc-row-btn').count() == 1)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_B_ready.png')
            s1 = await ev(pg, "__fmb.score")
            await ev(pg, "(() => { const c = document.querySelector('.wc-row-btn'); c.click(); c.click(); })()"); await pg.wait_for_timeout(300)
            check(f'B {tag}：交接完成，+15 分只發一次、不重複派工', await ev(pg, "__fmb.wcDone") == 1 and await ev(pg, "__fmb.score") == s1 + 15 and await ev(pg, "__fmb.crew.kind") == 'wheelchair')
            check(f'B {tag}：登機人數沒有被重算', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == bb + 2)
            check(f'沒有程式錯誤（B {tag}）', not errs, errs)
            await ctx.close()

        # ===== 5. 倒數歸零：推往空橋前不登機；推往空橋後保留 +1、未交接另記 =====
        ctx, pg, errs = await ctx_with(b, REL, 'wc=1', SV_DONE)
        await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg); await pg.click('.wc-chair'); await pg.wait_for_timeout(150)
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        r = await ev(pg, "window.__fmb_result")
        check('歸零前還沒推往空橋：不算登機、不發獎、交接畫面關閉', await ev(pg, WC + ".boarded") is not True and not r.get('wheelchairs') and await pg.locator('.wc-sheet').count() == 0 and r['waitingLeft'] >= 1)
        check('沒有程式錯誤（歸零前）', not errs, errs)
        await ctx.close()
        ctx, pg, errs = await ctx_with(b, REL, 'wc=1', SV_DONE)
        await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg); await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(1400)
        coins0 = await ev(pg, "JSON.parse(localStorage.getItem('fmb_save_v1')).coins")
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        r = await ev(pg, "window.__fmb_result")
        check('已推往空橋、輪椅未交接：保留登機、另記未交接 1 位、不發交接獎勵', await ev(pg, WC + ".boarded") is True and r.get('wheelchairPending') == 1 and not r.get('wheelchairs') and not r.get('wheelchairCoins'), {k: r.get(k) for k in ['wheelchairPending', 'wheelchairs', 'wheelchairCoins']})
        # 設計檢查 #6：分類人數與延誤明細在「本班細節」（預設收合），先點開再讀
        if await pg.locator('.r4-detail:not([open]) > summary').count(): await pg.click('.r4-detail > summary'); await pg.wait_for_timeout(200)
        sub = await pg.inner_text('.r4-sub') if await pg.locator('.r4-sub').count() else ''
        check('結算畫面：顯示「自有輪椅未交接 1 位」', '自有輪椅未交接' in sub, sub)
        await pg.screenshot(path=OUT + 'desktop_1280x720_result_pending.png')
        check('沒有程式錯誤（歸零後）', not errs, errs)
        await ctx.close()
        # 紐約關門：已推往空橋的輪椅旅客不放回未到名單
        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&wc=1&bags=0', SV_DONE)
        await start(pg, '紐約'); await wait(pg, "() => !!__fmb.clue", 6000)
        await talk_and_scan(pg); await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(1400)
        wid = await ev(pg, WC + ".id")
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await wait(pg, "() => !!__fmb.gateClose", 5000); await pg.wait_for_timeout(300)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        rows = await ev(pg, "__fmb.gateClose.rows.map((r) => r.paxId)")
        check('紐約關門：已推往空橋的輪椅旅客不在未到名單；狀態列收起', wid not in rows and await pg.locator('.wc-row').count() == 0, rows)
        check('沒有程式錯誤（紐約關門）', not errs, errs)
        await ctx.close()

        # ===== 6. 一般遊玩（沒有 ?wc=1）：Issue #22 巴黎、紐約自然出現；東京不出現；舊輪椅事件照常 =====
        async def restart(pg, city):
            await pg.reload(); await pg.wait_for_timeout(250)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await start(pg, city)
        ctx, pg, errs = await ctx_with(b, REL, '', SV_DONE)
        tyo = 0
        for _ in range(6):
            await restart(pg, '東京'); tyo += await ev(pg, "__fmb.pax.some((p) => p.wcFlow) ? 1 : 0")
        check('沒有 ?wc=1：東京 6 班都沒有輪椅交接旅客', tyo == 0, tyo)
        seen = {'par': 0, 'nyc': 0}; runs = {'par': 0, 'nyc': 0}; old_done = False
        for city, cid in [('巴黎', 'par'), ('紐約', 'nyc')]:
            for k in range(40):
                await restart(pg, city); runs[cid] += 1
                f = await ev(pg, "({ flow: __fmb.pax.filter((p) => p.wcFlow).length, wheel: __fmb.pax.filter((p) => p.issue === 'wheelchair').length, oldEv: __fmb.pax.some((p) => p.issue === 'wheelchair' && !p.wcFlow) })")
                check(f'{city}第 {k + 1} 班：每班最多 1 位輪椅旅客', f['wheel'] <= 1 and f['flow'] <= 1, f) if f['wheel'] > 1 or f['flow'] > 1 else None
                seen[cid] += f['flow']
                if cid == 'par' and f['oldEv'] and not old_done:
                    old_done = True
                    await ev(pg, "(() => { const w = __fmb.pax.find((p) => p.issue === 'wheelchair'); for (const p of __fmb.pax) { if (p === w) break; if (p.state !== 'counter' && p.state !== 'queue') continue; p.state = 'done'; p.boarded = true; p.status = 'boarded'; __fmb.served.add(p.id); } })()")
                    await wait(pg, "() => __fmb.pax.find((p) => p.issue === 'wheelchair').state === 'counter'", 8000)
                    # 等旅客走到櫃檯、按鈕出現：先對話（可能跳選項），掃描鈕可按才按（原本只等 6 次，旅客還在走時會漏掉，造成偶發逾時）
                    for _ in range(60):
                        if await handle_modal(pg): continue
                        if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(250); continue
                        # 12/31：輪椅旅客一定要先對話（Issue #9）才掃描。上面直接把前面的旅客改成已登機後，畫面還沒重畫時，
                        # 看到的掃描鈕是前一位（不需對話）旅客的；按下時畫面已換成輪椅旅客的「與旅客對話」，結果跳對話視窗（斷言失敗）
                        # 或掃描鈕消失、點擊逾時（腳本中斷）。基準版本與最終版本各遇到一次；重現紀錄：班次時間 t=0.15 秒時就看到可按的掃描鈕。
                        # 改成遊戲狀態顯示對話完成（talked）且掃描鈕可按才掃描；斷言不變
                        if await pg.locator('.act2 .u-scan:not([disabled])').count() and await ev(pg, "!!(__fmb.pax.find((p) => p.state === 'counter') || {}).talked"): break
                        await pg.wait_for_timeout(150)
                    if not await pg.locator('.act2 .u-scan:not([disabled])').count():
                        # 偶發：掃描鈕一直沒出現。留下現場（截圖＋狀態）再記失敗，不讓整支測試中斷
                        diag = await ev(pg, """() => { const c = __fmb.pax.find((p) => p.state === 'counter'); const w = __fmb.pax.find((p) => p.issue === 'wheelchair');
                          return { t: __fmb.t, counter: c && { name: c.name, issue: c.issue, scanned: c.scanned, talked: c.talked, need: c.need, stroller: !!c.stroller },
                            w: w && { state: w.state, scanned: w.scanned }, modal: __fmb.modal && { kind: __fmb.modal.kind, phase: __fmb.modal.phase },
                            stroller: !!__fmb.stroller, wc: !!__fmb.wc, scanning: !!__fmb.scanning, act2: (document.querySelector('.act2') || {}).innerText }; }""")
                        await pg.screenshot(path=OUT + 'old_event_no_scan.png')
                        check('舊輪椅事件（巴黎）：輪椅旅客到櫃檯後出現掃描鈕', False, diag)
                        continue
                    await pg.click('.act2 .u-scan'); await wait(pg, "() => !!__fmb.modal || !!__fmb.wc", 5000)
                    old_ok = await ev(pg, "!!__fmb.modal && __fmb.modal.ev === 'wheelchair'") and await ev(pg, "__fmb.wc") is None
                    # 12/31：基準版本曾偶發失敗一次（重跑通過），原本失敗時沒有任何現場資料。斷言不變，失敗時另附狀態與截圖以便追查
                    old_diag = None if old_ok else await ev(pg, """() => { const c = __fmb.pax.find((p) => p.state === 'counter'); const w = __fmb.pax.find((p) => p.issue === 'wheelchair');
                      return { t: __fmb.t, total: __fmb.total, modal: __fmb.modal && { kind: __fmb.modal.kind, ev: __fmb.modal.ev, phase: __fmb.modal.phase },
                        wc: !!__fmb.wc, scanning: !!__fmb.scanning, globals: __fmb.globals,
                        counter: c && { name: c.name, issue: c.issue, need: c.need, scanned: c.scanned, talked: c.talked, wcFlow: !!c.wcFlow },
                        w: w && { name: w.name, state: w.state, scanned: w.scanned, need: w.need, wcFlow: !!w.wcFlow }, act2: (document.querySelector('.act2') || {}).innerText }; }""")
                    if not old_ok: await pg.screenshot(path=OUT + 'old_event_after_scan.png')
                    check('舊輪椅事件（巴黎、沒抽中交接的班次）：掃描後仍跳「需要特殊登機協助」選項', old_ok, old_diag)
                if seen[cid] >= 3 and (cid != 'par' or old_done): break
        check('沒有 ?wc=1：巴黎、紐約都會自然出現輪椅交接', seen['par'] >= 1 and seen['nyc'] >= 1, {'seen': seen, 'runs': runs})
        check('舊輪椅事件在巴黎照常出現', old_done)
        check('沒有程式錯誤（自然出現）', not errs, errs)
        await ctx.close()
        # 自然出現時第一次也會教學（不計時），流程與 ?wc=1 相同
        ctx, pg, errs = await ctx_with(b, REL, '', SV)
        for _ in range(30):
            await restart(pg, '巴黎')
            if await ev(pg, "__fmb.pax.some((p) => p.wcFlow)"): break
        if await ev(pg, "__fmb.pax.some((p) => p.wcFlow)"):
            check('自然出現、還沒教學的存檔：這班會教學', await ev(pg, "__fmb.wcTeach") is True)
            await to_wc_counter(pg); await talk_and_scan(pg)
            check('自然出現：掃描後開啟輪椅交接（教學、倒數暫停）', await ev(pg, "__fmb.wc && __fmb.wc.teach && __fmb.wc.stage === 'tag'") and '倒數暫停' in await pg.inner_text('.hcard.timer'))
            await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(1300); await pg.click('.wc-crew'); await pg.wait_for_timeout(300)
            check('自然出現：走完三步、交接完成、存檔記錄教學完成', await ev(pg, "__fmb.wcDone") == 1 and await ev(pg, "JSON.parse(localStorage.getItem('fmb_save_v1')).wheelchairTutorial") == 'done')
        else:
            check('自然出現教學（30 班都沒抽中，機率約 1e-9，視為失敗）', False)
        check('沒有程式錯誤（自然出現教學）', not errs, errs)
        await ctx.close()
        old = {'xp': 2000, 'flights': 12, 'coins': 40, 'tutorialSeen': True}
        ctx, pg, errs = await ctx_with(b, REL, 'wc=1', old)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '東京')
        check('舊存檔：可以開 ?wc=1 航班，這次會教學', await ev(pg, "__fmb.wcTeach") is True)
        saved = await ev(pg, "JSON.parse(localStorage.getItem('fmb_save_v1'))")
        check('舊存檔：經驗與遊戲幣沒被改動', saved['xp'] == 2000 and saved['coins'] == 40)
        check('沒有程式錯誤（舊存檔）', not errs, errs)
        await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)

asyncio.run(main())
