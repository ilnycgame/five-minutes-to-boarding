"""「今日執勤報到」換裝視窗（取代執勤形象快選列）瀏覽器情境測試
用法：python tools/duty_look_picker_playwright.py <dist/index.html> <截圖資料夾>
涵蓋：新視窗、每個工作階段只彈一次、第一天上班後不彈、更新公告不衝突、未解鎖制服試穿與還原、購買（含幣不足）、
角落頭像重新打開、各尺寸（含 568×320）版面不溢出、「第一天上班」女／男與「我的地勤 → 制服」照舊。
工作階段＝同一個分頁（sessionStorage 的 fmb_duty_checkin_session）；Playwright 每個 new_context 就是新的工作階段。
香港 HKG（PR #83）加入後共 6 條航線，札幌 CTS 加入後共 7 條。手機航班列是 height:auto＋line-height:normal，列高會隨字型度量變動：Google Fonts（Huninn）
沒載到時 Linux Chromium 會改用 Noto Sans CJK 等替代字型，列會變高。手機橫屏因此採方案 B：航班表可以捲動，驗證「能乾淨捲動、
捲動後每一列 100% 顯示、列之間不重疊、文字不裁切、『開始登機作業』不用捲動就看得到」，不依賴首屏剛好塞滿；封鎖 Google Fonts 時也應全數通過。
"""
import asyncio, os, sys, json
from playwright.async_api import async_playwright

FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2].rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + FILE
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

VET = {'coins': 250, 'xp': 600, 'flights': 5, 'tutorialSeen': True, 'staff': 'f', 'owned': ['u_navy', 's_day', 'u_summer'], 'uniform': 'u_summer', 'tutorial': 'done'}
DLG = '[data-ui="checkin-dialog"]'
VPS = [(568, 320, True), (667, 375, True), (844, 390, True), (1280, 720, False), (1024, 768, False)]

async def open_page(b, w, h, mob, save, seen='9.9.9', url=URL, keep_notice=False):
    """新的 context＝新的工作階段。已讀版號和目前版本不同時老玩家會看到更新公告；預設直接關掉（keep_notice=True 時保留）"""
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(url)
    await pg.evaluate("([s, seen]) => { localStorage.clear(); sessionStorage.clear(); if (s) localStorage.setItem('fmb_save_v1', JSON.stringify(s)); if (seen) { localStorage.setItem('fmb_seen_notice_stable', seen); localStorage.setItem('fmb_seen_notice_beta', seen); } }", [save, seen])
    await pg.reload(); await pg.wait_for_timeout(450)
    if not keep_notice: await close_notice(pg)
    return ctx, pg, errs

async def close_notice(pg):
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(200)

async def save_of(pg): return await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1') || 'null')")
async def sess(pg): return await pg.evaluate("sessionStorage.getItem('fmb_duty_checkin_session')")
async def dlg_open(pg): return await pg.locator(DLG).count() == 1
async def shown(pg): return await pg.get_attribute('[data-ui="checkin-shown"]', 'data-uniform')
async def tap(pg, sel, mob):
    if mob: await pg.tap(sel)
    else: await pg.click(sel)
    await pg.wait_for_timeout(250)
async def to_select(pg):
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(650)  # 等彈窗進場動畫結束再量

# 「文字都在自己的框內（沒有被裁切）」的判定。舊做法拿 Range.getClientRects() 的高度和元素框比，但那個高度是字型的
# font bounding box（ascent＋descent），不是實際筆畫：Google Fonts 沒載入、退回系統的 Noto Sans CJK TC 時，標題 Range 高約 36、
# 行高只有 28.6，就算文字完整顯示也會被判成裁切（Muse 機器上 10 項失敗的原因）。改成只看「實際筆畫」是否被裁掉／跑出框：
# 1. 筆畫範圍：對每個文字節點的每一行（Range 的每個 client rect）——
#    水平：直接用 Range 矩形左右緣（排版後的字寬；text-overflow: ellipsis 時 Range 仍是完整文字寬，被省略的部分會落在框外）。
#    垂直：用 canvas measureText（同一個 computed font）取 fontBoundingBoxAscent/Descent，按比例在 Range 矩形中找出基線，
#          再用 actualBoundingBoxAscent/Descent 得到這段文字實際筆畫的上下緣（比例換算，所以和 .frame 的 transform 縮放無關）。
#          多行文字用整段文字的筆畫極值，是偏保守的上界。
# 2. 溢出：筆畫不可超出被檢查元素自己的 border box（容許 1px）——抓 overflow: visible 時文字跑出框、壓到別的區塊。
# 3. 裁切：從文字所在元素往上走到 body，每個 overflow 不是 visible 的元素（含被檢查元素本身）都在 padding box 裁切，逐軸判斷：
#    - hidden／clip：筆畫必須完整在 padding box 內（容許 0.5px）。
#    - auto／scroll（捲動容器，例如 .ck-unis 制服格）：筆畫只要落在可捲動範圍內就算看得到（不能大於容器可視區、不能在負向溢出區），
#      接著把筆畫「捲到最近的可見位置」（等同 scrollIntoView nearest）再往外檢查，所以捲動容器本身被外層祖先裁掉仍會被抓到。
#    - position: absolute 時跳過到包含塊之間的非定位祖先（它們不裁切這個元素）；遇到 position: fixed 之後只看 viewport。
#    最後筆畫要在 viewport 內。
SEL_TEXT = '.fb-head > span, .fb-row, .fb-row > span, .topbar .sheet-tag, .ck-entry-label, .topbar .wallet2, .sd .u-start, .sd-missions-head'
TEXT_SEL = '.ck-uni-name, .ck-uni-state, .ck-tag, .ck-buy-text, .ck-note, .ck-g, .ck-confirm, .ck-buy-btn, .ev2-title, .ck-wallet'
TEXT_CLIP_JS = r"""
 const inkCv = document.createElement('canvas').getContext('2d');
 const isCB = (el) => { const s = getComputedStyle(el); return s.position !== 'static' || s.transform !== 'none' || s.filter !== 'none' || s.perspective !== 'none' || /paint|layout|strict|content/.test(s.contain) || /transform|filter/.test(s.willChange); };
 const padBox = (el) => { const r = el.getBoundingClientRect(); const sx = el.offsetWidth ? r.width / el.offsetWidth : 1, sy = el.offsetHeight ? r.height / el.offsetHeight : 1; const l = r.left + el.clientLeft * sx, t = r.top + el.clientTop * sy; return { l, t, r: l + el.clientWidth * sx, b: t + el.clientHeight * sy, sx, sy }; };
 // 逐軸裁切；回傳 null＝被裁掉，否則回傳（可能已捲到可見位置的）筆畫範圍
 const clipAxis = (ink, el, P, ov, lo, hi, scroll, size, s) => {
   if (ov === 'hidden' || ov === 'clip') return ink[lo] < P[lo] - 0.5 || ink[hi] > P[hi] + 0.5 ? null : ink;
   if (ov !== 'auto' && ov !== 'scroll') return ink;
   const a = P[lo] - el[scroll] * s, z = a + el[size] * s;            // 可捲動範圍（scrollWidth/Height，起點在 scrollLeft/Top＝0 的位置）
   if (ink[lo] < a - 0.5 || ink[hi] > z + 0.5 || ink[hi] - ink[lo] > P[hi] - P[lo] + 0.5) return null;
   const dv = ink[lo] < P[lo] ? P[lo] - ink[lo] : ink[hi] > P[hi] ? P[hi] - ink[hi] : 0;
   return { ...ink, [lo]: ink[lo] + dv, [hi]: ink[hi] + dv };
 };
 const textClipped = (e) => {
   if (!e.getClientRects().length) return [];
   const eb = e.getBoundingClientRect(), bad = [];
   const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
   for (let tn; (tn = tw.nextNode());) {
     const txt = tn.data.trim(), pe = tn.parentElement;
     if (!txt || !pe.getClientRects().length) continue;
     const cs = getComputedStyle(pe); inkCv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
     const m = inkCv.measureText(txt), fa = m.fontBoundingBoxAscent, fd = m.fontBoundingBoxDescent;
     const g = document.createRange(); g.selectNodeContents(tn);
     for (const q of g.getClientRects()) {
       if (!q.width || !q.height) continue;
       const k = q.height / (fa + fd), base = q.top + fa * k;
       let ink = { l: q.left, r: q.right, t: base - m.actualBoundingBoxAscent * k, b: base + m.actualBoundingBoxDescent * k };
       const tag = e.className + ':' + txt.slice(0, 12);
       const fmt = (o) => [o.l, o.t, o.r, o.b].map((v) => +v.toFixed(1)).join(',');
       if (ink.l < eb.left - 1 || ink.r > eb.right + 1 || ink.t < eb.top - 1 || ink.b > eb.bottom + 1) { bad.push(`${tag} 筆畫超出自己的框 ink=${fmt(ink)} box=${fmt({ l: eb.left, t: eb.top, r: eb.right, b: eb.bottom })}`); break; }
       let el = pe, pos = '', by = '';
       while (el && el !== document.body && el !== document.documentElement) {
         const s = getComputedStyle(el);
         if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
           const P = padBox(el);
           ink = ink && clipAxis(ink, el, P, s.overflowX, 'l', 'r', 'scrollLeft', 'scrollWidth', P.sx);
           ink = ink && clipAxis(ink, el, P, s.overflowY, 't', 'b', 'scrollTop', 'scrollHeight', P.sy);
           if (!ink) { by = el.className || el.tagName; break; }
         }
         pos = s.position;
         if (pos === 'fixed') break;
         el = el.parentElement;
         if (pos === 'absolute') while (el && el !== document.body && !isCB(el)) el = el.parentElement;  // 非定位祖先不裁切絕對定位的子孫
       }
       if (!by && (ink.l < -0.5 || ink.t < -0.5 || ink.r > innerWidth + 0.5 || ink.b > innerHeight + 0.5)) by = 'viewport';
       if (by) { bad.push(`${tag} 筆畫被 ${by} 裁切`); break; }
     }
   }
   return bad;
 };
"""

LAYOUT = """() => { /*TEXT_CLIP*/ const TEXT_SEL = '__TEXT_SEL__'; const f = document.querySelector('.frame'); const fr = f.getBoundingClientRect(); const sc = fr.width / f.offsetWidth;
 const R = (e) => { const r = e.getBoundingClientRect(); return { l: (r.left - fr.left) / sc, t: (r.top - fr.top) / sc, r: (r.right - fr.left) / sc, b: (r.bottom - fr.top) / sc, cssW: r.width, cssH: r.height }; };
 const Q = (s) => { const e = document.querySelector(s); return e ? R(e) : null; };
 const ov = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
 const out = { fw: f.offsetWidth, fh: f.offsetHeight, docOX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 || document.documentElement.scrollHeight > document.documentElement.clientHeight + 1 };
 const d = document.querySelector('[data-ui="checkin-dialog"]');
 if (d) {
   out.card = R(d); out.left = Q('.ck-left'); out.right = Q('.ck-right'); out.confirm = Q('.ck-confirm'); out.head = Q('.ck-head'); out.unis = Q('.ck-unis'); out.bar = Q('.ck-buy') || Q('.ck-note');
   out.cardInFrame = out.card.l >= -0.5 && out.card.t >= -0.5 && out.card.r <= out.fw + 0.5 && out.card.b <= out.fh + 0.5;
   // 內容不超出卡片、卡片本身不需要捲動
   out.cardScroll = [d.scrollHeight, d.clientHeight, d.scrollWidth, d.clientWidth];
   out.outsideCard = [...d.querySelectorAll('.ck-head, .ck-main, .ck-left, .ck-right, .ck-confirm, .ck-stage, .ck-staff, .ck-buy, .ck-note, .ck-unis')].filter((e) => { const r = R(e); return r.l < out.card.l - 0.5 || r.r > out.card.r + 0.5 || r.t < out.card.t - 0.5 || r.b > out.card.b + 0.5; }).map((e) => e.className);
   // 三個區塊互不重疊（左預覽、右制服、底部確認）
   out.zoneOverlap = [['left', 'right'], ['left', 'confirm'], ['right', 'confirm'], ['head', 'left'], ['head', 'unis']].filter(([a, b]) => ov(out[a], out[b])).map((x) => x.join('/'));
   // 文字不被裁切：可見元素內部沒有水平溢出（.ck-uni-ava／.ck-stage 是立繪的裁切框，刻意只露出上半身，不算）
   out.overflow = [...d.querySelectorAll('*')].filter((e) => !e.matches('.ck-uni-ava, .ck-stage') && e.getClientRects().length && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.className + ' sw=' + e.scrollWidth + ' cw=' + e.clientWidth);
   out.textOut = [...d.querySelectorAll(TEXT_SEL)].flatMap(textClipped);
   // 制服卡彼此不重疊、都在可捲動區內（可捲動，捲到後可見）
   const cards = [...d.querySelectorAll('[data-ck-uniform]')].map((e) => ({ k: e.dataset.ckUniform, ...R(e) }));
   out.cardOverlap = []; for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) if (ov(cards[i], cards[j])) out.cardOverlap.push(cards[i].k + '/' + cards[j].k);
   out.btns = [...d.querySelectorAll('button')].filter((e) => e.getClientRects().length).map((e) => ({ k: e.dataset.ckStaff || e.dataset.ckUniform || e.dataset.ui || e.className, w: +e.getBoundingClientRect().width.toFixed(1), h: +e.getBoundingClientRect().height.toFixed(1), dis: e.disabled }));
   const u = d.querySelector('.ck-unis'); out.unisScroll = [u.scrollHeight, u.clientHeight, getComputedStyle(u).overflowY];
 }
 // 選航班：角落入口、航線列表、開始按鈕
 const ent = document.querySelector('[data-ui="checkin-entry"]');
 if (ent) {
   out.entry = R(ent); const er = ent.getBoundingClientRect(); out.entryCss = [er.width, er.height];
   out.entryInFrame = out.entry.l >= -0.5 && out.entry.r <= out.fw + 0.5 && out.entry.t >= -12 && out.entry.b <= out.fh;
   const others = { back: Q('.topbar .back2'), title: Q('.topbar .sheet-tag'), wallet: Q('.topbar .wallet2'), board: Q('.fids-board'), start: Q('.sd .u-start'), sd: Q('.card.sd') };
   out.entryOverlap = Object.entries(others).filter(([k, v]) => ov(out.entry, v)).map(([k]) => k);
   out.titleOverlap = [['title', 'back'], ['title', 'wallet']].filter(([a, b]) => ov(others[a], others[b])).map((x) => x.join('/'));
   // 實際點擊測試：每條航線列、開始按鈕的中心點，最上層元素就是它本身（沒被擋住）
   if (!d) {
     const hit = (e) => { const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, Math.max(4, (document.querySelector('.fids-board').getBoundingClientRect().bottom - r.top) / 2)); const t = document.elementFromPoint(x, y); return !!t && e.contains(t); };
     out.rowsHit = [...document.querySelectorAll('.fb-row')].map(hit); out.startHit = hit(document.querySelector('.sd .u-start'));
   }
   const fb = document.querySelector('.fids-board'); const rows = [...document.querySelectorAll('.fb-row')]; const fbr = fb.getBoundingClientRect();
   out.rowFrac = rows.map((rw) => { const q = rw.getBoundingClientRect(); return +(Math.max(0, Math.min(q.bottom, fbr.bottom - 2) - Math.max(q.top, fbr.top)) / q.height).toFixed(2); });
   out.rowsVisible = out.rowFrac.filter((v) => v > 0.98).length; out.rows = rows.length; out.board = R(fb);
   out.rowH = rows.length ? +R(rows[0]).b.toFixed(0) - +R(rows[0]).t.toFixed(0) : 0;
   const st = document.querySelector('.sd .u-start').getBoundingClientRect(); out.startVisible = st.top >= fr.top && st.bottom <= fr.bottom + 1;
   out.legacyBar = !!document.querySelector('.duty-look, [data-duty-staff], [data-duty-uniform]');
   const on = document.querySelector('.fb-row.on'); out.selFrac = on ? out.rowFrac[rows.indexOf(on)] : null; out.selText = on && on.textContent.trim();
   const sd = document.querySelector('.sd-scroll'), m = document.querySelector('.sd-missions');
   if (sd && m) { const q = sd.getBoundingClientRect(), hh = m.querySelector('.sd-missions-head').getBoundingClientRect(); out.missionsHeadVisible = hh.top >= q.top - 0.5 && hh.bottom <= q.bottom + 0.5; }
   // 選航班的文字（航班表每一欄、頂列、開始按鈕）用同一套筆畫裁切判定；航班表是捲動容器，捲得到的列算看得到，捲動後的完整度另見 SCROLL
   if (!d) out.selTextOut = [...document.querySelectorAll(SEL_TEXT)].flatMap(textClipped);
 }
 return out; }"""
LAYOUT = LAYOUT.replace('/*TEXT_CLIP*/', TEXT_CLIP_JS + f" const SEL_TEXT = '{SEL_TEXT}';").replace('__TEXT_SEL__', TEXT_SEL)

# 方案 B（PR #83，香港第 6 條航線）：逐列 scrollIntoView（只捲 .fids-board 本身），量該列在航班表可視區內的比例，並在捲到的位置
# 實際點擊測試（elementFromPoint）與筆畫裁切判定；同時確認頁面／畫面框沒有跟著捲、「開始登機作業」仍在畫面內、
# 各列之間與標題列沒有重疊；最後把右欄 .sd-scroll 捲到「本班任務」量完整度。桌機也跑（桌機不需捲動，結果應同樣全過）
SCROLL = """() => { /*TEXT_CLIP*/ const fb = document.querySelector('.fids-board'); const frame = document.querySelector('.frame'); const fr = frame.getBoundingClientRect();
 const rows = [...document.querySelectorAll('.fb-row')]; const cs = getComputedStyle(fb);
 const out = { overflowY: cs.overflowY, scroll: [fb.scrollHeight, fb.clientHeight], reach: [], hit: [], textOut: [], overlap: [], pageMoved: false, startHidden: [] };
 const inView = (q) => { const b = fb.getBoundingClientRect(); return +(Math.max(0, Math.min(q.bottom, b.bottom - 2) - Math.max(q.top, b.top)) / q.height).toFixed(2); };
 const st = () => { const r = document.querySelector('.sd .u-start').getBoundingClientRect(); return r.top >= fr.top && r.bottom <= fr.bottom + 1; };
 const hit = (e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && e.contains(t); };
 for (const rw of rows) { rw.scrollIntoView({ block: 'center', inline: 'nearest' }); // center：前幾列靠上、最後幾列會停在捲到底，量「最多能露出多少」
   out.reach.push(inView(rw.getBoundingClientRect())); out.hit.push(hit(rw));
   out.textOut.push(...[rw, ...rw.children].flatMap(textClipped));
   if (window.scrollX || window.scrollY || document.scrollingElement.scrollTop || frame.scrollTop) out.pageMoved = true;
   if (!st()) out.startHidden.push(rw.textContent.trim()); }
 fb.scrollTop = fb.scrollHeight; out.atBottom = inView(rows[rows.length - 1].getBoundingClientRect()); out.maxScrollTop = fb.scrollTop;
 const boxes = [document.querySelector('.fb-head'), ...rows].map((e) => e.getBoundingClientRect());
 for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.overlap.push(i + '/' + j); }
 fb.scrollTop = 0;
 const sd = document.querySelector('.sd-scroll'), m = document.querySelector('.sd-missions');
 if (sd && m) { m.scrollIntoView({ block: 'nearest' }); const a = m.getBoundingClientRect(), q = sd.getBoundingClientRect(); out.missionsReach = +(Math.max(0, Math.min(a.bottom, q.bottom) - Math.max(a.top, q.top)) / a.height).toFixed(2); out.startAfterMissions = st(); sd.scrollTop = 0; }
 if (window.scrollX || window.scrollY || frame.scrollTop) out.pageMoved = true;
 return out; }""".replace('/*TEXT_CLIP*/', TEXT_CLIP_JS)

N_ROUTES = 7  # 東京、首爾、香港、曼谷、札幌、巴黎、紐約

def scroll_checks(label, S):
    check(f'{label}：航班表可捲動（overflow-y 為 auto/scroll）或不需捲動', S['overflowY'] in ('auto', 'scroll') or S['scroll'][0] <= S['scroll'][1] + 1, (S['overflowY'], S['scroll'], S['maxScrollTop']))
    check(f'{label}：捲動後每一條航線列（共 {N_ROUTES} 條）都能 100% 可見', len(S['reach']) == N_ROUTES and all(v >= 0.99 for v in S['reach']) and S['atBottom'] >= 0.99, (S['reach'], S['atBottom']))
    check(f'{label}：捲到的每一條航線列都點得到（沒被擋住）', len(S['hit']) == N_ROUTES and all(S['hit']), S['hit'])
    check(f'{label}：捲動航班表時頁面／畫面框不跟著捲', not S['pageMoved'])
    check(f'{label}：航班列之間與標題列沒有重疊', not S['overlap'], S['overlap'])
    check(f'{label}：捲動後航班列文字筆畫都在自己的框內（沒有被裁切）', not S['textOut'], S['textOut'])
    check(f'{label}：捲動航班表時「開始登機作業」始終不用捲動就看得到', not S['startHidden'], S['startHidden'])
    check(f'{label}：捲動右欄後「本班任務」100% 可見，且「開始登機作業」仍在畫面內', (S.get('missionsReach') or 0) >= 0.99 and S.get('startAfterMissions'), (S.get('missionsReach'), S.get('startAfterMissions')))

def dialog_layout_checks(label, L, mob):
    check(f'{label}：頁面沒有溢出（無捲軸）', not L['docOX'])
    check(f'{label}：報到視窗完整在畫面內', L['cardInFrame'], L['card'])
    check(f'{label}：視窗本身不需要捲動、內容不超出卡片', L['cardScroll'][0] <= L['cardScroll'][1] + 1 and L['cardScroll'][2] <= L['cardScroll'][3] + 1 and not L['outsideCard'], (L['cardScroll'], L['outsideCard']))
    check(f'{label}：左預覽／右制服／底部確認三區不重疊', not L['zoneOverlap'], L['zoneOverlap'])
    check(f'{label}：視窗內沒有水平溢出', not L['overflow'], L['overflow'])
    check(f'{label}：文字都在自己的框內（沒有被裁切）', not L['textOut'], L['textOut'])
    check(f'{label}：制服卡彼此不重疊', not L['cardOverlap'], L['cardOverlap'])
    check(f'{label}：確認按鈕在左右區塊下方', L['confirm']['t'] >= max(L['left']['b'], L['right']['b']) - 0.5, (L['confirm'], L['left']['b'], L['right']['b']))
    check(f'{label}：制服格可捲動（overflow-y: auto）', L['unisScroll'][2] == 'auto', L['unisScroll'])
    if mob:
        small = [b for b in L['btns'] if (b['h'] < 44 or b['w'] < 44)]
        check(f'{label}：視窗內按鈕觸控範圍 ≥ 44 CSS px', not small, small)

def select_layout_checks(label, L, mob):
    check(f'{label}：頁面沒有溢出（無捲軸）', not L['docOX'])
    check(f'{label}：已移除執勤形象快選列', not L['legacyBar'])
    check(f'{label}：角落頭像入口在畫面內', L['entryInFrame'], L['entry'])
    check(f'{label}：角落頭像不擋航線列表、開始按鈕、返回、標題、遊戲幣', not L['entryOverlap'], L['entryOverlap'])
    check(f'{label}：標題不與返回／遊戲幣重疊', not L['titleOverlap'], L['titleOverlap'])
    check(f'{label}：航班表含香港、札幌共 {N_ROUTES} 條', L['rows'] == N_ROUTES, L['rows'])
    if mob:
        # 手機橫屏：方案 B。首屏只要求「目前選取的航線」完整，其餘由捲動檢查（scroll_checks）驗證每一列都能 100% 顯示與點擊
        check(f'{label}：目前選取的航線列首屏完整可見', (L.get('selFrac') or 0) >= 0.98, (L.get('selText'), L.get('selFrac'), L['rowFrac']))
        check(f'{label}：首屏完整可見的航線列都點得到（沒被擋住）', all(h for h, f in zip(L['rowsHit'], L['rowFrac']) if f > 0.98) and L['startHit'], (L['rowsHit'], L['rowFrac'], L['startHit']))
    else:
        check(f'{label}：全部 {N_ROUTES} 條航班完整可見（桌機不需捲動）', L['rowsVisible'] == L['rows'], f"{L['rowsVisible']}/{L['rows']} frac={L['rowFrac']}")
        check(f'{label}：每條航線列與「開始登機作業」都點得到（沒被擋住）', all(L['rowsHit']) and L['startHit'], (L['rowsHit'], L['startHit']))
    check(f'{label}：「開始登機作業」不用捲動就完整可見', L['startVisible'])
    # 「本班任務」每班隨機抽，文字長度不同，首屏比例不是穩定基準：標題首屏完整可見，捲動右欄後整個任務區 100% 可見（scroll_checks）
    check(f'{label}：右欄「本班任務」標題首屏完整可見', L.get('missionsHeadVisible'))
    check(f'{label}：選航班文字筆畫都在自己的框內（航班表、頂列、開始按鈕，沒有被裁切）', not L['selTextOut'], L['selTextOut'])
    if mob:
        check(f'{label}：角落頭像觸控範圍 ≥ 44 CSS px', L['entryCss'][0] >= 44 and L['entryCss'][1] >= 44, L['entryCss'])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')

        # ---------- A. 新視窗：第一次進入選航班自動彈出、內容、立刻換穿、試穿與還原 ----------
        ctx, pg, errs = await open_page(b, 1280, 720, False, VET)
        check('A 首頁不會出現報到視窗', not await dlg_open(pg))
        await to_select(pg)
        check('A 本工作階段第一次進入選航班：彈出「今日執勤報到」', await dlg_open(pg))
        check('A 視窗標題與唯一確認按鈕', '今日執勤報到' in await pg.text_content(DLG) and await pg.locator(f'{DLG} .u-start').count() == 1 and (await pg.text_content('[data-ui="checkin-confirm"]')).strip() == '確認報到，去選航班')
        check('A 有女地勤／男地勤切換、4 套制服格', await pg.locator('[data-ck-staff]').count() == 2 and await pg.locator('[data-ck-uniform]').count() == 4)
        names = await pg.evaluate("[...document.querySelectorAll('.ck-uni-name')].map(e => e.textContent)")
        check('A 制服名稱（含「冬季大衣款」）', names == ['經典海軍藍制服', '夏季短袖款', '冬季大衣款', '復古航空風'], names)
        prices = await pg.evaluate("[...document.querySelectorAll('[data-ck-uniform]')].map(e => [e.dataset.ckUniform, e.querySelector('.ck-uni-state').textContent.trim()])")
        check('A 未解鎖顯示價格：冬季大衣款 300、復古航空風 300', dict(prices).get('u_longhaul') == '300' and dict(prices).get('u_vintage') == '300', prices)
        check('A 預設顯示上次的性別與制服（女地勤＋夏季短袖款）', await pg.get_attribute('[data-ck-staff="f"]', 'aria-pressed') == 'true' and await shown(pg) == 'u_summer')
        check('A 開啟時焦點在確認按鈕', await pg.evaluate("document.activeElement?.dataset?.ui") == 'checkin-confirm')
        check('A 記錄本工作階段已彈出（sessionStorage）', await sess(pg) == 'shown')
        check('A 視窗不會改寫存檔', await save_of(pg) == VET)
        await pg.screenshot(path=OUT + 'checkin_1280x720.png')
        # 點已解鎖 → 立刻穿上
        await pg.click('[data-ck-uniform="u_navy"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('A 點已解鎖的海軍藍：立刻穿上並保存、不扣幣', s['uniform'] == 'u_navy' and s['coins'] == 250 and await shown(pg) == 'u_navy', (s['uniform'], s['coins']))
        check('A 點已解鎖不會出現購買列', await pg.locator('[data-ui="checkin-buybar"]').count() == 0)
        # 點未解鎖 → 只試穿
        await pg.click('[data-ck-uniform="u_longhaul"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('A 點未解鎖的冬季大衣款：預覽變成冬季大衣款', await shown(pg) == 'u_longhaul' and '試穿' in await pg.text_content('[data-ui="checkin-shown"]'))
        check('A 試穿當下不扣幣、不加入 owned、存檔制服不變', s['coins'] == 250 and 'u_longhaul' not in s['owned'] and s['uniform'] == 'u_navy', s)
        buy = await pg.evaluate("(() => { const b = document.querySelector('[data-ui=\"checkin-buy\"]'); return b ? { text: b.textContent.trim(), dis: b.disabled, bar: document.querySelector('[data-ui=\"checkin-buybar\"]').textContent } : null; })()")
        check('A 試穿時出現價格與購買按鈕；250 幣買不起 300 → 購買按鈕停用並說明還差多少', buy and '300' in buy['text'] and '購買' in buy['text'] and buy['dis'] and '還差 50' in buy['bar'], buy)
        await pg.click('[data-ui="checkin-buy"]', force=True); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('A 幣不足時強制點購買：不扣幣、不購買', s['coins'] == 250 and 'u_longhaul' not in s['owned'], s)
        await pg.screenshot(path=OUT + 'checkin_poor_1280x720.png')
        # 試穿中切換性別 → 性別保留；確認報到 → 制服還原
        await pg.click('[data-ck-staff="m"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('A 試穿中切換男地勤：立刻保存性別、仍在試穿', s['staff'] == 'm' and await shown(pg) == 'u_longhaul', (s['staff'], await shown(pg)))
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(350)
        s = await save_of(pg)
        check('A 沒買就確認報到：視窗關閉', not await dlg_open(pg))
        check('A 沒買就確認報到：還原成原本穿著的海軍藍、性別保留男地勤、遊戲幣不變', s['uniform'] == 'u_navy' and s['staff'] == 'm' and s['coins'] == 250 and 'u_longhaul' not in s['owned'], s)
        ent_uni = await pg.get_attribute('[data-ui="checkin-entry"] .staffimg', 'data-uniform')
        check('A 角落頭像顯示目前造型（海軍藍）', ent_uni == 'default', ent_uni)
        # 角落頭像重新打開
        await pg.click('[data-ui="checkin-entry"]'); await pg.wait_for_timeout(450)
        check('A 點角落頭像：重新打開報到視窗', await dlg_open(pg))
        check('A 重新打開時顯示上次的性別與制服（男地勤＋海軍藍），沒有殘留試穿', await pg.get_attribute('[data-ck-staff="m"]', 'aria-pressed') == 'true' and await shown(pg) == 'u_navy' and await pg.locator('[data-ui="checkin-buybar"]').count() == 0)
        # Esc 關閉也還原
        await pg.click('[data-ck-uniform="u_vintage"]'); await pg.wait_for_timeout(200)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        s = await save_of(pg)
        check('A 試穿中按 Esc 關閉：視窗關閉、制服還原', not await dlg_open(pg) and s['uniform'] == 'u_navy', s['uniform'])
        # 點視窗外關閉也還原
        await pg.click('[data-ui="checkin-entry"]'); await pg.wait_for_timeout(450)
        await pg.click('[data-ck-uniform="u_vintage"]'); await pg.wait_for_timeout(200)
        await pg.mouse.click(30, 700); await pg.wait_for_timeout(300)
        s = await save_of(pg)
        check('A 試穿中點視窗外關閉：視窗關閉、制服還原', not await dlg_open(pg) and s['uniform'] == 'u_navy', s['uniform'])
        # 鍵盤：Tab 焦點鎖在視窗內
        await pg.click('[data-ui="checkin-entry"]'); await pg.wait_for_timeout(450)
        inside = True
        for _ in range(10):
            await pg.keyboard.press('Tab')
            inside = inside and await pg.evaluate("document.querySelector('[data-ui=\"checkin-dialog\"]').contains(document.activeElement)")
        check('A Tab 焦點鎖在報到視窗內', inside)
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
        # 同一工作階段：回首頁再進選航班不再彈；開始航班後放棄、再回選航班也不彈；重新整理同分頁也不彈
        await pg.click('.back2'); await pg.wait_for_timeout(250); await to_select(pg)
        check('B 同一工作階段：回首頁再進選航班，不再自動彈出', not await dlg_open(pg) and await pg.locator('.fids-board').count() == 1)
        await pg.click('.sd .u-start'); await pg.wait_for_timeout(1200)
        check('B 按「開始登機作業」進入航班（男地勤）', await pg.locator('.game2').count() == 1 and (await save_of(pg))['staff'] == 'm')
        await pg.click('.hpause'); await pg.click('text=放棄本班，回到首頁'); await pg.wait_for_timeout(400)
        await to_select(pg)
        check('B 下班（離開航班）後回到選航班：不再自動彈出', not await dlg_open(pg))
        await pg.reload(); await pg.wait_for_timeout(450); await close_notice(pg); await to_select(pg)
        check('B 同一分頁重新整理（同一工作階段）：不再自動彈出', not await dlg_open(pg))
        check('B 角落頭像仍可打開', (await pg.click('[data-ui="checkin-entry"]')) is None and (await pg.wait_for_timeout(400)) is None and await dlg_open(pg))
        check('A／B 沒有 JS 錯誤', not errs, errs)
        await ctx.close()
        # 新的工作階段（新分頁）→ 再彈一次
        ctx, pg, errs = await open_page(b, 1280, 720, False, {**VET, 'staff': 'm', 'uniform': 'u_navy'})
        await to_select(pg)
        check('B 新的工作階段（新分頁）：再次自動彈出，預設是上次的男地勤＋海軍藍', await dlg_open(pg) and await pg.get_attribute('[data-ck-staff="m"]', 'aria-pressed') == 'true' and await shown(pg) == 'u_navy')
        await ctx.close()

        # ---------- C. 購買流程（幣足夠） ----------
        ctx, pg, errs = await open_page(b, 1280, 720, False, {**VET, 'coins': 650})
        await to_select(pg)
        await pg.click('[data-ck-uniform="u_vintage"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        btn = await pg.evaluate("(() => { const b = document.querySelector('[data-ui=\"checkin-buy\"]'); return { text: b.textContent.trim(), dis: b.disabled }; })()")
        check('C 650 幣試穿復古航空風：購買按鈕可按，顯示 300 購買；試穿當下不扣幣', not btn['dis'] and '300' in btn['text'] and '購買' in btn['text'] and s['coins'] == 650, (btn, s['coins']))
        await pg.screenshot(path=OUT + 'checkin_buyable_1280x720.png')
        await pg.click('[data-ui="checkin-buy"]'); await pg.wait_for_timeout(300)
        s = await save_of(pg)
        check('C 按購買：扣 300（剩 350）、加入 owned、穿上復古航空風', s['coins'] == 350 and 'u_vintage' in s['owned'] and s['uniform'] == 'u_vintage', s)
        check('C 購買後：購買列消失、視窗遊戲幣更新、制服格顯示穿戴中', await pg.locator('[data-ui="checkin-buybar"]').count() == 0 and '350' in await pg.text_content('.ck-wallet') and await pg.get_attribute('[data-ck-uniform="u_vintage"]', 'aria-pressed') == 'true')
        check('C 購買後頂列遊戲幣同步', '350' in await pg.text_content('.topbar .wallet2'))
        await pg.click('[data-ck-uniform="u_longhaul"]'); await pg.wait_for_timeout(200)
        await pg.click('[data-ui="checkin-buy"]'); await pg.wait_for_timeout(300)
        s = await save_of(pg)
        check('C 再買冬季大衣款：剩 50、穿上 u_longhaul（ID 不變）', s['coins'] == 50 and s['uniform'] == 'u_longhaul' and 'u_longhaul' in s['owned'], s)
        await pg.click('[data-ck-uniform="u_vintage"]'); await pg.wait_for_timeout(200)
        s = await save_of(pg)
        check('C 已購買的款式之後點了直接換穿、不再扣幣', s['uniform'] == 'u_vintage' and s['coins'] == 50, s)
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
        check('C 確認後保留購買後穿著的款式', (await save_of(pg))['uniform'] == 'u_vintage')
        # 「我的地勤 → 制服」照舊
        await pg.click('.back2'); await pg.wait_for_timeout(200); await pg.click('text=我的地勤'); await pg.wait_for_timeout(300)
        await pg.click('.tabs2 >> text=制服'); await pg.wait_for_timeout(200)
        cards = await pg.evaluate("[...document.querySelectorAll('[data-uniform-card]')].map(e => [e.dataset.uniformCard, e.querySelector('.uc-name').textContent])")
        check('C 「我的地勤 → 制服」照舊列出 4 套（含冬季大衣款）', len(cards) == 4 and any(c[0] == 'u_longhaul' and '冬季大衣款' in c[1] for c in cards), cards)
        await pg.click('[data-uniform-btn="u_navy"]'); await pg.wait_for_timeout(200)
        check('C 「我的地勤」換穿仍可用', (await save_of(pg))['uniform'] == 'u_navy')
        check('C 沒有 JS 錯誤', not errs, errs)
        await ctx.close()

        # ---------- D. 更新公告與報到視窗不衝突 ----------
        ctx, pg, errs = await open_page(b, 1280, 720, False, VET, seen='0.0.1', keep_notice=True)
        check('D 老玩家開新版本：首頁顯示更新公告，沒有報到視窗', await pg.locator('.cl-card').count() == 1 and not await dlg_open(pg))
        check('D 公告開著時尚未記錄報到', await sess(pg) is None)
        await pg.click('.cl-close'); await pg.wait_for_timeout(200)
        await to_select(pg)
        check('D 關閉公告後進入選航班：才彈出報到視窗，同時只有一個視窗', await dlg_open(pg) and await pg.locator('.cl-card').count() == 0 and await pg.locator('.overlay').count() == 1)
        check('D 沒有 JS 錯誤', not errs, errs)
        await ctx.close()

        # ---------- E. 第一天上班：選性別照舊；完成或跳過的工作階段不彈 ----------
        ctx, pg, errs = await open_page(b, 1280, 720, False, None)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(450)
        check('E 全新存檔：只出現「第一天上班」，沒有報到視窗', await pg.locator('.tut-intro').count() == 1 and not await dlg_open(pg))
        check('E 「第一天上班」仍有女／男地勤切換', await pg.locator('.tut-staff [data-tut-staff]').count() == 2)
        await pg.click('[data-tut-staff="m"]'); await pg.wait_for_timeout(250)
        check('E 第一天上班選男地勤並保存', (await save_of(pg))['staff'] == 'm')
        await pg.click('.tut-intro .u-ghost'); await pg.wait_for_timeout(200); await pg.click('.tut-intro .u-hold'); await pg.wait_for_timeout(1200)
        check('E 跳過教學：直接開始東京航班、本工作階段記為 tutorial', await pg.locator('.game2').count() == 1 and await sess(pg) == 'tutorial')
        await pg.click('.hpause'); await pg.click('text=放棄本班，回到首頁'); await pg.wait_for_timeout(400)
        await to_select(pg)
        check('E 跳過第一天上班的工作階段：進入選航班不彈報到視窗', not await dlg_open(pg) and await pg.locator('.fids-board').count() == 1)
        check('E 角落頭像仍可手動打開，顯示第一天上班選的男地勤', (await pg.click('[data-ui="checkin-entry"]')) is None and (await pg.wait_for_timeout(400)) is None and await dlg_open(pg) and await pg.get_attribute('[data-ck-staff="m"]', 'aria-pressed') == 'true')
        await ctx.close()
        # 「完成」第一天上班的路徑要完整走 5 位教學旅客，放在 tools/tutorial_playwright.py（完成後記為 tutorial、進選航班不彈）；
        # 這裡只確認「開始」教學本身不會提前記錄
        ctx, pg, errs = await open_page(b, 1280, 720, False, None)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(300)
        await pg.click('.tut-intro .u-start'); await pg.wait_for_timeout(800)
        check('E 開始第一天上班（尚未完成）：還沒記錄工作階段', await sess(pg) is None)
        await ctx.close()
        # 下一個工作階段（已跳過教學的存檔）→ 會彈
        ctx, pg, errs = await open_page(b, 1280, 720, False, {**VET, 'flights': 0, 'xp': 0, 'coins': 0, 'tutorial': 'skipped', 'owned': ['u_navy', 's_day'], 'uniform': 'u_navy'})
        await to_select(pg)
        check('E 之後新的工作階段：會正常彈出報到視窗', await dlg_open(pg))
        check('E 沒有 JS 錯誤', not errs, errs)
        await ctx.close()

        # ---------- F. 各尺寸版面（含 568×320） ----------
        for w, h, mob in VPS:
            ctx, pg, errs = await open_page(b, w, h, mob, VET)
            await to_select(pg)
            L = await pg.evaluate(LAYOUT)
            dialog_layout_checks(f'F 報到視窗 {w}×{h}', L, mob)
            await pg.screenshot(path=OUT + f'checkin_{w}x{h}.png')
            await tap(pg, '[data-ck-uniform="u_vintage"]', mob); await pg.wait_for_timeout(200)
            L = await pg.evaluate(LAYOUT)
            dialog_layout_checks(f'F 報到視窗（試穿＋幣不足）{w}×{h}', L, mob)
            bar = await pg.evaluate("(() => { const b = document.querySelector('[data-ui=\"checkin-buy\"]'); const r = b.getBoundingClientRect(); const c = document.querySelector('[data-ui=\"checkin-dialog\"]').getBoundingClientRect(); return { dis: b.disabled, inside: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom, h: r.height }; })()")
            check(f'F 報到視窗 {w}×{h}：試穿時購買按鈕在視窗內、幣不足時停用', bar['inside'] and bar['dis'], bar)
            await pg.screenshot(path=OUT + f'checkin_try_{w}x{h}.png')
            await tap(pg, '[data-ck-staff="m"]', mob)
            await tap(pg, '[data-ui="checkin-confirm"]', mob); await pg.wait_for_timeout(250)
            s = await save_of(pg)
            check(f'F {w}×{h}：觸控操作確認報到後制服還原、性別為男', not await dlg_open(pg) and s['uniform'] == 'u_summer' and s['staff'] == 'm', s)
            L = await pg.evaluate(LAYOUT)
            select_layout_checks(f'F 選航班 {w}×{h}', L, mob)
            await pg.screenshot(path=OUT + f'select_{w}x{h}.png')
            scroll_checks(f'F 選航班 {w}×{h}', await pg.evaluate(SCROLL))
            if mob:  # 捲到底的樣子（第 7 條完整）也存一張
                await pg.evaluate("document.querySelector('.fids-board').scrollTop = 1e6"); await pg.wait_for_timeout(150)
                await pg.screenshot(path=OUT + f'select_scrolled_{w}x{h}.png')
                await pg.evaluate("document.querySelector('.fids-board').scrollTop = 0"); await pg.wait_for_timeout(100)
            await tap(pg, '[data-ui="checkin-entry"]', mob); await pg.wait_for_timeout(400)
            check(f'F {w}×{h}：點角落頭像重新打開', await dlg_open(pg))
            check(f'F {w}×{h}：沒有 JS 錯誤', not errs, errs)
            await ctx.close()

        # 遊戲幣五位數：頂列不重疊
        for w, h in [(568, 320), (844, 390)]:
            ctx, pg, errs = await open_page(b, w, h, True, {**VET, 'coins': 99999})
            await to_select(pg); await tap(pg, '[data-ui="checkin-confirm"]', True)
            L = await pg.evaluate(LAYOUT)
            check(f'G 選航班 {w}×{h}：遊戲幣 99999 時角落頭像不與標題／遊戲幣重疊', not L['entryOverlap'] and not L['titleOverlap'], (L['entryOverlap'], L['titleOverlap']))
            await ctx.close()

        # 第一天上班彈窗版面（女／男切換仍完整）
        for w, h, mob in [(568, 320, True), (1280, 720, False)]:
            ctx, pg, errs = await open_page(b, w, h, mob, None)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(500)
            t = await pg.evaluate("(() => { const f = document.querySelector('.frame').getBoundingClientRect(); const r = document.querySelector('.tut-intro').getBoundingClientRect(); return r.left >= f.left - 1 && r.top >= f.top - 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1; })()")
            check(f'H 第一天上班 {w}×{h}：彈窗完整在畫面內、有女／男切換', t and await pg.locator('.tut-staff').count() == 1)
            await ctx.close()
        await b.close()
    n = sum(1 for _, c in results if not c)
    print(f'\nSUMMARY {len(results) - n}/{len(results)} PASS' + ('' if n == 0 else f', {n} FAIL'))
    sys.exit(1 if n else 0)

asyncio.run(main())
