#!/usr/bin/env python3
"""香港 HKG 成就【轉機不掉棒】（hkg_transfer，第二批新航線 PR 3）瀏覽器情境測試
用法：npx vite build && python tools/hkg_transfer_achievement_playwright.py dist/index.html <截圖資料夾>
- 實際開一班香港（Lv.1、香港 0 班 → 商務哥必出），走事件卡後結束本班，讀 window.__fmb_result 與存檔：
  A. 督導優先通道、沒進延長登機 → 解鎖，結算畫面顯示「轉機不掉棒」、存檔寫入 hkg_transfer
  B. 現場核對、沒進延長登機 → 解鎖
  C. 「安撫，請他照常排隊」 → 不解鎖（transferRushQueued=1、故事記為處理不當）
  D. 督導優先通道，但進入延長登機 → 不解鎖
- 成就畫面：舊存檔（沒有 hkg_transfer）正常載入、顯示灰階未解鎖徽章；已解鎖存檔顯示亮色專屬徽章 badge_hkg_transfer（568×320、844×390、1280×720）。
為了讓班次快點結束，測試會在選完事件卡後把場內其他旅客標記為已處理、把時間推到停止登機（只動測試用的 window.__fmb）。
截圖只寫到指定資料夾（請放 repo 外），不要 commit。
"""
import asyncio, os, sys, json
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/workspace/fmbt-hkg-pr3-shots').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
P = F = 0
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

SAVE = {'version': 2, 'xp': 300, 'flights': 3, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done',
        'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'best': {},
        'achievements': ['first'], 'stats': {'assisted': 1, 'stories': 1, 'routes': ['tyo']}}
LABEL = {'priority': '請督導引導走優先通道分流登機', 'verify': '現場核對第二段登機證與轉機時間後放行', 'queue': '安撫，請他照常排隊'}
ACH_TITLE = '轉機不掉棒'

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

async def play(b, choice, overtime):
    ctx, pg, errs = await new_page(b, 1280, 720, SAVE)
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(250)
    await pg.locator('.fb-row:has-text("香港")').first.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && window.__fmb.pax && window.__fmb.pax.some(p => p.state === "counter")', timeout=8000)
    # 商務哥排到最前面（同 transfer_rush_playwright.py）
    await pg.evaluate("""() => { const g = window.__fmb; const p = g.pax.find(x => x.featured === 'transfer_rush');
      g.globals.forEach(x => { x.fired = true; });
      const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; cur.line = undefined; }
      g.order.set(p.id, -999); }""")
    await pg.wait_for_function('() => { const p = window.__fmb.pax.find(x => x.featured === "transfer_rush"); return p && p.state === "counter"; }', timeout=6000)
    await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("與旅客對話")').click()
    await pg.wait_for_selector('.evcard2.talk', timeout=4000)
    await pg.locator('.evcard2.talk .ev2-opt:has-text("我先幫您確認兩段登機證與轉機時間")').click()
    await pg.wait_for_timeout(120)
    await pg.locator('.evcard2.talk button:has-text("繼續")').click()
    await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
    await pg.wait_for_timeout(200)
    await pg.locator(f'.evcard2 .ev2-opt:has-text("{LABEL[choice]}")').click()
    await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
    await pg.locator('.evcard2 button:has-text("繼續")').click()
    await pg.wait_for_timeout(200)
    # 現場核對：商務哥回到櫃檯後直接掃描登機
    if choice == 'verify':
        await pg.evaluate("""() => { const g = window.__fmb; const p = g.pax.find(x => x.featured === 'transfer_rush');
          if (p.returnAt !== undefined) p.returnAt = g.t; const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; }
          g.order.set(p.id, -9999); }""")
        await pg.wait_for_function('() => { const p = window.__fmb.pax.find(x => x.featured === "transfer_rush"); return p && p.state === "counter"; }', timeout=8000)
        await pg.wait_for_timeout(200)
        # 已核對（resolved）→ 按「確認登機」（他排在第 2～3 組，為了不用等組別開放，測試把他改成第 1 組）
        await pg.evaluate("() => { window.__fmb.pax.find(x => x.featured === 'transfer_rush').group = 1; }")
        await pg.locator('button:has-text("確認登機")').first.click()
        await pg.wait_for_function('() => !!window.__fmb.pax.find(x => x.featured === "transfer_rush").boarded', timeout=6000)
    # 結束本班：其他旅客都標記為已登機（「請他照常排隊」的商務哥之後也照常登機，確認登機了也不算妥善處理）；
    # 未到／叫不來的旅客標記為不需處理，避免出現關艙面板；D 情境留一位在隊伍裡讓倒數歸零時進入延長登機
    await pg.evaluate("""(ot) => { const g = window.__fmb; let kept = false;
      g.pax.forEach((p) => { if (p.featured === 'transfer_rush' && (p.boarded || !p.transferSnub)) return;
        if (ot && !kept && (p.state === 'queue' || p.state === 'counter')) { kept = true; return; }
        p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; });
      g.late.forEach((p) => { p.contacted = false; p.validDenial = true; });
      g.globals.forEach(x => { x.fired = true; });
      g.t = g.total; }""", overtime)
    if overtime:
        await pg.wait_for_function('() => !!window.__fmb.ot', timeout=6000)
        await pg.wait_for_timeout(400)
        await pg.evaluate("""() => { const g = window.__fmb; g.pax.forEach((p) => {
          if (p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') { p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; } }); }""")
    # 有關艙面板時（香港若有），按下通報關艙
    for _ in range(40):
        if await pg.evaluate('() => !!window.__fmb_result'): break
        rep = pg.locator('button:has-text("通報")')
        if await rep.count() and await rep.first.is_enabled():
            try: await rep.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(250)
    r = await pg.evaluate("""() => { const r = window.__fmb_result; if (!r) return null; const tr = r.stories.find(s => s.id === 'transfer_rush');
      return { dest: r.dest.id, newAch: r.newAch, handled: r.transferRushHandled, queued: r.transferRushQueued, overtimeEntered: !!r.overtimeEntered,
        overtimeSec: r.overtimeSec ?? null, story: tr ? tr.good : null, storyIds: r.stories.map(s => s.id) }; }""")
    if r is None:
        print('診斷：班次未結束', await pg.evaluate("""() => { const g = window.__fmb; return { t: g.t, total: g.total, ended: g.ended, ot: !!g.ot, gc: !!g.gateClose, modal: g.modal && g.modal.kind,
          pend: g.pax.filter(p => ['queue','counter','waiting'].includes(p.state)).map(p => [p.state, p.featured||'', !!p.boarded, p.returnAt ?? null]), late: g.late.map(p => [p.state, p.contacted, p.spawnAt]) }; }"""))
    sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1') || '{}').achievements || []")
    # 等結算畫面的「新成就」列（或「這班沒有新成就」）出現，再讀畫面文字，避免負向檢查在畫面還沒出來時誤判通過
    shown = True
    try:
        await pg.locator('.rw-ach-label').or_(pg.get_by_text('這班沒有新成就')).first.wait_for(timeout=8000)
        await pg.wait_for_timeout(600)
    except Exception: shown = False
    body = await pg.locator('.screen').first.inner_text() if await pg.locator('.screen').count() else ''
    r = { **r, 'resultShown': shown and ('新成就' in body) } if r else r
    await pg.screenshot(path=OUT + f'result_{choice}{"_overtime" if overtime else ""}.png')
    await ctx.close()
    return r, sv, body, errs

async def ach_screen(b, w, h, save, tag):
    ctx, pg, errs = await new_page(b, w, h, save)
    await pg.locator('button:has-text("我的地勤")').click(); await pg.wait_for_timeout(200)
    await pg.locator('button:has-text("成就")').click(); await pg.wait_for_timeout(250)
    card = pg.locator(f'.screen :text("{ACH_TITLE}")').first
    await card.scroll_into_view_if_needed(); await pg.wait_for_timeout(150)
    info = await pg.evaluate("""(t) => { const el = [...document.querySelectorAll('.screen *')].find(e => e.children.length === 0 && e.textContent.trim() === t);
      if (!el) return null; let row = el; for (let i = 0; i < 5 && row && !row.querySelector('img'); i++) row = row.parentElement;
      const img = row && row.querySelector('img'); const all = [...document.querySelectorAll('.screen *')].filter(e => e.children.length === 0).map(e => e.textContent.trim());
      const ti = all.indexOf(t), tm = all.indexOf('跨洲全制霸');
      return { text: row ? row.textContent : '', off: !!img && img.classList.contains('star-off'), src: img ? img.getAttribute('src').slice(0, 40) : '',
        badge: !!row && !!row.querySelector('.uc-icon-badge'), before: ti >= 0 && tm > ti }; }""", ACH_TITLE)
    await pg.screenshot(path=OUT + f'achievements_{tag}_{w}x{h}.png')
    await ctx.close()
    return info, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        # ---- 1. 實際打一班香港 ----
        for choice, ot, expect in [('priority', False, True), ('verify', False, True), ('queue', False, False), ('priority', True, False)]:
            tag = f'{LABEL[choice]}{"＋延長登機" if ot else ""}'
            r, sv, body, errs = await play(b, choice, ot)
            check(f'[{tag}] 班次結束並取得結算', r is not None and r['dest'] == 'hkg', r)
            if not r: continue
            check(f'[{tag}] 今日故事回顧帶 id，含 transfer_rush', 'transfer_rush' in r['storyIds'], r)
            if choice == 'queue':
                check(f'[{tag}] queued=1、handled=0、故事記為處理不當', r['queued'] == 1 and r['handled'] == 0 and r['story'] is False, r)
            else:
                check(f'[{tag}] handled=1、queued=0、故事記為妥善處理', r['handled'] == 1 and r['queued'] == 0 and r['story'] is True, r)
            check(f'[{tag}] 延長登機狀態符合情境', r['overtimeEntered'] == ot and (bool(r['overtimeSec']) == ot), r)
            check(f'[{tag}] {"解鎖" if expect else "不解鎖"}【轉機不掉棒】（結算 newAch）', ('hkg_transfer' in r['newAch']) == expect, r)
            check(f'[{tag}] 存檔{"有" if expect else "沒有"} hkg_transfer，原有成就保留', ('hkg_transfer' in sv) == expect and 'first' in sv, sv)
            check(f'[{tag}] 結算畫面已顯示成就列', r['resultShown'], r)
            check(f'[{tag}] 結算畫面{"顯示" if expect else "不顯示"}「{ACH_TITLE}」', (ACH_TITLE in body) == expect)
            check(f'[{tag}] 無程式錯誤', not errs, errs)
        # ---- 2. 成就畫面：舊存檔（未解鎖）／已解鎖 ----
        old = {k: v for k, v in SAVE.items() if k not in ('achievements', 'stats')}
        got = {**SAVE, 'achievements': ['first', 'hkg_transfer']}
        for w, h in [(568, 320), (844, 390), (1280, 720)]:
            info, errs = await ach_screen(b, w, h, old, 'old')
            check(f'{w}x{h} 舊存檔（沒有 achievements／stats）成就畫面正常、顯示「{ACH_TITLE}」未解鎖徽章（灰階）', bool(info) and info['off'] and info['badge'] and '香港（HKG）' in info['text'], info)
            check(f'{w}x{h} 「{ACH_TITLE}」排在「跨洲全制霸」之前', bool(info) and info['before'], info)
            check(f'{w}x{h} 舊存檔無程式錯誤', not errs, errs)
            info, errs = await ach_screen(b, w, h, got, 'got')
            check(f'{w}x{h} 已解鎖：亮色專屬徽章 badge_hkg_transfer', bool(info) and not info['off'] and info['badge'], info)
            check(f'{w}x{h} 已解鎖存檔無程式錯誤', not errs, errs)
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    sys.exit(1 if F else 0)

asyncio.run(main())
