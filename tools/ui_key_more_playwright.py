#!/usr/bin/env python3
# Issue #38：scanTip、act、nudge、wobble、wcExit 改用 uiId 後，「同一毫秒」連續觸發時每次都重新顯示（重播動畫）、結束後準時移除
# 用法：npx vite build && python3 tools/ui_key_more_playwright.py dist/index.html <截圖資料夾>
# 做法：把 Date.now() 固定成同一個值（等於所有元素都在同一毫秒產生），用 MutationObserver 記錄每個元素「被重新掛上」的次數。
#       舊版用 Date.now() 當 key：第二次觸發 key 不變，React 不會重新掛上元素（動畫不重播），scanTip 還會被第一次的計時器提早清掉。
#       scanTip／act／nudge／wcExit 透過加速測試模式才有的 window.__fmbUi 觸發；wobble 用真的娃娃車套袋流程（套過一半 → 手滑 → 再套過一半）。
import asyncio, sys, os, json
_SRC = sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html'
_OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/uk_more_qa'
sys.argv = [sys.argv[0], _SRC, _OUT]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stroller_playwright.py'), encoding='utf-8').read().split('async def main():')[0])
FREEZE = "(() => { const fixed = 1797000000000; Date.now = () => fixed; })()"
# 記錄符合選擇器的元素每一次被加進畫面（同一個 DOM 節點只算一次）
WATCH = """(sels) => { window.__mounts = {}; const seen = new WeakSet();
  const scan = (n) => { if (!(n instanceof Element)) return; for (const [k, s] of Object.entries(sels)) { const hits = [...(n.matches(s) ? [n] : []), ...n.querySelectorAll(s)];
    for (const e of hits) if (!seen.has(e)) { seen.add(e); window.__mounts[k] = (window.__mounts[k] || 0) + 1; } } };
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true }); }"""
SELS = {'scan': '.scan-tip', 'act': '.staff3', 'nudge': '.dlg.coach.dlg-bad', 'wc': '.wc-exit', 'wobble': '.st-cartbox.st-wobble'}
async def mounts(pg, k): return await ev(pg, f"(window.__mounts || {{}})[{json.dumps(k)}] || 0")
async def count(pg, sel): return await pg.locator(sel).count()

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for vp, mob in [({'width': 1280, 'height': 720}, False), ({'width': 844, 'height': 390}, True)]:
            tag = f"{vp['width']}x{vp['height']}"
            # ===== scanTip／act／wcExit：一般航班 =====
            ctx, pg, errs = await ctx_with(b, DONE, vp, mob)
            await pg.add_init_script(FREEZE); await pg.reload(); await pg.wait_for_timeout(300)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            check(f'{tag} Date.now() 已固定（模擬同一毫秒）', await ev(pg, 'Date.now() === 1797000000000'))
            await start(pg, '東京'); await wait(pg, '() => !!window.__fmbUi')
            await ev(pg, WATCH, SELS);
            # scanTip：第一則顯示 0.8 秒後再來一則（同一毫秒的 id）
            await ev(pg, "__fmbUi.flashScan(true)"); await pg.wait_for_timeout(800)
            await ev(pg, "__fmbUi.flashScan(false)"); await pg.wait_for_timeout(700)  # 第一則的 1.3 秒計時器已經到了
            n = await count(pg, '.scan-tip.fail')
            check(f'{tag} scanTip：第二則不會被第一則的計時器提早清掉（1.5 秒時仍在）', n == 1, n)
            check(f'{tag} scanTip：第二則重新掛上（動畫重播），共掛上 2 次', await mounts(pg, 'scan') == 2, await mounts(pg, 'scan'))
            await pg.wait_for_timeout(900)
            check(f'{tag} scanTip：第二則 1.3 秒後移除', await count(pg, '.scan-tip') == 0)
            # 同一輪同步程式碼連續兩則：只留最後一則，結束後移除
            await ev(pg, "__fmbUi.flashScan(true); __fmbUi.flashScan(false)"); await pg.wait_for_timeout(200)
            check(f'{tag} scanTip：同一毫秒連續兩則，畫面只有一則（最後一則）', await count(pg, '.scan-tip') == 1 and await count(pg, '.scan-tip.fail') == 1)
            await pg.wait_for_timeout(1400)
            check(f'{tag} scanTip：同一毫秒連續兩則，結束後移除', await count(pg, '.scan-tip') == 0)
            # act：地勤表情連續兩次（第一次還沒結束）
            a0 = await mounts(pg, 'act')
            await ev(pg, "__fmbUi.staffAct('happy', 1200)"); await pg.wait_for_timeout(400)
            await ev(pg, "__fmbUi.staffAct('nervous', 1200)"); await pg.wait_for_timeout(200)
            a1 = await mounts(pg, 'act')
            check(f'{tag} act：連續兩次表情都重新掛上（動畫重播）', a1 - a0 == 2, {'before': a0, 'after': a1})
            check(f'{tag} act：畫面上只有一位地勤', await count(pg, '.staff3') == 1)
            await pg.wait_for_timeout(1300)
            a2 = await mounts(pg, 'act')
            check(f'{tag} act：結束後回到一般表情（再掛上 1 次）、仍只有一位地勤', a2 - a1 == 1 and await count(pg, '.staff3') == 1, {'after': a1, 'end': a2})
            # wcExit：同事推輪椅離開連續兩次
            await ev(pg, "__fmbUi.playWcExit()"); await pg.wait_for_timeout(500)
            await ev(pg, "__fmbUi.playWcExit()"); await pg.wait_for_timeout(200)
            check(f'{tag} wcExit：第二次重新掛上（動畫重播），畫面上只有一個', await mounts(pg, 'wc') == 2 and await count(pg, '.wc-exit') == 1, await mounts(pg, 'wc'))
            await pg.wait_for_timeout(2000)
            check(f'{tag} wcExit：第二次觸發後 2.4 秒內還在（計時從第二次重算）', await count(pg, '.wc-exit') == 1)
            await pg.wait_for_timeout(500)
            check(f'{tag} wcExit：結束後移除', await count(pg, '.wc-exit') == 0)
            check(f'{tag} 一般航班沒有程式錯誤', not errs, errs)
            await ctx.close()
            # ===== nudge：教學中前輩連續兩次提醒 =====
            ctx, pg, errs = await ctx_with(b, None, vp, mob)
            await pg.add_init_script(FREEZE); await pg.reload(); await pg.wait_for_timeout(300)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
            await pg.click('button:has-text("開始第一天上班")')
            await wait(pg, '() => !!window.__fmbUi && !!document.querySelector(".dlg.coach")', 15000)
            await ev(pg, WATCH, SELS)
            await ev(pg, "__fmbUi.showNudge('第一次提醒')"); await pg.wait_for_timeout(300)
            await ev(pg, "__fmbUi.showNudge('第二次提醒')"); await pg.wait_for_timeout(200)
            txt = await pg.inner_text('.dlg.coach')
            check(f'{tag} nudge：連續兩次提醒都重新掛上（動畫重播）', await mounts(pg, 'nudge') == 2, await mounts(pg, 'nudge'))
            check(f'{tag} nudge：畫面只有一個前輩框，顯示最新一則', await count(pg, '.dlg.coach') == 1 and '第二次提醒' in txt, txt)
            await pg.wait_for_timeout(4300)
            check(f'{tag} nudge：4.2 秒後提醒移除（回到一般教學說明）', await count(pg, '.dlg.coach.dlg-bad') == 0)
            check(f'{tag} 教學沒有程式錯誤', not errs, errs)
            await ctx.close()
        # ===== wobble：真的娃娃車流程，套過一半晃一下 → 手滑歸零 → 再套過一半要再晃一次 =====
        ctx, pg, errs = await ctx_with(b, DONE)
        await pg.add_init_script(FREEZE); await pg.reload(); await pg.wait_for_timeout(300)
        if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
        await start(pg, '巴黎'); await ev(pg, WATCH, SELS)
        await process_until_stroller(pg, '巴黎')
        await pg.click('.st-cart'); await pg.wait_for_timeout(200)
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(int(HOLD * 0.62))
        w1 = await mounts(pg, 'wobble')
        await pg.mouse.move(5, 5); await pg.wait_for_timeout(200)  # 手滑：進度歸零
        x, y = await cart_center(pg); await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(int(HOLD * 0.62))
        w2 = await mounts(pg, 'wobble')
        await pg.mouse.up()
        check('wobble：第一次套過一半晃一下', w1 == 1, w1)
        check('wobble：手滑後再套過一半，同一毫秒也會再晃一次（重新掛上）', w2 == 2, w2)
        check('wobble 沒有程式錯誤', not errs, errs)
        await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(run())
