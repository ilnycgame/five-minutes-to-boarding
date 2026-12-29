#!/usr/bin/env python3
# Issue #65（Iris 2026-12-22）：輕量版關艙通報＋結算三維評分明細 瀏覽器測試
# 用法：
#   npm run build:qa
#   python3 tools/gate_close_report_breakdown_playwright.py dist-qa/index.html <截圖資料夾>
# 每個尺寸（桌機 1280x800、手機橫向 932x430／844x390／740x360／667x375／568x320）：
#   1. 關艙名單全部處理完（拉客＋2 件行李逐件回報）→ 停在「通報裝載組與督導並關艙」，不自動結算
#   2. 等按鈕期間延誤小字與 closeDelay 都不變（doneAt 已鎖定）
#   3. 按下（連點兩次）→ 按鈕停用、顯示「裝載組與督導已確認關艙」→ 約 550ms 進結算，只結算一次
#   4. 結算細節顯示 準時性／服務品質／安保程序 三塊，無溢出、無重疊
# 另外桌機跑一次 0 件行李：按鈕為「通報督導並關艙」。
import asyncio, sys, os, time
from playwright.async_api import async_playwright

QA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/gc_report_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
PASS = FAIL = 0

async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    global PASS, FAIL
    if cond: PASS += 1; print('PASS', name)
    else: FAIL += 1; print('FAIL', name, info)

SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'achievements': ['first', 'stroller']}
VIEWPORTS = [(1280, 800), (932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]

async def ev(pg, js, arg=None): return await pg.evaluate(js, arg)
async def wait(pg, js, timeout=20000): await pg.wait_for_function(js, timeout=timeout)

async def fixture(b, query, vp, mob):
    ctx = await b.new_context(viewport=vp, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + QA + '?speed=1.001&qa=noshow&' + query); await pg.wait_for_timeout(100)
    await pg.evaluate("(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", SV)
    await pg.reload(); await pg.wait_for_timeout(350)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close'); await pg.wait_for_timeout(150)
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row:has-text("紐約")'); await pg.click('text=開始登機作業')
    await wait(pg, "() => window.__fmb && __fmb.pax.length > 0")
    await wait(pg, "() => !!__fmb.clue", 10000); await pg.wait_for_timeout(250)
    return ctx, pg, errs

async def to_close(pg):
    """倒數歸零直接關門（場內旅客視為已處理完；延長登機在 overtime_playwright.py 測）"""
    await ev(pg, "__fmb.pax.forEach((p) => { if ((p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') && !p.boarded) { p.state = 'leaving'; p.returnAt = undefined; p.denyAt = undefined; } }); __fmb.late.forEach((l) => { if (l.contacted && l.spawnAt >= __fmb.total - 6 * __fmb.rpg) l.contacted = false; })")
    await ev(pg, "(() => { const d = __fmb.total - 0.01 - __fmb.t; if (__fmb.crew.kind === 'search') __fmb.crew.until += d; __fmb.t += d; })()")
    await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result || !!__fmb.ot", 5000)
    if await ev(pg, "!!__fmb.ot && !__fmb.gateClose"): await ev(pg, "__fmb.t = __fmb.ot.cap - 0.01")
    await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 5000); await pg.wait_for_timeout(250)

async def process_rows(pg):
    """照玩家操作：第 1 位以外先拉掉（0 件），第 1 位查托運 → 有行李就通知卸載、沒有就拉掉"""
    n = await pg.locator('.gc-row').count()
    for i in range(1, n):
        await pg.click(f'.gc-row >> nth={i} >> .gc-who'); await pg.click(f'.gc-row >> nth={i} >> .gc-pull'); await pg.wait_for_timeout(120)
    await pg.click('.gc-row >> nth=0 >> .gc-who'); await pg.wait_for_timeout(150)
    if await pg.locator('.gc-row >> nth=0 >> .gc-off').count(): await pg.click('.gc-row >> nth=0 >> .gc-off')
    else: await pg.click('.gc-row >> nth=0 >> .gc-pull')
    return n

# 元素是否完整在畫面與指定容器內
IN_BOX = """([sel, box]) => { const e = document.querySelector(sel), c = document.querySelector(box); if (!e || !c) return null; const r = e.getBoundingClientRect(), q = c.getBoundingClientRect();
  return { ok: r.width > 0 && r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, r: [r.left, r.top, r.right, r.bottom].map(Math.round), q: [q.left, q.top, q.right, q.bottom].map(Math.round) }; }"""
# 每一段文字都在容器框內、容器沒有水平捲動；回傳有問題的文字
TEXT_FIT = """(sel) => { const bad = []; document.querySelectorAll(sel).forEach((b) => { if (!b.offsetParent) return; const r = b.getBoundingClientRect(); const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) { if (q.left < r.left - 1 || q.right > r.right + 1 || q.top < r.top - 1 || q.bottom > r.bottom + 1) { bad.push(n.textContent.trim()); break; } } } if (b.scrollWidth > b.clientWidth + 1) bad.push(b.className + '(scroll)'); }); return bad; }"""
# 兄弟元素兩兩不重疊
NO_OVERLAP = """(sel) => { const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent); const rs = els.map((e) => e.getBoundingClientRect()); const bad = [];
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push([i, j]); } return bad; }"""


# Issue #65（Iris 2026-12-22）：手機橫向關艙面板左右對稱置中並避開安全區
SHEET_POS = """() => { const f = document.querySelector('.frame'), e = document.querySelector('.gc-sheet'); const fr = f.getBoundingClientRect(), r = e.getBoundingClientRect(); const s = fr.height / f.offsetHeight;
  const cs = getComputedStyle(f); const sl = parseFloat(cs.getPropertyValue('--safe-l')) || 0, sr = parseFloat(cs.getPropertyValue('--safe-r')) || 0;
  const kids = [...e.querySelectorAll('.gc-row, .gc-report-bar, .gc-report, .gc-prog')].map((k) => k.getBoundingClientRect());
  return { left: Math.round((r.left - fr.left) / s * 10) / 10, right: Math.round((fr.right - r.right) / s * 10) / 10, safeL: Math.round(sl * 10) / 10, safeR: Math.round(sr * 10) / 10, s,
    tiny: f.classList.contains('tiny'), wide: f.classList.contains('wide'),
    inside: r.left >= -1 && r.right <= innerWidth + 1, kidsIn: kids.every((k) => k.left >= r.left - 1 && k.right <= r.right + 1), scroll: e.scrollWidth > e.clientWidth + 1 }; }"""

async def check_center(pg, tag, mob):
    if not mob: return
    m = await ev(pg, SHEET_POS)
    exp = 16 if m['tiny'] else 26
    check(f'{tag}：安全區 0 時面板左右邊距相等（置中）', abs(m['left'] - m['right']) <= 1.5, m)
    check(f'{tag}：左右邊距 {exp}px', abs(m['left'] - exp) <= 1.5, m)
    # 模擬 iPhone 左右各 59 CSS px 安全區（換算成畫布 px）
    await ev(pg, "(v) => { const f = document.querySelector('.frame'); f.style.setProperty('--safe-l', v + 'px'); f.style.setProperty('--safe-r', v + 'px'); }", 59 / m['s'])
    await pg.wait_for_timeout(80)
    n = await ev(pg, SHEET_POS)
    check(f'{tag}：模擬左右 59px 安全區，面板仍左右對稱', abs(n['left'] - n['right']) <= 1.5, n)
    check(f'{tag}：模擬左右 59px 安全區，面板左右邊距 ≥ 安全區＋{exp}px', n['left'] >= n['safeL'] + exp - 1.5 and n['right'] >= n['safeR'] + exp - 1.5, n)
    check(f'{tag}：模擬安全區時面板與內容不裁切、不溢出', n['inside'] and n['kidsIn'] and not n['scroll'], n)
    await pg.screenshot(path=OUT + f'mobile_{tag}_1b_report_ready_safe59.png')
    await ev(pg, "() => { const f = document.querySelector('.frame'); f.style.removeProperty('--safe-l'); f.style.removeProperty('--safe-r'); }")
    await pg.wait_for_timeout(80)

async def run_viewport(b, w, h, bags=2):
    mob = h <= 430; tag = f'{w}x{h}' + ('' if bags == 2 else f'_bags{bags}'); pre = ('mobile_' if mob else 'desktop_') + tag
    ctx, pg, errs = await fixture(b, f'staff=idle&bags={bags}', {'width': w, 'height': h}, mob)
    if mob: check(f'{tag}：手機版面（.m960）', await pg.locator('.frame.m960').count() == 1)
    score0 = await ev(pg, "__fmb.score")
    await to_close(pg)
    check(f'{tag}：進關艙面板', await pg.locator('.gc-sheet').count() == 1)
    check(f'{tag}：還沒處理完時沒有通報鍵', await pg.locator('.gc-report').count() == 0)
    n = await process_rows(pg)
    await wait(pg, "() => !!__fmb.gateClose && !!__fmb.gateClose.doneAt", 9000)
    await pg.wait_for_timeout(200)

    # ---- 1. 停在通報鍵，不自動結算 ----
    label = '通報裝載組與督導並關艙' if bags else '通報督導並關艙'
    confirm = '裝載組與督導已確認關艙' if bags else '督導已確認關艙'
    check(f'{tag}：處理完出現單一主按鈕「{label}」', await pg.locator('.gc-report').count() == 1 and (await pg.inner_text('.gc-report')).strip() == label, await pg.inner_text('.gc-report') if await pg.locator('.gc-report').count() else None)
    summ = await pg.inner_text('.gc-report-sum')
    check(f'{tag}：一行摘要（拉客 {n} 位、{"卸載行李 2 件" if bags else "無托運行李需卸載"}）', f'拉客 {n} 位' in summ and (('卸載行李 2 件' in summ) if bags else ('無托運行李需卸載' in summ)), summ)
    check(f'{tag}：進度行引導按通報，不再說自動結算', '通報' in await pg.inner_text('.gc-prog') and '自動結算' not in await pg.inner_text('.gc-prog'), await pg.inner_text('.gc-prog'))

    # ---- 2. 等按鈕期間延誤凍結 ----
    d1 = await pg.inner_text('.gc-delay'); cd1 = await ev(pg, "[__fmb.closeDelay, __fmb.delayPenalty, __fmb.score]")
    await pg.wait_for_timeout(2600)
    d2 = await pg.inner_text('.gc-delay'); cd2 = await ev(pg, "[__fmb.closeDelay, __fmb.delayPenalty, __fmb.score]")
    check(f'{tag}：等 2.6 秒不結算', not await ev(pg, "!!window.__fmb_result") and await pg.locator('.gc-sheet').count() == 1)
    check(f'{tag}：等按鈕時延誤小字不變、延誤秒數／扣分／分數不變', d1 == d2 and cd1 == cd2, (d1, d2, cd1, cd2))

    # ---- 版面：按鈕列在面板內、文字不溢出 ----
    box = await ev(pg, IN_BOX, ['.gc-report-bar', '.gc-sheet'])
    check(f'{tag}：通報列完整在面板與畫面內', box and box['ok'], box)
    btn = await ev(pg, IN_BOX, ['.gc-report', '.gc-report-bar'])
    check(f'{tag}：通報鍵完整在通報列內', btn and btn['ok'], btn)
    fit = await ev(pg, TEXT_FIT, '.gc-report-bar, .gc-report, .gc-report-sum')
    check(f'{tag}：通報列文字不溢出', not fit, fit)
    bh = await ev(pg, "document.querySelector('.gc-report').getBoundingClientRect().height")
    check(f'{tag}：通報鍵觸控高度 ≥ 44 CSS px', bh >= 43.5, bh)
    await pg.screenshot(path=OUT + f'{pre}_1_report_ready.png')
    await check_center(pg, tag, mob)

    # ---- 3. 按下（連點）→ 確認 → 約 550ms 進結算 ----
    t0 = time.monotonic()
    await ev(pg, "(() => { const b = document.querySelector('.gc-report'); b.click(); b.click(); })()")
    await pg.wait_for_timeout(300)
    st = await ev(pg, "(() => { const b = document.querySelector('.gc-report'); const ok = document.querySelector('.gc-report-ok'); return { dis: !!b && b.disabled, ok: ok ? ok.textContent : null, res: !!window.__fmb_result }; })()")
    check(f'{tag}：按下後按鈕停用、顯示「{confirm}」、尚未結算', st['dis'] and st['ok'] and confirm in st['ok'] and not st['res'], st)
    await pg.screenshot(path=OUT + f'{pre}_2_report_confirm.png')
    await wait(pg, "() => !!window.__fmb_result", 5000)
    el = time.monotonic() - t0
    check(f'{tag}：約 550ms 後進結算（實測 {el:.2f}s）', 0.4 <= el <= 1.6, el)
    await wait(pg, "() => !!document.querySelector('.res4')", 5000)
    res = await ev(pg, "window.__fmb_result")
    check(f'{tag}：記錄 gateCloseReported=true', res.get('gateCloseReported') is True, res.get('gateCloseReported'))
    check(f'{tag}：通報只記一次、結算只一次', await ev(pg, "__fmb.log.filter((x) => x.startsWith('通報')).length") == 1 and await ev(pg, "__fmb.log.filter((x) => x.startsWith('未登機旅客處理完成')).length") == 1)
    check(f'{tag}：延誤與等按鈕前相同，扣分照舊公式從總分扣除', res['closeDelay'] == cd1[0] and res['delayPenalty'] == cd1[1] and res['score'] == max(0, score0 - res['delayPenalty']), {'cd1': cd1, 'res': [res['closeDelay'], res['delayPenalty'], res['score']], 'score0': score0})
    check(f'{tag}：卸下行李件數', res['offloadedBags'] == bags, res['offloadedBags'])

    # ---- 4. 結算三維評分明細 ----
    await pg.wait_for_timeout(500)
    # 用 DOM 點開「本班細節」：Playwright 的 click 會先 scrollIntoView，可能把 overflow:hidden 的 .screen 外框捲偏（玩家不會遇到）
    await ev(pg, "(() => { const s = document.querySelector('.r4-detail:not([open]) > summary'); if (s) s.click(); })()"); await pg.wait_for_timeout(300)
    titles = await pg.locator('.r4-dim .r4-dim-head label').all_inner_texts()
    check(f'{tag}：三維明細 準時性／服務品質／安保程序', titles == ['準時性', '服務品質', '安保程序'], titles)
    sec = await pg.inner_text('[data-ui=result-dim-security]')
    check(f'{tag}：安保程序寫出關艙通報', ('已通報裝載組與督導並關艙' if bags else '已通報督導並關艙') in sec, sec)
    pun = await pg.inner_text('[data-ui=result-dim-punctual]')
    check(f'{tag}：準時性寫出延誤秒數', f'{round(res["closeDelay"])} 秒' in pun, pun)
    # 只捲結算卡自己的捲動區（scrollIntoView 會連 overflow:hidden 的外框一起捲，畫面會偏掉）
    await ev(pg, "(() => { const s = document.querySelector('.res4-scroll'), d = document.querySelector('.r4-dims'); s.scrollTop += d.getBoundingClientRect().top - s.getBoundingClientRect().top - 8; })()"); await pg.wait_for_timeout(250)
    shift = await ev(pg, "(() => { const out = []; for (let e = document.querySelector('.res4').parentElement; e; e = e.parentElement) if (e.scrollLeft || e.scrollTop) out.push([e.className || e.tagName, e.scrollLeft, e.scrollTop]); return out; })()")
    check(f'{tag}：外框沒有被捲動（結算卡位置正確）', not shift, shift)
    ov = await ev(pg, NO_OVERLAP, '.r4-dim')
    check(f'{tag}：三張卡片互不重疊', not ov, ov)
    fit = await ev(pg, TEXT_FIT, '.r4-dim, .r4-dims')
    check(f'{tag}：卡片文字不溢出', not fit, fit)
    inside = await ev(pg, """() => { const s = document.querySelector('.res4-scroll').getBoundingClientRect(); return [...document.querySelectorAll('.r4-dim')].every((d) => { const r = d.getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1; }); }""")
    check(f'{tag}：卡片都在結算卡左右邊界內', inside)
    hs = await ev(pg, "(() => { const s = document.querySelector('.res4-scroll'); return [s.scrollWidth, s.clientWidth]; })()")
    check(f'{tag}：結算畫面沒有水平捲動', hs[0] <= hs[1] + 1, hs)
    inner = await ev(pg, NO_OVERLAP, '.r4-dim:first-child > *')
    check(f'{tag}：卡片內標題／結論／明細不重疊', not inner, inner)
    await pg.screenshot(path=OUT + f'{pre}_3_result_dims.png')
    top_items = await ev(pg, "document.querySelectorAll('.r4-top > *').length")
    check(f'{tag}：第一層結構不變（員工、標題、星等、總分）', top_items == 4, top_items)
    check(f'{tag}：沒有程式錯誤', not errs, errs)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for (w, h) in VIEWPORTS:
            await run_viewport(b, w, h)
        await run_viewport(b, 1280, 800, bags=0)
        await b.close()
    print(f'\n{PASS} passed, {FAIL} failed')
    sys.exit(1 if FAIL else 0)

asyncio.run(main())
