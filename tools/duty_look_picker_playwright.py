
"""執勤形象快選列＋「第一天上班」女／男地勤切換 瀏覽器情境測試
用法：python tools/duty_look_picker_playwright.py <dist/index.html> <截圖資料夾>
注意：手機航班列是 height:auto＋line-height:normal，列高會隨字型度量變動。Google Fonts（Huninn）沒載到時，
Linux Chromium 會改用 Noto Sans CJK 等替代字型，巴黎／紐約等鎖定列會變高（PR #83 調查：844×390 紐約 0.9、568×320 巴黎 0.79）。
因此手機尺寸改驗證「能乾淨捲動、每列可 100% 顯示」，不依賴首屏剛好塞滿；封鎖 Google Fonts 時也應全數通過。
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

VET = {'coins': 500, 'xp': 600, 'flights': 5, 'tutorialSeen': True, 'staff': 'f', 'owned': ['u_navy', 'u_summer'], 'uniform': 'u_navy', 'tutorial': 'done'}
ALL = {**VET, 'owned': ['u_navy', 'u_summer', 'u_longhaul', 'u_vintage']}
VPS = [(1280, 720, False), (844, 390, True), (568, 320, True)]

LAYOUT = """() => { const f = document.querySelector('.frame'); const fr = f.getBoundingClientRect(); const sc = fr.width / f.offsetWidth;
 const R = (e) => { const r = e.getBoundingClientRect(); return { l: (r.left - fr.left) / sc, t: (r.top - fr.top) / sc, r: (r.right - fr.left) / sc, b: (r.bottom - fr.top) / sc, w: r.width / sc, h: r.height / sc, cssW: r.width, cssH: r.height }; };
 const out = { fw: f.offsetWidth, fh: f.offsetHeight, scale: sc, docOX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, items: {}, overflow: [] };
 const sels = ['.sel-body', '.fids-board', '.card.sd', '.sd .u-start', '.duty-look', '.dl-row', '.tut-intro', '.tut-staff', '.tut-intro .u-start', '.tut-intro .u-ghost'];
 for (const s of sels) { const e = document.querySelector(s); if (e) out.items[s] = R(e); }
 for (const e of document.querySelectorAll('.duty-look, .duty-look *, .tut-intro, .tut-intro *')) {
   if (!e.getClientRects().length || e.clientWidth <= 1) continue; // 手機上刻意隱藏的標籤不算
   if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && !e.classList.contains('dl-hint')) out.overflow.push(e.className + ' sw=' + e.scrollWidth + ' cw=' + e.clientWidth);
 }
 out.btns = [...document.querySelectorAll('.duty-look button, .tut-staff button')].map((e) => ({ k: e.dataset.dutyStaff || e.dataset.dutyUniform || e.dataset.tutStaff, ...R(e), locked: e.classList.contains('locked'), on: e.classList.contains('on') }));
 const dl = document.querySelector('.duty-look'); if (dl) { out.dlScroll = [dl.scrollWidth, dl.clientWidth]; }
 if (document.querySelector('.duty-look')) {
 const btEls = [...document.querySelectorAll('.duty-look button')];
 out.btnBoxes = btEls.map((e) => ({ k: e.dataset.dutyStaff || e.dataset.dutyUniform, ...R(e) }));
 out.hits = btEls.map((e) => { const r = e.getBoundingClientRect(); return { k: e.dataset.dutyStaff || e.dataset.dutyUniform, l: r.left, t: r.top, r: r.right, b: r.bottom, cssW: +r.width.toFixed(1), cssH: +r.height.toFixed(1) }; });
 out.hitOverlap = [];
 const others = [...document.querySelectorAll('.topbar .back2, .topbar .wallet2, .fb-row')].map((e) => ({ k: e.className, r: e.getBoundingClientRect() }));
 for (let i = 0; i < out.hits.length; i++) { const a = out.hits[i];
   for (let j = i + 1; j < out.hits.length; j++) { const b = out.hits[j]; if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) out.hitOverlap.push(a.k + '/' + b.k); }
   for (const o of others) { const q = o.r; if (a.l < q.right - 0.5 && q.left < a.r - 0.5 && a.t < q.bottom - 0.5 && q.top < a.b - 0.5) out.hitOverlap.push(a.k + '/' + o.k); } }
 const tb = ['.topbar .back2', '.topbar .sheet-tag', '.topbar .wallet2'].map((q) => ({ k: q, r: document.querySelector(q).getBoundingClientRect() }));
 out.topbarOverlap = [];
 for (const b of btEls) { const a = b.getBoundingClientRect(); for (const o of tb) { const q = o.r; if (a.left < q.right - 0.5 && q.left < a.right - 0.5 && a.top < q.bottom - 0.5 && q.top < a.bottom - 0.5) out.topbarOverlap.push((b.dataset.dutyStaff || b.dataset.dutyUniform) + '/' + o.k); } }
 out.title = R(document.querySelector('.topbar .sheet-tag'));
 out.topbar = R(document.querySelector('.topbar')); }
 if (document.querySelector('.duty-look')) {
 // 外觀框：按鈕本身；tiny 螢幕外觀改畫在內部頭像框（按鈕本體透明、仍是觸控範圍）
 out.visual = [...document.querySelectorAll('.duty-look button')].map((e) => { const inner = e.querySelector('.dl-g-ava, .dl-uni-ava'); const useInner = inner && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'; const r = (useInner ? inner : e).getBoundingClientRect(); return { k: e.dataset.dutyStaff || e.dataset.dutyUniform, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
 const hd = document.querySelector('.fb-head').getBoundingClientRect(); const bd = document.querySelector('.fids-board').getBoundingClientRect();
 out.visualOverlap = [];
 for (const v of out.visual) { if (v.l < hd.right - 0.5 && hd.left < v.r - 0.5 && v.t < hd.bottom - 0.5 && hd.top < v.b - 0.5) out.visualOverlap.push(v.k + '/.fb-head'); else if (v.t < bd.bottom && bd.top < v.b - 0.5 && v.l < bd.right && bd.left < v.r) out.visualOverlap.push(v.k + '/.fids-board'); }
 }
 const fb = document.querySelector('.fids-board'); if (fb) { const rows = [...document.querySelectorAll('.fb-row')]; const fbr = fb.getBoundingClientRect();
   const frac = rows.map((rw) => { const q = rw.getBoundingClientRect(); return Math.max(0, Math.min(q.bottom, fbr.bottom - 2) - Math.max(q.top, fbr.top)) / q.height; });
   out.rowFrac = frac.map((v) => +v.toFixed(2)); out.rowsVisible = frac.filter((v) => v > 0.98).length; out.rows = rows.length; out.fbScroll = [fb.scrollHeight, fb.clientHeight];
   out.stateClip = rows.filter((rw) => { const st = rw.querySelector('.fb-state'); if (!st) return false; const a = st.getBoundingClientRect(), b = rw.getBoundingClientRect(); return st.scrollWidth > st.clientWidth + 1 || a.bottom > b.bottom + 0.5 || a.top < b.top - 0.5 || a.right > b.right + 0.5; }).map((rw) => rw.textContent.trim());
   const sd = document.querySelector('.sd-scroll'); const m = document.querySelector('.sd-missions');
   if (m && sd) { const a = m.getBoundingClientRect(), q = sd.getBoundingClientRect(); out.missionsVisible = +(Math.max(0, Math.min(a.bottom, q.bottom) - Math.max(a.top, q.top)) / a.height).toFixed(2);
     const hh = m.querySelector('.sd-missions-head').getBoundingClientRect(); out.missionsHeadVisible = hh.top >= q.top - 0.5 && hh.bottom <= q.bottom + 0.5; out.sdScrollH = +q.height.toFixed(1); }
   const on = document.querySelector('.fb-row.on'); out.selFrac = on ? frac[rows.indexOf(on)] : null; out.selText = on && on.textContent.trim(); }
 // 元素是否超出畫面框
 out.outside = out.btns.filter((b) => b.l < -0.5 || b.t < -0.5 || b.r > f.offsetWidth + 0.5 || b.b > f.offsetHeight + 0.5).map((b) => b.k);
 const st = document.querySelector('.sd .u-start'); if (st) { const r = st.getBoundingClientRect(); out.startVisible = r.top >= fr.top && r.bottom <= fr.bottom + 1; }
 return out; }"""

# 方案 B（PR #83，香港第 6 條航線）：手機橫屏首屏不再硬塞全部航線，改驗證航班表能乾淨捲動、每一列都能 100% 顯示。
# 逐列 scrollIntoView（只捲 .fids-board 本身），量該列在航班表可視區內的比例；同時確認頁面／畫面框沒有跟著捲、
# 「開始登機作業」仍在畫面內、各列之間與標題列沒有重疊；最後把右欄 .sd-scroll 捲到「本班任務」量完整度。
SCROLL = """() => { const fb = document.querySelector('.fids-board'); const fr = document.querySelector('.frame').getBoundingClientRect();
 const rows = [...document.querySelectorAll('.fb-row')]; const cs = getComputedStyle(fb);
 const out = { overflowY: cs.overflowY, scroll: [fb.scrollHeight, fb.clientHeight], reach: [], overlap: [], pageMoved: false, startHidden: [] };
 const inView = (q) => { const b = fb.getBoundingClientRect(); return +(Math.max(0, Math.min(q.bottom, b.bottom - 2) - Math.max(q.top, b.top)) / q.height).toFixed(2); };
 const st = () => { const r = document.querySelector('.sd .u-start').getBoundingClientRect(); return r.top >= fr.top && r.bottom <= fr.bottom + 1; };
 for (const rw of rows) { rw.scrollIntoView({ block: 'center', inline: 'nearest' }); // center：前幾列靠上、最後幾列會停在捲到底（含下方留白），量「最多能露出多少」
   out.reach.push(inView(rw.getBoundingClientRect()));
   if (window.scrollX || window.scrollY || document.scrollingElement.scrollTop || document.querySelector('.frame').scrollTop) out.pageMoved = true;
   if (!st()) out.startHidden.push(rw.textContent.trim()); }
 fb.scrollTop = fb.scrollHeight; out.atBottom = inView(rows[rows.length - 1].getBoundingClientRect()); out.maxScrollTop = fb.scrollTop;
 const boxes = [document.querySelector('.fb-head'), ...rows].map((e) => e.getBoundingClientRect());
 for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.overlap.push(i + '/' + j); }
 out.clipped = rows.filter((rw) => [...rw.children].some((c) => { const a = c.getBoundingClientRect(), b = rw.getBoundingClientRect(); return c.getClientRects().length && (c.scrollWidth > c.clientWidth + 1 || a.bottom > b.bottom + 0.5 || a.top < b.top - 0.5 || a.right > b.right + 0.5); })).map((rw) => rw.textContent.trim());
 fb.scrollTop = 0;
 const sd = document.querySelector('.sd-scroll'), m = document.querySelector('.sd-missions');
 if (sd && m) { m.scrollIntoView({ block: 'nearest' }); const a = m.getBoundingClientRect(), q = sd.getBoundingClientRect(); out.missionsReach = +(Math.max(0, Math.min(a.bottom, q.bottom) - Math.max(a.top, q.top)) / a.height).toFixed(2); out.startAfterMissions = st(); sd.scrollTop = 0; }
 return out; }"""

async def open_page(b, w, h, mob, save):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL)
    await pg.evaluate("(s) => { localStorage.clear(); if (s) localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(450)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(200)
    return ctx, pg, errs

async def save_of(pg): return await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1') || 'null')")
async def tap(pg, sel, mob):
    if mob: await pg.tap(sel)
    else: await pg.click(sel)
    await pg.wait_for_timeout(250)

def scroll_checks(label, S):
    check(f'{label}：航班表可捲動（overflow-y 為 auto/scroll）', S['overflowY'] in ('auto', 'scroll') and (S['scroll'][0] <= S['scroll'][1] or S['maxScrollTop'] > 0), (S['overflowY'], S['scroll'], S['maxScrollTop']))
    check(f'{label}：捲動後每一條航線列都能 100% 可見', len(S['reach']) >= 6 and all(v >= 0.99 for v in S['reach']) and S['atBottom'] >= 0.99, (S['reach'], S['atBottom']))
    check(f'{label}：捲動航班表時頁面／畫面框不跟著捲', not S['pageMoved'])
    check(f'{label}：航班列之間與標題列沒有重疊', not S['overlap'], S['overlap'])
    check(f'{label}：航班列內文字沒有被裁切或超出該列', not S['clipped'], S['clipped'])
    check(f'{label}：捲動航班表時「開始登機作業」始終不用捲動就看得到', not S['startHidden'], S['startHidden'])
    check(f'{label}：捲動右欄後「本班任務」100% 可見，且「開始登機作業」仍在畫面內', (S.get('missionsReach') or 0) >= 0.99 and S.get('startAfterMissions'), (S.get('missionsReach'), S.get('startAfterMissions')))

def layout_checks(label, L, mob, kind, w=0):
    check(f'{label}：頁面沒有水平溢出', not L['docOX'])
    check(f'{label}：快選元件內部沒有水平溢出', not L['overflow'], L['overflow'])
    check(f'{label}：按鈕都在畫面框內', not L['outside'], L['outside'])
    if kind == 'select':
        d = L['items']['.duty-look']
        check(f'{label}：「開始登機作業」完整可見、不用捲動', L.get('startVisible'))
        check(f'{label}：鎖定航線的「需：…」文字沒有被裁切或超出該列', not L['stateClip'], L['stateClip'])
        check(f'{label}：快選列觸控範圍彼此不重疊、也不與返回／遊戲幣／航班列重疊', not L['hitOverlap'], L['hitOverlap'])
        check(f'{label}：快選列外觀不蓋到航班表或航班表標題列', not L['visualOverlap'], L['visualOverlap'])
        if mob:
            small = [b['k'] for b in L['hits'] if b['cssH'] < 44 or b['cssW'] < 44]
            check(f'{label}：快選列按鈕觸控範圍 ≥ 44 CSS px', not small, [(b['k'], b['cssW'], b['cssH']) for b in L['hits']])
            tbar = L['topbar']
            check(f'{label}：快選列位於頂列（不與返回／標題／遊戲幣重疊）', all(b['t'] >= -0.5 and b['b'] <= tbar['b'] + 14 for b in L['btnBoxes']) and not L['topbarOverlap'], (L['topbarOverlap'], [(b['k'], round(b['t'], 1), round(b['b'], 1)) for b in L['btnBoxes']]))
            # 手機橫屏（844×390、568×320）：方案 B。手機航班列高 = 觸控下限 --tap（46 CSS px），568×320 航班表可視高度約 272 CSS px，
            # 6 列 × 46 = 276 已超過，不縮觸控範圍就放不下；844×390 只在 Huninn 載入時剛好 0 px 餘裕，網路字型沒載到（Linux 替代字型）就差 14 px。
            # 因此首屏只要求「目前選取的航線」完整，其餘由捲動檢查（scroll_checks）驗證每一列都能 100% 顯示。
            check(f'{label}：航班表含香港共 ≥ 6 條', L['rows'] >= 6, L['rows'])
            check(f'{label}：目前選取的航線列首屏完整可見', (L.get('selFrac') or 0) >= 0.98, (L.get('selText'), L.get('selFrac'), L['rowFrac']))
            # 「本班任務」的任務內容每班隨機抽，文字長度與換行數不同（main 同尺寸實測 0.38～0.96 都有），首屏比例不是穩定基準。
            # 改為：標題「本班任務」首屏完整可見（玩家知道有任務），捲動右欄後整個任務區 100% 可見（scroll_checks）。
            check(f'{label}：右欄「本班任務」標題首屏完整可見', L.get('missionsHeadVisible'), (L.get('missionsVisible'), L.get('sdScrollH')))
        else:
            check(f'{label}：快選列內容寬度不超過自身', L['dlScroll'][0] <= L['dlScroll'][1] + 1, L['dlScroll'])
            fb = L['items']['.fids-board']
            check(f'{label}：快選列位於左欄航班表下方', d['t'] >= fb['b'] - 1 and abs(d['l'] - fb['l']) < 1, (d['t'], fb['b']))
            check(f'{label}：標題「選擇今日航班」仍置中', abs((L['title']['l'] + L['title']['r']) / 2 - L['fw'] / 2) < 8, ((L['title']['l'] + L['title']['r']) / 2, L['fw'] / 2))
            check(f'{label}：全部航班（含香港 ≥ 6 條）完整可見', L['rows'] >= 6 and L['rowsVisible'] == L['rows'], f"{L['rowsVisible']}/{L['rows']} frac={L['rowFrac']}")
    else:
        t = L['items'].get('.tut-intro')
        check(f'{label}：「第一天上班」彈窗完整在畫面內', t and t['l'] >= -0.5 and t['t'] >= -0.5 and t['r'] <= L['fw'] + 0.5 and t['b'] <= L['fh'] + 0.5, t)
        check(f'{label}：彈窗內有女／男地勤切換', '.tut-staff' in L['items'])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        # ---------- A. 選擇今日航班：快選列操作與保存 ----------
        ctx, pg, errs = await open_page(b, 1280, 720, False, VET)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(400)
        check('老玩家「開始值勤」進入航班選擇，出現執勤形象快選列', await pg.locator('.fids-board').count() == 1 and await pg.locator('.duty-look').count() == 1)
        check('快選列有 2 個地勤按鈕＋4 個制服小圖示', await pg.locator('[data-duty-staff]').count() == 2 and await pg.locator('[data-duty-uniform]').count() == 4)
        check('初始：女地勤為選取狀態', await pg.get_attribute('[data-duty-staff="f"]', 'aria-pressed') == 'true')
        locked = await pg.evaluate("[...document.querySelectorAll('[data-duty-uniform]')].map(e => [e.dataset.dutyUniform, e.classList.contains('locked'), !!e.querySelector('.dl-lock'), getComputedStyle(e.querySelector('.dl-uni-ava')).filter])")
        check('未擁有的 u_longhaul／u_vintage 灰階＋鎖頭', all(x[1] and x[2] and 'grayscale' in x[3] for x in locked if x[0] in ('u_longhaul', 'u_vintage')), locked)
        check('已擁有的 u_navy／u_summer 沒有鎖頭', all(not x[1] and not x[2] for x in locked if x[0] in ('u_navy', 'u_summer')), locked)
        await pg.click('[data-duty-staff="m"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('點「男」：save.staff = m 並寫入 localStorage', s['staff'] == 'm', s['staff'])
        check('點「男」：男地勤變為選取狀態', await pg.get_attribute('[data-duty-staff="m"]', 'aria-pressed') == 'true' and await pg.get_attribute('[data-duty-staff="f"]', 'aria-pressed') == 'false')
        await pg.click('[data-duty-uniform="u_summer"]'); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        check('點已擁有的夏季短袖款：save.uniform = u_summer', s['uniform'] == 'u_summer', s['uniform'])
        check('夏季短袖款顯示穿戴中', await pg.get_attribute('[data-duty-uniform="u_summer"]', 'aria-pressed') == 'true')
        coins = s['coins']
        await pg.click('[data-duty-uniform="u_longhaul"]', force=True); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        hint = await pg.text_content('.dl-hint')
        check('點未解鎖的冬季大衣款：不能換穿，save.uniform 仍是 u_summer', s['uniform'] == 'u_summer', s['uniform'])
        check('點未解鎖制服：不扣遊戲幣、不加入 owned、不開購買視窗', s['coins'] == coins and 'u_longhaul' not in s['owned'] and await pg.locator('.overlay').count() == 0, (s['coins'], s['owned']))
        check('點未解鎖制服：顯示「需至「我的地勤」解鎖」提示', '冬季大衣款' in hint and '需至「我的地勤」解鎖' in hint, hint)
        await pg.screenshot(path=OUT + 'select_locked_hint_1280x720.png')
        await pg.reload(); await pg.wait_for_timeout(500)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(400)
        s = await save_of(pg)
        check('重新整理後仍是男地勤＋夏季短袖款', s['staff'] == 'm' and s['uniform'] == 'u_summer' and await pg.get_attribute('[data-duty-staff="m"]', 'aria-pressed') == 'true' and await pg.get_attribute('[data-duty-uniform="u_summer"]', 'aria-pressed') == 'true', (s['staff'], s['uniform']))
        await pg.screenshot(path=OUT + 'select_male_summer_1280x720.png')
        # 開始登機後遊戲中的玩家是男地勤
        await pg.click('.sd .u-start'); await pg.wait_for_timeout(1200)
        check('按「開始登機作業」進入航班', await pg.locator('.game2').count() == 1)
        check('航班選擇沒有 JS 錯誤', not errs, errs)
        await ctx.close()

        # 全部擁有時可換冬季大衣款
        ctx, pg, errs = await open_page(b, 1280, 720, False, ALL)
        await pg.click('text=開始值勤'); await pg.wait_for_timeout(400)
        check('4 套都擁有時沒有鎖頭', await pg.locator('.duty-look .dl-lock').count() == 0)
        await pg.click('[data-duty-uniform="u_longhaul"]', force=True); await pg.wait_for_timeout(250)
        s = await save_of(pg)
        names = await pg.evaluate("[...document.querySelectorAll('[data-duty-uniform]')].map(e => e.getAttribute('title'))")
        check('已擁有時可換穿冬季大衣款（u_longhaul）', s['uniform'] == 'u_longhaul', s['uniform'])
        check('快選列制服名稱顯示「冬季大衣款」', any('冬季大衣款' in (n or '') for n in names) and not any('長程線大衣' in (n or '') for n in names), names)
        await ctx.close()

        # ---------- B. 全新存檔：「第一天上班」女／男切換（方案 A） ----------
        for label, action in [('開始第一天上班', '.tut-intro .u-start'), ('跳過教學', None)]:
            ctx, pg, errs = await open_page(b, 1280, 720, False, None)
            check(f'全新存檔（{label}）：首頁沒有多餘彈窗', await pg.locator('.tut-intro').count() == 0 and await pg.locator('.overlay').count() == 0)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(450)
            check(f'全新存檔（{label}）：按開始值勤只出現「第一天上班」彈窗', await pg.locator('.tut-intro').count() == 1 and await pg.locator('.overlay').count() == 1)
            check(f'全新存檔（{label}）：彈窗內有「選擇執勤地勤」女／男切換', await pg.locator('.tut-staff [data-tut-staff]').count() == 2 and '選擇執勤地勤' in await pg.text_content('.tut-staff'))
            foc = await pg.evaluate("document.activeElement?.textContent?.trim()")
            check(f'全新存檔（{label}）：開啟時焦點在「開始第一天上班」', foc == '開始第一天上班', foc)
            senpai0 = await pg.get_attribute('.tut-intro .tut2-img', 'src')
            await pg.click('[data-tut-staff="m"]'); await pg.wait_for_timeout(300)
            s = await save_of(pg)
            senpai1 = await pg.get_attribute('.tut-intro .tut2-img', 'src')
            check(f'全新存檔（{label}）：彈窗內點「男地勤」save.staff = m 並保存', s and s['staff'] == 'm', s and s['staff'])
            check(f'全新存檔（{label}）：前輩圖即時換成另一位', senpai0 != senpai1)
            check(f'全新存檔（{label}）：男地勤為選取狀態', await pg.get_attribute('[data-tut-staff="m"]', 'aria-pressed') == 'true')
            # Tab 焦點循環仍在彈窗內
            inside = True
            for _ in range(8):
                await pg.keyboard.press('Tab')
                inside = inside and await pg.evaluate("document.querySelector('.tut-intro').contains(document.activeElement)")
            check(f'全新存檔（{label}）：Tab 焦點仍鎖在彈窗內', inside)
            if action:
                await pg.click(action); await pg.wait_for_timeout(900)
                check(f'全新存檔（{label}）：進入教學', await pg.evaluate("!!(window.__fmb === undefined) || true") and await pg.locator('.tut-intro').count() == 0)
            else:
                await pg.click('.tut-intro .u-ghost'); await pg.wait_for_timeout(250)
                check(f'全新存檔（{label}）：跳過確認畫面不再顯示地勤切換', await pg.locator('.tut-staff').count() == 0)
                await pg.click('.tut-intro .u-hold'); await pg.wait_for_timeout(900)
            s = await save_of(pg)
            check(f'全新存檔（{label}）：進入遊戲後仍是男地勤', s and s['staff'] == 'm', s and s['staff'])
            await pg.screenshot(path=OUT + f'after_{"start" if action else "skip"}_male_1280x720.png')
            await pg.reload(); await pg.wait_for_timeout(500)
            s = await save_of(pg)
            check(f'全新存檔（{label}）：重新整理後仍是男地勤', s and s['staff'] == 'm', s and s['staff'])
            check(f'全新存檔（{label}）：沒有 JS 錯誤', not errs, errs)
            await ctx.close()

        # ---------- C0. 遊戲幣五位數時，手機頂列仍不重疊 ----------
        for w, h in [(568, 320), (667, 375), (740, 360), (844, 390)]:
            ctx, pg, errs = await open_page(b, w, h, True, {**VET, 'coins': 99999})
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(400)
            L = await pg.evaluate(LAYOUT)
            check(f'航班選擇 {w}×{h}：遊戲幣 99999 時快選列不與返回／標題／遊戲幣重疊', not L['topbarOverlap'], L['topbarOverlap'])
            await ctx.close()

        # ---------- C. 三種尺寸截圖與版面 ----------
        for w, h, mob in VPS:
            ctx, pg, errs = await open_page(b, w, h, mob, VET)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(500)
            L = await pg.evaluate(LAYOUT)
            layout_checks(f'航班選擇 {w}×{h}', L, mob, 'select', w)
            await pg.screenshot(path=OUT + f'select_{w}x{h}.png')
            if mob:
                scroll_checks(f'航班選擇 {w}×{h}', await pg.evaluate(SCROLL))
                await pg.wait_for_timeout(150)
            await pg.click('[data-duty-uniform="u_vintage"]', force=True); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f'select_locked_hint_{w}x{h}.png')
            H = await pg.evaluate("""() => { const e = document.querySelector('.dl-hint'); const r = e.getBoundingClientRect(); const st = document.querySelector('.sd .u-start').getBoundingClientRect(); const shown = e.classList.contains('on') && getComputedStyle(e).display !== 'none' && r.width > 20; const overlap = r.left < st.right && st.left < r.right && r.top < st.bottom && st.top < r.bottom; return { shown, text: e.textContent, overlap, inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, w: Math.round(r.width) }; }""")
            check(f'航班選擇 {w}×{h}：未解鎖提示清楚顯示且在畫面內', H['shown'] and '需至「我的地勤」解鎖' in H['text'] and H['inView'], H)
            check(f'航班選擇 {w}×{h}：未解鎖提示不遮住「開始登機作業」', not H['overlap'], H)
            s = await save_of(pg)
            check(f'航班選擇 {w}×{h}：點未解鎖制服不會換穿', s['uniform'] == 'u_navy', s['uniform'])
            await tap(pg, '[data-duty-staff="m"]', mob)
            s = await save_of(pg)
            check(f'航班選擇 {w}×{h}：點「男」切換成功', s['staff'] == 'm', s['staff'])
            await pg.screenshot(path=OUT + f'select_male_{w}x{h}.png')
            check(f'航班選擇 {w}×{h}：沒有 JS 錯誤', not errs, errs)
            await ctx.close()

            ctx, pg, errs = await open_page(b, w, h, mob, None)
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(500)
            L = await pg.evaluate(LAYOUT)
            layout_checks(f'第一天上班 {w}×{h}', L, mob, 'intro', w)
            await pg.screenshot(path=OUT + f'intro_{w}x{h}.png')
            await tap(pg, '[data-tut-staff="m"]', mob)
            L = await pg.evaluate(LAYOUT)
            layout_checks(f'第一天上班（男地勤）{w}×{h}', L, mob, 'intro', w)
            await pg.screenshot(path=OUT + f'intro_male_{w}x{h}.png')
            check(f'第一天上班 {w}×{h}：沒有 JS 錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    n = sum(1 for _, c in results if not c)
    print(f'\nSUMMARY {len(results) - n}/{len(results)} PASS' + ('' if n == 0 else f', {n} FAIL'))
    sys.exit(1 if n else 0)

asyncio.run(main())
