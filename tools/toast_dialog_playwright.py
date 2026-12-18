#!/usr/bin/env python3
# Issue #33：手機版「已協助 N 位特殊旅客」提示不能和地勤／旅客對話框互相遮擋
# 用法：npx vite build && python3 tools/toast_dialog_playwright.py dist/index.html <截圖資料夾>
# 情境：計時版輪椅交接（?wc=1），交接的同時發布最後登機廣播（地勤一句話泡泡還在時），提示存在的 3 秒內每 100ms 量一次兩者位置。
import asyncio, sys, os, json
sys.argv = [sys.argv[0], 'dist-qa/index.html', sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html', sys.argv[2] if len(sys.argv) > 2 else '/tmp/td_qa']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wheelchair_playwright.py'), encoding='utf-8').read().split('async def main():')[0])
# 設計檢查第 9 項：地勤不再自動打招呼，改用「最後登機廣播」的一句話地勤泡泡（2 秒）製造「提示與對話框同時出現」的情境
FINAL_NOW = "() => { const g = __fmb; g.globals.forEach((x) => x.fired = true); g.t = Math.max(g.t, g.baseTotal * 0.6); }"
MEAS = """() => { const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const ov = (a, b) => !(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1);
  const t = document.querySelector('.st-toast'); if (!t || !t.offsetParent) return null;
  const tr = R(t); const op = +getComputedStyle(t).opacity;
  const d = [...document.querySelectorAll('.dlg')].filter((e) => e.offsetParent).map((e) => ({ who: e.className.includes('who-staff') ? 'staff' : 'pax', r: [...e.querySelectorAll('.dlg-body, .dlg-tag, .dlg-ava')].map(R) }));
  const hud = [...document.querySelectorAll('.hud2 > *')].filter((e) => e.offsetParent).map(R);
  const fit = [...t.querySelectorAll('b, span')].every((x) => { const g = document.createRange(); g.selectNodeContents(x); return [...g.getClientRects()].every((q) => q.left >= tr[0] - 1 && q.right <= tr[2] + 1); });
  return { op, toast: tr.map(Math.round), dialogs: d.map((x) => x.who), hit: d.filter((x) => x.r.some((q) => ov(q, tr))).map((x) => x.who), hudHit: hud.some((h) => ov(h, tr)),
    inView: tr[0] >= 0 && tr[2] <= innerWidth - (window.__safeR || 0) && tr[1] >= 0 && tr[3] <= innerHeight, fit, fs: parseFloat(getComputedStyle(t.querySelector('span')).fontSize) }; }"""
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        # 第三欄：模擬 iPhone 橫向安全區（CSS px，左／右／下）；#24 合併後提示與對話框都要避開瀏海
        for (w, h, safe) in [(667, 375, None), (740, 360, None), (844, 390, None), (844, 390, (47, 47, 21)), (932, 430, None), (932, 430, (59, 59, 21)), (568, 320, None), (1280, 720, None)]:
            mob = h <= 430; tag = f'{w}x{h}' + ('（模擬安全區）' if safe else '')
            ctx, pg, errs = await ctx_with(b, REL, 'wc=1', SV_DONE, {'width': w, 'height': h}, mob)
            await ev(pg, '(r) => { window.__safeR = r; }', safe[1] if safe else 0)
            if safe:
                await ev(pg, "([l, r, bt]) => { const f = document.querySelector('.frame'); const s = f.getBoundingClientRect().height / f.offsetHeight; f.style.setProperty('--safe-l', l / s + 'px'); f.style.setProperty('--safe-r', r / s + 'px'); f.style.setProperty('--safe-b', bt / s + 'px'); }", list(safe))
            await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg)
            await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(1500)
            # 交接的同時發布最後登機廣播 → 地勤一句話泡泡（2 秒）和成就提示同時在畫面上
            await pg.click('.wc-row-btn'); await ev(pg, FINAL_NOW)
            hits, hud, outv, fit, both, shot, fs = set(), False, False, True, False, False, 99
            for k in range(30):
                m = await ev(pg, MEAS)
                if m and m['op'] > 0.1:
                    if m['dialogs']: both = True
                    hits.update(m['hit']); hud = hud or m['hudHit']; outv = outv or not m['inView']; fit = fit and m['fit']; fs = min(fs, m['fs'])
                    if m['dialogs'] and not shot: shot = True; await pg.screenshot(path=OUT + f'{tag}_toast_dialog.png')
                await pg.wait_for_timeout(100)
            check(f'{tag}：成就提示出現時，對話框也在畫面上（真的有同時出現）', both)
            check(f'{tag}：成就提示不蓋住地勤／旅客對話框', not hits, sorted(hits))
            check(f'{tag}：成就提示不蓋資訊列、在畫面內（不壓瀏海）、文字在框內、字不小於 12px', not hud and not outv and fit and fs >= 11.9, {'hud': hud, 'out': outv, 'fit': fit, 'fs': fs})
            check(f'{tag}：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(run())
