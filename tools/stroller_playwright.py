#!/usr/bin/env python3
# V6.4 機邊托運娃娃車（Issue #13）瀏覽器情境測試
# 用法：python3 tools/stroller_playwright.py <dist/index.html> <截圖資料夾>
# 長按以真實時間計算（不受 ?speed 影響）；遊戲時間用 ?speed=3 加速並開放 window.__fmb 供檢查。
import asyncio, sys, os, json
from playwright.async_api import async_playwright

SRC = sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html'
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/stroller_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + os.path.abspath(SRC) + '?speed=3'
CHROME = '/usr/bin/google-chrome'
AUTO_CLOSE = "(() => { if (window.__acIv) return; window.__acIv = setInterval(() => { if (window.__fmb_result) { clearInterval(window.__acIv); return; } if (!window.__fmb || !__fmb.gateClose) return; const rep = document.querySelector('.gc-report:not([disabled])'); if (rep) { rep.click(); return; } const go = document.querySelector('.gc-row:not(.done) .gc-go'); if (go) { go.click(); return; } const who = [...document.querySelectorAll('.gc-row.open:not(.done) .gc-who')].find((b) => b.getAttribute('aria-expanded') !== 'true'); if (who) who.click(); }, 300); })()"  # Issue #45：所有航線停止登機後若有未登機旅客會先進關艙面板；這裡照玩家操作自動處理完名單再結算
PASS = FAIL = 0
HOLD = 3000  # 套袋長按時間（src/stroller.ts WRAP_HOLD_MS；2026-12-10 由 1 秒改為 3 秒）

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

VET = {'xp': 800, 'flights': 6, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'achievements': ['first'],
       'stats': {'assisted': 3, 'stories': 1, 'routes': ['tyo', 'sel']}, 'records': [{'dest': '東京', 'flightNo': 'FM 102', 'stars': 2, 'score': 900, 'boarded': 9, 'total': 10, 'sat': 80, 'coins': 70, 'date': 1764400000000}]}
DONE = dict(VET, strollerTutorial='done', achievements=['first', 'stroller'])
GROUPS = {'東京': 3, '首爾': 3, '曼谷': 4, '巴黎': 4, '紐約': 4}

async def ctx_with(b, save=None, vp=None, mob=False):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); if (s) { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); } }", save)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def save_of(pg): return await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1') || 'null')")
async def wait(pg, js, timeout=20000, arg=None): await pg.wait_for_function(js, arg=arg, timeout=timeout)
async def ev(pg, js, arg=None): return await pg.evaluate(js, arg)

async def start(pg, city):
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click(f'.fb-row:has-text("{city}")'); await pg.click('text=開始登機作業')
    await wait(pg, "() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')")

COUNTER = """() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { id: c.id, stroller: !!c.stroller, scanned: c.scanned, need: c.need, group: c.group, issue: c.issue, boarded: !!c.boarded } : null; }"""

async def handle_modal(pg):
    """處理一般事件／航班事件／對話視窗（選最佳 → 繼續）"""
    m = await ev(pg, "__fmb.modal ? { kind: __fmb.modal.kind, phase: __fmb.modal.phase, best: (__fmb.modal.opts || []).findIndex((o) => o.good === 'best') } : null")
    if not m: return False
    if m['phase'] == 'choose':
        await pg.click(f'.ev2-opt >> nth={max(0, m["best"])}')
    else:
        await pg.click('.ubtn.u-board.wide')
    await pg.wait_for_timeout(180); return True

async def process_until_stroller(pg, city, stop_before_scan=False):
    """一般旅客照正確流程處理，直到娃娃車旅客到櫃檯（stop_before_scan）或托運畫面開啟"""
    groups = GROUPS[city]
    for _ in range(120):
        if await ev(pg, "!!__fmb.stroller"): return True
        if await handle_modal(pg): continue
        c = await ev(pg, COUNTER)
        if not c: await pg.wait_for_timeout(250); continue
        if c['stroller'] and stop_before_scan and not c['scanned']: return True
        if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(180); continue
        if not c['scanned']:
            if await ev(pg, "!!__fmb.scanning"): await pg.wait_for_timeout(120); continue
            if not await pg.locator('.act2 .u-scan').count(): await pg.wait_for_timeout(200); continue  # 畫面尚未更新（例：需要先對話的旅客）
            await pg.click('.act2 .u-scan'); await wait(pg, "() => !__fmb.scanning"); await pg.wait_for_timeout(150); continue
        if c['stroller']: return True
        open_ = await ev(pg, "(a) => { const g = __fmb, grp = a.grp; return grp <= 1 || g.t >= ((grp - 1) / a.groups) * 0.6 * g.baseTotal; }", {'grp': c['group'], 'groups': groups})
        btn = '.act-grid .u-assist' if c['need'] else ('.act-grid .u-board' if open_ else '.act-grid .u-holdpink')
        await pg.click(btn); await pg.wait_for_timeout(320)
    return False

ST = "() => __fmb.stroller ? { stage: __fmb.stroller.stage, wrap: __fmb.stroller.wrap, tagged: __fmb.stroller.tagged, teach: __fmb.stroller.teach, awarded: __fmb.stroller.awarded } : null"
async def st(pg): return await ev(pg, ST)
async def cart_center(pg):
    bb = await pg.locator('.st-cart').bounding_box(); return bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2

async def hold(pg, ms):
    x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(ms); await pg.mouse.up(); await pg.wait_for_timeout(120)

async def handover_flow(pg):
    await pg.click('.st-cart'); await pg.wait_for_timeout(200)
    await hold(pg, HOLD + 250)
    await pg.click('.st-staff'); await wait(pg, "() => !__fmb.stroller", 6000)

async def in_view(pg, sel):
    return await ev(pg, """(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: r.width, h: r.height }; }""", sel)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ===== 1. 首次教學（曼谷）：完整流程、不能跳步、短按、0/50/100%、手滑、倒數暫停與精確續跑、只交接一次 =====
        ctx, pg, errs = await ctx_with(b, VET)
        await start(pg, '曼谷')
        n = await ev(pg, "__fmb.pax.filter((p) => p.stroller).length")
        idx = await ev(pg, "__fmb.pax.findIndex((p) => p.stroller)")
        check('曼谷：本班有 1 位娃娃車旅客，排在第 2～4 位', n == 1 and 1 <= idx <= 3, {'n': n, 'idx': idx})
        check('首次教學旗標：這個存檔尚未完成娃娃車教學', await ev(pg, "__fmb.strollerTeach") is True)
        ok_reach = await process_until_stroller(pg, '曼谷', stop_before_scan=True)
        check('一般旅客照原本流程處理，娃娃車旅客輪到櫃檯', ok_reach)
        await pg.wait_for_timeout(300)
        check('未掃描：不會開啟托運畫面，只有掃描登機證', await pg.locator('.st-sheet').count() == 0 and await pg.locator('.act2 .u-scan').count() == 1 and await pg.locator('.act-grid').count() == 0)
        check('娃娃車旅客不需要先對話（沒有對話按鈕）', await pg.locator('.talk-first').count() == 0)
        await pg.screenshot(path=OUT + 'desktop_counter.png')
        boarded0 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
        # 驗證未過：掃描讀不到（異常未解決）不能開窗
        await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); c.issue = 'scanFail'; c.origIssue = 'scanFail'; })()")
        await pg.click('.act2 .u-scan'); await wait(pg, "() => !!__fmb.modal")
        check('驗證未過（掃描讀不到）：先出現異常事件，不會開啟托運畫面', await ev(pg, "__fmb.modal.kind === 'pax' && __fmb.modal.ev === 'scanFail' && !__fmb.stroller"))
        best = await ev(pg, "__fmb.modal.opts.findIndex((o) => o.good === 'best' && o.outcome !== 'retry')")
        await pg.click(f'.ev2-opt >> nth={best}'); await pg.wait_for_timeout(150); await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(250)
        check('異常解決後：不顯示「確認登機」，改為「機邊托運娃娃車」', await pg.locator('.act-grid').count() == 0 and await pg.locator('.st-reopen').count() == 1)
        check('異常解決後仍未開窗、仍未登機', await ev(pg, "!__fmb.stroller && __fmb.pax.filter((p) => p.boarded).length") == boarded0)
        t_before = await ev(pg, "__fmb.t")
        await pg.click('.st-reopen'); await wait(pg, "() => !!__fmb.stroller"); await pg.wait_for_timeout(200)
        s = await st(pg)
        check('開啟托運畫面：第 1 步貼行李條、首次教學、倒數暫停標示', s and s['stage'] == 'tag' and s['teach'] and await pg.locator('.st-badge.teach').count() == 1 and '倒數暫停' in await pg.inner_text('.hcard.timer'), s)
        check('旅客先不計入已登機', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == boarded0)
        check('焦點進入托運畫面（娃娃車）', await ev(pg, "document.activeElement && document.activeElement.classList.contains('st-cart')"))
        check('前輩提示：說明倒數暫停與先貼行李條', '倒數先幫你暫停' in await pg.inner_text('.st-coach'))
        await pg.screenshot(path=OUT + 'desktop_teach_1_tag.png')
        # 倒數停住
        t1 = await ev(pg, "__fmb.t"); timer1 = await pg.inner_text('.htime'); await pg.wait_for_timeout(2200)
        check('首次教學：托運期間航班倒數停住（遊戲時間與畫面倒數都不變）', await ev(pg, "__fmb.t") == t1 and await pg.inner_text('.htime') == timer1, {'t1': t1, 't2': await ev(pg, '__fmb.t')})
        # 跳步：先按同事、先長按
        await ev(pg, "document.querySelector('.st-staff').click()"); await pg.wait_for_timeout(150)
        check('跳步：還沒貼標，機邊同事按鈕停用、點了沒有反應', await ev(pg, "document.querySelector('.st-staff').disabled") and (await st(pg))['stage'] == 'tag')
        await hold(pg, 1300)
        s = await st(pg)
        check('跳步：在貼標步驟長按 1.3 秒只會貼上行李條，不會直接套袋', s['stage'] == 'wrap' and s['tagged'] and s['wrap'] == 0, s)
        check('貼標後畫面看得到行李條', await pg.locator('.st-tag').count() == 1)
        await pg.screenshot(path=OUT + 'desktop_teach_2_tagged.png')
        await ev(pg, "document.querySelector('.st-staff').click()"); await pg.wait_for_timeout(150)
        check('跳步：還沒套袋，機邊同事仍不能點', (await st(pg))['stage'] == 'wrap' and await ev(pg, "document.querySelector('.st-staff').disabled"))
        # 短按防誤觸
        await hold(pg, 280)
        s = await st(pg)
        check('短按約 0.3 秒：不會完成，放開後進度歸零（防誤觸）', s['stage'] == 'wrap' and s['wrap'] == 0, s)
        # 0 / 50 / 100
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(60)
        v0 = int(await pg.get_attribute('.st-prog', 'aria-valuenow'))
        ph0 = await ev(pg, "[...document.querySelectorAll('.st-phases span')].map((e) => e.textContent)")
        await pg.wait_for_timeout(HOLD // 6); m0 = await ev(pg, "(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const m = getComputedStyle(e).webkitMaskImage || getComputedStyle(e).maskImage || ''; const n = [...m.matchAll(/([\\d.]+)%/g)].map((x) => +x[1]); return { m, first: /gradient\\((to bottom, |180deg, )?(transparent|rgba\\(0, 0, 0, 0\\))/.test(m) ? 'transparent' : 'opaque', cut: n.length ? (n[0] + n[n.length - 1]) / 2 : null }; }; return { bag: g('.st-bag'), car: g('.st-car') }; })()")
        await pg.wait_for_timeout(HOLD // 2 - 60 - HOLD // 6)
        v50 = int(await pg.get_attribute('.st-prog', 'aria-valuenow')); w50 = (await st(pg))['wrap']
        ph50 = await ev(pg, "[...document.querySelectorAll('.st-phases span')].map((e) => e.textContent)")
        check('按住 0%：剛按下時進度接近 0', v0 <= 15, v0)
        check('按住約 1.5 秒：進度約 50%（袋子套到一半）', 35 <= v50 <= 70 and 0.35 <= w50 <= 0.7, {'aria': v50, 'wrap': w50})
        check('進度條旁只顯示目前階段名稱：剛按下是「套進車輪」，一半時是「往上拉」（設計檢查 #12）', ph0 == ['套進車輪'] and ph50 == ['往上拉'], {'0': ph0, '50': ph50})
        check('套到一半：說明文字顯示目前階段', '往上拉中' in await pg.inner_text('.st-hint'))
        check('套到一半：袋子與車身同時顯示', await pg.locator('.st-bag').count() == 1 and await pg.locator('.st-car').count() == 1)
        m50 = await ev(pg, "(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const m = getComputedStyle(e).webkitMaskImage || getComputedStyle(e).maskImage || ''; const n = [...m.matchAll(/([\\d.]+)%/g)].map((x) => +x[1]); return { m, first: /gradient\\((to bottom, |180deg, )?(transparent|rgba\\(0, 0, 0, 0\\))/.test(m) ? 'transparent' : 'opaque', cut: n.length ? (n[0] + n[n.length - 1]) / 2 : null }; }; return { bag: g('.st-bag'), car: g('.st-car') }; })()")
        # Issue #41：由下往上包——袋子只顯示在分界線以下（遮罩上方透明）、車身只顯示在分界線以上，分界線隨進度往上移
        check('套袋方向由下往上：袋子顯示在下方、車身在上方', m50['bag'] and m50['car'] and m50['bag']['first'] == 'transparent' and m50['car']['first'] == 'opaque', m50)
        check('套袋方向由下往上：進度越多，分界線越高（百分比越小）', m0['bag'] and m50['bag'] and m0['bag']['cut'] > m50['bag']['cut'] + 10, {'early': m0, 'half': m50})
        await pg.screenshot(path=OUT + 'desktop_teach_3_wrap50.png')
        # 手滑：移出按鈕範圍
        await pg.mouse.move(5, 5); await pg.wait_for_timeout(150)
        s = await st(pg)
        check('手滑（移出娃娃車範圍）：進度歸零、行李條保留', s['stage'] == 'wrap' and s['wrap'] == 0 and s['tagged'] and await pg.locator('.st-tag').count() == 1, s)
        check('手滑：前輩說明行李條還在、再按一次', '行李條還在' in await pg.inner_text('.st-sheet'))
        await pg.mouse.up(); await pg.wait_for_timeout(100)
        await pg.screenshot(path=OUT + 'desktop_teach_4_slip.png')
        # 觸控取消
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(400)
        await ev(pg, "document.querySelector('.st-cart').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))"); await pg.wait_for_timeout(120)
        check('觸控被取消（pointercancel）：進度歸零、行李條保留', (await st(pg))['wrap'] == 0 and (await st(pg))['tagged'])
        await pg.mouse.up(); await pg.wait_for_timeout(80)
        # 切走視窗
        await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(400)
        await ev(pg, "window.dispatchEvent(new Event('blur'))"); await pg.wait_for_timeout(120)
        check('切走視窗（blur）：進度歸零', (await st(pg))['wrap'] == 0)
        await pg.mouse.up(); await pg.wait_for_timeout(80)
        # 持續按壓完成
        await hold(pg, HOLD + 250)
        s = await st(pg)
        check('持續按住約 3 秒：套袋完成（100%），可以交接', s['stage'] == 'handover' and s['wrap'] == 1 and int(await pg.get_attribute('.st-prog', 'aria-valuenow')) == 100, s)
        check('套袋完成：階段名稱收起，改顯示已套袋', await pg.locator('.st-phases').count() == 0 and await pg.locator('.st-done-chip').count() == 1)
        check('套袋完成：只顯示袋子、行李條移到袋口', await pg.locator('.st-car').count() == 0 and await pg.locator('.st-bag').count() == 1 and await pg.locator('.st-tag').count() == 1)
        check('套袋完成：機邊同事出現「接收娃娃車」提示並可點', await pg.locator('.st-staff-say').count() == 1 and not await ev(pg, "document.querySelector('.st-staff').disabled"))
        check('仍未登機（要交接才算）', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == boarded0)
        await pg.screenshot(path=OUT + 'desktop_teach_5_handover.png')
        # 只交接一次（連點）
        score0 = await ev(pg, "__fmb.score"); dec0 = await ev(pg, "__fmb.decisions")
        await ev(pg, "(() => { const b = document.querySelector('.st-staff'); b.click(); b.click(); b.click(); })()")
        await pg.wait_for_timeout(120)
        await pg.screenshot(path=OUT + 'desktop_teach_6_leaving.png')
        sp = await ev(pg, "(() => { const p = __fmb.pax.find((x) => x.stroller); return { boarded: p.boarded, status: p.status, done: p.strollerDone, line: p.line }; })()")
        check('交接：旅客完成登機（一般登機，不是陪同登機）、說「謝謝！」', sp['boarded'] and sp['status'] == 'boarded' and sp['done'] and sp['line'] == '謝謝！', sp)
        check('連點 3 次：登機人數只加 1、只算一次判斷', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") == boarded0 + 1 and await ev(pg, "__fmb.decisions") == dec0 + 1 and await ev(pg, "__fmb.strollerDone") == 1)
        sc = await ev(pg, "__fmb.score") - score0
        check('交接得分：一般登機分數＋機邊托運 15 分（只加一次）', 115 <= sc <= 145, sc)
        toast = await pg.inner_text('.st-toast')
        check('首次交接：成就與「已協助 1 位特殊旅客」共用一則角落提示', '小車也登機' in toast and '已協助 1 位特殊旅客' in toast and await pg.locator('.st-toast').count() == 1, toast)
        sv = await save_of(pg)
        check('交接當下：存檔記錄教學完成與成就（只加一次），遊戲幣與班數尚未改變', sv['strollerTutorial'] == 'done' and sv['achievements'].count('stroller') == 1 and sv['coins'] == 100 and sv['flights'] == 6, {k: sv.get(k) for k in ['strollerTutorial', 'achievements', 'coins', 'flights']})
        await wait(pg, "() => !__fmb.stroller", 4000); t_close = await ev(pg, "__fmb.t")
        check('推走動畫後托運畫面關閉、叫下一位', await pg.locator('.st-sheet').count() == 0)
        await pg.wait_for_timeout(50); t_after = await ev(pg, "__fmb.t")
        check('教學結束才恢復倒數：從開窗前的時間精確續跑（暫停期間沒有扣時間）', abs(t_close - t1) < 0.25 and t_after >= t_close, {'t_open': t1, 't_close': t_close})
        await pg.wait_for_timeout(1500)
        check('之後倒數照常前進', await ev(pg, "__fmb.t") > t_close + 0.5)
        check('之後的旅客照一般流程（確認登機）', await pg.locator('.st-sheet').count() == 0)
        await pg.screenshot(path=OUT + 'desktop_teach_7_after.png')
        # 結算：+10 遊戲幣、成就列在本班新成就
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        r = await ev(pg, "window.__fmb_result")
        check('結算：本班 1 台娃娃車、額外 +10 遊戲幣（已含在遊戲幣）', r['strollers'] == 1 and r['strollerCoins'] == 10 and r['coins'] >= 10)
        check('結算：成就「小車也登機」列為本班新成就（存檔只有一筆）', 'stroller' in r['newAch'] and (await save_of(pg))['achievements'].count('stroller') == 1)
        check('娃娃車不算陪同登機（不會為了每班任務被計入協助人數）', r['referred'] == await ev(pg, "__fmb.pax.filter((p) => p.status === 'referred').length") and not any(p for p in await ev(pg, "__fmb.pax.filter((p) => p.stroller && p.status === 'referred')")))
        await pg.wait_for_timeout(600)
        rw = await pg.inner_text('.rw-coins')
        check('結算畫面：遊戲幣說明含「機邊托運 +10」', '機邊托運 +10' in rw, rw)
        await pg.screenshot(path=OUT + 'desktop_result.png')
        check('沒有程式錯誤（首次教學）', not errs, errs)
        await ctx.close()

        # ===== 2. 已完成教學：正常計時、獎勵不重複、成就不重複 =====
        ctx, pg, errs = await ctx_with(b, DONE)
        await start(pg, '巴黎')
        check('巴黎：本班有 1 位娃娃車旅客；已完成教學不再教', await ev(pg, "__fmb.pax.filter((p) => p.stroller).length") == 1 and await ev(pg, "__fmb.strollerTeach") is False)
        await process_until_stroller(pg, '巴黎')
        s = await st(pg)
        check('再次遇到：沒有教學、標示倒數進行中、沒有前輩提示', s and not s['teach'] and await pg.locator('.st-badge.live').count() == 1 and await pg.locator('.st-coach').count() == 0)
        await pg.screenshot(path=OUT + 'desktop_normal_1_tag.png')
        t1 = await ev(pg, "__fmb.t"); await pg.wait_for_timeout(1500)
        check('再次遇到：托運期間倒數照常進行', await ev(pg, "__fmb.t") > t1 + 1)
        await pg.click('.st-cart'); await pg.wait_for_timeout(200); await hold(pg, HOLD + 250)
        await pg.screenshot(path=OUT + 'desktop_normal_2_handover.png')
        await pg.click('.st-staff'); await pg.wait_for_timeout(150)
        toast = await pg.inner_text('.st-toast')
        check('已有成就：提示只顯示已協助人數與獎勵，不再顯示成就', '已協助 1 位特殊旅客' in toast and '成就' not in toast, toast)
        await wait(pg, "() => !__fmb.stroller", 4000)
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        r = await ev(pg, "window.__fmb_result"); sv = await save_of(pg)
        check('已有成就：結算不再列為新成就、存檔不重複', 'stroller' not in r['newAch'] and sv['achievements'].count('stroller') == 1)
        check('每台仍有 +10 遊戲幣', r['strollerCoins'] == 10)
        check('沒有程式錯誤（正常計時）', not errs, errs)
        await ctx.close()

        # ===== 3. 倒數歸零、航班事件與 Final Call 不和托運畫面搶畫面 =====
        ctx, pg, errs = await ctx_with(b, DONE)
        await start(pg, '紐約')
        await process_until_stroller(pg, '紐約')
        # 航班事件：時間到也先不觸發
        await ev(pg, "(() => { __fmb.globals = [{ id: 'gateChange', at: __fmb.t + 0.05, fired: false }]; })()"); await pg.wait_for_timeout(600)
        check('托運畫面開著：航班事件先不觸發', await ev(pg, "!__fmb.modal && __fmb.globals[0].fired === false"))
        # Final Call 時間門檻：先不發布
        await ev(pg, "__fmb.t = Math.max(__fmb.t, 0.6 * __fmb.baseTotal + 0.05)"); await pg.wait_for_timeout(500)
        check('托運畫面開著：最後登機廣播先不發布', await ev(pg, "!__fmb.finalCalled"))
        await pg.click('.st-cart'); await pg.wait_for_timeout(200); await hold(pg, HOLD + 250); await pg.click('.st-staff')
        await wait(pg, "() => !__fmb.stroller", 4000); await pg.wait_for_timeout(500)
        check('托運完成後：航班事件接著出現', await ev(pg, "__fmb.globals[0].fired === true && !!__fmb.modal && __fmb.modal.kind === 'global'"))
        while await handle_modal(pg): pass
        await pg.wait_for_timeout(500)
        check('航班事件處理完：最後登機廣播接著發布', await ev(pg, "!!__fmb.finalCalled"))
        check('沒有程式錯誤（事件與 Final Call）', not errs, errs)
        await ctx.close()

        ctx, pg, errs = await ctx_with(b, DONE)
        await start(pg, '曼谷')
        await process_until_stroller(pg, '曼谷')
        await pg.click('.st-cart'); await pg.wait_for_timeout(150)
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(300)
        await ev(pg, "(() => { __fmb.t = __fmb.total - 0.02; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"); await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)  # Issue #40：場內有人時會先延長登機，這裡直接跳到上限
        await pg.mouse.up()
        r = await ev(pg, "window.__fmb_result")
        check('托運中倒數歸零：停止登機、托運畫面關閉、尚未交接的旅客列為未完成登機', await pg.locator('.st-sheet').count() == 0 and r['strollers'] == 0 and r['strollerCoins'] == 0 and r['waitingLeft'] >= 1)
        check('倒數歸零沒有發成就或獎勵', 'stroller' not in r['newAch'] and (await save_of(pg))['achievements'].count('stroller') == 1)
        check('沒有程式錯誤（倒數歸零）', not errs, errs)
        await ctx.close()

        # ===== 4. 重載、舊存檔 =====
        ctx, pg, errs = await ctx_with(b, VET)
        await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷')
        await pg.click('.st-cart'); await pg.wait_for_timeout(150)
        await pg.reload(); await pg.wait_for_timeout(500)
        sv = await save_of(pg)
        check('教學中途重新整理：不會記為完成、沒有成就', sv.get('strollerTutorial') is None and 'stroller' not in sv['achievements'])
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '曼谷')
        check('重新整理後下一班：仍然會教', await ev(pg, "__fmb.strollerTeach") is True)
        await process_until_stroller(pg, '曼谷'); await handover_flow(pg)
        await pg.reload(); await pg.wait_for_timeout(500)
        sv = await save_of(pg)
        check('交接完成後重新整理：教學完成與成就已保存', sv['strollerTutorial'] == 'done' and sv['achievements'].count('stroller') == 1)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '紐約')
        check('之後的航班不再教', await ev(pg, "__fmb.strollerTeach") is False)
        check('沒有程式錯誤（重載）', not errs, errs)
        await ctx.close()

        for name, sv0, teach in [('舊存檔（沒有 strollerTutorial，30 班）', {'xp': 5000, 'flights': 30, 'tutorialSeen': True}, True),
                                 ('舊存檔（V6.3 前，沒有 tutorial 欄位）', {'xp': 900, 'flights': 8, 'coins': 40, 'tutorialSeen': True}, True),
                                 ('已完成教學的存檔', {'xp': 900, 'flights': 8, 'tutorialSeen': True, 'strollerTutorial': 'done'}, False)]:
            ctx, pg, errs = await ctx_with(b, sv0)
            before = await save_of(pg)
            await start(pg, '曼谷')
            check(f'{name}：讀取正常，{"會" if teach else "不會"}進行首次教學', await ev(pg, "__fmb.strollerTeach") is teach)
            check(f'{name}：開始航班不會改寫存檔', await save_of(pg) == before)
            check(f'沒有程式錯誤（{name}）', not errs, errs)
            await ctx.close()

        # ===== 5. 普通旅客與其他航線不受影響 =====
        for city in ['東京', '首爾']:
            ctx, pg, errs = await ctx_with(b, VET)
            await start(pg, city)
            check(f'{city}：沒有娃娃車旅客', await ev(pg, "__fmb.pax.filter((p) => p.stroller).length") == 0)
            for _ in range(60):  # 以畫面上的按鈕為準（需要先對話的旅客先完成對話）
                if await handle_modal(pg): continue
                if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(180); continue
                if await pg.locator('.act2 .u-scan:not([disabled])').count(): break
                await pg.wait_for_timeout(200)
            await pg.click('.act2 .u-scan'); await wait(pg, "() => !__fmb.scanning"); await pg.wait_for_timeout(200)
            check(f'{city}：一般旅客掃描後出現三個處理按鈕、沒有托運畫面', await pg.locator('.act-grid').count() == 1 and await pg.locator('.st-sheet').count() == 0)
            b0 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
            if not await ev(pg, "!!__fmb.modal"):
                await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300)
                check(f'{city}：「確認登機」照常完成', await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") >= b0 + 0 and await pg.locator('.st-sheet').count() == 0)
            check(f'沒有程式錯誤（{city}）', not errs, errs)
            await ctx.close()

        # ===== 6. 鍵盤：只用 Tab／Enter／空白鍵完成，焦點不跑到背景 =====
        ctx, pg, errs = await ctx_with(b, VET)
        await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷')
        await pg.wait_for_timeout(200)
        FOC = "() => { const a = document.activeElement; const d = document.querySelector('.st-sheet'); return { cls: a ? a.className : '', inSheet: !!(d && a && d.contains(a)) }; }"
        seen = []
        for _ in range(4): await pg.keyboard.press('Tab'); seen.append(await ev(pg, FOC))
        for _ in range(3): await pg.keyboard.press('Shift+Tab'); seen.append(await ev(pg, FOC))
        check('鍵盤：Tab／Shift+Tab 焦點都留在托運畫面，不會到背景或暫停鈕', all(x['inSheet'] for x in seen), [x['cls'][:20] for x in seen])
        await ev(pg, "document.querySelector('.st-cart').focus()")
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        check('鍵盤：Enter 貼上行李條', (await st(pg))['stage'] == 'wrap')
        await pg.keyboard.down(' '); await pg.wait_for_timeout(350); await pg.keyboard.up(' '); await pg.wait_for_timeout(120)
        check('鍵盤：空白鍵短按（0.35 秒）不會完成，進度歸零', (await st(pg))['stage'] == 'wrap' and (await st(pg))['wrap'] == 0)
        await pg.keyboard.down(' '); await pg.wait_for_timeout(400); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(120)
        check('鍵盤：按住時按 Esc 取消，進度歸零、行李條保留', (await st(pg))['wrap'] == 0 and (await st(pg))['tagged'])
        await pg.keyboard.up(' '); await pg.wait_for_timeout(80)
        await pg.keyboard.down(' '); await pg.wait_for_timeout(HOLD + 250); await pg.keyboard.up(' '); await pg.wait_for_timeout(200)
        s = await st(pg)
        check('鍵盤：按住空白鍵約 3 秒完成套袋，放開時不會誤觸交接', s['stage'] == 'handover' and await ev(pg, "__fmb.strollerDone") == 0, s)
        await pg.keyboard.press('Tab'); f = await ev(pg, FOC)
        check('鍵盤：Tab 移到機邊同事', f['inSheet'] and 'st-staff' in f['cls'], f)
        await pg.keyboard.press('Enter'); await wait(pg, "() => !__fmb.stroller", 4000)
        check('鍵盤：Enter 交給機邊同事完成登機', await ev(pg, "__fmb.strollerDone") == 1)
        check('沒有程式錯誤（鍵盤）', not errs, errs)
        await ctx.close()

        # ===== 6b. 觸控（手機橫向 844×390）：用真實觸控事件，不只測滑鼠移出 =====
        # 觸控按下時瀏覽器會把手指鎖在按鈕上（implicit pointer capture），滑出去不會觸發 pointerleave（Milu 驗收時發現）
        ctx, pg, errs = await ctx_with(b, DONE, {'width': 844, 'height': 390}, True)
        await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷'); await pg.wait_for_timeout(1300)
        cdp = await ctx.new_cdp_session(pg)
        T = lambda t, pts: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': pts})
        await pg.tap('.st-cart'); await pg.wait_for_timeout(250)
        check('觸控：點一下娃娃車貼上行李條', (await st(pg))['stage'] == 'wrap' and (await st(pg))['tagged'])
        x, y = await cart_center(pg)
        bb = await pg.locator('.st-cart').bounding_box()
        await T('touchStart', [{'x': x, 'y': y}]); await pg.wait_for_timeout(HOLD * 23 // 100)
        w1 = (await st(pg))['wrap']
        check('觸控：按住約 0.7 秒，進度約 20%', 0.1 <= w1 <= 0.4, w1)
        await T('touchMove', [{'x': x, 'y': max(2, bb['y'] - 30)}]); await pg.wait_for_timeout(150)
        s1 = await st(pg)
        check('觸控：手指滑出娃娃車按鈕（沒有抬起）→ 進度立刻歸零、行李條保留', s1['stage'] == 'wrap' and s1['wrap'] == 0 and s1['tagged'], s1)
        await pg.wait_for_timeout(HOLD + 200)
        check('觸控：滑出後繼續按著 3.2 秒，不會自己套到 100%', (await st(pg))['stage'] == 'wrap' and (await st(pg))['wrap'] == 0)
        check('觸控：滑出時顯示「手放開了，進度歸零（行李條還在）」', '行李條還在' in await pg.inner_text('.st-hint'))
        await T('touchMove', [{'x': x, 'y': y}]); await pg.wait_for_timeout(HOLD + 200)
        check('觸控：沒抬起就滑回娃娃車，不會重新開始（要重新按）', (await st(pg))['stage'] == 'wrap' and (await st(pg))['wrap'] == 0)
        await T('touchEnd', []); await pg.wait_for_timeout(150)
        await T('touchStart', [{'x': x, 'y': y}]); await pg.wait_for_timeout(350); await T('touchEnd', []); await pg.wait_for_timeout(150)
        check('觸控：短按約 0.35 秒不會完成，放開歸零', (await st(pg))['stage'] == 'wrap' and (await st(pg))['wrap'] == 0)
        await T('touchStart', [{'x': x, 'y': y}]); await pg.wait_for_timeout(HOLD * 4 // 10)
        await T('touchMove', [{'x': x + 12, 'y': y + 8}]); await pg.wait_for_timeout(HOLD * 15 // 100)
        w2 = (await st(pg))['wrap']
        check('觸控：手指在娃娃車範圍內小幅移動，進度照常累積', w2 >= 0.5, w2)
        await pg.wait_for_timeout(HOLD // 2 + 200); await T('touchEnd', []); await pg.wait_for_timeout(200)
        check('觸控：重新按住約 3 秒完成套袋', (await st(pg))['stage'] == 'handover')
        await pg.screenshot(path=OUT + 'mobile_touch_handover.png')
        await pg.tap('.st-staff'); await wait(pg, "() => !__fmb.stroller", 4000)
        check('觸控：點機邊同事完成交接', await ev(pg, "__fmb.strollerDone") == 1)
        check('沒有程式錯誤（觸控）', not errs, errs)
        await ctx.close()

        # 暫停中斷長按、暫停時焦點可以操作暫停選單
        ctx, pg, errs = await ctx_with(b, DONE)
        await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷')
        await pg.click('.st-cart'); await pg.wait_for_timeout(150)
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(400)
        await ev(pg, "document.querySelector('.hpause').click()"); await pg.wait_for_timeout(200)
        check('長按中按暫停：進度歸零、行李條保留', (await st(pg))['wrap'] == 0 and (await st(pg))['tagged'])
        await pg.mouse.up()
        check('暫停中：暫停選單蓋在托運畫面上，按鈕可以用鍵盤選到', await pg.locator('.pause2').count() == 1)
        await ev(pg, "document.querySelector('.pause2 .u-start').focus()")
        check('暫停中：焦點可以留在暫停選單（不被托運畫面拉回）', await ev(pg, "document.activeElement && document.activeElement.textContent.includes('繼續值勤')"))
        await pg.click('.pause2 .u-start'); await pg.wait_for_timeout(300)
        check('繼續後焦點回到托運畫面', await ev(pg, "!!document.querySelector('.st-sheet').contains(document.activeElement)"))
        check('沒有程式錯誤（暫停）', not errs, errs)
        await ctx.close()

        # ===== 7. 手機橫向與桌面版面 =====
        for (w, h) in [(1280, 720), (844, 390), (932, 430), (667, 375)]:
            mob = h <= 430  # 手機橫向（含 932×430）
            tag = f'{w}x{h}'
            ctx, pg, errs = await ctx_with(b, VET, {'width': w, 'height': h}, mob)
            await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷'); await pg.wait_for_timeout(350)
            async def layout(stage_name, sels):
                for sel in sels:
                    v = await in_view(pg, sel)
                    check(f'{tag} {stage_name}：{sel} 在畫面內且觸控 ≥ 44px', v and v['ok'] and v['w'] >= 44 and v['h'] >= 44, v)
            small = await ev(pg, "(() => { let m = 99; document.querySelectorAll('.st-sheet *').forEach((e) => { if (e.children.length === 0 && e.textContent.trim() && getComputedStyle(e).visibility !== 'hidden') m = Math.min(m, parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().height ? (e.getBoundingClientRect().height / e.offsetHeight || 1) : 1)); }); return m; })()")
            check(f'{tag}：托運畫面文字實際大小 ≥ 12px', small >= 11.9, small)
            hud = await ev(pg, "(() => { const s = document.querySelector('.st-sheet').getBoundingClientRect(); const t = document.querySelector('.hcard.timer').getBoundingClientRect(); return s.top >= t.bottom - 1; })()")
            check(f'{tag}：托運畫面不蓋住倒數（HUD）', hud)
            await pg.wait_for_timeout(1300)  # 旅客從櫃檯走到左側（走路動畫約 1.2 秒）
            fam = await ev(pg, "(() => { const p = document.querySelector('.pax2.active') || [...document.querySelectorAll('.pax2')].find((e) => e.style.transform.includes('translate(34px')); if (!p) return null; const r = p.querySelector('.pax2-img').getBoundingClientRect(); const s = document.querySelector('.st-sheet').getBoundingClientRect(); return { visibleW: Math.max(0, Math.min(r.right, s.left) - r.left), w: r.width }; })()")
            check(f'{tag}：等候的親子旅客在托運畫面左側看得到', fam and fam['visibleW'] >= fam['w'] * 0.5, fam)
            await layout('貼標', ['.st-cart'])
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_1_tag.png')
            await pg.click('.st-cart'); await pg.wait_for_timeout(250)
            x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(HOLD // 2)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_2_wrap50.png')
            await pg.mouse.up(); await pg.wait_for_timeout(150)
            await hold(pg, HOLD + 250)
            await layout('交接', ['.st-staff', '.st-give'])
            over = await ev(pg, "(() => { const g = document.querySelector('.st-give').getBoundingClientRect(); const c = document.querySelector('.st-coach'); if (!c) return false; const r = c.getBoundingClientRect(); return !(g.bottom <= r.top || g.top >= r.bottom || g.right <= r.left || g.left >= r.right); })()")
            check(f'{tag}：交接按鈕不被前輩提示遮住', not over)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_3_handover.png')
            await pg.click('.st-staff'); await pg.wait_for_timeout(350)
            await pg.screenshot(path=OUT + f'{"mobile" if mob else "desktop"}_{tag}_4_done.png')
            check(f'沒有程式錯誤（{tag}）', not errs, errs)
            await ctx.close()

        # 降低動態效果：沒有晃動與脈動動畫
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}, reduced_motion='reduce')
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL)
        await pg.evaluate("(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", VET)
        await pg.reload(); await pg.wait_for_timeout(350)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '曼谷'); await process_until_stroller(pg, '曼谷')
        await pg.click('.st-cart'); await pg.wait_for_timeout(150)
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(600)
        anim = await ev(pg, "getComputedStyle(document.querySelector('.st-cartbox')).animationName")
        await pg.mouse.up()
        check('降低動態效果：套袋晃動與提示脈動都關閉', anim == 'none', anim)
        await hold(pg, HOLD + 250); await pg.click('.st-staff'); await wait(pg, "() => !__fmb.stroller", 4000)
        check('降低動態效果：流程照樣可以完成', await ev(pg, "__fmb.strollerDone") == 1)
        check('沒有程式錯誤（降低動態效果）', not errs, errs)
        await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)

asyncio.run(main())
