#!/usr/bin/env python3
"""12/28 香港試玩修正：旅客對話泡泡與最後登機廣播泡泡的版面（Iris 實機截圖 iris-1／iris-2）
用法：npm run build && python3 tools/playtest_hkg_layout_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。

1. 旅客對話泡泡 .bubble2（香港 Lv.1 第 1 班，商務哥必出；把他排到櫃檯，用遊戲本身的台詞）：
   各尺寸（含模擬 iPhone 安全區）、一般時段與最後登機期間，長台詞（精簡後的趕轉機台詞；非極小螢幕另驗證精簡前的舊長句，確保更長的台詞也放得下）與短台詞都檢查：
   - 泡泡完整在畫面（視窗＋安全區）內，不蓋到頂部資訊列、掃描槍、地勤、最後登機卡片；
   - 往上長：泡泡底緣（含尾巴）在櫃檯旅客頭頂之上；尾巴落在櫃檯旅客的水平範圍內（指向說話的旅客）；
   - 短台詞維持一行、寬度貼合文字（max-content），長台詞自動換行、不超過最大寬度。
2. 最後登機時「地勤（你）」廣播泡泡 .dlg（手機橫向 568×320、844×390、932×430，含模擬安全區）：
   按「再次廣播」叫出廣播泡泡；最後登機卡收合與展開都檢查，瀏覽器支援 CSS anchor positioning 與不支援（移除 @supports 規則模擬）兩種：
   - 廣播泡泡不蓋到櫃檯地勤（整個人）、最後登機卡片、頂部資訊列、下方操作區；在畫面與安全區內；
   - 卡片收合：位置在最後登機卡片正下方、偏左～中間（泡泡中心在畫面左半）；
   - 卡片展開（名單往下長，下方放不下）：改在卡片右邊、地勤左邊。
   - 卡片收合但內有附加內容（曼谷輪椅待交接的 .wc-row 等，卡片變高）：同樣改在卡片右邊、地勤左邊，兩種瀏覽器都不蓋到卡片。
   桌面 1280×720 只確認廣播泡泡不與卡片、地勤重疊（桌面版面不變）。
   環境變數 FMB_ONLY=wc：只跑卡片內有輪椅列的情況。
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/fmbt-playtest-layout').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
ONLY = os.environ.get('FMB_ONLY', '')  # FMB_ONLY=wc：只跑卡片內有輪椅列的廣播泡泡檢查
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

# (寬, 高, 模擬安全區 (左, 右, 下) CSS px 或 None)
BUBBLE_SIZES = [(568, 320, None), (640, 360, None), (667, 375, None), (740, 360, None), (844, 390, None), (844, 390, (47, 47, 21)),
                (932, 430, None), (932, 430, (59, 59, 21)), (1024, 471, None), (1280, 720, None)]
DLG_SIZES = [(568, 320, None), (844, 390, None), (844, 390, (47, 47, 21)), (932, 430, None), (932, 430, (59, 59, 21))]
HKG_SAVE = {'version': 2, 'xp': 300, 'flights': 3, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done',
            'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'best': {}}
FC_SAVE = {'xp': 5000, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'flights': 3, 'staff': 'm', 'coins': 50}
LONG_OLD = '我到香港接下一班轉機只剩 50 分鐘！這件登機箱絕對不能機邊托運，不然我趕不上轉機，能讓我先上嗎？'
EXTRA_LINES = [LONG_OLD, '這袋免稅伴手禮可以直接帶上機嗎？', '我們有一台娃娃車要在登機門托運。', 'Excuse me, could you help me?', '麻煩了！']
SHORT = '麻煩了！'

async def open_game(b, w, h, safe, save, dest=None, speed='1.001'):
    mob = h <= 500
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, device_scale_factor=2)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + FILE + f'?speed={speed}')
    await pg.evaluate("""(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", save)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    # 「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出（新的 context＝新的工作階段），先按確認關掉；沒有這個視窗的建置什麼都不做
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    if dest: await pg.locator(f'.fb-row:has-text("{dest}")').first.click()
    else: await pg.click('.fb-row >> nth=0')
    await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && __fmb.pax.some(p => p.state === "counter")', timeout=10000)
    await pg.evaluate("(r) => { window.__safe = r; }", list(safe) if safe else [0, 0, 0])
    if safe:  # 與 toast_dialog_playwright.py 相同：把 iPhone 安全區換算成畫布 px 寫進 --safe-*
        await pg.evaluate("""([l, r, bt]) => { const f = document.querySelector('.frame'); const s = f.getBoundingClientRect().height / f.offsetHeight;
          f.style.setProperty('--safe-l', l / s + 'px'); f.style.setProperty('--safe-r', r / s + 'px'); f.style.setProperty('--safe-b', bt / s + 'px'); }""", list(safe))
    return ctx, pg, errs

# 全部用視窗座標（CSS px）；安全區以內才算「在畫面內」
GEOM = """() => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom, w: b.width, h: b.height }; };
  const vis = (e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const q = (s) => document.querySelector(s);
  const [sl, sr, sb] = window.__safe || [0, 0, 0];
  const fr = R(q('.frame'));
  const view = { x1: Math.max(0, fr.x1) + sl, y1: Math.max(0, fr.y1), x2: Math.min(innerWidth, fr.x2) - sr, y2: Math.min(innerHeight, fr.y2) - sb };
  const hud = [...document.querySelectorAll('.hud2 .hcard, .hud2 .hud-mission, .hud2 button')].filter(vis).map(R);
  const bub = q('.pax2.active .bubble2'); let B = null, tail = null, lines = 0, lh = 0, maxW = 0;
  if (bub) {
    B = R(bub); const a = getComputedStyle(bub, '::after');
    const sc = B.w / bub.offsetWidth; // 場景縮放（手機 .75 × 畫布縮放）
    const bw = parseFloat(a.borderLeftWidth) || 7;
    const tl = B.x1 + parseFloat(a.left) * sc;
    tail = { x1: tl, x2: tl + 2 * bw * sc, y1: B.y2, y2: B.y2 + (-parseFloat(a.bottom) || 12) * sc, cx: tl + bw * sc };
    lh = parseFloat(getComputedStyle(bub).lineHeight) || parseFloat(getComputedStyle(bub).fontSize) * 1.25;
    maxW = parseFloat(getComputedStyle(bub).maxWidth) * sc;
    const rg = document.createRange(); rg.selectNodeContents(bub); lines = new Set([...rg.getClientRects()].map((r) => Math.round(r.top))).size;
  }
  const dlg = q('.dlg');
  return { view, hud, B, tail, lines, maxW, text: bub ? bub.textContent : null,
    scanner: R(q('.scanner3')), staff: R(q('.staff3')), pax: R(q('.pax2.active .pax2-img')),
    fc: vis(q('.fc-card')) ? R(q('.fc-card')) : null, fcOpen: !!q('.fc-card.open'), fcWc: !!q('.fc-card > .wc-row'),
    // 卡片除了第一列（標題／狀態列、廣播鈕）以外的附加內容（輪椅列、協尋線索、展開名單…）
    fcExtra: [...(q('.fc-card')?.children || [])].filter((e) => !e.matches('.fc-head, .fc-bar, .fc-foot')).map((e) => e.className.split(' ')[0]),
    dlg: dlg ? R(dlg) : null, dlgText: dlg ? dlg.textContent : '', dlgBody: dlg ? R(dlg.querySelector('.dlg-body')) : null,
    panel: R(q('.panel2')), frame: fr, docOX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
}"""

def inter(a, b, pad=0):
    return bool(a and b) and a['x1'] < b['x2'] + pad and b['x1'] < a['x2'] + pad and a['y1'] < b['y2'] + pad and b['y1'] < a['y2'] + pad

def inside(a, v, tol=0.5):
    return a['x1'] >= v['x1'] - tol and a['y1'] >= v['y1'] - tol and a['x2'] <= v['x2'] + tol and a['y2'] <= v['y2'] + tol

def head(p):  # 旅客頭部＝圖片上方 45%
    return {'x1': p['x1'], 'x2': p['x2'], 'y1': p['y1'], 'y2': p['y1'] + (p['y2'] - p['y1']) * 0.45}

def bubble_problems(m, short=False):
    probs = []
    B, T = m['B'], m['tail']
    if not B: return ['no bubble']
    if not inside(B, m['view']) or not inside(T, m['view']): probs.append('off-screen')
    if any(inter(B, c) for c in m['hud']): probs.append('hud')
    if inter(B, m['scanner'], 1) or inter(T, m['scanner']): probs.append('scanner')
    if inter(B, m['staff']): probs.append('staff')
    if m['fc'] and inter(B, m['fc']): probs.append('final-call')
    if T['y2'] > m['pax']['y1'] + 2 or inter(B, head(m['pax'])): probs.append('over-pax-head')
    if not (m['pax']['x1'] - 2 <= T['cx'] <= m['pax']['x2'] + 2): probs.append('tail-not-at-pax')
    if short and m['lines'] != 1: probs.append(f'short-wraps:{m["lines"]}')
    return probs

async def bring_transfer_rush(pg):
    await pg.evaluate("""() => { const g = __fmb; const p = g.pax.find(x => x.featured === 'transfer_rush');
      g.globals.forEach(x => { x.fired = true; });
      const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; cur.line = undefined; }
      g.order.set(p.id, -999); }""")
    await pg.wait_for_function('() => { const p = __fmb.pax.find(x => x.featured === "transfer_rush"); return p && p.state === "counter" && p.line; }', timeout=8000)
    await pg.wait_for_timeout(1500)  # 走到櫃檯的動畫結束

async def set_line(pg, line):
    await pg.evaluate("(l) => { __fmb.pax.find((x) => x.state === 'counter').line = l; __fmb.t = Math.min(__fmb.t, __fmb.total * 0.4); }", line)
    await pg.wait_for_timeout(250)

async def bubble_suite(b):
    for (w, h, safe) in BUBBLE_SIZES:
        tag = f'{w}x{h}' + ('（模擬安全區）' if safe else '')
        fn = f'{w}x{h}' + ('_safe' if safe else '')
        ctx, pg, errs = await open_game(b, w, h, safe, HKG_SAVE, dest='香港')
        await bring_transfer_rush(pg)
        m = await pg.evaluate(GEOM)
        natural = m['text'] or ''
        check(f'{tag} 櫃檯商務哥說出趕轉機台詞（精簡版）', natural.startswith('我到香港轉機只剩 50 分鐘') and natural.endswith('能讓我先上嗎？'), natural)
        pr = bubble_problems(m)
        check(f'{tag} 趕轉機長台詞：泡泡完整在畫面內、往上長、尾巴指向旅客，不蓋到頂部資訊、掃描槍、地勤', not pr, {'probs': pr, 'B': m['B'], 'view': m['view'], 'pax': m['pax'], 'scanner': m['scanner']})
        check(f'{tag} 趕轉機長台詞寬度不超過泡泡最大寬度（超過就自動換行）', m['B'] and m['B']['w'] <= m['maxW'] + 1, {'lines': m['lines'], 'B': m['B'], 'maxW': m['maxW']})
        await pg.screenshot(path=f'{OUT}bubble_{fn}_transfer.png')
        bad = []
        for line in EXTRA_LINES:
            if line == LONG_OLD and w == 568: continue  # 舊長句已精簡、遊戲中不再出現；極小螢幕只驗證實際台詞
            await set_line(pg, line); mm = await pg.evaluate(GEOM)
            p2 = bubble_problems(mm, short=(line == SHORT))
            if line == LONG_OLD and mm['lines'] < 2: p2.append('long-not-wrapped')
            if p2: bad.append([line, p2, mm['B']])
            if line == SHORT:
                await set_line(pg, LONG_OLD); ml = await pg.evaluate(GEOM)
                await set_line(pg, SHORT); ms = await pg.evaluate(GEOM)
                check(f'{tag} 短台詞維持一行、寬度貼合文字（比長台詞泡泡窄很多）', ms['lines'] == 1 and ms['B']['w'] < ml['B']['w'] * 0.6, {'short': ms['B'], 'long': ml['B']})
        check(f'{tag} 其他長短台詞（{"" if w == 568 else "舊長句、"}免稅、娃娃車、英文、短句）也都完整在畫面內且不遮擋', not bad, bad)
        # 最後登機期間（卡片在左上）
        await pg.evaluate("() => { __fmb.finalCalled = true; }"); await pg.wait_for_timeout(300)
        await set_line(pg, natural); await pg.evaluate("() => { __fmb.finalCalled = true; }"); await pg.wait_for_timeout(300)
        mf = await pg.evaluate(GEOM)
        pf = bubble_problems(mf)
        check(f'{tag}（最後登機期間）趕轉機台詞泡泡不蓋到最後登機卡片，也完整在畫面內', not pf and mf['fc'] is not None, {'probs': pf, 'fc': mf['fc'], 'B': mf['B']})
        await pg.screenshot(path=f'{OUT}bubble_{fn}_finalcall.png')
        check(f'{tag} 沒有頁面錯誤、沒有橫向捲軸', not errs and not mf['docOX'], errs)
        await ctx.close()

# 讓本班有 1 位不會回應的遲到旅客（與 Iris 截圖相同：「已完成廣播，目前未收到回應」），時間設在 Final Call 前一點點
FC_SETUP = """() => { const g = __fmb; g.late = g.late.filter((l) => !l.unreachable);
  if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src));
    Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', boarded: false, scanned: false, line: undefined });
    g.late.push(p); }
  g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: 99, callTravel: 12, contacted: false }));
  g.globals.forEach((x) => { x.fired = true; });
  g.t = g.baseTotal * 0.6 - 0.05; }"""
NO_ANCHOR = """() => { let n = 0; for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; }
  for (let i = rules.length - 1; i >= 0; i--) { const r = rules[i]; if (r instanceof CSSSupportsRule && /anchor/.test(r.conditionText)) { ss.deleteRule(i); n++; } } } return n; }"""

def dlg_problems(m, mobile=True):
    probs = []
    D = m['dlg']
    if not D: return ['no dlg']
    if not m['fc']: return ['no final-call card']
    # 手機：整個地勤（圖片外框）都不能碰到；桌面版面不變（泡泡尾巴本來就貼著地勤圖片外框左緣），只檢查臉部
    S = m['staff']
    face = S if mobile else {'x1': S['x1'] + S['w'] * 0.25, 'x2': S['x2'] - S['w'] * 0.15, 'y1': S['y1'], 'y2': S['y1'] + S['h'] * 0.4}
    if inter(D, face): probs.append('staff')
    if inter(D, m['fc']): probs.append('final-call-card')
    if any(inter(D, c) for c in m['hud']): probs.append('hud')
    if not inside(D, m['view']): probs.append('off-screen')
    if mobile:
        if inter(D, m['panel']): probs.append('panel')
        if m['fcExtra']:  # 展開或有附加內容（輪椅列等）：卡片高度不固定，改在卡片右邊、地勤左邊
            if D['x1'] < m['fc']['x2'] - 0.5: probs.append('not-right-of-tall-card')
        else:
            if D['y1'] < m['fc']['y2'] - 0.5: probs.append('not-below-card')
            mid = (m['view']['x1'] + m['view']['x2']) / 2
            if (D['x1'] + D['x2']) / 2 > mid + 0.5: probs.append('not-left-center')
    return probs

# 輪椅待交接（已推往空橋、自有輪椅還沒交接）：最後登機時「輪椅列」.wc-row 併進最後登機卡（曼谷也會出輪椅事件）
WC_PENDING = """() => { const g = __fmb; const p = g.pax.find((x) => x.state !== 'counter');
  Object.assign(p, { wcFlow: true, wcBoarded: true, wcChairDone: false }); g.wc = null; return p.id; }"""

async def dlg_case(b, w, h, safe, anchor, wc=False):
    tag = f'{w}x{h}' + ('（模擬安全區）' if safe else '') + ('' if anchor else '（不支援 anchor）') + ('（曼谷・卡片內有輪椅列）' if wc else '')
    fn = f'{w}x{h}' + ('_safe' if safe else '') + ('' if anchor else '_noanchor') + ('_wc' if wc else '')
    mobile = h <= 500
    ctx, pg, errs = await open_game(b, w, h, safe, FC_SAVE, dest='曼谷' if wc else None)
    if not anchor:
        n = await pg.evaluate(NO_ANCHOR)
        check(f'{tag} 已移除 anchor positioning 規則（模擬不支援的瀏覽器）', n >= 1, n)
    await pg.evaluate(FC_SETUP); await pg.wait_for_timeout(500)
    if wc:
        await pg.evaluate(WC_PENDING); await pg.wait_for_timeout(300)
    await pg.wait_for_function("() => !!document.querySelector('.fc-call:not([disabled])')", timeout=6000)
    await pg.wait_for_timeout(2700)  # 等 Final Call 的自動提示泡泡消失，再按「再次廣播」
    await pg.click('.fc-call'); await pg.wait_for_timeout(450)
    m = await pg.evaluate(GEOM)
    if wc:
        check(f'{tag} 收合的最後登機卡片內有輪椅列（.fc-card > .wc-row）', m['fcWc'] and not m['fcOpen'], {'extra': m['fcExtra'], 'open': m['fcOpen']})
    pr = dlg_problems(m, mobile)
    check(f'{tag} 再次廣播：「地勤（你）」廣播泡泡不蓋到地勤、最後登機卡片、頂部資訊{("與操作區，" + ("位在卡片右邊" if wc else "位在卡片正下方偏左")) if mobile else ""}',
          not pr and '最後登機通知' in m['dlgText'], {'probs': pr, 'dlg': m['dlg'], 'fc': m['fc'], 'staff': m['staff'], 'view': m['view']})
    await pg.screenshot(path=f'{OUT}finalcall_{fn}.png')
    # 展開卡片（名單）
    await pg.click('.fc-card .fc-head, .fc-card .fc-more'); await pg.wait_for_timeout(350)
    m2 = await pg.evaluate(GEOM)
    pr2 = dlg_problems(m2, mobile)
    check(f'{tag} 卡片展開時：廣播泡泡仍不蓋到地勤、展開的卡片、頂部資訊{"與操作區（改在卡片右邊）" if mobile else ""}',
          not pr2 and m2['fcOpen'], {'probs': pr2, 'dlg': m2['dlg'], 'fc': m2['fc'], 'open': m2['fcOpen']})
    await pg.screenshot(path=f'{OUT}finalcall_{fn}_open.png')
    check(f'{tag} 沒有頁面錯誤', not errs, errs)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        if ONLY != 'wc':
          await bubble_suite(b)
          for (w, h, safe) in DLG_SIZES:
            for anchor in (True, False):
                await dlg_case(b, w, h, safe, anchor)
          await dlg_case(b, 1280, 720, None, True)
        for (w, h, safe) in DLG_SIZES:
            for anchor in (True, False):
                await dlg_case(b, w, h, safe, anchor, wc=True)
        await dlg_case(b, 1280, 720, None, True, wc=True)
        await b.close()
    print(f'{P}/{P + F} passed')
    sys.exit(0 if F == 0 else 1)

asyncio.run(main())
