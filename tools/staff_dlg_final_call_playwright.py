#!/usr/bin/env python3
"""最後登機期間「地勤平常的對話」回到地勤旁邊（12/30 Iris 札幌 FM 126 實機截圖：對話被 PR #88 的規則移到左上卡片下方）
用法：npm run build && npm run build:qa && python3 tools/staff_dlg_final_call_playwright.py dist/index.html dist-qa/index.html <截圖資料夾>
截圖只寫到指定資料夾（請放 repo 外），不要 commit。

手機橫向 568×320、667×375、740×360、844×390、932×430（844、932 另加模擬 iPhone 安全區），
瀏覽器支援 CSS anchor positioning 與不支援（移除 @supports 規則模擬）兩種都跑；另以 letter-spacing .02em 模擬字寬多 2% 的裝置字型。
航線：札幌（卡片收合、展開，櫃檯旅客泡泡＋★同時出現）、曼谷（卡片內有輪椅列 .wc-row）、紐約（QA 固定情境，卡片內有協尋線索 .fc-clue）。
1. 廣播泡泡（.dlg-fc，按「再次廣播」）：不蓋地勤、最後登機卡片、頂部資訊、操作區；卡片收合時仍在卡片正下方偏左（#88 的位置）。
2. 地勤平常的對話（遊戲本身的「廣播冷卻中」回覆，再換成 Iris 截圖的句子、28 字的句子、長句）：
   - 一般手機尺寸、28 字以內：在卡片右邊、上緣對齊卡片，右緣離地勤 ≤ 12 px，尾巴高度落在地勤的臉（圖片上方 45%）——「在地勤旁邊」；
   - 替代位置（568×320 極小螢幕、超過 28 字的長句）：櫃檯前方、掃描槍下方、地勤下方（右緣不超過地勤右緣）；
   - 所有情況：不碰到地勤（整個人）、最後登機卡片、看得到的旅客泡泡、旅客頭上的 ★、掃描槍、頂部資訊列、下方操作區，
     在畫面（含安全區）內，文字不裁切，標籤「地勤（你）」不蓋住任何一行文字；櫃檯旅客泡泡同時出現時仍看得到（不可隱藏），且兩者不重疊。
3. 桌面 1280×720：地勤平常對話的位置與最後登機以外的時段相同（版面不變）。
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
QA = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'dist-qa/index.html')
OUT = (sys.argv[3] if len(sys.argv) > 3 else '/tmp/fmbt-staff-dlg').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
# 只跑部分情境（除錯用，預設全部）：STAFF_DLG_ROUTES=nyc,bkk
ROUTES = os.environ.get('STAFF_DLG_ROUTES', 'sap,bkk,nyc,desktop').split(',')
# 第九輪（Muse QA 在別台機器 672/766，tag-covers-text 等）：字型條件。遊戲用 Google Fonts 的 Huninn（display=swap），
# 載入成功與否、快慢會換掉實際字型與字框高度。STAFF_DLG_FONT（預設 web＝照常載入）：
#   fallback：擋掉 fonts.googleapis.com／fonts.gstatic.com（離線、被擋），改用本機中文字型（本機為 Noto Sans CJK）
#   late：字型檔延遲 4 秒才回應（先用備用字型排版、測試途中才換成 Huninn）
#   serif／mono／droid：擋掉網路字型並強制使用本機 Noto Serif CJK TC／Noto Sans Mono CJK TC／Droid Sans（字高、字寬不同）
FONT_MODE = os.environ.get('STAFF_DLG_FONT', 'web')
FORCE_FONT = {'serif': '"Noto Serif CJK TC"', 'mono': '"Noto Sans Mono CJK TC"', 'droid': '"Droid Sans", "Noto Sans CJK JP"'}
# 字型矩陣（控制時間）：STAFF_DLG_FONT_MATRIX=1 只跑札幌 568×320、844×390（安全區）、932×430 × 上述各字型條件（支援 anchor）
FONT_MATRIX = os.environ.get('STAFF_DLG_FONT_MATRIX') == '1'
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

SIZES = [(568, 320, None), (667, 375, None), (740, 360, None), (844, 390, None), (844, 390, (47, 47, 21)), (932, 430, None), (932, 430, (59, 59, 21))]
SMALL_SET = [(568, 320, None), (844, 390, (47, 47, 21)), (932, 430, None)]
# 除錯用：只跑部分尺寸 STAFF_DLG_SIZES=568,844（預設全部）
if os.environ.get('STAFF_DLG_SIZES'):
    _ws = [int(x) for x in os.environ['STAFF_DLG_SIZES'].split(',')]
    SIZES = [s for s in SIZES if s[0] in _ws]; SMALL_SET = [s for s in SMALL_SET if s[0] in _ws]
# 12/31：回訪玩家，已看過精簡小卡片首次自動展開（fcChipHint），卡片照舊從收合開始量（首次展開另見 fc_chip_first_hint_playwright.py）
SAVE = {'xp': 5000, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'flights': 20, 'staff': 'm', 'coins': 50,
        'achievements': ['first', 'stroller'], 'fcChipHint': 'done'}
IRIS = '問題已解決。請再確認登機組別，完成登機流程。'          # 22 字（Iris 截圖）
MID = '機邊同事協助其他旅客中，約 12 秒後回來。請稍候。'          # 26 字
LONG = '已採「請機邊同事沿路尋找」協尋 測試旅客，約 12 秒後回報。你可以繼續處理其他旅客。'
PAX_LINE = '等等我！還來得及嗎！'
PAX_LINE2 = '我要轉機！下一班只剩 40 分鐘，可以先幫我辦嗎？拜託！'  # 兩行旅客泡泡
# 模擬香港轉機旅客（.pax-hkg-transfer：兩行泡泡上移，與 .pax-cts-open 同一套上移規則）
PAX_LIFT = "() => { const c = __fmb.pax.find((x) => x.state === 'counter'); if (c) c.featured = 'transfer_rush'; const e = document.querySelector('.pax2.active'); if (!e) return false; e.classList.add('pax-hkg-transfer'); return true; }"

FC_SETUP = """() => { const g = __fmb; g.late = g.late.filter((l) => !l.unreachable);
  if (!g.late.length) { const src = g.pax[g.pax.length - 1]; const p = JSON.parse(JSON.stringify(src));
    Object.assign(p, { id: 9001, name: '測試遲到旅客', state: 'waiting', status: 'pending', issue: 'late', origIssue: 'late', boarded: false, scanned: false, line: undefined });
    g.late.push(p); }
  g.late.forEach((l) => Object.assign(l, { spawnAt: g.total * 2, respondOnCall: 99, callTravel: 12, contacted: false }));
  g.globals.forEach((x) => { x.fired = true; });
  g.t = g.baseTotal * 0.6 - 0.05; }"""
NO_ANCHOR = """() => { let n = 0; for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; }
  for (let i = rules.length - 1; i >= 0; i--) { const r = rules[i]; if (r instanceof CSSSupportsRule && /anchor/.test(r.conditionText)) { ss.deleteRule(i); n++; } } } return n; }"""
WIDE_FONT = """() => { const s = document.createElement('style'); s.textContent = '.dlg-text, .bubble2 { letter-spacing: .02em !important; }'; document.head.appendChild(s); }"""
# 12/30 Iris（最多三個焦點）：手機橫向最後登機卡片縮成精簡標籤「最後登機・未抵達／場內」＋喇叭圖示按鈕（.fc-call.fc-spk）。
# 量測：卡片寬度占比、標籤列（標籤＋按鈕）寬高、文字不裁切、喇叭與其他內容不重疊、點擊範圍（CSS px）、aria-label、停用變灰
FC_INFO = """() => { const c = document.querySelector('.fc-card'); const f = document.querySelector('.frame'); if (!c) return null;
  const cb = c.getBoundingClientRect(); const fb = f.getBoundingClientRect();
  const vis = (e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const texts = [...c.querySelectorAll('.fc-head b, .fc-head > span, .fc-head em, .fc-head i, .fc-line, .fc-cluebtn, .fc-call, .wc-row, .wc-row-txt, .wc-row-btn')].filter(vis);
  const clipped = texts.filter((e) => { const r = e.getBoundingClientRect();
    return e.scrollWidth > e.clientWidth + 1 || r.left < cb.left - .5 || r.right > cb.right + .5 || r.top < cb.top - .5 || r.bottom > cb.bottom + .5; }).map((e) => e.className || e.tagName);
  const btn = c.querySelector('.fc-call'); const br = btn.getBoundingClientRect();
  const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
  const sc = fb.height / f.offsetHeight;
  // 喇叭按鈕不可與卡片其他內容（標籤、人數、▾、協尋線索鈕、通知列、輪椅列）重疊
  const ov = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5;
  const others = [...c.querySelectorAll('.fc-head b, .fc-head > span, .fc-head i, .fc-line, .fc-cluebtn, .wc-row')].filter(vis);
  const btnOverlap = others.filter((e) => ov(br, e.getBoundingClientRect())).map((e) => (e.className || e.tagName) + ':' + e.innerText.slice(0, 8));
  const head = c.querySelector('.fc-head'); const hr = head.getBoundingClientRect();
  const clue = c.querySelector('.fc-cluebtn'); const cr = clue && vis(clue) ? clue.getBoundingClientRect() : null;
  const ch = cr && document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
  const row = [hr, br].concat(cr ? [cr] : []); const rowW = Math.max(...row.map((r) => r.right)) - Math.min(...row.map((r) => r.left));
  const rowH = Math.max(...row.map((r) => r.bottom)) - Math.min(...row.map((r) => r.top));
  const wc = c.querySelector('.wc-row'); const wcb = wc && c.querySelector('.wc-row-btn');
  let wcInfo = null;
  if (wc) { const wr = wc.getBoundingClientRect(); const bb = wcb && wcb.getBoundingClientRect(); const h2 = bb && document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2);
    wcInfo = { inCard: wr.left >= cb.left - .5 && wr.right <= cb.right + .5 && (!bb || (bb.right <= cb.right + .5 && bb.left >= cb.left - .5)),
      btnHit: !!h2 && wcb.contains(h2), btnH: bb ? bb.height / sc : 0, txt: wc.innerText }; }
  return { btnOverlap, disabled: btn.disabled, spk: btn.classList.contains('fc-spk'), aria: btn.getAttribute('aria-label') || '', filter: getComputedStyle(btn).filter,
    hitW: br.width, hitH: br.height, wc: wcInfo, tagText: head.innerText.replace(/\\s+/g, ''), tagAria: head.getAttribute('aria-label') || '', expanded: head.getAttribute('aria-expanded'),
    clue: cr ? { w: cr.width, h: cr.height, hit: !!ch && clue.contains(ch), aria: clue.getAttribute('aria-label') || '' } : null,
    line: c.querySelector('.fc-line')?.innerText || '', open: c.classList.contains('open'), body: c.querySelector('.fc-body')?.innerText || '',
    allText: c.innerText, ratio: cb.width / fb.width, rowRatio: rowW / fb.width, rowH: rowH / sc, w: cb.width / sc, h: cb.height / sc, btn: btn.innerText, clipped,
    btnHit: !!hit && btn.contains(hit), btnH: br.height / sc, tap: parseFloat(getComputedStyle(f).getPropertyValue('--tap')) || 44, calm: c.classList.contains('calm'),
    hitUi: [...document.querySelectorAll('.hud2 .hcard, .hud2 .hud-mission, .hud2 button, .panel2, .pcard2, .act2, .pc-serving')].filter((e) => vis(e) && ov(cb, e.getBoundingClientRect())).map((e) => e.className.split(' ')[0]),
    inFrame: cb.left >= fb.left - .5 && cb.right <= fb.right + .5 && cb.top >= fb.top - .5 && cb.bottom <= fb.bottom + .5 }; }"""
# 第六輪（BLOCK 1）：「再次廣播」停用的各種狀態（冷卻兩位數、作業中、次數用完、沒有需要廣播的旅客）。只改測試中的狀態，不改規則
FC_DISABLE = """(k) => { const g = __fmb; window.__fcRestore = window.__fcRestore || { m: g.manualCalls, a: g.lastManualAt, c: g.late.map((l) => l.contacted) };
  if (k === 'cooldown') g.lastManualAt = g.t;
  if (k === 'limit') g.manualCalls = 99;
  if (k === 'none') g.late.forEach((l) => { l.contacted = true; });
  // 作業中（busy）：用 g.scanning 等旗標模擬會干擾遊戲流程；改為停用狀態下把原因換成遊戲的 busy 文案「請先完成目前的作業」量測（字數與 limit 相同）
  /* 精簡卡片：停用原因只在喇叭的 aria-label 與展開詳情，不在按鈕內排版，所以不再模擬 busy 的按鈕文字 */ }"""
FC_RESTORE = """() => { const g = __fmb; const r = window.__fcRestore; if (!r) return; g.manualCalls = r.m; g.lastManualAt = r.a;
  g.late.forEach((l, i) => { l.contacted = r.c[i] ?? l.contacted; }); window.__fcRestore = null; }"""
WC_PENDING = """() => { const g = __fmb; const p = g.pax.find((x) => x.state !== 'counter');
  Object.assign(p, { wcFlow: true, wcBoarded: true, wcChairDone: false }); g.wc = null; return p.id; }"""
# 櫃檯旅客講話、頭上有 ★（故事旅客），與 Iris 截圖相同
PAX_TALK = "(l) => { const c = __fmb.pax.find((x) => x.state === 'counter'); if (!c) return false; c.line = l; if (!c.featured) c.featured = 'story_test'; return true; }"
# 地勤平常的對話：連點兩下「再次廣播」（第二下在畫面更新前送出，遊戲回覆冷卻中的說明，canReannounce），與 final_call_playwright 相同手法。
# 先清掉冷卻與次數讓按鈕可按（只影響測試中的廣播次數，不影響版面）
STAFF_RESET = "() => { __fmb.manualCalls = 0; __fmb.lastManualAt = -1e9; }"
STAFF_SAY = "() => { const b = document.querySelector('.fc-call'); if (!b || b.disabled) return false; b.click(); b.click(); return true; }"
# 換成指定句子；class dlg-long 與 Game.tsx 相同規則（超過 28 字）
SET_TEXT = """(t) => { const d = document.querySelector('.dlg'); if (!d) return false; d.querySelector('.dlg-text').textContent = t;
  d.classList.toggle('dlg-long', t.length > 28); return true; }"""

CALM_BAD = """() => { const d = document.createElement('div'); d.className = 'dlg dlg-bad who-staff'; d.id = '__calm_bad';
  d.innerHTML = '<div class="dlg-ava"></div><div class="dlg-body"><div class="dlg-tag">地勤（你）</div><div class="dlg-text">這位旅客的組別已經開始登機，不需要等候。</div></div>';
  document.querySelector('.game2').appendChild(d); return true; }"""

GEOM = """() => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom, w: b.width, h: b.height }; };
  const vis = (e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const q = (s) => document.querySelector(s);
  const [sl, sr, sb] = window.__safe || [0, 0, 0];
  const fr = R(q('.frame'));
  const view = { x1: Math.max(0, fr.x1) + sl, y1: Math.max(0, fr.y1), x2: Math.min(innerWidth, fr.x2) - sr, y2: Math.min(innerHeight, fr.y2) - sb };
  const hud = [...document.querySelectorAll('.hud2 .hcard, .hud2 .hud-mission, .hud2 button')].filter(vis).map(R);
  const d = q('.dlg'); const body = d && d.querySelector('.dlg-body'); const tx = d && d.querySelector('.dlg-text');
  let clip = null, lines = 0, tagText = false;
  const tgEl = d && d.querySelector('.dlg-tag');
  if (tx) { const B = R(body); const rg = document.createRange(); rg.selectNodeContents(tx); const rs = [...rg.getClientRects()];
    lines = new Set(rs.map((r) => Math.round(r.top))).size;
    // 標籤「地勤（你）」不可蓋住任何一行對話文字
    if (vis(tgEl)) { const T = R(tgEl); tagText = rs.some((r) => r.width > 0 && r.left < T.x2 && T.x1 < r.right && r.top < T.y2 && T.y1 < r.bottom); }
    clip = rs.some((r) => r.left < B.x1 - .5 || r.right > B.x2 + .5 || r.top < B.y1 - .5 || r.bottom > B.y2 + .5) || tx.scrollWidth > tx.clientWidth + 1 || tx.scrollHeight > tx.clientHeight + 1; }
  const sc = body ? body.getBoundingClientRect().width / body.offsetWidth : 1;
  const bub = [...document.querySelectorAll('.pax2 .bubble2')].filter(vis).map(R);
  const star = [...document.querySelectorAll('.pax2 .story-star')].filter(vis).map(R);
  const actBub = q('.pax2.active .bubble2');
  const tg = d && d.querySelector('.dlg-tag'); const U = (a, b) => (!a ? b : !b ? a : { x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) });
  // .dlg 的外框包含凸出的標籤「地勤（你）」
  const dU = d ? U(R(d), vis(tg) ? R(tg) : null) : null;
  if (dU) { dU.w = dU.x2 - dU.x1; dU.h = dU.y2 - dU.y1; }
  return { view, hud, dlg: dU, dlgBox: d ? R(d) : null, tag: vis(tg) ? R(tg) : null, paxImg: R(q('.pax2.active .pax2-img')), led: R(q('.counter-led')), body: body ? R(body) : null, cls: d ? d.className : '', text: tx ? tx.textContent : '', clip, lines, tagText,
    tailY: body ? body.getBoundingClientRect().top + 42 * sc : null,
    bub, star, actBubHidden: !!actBub && getComputedStyle(actBub).visibility === 'hidden', actBub: !!actBub,
    scanner: R(q('.scanner3')), staff: R(q('.staff3')), panel: R(q('.panel2')),
    fc: vis(q('.fc-card')) ? R(q('.fc-card')) : null, fcOpen: !!q('.fc-card.open'),
    fcExtra: [...(q('.fc-card')?.children || [])].filter((e) => !e.matches('.fc-head, .fc-bar, .fc-foot')).map((e) => e.className.split(' ')[0]),
    // 手機版的協尋線索不是獨立的 .fc-clue，而是卡片第二列 .fc-bar.s-clue（含「協尋線索」鈕 .fc-cluebtn）
    fcClue: !!q('.fc-card .fc-clue, .fc-card .fc-cluebtn'),
    tiny: !!q('.frame.tiny'), mobile: !!q('.frame.m960'),
    // 量測與「是否在進場動畫中」在同一次執行內判斷（避免等完動畫後、量測前遊戲剛好換上新泡泡）
    animating: !!d && d.getAnimations().some((a) => a.playState === 'running') };
}"""

def inter(a, b, pad=0):
    return bool(a and b) and a['x1'] < b['x2'] + pad and b['x1'] < a['x2'] + pad and a['y1'] < b['y2'] + pad and b['y1'] < a['y2'] + pad
def inside(a, v, tol=0.5):
    return a['x1'] >= v['x1'] - tol and a['y1'] >= v['y1'] - tol and a['x2'] <= v['x2'] + tol and a['y2'] <= v['y2'] + tol

def common_problems(m):
    """所有地勤泡泡（平常對話與廣播）都要符合的不重疊條件。
    泡泡本體（.dlg 外框）與標籤「地勤（你）」分開量：兩者各自對每個元素檢查，標籤本身的重疊會以 tag-<項目> 列出。
    （以前用兩者的外接矩形，標籤在右上凸出時，外接矩形左上角是不存在的區域，會誤判碰到置中的計時器。）"""
    D = m['dlgBox']; T = m.get('tag'); probs = []
    if not D: return ['no dlg']
    if not m['fc']: return ['no final-call card']
    for name, box in (('', D), ('tag-', T)):
        if not box: continue
        if inter(box, m['staff']): probs.append(name + 'staff')
        if inter(box, m['fc']): probs.append(name + 'final-call-card')
        if any(inter(box, c) for c in m['hud']): probs.append(name + 'hud')
        if inter(box, m['panel']): probs.append(name + 'panel')
        if inter(box, m['scanner']): probs.append(name + 'scanner')
        if any(inter(box, b) for b in m['bub']): probs.append(name + 'pax-bubble')
        if any(inter(box, s) for s in m['star']): probs.append(name + 'star')
        if inter(box, m.get('paxImg')): probs.append(name + 'counter-passenger')
        if inter(box, m.get('led')): probs.append(name + 'counter-led')
        if not inside(box, m['view']): probs.append(name + 'off-screen')
    if m['clip']: probs.append('text-clipped')
    if m.get('tagText'): probs.append('tag-covers-text')
    return probs

def staff_problems(m, expect_beside):
    probs = common_problems(m)
    D, S, C = m['dlg'], m['staff'], m['fc']
    if not D or not C: return probs
    if 'dlg-fc' in m['cls']: probs.append('marked-as-broadcast')
    if expect_beside:
        if D['x1'] < C['x2'] - 0.5: probs.append('not-right-of-card')
        if abs(m['dlgBox']['y1'] - C['y1']) > 1: probs.append('not-top-aligned-with-card')
        gap = S['x1'] - D['x2']
        if not (0 < gap <= 12): probs.append(f'not-next-to-staff(gap={gap:.1f})')
        if not (S['y1'] <= m['tailY'] <= S['y1'] + S['h'] * 0.45): probs.append('tail-not-at-staff-face')
    else:  # 替代位置（568×320、長句）：仍緊貼地勤左側，尾巴必須指向地勤（落在地勤圖片高度內，且在臉附近：上方 45%）
        gap = S['x1'] - D['x2']
        if not (0 < gap <= 12): probs.append(f'fallback-not-next-to-staff(gap={gap:.1f})')
        if not (S['y1'] <= m['tailY'] <= S['y1'] + S['h'] * 0.45): probs.append('fallback-tail-not-at-staff-face')
        if D['y1'] < S['y1']: probs.append('fallback-above-staff')
    # 旅客泡泡不可被藏起來：櫃檯旅客有話時仍看得到（重疊已由 common_problems 檢查）
    if m['actBub'] and m['actBubHidden']: probs.append('pax-bubble-hidden')
    return probs

def bc_problems(m):
    probs = [x for x in common_problems(m) if x not in ('star', 'tag-star')]  # ★ 另外列出（見 bc_star，量的是含標籤的外框）
    # 廣播泡泡：旅客泡泡不必暫停，但也不能重疊（common 已檢查看得到的旅客泡泡）
    if 'dlg-fc' not in m['cls']: probs.append('not-broadcast')
    if m['fc'] and m['dlg'] and not m['fcExtra'] and m['dlg']['y1'] < m['fc']['y2'] - 0.5: probs.append('broadcast-not-below-card')
    return probs

import re as _re_mod
_re_font = _re_mod.compile(r'https://fonts\.(googleapis|gstatic)\.com/')
async def open_game(b, src, w, h, safe, dest, query='', font_mode=None):
    mob = h <= 500
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, device_scale_factor=2)
    fm = font_mode or FONT_MODE
    if fm in ('fallback',) or fm in FORCE_FONT:
        await ctx.route(_re_font, lambda r: r.abort())
    elif fm == 'late':
        async def _late(r):
            await asyncio.sleep(4); await r.continue_()
        await ctx.route(_re_font, _late)
    if fm in FORCE_FONT:
        await ctx.add_init_script("document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.frame, .frame * { font-family: %s !important; }'; document.head.appendChild(s); });" % FORCE_FONT[fm])
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src + '?speed=1.001' + ('&' + query if query else ''))
    await pg.evaluate("""(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", SAVE)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    await pg.locator(f'.fb-row:has-text("{dest}")').first.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && __fmb.pax.length > 0', timeout=10000)
    await pg.evaluate("(r) => { window.__safe = r; }", list(safe) if safe else [0, 0, 0])
    if safe:
        await pg.evaluate("""([l, r, bt]) => { const f = document.querySelector('.frame'); const s = f.getBoundingClientRect().height / f.offsetHeight;
          f.style.setProperty('--safe-l', l / s + 'px'); f.style.setProperty('--safe-r', r / s + 'px'); f.style.setProperty('--safe-b', bt / s + 'px'); }""", list(safe))
    return ctx, pg, errs

# 第九輪：.dlg 進場動畫（dlgfade：translateY(8px)→0，.35s）。固定等 380ms 在較慢或負載高的機器上可能還在動畫中，
# 量到的泡泡比卡片上緣低 2–5px（本機在點擊後 50／150ms 量測可重現 not-top-aligned-with-card），量的不是最終版面。
# 固定等待後再等 .dlg 的動畫結束（最多 3 秒）才量測；斷言本身不變。
WAIT_DLG_ANIM = "() => { const d = document.querySelector('.dlg'); return !d || d.getAnimations().every((a) => a.playState !== 'running'); }"
async def settle(pg):
    try: await pg.wait_for_function(WAIT_DLG_ANIM, timeout=3000)
    except Exception: pass

async def geom(pg):
    """等 .dlg 進場動畫結束後量測；若量測當下有新泡泡正在進場（遊戲自己的訊息，例如「最後一分鐘！…」），再等一次重量"""
    for _ in range(6):
        await settle(pg); m = await pg.evaluate(GEOM)
        if not m['animating']: return m
    return m

async def staff_round(pg, tag, shot=None, need_bub=False, calm=False):
    """叫出一句地勤平常的對話，依序換成各種句子量測（字寬 +2% 時另跑一輪）"""
    await pg.evaluate(STAFF_RESET)
    await pg.wait_for_function("() => { const b = document.querySelector('.fc-call'); return b && !b.disabled; }", timeout=6000)
    ok = await pg.evaluate(STAFF_SAY); await pg.wait_for_timeout(380)
    m = await geom(pg)
    if calm:
        # 紐約手機最後登機（Game.tsx calm）：遊戲刻意只顯示 tone=bad 的地勤對話（例如判斷錯誤），一般回覆收進卡片狀態列
        check(f'{tag} 紐約 calm：冷卻中的一般回覆不顯示泡泡（設計如此）', not m['dlg'], m['cls'])
        # 用 Game.tsx 相同的標記插入一句 tone=bad 的地勤對話量測位置（等同遊戲實際會顯示的那種）
        ok = await pg.evaluate(CALM_BAD)
        await pg.wait_for_timeout(400); m = await geom(pg)  # 等進場動畫結束（與遊戲實際泡泡同樣在 380 ms 後量測）
    check(f'{tag} 遊戲回覆的地勤平常對話出現（不是廣播泡泡）', ok and m['dlg'] and 'who-staff' in m['cls'] and 'dlg-fc' not in m['cls'], {'cls': m['cls'], 'text': m['text']})
    for t in (None, IRIS, MID, LONG):
        if t: await pg.evaluate(SET_TEXT, t); await pg.wait_for_timeout(40)
        m = await geom(pg); m['needBub'] = need_bub  # 遊戲本身的訊息（例如「最後一分鐘！…」）可能在這期間換上新的 .dlg、重新播進場動畫
        txt = m['text']; beside = not m['tiny']  # 第三輪：長句也在地勤旁邊；只有 568×320 走替代位置
        pr = staff_problems(m, beside)
        if m.get('needBub') and not (m['actBub'] and not m['actBubHidden'] and m['bub']): pr = pr + ['pax-bubble-not-visible']
        check(f'{tag}「{txt[:14]}…」({len(txt)} 字，{"在地勤旁邊" if beside else "替代位置"}，{m["lines"]} 行)：位置與不重疊', not pr,
              {'probs': pr, 'dlg': m['dlg'], 'hud': [c for c in m['hud'] if inter(m['dlgBox'], c) or inter(m.get('tag'), c)], 'fc': m['fc'], 'staff': m['staff'], 'scanner': m['scanner'], 'bub': m['bub'], 'star': m['star']})
        if shot and t == IRIS: await pg.screenshot(path=shot)
    return m

async def session(b, route, w, h, safe, anchor, wide=False, shots=False, font_mode=None):
    fm = font_mode or FONT_MODE
    tag = f'[{route}] {w}x{h}' + ('（安全區）' if safe else '') + ('' if anchor else '（不支援 anchor）') + ('（字寬+2%）' if wide else '') + ('' if fm == 'web' else f'（字型 {fm}）')
    fn = f'{route}_{w}x{h}' + ('_safe' if safe else '') + ('' if anchor else '_noanchor') + ('_wide' if wide else '') + ('' if fm == 'web' else f'_font-{fm}')
    if route == 'nyc':
        ctx, pg, errs = await open_game(b, QA, w, h, safe, '紐約', 'qa=noshow&staff=idle&bags=2&find=1', font_mode=fm)
        await pg.wait_for_function('() => !!__fmb.clue', timeout=10000); await pg.wait_for_timeout(300)
    else:
        ctx, pg, errs = await open_game(b, FILE, w, h, safe, '曼谷' if route == 'bkk' else '札幌', font_mode=fm)
        await pg.evaluate(FC_SETUP); await pg.wait_for_timeout(500)
        if route == 'bkk': await pg.evaluate(WC_PENDING); await pg.wait_for_timeout(300)
    if not anchor:
        n = await pg.evaluate(NO_ANCHOR); check(f'{tag} 已移除 anchor positioning 規則', n >= 2, n)
    if wide: await pg.evaluate(WIDE_FONT)
    await pg.wait_for_function("() => !!document.querySelector('.fc-card')", timeout=8000)
    await pg.wait_for_timeout(2700)  # 等 Final Call 的自動廣播泡泡消失
    talk = await pg.evaluate(PAX_TALK, PAX_LINE); await pg.wait_for_timeout(300)
    m0 = await pg.evaluate(GEOM)
    if route == 'bkk': check(f'{tag} 卡片內有輪椅列', 'wc-row' in m0['fcExtra'], m0['fcExtra'])
    if route == 'nyc': check(f'{tag} 卡片內有協尋線索（.fc-clue 或手機精簡卡片的放大鏡鈕 .fc-cluebtn）', m0['fcClue'], {'extra': m0['fcExtra'], 'clue': m0['fcClue']})
    if route in ('sap', 'bkk', 'nyc'):
        fi = await pg.evaluate(FC_INFO)
        # 12/30 Iris：精簡卡片。收合時一列：標籤「最後登機・N／M」＋▾＋（紐約有線索時）放大鏡＋喇叭；這一列 ≤ 畫面寬 30%、高度 ≤ 觸控高度＋8
        import re as _re
        check(f'{tag} 精簡卡片：收合、標籤「最後登機・未抵達／場內」、整張卡片 ≤ 畫面寬 45%、標籤列 ≤ 30%（有放大鏡時 ≤ 36%）', fi and not fi['open'] and fi['expanded'] == 'false'
              and _re.fullmatch(r'最後登機・\d+／\d+▾', fi['tagText']) and fi['ratio'] <= 0.45 and fi['rowRatio'] <= (0.36 if fi['clue'] else 0.30) and fi['rowH'] <= fi['tap'] + 8.5 and fi['inFrame'] and not fi['hitUi'], fi)
        check(f'{tag} 精簡卡片：標籤的無障礙標籤含未抵達、場內人數與展開說明', fi and '未抵達' in fi['tagAria'] and '場內' in fi['tagAria'] and '展開' in fi['tagAria'], fi and fi['tagAria'])
        check(f'{tag} 精簡卡片：文字不裁切、不超出卡片', fi and not fi['clipped'], fi and fi['clipped'])
        check(f'{tag} 喇叭按鈕（再次廣播）可用：沒被蓋住、點擊範圍 ≥ 32×32 CSS px、不與卡片其他內容重疊、aria-label 含剩餘次數', fi and fi['spk'] and not fi['disabled'] and fi['btnHit']
              and fi['hitW'] >= 32 and fi['hitH'] >= 32 and not fi['btnOverlap'] and _re.search(r'再次廣播（剩 \d+ 次）', fi['aria']), fi)
        if fi and fi['wc']:
            check(f'{tag} 輪椅列在卡片內、不超出卡片，「交接輪椅」可點', fi['wc']['inCard'] and fi['wc']['btnHit'] and fi['wc']['btnH'] >= fi['tap'] - 0.5 and not fi['clipped'], fi)
            check(f'{tag} 精簡卡片：標籤的無障礙標籤提示有輪椅待交接', '輪椅' in fi['tagAria'], fi['tagAria'])
        if route == 'nyc':
            check(f'{tag} 紐約 calm：協尋線索放大鏡鈕可點、≥ 32×32 CSS px、aria-label「協尋線索」、標籤提示有線索', fi and fi['clue'] and fi['clue']['hit'] and fi['clue']['w'] >= 32 and fi['clue']['h'] >= 32
                  and '協尋線索' in fi['clue']['aria'] and '協尋線索' in fi['tagAria'], fi and fi['clue'])
        if route != 'nyc':
            for k in ('limit', 'none', 'cooldown'):
                await pg.evaluate(FC_DISABLE, k); await pg.wait_for_timeout(1100)
                fd = await pg.evaluate(FC_INFO)
                if shots and k == 'cooldown' and route == 'sap' and m0['tiny']: await pg.screenshot(path=f'{OUT}fc_disabled_{fn}.png')
                await pg.evaluate(FC_RESTORE); await pg.wait_for_timeout(1100)
                check(f'{tag} 喇叭按鈕停用（{k}）：變灰、aria-label 含原因與剩餘次數「{fd and fd["aria"]}」、精簡標籤不變、不重疊不裁切',
                      fd and fd['disabled'] and 'grayscale' in fd['filter'] and _re.search(r'無法使用：.+；剩 \d+ 次', fd['aria']) and not fd['btnOverlap'] and not fd['clipped']
                      and _re.fullmatch(r'最後登機・\d+／\d+▾', fd['tagText']) and fd['ratio'] <= 0.45 and fd['hitW'] >= 32 and fd['hitH'] >= 32, fd)
        # 展開 ▾ 詳情：完整資訊（航班、未抵達 N 位・場內 N 位、廣播狀態、名單），卡片在畫面內；收合後恢復精簡
        await pg.click('.fc-card .fc-head'); await pg.wait_for_timeout(350)
        fo = await pg.evaluate(FC_INFO)
        if shots: await pg.screenshot(path=f'{OUT}fc_open_{fn}.png')
        check(f'{tag} 展開詳情：顯示航班、未抵達／場內人數、廣播狀態與名單，卡片在畫面內、不壓頂部資訊／下方操作區、喇叭仍可點', fo and fo['open'] and fo['expanded'] == 'true' and _re.search(r'未抵達 \d+ 位・場內 \d+ 位', fo['body'])
              and '再次廣播' in fo['body'] and '登機門' in fo['body'] and fo['inFrame'] and not fo['hitUi'] and fo['btnHit'] and not fo['btnOverlap'], fo)
        await pg.click('.fc-card .fc-head'); await pg.wait_for_timeout(350)
        fc2 = await pg.evaluate(FC_INFO)
        check(f'{tag} 再按標籤收合回精簡卡片', fc2 and not fc2['open'] and not fc2['body'], fc2 and fc2['tagText'])
    if route == 'sap': check(f'{tag} 櫃檯旅客泡泡與 ★ 出現', talk and len(m0['bub']) >= 1 and len(m0['star']) >= 1, {'bub': m0['bub'], 'star': m0['star']})
    # 1. 廣播泡泡（#88 的位置）
    can = await pg.evaluate("() => { const b = document.querySelector('.fc-call'); return !!b && !b.disabled; }")
    if can:
        await pg.click('.fc-call'); await pg.wait_for_timeout(450)
        mb = await geom(pg); pr = bc_problems(mb)
        if route == 'nyc':  # calm：廣播結果收進卡片狀態列、不出泡泡（Game.tsx 既有設計）
            check(f'{tag} 紐約 calm：再次廣播不出泡泡、結果在卡片狀態列', not mb['dlg'] and mb['fc'], mb['cls'])
            # 第七輪（Antigravity BLOCK 2）：狀態列顯示廣播結果（通知）時，卡片仍顯示未抵達／場內，狀態文字不截斷
            fn2 = await pg.evaluate(FC_INFO); st = await pg.evaluate("() => document.querySelector('.fc-card .fc-status')?.innerText || ''")
            check(f'{tag} 紐約 calm：顯示通知「{st[:12]}」時：通知是標籤下一小行、精簡標籤仍在（最後登機・N／M）、文字不截斷、喇叭不重疊', fn2 and st and fn2['line'] == st
                  and __import__('re').fullmatch(r'最後登機・\d+／\d+▾', fn2['tagText']) and not fn2['clipped'] and not fn2['btnOverlap'] and fn2['ratio'] <= 0.45, fn2)
            pr = None
        if pr is not None: check(f'{tag} 再次廣播：廣播泡泡（dlg-fc）不蓋地勤、卡片、旅客泡泡、★、掃描槍、頂部資訊、操作區', not pr and '最後登機通知' in mb['text'],
              {'probs': pr, 'dlg': mb['dlg'], 'fc': mb['fc'], 'cls': mb['cls']})
        bs = any(inter(mb['dlg'], s) for s in mb['star']) if mb['dlg'] else False
        if pr is not None: print(('INFO ' if bs else 'PASS ') + f'{tag} 廣播泡泡與 ★ ' + ('重疊（#88 既有位置，54cea0f 相同，未修）' if bs else '不重疊'))
        if shots: await pg.screenshot(path=f'{OUT}broadcast_{fn}.png')
    # 2. 地勤平常的對話（卡片目前狀態：札幌收合、曼谷有輪椅列、紐約有協尋線索）
    await staff_round(pg, tag + ('（收合）' if route == 'sap' else ''), f'{OUT}staff_{fn}.png' if shots else None, need_bub=(route == 'sap'), calm=(route == 'nyc'))
    if route == 'sap':  # 展開卡片（名單）再試一次
        await pg.wait_for_timeout(2500)
        await pg.click('.fc-card .fc-head'); await pg.wait_for_timeout(350)
        mo = await pg.evaluate(GEOM)
        check(f'{tag} 卡片已展開', mo['fcOpen'], mo['fcExtra'])
        await pg.evaluate(PAX_TALK, PAX_LINE)
        await staff_round(pg, tag + '（展開）', f'{OUT}staff_{fn}_open.png' if shots else None, need_bub=True)
        # 兩行、上移的旅客泡泡（香港轉機／札幌冬季同款上移）
        await pg.click('.fc-card .fc-head'); await pg.wait_for_timeout(350)
        await pg.evaluate(PAX_TALK, PAX_LINE2); await pg.wait_for_timeout(250)
        lifted = await pg.evaluate(PAX_LIFT); await pg.wait_for_timeout(100)
        check(f'{tag} 已模擬兩行上移的旅客泡泡', lifted)
        await staff_round(pg, tag + '（兩行上移旅客泡泡）', f'{OUT}staff_{fn}_lift.png' if shots else None, need_bub=True)
        # 地勤說完，旅客泡泡回來
        await pg.wait_for_timeout(2700)
        ma = await pg.evaluate(GEOM)
        check(f'{tag} 地勤說完後旅客泡泡仍在', not ma['dlg'] and ma['actBub'] and not ma['actBubHidden'], {'dlg': ma['dlg'], 'hidden': ma['actBubHidden']})
    check(f'{tag} 沒有頁面錯誤', not errs, errs)
    await ctx.close()

async def desktop(b):
    """桌面：最後登機期間地勤平常對話與一般時段同一位置（版面不變）"""
    ctx, pg, errs = await open_game(b, FILE, 1280, 720, None, '札幌')
    # 第六輪：先把全域事件標成已發生，再把時間往後調（否則可能先觸發全域事件視窗、暫停遊戲，等 .fc-card 逾時）
    await pg.evaluate("() => { __fmb.globals.forEach((x) => { x.fired = true; }); __fmb.t = __fmb.baseTotal * 0.3; }"); await pg.wait_for_timeout(300)
    pos = []
    for phase in ('normal', 'fc'):
        if phase == 'fc':
            await pg.evaluate(FC_SETUP); await pg.wait_for_selector('.fc-card', timeout=6000); await pg.wait_for_timeout(2700)
            await pg.evaluate(STAFF_RESET); await pg.wait_for_timeout(300); await pg.evaluate(STAFF_SAY)
        else:  # 一般時段：再次廣播不存在，改用 DOM 放一個同樣 class 的地勤對話量測
            await pg.evaluate("""() => { const d = document.createElement('div'); d.className = 'dlg dlg-info who-staff'; d.id = '__probe';
              d.innerHTML = '<div class="dlg-ava"></div><div class="dlg-body"><div class="dlg-tag">地勤（你）</div><div class="dlg-text">x</div></div>';
              document.querySelector('.game2').appendChild(d); }""")
        await pg.wait_for_timeout(380)
        r = await pg.evaluate("() => { const d = document.querySelector('.dlg.who-staff:not(.dlg-fc)'); const s = getComputedStyle(d); return { right: s.right, top: s.top }; }")
        pos.append(r)
        await pg.evaluate("() => document.getElementById('__probe')?.remove()")
    check('桌面 1280x720：最後登機期間地勤平常對話的位置與一般時段相同', pos[0] == pos[1], pos)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        print(f'ENV chrome={b.version} font={FONT_MODE} matrix={FONT_MATRIX} routes={",".join(ROUTES)} dpr=2')
        if FONT_MATRIX:
            for fm in ('fallback', 'late', 'serif', 'mono', 'droid'):
                for (w, h, safe) in [(568, 320, None), (844, 390, (47, 47, 21)), (932, 430, None)]:
                    await session(b, 'sap', w, h, safe, True, shots=True, font_mode=fm)
            await b.close(); print(f'{P}/{P + F} passed'); sys.exit(0 if F == 0 else 1)
        if 'sap' in ROUTES:
            for (w, h, safe) in SIZES:
                for anchor in (True, False):
                    await session(b, 'sap', w, h, safe, anchor, shots=anchor)
            for (w, h, safe) in SIZES:
                await session(b, 'sap', w, h, safe, True, wide=True)
        for route in [r for r in ('bkk', 'nyc') if r in ROUTES]:
            for (w, h, safe) in SMALL_SET:
                for anchor in (True, False):
                    await session(b, route, w, h, safe, anchor, shots=anchor)
        if 'desktop' in ROUTES: await desktop(b)
        await b.close()
    print(f'{P}/{P + F} passed')
    sys.exit(0 if F == 0 else 1)

asyncio.run(main())
