#!/usr/bin/env python3
"""札幌 CTS 成就【冬旅收運達人】（cts_carry，第二批新航線 札幌 PR 3）瀏覽器情境測試
用法：npm run build && python tools/cts_carry_achievement_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。
存檔 Lv.1、札幌 0 班 → 冬旅新手必出。每個情境實際走事件卡（冬旅新手：對話 → 事件卡；其他旅客：上櫃檯 → 掃描 → 事件卡），
每次選完讀 window.__fmb.ctsCarryHandled，最後結束本班讀 window.__fmb_result 與存檔：
  A. 冬旅新手直接放行（固定亂數必退回）→ 被退回 → 再選機邊托運 ＋ 行李超規最佳解 ＋ 免稅品最佳解 → 3 次 → 解鎖；
     直接放行那一次不計入（選完仍是 0）、被退回後妥善處理那一次計入；今日故事仍記為處理不當（規格第 89、127 行）。
  B. 冬旅新手直接放行（固定亂數不退回）＋ 兩件行李／免稅最佳解 → 2 次 → 不解鎖。
  C. 冬旅新手合併 ＋ 兩件最佳解 → 3 次；另一件行李超規先選違規（不計入）再改選最佳解 → 4 次、違規 1 次 → 不解鎖。
  D. 3 次，但進入延長登機且延誤超過 5 秒寬限（delayPenalty > 0）→ 不解鎖；
  E. 3 次，進入延長登機但延誤在 5 秒寬限內（delayPenalty 0）→ 解鎖（不要求沒進延長登機，規格第 128 行）。
  延長登機秒數由遊戲時間 g.t 計算（overtimeSec），測試直接設定 g.t，不依賴機器速度或固定等待。
成就畫面（568×320、844×390、1280×720）：舊存檔顯示灰階徽章（未解鎖）；已解鎖顯示亮色專屬徽章 badge_cts_carry（12/31 札幌美術，取代規格第 129 行暫用的星星）。
為了讓班次快點結束，測試會把場內其他旅客標記為已處理、把時間推到停止登機（只動測試用的 window.__fmb）。
"""
import asyncio, os, sys, json
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/cts_carry_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

SAVE = {'version': 2, 'xp': 300, 'flights': 3, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done',
        'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'best': {},
        'achievements': ['first'], 'stats': {'assisted': 1, 'stories': 1, 'routes': ['tyo']}}
ACH_TITLE = '冬旅收運達人'
WC = {'best': '辦理登機箱機邊托運（提醒取出行動電源）', 'merge': '請他把羽絨衣先穿上、小袋合併成兩件', 'pass': '直接放行上機'}
BIG_BEST = '依航空公司規定，協助辦理登機門託運'
BIG_VIOL = '旅客保證行李塞得進上方置物櫃，先讓他帶上去'
DUTY_BEST = '引導併入隨身袋或辦機邊託運'

async def new_page(b, w, h, save):
    mob = h <= 430
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + FILE + '?speed=1.001')
    await pg.evaluate("""(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", save)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    return ctx, pg, errs

async def open_cts(b):
    ctx, pg, errs = await new_page(b, 1280, 720, SAVE)
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    await pg.locator('.fb-row:has-text("札幌")').first.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && __fmb.pax.some(p => p.state === "counter")', timeout=10000)
    await pg.evaluate("() => { __fmb.globals.forEach(x => { x.fired = true; }); }")
    return ctx, pg, errs

HANDLED = "() => __fmb.ctsCarryHandled"

async def to_counter(pg, pid):
    """把指定旅客排到櫃檯（其他人回隊伍），組別改成第 1 組，等他上櫃檯"""
    await pg.evaluate("""(id) => { const g = __fmb; const p = g.pax.find(x => x.id === id); p.group = 1;
      const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; cur.line = undefined; }
      g.order.set(p.id, Math.min(...g.order.values()) - 1); }""", pid)
    try: await pg.wait_for_function('(id) => { const p = __fmb.pax.find(x => x.id === id); return p && p.state === "counter"; }', arg=pid, timeout=8000)
    except Exception:
        print('診斷：旅客沒有上櫃檯', await pg.evaluate("(id) => { const g = __fmb; return { id, modal: g.modal && (g.modal.kind || g.modal.ev), ended: g.ended, t: g.t, total: g.total, pax: g.pax.map(p => [p.id, p.state, p.featured || '', p.status, g.order.get(p.id)]) }; }", pid))
        raise
    await pg.wait_for_timeout(300)

async def choose(pg, label):
    await pg.locator(f'.evcard2 .ev2-opt:has-text("{label}")').click()
    await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
    await pg.locator('.evcard2 button:has-text("繼續")').click()  # 結果在按「繼續」時套用
    await pg.wait_for_function("() => !document.querySelector('.evcard2 .ev2-result')", timeout=4000)
    await pg.wait_for_timeout(200)

async def newbie_event(pg, label, rand=None):
    """冬旅新手：上櫃檯 → 與旅客對話 → 事件卡 → 選項（rand：固定 Math.random，用於直接放行是否退回）"""
    pid = await pg.evaluate("() => __fmb.pax.find(x => x.featured === 'winter_newbie').id")
    await to_counter(pg, pid)
    await pg.locator('button:has-text("與旅客對話")').click()
    await pg.wait_for_selector('.evcard2.talk', timeout=4000)
    await pg.locator('.evcard2.talk .ev2-opt:has-text("我先幫您確認登機證和手提件數")').click()
    await pg.wait_for_timeout(120)
    await pg.locator('.evcard2.talk button:has-text("繼續")').click()
    await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
    if rand is not None: await pg.evaluate("(r) => { window.__rnd = Math.random; Math.random = () => r; }", rand)
    await choose(pg, label)
    if rand is not None: await pg.evaluate("() => { Math.random = window.__rnd; }")
    return pid

async def scan_event(pg, pid, label):
    """被退回的冬旅新手或指定事件的一般旅客：上櫃檯 → 掃描 → 事件卡 → 選項"""
    await to_counter(pg, pid)
    await pg.locator('button:has-text("掃描")').first.click()
    await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
    await choose(pg, label)

async def other_event(pg, issue, label):
    """挑一位還沒登機、不是故事旅客的旅客，設定事件後走實際流程"""
    pid = await pg.evaluate("""(issue) => { const g = __fmb; const p = g.pax.find(x => !x.featured && !x.boarded && (x.state === 'queue' || x.state === 'counter') && !x.scanned && !x.used);
      p.issue = issue; p.status = 'pending'; p.used = true; p.talked = true; return p.id; }""", issue)  # 對話不在本測試範圍：標記已對話，直接掃描開事件卡
    await scan_event(pg, pid, label)
    # 問題解決後直接確認登機（違規選項＝督導攔下，旅客留在櫃檯，改由後面的結束流程處理）
    await pg.evaluate("(id) => { const p = __fmb.pax.find(x => x.id === id); p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; }", pid)

async def finish(pg, ot_sec=None):
    """結束本班：冬旅新手與其他旅客都標記為已登機、未到旅客不需處理，倒數歸零。
    ot_sec：留一位在隊伍裡讓倒數歸零時進入延長登機，再把遊戲時間推進 ot_sec 遊戲秒後處理完"""
    await pg.evaluate("""(ot) => { const g = __fmb; let kept = false;
      g.pax.forEach((p) => { if (ot && !kept && (p.state === 'queue' || p.state === 'counter')) { kept = true; return; }
        p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; p.bounceAt = undefined; });
      g.late.forEach((p) => { p.contacted = false; p.validDenial = true; });
      g.globals.forEach(x => { x.fired = true; }); g.t = g.total; }""", ot_sec is not None)
    if ot_sec is not None:
        await pg.wait_for_function('() => !!__fmb.ot', timeout=6000)
        # 延長登機秒數＝邏輯時鐘差（overtime.ts overtimeSec：min(t, cap) − start，計分 delayPenalty 直接用這個秒數），
        # 直接設定 g.t，不依賴機器速度或固定等待
        await pg.evaluate("(s) => { const g = __fmb; g.t = g.ot.start + s; }", ot_sec)
        await pg.evaluate("""() => { __fmb.pax.forEach((p) => { if (p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') {
          p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; } }); }""")
    for _ in range(40):
        if await pg.evaluate('() => !!window.__fmb_result'): break
        rep = pg.locator('button:has-text("通報")')
        if await rep.count() and await rep.first.is_enabled():
            try: await rep.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(250)
    r = await pg.evaluate("""() => { const r = window.__fmb_result; if (!r) return null; const s = r.stories.find(x => x.id === 'winter_newbie');
      return { dest: r.dest.id, newAch: r.newAch, handled: r.ctsCarryHandled, violations: r.violations, delayPenalty: r.delayPenalty ?? 0,
        overtimeEntered: !!r.overtimeEntered, overtimeSec: r.overtimeSec ?? null, story: s ? s.good : null }; }""")
    sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1') || '{}').achievements || []")
    shown = True
    try:
        await pg.locator('.rw-ach-label').or_(pg.get_by_text('這班沒有新成就')).first.wait_for(timeout=8000)
        await pg.wait_for_timeout(600)
    except Exception: shown = False
    body = await pg.locator('.screen').first.inner_text() if await pg.locator('.screen').count() else ''
    return r, sv, body, shown

async def scenario(b, tag, expect, steps, ot_sec=None, exp_story=None, exp_handled=None):
    ctx, pg, errs = await open_cts(b)
    trail = []
    for st in steps:
        await st(pg); trail.append(await pg.evaluate(HANDLED))
    r, sv, body, shown = await finish(pg, ot_sec)
    await pg.screenshot(path=OUT + f'result_{tag}.png')
    check(f'[{tag}] 班次結束並取得結算（札幌）', r is not None and r['dest'] == 'cts', r)
    if r:
        if exp_handled is not None: check(f'[{tag}] 結算 ctsCarryHandled = {exp_handled}', r['handled'] == exp_handled, r)
        if exp_story is not None: check(f'[{tag}] 今日故事冬旅新手記為{"妥善處理" if exp_story else "處理不當"}', r['story'] is exp_story, r)
        check(f'[{tag}] {"解鎖" if expect else "不解鎖"}【{ACH_TITLE}】（結算 newAch）', ('cts_carry' in r['newAch']) == expect, r)
        check(f'[{tag}] 存檔{"有" if expect else "沒有"} cts_carry，原有成就保留', ('cts_carry' in sv) == expect and 'first' in sv, sv)
        check(f'[{tag}] 結算畫面已顯示成就列', shown and '新成就' in body)
        check(f'[{tag}] 結算畫面{"顯示" if expect else "不顯示"}「{ACH_TITLE}」', (ACH_TITLE in body) == expect)
    check(f'[{tag}] 無程式錯誤', not errs, errs)
    await ctx.close()
    return r, trail

async def ach_screen(b, w, h, save, tag):
    ctx, pg, errs = await new_page(b, w, h, save)
    await pg.locator('button:has-text("我的地勤")').click(); await pg.wait_for_timeout(200)
    await pg.locator('button:has-text("成就")').click(); await pg.wait_for_timeout(250)
    card = pg.locator(f'.screen :text("{ACH_TITLE}")').first
    await card.scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
    info = await pg.evaluate("""(t) => { const el = [...document.querySelectorAll('.screen *')].find(e => e.children.length === 0 && e.textContent.trim() === t);
      if (!el) return null; let row = el; for (let i = 0; i < 5 && row && !row.querySelector('img'); i++) row = row.parentElement;
      const img = row && row.querySelector('img'); const r = el.getBoundingClientRect();
      return { text: row ? row.textContent : '', off: !!img && img.classList.contains('star-off'), src: img ? img.getAttribute('src') : '',
        badge: !!row && !!row.querySelector('.uc-icon-badge'), visible: r.width > 0 && r.top >= 0 && r.bottom <= innerHeight,
        loaded: !!img && img.complete && img.naturalWidth === 128 && img.naturalHeight === 128,
        // 對照：【飛遍七條航線】的徽章（badge_world_7）；冬旅收運達人要是不同的專屬徽章
        sameAsW7: (() => { const w = [...document.querySelectorAll('.screen *')].find(e => e.children.length === 0 && e.textContent.trim() === '飛遍七條航線');
          let rr = w; for (let i = 0; i < 5 && rr && !rr.querySelector('img'); i++) rr = rr.parentElement; const wi = rr && rr.querySelector('img');
          return !!img && !!wi && img.getAttribute('src') === wi.getAttribute('src'); })() }; }""", ACH_TITLE)
    await pg.screenshot(path=OUT + f'achievements_{tag}_{w}x{h}.png')
    await ctx.close()
    return info, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ---- A. 直接放行 → 被退回 → 機邊托運 ＋ 2 件 → 解鎖 ----
        async def a_pass(pg): await newbie_event(pg, WC['pass'], rand=0.1)  # 0.1 → 必退回
        async def a_bounce(pg):
            # 退回時間由遊戲內 g.t 決定：把時間推到退回時刻，等遊戲迴圈實際退回（不用固定等待）
            await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.t = Math.max(g.t, p.bounceAt - 0.02); }")
            await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').bounced", timeout=4000)
        async def a_rehandle(pg):
            pid = await pg.evaluate("() => __fmb.pax.find(x => x.featured === 'winter_newbie').id")
            await scan_event(pg, pid, WC['best'])
        async def big_best(pg): await other_event(pg, 'bigBag', BIG_BEST)
        async def duty_best(pg): await other_event(pg, 'dutyFree', DUTY_BEST)
        async def big_viol(pg):
            # 違規選項（stay，督導攔下）：只選違規，不在這一步解決；記錄這一步之後的統計
            pid = await pg.evaluate("""() => { const g = __fmb; const p = g.pax.find(x => !x.featured && !x.boarded && (x.state === 'queue' || x.state === 'counter') && !x.scanned && !x.used);
              p.issue = 'bigBag'; p.status = 'pending'; p.used = true; p.talked = true; window.__violPid = p.id; return p.id; }""")
            await scan_event(pg, pid, BIG_VIOL)
        async def viol_then_best(pg):
            # 同一位旅客被攔下後，事件卡仍在／重開 → 改選最佳解（這一次成功處理計入）
            if not await pg.locator('.evcard2 .ev2-opt').count():
                await pg.locator('button:has-text("掃描")').first.click()
                await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
            await choose(pg, BIG_BEST)
        r, trail = await scenario(b, 'A_pass_bounce_rehandle', True, [a_pass, a_bounce, a_rehandle, big_best, duty_best], exp_story=False, exp_handled=3)
        check('[A] 第 89 行：直接放行選完 ctsCarryHandled 仍為 0；被退回仍為 0', trail[:2] == [0, 0], trail)
        check('[A] 第 127 行：被退回後選機邊托運 → 計入（1），之後行李超規、免稅品各 +1', trail[2:] == [1, 2, 3], trail)

        # ---- B. 直接放行（不退回）＋ 2 件 → 2 次 → 不解鎖 ----
        async def b_pass(pg): await newbie_event(pg, WC['pass'], rand=0.9)  # 0.9 → 不退回
        r, trail = await scenario(b, 'B_pass_only_2', False, [b_pass, big_best, duty_best], exp_story=False, exp_handled=2)
        check('[B] 直接放行不計入：0 → 1 → 2', trail == [0, 1, 2], trail)

        # ---- C. 合併 ＋ 2 件 ＋ 1 件違規 → 3 次、違規 1 → 不解鎖 ----
        async def c_merge(pg): await newbie_event(pg, WC['merge'])
        r, trail = await scenario(b, 'C_violation', False, [c_merge, big_best, duty_best, big_viol, viol_then_best], exp_story=True, exp_handled=4)
        check('[C] 違規選項不計入（3 → 3），之後改選最佳解計入（4）；違規 1 次 → 4 次仍不解鎖', trail == [1, 2, 3, 3, 4] and r is not None and r['violations'] == 1, {'trail': trail, 'r': r})

        # ---- D. 3 次＋延長登機 8 遊戲秒（超過 5 秒寬限）→ 延誤扣分 → 不解鎖 ----
        async def d_best(pg): await newbie_event(pg, WC['best'])
        r, _ = await scenario(b, 'D_delay_penalty', False, [d_best, big_best, duty_best], ot_sec=8, exp_story=True, exp_handled=3)
        check('[D] 進入延長登機且 delayPenalty > 0、零違規', r is not None and r['overtimeEntered'] and r['delayPenalty'] > 0 and r['violations'] == 0, r)

        # ---- E. 3 次＋延長登機 3 遊戲秒（寬限 5 秒內）→ 無扣分 → 解鎖 ----
        r, _ = await scenario(b, 'E_overtime_in_grace', True, [d_best, big_best, duty_best], ot_sec=3, exp_story=True, exp_handled=3)
        check('[E] 進入延長登機但 delayPenalty 0（不要求沒進延長登機）', r is not None and r['overtimeEntered'] and r['delayPenalty'] == 0, r)

        # ---- 成就畫面 ----
        old = {k: v for k, v in SAVE.items() if k not in ('achievements', 'stats')}
        got = {**SAVE, 'achievements': ['first', 'cts_carry']}
        for w, h in [(568, 320), (844, 390), (1280, 720)]:
            info, errs = await ach_screen(b, w, h, old, 'old')
            check(f'{w}x{h} 舊存檔成就畫面顯示「{ACH_TITLE}」未解鎖（灰階專屬徽章 128×128 已載入、說明含札幌）', bool(info) and info['off'] and info['badge'] and info['loaded'] and not info['sameAsW7'] and '札幌' in info['text'], {k: v for k, v in (info or {}).items() if k != 'src'})
            check(f'{w}x{h} 舊存檔無程式錯誤', not errs, errs)
            info, errs = await ach_screen(b, w, h, got, 'got')
            check(f'{w}x{h} 已解鎖：亮色專屬徽章 badge_cts_carry（已載入、與飛遍七條航線徽章不同）、捲到可見', bool(info) and not info['off'] and info['badge'] and info['loaded'] and not info['sameAsW7'] and info['visible'], {k: v for k, v in (info or {}).items() if k != 'src'})
            check(f'{w}x{h} 已解鎖存檔無程式錯誤', not errs, errs)
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    sys.exit(1 if F else 0)

asyncio.run(main())
