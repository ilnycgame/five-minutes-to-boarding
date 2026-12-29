"""「第一天上班」互動式教學瀏覽器情境測試（Issue #11）
用法：python3 tools/tutorial_playwright.py <dist/index.html> <截圖資料夾>
只用畫面上的按鈕操作；?speed=2 讓遊戲提供 window.__fmb 以便檢查狀態（只在測試網址出現）。
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2].rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + FILE + '?speed=2'
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

VET = {'coins': 777, 'xp': 1500, 'flights': 12, 'tutorialSeen': True, 'staff': 'm', 'owned': ['u_navy', 's_day', 'l_plant'], 'records': [{'dest': '東京', 'flightNo': 'FM 102', 'stars': 3, 'score': 900, 'boarded': 10, 'total': 10, 'sat': 90, 'coins': 120, 'date': 1}],
       'best': {'tyo': 3}, 'achievements': ['first'], 'stats': {'assisted': 4, 'stories': 2, 'routes': ['tyo']}}

ST = """() => { const g = window.__fmb; const q = (s) => document.querySelector(s); const c = g && g.pax.find((p) => p.state === 'counter');
  return { tut: g && g.tut ? { ...g.tut } : null, n: g ? g.pax.length : 0, late: g ? g.late.length : -1, globals: g ? g.globals.length : -1, fc: g ? !!g.finalCalled : null,
    total: g ? g.total : 0, t: g ? g.t : 0, ended: g ? g.ended : null, violations: g ? g.violations : 0, score: g ? g.score : 0,
    counter: c ? { name: c.name, scanned: c.scanned, talked: !!c.talked, status: c.status, state: c.state, holdCount: c.holdCount } : null,
    cur: g && g.tut ? (() => { const p = g.pax[g.tut.idx]; return p ? { name: p.name, state: p.state, status: p.status, boarded: !!p.boarded } : null; })() : null,
    modal: g && g.modal ? { kind: g.modal.kind, phase: g.modal.phase } : null, scanning: g ? !!g.scanning : false,
    targets: [...document.querySelectorAll('.tut-target')].map((e) => e.className), dims: document.querySelectorAll('.tut-dim').length,
    coach: (q('.dlg.coach .dlg-text') || q('.coach-in'))?.textContent || '', coachBad: !!q('.dlg.coach.dlg-bad') || !!q('.coach-in.bad'),
    timer: q('.hcard.timer .htime')?.textContent || '', prog: q('.tut-prog .hval')?.textContent || '',
    talkFirst: !!q('.talk-first'), scanBtn: !!q('.act2 .u-scan'), openBtn: !!q('.tut-open'), done: !!q('.tut-done'), intro: !!q('.tut-intro'),
    hud: q('.hflight b')?.textContent || '' }; }"""

async def ctx_with(b, save=None, vp=None, mob=False):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); if (s) { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); } }", save)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def save_of(pg): return await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1') || 'null')")
async def st(pg): return await pg.evaluate(ST)
async def wait(pg, js, timeout=15000, arg=None): await pg.wait_for_function(js, arg=arg, timeout=timeout)

async def pick(pg, good):
    i = await pg.evaluate("(g0) => __fmb.modal.opts.findIndex((o) => o.good === g0)", good)
    if i < 0: return False
    await pg.click(f'.ev2-opt >> nth={i}'); await pg.wait_for_timeout(150); return True

async def scan(pg):
    await pg.click('.act2 .u-scan'); await wait(pg, "() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return !__fmb.scanning && (__fmb.modal || (c && c.scanned)); }")
    await pg.wait_for_timeout(150)

async def next_pax(pg, idx):
    await wait(pg, "(i) => __fmb.tut.idx === i && __fmb.pax[i] && __fmb.pax[i].state === 'counter'", arg=idx, timeout=20000); await pg.wait_for_timeout(250)

def has_target(s, cls): return any(cls in t for t in s['targets']) and len(s['targets']) == 1

async def layout(pg, label, sels):
    """檢查畫面上的元素：在畫面內、觸控高度 ≥ 44 CSS px、不與前輩提示重疊"""
    r = await pg.evaluate("""(sels) => { const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height }; };
      const hit = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
      const coach = document.querySelector('.dlg.coach .dlg-body'); const cb = coach && box(coach);
      const hud = [...document.querySelectorAll('.hud2 .hcard, .hud2 .hpause')].map(box);
      const out = {}; for (const s of sels) { const e = document.querySelector(s); if (!e) { out[s] = null; continue; } const b = box(e);
        out[s] = { inView: b.l >= -1 && b.t >= -1 && b.r <= innerWidth + 1 && b.b <= innerHeight + 1, h: Math.round(b.h), coach: !!cb && hit(b, cb) }; }
      out._coachHud = !!cb && hud.some((h) => hit(h, cb)); out._coachIn = !cb || (cb.l >= 0 && cb.t >= 0 && cb.r <= innerWidth && cb.b <= innerHeight);
      return out; }""", sels)
    for s in sels:
        v = r.get(s)
        if s == '.coach-in':  # 文字提示，不是按鈕：只檢查在畫面內
            check(f'{label}：視窗內的前輩提示在畫面內', v and v['inView'], v); continue
        check(f'{label}：{s} 在畫面內、觸控高度 ≥ 44、不被前輩提示遮住', v and v['inView'] and v['h'] >= 44 and not v['coach'], v)
    check(f'{label}：前輩提示在畫面內、不蓋住上方資訊列', not r['_coachHud'] and r['_coachIn'], r)

async def walkthrough(pg, tag='', wrong=True, shots=False, lay=False):
    """完整走完 5 位教學旅客；wrong=True 時每一步都先故意做錯，確認前輩會說明且狀態不變"""
    s = await st(pg)
    check(f'{tag}教學開始：固定東京 FM 102、第 1/5 位、教學中不計時', s['hud'] == 'FM 102' and s['tut'] and s['tut']['idx'] == 0 and s['timer'] == '不計時' and s['prog'].startswith('0'), (s['hud'], s['timer'], s['prog']))
    check(f'{tag}教學沒有遲到旅客、航班事件、最後登機，也沒有停止登機時間', s['late'] == 0 and s['globals'] == 0 and not s['fc'] and s['total'] >= 1e8, s)
    check(f'{tag}一次只有一位教學旅客', s['n'] == 1, s['n'])
    # ---- 第 1 位：掃描 → 確認登機 ----
    await next_pax(pg, 0); s = await st(pg)
    check(f'{tag}第 1 位：只突出「掃描登機證」、前輩提示掃描', has_target(s, 'u-scan') and '掃描' in s['coach'], (s['targets'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p1_scan.png')
    if lay: await layout(pg, f'{tag}第 1 位掃描', ['.act2 .u-scan'])
    await scan(pg); s = await st(pg)
    check(f'{tag}第 1 位：掃描後只突出「確認登機」，其他按鈕淡化', has_target(s, 'u-board') and s['dims'] == 2, (s['targets'], s['dims']))
    if lay: await layout(pg, f'{tag}第 1 位處理按鈕', ['.act-grid .u-board', '.act-grid .u-holdpink', '.act-grid .u-assist'])
    if wrong:
        sc = s['score']
        await pg.click('.act-grid .u-holdpink'); await pg.wait_for_timeout(300); s = await st(pg)
        check(f'{tag}第 1 位按錯「請旅客稍候」：前輩說明原因、旅客仍在櫃檯、不扣分', s['coachBad'] and '不需要等候' in s['coach'] and s['counter'] and s['counter']['state'] == 'counter' and s['score'] == sc, (s['coach'], s['counter']))
        if shots: await pg.screenshot(path=OUT + f'{shots}_p1_wrong.png')
        await pg.click('.act-grid .u-assist'); await pg.wait_for_timeout(300); s = await st(pg)
        check(f'{tag}第 1 位按錯「安排登機協助」：說明後可以重選', s['coachBad'] and s['counter'] and s['counter']['state'] == 'counter', s['coach'])
    await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}第 1 位：確認登機完成、前輩說明成功原因、進度 1/5', s['cur']['boarded'] and '航班和組別都正確' in s['coach'] and s['prog'].startswith('1'), (s['cur'], s['coach'], s['prog']))
    # ---- 第 2 位：稍候 → 開放第 2 組 → 回櫃檯 → 再掃描 → 確認登機 ----
    await next_pax(pg, 1); s = await st(pg)
    check(f'{tag}第 2 位：上一位完成後才出現、櫃檯 LED 目前登機第 1 組', s['n'] == 2 and s['counter']['name'] == '林美玲' and '第 1 組' in await pg.evaluate("document.querySelector('.cled-text').textContent"), s)
    await scan(pg); s = await st(pg)
    check(f'{tag}第 2 位：第 2 組尚未開放 → 只突出「請旅客稍候」', has_target(s, 'u-holdpink') and '第 2 組' in s['coach'], (s['targets'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p2_hold.png')
    if wrong:
        await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300); s = await st(pg)
        check(f'{tag}第 2 位按錯「確認登機」：說明第 2 組還不能登機、旅客不會被放行', s['coachBad'] and '還不能登機' in s['coach'] and s['counter'] and not s['cur']['boarded'], s['coach'])
    await pg.click('.act-grid .u-holdpink'); await pg.wait_for_timeout(400); s = await st(pg)
    check(f'{tag}第 2 位：請旅客稍候 → 到候機區等候（不是取消登機）', s['cur']['state'] == 'waiting' and s['cur']['status'] == 'waiting' and s['openBtn'] and has_target(s, 'tut-open') and '不是取消登機' in s['coach'], (s['cur'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p2_open.png')
    if lay: await layout(pg, f'{tag}第 2 位開放組別', ['.tut-open'])
    await pg.wait_for_timeout(2500); s = await st(pg)
    check(f'{tag}第 2 位：組別開放前不會自己回到櫃檯，教學也不會往下走', s['cur']['state'] == 'waiting' and s['tut']['idx'] == 1 and s['n'] == 2, s['cur'])
    await pg.click('.tut-open'); await pg.wait_for_timeout(200)
    check(f'{tag}第 2 位：廣播後櫃檯 LED 目前登機變成第 1–2 組', '第 1–2 組' in await pg.evaluate("document.querySelector('.cled-text').textContent"))
    await wait(pg, "() => __fmb.pax[1].state === 'counter'"); await pg.wait_for_timeout(250); s = await st(pg)
    check(f'{tag}第 2 位：照遊戲原本流程回到櫃檯，需要再掃描一次（前輩提示）', s['counter']['name'] == '林美玲' and not s['counter']['scanned'] and s['counter']['holdCount'] == 1 and has_target(s, 'u-scan') and '再掃描' in s['coach'], (s['counter'], s['coach']))
    await scan(pg); s = await st(pg)
    check(f'{tag}第 2 位：第 2 組已開放 → 只突出「確認登機」', has_target(s, 'u-board'), s['targets'])
    await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}第 2 位：完成登機、進度 2/5', s['cur']['boarded'] and s['prog'].startswith('2'), (s['cur'], s['prog']))
    # ---- 第 3 位：先對話 → 掃描 → 安排登機協助 ----
    await next_pax(pg, 2); s = await st(pg)
    check(f'{tag}第 3 位：「旅客有話想說」只突出「與旅客對話」，掃描按鈕不出現', s['talkFirst'] and not s['scanBtn'] and has_target(s, 'talk-first') and '與旅客對話' in s['coach'], (s['targets'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p3_talk.png')
    if lay: await layout(pg, f'{tag}第 3 位對話按鈕', ['.talk-first'])
    await pg.evaluate("document.querySelector('.pax2.active').click()"); await pg.wait_for_timeout(200); s = await st(pg)
    check(f'{tag}第 3 位：點旅客角色也不能跳過對話直接掃描', not s['scanning'] and not s['counter']['scanned'], s['counter'])
    await pg.click('.talk-first'); await pg.wait_for_timeout(250); s = await st(pg)
    check(f'{tag}第 3 位：開啟對話（A/B/C），視窗內有前輩提示', s['modal'] == {'kind': 'talk', 'phase': 'choose'} and await pg.locator('.ev2-opt').count() == 3 and '安心' in s['coach'], (s['modal'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p3_choose.png')
    if lay: await layout(pg, f'{tag}第 3 位對話選項', ['.ev2-opt:nth-of-type(1)', '.coach-in'])
    if wrong:
        for g0 in ('bad', 'ok'):
            await pick(pg, g0); s = await st(pg)
            check(f'{tag}第 3 位選了「{g0}」回應：前輩說明、留在選擇畫面重選、不扣分、還沒算對話', s['modal'] == {'kind': 'talk', 'phase': 'choose'} and s['coachBad'] and '再想想' in s['coach'] and not s['counter']['talked'] and s['score'] >= 0, s['coach'])
        if shots: await pg.screenshot(path=OUT + f'{shots}_p3_wrong.png')
    await pick(pg, 'best'); s = await st(pg)
    check(f'{tag}第 3 位：最佳回應 → 結果畫面，只突出「繼續」', s['modal'] == {'kind': 'talk', 'phase': 'result'} and has_target(s, 'wide'), (s['modal'], s['targets']))
    await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(250); s = await st(pg)
    check(f'{tag}第 3 位：對話後才出現「掃描登機證」（對話不取代查驗）', s['scanBtn'] and not s['talkFirst'] and s['counter']['talked'] and has_target(s, 'u-scan') and '查驗' in s['coach'], (s['coach'], s['targets']))
    await scan(pg); s = await st(pg)
    check(f'{tag}第 3 位：只突出「安排登機協助」', has_target(s, 'u-assist'), s['targets'])
    if wrong:
        await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300); s = await st(pg)
        check(f'{tag}第 3 位按錯「確認登機」：說明需要協助、旅客仍在櫃檯', s['coachBad'] and '協助' in s['coach'] and s['counter'] and s['counter']['state'] == 'counter', s['coach'])
    await pg.click('.act-grid .u-assist'); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}第 3 位：由服務人員陪同登機、進度 3/5', s['cur']['status'] == 'referred' and s['prog'].startswith('3'), (s['cur'], s['prog']))
    # ---- 第 4 位：直接掃描 → 處理行李 → 確認登機 ----
    await next_pax(pg, 3); s = await st(pg)
    check(f'{tag}第 4 位：行李超規旅客不需要先對話，直接突出「掃描登機證」', s['scanBtn'] and not s['talkFirst'] and has_target(s, 'u-scan') and '直接掃描' in s['coach'], (s['targets'], s['coach']))
    await scan(pg); s = await st(pg)
    check(f'{tag}第 4 位：掃描後出現「隨身行李超出限制」事件，視窗內有前輩提示', s['modal'] == {'kind': 'pax', 'phase': 'choose'} and '行李超過尺寸' in s['coach'] and await pg.evaluate("__fmb.modal.ev") == 'bigBag', s)
    if shots: await pg.screenshot(path=OUT + f'{shots}_p4_event.png')
    if lay: await layout(pg, f'{tag}第 4 位事件選項', ['.ev2-opt:nth-of-type(1)', '.coach-in'])
    if wrong:
        await pick(pg, 'violation'); s = await st(pg)
        check(f'{tag}第 4 位選了違規選項：前輩說明、不記違規、重選', s['modal'] == {'kind': 'pax', 'phase': 'choose'} and s['coachBad'] and s['violations'] == 0 and '再選一次' in s['coach'], s['coach'])
        await pick(pg, 'ok'); s = await st(pg)
        check(f'{tag}第 4 位選了普通選項：說明有更好的做法、重選', s['modal'] == {'kind': 'pax', 'phase': 'choose'} and '最標準' in s['coach'], s['coach'])
    await pick(pg, 'best'); s = await st(pg)
    check(f'{tag}第 4 位：最佳處理（登機門託運）→ 結果，只突出「繼續」', s['modal'] == {'kind': 'pax', 'phase': 'result'} and has_target(s, 'wide'), s['modal'])
    await pg.click('.ubtn.u-board.wide'); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}第 4 位：問題已解決，仍要確認組別 → 只突出「確認登機」', s['counter']['status'] == 'resolved' and has_target(s, 'u-board'), (s['counter'], s['targets']))
    await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}第 4 位：完成登機、進度 4/5', s['cur']['boarded'] and s['prog'].startswith('4'), s['prog'])
    # ---- 第 5 位：自己完成（沒有逐步提示、沒有高亮） ----
    await next_pax(pg, 4); s = await st(pg)
    check(f'{tag}第 5 位：沒有高亮與淡化，前輩只說「交給你了」', not s['targets'] and s['dims'] == 0 and '交給你' in s['coach'], (s['targets'], s['coach']))
    if shots: await pg.screenshot(path=OUT + f'{shots}_p5_free.png')
    await scan(pg); s = await st(pg)
    check(f'{tag}第 5 位：掃描後也沒有提示答案', not s['targets'] and '交給你' in s['coach'], s['coach'])
    await pg.click('.act-grid .u-board'); await pg.wait_for_timeout(300)
    await wait(pg, "() => !!document.querySelector('.tut-done')", timeout=15000); await pg.wait_for_timeout(300); s = await st(pg)
    check(f'{tag}五位都完成才顯示「第一天上班・完成」與學習重點、進度 5/5', s['done'] and s['prog'].startswith('5') and await pg.locator('.tut-learned li').count() == 4, s['prog'])
    check(f'{tag}整個教學沒有違規紀錄', s['violations'] == 0, s['violations'])
    if shots: await pg.screenshot(path=OUT + f'{shots}_done.png')
    if lay: await layout(pg, f'{tag}完成畫面', ['.tut-done .u-start', '.tut-done .u-ghost'])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # 1. 新玩家：首頁「開始值勤」→ 第一天上班入口 → 完整教學（每一步都先做錯）→ 正式東京航班
        ctx, pg, errs = await ctx_with(b)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(300); s = await st(pg)
        check('新玩家按「開始值勤」：出現「第一天上班」入口（東京航線｜5 位教學旅客）', s['intro'] and '東京航線｜5 位教學旅客' in await pg.evaluate("document.querySelector('.tut-intro').textContent"))
        check('入口出現時還沒開始任何航班（不會先出現正常隨機航班）', not await pg.evaluate("!!window.__fmb"))
        await pg.screenshot(path=OUT + 'desktop_intro.png')
        check('入口開啟時焦點已在「開始第一天上班」', await pg.evaluate("document.activeElement?.textContent") == '開始第一天上班')
        await pg.keyboard.press('Enter')
        await wait(pg, "() => window.__fmb && __fmb.tut")
        check('入口開啟後直接按 Enter 開始教學', True)
        await walkthrough(pg, '', wrong=True, shots='desktop')
        before = await save_of(pg)
        check('教學完成：存檔只記錄教學完成（班數、經驗、遊戲幣、紀錄、成就都沒有增加）', before['tutorial'] == 'done' and before['tutorialSeen'] and before['flights'] == 0 and before['xp'] == 0 and before['coins'] == 0 and before['records'] == [] and before['achievements'] == [] and before['best'] == {}, before)
        await pg.click('.tut-done .tut-go'); await wait(pg, "() => window.__fmb && !__fmb.tut && __fmb.pax.some((p) => p.state === 'counter')"); await pg.wait_for_timeout(400)
        n = await pg.evaluate("() => ({ n: __fmb.pax.length + __fmb.late.length, sec: __fmb.flightSec, t: document.querySelector('.hcard.timer .htime').textContent, coach: !!document.querySelector('.dlg.coach'), score: !!document.querySelector('.hcard.score:not(.tut-prog)'), flight: document.querySelector('.hflight b').textContent })")
        # 設計檢查第 3 項：值勤中頂部不再顯示「評分」（結算才出現），所以正式值勤也沒有評分卡
        check('完成後開始正式值勤：全新的東京 10 位旅客航班、倒數從 3:15 開始（Issue #45）、沒有前輩提示、頂部沒有評分卡', n['n'] == 10 and n['sec'] == 195 and n['t'] in ('03:15', '03:14') and not n['coach'] and not n['score'] and n['flight'] == 'FM 102', n)
        await pg.screenshot(path=OUT + 'desktop_real_flight.png')
        t0 = await pg.evaluate("__fmb.t"); await pg.wait_for_timeout(1500)
        check('正式航班的倒數會前進', await pg.evaluate("__fmb.t") > t0)
        check('完成第一天上班：本工作階段記為 tutorial（今日執勤報到不自動彈出）', await pg.evaluate("sessionStorage.getItem('fmb_duty_checkin_session')") == 'tutorial')
        await pg.click('.hpause'); await pg.click('text=放棄本班，回到首頁'); await pg.wait_for_timeout(300)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(400)
        check('完成第一天上班的工作階段：進入航班選擇不彈「今日執勤報到」', await pg.locator('.fids-board').count() == 1 and await pg.locator('[data-ui="checkin-dialog"]').count() == 0)
        check('沒有程式錯誤（新玩家完整教學）', not errs, errs)
        await ctx.close()

        # 2. 新玩家跳過教學：要確認、可以返回；確定後直接開始正常東京航班；之後不會再被送進教學
        ctx, pg, errs = await ctx_with(b)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(200)
        await pg.click('.tut-intro .u-ghost'); await pg.wait_for_timeout(200)
        txt = await pg.evaluate("document.querySelector('.tut-intro').textContent")
        check('跳過教學：顯示確認文字「將直接開始正常的東京航班」', '跳過教學將直接開始正常的東京航班' in txt, txt[:80])
        await pg.screenshot(path=OUT + 'desktop_skip_confirm.png')
        await pg.click('.tut-intro .u-ghost'); await pg.wait_for_timeout(200)
        check('跳過確認可以返回，存檔沒有改變', await pg.locator('.tut-intro .u-start').count() == 1 and (await save_of(pg)) is None)
        await pg.click('.tut-intro .u-ghost'); await pg.click('.tut-intro .u-hold')
        await wait(pg, "() => window.__fmb && !__fmb.tut && __fmb.pax.some((p) => p.state === 'counter')")
        sv = await save_of(pg); n = await pg.evaluate("() => ({ n: __fmb.pax.length + __fmb.late.length, sec: __fmb.flightSec })")
        check('確定跳過：直接開始正常東京 10 位旅客航班、記錄為 skipped、沒有教學獎勵', n['n'] == 10 and n['sec'] == 195 and sv['tutorial'] == 'skipped' and sv['flights'] == 0 and sv['coins'] == 0 and sv['xp'] == 0, (n, sv))
        await pg.click('.hpause'); await pg.click('text=放棄本班，回到首頁'); await pg.wait_for_timeout(300)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(300)
        sel = await pg.evaluate("() => ({ intro: !!document.querySelector('.tut-intro'), sel: document.querySelector('.fb-row.sel, .fb-row.on, .fb-row.active')?.textContent || '', time: document.querySelector('.sd-time')?.textContent || '' })")
        check('跳過後再按「開始值勤」：不再出現教學入口，進入航班選擇並預選東京（第一次正式航班）', not sel['intro'] and '3:15' in sel['time'], sel)
        check('跳過第一天上班的工作階段：進入航班選擇不彈「今日執勤報到」', await pg.locator('.fids-board').count() == 1 and await pg.locator('[data-ui="checkin-dialog"]').count() == 0)
        check('沒有程式錯誤（跳過教學）', not errs, errs)
        await ctx.close()

        # 3. 教學中途離開／重新整理：不會記為完成；下次重新開始
        for how in ('quit', 'reload'):
            ctx, pg, errs = await ctx_with(b)
            await pg.click('text=開始值勤'); await pg.click('.tut-intro .u-start'); await wait(pg, "() => window.__fmb && __fmb.tut")
            await next_pax(pg, 0); await scan(pg); await pg.click('.act-grid .u-board'); await next_pax(pg, 1)
            if how == 'quit':
                await pg.click('.hpause'); await pg.wait_for_timeout(200)
                check('教學暫停畫面：說明教學不計時、可以離開教學', '教學不計時' in await pg.evaluate("document.querySelector('.pause2').textContent") and await pg.locator('text=離開教學，回到首頁').count() == 1)
                await pg.screenshot(path=OUT + 'desktop_pause.png')
                await pg.click('text=離開教學，回到首頁'); await pg.wait_for_timeout(300)
            else:
                await pg.reload(); await pg.wait_for_timeout(400)
            sv = await save_of(pg)
            label = '中途離開' if how == 'quit' else '中途重新整理'
            check(f'教學{label}：不會記為完成或跳過（存檔沒有寫入）', sv is None or (not sv.get('tutorialSeen') and not sv.get('tutorial') and sv.get('flights', 0) == 0), sv)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(300)
            check(f'教學{label}後再按「開始值勤」：重新出現教學入口', await pg.locator('.tut-intro').count() == 1)
            await pg.click('.tut-intro .u-start'); await wait(pg, "() => window.__fmb && __fmb.tut"); s = await st(pg)
            check(f'教學{label}後重新開始：從第 1 位旅客開始', s['tut']['idx'] == 0 and s['n'] == 1, s['tut'])
            check(f'沒有程式錯誤（教學{label}）', not errs, errs)
            await ctx.close()

        # 4. 舊存檔：各種 flights／tutorialSeen 組合，舊玩家不會被送進教學；開啟後存檔不被改寫
        cases = [
            ('0 班、0 經驗、缺少 tutorialSeen（從沒玩過）', {'coins': 0, 'xp': 0, 'flights': 0}, True),
            ('0 班、tutorialSeen=false', {'flights': 0, 'tutorialSeen': False}, True),
            ('0 班、tutorialSeen=true（看過舊版說明）', {'flights': 0, 'tutorialSeen': True}, False),
            ('1 班、tutorialSeen=false', {'flights': 1, 'xp': 60, 'tutorialSeen': False}, False),
            ('12 班、缺少 tutorialSeen', {'flights': 12, 'xp': 1500, 'coins': 300}, False),
            ('0 班但有經驗值（資料不一致）', {'flights': 0, 'xp': 50}, False),
            ('有紀錄但 flights 缺少', {'records': [{'dest': '東京', 'flightNo': 'FM 102', 'stars': 2, 'score': 1, 'boarded': 1, 'total': 1, 'sat': 1, 'coins': 1, 'date': 1}]}, False),
        ]
        for name, sv0, expect_intro in cases:
            ctx, pg, errs = await ctx_with(b, sv0)
            raw0 = await pg.evaluate("localStorage.getItem('fmb_save_v1')")
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(300)
            intro = await pg.locator('.tut-intro').count() == 1
            check(f'舊存檔（{name}）：{"進入教學入口" if expect_intro else "照原本流程進入航班選擇，不被送進教學"}', intro == expect_intro and (expect_intro or await pg.locator('.fids-board').count() == 1))
            check(f'舊存檔（{name}）：開啟與進入選單後存檔未被改寫', await pg.evaluate("localStorage.getItem('fmb_save_v1')") == raw0)
            check(f'沒有程式錯誤（舊存檔 {name}）', not errs, errs)
            await ctx.close()

        # 5. 設定頁「重新體驗第一天上班」：老玩家重玩，紀錄與經濟資料不變；中途取消也不變
        for mode in ('finish', 'cancel'):
            ctx, pg, errs = await ctx_with(b, VET)
            raw0 = await save_of(pg)
            await pg.click('text=設定'); await pg.wait_for_timeout(200)
            if mode == 'finish': await pg.screenshot(path=OUT + 'desktop_settings.png')
            await pg.click('text=重新體驗第一天上班'); await wait(pg, "() => window.__fmb && __fmb.tut")
            if mode == 'finish':
                await walkthrough(pg, '重玩：', wrong=False)
                await pg.click('.tut-done .u-ghost'); await pg.wait_for_timeout(300)
                sv = await save_of(pg)
                diff = [k for k in VET if sv.get(k) != VET[k]]
                check('重玩完成：遊戲幣、經驗、班數、紀錄、成就、造型、統計都和重玩前完全相同，只多記錄「已完成教學」', not diff and sv['tutorial'] == 'done' and sv['tutorialSeen'], diff)
                check('重玩完成按「回到首頁」：回到首頁、班數仍是 12', await pg.locator('.home-badges').count() == 1 and '已執勤 12 班' in await pg.evaluate("document.querySelector('.home-badges').textContent"))
                check('重玩完成：本工作階段記為 tutorial', await pg.evaluate("sessionStorage.getItem('fmb_duty_checkin_session')") == 'tutorial')
            else:
                await next_pax(pg, 0); await scan(pg)
                await pg.click('.hpause'); await pg.click('text=離開教學，回到首頁'); await pg.wait_for_timeout(300)
                sv = await save_of(pg)
                check('重玩中途取消：存檔完全不變', sv == raw0, sv)
            check(f'沒有程式錯誤（設定重玩 {mode}）', not errs, errs)
            await ctx.close()

        # 6. 老玩家正常航班不受影響：沒有教學入口、沒有前輩提示、倒數與事件照常
        ctx, pg, errs = await ctx_with(b, VET)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(200)
        check('老玩家「開始值勤」：直接進入航班選擇', await pg.locator('.fids-board').count() == 1 and await pg.locator('.tut-intro').count() == 0)
        check('老玩家本工作階段第一次進入航班選擇：彈出「今日執勤報到」（不是教學）', await pg.locator('[data-ui="checkin-dialog"]').count() == 1)
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
        await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業'); await wait(pg, "() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')"); await pg.wait_for_timeout(500)
        n = await pg.evaluate("() => ({ tut: !!__fmb.tut, coach: !!document.querySelector('.dlg.coach'), target: document.querySelectorAll('.tut-target').length, oldPopup: !!document.querySelector('.tut2'), n: __fmb.pax.length + __fmb.late.length })")
        check('老玩家正常航班：沒有教學模式、前輩提示、按鈕高亮，也沒有舊的 3 頁說明視窗', not n['tut'] and not n['coach'] and n['target'] == 0 and not n['oldPopup'] and n['n'] >= 10, n)
        check('沒有程式錯誤（老玩家正常航班）', not errs, errs)
        await ctx.close()

        # 8. 鍵盤焦點（審查修正）：從首頁全程只用 Tab／Shift+Tab／Enter，不使用 page.focus()
        FOC = """() => { const a = document.activeElement; const d = document.querySelector('.tut-intro'); return { text: (a?.textContent || '').trim(), tag: a?.tagName || '', inDialog: !!(d && a && d.contains(a)), dialog: !!d, home: !!document.querySelector('.home-grid') }; }"""
        async def foc(pg): return await pg.evaluate(FOC)
        async def tab_to(pg, text, shift=False, limit=12):
            seen = []
            for _ in range(limit):
                await pg.keyboard.press('Shift+Tab' if shift else 'Tab'); f = await foc(pg); seen.append(f)
                if f['text'] == text: return seen
            return seen
        async def cycle(pg, shift, n=7):
            out = []
            for _ in range(n): await pg.keyboard.press('Shift+Tab' if shift else 'Tab'); out.append(await foc(pg))
            return out
        ctx, pg, errs = await ctx_with(b)
        seen = await tab_to(pg, '開始值勤')
        check('鍵盤：從首頁用 Tab 可以選到「開始值勤」', seen and seen[-1]['text'] == '開始值勤' and seen[-1]['tag'] == 'BUTTON', [x['text'] for x in seen])
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250); f = await foc(pg)
        check('鍵盤：Enter 開啟「第一天上班」，焦點進入彈窗（開始第一天上班）', f['dialog'] and f['inDialog'] and f['text'] == '開始第一天上班', f)
        fw = await cycle(pg, False)
        check('鍵盤：Tab 連按 7 次焦點都留在彈窗內，不會跑到背景「我的地勤」', all(x['inDialog'] for x in fw) and not any(x['text'] == '我的地勤' for x in fw), [x['text'] for x in fw])
        check('鍵盤：Tab 會在彈窗的 5 個按鈕之間循環（含方案 A 新增的女／男地勤）', {x['text'] for x in fw} == {'女地勤', '男地勤', '跳過教學', '開始第一天上班', '回到首頁'}, [x['text'] for x in fw])
        bw = await cycle(pg, True)
        check('鍵盤：Shift+Tab 連按 7 次焦點都留在彈窗內並循環', all(x['inDialog'] for x in bw) and {x['text'] for x in bw} == {'女地勤', '男地勤', '跳過教學', '開始第一天上班', '回到首頁'}, [x['text'] for x in bw])
        # 原本的問題：Tab 一次後按 Enter 會跳離教學
        await tab_to(pg, '回到首頁'); await pg.keyboard.press('Tab'); f = await foc(pg)
        check('鍵盤：最後一個按鈕再按 Tab，回到彈窗第一個按鈕（女地勤）', f['inDialog'] and f['text'] == '女地勤', f)
        await tab_to(pg, '跳過教學'); f = await foc(pg)
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200); f = await foc(pg)
        txt = await pg.evaluate("document.querySelector('.tut-intro')?.textContent || ''")
        check('鍵盤：在「跳過教學」按 Enter，切到確認畫面，焦點留在確認畫面（返回）', f['dialog'] and f['inDialog'] and f['text'] == '返回' and '跳過教學將直接開始' in txt, f)
        await pg.screenshot(path=OUT + 'desktop_keyboard_skip_confirm.png')
        cw = await cycle(pg, False, 5); cb = await cycle(pg, True, 5)
        check('鍵盤：確認畫面 Tab／Shift+Tab 只在「返回」與「確定跳過」之間循環', all(x['inDialog'] for x in cw + cb) and {x['text'] for x in cw} == {'返回', '確定跳過，開始正常航班'} == {x['text'] for x in cb}, [x['text'] for x in cw + cb])
        await tab_to(pg, '返回'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200); f = await foc(pg)
        check('鍵盤：取消跳過（返回）後，焦點回到「跳過教學」按鈕', f['inDialog'] and f['text'] == '跳過教學', f)
        await tab_to(pg, '回到首頁'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250); f = await foc(pg)
        check('鍵盤：在彈窗按「回到首頁」關閉，焦點回到首頁「開始值勤」', not f['dialog'] and f['home'] and f['text'] == '開始值勤', f)
        check('鍵盤：只看入口、確認、取消、關閉，存檔都沒有被寫入', (await save_of(pg)) is None and not await pg.evaluate("!!window.__fmb"))
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250); f = await foc(pg)
        check('鍵盤：關閉後再按 Enter 可以重新開啟，焦點再次進入彈窗', f['dialog'] and f['text'] == '開始第一天上班', f)
        await tab_to(pg, '跳過教學'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        await tab_to(pg, '確定跳過，開始正常航班'); await pg.keyboard.press('Enter')
        await wait(pg, "() => window.__fmb && !__fmb.tut && __fmb.pax.some((p) => p.state === 'counter')")
        sv = await save_of(pg)
        check('鍵盤：可以只用鍵盤確定跳過，開始正常東京航班並記為 skipped', sv and sv['tutorial'] == 'skipped' and await pg.evaluate("__fmb.flightSec") == 195, sv)  # Issue #45：東京 3:30 → 3:15
        check('沒有程式錯誤（鍵盤焦點：入口）', not errs, errs)
        await ctx.close()

        # 8b. 鍵盤完成整段：首頁 → Tab → Enter → Enter 開始教學 → 完成頁焦點在「開始東京值勤」並留在視窗內
        ctx, pg, errs = await ctx_with(b)
        await tab_to(pg, '開始值勤'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        await pg.keyboard.press('Enter'); await wait(pg, "() => window.__fmb && __fmb.tut")
        check('鍵盤：開啟入口後按 Enter 開始第一天上班', True)
        await walkthrough(pg, '鍵盤流程：', wrong=False)
        f = await pg.evaluate("() => ({ text: document.activeElement?.textContent || '', inDone: !!document.querySelector('.tut-done')?.contains(document.activeElement) })")
        check('鍵盤：完成頁開啟時焦點在「開始東京值勤」', f['inDone'] and f['text'] == '開始東京值勤', f)
        dn = []
        for k in ['Tab'] * 4 + ['Shift+Tab'] * 4:
            await pg.keyboard.press(k); dn.append(await pg.evaluate("() => ({ text: document.activeElement?.textContent || '', inDone: !!document.querySelector('.tut-done')?.contains(document.activeElement) })"))
        check('鍵盤：完成頁 Tab／Shift+Tab 只在「回到首頁」與「開始東京值勤」之間循環', all(x['inDone'] for x in dn) and {x['text'] for x in dn} == {'回到首頁', '開始東京值勤'}, [x['text'] for x in dn])
        check('沒有程式錯誤（鍵盤焦點：完成頁）', not errs, errs)
        await ctx.close()

        # 9. 主管挑戰模式開啟的老玩家重玩教學：完成頁文案正確、進入挑戰東京航班、設定保留
        BOSS = dict(VET, xp=3200, challenge=True)
        ctx, pg, errs = await ctx_with(b, BOSS)
        await pg.click('text=設定'); await pg.click('text=重新體驗第一天上班'); await wait(pg, "() => window.__fmb && __fmb.tut")
        await walkthrough(pg, '挑戰模式重玩：', wrong=False)
        d = await pg.evaluate("() => ({ txt: document.querySelector('.tut-done').textContent, go: document.querySelector('.tut-done .tut-go').textContent })")
        check('挑戰模式：完成頁按鈕是「開始東京值勤」', d['go'] == '開始東京值勤', d['go'])
        check('挑戰模式：完成頁沒有固定寫「10 位」，並提示主管挑戰模式開啟中', '10 位' not in d['txt'] and '主管挑戰模式' in d['txt'], d['txt'])
        await pg.screenshot(path=OUT + 'desktop_done_challenge.png')
        sv = await save_of(pg)
        check('挑戰模式：教學完成後存檔的挑戰模式設定仍是開啟', sv['challenge'] is True, sv.get('challenge'))
        await pg.click('.tut-done .tut-go'); await wait(pg, "() => window.__fmb && !__fmb.tut && __fmb.pax.some((p) => p.state === 'counter')")
        n = await pg.evaluate("() => ({ n: __fmb.pax.length, late: __fmb.late.filter((l) => !l.unreachable).length, ghost: __fmb.late.filter((l) => l.unreachable).length, ch: __fmb.challenge, flight: document.querySelector('.hflight b').textContent })")
        check('挑戰模式：進入的是主管挑戰的東京航班（基本 10＋挑戰 3＝13 位，遲到旅客照原規則另外 0–1 位、叫不來的旅客另外 0–1 位）', n['ch'] is True and n['n'] == 13 and n['late'] <= 1 and n['ghost'] <= 1 and n['flight'] == 'FM 102', n)
        sv = await save_of(pg)
        check('挑戰模式：進入東京航班後，挑戰模式設定仍保留', sv['challenge'] is True, sv.get('challenge'))
        await pg.click('.hpause'); await pg.click('text=放棄本班，回到首頁'); await pg.wait_for_timeout(300)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
        check('挑戰模式：回到航班選擇，挑戰模式開關仍是開啟', await pg.locator('.sd-toggle .switch.on').count() == 1)
        check('挑戰模式：重玩完成的工作階段，回到航班選擇不彈「今日執勤報到」', await pg.locator('[data-ui="checkin-dialog"]').count() == 0)
        check('沒有程式錯誤（挑戰模式重玩）', not errs, errs)
        await ctx.close()

        # 9b. 一般老玩家（沒開挑戰）：完成頁不提挑戰模式，進入 10 位一般東京航班
        ctx, pg, errs = await ctx_with(b, VET)
        await pg.click('text=設定'); await pg.click('text=重新體驗第一天上班'); await wait(pg, "() => window.__fmb && __fmb.tut")
        await walkthrough(pg, '一般重玩：', wrong=False)
        d = await pg.evaluate("() => document.querySelector('.tut-done').textContent")
        check('一般模式：完成頁按鈕「開始東京值勤」、沒有寫 10 位、不提挑戰模式', '開始東京值勤' in d and '10 位' not in d and '主管挑戰' not in d, d)
        await pg.click('.tut-done .tut-go'); await wait(pg, "() => window.__fmb && !__fmb.tut && __fmb.pax.some((p) => p.state === 'counter')")
        n = await pg.evaluate("() => ({ n: __fmb.pax.length, late: __fmb.late.filter((l) => !l.unreachable).length, ghost: __fmb.late.filter((l) => l.unreachable).length, ch: __fmb.challenge })")
        check('一般模式：進入一般東京航班（基本 10 位，遲到旅客照原規則另外 0–1 位、叫不來的旅客另外 0–1 位）', n['n'] == 10 and n['late'] <= 1 and n['ghost'] <= 1 and n['ch'] is False, n)
        check('沒有程式錯誤（一般重玩）', not errs, errs)
        await ctx.close()

        # 7. 5 種手機橫向尺寸：入口、每個步驟的主要按鈕與前輩提示、對話與事件、完成畫面
        for w, h in [(932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]:
            ctx, pg, errs = await ctx_with(b, None, {'width': w, 'height': h}, True)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(300)
            await layout(pg, f'{w}×{h} 入口', ['.tut-intro .u-start', '.tut-intro .u-ghost'])
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_intro.png')
            await pg.click('.tut-intro .u-start'); await wait(pg, "() => window.__fmb && __fmb.tut")
            await walkthrough(pg, f'{w}×{h}：', wrong=False, shots=f'mobile_{w}x{h}', lay=True)
            check(f'{w}×{h}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
