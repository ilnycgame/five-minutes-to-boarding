#!/usr/bin/env python3
"""12/28 香港試玩修正：旅客對話泡泡與最後登機廣播泡泡的版面（Iris 實機截圖 iris-1／iris-2）
用法：npm run build && python3 tools/playtest_hkg_layout_playwright.py dist/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。

1. 旅客對話泡泡 .bubble2（香港 Lv.1 第 1 班，商務哥必出；把他排到櫃檯，用遊戲本身的台詞）：
   各尺寸（含模擬 iPhone 安全區）、一般時段與最後登機期間，長台詞（精簡後的趕轉機台詞；非極小螢幕另驗證精簡前的舊長句，確保更長的台詞也放得下）與短台詞都檢查：
   - 泡泡完整在畫面（視窗＋安全區）內，不蓋到頂部資訊列、掃描槍、地勤、最後登機卡片；
   - 往上長：泡泡底緣（含尾巴）在櫃檯旅客頭頂之上；尾巴落在櫃檯旅客的水平範圍內（指向說話的旅客）；
   - 短台詞維持一行、寬度貼合文字（max-content），長台詞自動換行、不超過最大寬度。
   - 精確量測（12/29 Iris：只改商務哥泡泡，變窄＋小幅移位）：一般時段與最後登機期間，泡泡本體與尾巴（::after 實際可見的三角形）
     都不碰到「還有 N 位排隊」.q-more、他頭上的 ★（含白框與跳動最高點）、他的頭（圖片實際不透明像素的最上方 1/3）、最後登機卡片／細長條、
     頂部資訊列、掃描槍、地勤，且在畫面內；尾巴指向他的頭。每個字（含句末「，」「？」等標點）的實際字形墨跡都在泡泡圓角框內、
     不被其他元素蓋住（不裁切）；另用測試專用、含「」」的台詞驗證收尾的 」 不被裁切（遊戲台詞不變）。
   - 換行餘裕：模擬字寬多 2%（letter-spacing .02em）的裝置字型，最後登機期間手機仍不多換一行、上述間距與裁切檢查都通過。
   - 其他旅客走到櫃檯時，泡泡樣式（最大寬度、行高、內距、margin-bottom）維持原本的值。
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

# 趕轉機商務哥泡泡的精確量測（全部是視窗座標 CSS px，量實際畫出來的範圍）
GEOM_HKG = """async () => {
  const R = (b) => b && { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom };
  const vis = (e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const q = (s) => document.querySelector(s);
  const a = q('.pax2.active'); const bub = a && a.querySelector('.bubble2'); if (!bub) return { err: 'no bubble' };
  await Promise.all(bub.getAnimations().map((x) => x.finished.catch(() => 0)));  // 等 popin 動畫（scale .4→1）結束再量
  const cs = getComputedStyle(bub); const B = R(bub.getBoundingClientRect()); const sc = (B.x2 - B.x1) / bub.offsetWidth;
  // 尾巴：::after 是 2bw×2bw 的透明框，只有上邊框有顏色＝框的上半部倒三角形（實際可見範圍）
  const s = getComputedStyle(bub, '::after'); const bw = parseFloat(s.borderTopWidth);
  const tx = B.x2 - (parseFloat(s.right) + 2 * bw) * sc, ty = B.y2 + (-parseFloat(s.bottom) - 2 * bw) * sc;
  const tail = { x1: tx, x2: tx + 2 * bw * sc, y1: ty, y2: ty + bw * sc, cx: tx + bw * sc };
  // 每個字的實際墨跡：字框位置（Range）＋ canvas measureText 的字形邊界
  const cv = document.createElement('canvas').getContext('2d'); cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const ink = []; const tn = bub.firstChild;
  for (let i = 0; tn && i < tn.length; i++) { const ch = tn.data[i]; if (/\\s/.test(ch)) continue;
    const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1); const g = [...r.getClientRects()].find((x) => x.width > 0); if (!g) continue;
    const m = cv.measureText(ch); const base = g.top + m.fontBoundingBoxAscent * sc;
    ink.push({ ch, line: Math.round(g.top), x1: g.left - m.actualBoundingBoxLeft * sc, x2: g.left + m.actualBoundingBoxRight * sc,
      y1: base - m.actualBoundingBoxAscent * sc, y2: base + m.actualBoundingBoxDescent * sc }); }
  // 墨跡到泡泡圓角框邊緣的最小距離（負值＝超出框外＝被裁切）
  const rad = Math.min(parseFloat(cs.borderTopLeftRadius) * sc, (B.x2 - B.x1) / 2, (B.y2 - B.y1) / 2);  // 與瀏覽器相同：圓角不超過框的一半
  const edge = (x, y) => { const cx = Math.min(Math.max(x, B.x1 + rad), B.x2 - rad), cy = Math.min(Math.max(y, B.y1 + rad), B.y2 - rad);
    const inCorner = (x < B.x1 + rad || x > B.x2 - rad) && (y < B.y1 + rad || y > B.y2 - rad);
    return inCorner ? rad - Math.hypot(x - cx, y - cy) : Math.min(x - B.x1, B.x2 - x, y - B.y1, B.y2 - y); };
  let inkEdge = Infinity, inkWorst = '';
  for (const g of ink) for (const [x, y] of [[g.x1, g.y1], [g.x2, g.y1], [g.x1, g.y2], [g.x2, g.y2]]) { const e = edge(x, y); if (e < inkEdge) { inkEdge = e; inkWorst = g.ch; } }
  // 被其他元素蓋住：每個字墨跡左右兩側（內縮 1px）的最上層元素必須是泡泡
  const occl = ink.filter((g) => g.x2 - g.x1 > 2 && [[g.x1 + 1, (g.y1 + g.y2) / 2], [g.x2 - 1, (g.y1 + g.y2) / 2]].some(([x, y]) => document.elementFromPoint(x, y) !== bub)).map((g) => g.ch).join('');
  // ★：扣掉 bob 動畫當下的位移，加上動畫最高點（-3px）與 2px 白框
  const st = a.querySelector('.story-star'); let star = null;
  if (st) { const r = R(st.getBoundingClientRect()); const ss = (r.x2 - r.x1) / st.offsetWidth; const t0 = new DOMMatrix(getComputedStyle(st).transform).f * ss;
    star = { x1: r.x1 - 2 * ss, x2: r.x2 + 2 * ss, y1: r.y1 - t0 - 5 * ss, y2: r.y2 - t0 + 2 * ss }; }
  // 頭：圖片實際不透明像素（alpha > 40）中人物最上方 1/3 的範圍（頭髮＋臉）
  const img = a.querySelector('.pax2-img'); const ir = R(img.getBoundingClientRect()); let head = null;
  try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const cx = c.getContext('2d'); cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, c.width, c.height).data; const op = (x, y) => d[(y * c.width + x) * 4 + 3] > 40; let top = -1, bot = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (op(x, y)) { if (top < 0) top = y; bot = y; break; }
    const hb = top + Math.round((bot - top) / 3); let xl = c.width, xr = -1;
    for (let y = top; y <= hb; y++) for (let x = 0; x < c.width; x++) if (op(x, y)) { xl = Math.min(xl, x); xr = Math.max(xr, x); }
    const kx = (ir.x2 - ir.x1) / c.width, ky = (ir.y2 - ir.y1) / c.height;
    head = { x1: ir.x1 + xl * kx, x2: ir.x1 + (xr + 1) * kx, y1: ir.y1 + top * ky, y2: ir.y1 + (hb + 1) * ky };
  } catch (e) { head = null; }
  const fr = R(q('.frame').getBoundingClientRect()); const [sl, sr, sb] = window.__safe || [0, 0, 0];
  const view = { x1: Math.max(0, fr.x1) + sl, y1: Math.max(0, fr.y1), x2: Math.min(innerWidth, fr.x2) - sr, y2: Math.min(innerHeight, fr.y2) - sb };
  const hud = [...document.querySelectorAll('.hud2 .hcard, .hud2 .hud-mission, .hud2 button')].filter(vis).map((e) => R(e.getBoundingClientRect()));
  // 換行餘裕：內容寬（扣掉左右內距）減去最寬一行的字框寬，換算回泡泡自身的 CSS px（場景 px）；越大＝字型稍寬時越不會多換一行
  const lineW = {}; for (let i = 0; tn && i < tn.length; i++) { if (/\\s/.test(tn.data[i])) continue; const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1);
    const g = [...r.getClientRects()].find((x) => x.width > 0); if (!g) continue; const k = Math.round(g.top); lineW[k] = lineW[k] || [Infinity, -Infinity];
    lineW[k][0] = Math.min(lineW[k][0], g.left); lineW[k][1] = Math.max(lineW[k][1], g.right); }
  const slack = (bub.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) - Math.max(...Object.values(lineW).map(([l, r]) => (r - l) / sc));
  return { B, tail, inkEdge, inkWorst, inkN: ink.length, slack, fontPx: parseFloat(cs.fontSize), lines: new Set(ink.map((g) => g.line)).size, occl, text: bub.textContent, star, head, view, hud,
    isHkg: a.classList.contains('pax-hkg-transfer'),
    qmore: vis(q('.q-more')) ? R(q('.q-more').getBoundingClientRect()) : null, fc: vis(q('.fc-card')) ? R(q('.fc-card').getBoundingClientRect()) : null,
    scanner: R(q('.scanner3').getBoundingClientRect()), staff: R(q('.staff3').getBoundingClientRect()), tiny: !!q('.frame.tiny'), mobile: !!q('.frame.m960'),
    style: { maxWidth: cs.maxWidth, lineHeight: (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2), padding: cs.padding, marginBottom: cs.marginBottom } };
}"""

def clearance(a, b):  # 兩矩形之間的距離（> 0 不重疊；<= 0 重疊，數值＝重疊深度的負值）
    dx = max(b['x1'] - a['x2'], a['x1'] - b['x2']); dy = max(b['y1'] - a['y2'], a['y1'] - b['y2'])
    return max(dx, dy)

def hkg_problems(m, need_fc=False):
    """回傳 (問題列表, 各項最小間距)。泡泡本體與尾巴都不能碰到「還有 N 位」、★、頭、最後登機卡片、頂部資訊、掃描槍、地勤。"""
    if m.get('err'): return [m['err']], {}
    probs, gaps = [], {}
    targets = {'q-more': m['qmore'], 'star': m['star'], 'head': m['head'], 'final-call': m['fc'], 'scanner': m['scanner'], 'staff': m['staff']}
    for i, h in enumerate(m['hud']): targets[f'hud{i}'] = h
    for name, t in targets.items():
        if t is None: continue
        g = min(clearance(m['B'], t), clearance(m['tail'], t)); gaps[name] = round(g, 1)
        if g <= 0: probs.append(f'{name}:{g:.1f}')
    if m['head'] is None: probs.append('head-not-measured')
    elif not (m['head']['x1'] <= m['tail']['cx'] <= m['head']['x2']): probs.append('tail-not-at-head')
    if m['star'] is None: probs.append('no-star')
    if m['qmore'] is None: probs.append('no-q-more')
    if need_fc and m['fc'] is None: probs.append('no-final-call-card')
    if not inside(m['B'], m['view']) or not inside(m['tail'], m['view']): probs.append('off-screen')
    probs += clip_problems(m)
    gaps['ink-edge'] = round(m['inkEdge'], 2)
    gaps['wrap-slack(scene px)'] = round(m['slack'], 1)
    return probs, gaps

def clip_problems(m):
    p = []
    if m['inkN'] < len(''.join(m['text'].split())) : p.append(f'glyphs-missing:{m["inkN"]}')
    if m['inkEdge'] < 0.5: p.append(f'ink-clipped:{m["inkWorst"]}:{m["inkEdge"]:.2f}')
    if m['occl']: p.append(f'occluded:{m["occl"]}')
    return p

# 測試專用（不是遊戲台詞）：讓收尾的 」 落在行尾／泡泡右緣，確認不被裁切
CLOSE_QUOTE_LINES = ['「我到香港轉機只剩 50 分鐘」', '地勤說：「登機箱不能機邊托運，請到登機門再確認。」', '「能讓我先上嗎？」「拜託！」']
# 其他旅客的泡泡應維持原樣（styles.css 的 .bubble2 / .m960.tiny .pax2.active .bubble2）
OTHER_STYLE = {'desktop': {'maxWidth': '560px', 'lineHeight': '1.30', 'padding': '7px 14px', 'marginBottom': '0px'},
               'mobile': {'maxWidth': '560px', 'lineHeight': '1.30', 'padding': '7px 14px', 'marginBottom': '0px'},
               'tiny': {'maxWidth': '330px', 'lineHeight': '1.25', 'padding': '7px 14px', 'marginBottom': '0px'}}

async def bring_other_pax(pg, line):
    await pg.evaluate("""() => { const g = __fmb; const t = g.pax.find(x => x.featured === 'transfer_rush'); t.state = 'queue'; t.line = undefined; g.order.set(t.id, 999);
      const o = g.pax.find(x => !x.featured && x.state === 'queue'); g.order.set(o.id, -1000); window.__other = o.id; }""")
    await pg.wait_for_function("() => { const p = __fmb.pax.find(x => x.state === 'counter'); return p && p.id === window.__other; }", timeout=10000)
    await pg.wait_for_timeout(1500)
    await pg.evaluate("(l) => { __fmb.pax.find((x) => x.state === 'counter').line = l; }", line); await pg.wait_for_timeout(400)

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
        mh = await pg.evaluate(GEOM_HKG); ph, gh = hkg_problems(mh)
        check(f'{tag} 商務哥泡泡（精確量測）：本體與尾巴不碰「還有 N 位」、★、頭、頂部資訊、掃描槍、地勤，尾巴指向頭，每個字（含句末標點）不被裁切或遮住',
              not ph, {'probs': ph, 'gaps': gh, 'lines': mh.get('lines'), 'B': mh.get('B'), 'style': mh.get('style')})
        print(f'  INFO {tag} 一般時段 {mh.get("lines")} 行 寬 {mh["B"]["x2"] - mh["B"]["x1"]:.1f} 間距 {json.dumps(gh, ensure_ascii=False)}')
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
        mhf = await pg.evaluate(GEOM_HKG); phf, ghf = hkg_problems(mhf, need_fc=True)
        check(f'{tag}（最後登機期間）商務哥泡泡（精確量測）：本體與尾巴不碰最後登機卡片／細長條、「還有 N 位」、★、頭、頂部資訊、掃描槍、地勤，字不被裁切或遮住',
              not phf, {'probs': phf, 'gaps': ghf, 'lines': mhf.get('lines'), 'B': mhf.get('B'), 'fc': mhf.get('fc')})
        print(f'  INFO {tag} 最後登機 {mhf.get("lines")} 行 寬 {mhf["B"]["x2"] - mhf["B"]["x1"]:.1f} 間距 {json.dumps(ghf, ensure_ascii=False)}')
        await pg.screenshot(path=f'{OUT}bubble_{fn}_finalcall.png')
        # 字型稍寬的裝置（Huninn／PingFang／正黑體等字寬可能比測試用字型寬）：每個字加寬 2%（letter-spacing .02em），
        # 最後登機期間仍不多換一行（手機兩行）、仍不碰任何東西、字不被裁切
        await pg.evaluate("""() => { const st = document.createElement('style'); st.id = '__wide'; st.textContent = '.pax2.pax-hkg-transfer .bubble2 { letter-spacing: .02em; }'; document.head.appendChild(st); }""")
        await pg.wait_for_timeout(150); mw = await pg.evaluate(GEOM_HKG); pw, gw = hkg_problems(mw, need_fc=True)
        if mw.get('mobile') and not mw.get('tiny') and mw.get('lines') != mhf.get('lines'): pw.append(f'lines {mhf.get("lines")}->{mw.get("lines")}')
        check(f'{tag}（最後登機期間）字寬多 2% 時，商務哥泡泡{"仍是同樣行數、" if mw.get("mobile") and not mw.get("tiny") else ""}不碰最後登機卡片／細長條、「還有 N 位」、★、頭與其他介面，字不被裁切',
              not pw, {'probs': pw, 'gaps': gw, 'lines': mw.get('lines'), 'B': mw.get('B')})
        print(f'  INFO {tag} 字寬 +2% {mw.get("lines")} 行 間距 {json.dumps(gw, ensure_ascii=False)}')
        await pg.evaluate("() => document.getElementById('__wide').remove()"); await pg.wait_for_timeout(150)
        # 收尾 」 不被裁切（測試專用台詞）
        cq = []
        for line in CLOSE_QUOTE_LINES:
            await set_line(pg, line); await pg.evaluate("() => { __fmb.finalCalled = true; }"); mq = await pg.evaluate(GEOM_HKG)
            pq = clip_problems(mq)
            if pq or mq['text'] != line: cq.append([line, pq, round(mq['inkEdge'], 2)])
        check(f'{tag} 含「」」的台詞：收尾的 」 與其他字的墨跡都在泡泡圓角框內、不被遮住', not cq, cq)
        await set_line(pg, natural)
        # 其他旅客的泡泡不變
        await bring_other_pax(pg, '這袋免稅伴手禮可以直接帶上機嗎？'); mo = await pg.evaluate(GEOM_HKG)
        kind = 'tiny' if mo.get('tiny') else ('mobile' if mo.get('mobile') else 'desktop')
        check(f'{tag} 其他旅客走到櫃檯：泡泡樣式維持原樣（只有商務哥的泡泡變窄）', not mo.get('err') and not mo['isHkg'] and mo['style'] == OTHER_STYLE[kind],
              {'style': mo.get('style'), 'want': OTHER_STYLE[kind], 'isHkg': mo.get('isHkg')})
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
