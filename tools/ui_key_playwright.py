#!/usr/bin/env python3
# Issue #32：成就提示（toast）與對話框（feedback）在「同一毫秒」觸發時，都能正常顯示、結束後被移除
# 用法：npx vite build && python3 tools/ui_key_playwright.py dist/index.html <截圖資料夾>
# 做法：把 Date.now() 固定成同一個值（等於所有元素都在同一毫秒產生），用計時版輪椅交接（?wc=1）
#       交接時同時發布最後登機廣播，讓地勤一句話泡泡還在畫面上時跳出成就提示，期間每 100ms 記錄兩者的數量與內容。
import asyncio, sys, os, json
sys.argv = [sys.argv[0], 'dist-qa/index.html', sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html', sys.argv[2] if len(sys.argv) > 2 else '/tmp/uk_qa']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wheelchair_playwright.py'), encoding='utf-8').read().split('async def main():')[0])
# 設計檢查第 9 項：地勤不再自動打招呼，改用「最後登機廣播」的一句話地勤泡泡（2 秒）製造「提示與對話框同時出現」的情境
FINAL_NOW = "() => { const g = __fmb; g.globals.forEach((x) => x.fired = true); g.t = Math.max(g.t, g.baseTotal * 0.6); }"
FREEZE = "(() => { const fixed = 1797000000000; Date.now = () => fixed; })()"
SNAP = """() => ({ toasts: [...document.querySelectorAll('.st-toast')].map((e) => e.innerText.replace(/\\s+/g, ' ')),
  dlgs: [...document.querySelectorAll('.dlg')].map((e) => e.innerText.replace(/\\s+/g, ' ')), dlgStale: [...document.querySelectorAll('.dlg')].length > 1 })"""
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for (w, h) in [(1280, 720), (844, 390)]:
            mob = h <= 430; tag = f'{w}x{h}'
            for rep in range(2):
                ctx, pg, errs = await ctx_with(b, REL, 'wc=1', SV_DONE, {'width': w, 'height': h}, mob)
                await pg.add_init_script(FREEZE); await pg.reload(); await pg.wait_for_timeout(300)
                if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
                check(f'{tag}#{rep + 1}：Date.now() 已固定（模擬同一毫秒）', await ev(pg, 'Date.now() === Date.now() && Date.now() === 1797000000000'))
                await start(pg, '東京'); await to_wc_counter(pg); await talk_and_scan(pg)
                await pg.click('.wc-chair'); await pg.wait_for_timeout(150); await pg.click('.wc-pax'); await pg.wait_for_timeout(900)
                await pg.click('.wc-row-btn'); await ev(pg, FINAL_NOW)
                for _ in range(30):
                    if await pg.locator('.dlg.who-staff').count(): break
                    await pg.wait_for_timeout(100)
                had_dlg = await pg.locator('.dlg.who-staff').count() == 1
                both, max_t, max_d = False, 0, 0
                for k in range(45):
                    s = await ev(pg, SNAP)
                    max_t = max(max_t, len(s['toasts'])); max_d = max(max_d, len(s['dlgs']))
                    if s['toasts'] and s['dlgs']:
                        if not both: await pg.screenshot(path=OUT + f'{tag}_{rep + 1}_both.png')
                        both = True
                    await pg.wait_for_timeout(100)
                end = await ev(pg, SNAP)
                check(f'{tag}#{rep + 1}：成就提示與對話框同時在畫面上（真的同時出現）', had_dlg and both, {'had_dlg': had_dlg})
                check(f'{tag}#{rep + 1}：過程中成就提示最多 1 個、對話框最多 1 個（沒有殘留重疊）', max_t <= 1 and max_d <= 1, {'toast': max_t, 'dlg': max_d})
                check(f'{tag}#{rep + 1}：4.5 秒後成就提示已移除', not end['toasts'], {'殘留成就提示': len(end['toasts'])})
                check(f'{tag}#{rep + 1}：對話框結束後已移除（沒有殘留）', not end['dlgs'], {'殘留對話框': len(end['dlgs'])})
                check(f'{tag}#{rep + 1}：沒有程式錯誤', not errs, errs)
                await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(run())
