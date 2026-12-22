#!/usr/bin/env python3
# Issue #40 延長登機：倒數歸零時已在登機門的旅客照常登機（最多 30 實際秒），只有聯絡不上、沒到登機門的旅客才拉行李
# 用法：npm run build:qa && npx vite build && python3 tools/overtime_playwright.py dist-qa/index.html dist/index.html <截圖資料夾>
# 時間用 ?speed=3 加速（30 秒上限約 10 秒跑完）；結果從 window.__fmb_result 讀。
import asyncio, sys, os, json
_QA = sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html'
_REL = sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html'
_OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp/overtime_qa'
sys.argv = [sys.argv[0], _QA, _REL, _OUT]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noshow_playwright.py'), encoding='utf-8').read().split('async def main():')[0])

SPEED = '1.001'  # 正常速度（板上處理旅客照真實手感）；要等到上限時直接把時鐘撥到上限前一刻
PENDING = "__fmb.pax.filter((p) => (p.state === 'queue' || p.state === 'counter') && !p.boarded).length"
HUD = """() => ({ ot: !!document.querySelector('.hcard.timer.overtime'), time: document.querySelector('.hcard.timer .htime')?.textContent,
  tag: document.querySelector('.hcard.timer .htag')?.textContent, state: document.querySelector('.hstate')?.textContent })"""
RES = "(() => { const r = window.__fmb_result; return r ? { overtimeSec: r.overtimeSec, closeDelay: r.closeDelay, delayPenalty: r.delayPenalty, rebooked: r.rebooked, early: r.early, boarded: r.boarded, waitingLeft: r.waitingLeft, pulledPax: r.pulledPax } : null; })()"

async def to_time_up(pg, min_pending=2):
    """處理到隊伍裡至少有 min_pending 位旅客，再把時鐘撥到停止登機前一刻"""
    await wait(pg, f"() => {PENDING} >= {min_pending}", 30000)
    await ev(pg, "__fmb.globals.forEach((x) => { x.fired = true; }); __fmb.t = __fmb.total - 0.02")  # 跳過時間時不要一次觸發所有航班事件

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for vp, mob in [({'width': 1280, 'height': 720}, False), ({'width': 844, 'height': 390}, True)]:
            tag = f"{vp['width']}x{vp['height']}"
            # ===== 1. 東京：時間到還有人排隊 → 延長登機；能照常登機；到 30 秒上限改搭下一班 =====
            ctx, pg, errs = await ctx_with(b, REL, vp=vp, mob=mob, speed=SPEED)
            await start(pg, '東京'); await to_time_up(pg, 3)
            await wait(pg, "() => !!__fmb.ot", 5000)
            h = await ev(pg, HUD)
            check(f'{tag} 東京：時間到還有人排隊 → 進入延長登機（不直接結算）', h['ot'] and h['state'] == '延長登機' and not await ev(pg, '__fmb.ended'), h)
            check(f'{tag} 東京：計時改顯示已延誤秒數（+0:xx）與上限（／0:30）', h['time'].startswith('+0:') and '／0:30' in h['time'] and '延長登機' in h['tag'], h)
            # 設計檢查第 7 項：計時卡的標籤不被右邊「評分」卡（或其標籤）蓋住；狀態字不是綠色
            ov = await ev(pg, """(() => { const t = document.querySelector('.hcard.timer.overtime'); const tg = t.querySelector('.htag'); const r = tg.getBoundingClientRect();
              const others = [...document.querySelectorAll('.hcard')].filter((c) => c !== t);
              const hit = others.some((c) => { for (const el of [c, ...c.querySelectorAll('.htag')]) { const o = el.getBoundingClientRect(); if (o.width && r.right > o.left + 1 && r.left < o.right - 1 && r.bottom > o.top + 1 && r.top < o.bottom - 1) return true; } return false; });
              const inCard = r.right <= t.getBoundingClientRect().right + 1 || getComputedStyle(tg).position === 'static';
              const st = document.querySelector('.hstate'); const shown = st && getComputedStyle(st).display !== 'none';
              return { hit, inCard, tagW: Math.round(r.width), text: tg.textContent, color: shown ? getComputedStyle(st).color : null, stText: st ? st.textContent : null }; })()""")
            check(f'{tag} 東京：延長登機標籤沒有被「評分」等其他資訊卡蓋住（設計檢查第 7 項）', not ov['hit'] and ov['inCard'], ov)
            if ov['color'] is not None:
                check(f'{tag} 東京：航班狀態「延長登機」改用橘色、不是綠色（設計檢查第 7 項）', ov['stText'] == '延長登機' and ov['color'] == 'rgb(224, 129, 46)', ov)
            await pg.screenshot(path=OUT + f'{tag}_tyo_overtime.png')
            # 設計檢查第 8 項：延長登機時已經不能再廣播、不能派人找 → 最後登機廣播卡（含 calm 版）收起，頂部只留計時與已登機
            check(f'{tag} 東京：延長登機時廣播卡收起（已進入最後登機，但畫面上沒有 .fc-card）', await ev(pg, "!!__fmb.finalCalled && !!__fmb.ot") and await pg.locator('.fc-card').count() == 0)
            if not mob:  # 手機的櫃檯操作另有回歸（fullscreen／stroller）；這裡只看延長登機的畫面與結算
                # 櫃檯旅客照一般流程處理（對話 → 掃描 → 確認登機；需要協助的旅客改按協助登機）
                b0 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
                for _ in range(60):
                    if await ev(pg, "__fmb.pax.filter((p) => p.boarded).length") > b0 or await ev(pg, '__fmb.ended'): break
                    if await handle_modal(pg): continue
                    c = await ev(pg, "(() => { const c = __fmb.pax.find((p) => p.state === 'counter'); return c ? { sc: c.scanned, need: !!c.need } : null; })()")
                    if not c or await ev(pg, '!!__fmb.scanning'): await pg.wait_for_timeout(150); continue
                    if await pg.locator('.talk-first').count(): await pg.click('.talk-first'); await pg.wait_for_timeout(200); continue
                    if not c['sc']:
                        if await pg.locator('.act2 .u-scan:not([disabled])').count(): await pg.click('.act2 .u-scan')
                        await pg.wait_for_timeout(200); continue
                    btn = pg.locator('.act-grid .u-assist' if c['need'] else '.act-grid .u-board')
                    if await btn.count(): await btn.first.click()
                    await pg.wait_for_timeout(250)
                b1 = await ev(pg, "__fmb.pax.filter((p) => p.boarded).length")
                check(f'{tag} 東京：延長登機期間可以照常掃證、登機', b1 >= b0 + 1 and not await ev(pg, '__fmb.ended'), {'before': b0, 'after': b1})
                check(f'{tag} 東京：處理旅客後廣播卡仍然收起（延長登機中不再廣播）', await ev(pg, "!!__fmb.ot") and await pg.locator('.fc-card').count() == 0)
            check(f'{tag} 東京：延長登機期間不能派人找人、不能再廣播', await ev(pg, "!!__fmb.ot") and await pg.locator('.fc-call:not([disabled]), .fc-btn.call:not([disabled])').count() == 0)
            await ev(pg, "__fmb.t = __fmb.ot.cap - 0.05")
            # Issue #45：東京也有關艙核對——改搭下一班的旅客進關門名單（查托運、卸載或拉掉）處理完才結算
            await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 10000)
            check(f'{tag} 東京：上限到時改搭下一班的旅客進關門名單（Issue #45）', await ev(pg, "!!__fmb.gateClose && __fmb.gateClose.rows.some((r) => r.where === 'atGate')"))
            await ev(pg, AUTO_CLOSE); await wait(pg, "() => !!window.__fmb_result", 120000)
            r = await ev(pg, RES)
            check(f'{tag} 東京：到 30 秒上限結束，延長登機記 30 秒', r and abs((r['overtimeSec'] or 0) - 30) < 0.6, r)
            check(f'{tag} 東京：上限到時還沒登機的在場旅客改搭下一班（仍算未完成登機）', r and r['rebooked'] >= 1 and r['waitingLeft'] >= r['rebooked'], r)
            check(f'{tag} 東京：延誤＝延長登機 30 秒＋關門後，合併扣分，不算提前完成', r and r['closeDelay'] >= 30 and abs(r['delayPenalty'] - min(250, round((r['closeDelay'] - 5) * 4))) <= 1 and not r['early'], r)  # closeDelay 只留一位小數，扣分以未四捨五入的秒數計
            check(f'{tag} 東京 沒有程式錯誤', not errs, errs)
            await ctx.close()

        # ===== 2. 首爾：延長登機中在場旅客都處理完 → 立刻結束，延誤照實際秒數 =====
        ctx, pg, errs = await ctx_with(b, REL, speed=SPEED)
        await start(pg, '首爾'); await to_time_up(pg, 1)
        await wait(pg, "() => !!__fmb.ot", 5000)
        await pg.wait_for_timeout(1500)
        # 讓在場旅客都完成（等同玩家處理完）：改成已登機
        await ev(pg, "__fmb.pax.forEach((p) => { if ((p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') && !p.boarded) { p.boarded = true; p.state = 'boarding'; p.returnAt = undefined; p.denyAt = undefined; } }); __fmb.late.forEach((l) => { l.state = 'gone'; })")
        await wait(pg, "() => !!window.__fmb_result", 10000)
        r = await ev(pg, RES)
        check('首爾：在場旅客都處理完就結束延長登機（不等滿 30 秒）', r and 0 < (r['overtimeSec'] or 0) < 15 and r['rebooked'] == 0, r)
        check('首爾：延誤扣分照實際秒數（前 5 秒不扣）', r and r['delayPenalty'] == max(0, round(((r['overtimeSec'] or 0) - 5) * 4)) or (r and abs(r['delayPenalty'] - max(0, round((r['closeDelay'] - 5) * 4))) <= 1), r)
        check('首爾 沒有程式錯誤', not errs, errs)
        await ctx.close()

        # ===== 3. 曼谷：時間到場內已清空、沒人在路上 → 不延長，直接結算 =====
        ctx, pg, errs = await ctx_with(b, REL, speed=SPEED)
        await start(pg, '曼谷'); await pg.wait_for_timeout(500)
        await ev(pg, "__fmb.pax.forEach((p) => { if (!p.boarded) { p.boarded = true; p.state = 'boarding'; p.returnAt = undefined; p.denyAt = undefined; } }); __fmb.late.forEach((l) => { l.state = 'gone'; }); __fmb.globals.forEach((x) => { x.fired = true; }); __fmb.finalCalled = true; __fmb.t = __fmb.total - 0.02")
        await wait(pg, "() => !!window.__fmb_result || !!__fmb.ot", 10000)
        r = await ev(pg, RES)
        check('曼谷：時間到場內沒人 → 不進入延長登機、沒有延誤', not await ev(pg, '!!__fmb.ot') and r and not r['overtimeSec'] and not r['delayPenalty'], r)
        check('曼谷 沒有程式錯誤', not errs, errs)
        await ctx.close()

        # ===== 4. 紐約（QA 固定情境）：時間到還有人排隊 → 先延長登機；上限到 → 關門，在場沒登機的改搭下一班、查托運 =====
        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&bags=1', speed=SPEED)
        await start(pg, '紐約')
        check('紐約：倒數 5:15（315 遊戲秒；Issue #45 由 5:30 縮短）', await ev(pg, "Math.round(__fmb.total / __fmb.rpg)") == 315, await ev(pg, "__fmb.total / __fmb.rpg"))
        await to_time_up(pg, 2)
        await wait(pg, "() => !!__fmb.ot", 5000)
        check('紐約：時間到先延長登機，不立刻關門拉行李', await ev(pg, "!!__fmb.ot && !__fmb.gateClose"))
        await ev(pg, "__fmb.t = __fmb.ot.cap - 0.05")
        await wait(pg, "() => !!__fmb.gateClose", 30000)
        rows = await ev(pg, "__fmb.gateClose.rows.map((r) => ({ where: r.where, id: r.paxId }))")
        reb = await ev(pg, "__fmb.pax.filter((p) => p.rebooked).map((p) => p.id)")
        atg = [x['id'] for x in rows if x['where'] == 'atGate']
        check('紐約：上限到時在場沒登機的旅客改搭下一班，列入關門名單（在登機門未完成登機）', len(reb) >= 1 and sorted(atg) == sorted(reb), {'rows': rows, 'rebooked': reb})
        miss = await ev(pg, "__fmb.gateClose.rows.filter((r) => r.where === 'missing').length")
        check('紐約：聯絡不上、沒到登機門的旅客也在名單（拉行李）', miss >= 1, rows)
        msg = await pg.locator('.gc-msg, .gc-panel [role=status]').first.inner_text() if await pg.locator('.gc-msg, .gc-panel [role=status]').count() else ''
        await pg.screenshot(path=OUT + 'nyc_close_after_overtime.png')
        check('紐約：關門畫面說明誰改搭下一班', '改搭下一班' in (await pg.inner_text('body')), msg)
        # 處理名單：點旅客查托運 → 沒行李拉掉、有行李通知卸載
        for _ in range(40):
            if await ev(pg, "!!window.__fmb_result"): break
            rep = pg.locator('.gc-report:not([disabled])')  # Issue #65：名單處理完要按「通報…並關艙」才結算
            if await rep.count(): await rep.first.click(); await pg.wait_for_timeout(250); continue
            go = pg.locator('.gc-row:not(.done) .gc-go')
            if await go.count(): await go.first.click(); await pg.wait_for_timeout(250); continue
            who = pg.locator('.gc-row.open:not(.done) .gc-who')
            if await who.count(): await who.first.click(); await pg.wait_for_timeout(250); continue
            await pg.wait_for_timeout(400)
        await wait(pg, "() => !!window.__fmb_result", 30000)
        r = await ev(pg, RES)
        check('紐約：延誤＝延長登機 30 秒＋關門後時間，合併扣分（上限 250）', r and abs((r['overtimeSec'] or 0) - 30) < 0.6 and r['closeDelay'] > r['overtimeSec'] and abs(r['delayPenalty'] - min(250, round((r['closeDelay'] - 5) * 4))) <= 1, r)  # closeDelay 只留一位小數，扣分以未四捨五入的秒數計，容許 ±1
        check('紐約 沒有程式錯誤', not errs, errs)
        await ctx.close()

        # ===== 5. 已聯繫上、正在趕來的旅客：延長登機期間趕到可以登機 =====
        ctx, pg, errs = await ctx_with(b, QA, 'qa=noshow&bags=0', speed=SPEED)
        await start(pg, '紐約'); await wait(pg, "() => __fmb.late.length > 0 && !!__fmb.finalCalled", 15000)
        await ev(pg, "(() => { const l = __fmb.late.find((x) => x.state === 'waiting'); l.contacted = true; l.spawnAt = __fmb.total + 4; window.__enId = l.id; __fmb.pax.forEach((p) => { if (!p.boarded) { p.boarded = true; p.state = 'boarding'; p.returnAt = undefined; p.denyAt = undefined; } }); __fmb.globals.forEach((x) => { x.fired = true; }); __fmb.t = __fmb.total - 0.02; })()")
        await wait(pg, "() => !!__fmb.ot || !!__fmb.gateClose || !!window.__fmb_result", 8000)
        check('已聯繫旅客正在趕來：時間到進入延長登機等他', await ev(pg, "!!__fmb.ot && !__fmb.gateClose"))
        await wait(pg, "() => __fmb.pax.some((p) => p.id === window.__enId)", 8000)
        check('已聯繫旅客在延長登機期間趕到登機門', await ev(pg, "__fmb.pax.some((p) => p.id === window.__enId && (p.state === 'queue' || p.state === 'counter'))"))
        await board_counter(pg)
        ok_b = await ev(pg, "__fmb.pax.some((p) => p.id === window.__enId && p.boarded)")
        check('已聯繫旅客趕到後照常掃證登機', ok_b)
        check('沒有程式錯誤', not errs, errs)
        await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(main())
