#!/usr/bin/env python3
"""札幌 CTS「第一次去北海道的冬旅新手」（winterCarry，第二批新航線 PR 2）瀏覽器情境測試
用法：npm run build && python tools/cts_winter_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。
存檔為 Lv.1、札幌 0 班 → 冬旅新手必出；把他移到櫃檯，走「與旅客對話 → 掃描 → 事件卡」的實際流程。
1. 事件卡（568×320、667×375、740×360、844×390、932×430、1280×720）：台詞＋耐心、登機證、三個選項不用捲動就看得到、
   選項不重疊、點得到、文字不裁切；第一個選項（最長）不換成三行；圖示為專屬 ev_winterCarry、頭像與櫃檯立繪為 pax_cts_winter（12/31 札幌美術）。
2. 直接放行 → 先算登機（已登機人數＋1）；退回時間落在 10～16 遊戲秒（固定亂數驗證）；時間到時被空服員從空橋口退回：
   已登機人數減回、回到隊伍（櫃檯旅客之後）、其他旅客順序與櫃檯旅客不變、滿意度 −8、退回泡泡、紀錄；
   之後輪到他時保留退回泡泡、再掃描事件卡重開；選機邊托運 → 問題解決，winterPassed 仍為 true（不清除）；只退回一次；
   結束本班 → 今日故事記為處理不當，結算資料與畫面顯示既有的處理不當結局文案（不是成功文案）。
2b. 對照：從未直接放行、直接選機邊托運 → 結束本班，今日故事記為妥善處理、顯示成功結局文案（維持原樣）。
3. 退回泡泡版面（手機橫向 568×320、667×375、740×360、844×390、932×430，含模擬安全區；一般時段與最後登機期間；字寬 +2%）：
   - 在隊伍裡（櫃檯有人、櫃檯旅客沒台詞時才顯示，畫面同時只有一個旅客泡泡）與在櫃檯兩種位置都量；
   - 泡泡本體與尾巴不碰「還有 N 位排隊」、旅客頭上的 ★（所有故事旅客）、掃描槍、最後登機卡片／細長條、頂部資訊列、地勤；
     不和其他旅客泡泡重疊；每個字的墨跡在泡泡圓角框內、不被遮住；尾巴指向他的頭。量測方法沿用 tools/playtest_hkg_layout_playwright.py 的 GEOM_HKG。
   - 已知 568×320「已登機」卡壓到最後登機卡片上緣約 1.2 px 是既有問題（不修）：HUD 卡彼此的重疊不在本檔量測範圍，本檔只確認退回泡泡不新增重疊。
5. 櫃檯開場泡泡（縮短版，pax-cts-open）：手機橫向各尺寸（含安全區）＋1280×720，一般時段／最後登機／字寬 +2%，量法同 3。
6. 退回當下的提示（真實情境：直接放行後下一位上櫃檯且正在說話，不清除台詞；568×320、844×390、1280×720，一般時段與最後登機）：
   櫃檯 LED 立刻顯示靜態提示（整句在 LED 框內、不裁切、字 ≥ 10 px，約 3 秒後仍在）；非極小螢幕退回泡泡暫時優先（只一個泡泡、不碰任何元素），之後櫃檯泡泡恢復；表情保持焦急；處理後恢復。
7. LED 提示與換組／最後登機公告同一幀發生（568×320）：提示不被蓋掉、公告在提示結束後照跑；減少動態也顯示；字寬 +2% 仍在框內。
4. 退回落在延長登機期間：仍會退回、延長登機繼續；已進入關艙流程（關門核對面板）後到期：不再退回、人數不變。
"""
import ast, asyncio, json, os, re, sys
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/cts_winter_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
# 12/31 札幌美術：單檔建置把 PNG 內嵌成 data URL，直接和 repo 內的素材比對（確認不是借用的 ev_bigBag／觀光客立繪）
import base64
_ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets')
def _durl(name):
    with open(os.path.join(_ASSETS, name), 'rb') as f: return 'data:image/png;base64,' + base64.b64encode(f.read()).decode()
EV_WINTER_URL, PAX_WINTER_URL = _durl('ev_winterCarry.png'), _durl('pax_cts_winter.png')
THROTTLE = float(os.environ.get('FMB_CPU_THROTTLE', '1') or 1)
SHOT_DELAY = float(os.environ.get('FMB_SHOT_DELAY_MS', '0') or 0) / 1000  # 穩定性驗證：每張截圖後多等幾 ms（模擬截圖較慢的機器）
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

# 沿用香港試玩修正的精確量測（GEOM_HKG、clearance、hkg_problems、clip_problems、inter、inside），只換成量「指定旅客」的泡泡
_HKG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'playtest_hkg_layout_playwright.py')
_tree = ast.parse(open(_HKG, encoding='utf-8').read())
_ns = {}
for node in _tree.body:
    if (isinstance(node, ast.Assign) and any(getattr(t, 'id', '') == 'GEOM_HKG' for t in node.targets)) or \
       (isinstance(node, ast.FunctionDef) and node.name in ('clearance', 'hkg_problems', 'clip_problems', 'inter', 'inside')):
        exec(compile(ast.Module(body=[node], type_ignores=[]), _HKG, 'exec'), _ns)
GEOM = _ns['GEOM_HKG'].replace("const a = q('.pax2.active');", "const a = q('.pax2[data-meas]');")
assert GEOM != _ns['GEOM_HKG']
hkg_problems, inter = _ns['hkg_problems'], _ns['inter']

# 12/31（PR #95 之後）：回訪玩家，已看過手機精簡最後登機小卡片的首次自動展開（fcChipHint）。沒有這個標記時，最後登機開始後約 3 秒卡片自動展開，
# 量到的是展開中的卡片（蓋住泡泡），不是本檔要驗的收合版面；首次展開本身在 fc_chip_first_hint_playwright.py 測。
SAVE = {'version': 2, 'xp': 300, 'flights': 3, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done',
        'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'best': {}, 'fcChipHint': 'done'}
TITLE = '手提塞爆的冬旅新手'
LABELS = ['辦理登機箱機邊托運（提醒取出行動電源）', '請他把羽絨衣先穿上、小袋合併成兩件', '直接放行上機']
OPEN = '大件雪具我已經在櫃檯托運了，但羽絨衣、毛帽加上免稅店伴手禮一塞變三袋⋯登機箱真的不能直接帶上去嗎？'
BOUNCE = '置物櫃滿了，空服員請我回來。'
OPEN_SHORT = '大件托運了，手提還是有三袋⋯登機箱能直接帶上機嗎？'  # 櫃檯開場泡泡（Iris 核准的縮短版）
HKG_URGE = '還沒輪到我嗎？我真的會趕不上轉機！'
MOBILE = [(568, 320, None), (667, 375, None), (740, 360, None), (844, 390, None), (844, 390, (47, 47, 21)), (932, 430, None), (932, 430, (59, 59, 21))]

LAYOUT = """() => {
  const f = document.querySelector('.frame').getBoundingClientRect();
  const card = document.querySelector('.evcard2'); if (!card) return null;
  const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const inside = (r) => r.w > 0 && r.h > 0 && r.l >= f.left - 1 && r.r <= f.right + 1 && r.t >= f.top - 1 && r.b <= f.bottom + 1 && r.b <= innerHeight + 1 && r.r <= innerWidth + 1;
  const parts = ['.ev2-title', '.ev2-desc', '.ev2-say', '.ev2-opts', '.ev2-icon img', '.ev2-pax img'];
  const items = {}; for (const s of parts) { const e = card.querySelector(s); items[s] = e ? { ...R(e), inside: inside(R(e)) } : null; }
  // 耐心與登機證：卡片內的耐心條／登機證區塊（存在就要完整可見）
  const extra = [...card.querySelectorAll('[class*="patience"], [class*="pass"], .bpass, .ev2-bp')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ cls: e.className, ...R(e), inside: inside(R(e)) }));
  const cr = R(card);
  const opts = [...card.querySelectorAll('.ev2-opt')].map((b) => {
    const r = R(b); const hit = document.elementFromPoint(r.l + r.w / 2, r.t + r.h / 2);
    const lab = b.querySelector('b'); const ls = getComputedStyle(lab); const lh = parseFloat(ls.lineHeight) || parseFloat(ls.fontSize) * 1.3;
    const txt = b.querySelector('.ev-otext');
    return { label: lab.textContent, lines: Math.round(lab.getBoundingClientRect().height / (lh * (lab.getBoundingClientRect().height / lab.offsetHeight || 1))), ...r,
      inside: inside(r) && r.t >= cr.t - 1 && r.b <= cr.b + 1, hit: !!hit && b.contains(hit),
      textClip: txt ? (txt.scrollWidth > txt.clientWidth + 1 || txt.scrollHeight > txt.clientHeight + 1) : false };
  });
  let overlap = false;
  for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
    const a = opts[i], b = opts[j];
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) overlap = true;
  }
  const needScroll = card.scrollHeight > card.clientHeight + 1 || [...card.querySelectorAll('*')].some((e) => { const s = getComputedStyle(e).overflowY; return (s === 'auto' || s === 'scroll') && e.scrollHeight > e.clientHeight + 1; });
  const icon = card.querySelector('.ev2-icon img');
  const face = card.querySelector('.ev2-pax img'), stand = document.querySelector('.pax2.active .pax2-img');
  return { card: { ...cr, inside: inside(cr) }, items, extra, opts, overlap, needScroll, iconSrc: icon ? icon.getAttribute('src') : null,
    iconOk: !!icon && icon.complete && icon.naturalWidth > 0,
    faceSrc: face ? face.getAttribute('src') : null, faceOk: !!face && face.complete && face.naturalWidth > 0,
    standSrc: stand ? stand.getAttribute('src') : null, standOk: !!stand && stand.complete && stand.naturalWidth > 0, docOX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
}"""

async def open_cts(b, w, h, safe=None):
    mob = h <= 500
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, device_scale_factor=2)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    if THROTTLE > 1:  # 穩定性驗證：FMB_CPU_THROTTLE=4 → 用 CDP 把頁面 CPU 降速 4 倍（模擬較慢的機器）
        cdp = await ctx.new_cdp_session(pg); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': THROTTLE})
    await pg.goto('file://' + FILE + '?speed=1.001')
    await pg.evaluate("""(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", SAVE)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    await pg.locator('.fb-row:has-text("札幌")').first.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && __fmb.pax.some(p => p.state === "counter")', timeout=10000)
    await pg.evaluate("(r) => { window.__safe = r; }", list(safe) if safe else [0, 0, 0])
    if safe:
        await pg.evaluate("""([l, r, bt]) => { const f = document.querySelector('.frame'); const s = f.getBoundingClientRect().height / f.offsetHeight;
          f.style.setProperty('--safe-l', l / s + 'px'); f.style.setProperty('--safe-r', r / s + 'px'); f.style.setProperty('--safe-b', bt / s + 'px'); }""", list(safe))
    return ctx, pg, errs

async def snap(pg, **kw):
    await pg.screenshot(**kw)
    if SHOT_DELAY: await asyncio.sleep(SHOT_DELAY)

async def bring_newbie(pg):
    info = await pg.evaluate("""() => { const g = __fmb; const w = g.pax.filter(p => p.featured === 'winter_newbie');
      if (w.length !== 1) return { n: w.length }; const p = w[0];
      g.globals.forEach(x => { x.fired = true; });
      const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; cur.line = undefined; }
      p.name = 'Choi Woojin';  // 觀光客立繪名字裡最長的一個（事件卡描述與台詞都帶名字，用最長的量版面）
      g.order.set(p.id, -999); return { n: 1, issue: p.issue, patience: Math.round(p.patience), sprite: p.sprite }; }""")
    await pg.wait_for_function('() => { const p = __fmb.pax.find(x => x.featured === "winter_newbie"); return p && p.state === "counter"; }', timeout=6000)
    await pg.wait_for_timeout(1500)
    return info

async def open_event(pg):
    await pg.locator('button:has-text("與旅客對話")').click()
    await pg.wait_for_selector('.evcard2.talk', timeout=4000)
    talk = await pg.locator('.evcard2.talk .talk-bubble p').inner_text()
    await pg.locator('.evcard2.talk .ev2-opt:has-text("我先幫您確認登機證和手提件數")').click()
    await pg.wait_for_timeout(120)
    await pg.locator('.evcard2.talk button:has-text("繼續")').click()
    await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
    await pg.wait_for_timeout(250)
    return talk

STATE = """() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie');
  const q = g.pax.filter(x => x.state === 'queue' || x.state === 'counter').sort((a, b) => g.order.get(a.id) - g.order.get(b.id));
  return { t: g.t, rpg: g.rpg, total: g.total, state: p.state, status: p.status, boarded: !!p.boarded, issue: p.issue, bounceAt: p.bounceAt ?? null,
    bounced: !!p.bounced, passed: !!p.winterPassed, sat: p.sat, line: p.line || '', scanned: !!p.scanned,
    boardedN: g.pax.filter(x => x.boarded).length, queue: q.map(x => x.id), counter: (g.pax.find(x => x.state === 'counter') || {}).id ?? null,
    id: p.id, log: g.log.slice(-3), modal: g.modal ? g.modal.ev : null, ended: g.ended, closing: !!g.gateClose, ot: !!g.ot }; }"""

async def choose(pg, label):
    await pg.locator(f'.evcard2 .ev2-opt:has-text("{label}")').click()
    await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
    res = await pg.locator('.evcard2 .ev2-result').inner_text()
    await pg.locator('.evcard2 button:has-text("繼續")').click()
    await pg.wait_for_timeout(200)
    return res

async def pass_newbie(pg, rand=0.1):
    """直接放行（固定亂數：0.1 → 必退回、延遲 10＋0.1×6＝10.6 遊戲秒）"""
    await pg.evaluate("(r) => { window.__rnd = Math.random; Math.random = () => r; }", rand)
    await pg.locator(f'.evcard2 .ev2-opt:has-text("{LABELS[2]}")').click()
    await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
    await pg.locator('.evcard2 button:has-text("繼續")').click()  # 結果在按「繼續」時套用（Game.tsx applyOutcome）
    await pg.evaluate("() => { Math.random = window.__rnd; }"); await pg.wait_for_timeout(200)

_PER = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'personas.ts'), encoding='utf-8').read()
_m = re.search(r"id: WINTER_CARRY\.ID, title: '([^']+)'[\s\S]*?goodEnd: '([^']+)', badEnd: '([^']+)'", _PER)
TITLE_STORY, GOOD_END, BAD_END = _m.group(1), _m.group(2), _m.group(3)

async def finish_flight(pg, shot):
    """冬旅新手已在櫃檯且問題已解決：按「確認登機」，其他旅客標記為已登機、未到旅客不需處理，倒數歸零結束本班；
    回傳結算資料中的冬旅新手故事與結算畫面上的故事列文字"""
    await pg.evaluate("() => { __fmb.pax.find(x => x.featured === 'winter_newbie').group = 1; }")
    await pg.locator('button:has-text("確認登機")').first.click()
    await pg.wait_for_function("() => !!__fmb.pax.find(x => x.featured === 'winter_newbie').boarded", timeout=6000)
    await pg.evaluate("""() => { const g = __fmb;
      g.pax.forEach((p) => { if (p.featured === 'winter_newbie') return; p.state = 'boarded'; p.boarded = true; p.returnAt = undefined; p.denyAt = undefined; });
      g.late.forEach((p) => { p.contacted = false; p.validDenial = true; });
      g.globals.forEach(x => { x.fired = true; }); g.t = g.total; }""")
    for _ in range(40):
        if await pg.evaluate('() => !!window.__fmb_result'): break
        rep = pg.locator('button:has-text("通報")')
        if await rep.count() and await rep.first.is_enabled():
            try: await rep.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(250)
    r = await pg.evaluate("""() => { const r = window.__fmb_result; if (!r) return null; const s = r.stories.find(x => x.id === 'winter_newbie');
      return s ? { good: s.good, text: s.text } : { good: null, text: null }; }""")
    rows = []
    try:
        await pg.locator('.rc-row.story').first.wait_for(state='attached', timeout=8000)
        rows = await pg.evaluate("() => [...document.querySelectorAll('.rc-row.story')].map(e => ({ cls: e.className, text: e.textContent }))")
        # 截圖用：展開「本班特殊事件回顧」並捲到冬旅新手那列（只為了截圖，判定用上面的 DOM 文字）
        await pg.evaluate("() => { document.querySelectorAll('details').forEach(d => { if (d.querySelector('.rc-row.story')) d.open = true; }); }")
        row = pg.locator('.rc-row.story', has_text=TITLE_STORY).first
        await row.wait_for(state='visible', timeout=8000); await row.scroll_into_view_if_needed(); await pg.wait_for_timeout(1200)
    except Exception: pass
    await snap(pg, path=OUT + shot)
    return r, [x for x in rows if TITLE_STORY in x['text']]

async def trigger_bounce(pg):
    await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.t = Math.max(g.t, p.bounceAt - 0.02); }")
    await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').bounced", timeout=4000)
    await pg.wait_for_timeout(1800)  # 從空橋口走回隊伍的動畫結束再量

async def mark(pg, line=BOUNCE):
    """標記說指定台詞（預設退回台詞）的旅客元素，回傳畫面上的旅客泡泡數"""
    return await pg.evaluate("""(line) => { document.querySelectorAll('[data-meas]').forEach(e => e.removeAttribute('data-meas'));
      const bs = [...document.querySelectorAll('.pax2 .bubble2')]; const mine = bs.find(b => b.textContent === line);
      if (mine) mine.closest('.pax2').setAttribute('data-meas', '1'); return { n: bs.length, mine: !!mine, active: mine ? mine.closest('.pax2').classList.contains('active') : null }; }""", line)

MARK_JS = """() => { document.querySelectorAll('[data-meas]').forEach(e => e.removeAttribute('data-meas'));
  const bs = [...document.querySelectorAll('.pax2 .bubble2')]; const mine = bs.find(b => b.textContent === '%s');
  if (mine) mine.closest('.pax2').setAttribute('data-meas', '1'); return { n: bs.length, mine: !!mine, active: mine ? mine.closest('.pax2').classList.contains('active') : null }; }""" % BOUNCE

EXTRA = """() => { const me = document.querySelector('.pax2[data-meas] .bubble2'); if (!me) return null;
  const R = (e) => { const b = e.getBoundingClientRect(); return { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom }; };
  const others = [...document.querySelectorAll('.bubble2, .dlg')].filter(e => e !== me && e.getBoundingClientRect().width > 0).map(R);
  const stars = [...document.querySelectorAll('.pax2:not([data-meas]) .story-star')].filter(e => e.getBoundingClientRect().width > 0).map(R);
  return { me: R(me), others, stars }; }"""

ALERT = '被退回・請重查手提'
# LED 提示是否整句在 LED 框（.cled-screen 扣掉左右內距；垂直方向量字的 em 框）內、沒有被裁切、字夠大（≥ 10 CSS px）
LED_FIT = """() => { const a = document.querySelector('.counter-led.alert .cled-alert'); if (!a) return { shown: false, run: (document.querySelector('.counter-led .cled-run') || {}).textContent || null };
  const sc = a.closest('.cled-screen'); const r = a.getBoundingClientRect(), b = sc.getBoundingClientRect(); const cs = getComputedStyle(a);
  const range = document.createRange(); range.selectNodeContents(a); const t = range.getBoundingClientRect();
  const k = b.width / sc.offsetWidth; const pad = parseFloat(getComputedStyle(sc).paddingLeft) * k;
  return { shown: true, text: a.textContent, vis: cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.9 && cs.display !== 'none',
    // 垂直方向量字的 em 框（中文字形高度＝字級，置中於行框），不量行高撐出的行框
    inside: t.left >= b.left + pad - 1 && t.right <= b.right - pad + 1 && (t.top + t.bottom) / 2 - parseFloat(cs.fontSize) * k / 2 >= b.top - 1 && (t.top + t.bottom) / 2 + parseFloat(cs.fontSize) * k / 2 <= b.bottom + 1,
    gapL: t.left - b.left - pad, gapR: b.right - pad - t.right, fontPx: parseFloat(cs.fontSize) * k, overflow: sc.scrollWidth > sc.clientWidth + 1,
    run: !!document.querySelector('.counter-led .cled-run'),
    shot: { x: b.left - 4, y: b.top - 4, width: b.width + 8, height: b.height + 8 } }; }"""

def led_ok(m):
    return bool(m and m.get('shown') and m['text'] == ALERT and m['vis'] and m['inside'] and not m['overflow'] and m['fontPx'] >= 10 and not m['run'])

# 對時間敏感的檢查（LED 提示 4 秒 BOUNCE_ALERT_MS、退回泡泡優先 3.5 秒 BOUNCE_SAY_MS）都從「提示實際開始顯示」起算，
# 並在頁面內用計時器準時量：不經過 Playwright 往返、截圖或其他量測，所以機器快慢不影響量到的時間點。
# 觸發退回前先 arm_alert：MutationObserver 記下 .cled-alert 出現的 performance.now()（t0），再排好各取樣點（t0 + ms）。
# 計時器依到期時間先後執行：t0 + 3000 的取樣一定先於遊戲在 4 秒時清掉提示的計時器（後者排在 t0 之前、到期 ≥ t0 + 4000 之後才跑）。
# 另外記下提示開始後 LED 跑過的每一則跑馬燈（文字＋開始時間＋當時提示是否還在，A.runs），檢查排隊公告時不必趕在 2.5 秒跑馬燈期間內讀畫面。
ARM_ALERT = """(specs) => { const A = window.__alert = { t0: null, s: {}, runs: [] };
  const fns = specs.map(([k, ms, src]) => [k, ms, (0, eval)('(' + src + ')')]);
  let lastRun = null;
  const go = () => { if (A.t0 !== null) { const r = document.querySelector('.counter-led .cled-run');
      if (r && r !== lastRun) { lastRun = r; A.runs.push({ text: r.textContent, at: performance.now() - A.t0, alertOn: !!document.querySelector('.counter-led .cled-alert') }); } else if (!r) lastRun = null; return; }
    if (!document.querySelector('.counter-led.alert .cled-alert')) return;
    const t0 = A.t0 = performance.now();
    for (const [k, ms, fn] of fns) setTimeout(async () => { const at = performance.now() - t0; let v; try { v = await fn(); } catch (e) { v = { err: String(e) }; } A.s[k] = { at, v }; }, ms); };
  const mo = new MutationObserver(go); mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); go(); }"""

async def arm_alert(pg, specs):
    """specs: [(名稱, 提示開始後幾 ms, JS 函式字串)]"""
    await pg.evaluate(ARM_ALERT, [list(x) for x in specs])

async def alert_sample(pg, k):
    await pg.wait_for_function("(k) => window.__alert && window.__alert.s[k]", arg=k, timeout=20000)
    return await pg.evaluate("(k) => window.__alert.s[k]", k)

async def wait_alert_elapsed(pg, ms):
    """等到提示開始後至少 ms 毫秒（只當下限用：機器慢只會等更久）"""
    await pg.wait_for_function("(ms) => window.__alert && window.__alert.t0 !== null && performance.now() - window.__alert.t0 >= ms", arg=ms, timeout=20000)

def bubble_check(tag, m, ex, need_fc=False):
    probs, gaps = hkg_problems(m, need_fc=need_fc)
    if ex is None: probs.append('no-bubble')
    else:
        for o in ex['others']:
            if inter(ex['me'], o): probs.append('other-bubble')
        for s in ex['stars']:
            if inter(ex['me'], s): probs.append('other-star')
    return probs, gaps

async def bubble_suite(pg, tag, fn, where, line=BOUNCE, kind='退回泡泡', prefix='bounce'):
    m = await pg.evaluate(GEOM); ex = await pg.evaluate(EXTRA)
    pr, gp = bubble_check(tag, m, ex)
    check(f'{tag} {kind}（{where}・一般時段）不碰「還有 N 位」、★、頭、頂部資訊、掃描槍、地勤、其他泡泡，字不裁切', not pr, {'probs': pr, 'gaps': gp, 'B': m.get('B'), 'tail': m.get('tail'), 'head': m.get('head'), 'scanner': m.get('scanner'), 'staff': m.get('staff')})
    print(f'  INFO {tag} {where} 一般 {m.get("lines")} 行 間距 {json.dumps(gp, ensure_ascii=False)}')
    await snap(pg, path=f'{OUT}{prefix}_{fn}_{where}.png')
    await pg.evaluate("() => { __fmb.finalCalled = true; }"); await pg.wait_for_timeout(400)
    await mark(pg, line)
    m2 = await pg.evaluate(GEOM); ex2 = await pg.evaluate(EXTRA)
    pr2, gp2 = bubble_check(tag, m2, ex2, need_fc=True)
    check(f'{tag} {kind}（{where}・最後登機期間）不碰最後登機卡片／細長條與上述元素', not pr2, {'probs': pr2, 'gaps': gp2, 'fc': m2.get('fc'), 'B': m2.get('B')})
    print(f'  INFO {tag} {where} 最後登機 {m2.get("lines")} 行 間距 {json.dumps(gp2, ensure_ascii=False)}')
    await snap(pg, path=f'{OUT}{prefix}_{fn}_{where}_finalcall.png')
    await pg.evaluate("""() => { const st = document.createElement('style'); st.id = '__wide'; st.textContent = '.pax2 .bubble2 { letter-spacing: .02em; }'; document.head.appendChild(st); }""")
    await pg.wait_for_timeout(150)
    m3 = await pg.evaluate(GEOM); ex3 = await pg.evaluate(EXTRA)
    pr3, gp3 = bubble_check(tag, m3, ex3, need_fc=True)
    if m3.get('lines') != m2.get('lines'): pr3.append(f'lines {m2.get("lines")}->{m3.get("lines")}')
    check(f'{tag} {kind}（{where}・最後登機・字寬 +2%）行數不變、仍不碰任何元素、字不裁切', not pr3, {'probs': pr3, 'gaps': gp3})
    await pg.evaluate("() => { document.getElementById('__wide').remove(); __fmb.finalCalled = false; }"); await pg.wait_for_timeout(150)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        ONLY = os.environ.get('FMB_ONLY', '')  # FMB_ONLY=bubble：只跑退回泡泡版面
        # 1. 事件卡版面
        for w, h in [] if ONLY == 'bubble' else [(568, 320), (667, 375), (740, 360), (844, 390), (932, 430), (1280, 720)]:
            tag = f'{w}x{h}'
            ctx, pg, errs = await open_cts(b, w, h)
            info = await bring_newbie(pg)
            check(f'{tag} 札幌 Lv.1 第 1 班：冬旅新手必出 1 位、事件 winterCarry、耐心約 90、persona 觀光客（畫面立繪另測）',
                  info.get('n') == 1 and info['issue'] == 'winterCarry' and 80 <= info['patience'] <= 90 and info['sprite'] == 'v5_pax_tourist', info)
            talk = await open_event(pg)
            check(f'{tag} 先對話台詞是企劃原文', talk.strip('「」') == OPEN, talk)
            title = await pg.locator('.evcard2 .ev2-title').inner_text()
            labels = await pg.locator('.evcard2 .ev2-opt b').all_inner_texts()
            say = await pg.locator('.evcard2 .ev2-say').inner_text()
            check(f'{tag} 事件卡標題、台詞（企劃原文）、三個選項', title == TITLE and OPEN in say and sorted(labels) == sorted(LABELS), {'title': title, 'say': say, 'labels': labels})
            L = await pg.evaluate(LAYOUT)
            await snap(pg, path=f'{OUT}winter_event_{tag}.png')
            check(f'{tag} 事件卡整張在畫面內、不需捲動、無橫向捲軸', L['card']['inside'] and not L['needScroll'] and not L['docOX'], {'card': L['card'], 'needScroll': L['needScroll']})
            bad = {k: v for k, v in L['items'].items() if v is None or not v['inside']}
            bad_extra = [e for e in L['extra'] if not e['inside']]
            check(f'{tag} 標題、描述、台詞、選項區、圖示、立繪，以及耐心／登機證區塊都完整可見', not bad and not bad_extra, {'items': bad, 'extra': bad_extra})
            check(f'{tag} 事件圖示為專屬 ev_winterCarry（已載入、不是 ev_bigBag）', L['iconOk'] and L['iconSrc'] == EV_WINTER_URL, (L['iconSrc'] or '')[:60])
            check(f'{tag} 事件卡頭像與櫃檯立繪為 pax_cts_winter（已載入、不是觀光客）', L['faceOk'] and L['faceSrc'] == PAX_WINTER_URL and L['standOk'] and L['standSrc'] == PAX_WINTER_URL, {'face': (L['faceSrc'] or '')[:40], 'stand': (L['standSrc'] or '')[:40]})
            check(f'{tag} 三個選項完整、不重疊、點得到、文字不裁切', len(L['opts']) == 3 and not L['overlap'] and all(o['inside'] and o['hit'] and not o['textClip'] for o in L['opts']), L['opts'])
            first = next(o for o in L['opts'] if o['label'] == LABELS[0])
            check(f'{tag} 第一個選項（最長）不換成三行', first['lines'] <= 2, {'lines': first['lines'], 'h': first['h']})
            check(f'{tag} 無程式錯誤', not errs, errs)
            await ctx.close()

        # 1b. 櫃檯開場泡泡（縮短版）：手機橫向各尺寸（含安全區）＋桌面，一般時段／最後登機／字寬 +2%
        for (w, h, safe) in [] if ONLY == 'bubble' else MOBILE + [(1280, 720, None)]:
            tag = f'{w}x{h}' + ('（模擬安全區）' if safe else ''); fn = f'{w}x{h}' + ('_safe' if safe else '')
            ctx, pg, errs = await open_cts(b, w, h, safe)
            await bring_newbie(pg)
            # 從隊伍後方走到櫃檯的動畫結束再量（走路中泡泡尾巴還沒對到頭）
            await pg.wait_for_function("() => { const a = document.querySelector('.pax2.active'); return a && !a.classList.contains('walking'); }", timeout=8000)
            await pg.wait_for_timeout(400)
            mk = await mark(pg, OPEN_SHORT)
            check(f'{tag} 櫃檯開場泡泡是縮短版台詞、套用 pax-cts-open、畫面只有一個旅客泡泡', mk['mine'] and mk['active'] and mk['n'] == 1
                  and await pg.evaluate("() => !!document.querySelector('.pax2[data-meas].pax-cts-open')"), mk)
            if mk['mine']: await bubble_suite(pg, tag, fn, 'counter', OPEN_SHORT, '開場泡泡', 'open')
            check(f'{tag} 開場泡泡無程式錯誤', not errs, errs)
            await ctx.close()

        # 1c. 退回當下的提示（真實情境：直接放行後下一位上櫃檯、櫃檯旅客照常說話，不清除任何台詞）
        for (w, h) in [] if ONLY == 'bubble' else [(568, 320), (844, 390), (1280, 720)]:
            for fc in (False, True):
                tag = f'{w}x{h}' + ('・最後登機' if fc else '・一般時段'); fn = f'{w}x{h}' + ('_finalcall' if fc else '')
                ctx, pg, errs = await open_cts(b, w, h)
                await bring_newbie(pg); await open_event(pg); await pass_newbie(pg)
                await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000); await pg.wait_for_timeout(1500)
                if fc: await pg.evaluate("() => { __fmb.finalCalled = true; }"); await pg.wait_for_timeout(300)
                cl = await pg.evaluate("() => __fmb.pax.find(x => x.state === 'counter').line || ''")
                check(f'{tag} 前提：櫃檯另一位旅客正在說話', bool(cl), cl)
                # 取樣點都從提示實際開始顯示（t0）起算、在頁面內準時量（見 ARM_ALERT）：
                # 0.5 秒：LED 提示＋泡泡數；1.5 秒（走回隊伍的動畫結束、仍在 3.5 秒優先顯示時間內）：退回泡泡幾何；3 秒（已超過一般跑馬燈 2.5 秒）：LED 提示
                await arm_alert(pg, [('led', 500, LED_FIT), ('mk', 500, MARK_JS),
                                     ('geom', 1500, f'async () => {{ const mk = ({MARK_JS})(); return {{ mk, m: await ({GEOM})(), ex: ({EXTRA})() }}; }}'),
                                     ('led3', 3000, LED_FIT)])
                await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.t = Math.max(g.t, p.bounceAt - 0.02); }")
                await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').bounced", timeout=4000)
                sl = await alert_sample(pg, 'led'); led = sl['v']
                check(f'{tag} 退回當下櫃檯 LED 立刻顯示靜態提示「{ALERT}」，整句在 LED 框內、不裁切、字夠大', led_ok(led), led)
                await snap(pg, path=f'{OUT}bounce_prompt_{fn}.png')
                if led.get('shot'): await snap(pg, path=f'{OUT}bounce_prompt_{fn}_led.png', clip=led['shot'])
                mk = (await alert_sample(pg, 'mk'))['v']
                if w == 568:
                    check(f'{tag} 極小螢幕：不搶櫃檯泡泡（排隊位置放不下退回泡泡），畫面只有櫃檯旅客一個泡泡', mk['n'] == 1 and not mk['mine'], mk)
                else:
                    check(f'{tag} 退回泡泡暫時優先於正在說話的櫃檯旅客，畫面只有一個旅客泡泡', mk['mine'] and mk['n'] == 1 and not mk['active'], mk)
                    if mk['mine']:
                        sg = await alert_sample(pg, 'geom'); g = sg['v']
                        pr, gp = bubble_check(tag, g.get('m'), g.get('ex'), need_fc=fc) if 'err' not in g else ([g['err']], {})
                        check(f'{tag} 退回當下的泡泡不碰「還有 N 位」、★、掃描槍、最後登機卡片、頂部資訊列、其他泡泡，字不裁切', not pr, {'probs': pr, 'gaps': gp, 'at_ms': round(sg['at'])})
                s3 = await alert_sample(pg, 'led3')
                print(f'  INFO {tag} LED 提示開始後取樣：0.5 秒點實際 {sl["at"]:.0f} ms、3 秒點實際 {s3["at"]:.0f} ms')
                check(f'{tag} 約 3 秒後 LED 提示仍完整顯示（不被蓋掉）', led_ok(s3['v']) and 2600 <= s3['at'] < 4000, {'at_ms': round(s3['at']), **s3['v']})
                await wait_alert_elapsed(pg, 3700)  # 3.5 秒優先顯示時間已過（下限，機器慢只會更晚）
                back = await pg.evaluate("() => { const c = __fmb.pax.find(x => x.state === 'counter'); return [...document.querySelectorAll('.pax2 .bubble2')].map(b => b.textContent).filter(t => t === c.line).length; }")
                check(f'{tag} 優先顯示時間過後，櫃檯旅客的泡泡恢復', back == 1, back)
                e = await pg.evaluate("() => { const p = __fmb.pax.find(x => x.featured === 'winter_newbie'); return { expr: p.expr, patience: p.patience, state: p.state }; }")
                check(f'{tag} 被退回尚未處理：表情保持焦急（耐心仍 ≥ 58，不是因耐心低）', e['expr'] == 'anxious' and e['patience'] >= 58, e)
                check(f'{tag} 退回提示無程式錯誤', not errs, errs)
                await ctx.close()

        # 1d. LED 提示與其他 LED 公告同時發生（568×320）：同一幀換組／最後登機 → 提示不被蓋掉，公告在提示結束後照跑；減少動態也看得到；字寬 +2% 仍在框內
        for case in [] if ONLY == 'bubble' else ['group', 'final', 'reduced']:
            ctx, pg, errs = await open_cts(b, 568, 320)
            if case == 'reduced': await pg.emulate_media(reduced_motion='reduce')
            await bring_newbie(pg); await open_event(pg); await pass_newbie(pg)
            await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000); await pg.wait_for_timeout(2700)
            # 取樣從提示實際開始顯示起算、在頁面內準時量（見 ARM_ALERT）：0.25 秒量提示，接著套字寬 +2%；0.35 秒再量；3 秒量是否仍是提示
            await arm_alert(pg, [('a', 250, f"() => {{ const m = ({LED_FIT})(); const st = document.createElement('style'); st.textContent = '.cled-alert {{ letter-spacing: .02em; }}'; document.head.appendChild(st); return m; }}"),
                                 ('b', 350, LED_FIT), ('c', 3000, LED_FIT)])
            if case == 'group':  # 同一幀：退回到期＋換組跑馬燈（bannerGroup 調回去讓下一幀再跑一次目前組別）
                await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.bannerGroup = 0; p.bounceAt = g.t; }")
            elif case == 'final':  # 同一幀：退回到期＋時間到自動最後登機廣播
                await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.t = 0.6 * g.baseTotal + 0.01; p.bounceAt = g.t; }")
            else:
                await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); p.bounceAt = g.t; }")
            await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').bounced", timeout=4000)
            m = (await alert_sample(pg, 'a'))['v']
            check(f'568x320・{case} 退回當下 LED 提示完整顯示、不被其他公告蓋掉', led_ok(m), m)
            if case == 'final':
                fc = await pg.evaluate("() => !!__fmb.finalCalled")
                check('568x320・final 最後登機照常開始（流程不受影響）', fc, fc)
            if case == 'reduced':
                await snap(pg, path=f'{OUT}bounce_led_568x320_reduced.png')
            m2 = (await alert_sample(pg, 'b'))['v']
            check(f'568x320・{case} 字寬 +2% 時 LED 提示仍整句在框內', led_ok(m2), m2)
            s3 = await alert_sample(pg, 'c')
            print(f'  INFO 568x320・{case} LED 提示開始後 3 秒點實際 {s3["at"]:.0f} ms')
            check(f'568x320・{case} 約 3 秒後仍是退回提示', led_ok(s3['v']) and 2600 <= s3['at'] < 4000, {'at_ms': round(s3['at']), **s3['v']})
            if case in ('group', 'final'):
                want = '最後登機廣播' if case == 'final' else '開始登機'
                await pg.wait_for_function("(w) => window.__alert.runs.some(r => r.text.includes(w))", arg=want, timeout=20000)
                await snap(pg, path=f'{OUT}bounce_led_568x320_{case}_after.png')
                runs = await pg.evaluate("() => window.__alert.runs")
                hit = [r for r in runs if want in r['text']]
                check(f'568x320・{case} 提示結束後，被排隊的公告（{want}）照常跑一次（不遺失）', bool(hit) and not any(r['alertOn'] for r in hit), runs)
            check(f'568x320・{case} 無程式錯誤', not errs, errs)
            await ctx.close()

        # 2. 直接放行 → 退回 → 再妥善處理（568×320）
        ctx, pg, errs = await open_cts(b, 568, 320)
        await bring_newbie(pg); await open_event(pg)
        s0 = await pg.evaluate(STATE)
        await pg.evaluate("() => { window.__rnd = Math.random; Math.random = () => 0.1; }")
        await pg.locator(f'.evcard2 .ev2-opt:has-text("{LABELS[2]}")').click()
        await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
        ns = await pg.locator('.evcard2 .next-step').inner_text()
        check('直接放行結果的「下一步」說明先登機、可能被空服員請回', '登機' in ns and '空服員' in ns and '請回' in ns, ns)
        await pg.locator('.evcard2 button:has-text("繼續")').click()
        await pg.evaluate("() => { Math.random = window.__rnd; }"); await pg.wait_for_timeout(200)
        s1 = await pg.evaluate(STATE)
        delay = (s1['bounceAt'] - s1['t']) / s1['rpg'] if s1['bounceAt'] is not None else None
        check('直接放行：先算登機（已登機 +1）、winterPassed、排定退回', s1['boarded'] and s1['passed'] and s1['boardedN'] == s0['boardedN'] + 1 and s1['bounceAt'] is not None, s1)
        check('退回時間約 10.6 遊戲秒（固定亂數 0.1；範圍 10～16）', delay is not None and 10 <= delay <= 16.5, delay)
        # 櫃檯有人：先讓下一位上櫃檯，清掉他的台詞，讓退回泡泡在隊伍裡顯示
        await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000); await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { __fmb.pax.filter(x => x.state === 'counter' || x.state === 'queue').forEach(x => { x.line = undefined; }); }")
        s2 = await pg.evaluate(STATE)
        await trigger_bounce(pg)
        s3 = await pg.evaluate(STATE)
        others_before = [i for i in s2['queue'] if i != s2['counter']]
        check('退回：未登機、排隊、問題 winterCarry、未掃描、已登機人數減回', not s3['boarded'] and s3['state'] == 'queue' and s3['issue'] == 'winterCarry' and not s3['scanned'] and s3['boardedN'] == s2['boardedN'] - 1, s3)
        check('退回：插在櫃檯旅客之後、其他人之前；櫃檯旅客與其他人順序不變', s3['counter'] == s2['counter'] and s3['queue'][0] == s2['counter'] and s3['queue'][1] == s3['id'] and s3['queue'][2:] == others_before, {'before': s2['queue'], 'after': s3['queue']})
        check('退回：滿意度 −8、泡泡、紀錄', abs(s3['sat'] - (s2['sat'] - 8)) < 0.01 and s3['line'] == BOUNCE and any('空橋口' in x for x in s3['log']), s3)
        check('退回泡泡比香港商務哥催促台詞短', len(BOUNCE) < len(HKG_URGE))
        mk = await mark(pg)
        check('隊伍中的退回泡泡元素存在（極小螢幕排隊時隱藏），畫面同時只有一個旅客泡泡', mk['mine'] and mk['n'] == 1, mk)
        await snap(pg, path=f'{OUT}bounce_flow_568x320_queue.png')
        # 輪到他：櫃檯旅客完成登機 → 他上櫃檯、保留退回泡泡 → 掃描後事件卡重開
        await pg.evaluate("() => { const g = __fmb; const c = g.pax.find(x => x.state === 'counter'); c.state = 'boarding'; c.boarded = true; c.status = 'boarded'; }")
        await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').state === 'counter'", timeout=4000); await pg.wait_for_timeout(1500)
        s4 = await pg.evaluate(STATE)
        check('輪到他時上櫃檯、仍顯示退回泡泡', s4['state'] == 'counter' and s4['line'] == BOUNCE, s4)
        await snap(pg, path=f'{OUT}bounce_flow_568x320_counter.png')
        await pg.locator('button:has-text("掃描")').first.click()
        await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
        check('再掃描：冬旅新手事件卡重開', await pg.locator('.evcard2 .ev2-title').inner_text() == TITLE)
        await pg.locator(f'.evcard2 .ev2-opt:has-text("{LABELS[0]}")').click()
        await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
        ns = await pg.locator('.evcard2 .next-step').inner_text() if await pg.locator('.evcard2 .next-step').count() else ''
        check('機邊托運結果的「下一步」不是空白', bool(ns.strip()), ns)
        res = await pg.locator('.evcard2 .ev2-result').inner_text()
        await pg.locator('.evcard2 button:has-text("繼續")').click(); await pg.wait_for_timeout(300)
        s5 = await pg.evaluate(STATE)
        e5 = await pg.evaluate("() => { const p = __fmb.pax.find(x => x.featured === 'winter_newbie'); return { expr: p.expr, patience: p.patience, note: p.note }; }")
        check('處理後表情恢復（不再焦急）、登機證註記為手提件數已處理', e5['expr'] != 'anxious' and e5['patience'] >= 58 and e5['note'] == '手提件數已處理，符合規定', e5)
        check('被退回後選機邊托運：問題解決、winterPassed 仍為 true（曾直接放行，不清除）、不再排定退回', s5['status'] == 'resolved' and s5['passed'] and s5['bounceAt'] is None and '行動電源' in res, s5)
        await pg.evaluate("() => { __fmb.t += 40 * __fmb.rpg; }"); await pg.wait_for_timeout(300)
        s6 = await pg.evaluate(STATE)
        check('只退回一次（時間再往後也不會再退回）', s6['state'] == 'counter' and s6['bounced'], s6)
        r, rows = await finish_flight(pg, 'story_passed_then_handled.png')
        check('曾直接放行、被退回後再妥善處理：結算今日故事記為處理不當、文字為既有處理不當文案', r is not None and r['good'] is False and r['text'] == BAD_END, r)
        check('結算畫面故事列：處理不當樣式、顯示處理不當文案、不顯示成功文案', len(rows) == 1 and ' b' in rows[0]['cls'] and BAD_END in rows[0]['text'] and GOOD_END not in rows[0]['text'], rows)
        check('流程無程式錯誤', not errs, errs)
        await ctx.close()

        # 2b. 對照：從未直接放行、直接選機邊托運 → 今日故事妥善處理（維持原樣）
        ctx, pg, errs = await open_cts(b, 844, 390)
        await bring_newbie(pg); await open_event(pg); await choose(pg, LABELS[0])
        s = await pg.evaluate(STATE)
        check('從未直接放行：winterPassed 為 false、問題解決', not s['passed'] and s['status'] == 'resolved', s)
        r, rows = await finish_flight(pg, 'story_handled.png')
        check('從未直接放行、妥善處理：今日故事記為妥善處理、成功文案', r is not None and r['good'] is True and r['text'] == GOOD_END, r)
        check('結算畫面故事列：妥善處理樣式、顯示成功文案', len(rows) == 1 and ' g' in rows[0]['cls'] and GOOD_END in rows[0]['text'] and BAD_END not in rows[0]['text'], rows)
        check('對照流程無程式錯誤', not errs, errs)
        await ctx.close()

        # 3. 退回泡泡版面：手機橫向各尺寸（隊伍中、櫃檯兩種位置）
        for (w, h, safe) in MOBILE:
            tag = f'{w}x{h}' + ('（模擬安全區）' if safe else '')
            fn = f'{w}x{h}' + ('_safe' if safe else '')
            ctx, pg, errs = await open_cts(b, w, h, safe)
            await bring_newbie(pg); await open_event(pg); await pass_newbie(pg)
            await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000); await pg.wait_for_timeout(1200)
            await pg.evaluate("() => { __fmb.pax.filter(x => x.state === 'counter' || x.state === 'queue').forEach(x => { x.line = undefined; }); }")
            await trigger_bounce(pg)
            mk = await mark(pg)
            if w == 568:  # 極小螢幕：排隊時不顯示退回泡泡（放不下），上櫃檯後才顯示（見 styles.css .pax-cts-bounce）
                hid = await pg.evaluate("(l) => [...document.querySelectorAll('.pax2 .bubble2')].filter(b => b.textContent === l).every(b => b.getBoundingClientRect().width === 0)", BOUNCE)
                check(f'{tag} 極小螢幕：排隊中的退回泡泡不顯示（上櫃檯後顯示）', hid and not mk['active'], mk)
            else:
                check(f'{tag} 隊伍中的退回泡泡顯示、畫面只有一個旅客泡泡', mk['mine'] and mk['n'] == 1 and not mk['active'], mk)
                if mk['mine']: await bubble_suite(pg, tag, fn, 'queue')
            # 櫃檯旅客有台詞時：櫃檯優先，同時只顯示一個泡泡（不和櫃檯泡泡重疊）。
            # 剛被退回的 3.5 秒內他的退回泡泡會暫時優先（見 1c），這裡等優先時間結束後再確認一般規則
            await pg.wait_for_function("() => !__fmb.bounceSay || __fmb.bounceSay.until < performance.now()", timeout=6000)
            await pg.evaluate("() => { __fmb.pax.find(x => x.state === 'counter').line = '這袋免稅伴手禮可以直接帶上機嗎？'; }"); await pg.wait_for_timeout(300)
            n = await pg.evaluate("() => [...document.querySelectorAll('.pax2 .bubble2')].map(b => b.textContent)")
            check(f'{tag} 櫃檯旅客有台詞時只顯示櫃檯泡泡（不和退回泡泡重疊）', n == ['這袋免稅伴手禮可以直接帶上機嗎？'], n)
            await pg.evaluate("() => { const g = __fmb; const c = g.pax.find(x => x.state === 'counter'); c.line = undefined; c.state = 'boarding'; c.boarded = true; c.status = 'boarded'; }")
            await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').state === 'counter'", timeout=4000); await pg.wait_for_timeout(1600)
            mk2 = await mark(pg)
            check(f'{tag} 櫃檯的退回泡泡顯示', mk2['mine'] and mk2['active'], mk2)
            if mk2['mine']: await bubble_suite(pg, tag, fn, 'counter')
            check(f'{tag} 無程式錯誤', not errs, errs)
            await ctx.close()

        # 4. 邊界：延長登機中退回／關艙流程後不退回（844×390）
        ctx, pg, errs = await open_cts(b, 844, 390)
        await bring_newbie(pg); await open_event(pg); await pass_newbie(pg)
        await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000)
        # 倒數歸零（場內還有人 → 延長登機），退回時間落在延長登機中
        await pg.evaluate("() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie'); g.t = g.total + 0.01; p.bounceAt = g.total + 1 * g.rpg; }")
        await pg.wait_for_function("() => !!__fmb.ot", timeout=4000)
        await pg.evaluate("() => { const g = __fmb; g.t = g.pax.find(x => x.featured === 'winter_newbie').bounceAt - 0.01; }")
        await pg.wait_for_function("() => __fmb.pax.find(x => x.featured === 'winter_newbie').bounced", timeout=4000)
        s = await pg.evaluate(STATE)
        check('延長登機中到期：仍退回，延長登機繼續', s['ot'] and not s['boarded'] and s['state'] in ('queue', 'counter') and not s['ended'] and not s['closing'], s)
        check('延長登機邊界無程式錯誤', not errs, errs)
        await ctx.close()

        ctx, pg, errs = await open_cts(b, 844, 390)
        await bring_newbie(pg); await open_event(pg); await pass_newbie(pg)
        await pg.wait_for_function("() => __fmb.pax.some(x => x.state === 'counter')", timeout=6000)
        # 其他人都登機，只留 1 位不會回應的未到旅客讓關艙面板出現；把退回時間設在倒數歸零之後
        await pg.evaluate("""() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'winter_newbie');
          g.pax.forEach(x => { if (x !== p && (x.state === 'queue' || x.state === 'counter' || x.state === 'waiting')) { x.state = 'boarding'; x.boarded = true; x.status = 'boarded'; x.returnAt = undefined; } });
          g.late.forEach(l => Object.assign(l, { spawnAt: g.total * 3, contacted: false }));
          p.bounceAt = g.total + 2 * g.rpg; g.t = g.total + 0.01; }""")
        await pg.wait_for_function("() => __fmb.ended || !!__fmb.gateClose", timeout=6000)
        b0 = await pg.evaluate(STATE)
        await pg.evaluate("() => { __fmb.t += 10 * __fmb.rpg; }"); await pg.wait_for_timeout(600)
        b1 = await pg.evaluate(STATE)
        check('停止登機（關艙流程／結算）後到期：不退回、已登機人數不變', b1['boarded'] and not b1['bounced'] and b1['boardedN'] == b0['boardedN'] and (b1['closing'] or b1['ended']), {'b0': b0, 'b1': b1})
        check('關艙邊界無程式錯誤', not errs, errs)
        await ctx.close()

        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    sys.exit(1 if F else 0)

asyncio.run(main())
