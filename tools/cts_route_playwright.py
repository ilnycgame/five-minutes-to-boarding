#!/usr/bin/env python3
"""札幌 CTS 航線（第二批新航線 PR 1＋7 條里程碑）瀏覽器情境測試
用法：npm run build && python tools/cts_route_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。
1. 札幌遊戲畫面（568×320、667×375、844×390、1280×720）：從選航班進入札幌（Lv.1），航班資訊 FM 126／札幌、倒數 4:00、14 位旅客、
   白天場景用專屬背景 bg_gate_cts、不另外調色（12/31 札幌美術；底圖與前景遮罩圖層同一張、圖已載入）、沒有娃娃車／輪椅旅客。
   版面：一般時段（櫃檯旅客說長台詞）與最後登機期間，量旅客泡泡、廣播泡泡、HUD 卡、最後登機卡片、「還有 N 位」、掃描槍、地勤：
   - 旅客泡泡、廣播泡泡不碰 HUD 卡、任務小標籤、最後登機卡片、掃描槍；HUD 卡彼此不重疊。
   - 已知例外（Iris 決定先不修）：568×320「已登機」卡壓到最後登機卡片上緣約 1.2 px，容許 ≤ 1.5 px 並列出。
   - 「還有 N 位旅客排隊中」（.q-more，場景標籤，不是 HUD）：main 上的曼谷在 667×375／844×390 用最長台詞時就會被旅客泡泡蓋到
     （與航線無關的既有狀況，本 PR 不修），所以只做對照：札幌不可比曼谷多。
   同樣流程也跑曼谷 BKK（同為 Lv.1 的既有航線）當對照，札幌不可多出曼谷沒有的重疊。
2. 札幌常見事件卡（行李超規 bigBag、免稅品 dutyFree）在 568×320：每個選項（必要時在卡片內捲動）完整在畫面內、點得到、不重疊，版面與曼谷同一張卡相同。
3. 實際打完一班札幌（1280×720）：
   A. 已飛過其他 6 條、這班是第 7 條 → 解鎖【飛遍七條航線】world_7，結算顯示；原有成就保留。
   B. 只飛過其他 5 條 → 這班後共 6 條，不解鎖 world_7。
   C. 其他 6 條都 3 星：本班 3 星 ⇔ 解鎖【跨洲全制霸・7 條】transcontinental_master_7。
   D. 7 條都已 3 星（存檔已符合）→ 下一班結算補發 transcontinental_master_7。
4. 成就畫面（568×320、844×390、1280×720）：舊存檔（已解鎖 world／transcontinental_master）兩個新成就顯示為未解鎖（灰階）專屬徽章、
   排在各自 5 條階之後、捲動後完整可見；已解鎖存檔顯示亮色專屬徽章（12/31 札幌美術 badge_world_7／badge_global_master_7）；舊成就仍為已解鎖。
為了讓班次快點結束，測試會把場內其他旅客標記為已登機、把時間推到停止登機（只動測試用的 window.__fmb）。
"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/cts_route_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
# 12/31 札幌美術：單檔建置把 PNG 內嵌成 data URL，直接和 repo 內的 bg_gate_cts 比對
import base64
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'bg_gate_cts.png'), 'rb') as _f:
    BG_CTS_TAIL = ('data:image/png;base64,' + base64.b64encode(_f.read()).decode())[-40:]
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

# 12/31（PR #95 之後）：回訪玩家，已看過手機精簡最後登機小卡片的首次自動展開（fcChipHint）。沒有這個標記時，最後登機開始後約 3 秒卡片自動展開，
# 量到的是展開中的卡片（蓋住櫃檯旅客泡泡），不是本檔要驗的收合版面；首次展開本身在 fc_chip_first_hint_playwright.py 測。
BASE = {'version': 2, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'fcChipHint': 'done'}
LV1 = {**BASE, 'xp': 300, 'flights': 4, 'best': {'tyo': 2, 'sel': 2, 'hkg': 2, 'bkk': 2}, 'achievements': ['first'],
       'stats': {'assisted': 0, 'stories': 0, 'routes': ['tyo', 'sel', 'hkg', 'bkk'], 'lostPassHelped': 0}}
OTHERS6 = ['tyo', 'sel', 'hkg', 'bkk', 'par', 'nyc']
CITY = {'cts': '札幌', 'bkk': '曼谷'}

async def pass_checkin(pg):
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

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

async def start_route(pg, rid):
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200)
    row = pg.locator(f'.fb-row:has-text("{CITY[rid]}")').first
    await row.scroll_into_view_if_needed(); await row.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && window.__fmb.pax && window.__fmb.pax.some(p => p.state === "counter")', timeout=8000)
    # 不讓航班事件（改登機門等）在量測中途跳出
    await pg.evaluate("() => { window.__fmb.globals.forEach((x) => { x.fired = true; }); }")

GEOM = """() => {
  const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const R = (e) => { const r = e.getBoundingClientRect(); return { x1: r.left, y1: r.top, x2: r.right, y2: r.bottom }; };
  const items = [];
  const add = (sel, name) => document.querySelectorAll(sel).forEach((e, i) => { if (vis(e)) items.push({ name: name + (i ? '#' + i : ''), kind: name, r: R(e), txt: e.textContent.trim().slice(0, 12), el: e }); });
  add('.hud2 .hcard', 'hud'); add('.hud2 .ms-chip', 'ms-chip'); add('.bubble2', 'bubble'); add('.dlg', 'dlg'); add('.fc-card', 'final-call');
  add('.q-more', 'q-more'); add('.scanner3', 'scanner'); add('.staff3', 'staff');
  const ov = [];
  const pairs = { bubble: ['hud', 'ms-chip', 'final-call', 'scanner', 'q-more', 'dlg'], dlg: ['hud', 'ms-chip', 'final-call', 'scanner', 'q-more'], hud: ['hud', 'ms-chip', 'final-call'] };
  for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
    if (i === j) continue; const a = items[i], c = items[j];
    if (!(pairs[a.kind] || []).includes(c.kind)) continue; if (a.kind === c.kind && j < i) continue;
    if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
    const dx = Math.min(a.r.x2, c.r.x2) - Math.max(a.r.x1, c.r.x1), dy = Math.min(a.r.y2, c.r.y2) - Math.max(a.r.y1, c.r.y1);
    if (dx > 0.5 && dy > 0.5) ov.push({ a: a.name, at: a.txt, b: c.name, bt: c.txt, depth: +Math.min(dx, dy).toFixed(1) });
  }
  const f = R(document.querySelector('.frame'));
  const out = items.filter((x) => ['hud', 'bubble', 'dlg', 'final-call', 'ms-chip'].includes(x.kind) && (x.r.x1 < f.x1 - 1 || x.r.y1 < f.y1 - 1 || x.r.x2 > f.x2 + 1 || x.r.y2 > f.y2 + 1)).map((x) => x.name);
  return { kinds: [...new Set(items.map((x) => x.kind))], ov, out, tiny: !!document.querySelector('.frame.tiny') };
}"""

def known_ok(o, tiny):
    """已知、Iris 決定先不修：568×320「已登機」卡（.hcard.small）壓到最後登機卡片上緣約 1.2 px"""
    return tiny and {o['a'].split('#')[0], o['b'].split('#')[0]} == {'hud', 'final-call'} and ('已登機' in o['at'] or '已登機' in o['bt']) and o['depth'] <= 1.5

async def layout_run(b, w, h, rid):
    """回傳 (一般時段 geom, 最後登機 geom, 資訊, errs)"""
    save = LV1
    ctx, pg, errs = await new_page(b, w, h, save)
    await start_route(pg, rid)
    info = await pg.evaluate("""() => { const g = window.__fmb; const fr = document.querySelector('.hud2 .hflight'); const gm = document.querySelector('.game2');
      const bg = document.querySelector('.game2 .bg-img'); const all = [...g.pax, ...g.late];
      return { dest: gm && (gm.className.match(/route-(\\w+)/) || [])[1], cls: gm ? gm.className : '', flight: fr ? fr.textContent : '', timer: (document.querySelector('.hcard.timer') || {}).textContent || '',
        nPax: g.pax.length, strollers: all.filter((p) => p.stroller).length, wheel: all.filter((p) => p.issue === 'wheelchair' || p.need === 'wheelchair').length,
        filter: bg ? getComputedStyle(bg).filter : '', bgSrc: bg ? (bg.getAttribute('src') || '').slice(-40) : '',
        fgSrc: (() => { const f = document.querySelector('.game2 .bg-img.bg-fg'); return f ? (f.getAttribute('src') || '').slice(-40) : ''; })(),
        bgOk: !!bg && bg.complete && bg.naturalWidth === 751 && bg.naturalHeight === 256 }; }""")
    # 一般時段：櫃檯旅客說札幌可能出現的最長中文台詞（觀光客的免稅品台詞，PAX_SAY.pax_vacation.dutyFree）
    await pg.evaluate("""() => { const g = window.__fmb; const cp = g.pax.find((p) => p.state === 'counter');
      cp.line = '剛在免稅店買了兩大袋零食和化妝品，可以直接帶上機嗎？'; }""")
    await pg.wait_for_timeout(2200)  # 等櫃檯旅客走到櫃檯（走路動畫 1.15 秒）再量
    g1 = await pg.evaluate(GEOM)
    await pg.screenshot(path=OUT + f'game_{rid}_{w}x{h}.png')
    # 最後登機：推到 62%（自動最後登機廣播 60%）
    await pg.evaluate("() => { const g = window.__fmb; g.t = g.total * 0.62; }")
    try: await pg.wait_for_selector('.fc-card', timeout=4000)
    except Exception: pass
    await pg.wait_for_timeout(700)
    await pg.evaluate("""() => { const g = window.__fmb; const cp = g.pax.find((p) => p.state === 'counter');
      if (cp) cp.line = 'Sorry, my phone screen is broken... 這樣可以嗎？'; }""")
    await pg.wait_for_timeout(1500)
    g2 = await pg.evaluate(GEOM)
    await pg.screenshot(path=OUT + f'game_{rid}_{w}x{h}_finalcall.png')
    await ctx.close()
    return g1, g2, info, errs

async def event_card(b, w, h, rid, issue):
    """回傳事件卡量測：每個選項捲到後是否完整在畫面內、點得到；選項互不重疊；卡片在畫面內"""
    ctx, pg, errs = await new_page(b, w, h, LV1)
    await start_route(pg, rid)
    await pg.evaluate("""(iss) => { const g = window.__fmb; const cp = g.pax.find((p) => p.state === 'counter');
      cp.issue = iss; cp.origIssue = iss; cp.need = null; cp.featured = undefined; cp.talked = true; cp.scanned = false; cp.group = 1; }""", issue)
    await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("掃描登機證")').click()
    await pg.wait_for_selector('.evcard2 .ev2-title', timeout=6000); await pg.wait_for_timeout(250)
    await pg.screenshot(path=OUT + f'event_{issue}_{rid}_{w}x{h}.png')
    m = await pg.evaluate("""() => { const f = document.querySelector('.frame').getBoundingClientRect(); const c = document.querySelector('.evcard2');
      const cr = c.getBoundingClientRect(); const opts = [...c.querySelectorAll('.ev2-opt')];
      const inF = (r) => r.left >= f.left - 1 && r.top >= f.top - 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1;
      const hit = (e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && e.contains(t); };
      const scrollers = [c, ...c.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 2 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY));
      const ov = []; const rs = opts.map((o) => o.getBoundingClientRect());
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].top < rs[j].bottom - 0.5 && rs[j].top < rs[i].bottom - 0.5 && rs[i].left < rs[j].right - 0.5 && rs[j].left < rs[i].right - 0.5) ov.push([i, j]);
      const firstView = opts.map((o) => inF(o.getBoundingClientRect()) && hit(o));
      const reach = opts.map((o) => { o.scrollIntoView({ block: 'nearest' }); return inF(o.getBoundingClientRect()) && hit(o); });
      scrollers.forEach((e) => { e.scrollTop = 0; });
      return { title: c.querySelector('.ev2-title').textContent, n: opts.length, cardIn: inF(cr), firstView, reach, scroll: scrollers.length, ov }; }""")
    await pg.locator('.evcard2 .ev2-opt').first.click(); await pg.wait_for_timeout(200)
    await ctx.close()
    return m, errs

async def play_cts(b, save, tag):
    ctx, pg, errs = await new_page(b, 1280, 720, save)
    await start_route(pg, 'cts')
    await pg.wait_for_timeout(300)
    await pg.evaluate("""() => { const g = window.__fmb;
      g.pax.forEach((p) => { p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; });
      g.late.forEach((p) => { p.contacted = false; p.validDenial = true; });
      g.globals.forEach((x) => { x.fired = true; }); g.t = g.total; }""")
    for _ in range(40):
        if await pg.evaluate('() => !!window.__fmb_result'): break
        rep = pg.locator('button:has-text("通報")')
        if await rep.count() and await rep.first.is_enabled():
            try: await rep.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(250)
    r = await pg.evaluate("() => { const r = window.__fmb_result; return r ? { dest: r.dest.id, stars: r.stars, newAch: r.newAch } : null; }")
    shown = True
    try:
        await pg.locator('.rw-ach-label').or_(pg.get_by_text('這班沒有新成就')).first.wait_for(timeout=8000); await pg.wait_for_timeout(500)
    except Exception: shown = False
    body = await pg.locator('.screen').first.inner_text() if await pg.locator('.screen').count() else ''
    sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1') || '{}')")
    await pg.screenshot(path=OUT + f'result_{tag}.png')
    await ctx.close()
    return r, sv, body, shown, errs

ACH_INFO = """(titles) => { const cards = [...document.querySelectorAll('.ucard2')]; const names = cards.map((c) => (c.querySelector('.uc-name') || {}).textContent);
  const sc = (() => { let e = cards[0]; while (e && e !== document.body) { const cs = getComputedStyle(e); if (['auto', 'scroll'].includes(cs.overflowY) && e.scrollHeight > e.clientHeight + 1) return e; e = e.parentElement; } return null; })();
  const f = document.querySelector('.frame').getBoundingClientRect();
  return { names, total: cards.length, items: titles.map((t) => { const c = cards[names.indexOf(t)]; if (!c) return null; c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect(); const v = sc ? sc.getBoundingClientRect() : f; const img = c.querySelector('img');
    const nm = c.querySelector('.uc-name'), ds = c.querySelector('.uc-now');
    const clip = [nm, ds].some((e) => e && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1));
    const t2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { t, desc: ds ? ds.textContent : '', off: !!img && img.classList.contains('star-off'), star: !!img && !c.querySelector('.uc-icon-badge'), src: img ? img.getAttribute('src') : '', loaded: !!img && img.complete && img.naturalWidth === 128,
      inView: r.top >= v.top - 1 && r.bottom <= v.bottom + 1 && r.top >= f.top - 1 && r.bottom <= f.bottom + 1 && r.left >= f.left - 1 && r.right <= f.right + 1,
      clip, top: !!t2 && c.contains(t2), locked: c.classList.contains('locked-ach') }; }) }; }"""

async def ach_screen(b, w, h, save, tag):
    ctx, pg, errs = await new_page(b, w, h, save)
    await pg.locator('button:has-text("我的地勤")').click(); await pg.wait_for_timeout(200)
    await pg.locator('button:has-text("成就")').click(); await pg.wait_for_timeout(250)
    info = await pg.evaluate(ACH_INFO, ['飛遍五條航線', '飛遍七條航線', '跨洲全制霸', '跨洲全制霸・7 條'])
    await pg.wait_for_timeout(150)
    await pg.screenshot(path=OUT + f'achievements_{tag}_{w}x{h}.png')
    await ctx.close()
    return info, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        # ---- 1. 遊戲畫面與版面（札幌，曼谷對照） ----
        for w, h in [(568, 320), (667, 375), (844, 390), (1280, 720)]:
            res = {}
            for rid in ['cts', 'bkk']:
                res[rid] = await layout_run(b, w, h, rid)
            g1, g2, info, errs = res['cts']
            check(f'{w}x{h} 札幌：進入札幌航班（.game2.route-cts.scene-s_day）', info['dest'] == 'cts' and 'route-cts' in info['cls'] and 'scene-s_day' in info['cls'], info)
            check(f'{w}x{h} 札幌：航班資訊顯示 FM 126、臺北 ✈ 札幌', 'FM 126' in info['flight'] and '札幌' in info['flight'], info['flight'])
            check(f'{w}x{h} 札幌：倒數從 4:00 開始（3:5x～4:00）', any(s in info['timer'] for s in ['4:00', '3:59', '3:58', '3:57', '3:56', '3:55']), info['timer'])
            check(f'{w}x{h} 札幌：隊伍 14 位旅客、沒有娃娃車與輪椅旅客', info['nPax'] == 14 and info['strollers'] == 0 and info['wheel'] == 0, info)
            check(f'{w}x{h} 札幌：白天場景不再套暫定冷色調色（專屬背景，不重複調色）', info['filter'] == 'none', info['filter'])
            check(f'{w}x{h} 札幌：白天用專屬背景 bg_gate_cts（751×256 已載入，前景遮罩圖層同一張；與曼谷的通用背景不同）', info['bgOk'] and info['bgSrc'] == BG_CTS_TAIL and info['fgSrc'] == BG_CTS_TAIL and info['bgSrc'] != res['bkk'][2]['bgSrc'], [info['bgSrc'], info['fgSrc'], res['bkk'][2]['bgSrc']])
            for phase, gc, gb in [('一般時段', g1, res['bkk'][0]), ('最後登機', g2, res['bkk'][1])]:
                bad = [o for o in gc['ov'] if not known_ok(o, gc['tiny']) and 'q-more' not in (o['a'] + o['b'])]
                known = [o for o in gc['ov'] if known_ok(o, gc['tiny'])]
                check(f'{w}x{h} 札幌{phase}：旅客泡泡出現', 'bubble' in gc['kinds'], gc['kinds'])
                if phase == '最後登機': check(f'{w}x{h} 札幌{phase}：最後登機卡片出現', 'final-call' in gc['kinds'], gc['kinds'])
                check(f'{w}x{h} 札幌{phase}：泡泡／廣播與 HUD、任務小標籤、最後登機卡片、掃描槍之間沒有重疊；HUD 卡彼此不重疊（已知例外除外）', not bad, gc['ov'])
                check(f'{w}x{h} 札幌{phase}：HUD、泡泡、最後登機卡片都在畫面內', not gc['out'], gc['out'])
                bkk_bad = [o for o in gb['ov'] if not known_ok(o, gb['tiny'])]
                qm = lambda g: max([o['depth'] for o in g['ov'] if 'q-more' in (o['a'] + o['b'])] or [0])
                check(f'{w}x{h} 札幌{phase}：與「還有 N 位」的重疊不比曼谷多（既有狀況，只對照）', qm(gc) <= qm(gb) + 0.5, {'cts': qm(gc), 'bkk': qm(gb)})
                new = [o for o in gc['ov'] if not any(o['a'].split('#')[0] == x['a'].split('#')[0] and o['b'].split('#')[0] == x['b'].split('#')[0] for x in gb['ov'])]
                check(f'{w}x{h} 札幌{phase}：沒有比曼谷（對照）多出的重疊', not [o for o in new if not known_ok(o, gc['tiny'])], {'cts': gc['ov'], 'bkk': gb['ov']})
                if known or [o for o in gb['ov'] if known_ok(o, gb['tiny'])]:
                    print(f'  註：{w}x{h} {phase} 已知「已登機」卡與最後登機卡片重疊（不修）：札幌 {[o["depth"] for o in known]} px、曼谷 {[o["depth"] for o in gb["ov"] if known_ok(o, gb["tiny"])]} px')
                if bkk_bad: print(f'  註：{w}x{h} 曼谷{phase}（對照）重疊：{bkk_bad}')
            check(f'{w}x{h} 札幌：沒有程式錯誤', not errs, errs)
            check(f'{w}x{h} 曼谷（對照）：沒有程式錯誤', not res['bkk'][3], res['bkk'][3])
        # ---- 2. 事件卡（568×320）：札幌權重最高的行李超規、免稅品；同一張卡在曼谷當對照（卡片版面與航線無關，應完全相同） ----
        for issue, title in [('bigBag', '隨身行李超出限制'), ('dutyFree', '最後一刻的免稅品加購')]:
            mc, ec = await event_card(b, 568, 320, 'cts', issue)
            mb, eb = await event_card(b, 568, 320, 'bkk', issue)
            check(f'568x320 札幌事件卡「{title}」：標題正確、至少 3 個選項、卡片在畫面內、選項不重疊', title in mc['title'] and mc['n'] >= 3 and mc['cardIn'] and not mc['ov'], mc)
            check(f'568x320 札幌事件卡「{title}」：每個選項（必要時在卡片內捲動）都完整在畫面內、點得到', all(mc['reach']), mc)
            check(f'568x320 札幌事件卡「{title}」：版面與曼谷同一張卡相同（選項數、首屏可見、卡片捲動）', (mc['n'], mc['firstView'], mc['scroll']) == (mb['n'], mb['firstView'], mb['scroll']), {'cts': mc, 'bkk': mb})
            check(f'568x320 札幌事件卡「{title}」：選完沒有程式錯誤', not ec and not eb, ec + eb)
        # ---- 3. 實際打完一班札幌：7 條里程碑 ----
        old_ach = ['first', 'world_3', 'world', 'transcontinental_master']
        sA = {**BASE, 'xp': 99999, 'flights': 30, 'best': {k: 2 for k in OTHERS6}, 'achievements': old_ach,
              'stats': {'assisted': 0, 'stories': 0, 'routes': OTHERS6, 'lostPassHelped': 0}}
        r, sv, body, shown, errs = await play_cts(b, sA, 'A_world7')
        check('[A] 已飛過其他 6 條：班次結束、結算為札幌', bool(r) and r['dest'] == 'cts', r)
        if r:
            check('[A] 解鎖【飛遍七條航線】world_7，結算畫面顯示', 'world_7' in r['newAch'] and shown and '飛遍七條航線' in body, {'r': r, 'shown': shown})
            check('[A] 存檔寫入 world_7、stats.routes 7 條，原有成就保留', 'world_7' in sv['achievements'] and all(a in sv['achievements'] for a in old_ach) and len(set(sv['stats']['routes'])) == 7, sv.get('achievements'))
            check('[A] 其他 6 條只有 2 星 → 不解鎖跨洲全制霸・7 條', 'transcontinental_master_7' not in r['newAch'], r)
        check('[A] 沒有程式錯誤', not errs, errs)
        sB = {**sA, 'stats': {**sA['stats'], 'routes': ['tyo', 'sel', 'hkg', 'bkk', 'par']}, 'best': {k: 2 for k in ['tyo', 'sel', 'hkg', 'bkk', 'par']}}
        r, sv, body, shown, errs = await play_cts(b, sB, 'B_six')
        check('[B] 只飛過其他 5 條：這班後 6 條，不解鎖 world_7', bool(r) and 'world_7' not in r['newAch'] and 'world_7' not in sv['achievements'] and len(set(sv['stats']['routes'])) == 6, r)
        check('[B] 結算畫面不顯示「飛遍七條航線」', shown and '飛遍七條航線' not in body)
        sC = {**sA, 'best': {k: 3 for k in OTHERS6}, 'achievements': old_ach + ['world_7']}
        r, sv, body, shown, errs = await play_cts(b, sC, 'C_tm7')
        check('[C] 其他 6 條 3 星：本班 3 星 ⇔ 解鎖跨洲全制霸・7 條', bool(r) and (('transcontinental_master_7' in r['newAch']) == (r['stars'] == 3)), r)
        if r: print(f'  註：[C] 本班 {r["stars"]} 星，newAch={r["newAch"]}')
        check('[C] world_7 已解鎖不重複發、原有成就保留', bool(r) and 'world_7' not in r['newAch'] and all(a in sv['achievements'] for a in old_ach + ['world_7']), sv.get('achievements'))
        sD = {**sA, 'best': {**{k: 3 for k in OTHERS6}, 'cts': 3}, 'achievements': old_ach + ['world_7']}
        r, sv, body, shown, errs = await play_cts(b, sD, 'D_tm7_ready')
        check('[D] 7 條都已 3 星：結算補發跨洲全制霸・7 條並顯示', bool(r) and 'transcontinental_master_7' in r['newAch'] and shown and '跨洲全制霸・7 條' in body, r)
        check('[D] 存檔寫入 transcontinental_master_7，transcontinental_master 仍在', 'transcontinental_master_7' in sv['achievements'] and 'transcontinental_master' in sv['achievements'], sv.get('achievements'))
        check('[B–D] 沒有程式錯誤', not errs, errs)
        # ---- 4. 成就畫面 ----
        old = {**LV1, 'achievements': ['first', 'world_3', 'world', 'transcontinental_master']}
        got = {**old, 'achievements': old['achievements'] + ['world_7', 'transcontinental_master_7']}
        for w, h in [(568, 320), (844, 390), (1280, 720)]:
            info, errs = await ach_screen(b, w, h, old, 'old')
            it = {x['t']: x for x in info['items'] if x}
            n = info['names']
            check(f'{w}x{h} 成就畫面：飛遍七條航線排在飛遍五條航線之後、跨洲全制霸・7 條排在跨洲全制霸之後',
                  '飛遍七條航線' in n and n.index('飛遍七條航線') == n.index('飛遍五條航線') + 1 and '跨洲全制霸・7 條' in n and n.index('跨洲全制霸・7 條') == n.index('跨洲全制霸') + 1, n)
            check(f'{w}x{h} 舊存檔：兩個新成就顯示未解鎖（灰階）專屬徽章（128×128 已載入、與 5 條階徽章不同），說明為 7 條不同航線',
                  all(t in it and it[t]['off'] and not it[t]['star'] and it[t]['loaded'] and it[t]['locked'] for t in ['飛遍七條航線', '跨洲全制霸・7 條'])
                  and it['飛遍七條航線']['src'] != it['飛遍五條航線']['src'] and it['跨洲全制霸・7 條']['src'] != it['跨洲全制霸']['src']
                  and it['飛遍七條航線']['desc'] == '在 7 條不同航線各至少完成一班' and it['跨洲全制霸・7 條']['desc'] == '在 7 條不同航線拿過 3 星', it)
            check(f'{w}x{h} 舊存檔：飛遍五條航線、跨洲全制霸仍為已解鎖', all(t in it and not it[t]['off'] and not it[t]['locked'] for t in ['飛遍五條航線', '跨洲全制霸']), it)
            check(f'{w}x{h} 捲到兩個新成就：卡片完整可見、文字沒有裁切、沒被擋住', all(t in it and it[t]['inView'] and not it[t]['clip'] and it[t]['top'] for t in ['飛遍七條航線', '跨洲全制霸・7 條']), it)
            check(f'{w}x{h} 舊存檔成就畫面沒有程式錯誤', not errs, errs)
            info, errs = await ach_screen(b, w, h, got, 'got')
            it = {x['t']: x for x in info['items'] if x}
            check(f'{w}x{h} 已解鎖存檔：兩個新成就顯示亮色專屬徽章', all(t in it and not it[t]['off'] and not it[t]['star'] and it[t]['loaded'] and not it[t]['locked'] for t in ['飛遍七條航線', '跨洲全制霸・7 條']), it)
            check(f'{w}x{h} 已解鎖存檔沒有程式錯誤', not errs, errs)
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    sys.exit(1 if F else 0)

asyncio.run(main())
