#!/usr/bin/env python3
# Issue #26：「候機區 N 位」標籤在候機區 0、1、多位旅客時都完整可讀，不擋「還有 N 位旅客排隊中」
# 用法：npx vite build && python3 tools/wait_label_playwright.py dist/index.html <截圖資料夾>
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/wl_qa').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
SV = {'xp': 2000, 'flights': 20, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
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
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False))); P += bool(c); F += (not c)
# 標籤的文字範圍是否被別的元素蓋住：取文字上的多個點，看最上層元素是不是標籤自己（標籤平常不接收點擊，量測時暫時打開）
PROBE = """() => { const sp = document.querySelector('.wait-zone span'); const z = sp.parentElement; z.style.pointerEvents = 'auto'; sp.style.pointerEvents = 'auto'; const r = sp.getBoundingClientRect(); const pts = [];
  for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const fy of [0.3, 0.7]) pts.push([r.left + r.width * fx, r.top + r.height * fy]);
  const covered = pts.filter(([x, y]) => { const e = document.elementFromPoint(x, y); return e && !sp.contains(e) && e !== sp; }).length;
  const inView = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  const q = document.querySelector('.q-more'); let qHit = false;
  if (q && q.offsetParent) { const s = q.getBoundingClientRect(); qHit = !(r.right <= s.left || s.right <= r.left || r.bottom <= s.top || s.bottom <= r.top); }
  z.style.pointerEvents = ''; sp.style.pointerEvents = '';
  return { text: sp.textContent, covered, inView, qHit, h: Math.round(r.height) }; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h in [(667, 375), (844, 390), (932, 430), (1280, 720)]:
            mob = h <= 430
            ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('file://' + SRC + '?speed=1.001'); await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", SV)
            await pg.reload(); await pg.wait_for_timeout(300)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row:has-text("紐約")'); await pg.click('text=開始登機作業')
            await pg.wait_for_function("() => window.__fmb && __fmb.pax.filter((p) => p.state === 'queue').length >= 6")
            for n in [0, 1, 3, 6]:
                # 把排隊中的旅客移到候機區（等同按「請旅客稍候」），只為了擺出 N 位的畫面
                await pg.evaluate("(n) => { __fmb.paused = true; const w = __fmb.pax.filter((p) => p.state === 'waiting'); const q = __fmb.pax.filter((p) => p.state === 'queue'); for (let i = w.length; i < n; i++) q[i - w.length].state = 'waiting'; }", n)
                await pg.wait_for_timeout(900)
                r = await pg.evaluate(PROBE)
                tag = f'{w}x{h} 候機區 {n} 位'
                check(f'{tag}：標籤文字「{r["text"]}」沒有被擋住', r['covered'] == 0, r)
                check(f'{tag}：標籤在畫面內、不擋「還有 N 位旅客排隊中」', r['inView'] and not r['qHit'], r)
                await pg.screenshot(path=OUT + f'{w}x{h}_wait{n}.png')
            check(f'{w}x{h} 沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
