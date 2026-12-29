"""櫃檯旅客對話泡泡不遮住掃描槍、登機證組別與說明完整顯示（Iris 2026-12-23）
用法：python3 tools/scanner_bubble_playwright.py <dist/index.html> <截圖資料夾>
檢查：
1. 櫃檯旅客說出各種台詞（含最長的「我們有一台娃娃車要在登機門托運。」）時，泡泡（含尾巴）不和掃描槍重疊，也不蓋到地勤、旅客頭部、
   最後登機廣播卡、頂部資訊卡，且不超出場景左右邊界。尺寸：568×320、640×360、667×375、740×360、844×390、932×430、1024×471、1280×720；一般時段與最後登機期間都檢查。
2. 登機證「第 N 組」「優先」與其他欄位文字不被卡片右緣切掉。
3. 掃描後請旅客稍候、旅客回到櫃檯時，說明不再顯示舊的「登機證確認完成…」，未掃描的提示（請先掃描登機證／請先與旅客對話）完整顯示。
用 ?speed=2 讓遊戲提供 window.__fmb（只在測試網址出現），只改畫面顯示用的旅客資料，不動規則。
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2].rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
SIZES = [(568, 320), (640, 360), (667, 375), (740, 360), (844, 390), (932, 430), (1024, 471), (1280, 720)]
LINES = ['我們有一台娃娃車要在登機門托運。', '這袋免稅伴手禮可以直接帶上機嗎？', '糟糕，登機證剛才放哪了？', '找到護照了！謝謝你！',
         '問題處理好了，謝謝！', '不好意思，可以協助我嗎？', 'Excuse me, could you help me?', '我的登機證在手機裡～', '那個……可以換座位嗎？',
         '等等我！還來得及嗎！', '請問這裡是去東京嗎？', '這是我的登機證。', '輪到我們這組了！', '麻煩了！', '您好～', '謝謝你！']
SAVE = {'coins': 500, 'xp': 3500, 'flights': 20, 'tutorialSeen': True, 'staff': 'm'}
DONE = '登機證確認完成，請核對登機組別'
results = []

async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

BUBBLE = """() => { const W = document.querySelector('.world-in'); const wr = W.getBoundingClientRect(); const sc = wr.width / 1280;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { x1: (b.left - wr.left) / sc, y1: (b.top - wr.top) / sc, x2: (b.right - wr.left) / sc, y2: (b.bottom - wr.top) / sc }; };
  const bub = document.querySelector('.pax2.active .bubble2'); if (!bub) return null;
  const B = rect(bub); const a = getComputedStyle(bub, '::after'); const bl = parseFloat(a.left);
  const tail = { x1: B.x1 + bl, x2: B.x1 + bl + 14, y1: B.y2, y2: B.y2 + 12 };
  const raw = (e) => { const b = e.getBoundingClientRect(); return { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom }; };
  const vis = (s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map(rect);
  // 頂部資訊列不在場景層（縮放不同），改用畫面座標比較
  const hud = [...document.querySelectorAll('.hud2 .hcard, .hud2 .hud-mission, .hud2 button')].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map(raw);
  const world = document.querySelector('.world').getBoundingClientRect();
  return { B, tail, text: bub.textContent, scanner: rect(document.querySelector('.scanner3')), staff: rect(document.querySelector('.staff3')),
    pax: rect(document.querySelector('.pax2.active .pax2-img')), fc: vis('.fc-card'), hud, Bs: raw(bub),
    wl: (world.left - wr.left) / sc, wr: (world.right - wr.left) / sc }; }"""

PASS = """() => { const pass = document.querySelector('.pass2').getBoundingClientRect(); const out = [];
  for (const c of document.querySelectorAll('.ps-grid > div')) for (const el of [c.querySelector('label'), c.querySelector('b')]) {
    const rg = document.createRange(); rg.selectNodeContents(el); const t = rg.getBoundingClientRect();
    out.push({ t: el.innerText, clipped: t.right > pass.right - 1 || t.left < pass.left + 1 || el.scrollWidth > el.clientWidth + 1 }); }
  const n = document.querySelector('.ps-note');
  return { cells: out, note: n.textContent, stamp: document.querySelector('.stamp')?.textContent,
    noteCut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1 }; }"""

def inter(a, b, pad=0):
    return bool(a and b) and a['x1'] < b['x2'] + pad and b['x1'] < a['x2'] + pad and a['y1'] < b['y2'] + pad and b['y1'] < a['y2'] + pad

def head(p):
    return {'x1': p['x1'], 'x2': p['x2'], 'y1': p['y1'], 'y2': p['y1'] + (p['y2'] - p['y1']) * 0.45}

async def start(b, w, h):
    mob = w < 1200
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=mob, is_mobile=mob, device_scale_factor=2)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + FILE + '?speed=2'); await pg.wait_for_timeout(150)
    await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify(%s)); localStorage.setItem('fmb_seen_notice_stable','9.9.9')" % json.dumps(SAVE))
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
    await pg.wait_for_function("() => window.__fmb && __fmb.pax.some((p) => p.state === 'counter')", timeout=15000)
    await pg.wait_for_timeout(1500)
    return ctx, pg, errs

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for (w, h) in SIZES:
            size = f'{w}x{h}'
            ctx, pg, errs = await start(b, w, h)
            # 1. 泡泡與掃描槍
            for fc in [False, True]:
                await pg.evaluate("(f) => { __fmb.finalCalled = f; }", fc); await pg.wait_for_timeout(300)
                bad = []
                for line in LINES:
                    await pg.evaluate("(l) => { __fmb.pax.find((x) => x.state === 'counter').line = l; }", line); await pg.wait_for_timeout(300)
                    m = await pg.evaluate(BUBBLE)
                    if not m: bad.append([line, 'no bubble']); continue
                    probs = []
                    if inter(m['B'], m['scanner'], 2) or inter(m['tail'], m['scanner']): probs.append('scanner')
                    if inter(m['B'], m['staff']): probs.append('staff')
                    if inter(m['B'], head(m['pax'])): probs.append('face')
                    if any(inter(m['B'], f) for f in m['fc']): probs.append('final-call')
                    if any(inter(m['Bs'], c) for c in m['hud']): probs.append('hud')
                    if m['B']['x1'] < m['wl'] - 1 or m['B']['x2'] > m['wr'] + 1: probs.append('offscreen')
                    if probs: bad.append([line, probs])
                await pg.evaluate("(l) => { __fmb.pax.find((x) => x.state === 'counter').line = l; }", LINES[0]); await pg.wait_for_timeout(300)
                await pg.screenshot(path=f"{OUT}{size}_{'finalcall' if fc else 'normal'}_long.png")
                check(f'{size}{"（最後登機期間）" if fc else ""}：{len(LINES)} 種櫃檯台詞的泡泡都不遮住掃描槍、地勤、旅客頭部、廣播卡與頂部資訊，也不出界', not bad, bad)
            await pg.evaluate("() => { __fmb.finalCalled = false; }")
            # 2. 登機證組別
            bad = []
            for grp in [0, 1, 2, 3, 4, 5]:
                await pg.evaluate("(g) => { const p = __fmb.pax.find((x) => x.state === 'counter'); p.group = g; p.featured = undefined; p.need = null; }", grp)
                await pg.wait_for_timeout(250)
                m = await pg.evaluate(PASS)
                cl = [c['t'] for c in m['cells'] if c['clipped']]
                if cl: bad.append([grp, cl])
            await pg.locator('.pass2').screenshot(path=f'{OUT}{size}_pass.png')
            check(f'{size}：登機證優先與第 1～5 組、其他欄位都不被卡片切掉', not bad, bad)
            # 3. 說明文字
            await pg.evaluate("(d) => { const p = __fmb.pax.find((x) => x.state === 'counter'); p.group = 3; p.scanned = false; p.note = d; p.holdCount = 1; }", DONE)
            await pg.wait_for_timeout(250)
            m = await pg.evaluate(PASS)
            check(f'{size}：掃描後稍候再回來的旅客顯示「請先掃描登機證」，不再顯示舊的「登機證確認完成」', m['note'] == '請先掃描登機證' and m['stamp'] == '尚未掃描', m)
            await pg.locator('.pass2').screenshot(path=f'{OUT}{size}_note_held.png')
            await pg.evaluate("(d) => { const p = __fmb.pax.find((x) => x.state === 'counter'); p.note = d; p.featured = 'grandma'; p.talked = false; }", DONE)
            await pg.wait_for_timeout(250)
            m = await pg.evaluate(PASS)
            check(f'{size}：有話想說的旅客顯示「旅客有話想說，請先與旅客對話」且完整可見', m['note'] == '旅客有話想說，請先與旅客對話' and not m['noteCut'], m)
            await pg.locator('.pass2').screenshot(path=f'{OUT}{size}_note_talk.png')
            await pg.evaluate("() => { const p = __fmb.pax.find((x) => x.state === 'counter'); p.note = '等候第 3 組開始登機'; p.featured = undefined; }")
            await pg.wait_for_timeout(250)
            m = await pg.evaluate(PASS)
            check(f'{size}：稍候原因「等候第 3 組開始登機」保留且完整可見', m['note'] == '等候第 3 組開始登機' and not m['noteCut'], m)
            check(f'{size}：沒有頁面錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    n = sum(1 for _, c in results if c)
    print(f'{n}/{len(results)} passed')
    sys.exit(0 if n == len(results) else 1)

asyncio.run(main())
