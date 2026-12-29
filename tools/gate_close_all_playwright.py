#!/usr/bin/env python3
# Issue #45：關艙行李核對推廣到所有航線（協尋限巴黎、紐約；Issue #5 Phase 2 起巴黎也開放協尋）
# 用法：npm run build:qa && npx vite build && python3 tools/gate_close_all_playwright.py dist-qa/index.html dist/index.html <截圖資料夾>
# 每條航線兩種結束：
#   A. 有未登機旅客（未抵達的遲到旅客、延長登機到上限仍在場的旅客）→ 關艙面板：查托運 → 卸載或拉掉 → 全部處理完才結算
#   B. 沒有未登機旅客 → 不出現面板，直接結算
# 也檢查：協尋（線索、派人找）只在巴黎、紐約；托運資料所有航線都有；人數恆等式；結算只出現一次
import asyncio, sys, os, json
_QA = sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html'
_REL = sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html'
_OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp/gate_close_all_qa'
sys.argv = [sys.argv[0], _QA, _REL, _OUT]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noshow_playwright.py'), encoding='utf-8').read().split('async def main():')[0])

CITIES = [('tyo', '東京'), ('sel', '首爾'), ('bkk', '曼谷'), ('cts', '札幌'), ('par', '巴黎'), ('nyc', '紐約')]  # 札幌 CTS（第二批新航線）：關艙核對開、協尋不開
RES = """(() => { const r = window.__fmb_result; if (!r) return null;
  return { boarded: r.boarded, waitingLeft: r.waitingLeft, playerDenied: r.playerDenied, boardable: r.boardable, redirected: r.redirected, validDenied: r.validDenied,
    total: r.total, noShow: r.noShow, pulledPax: r.pulledPax, offloadedBags: r.offloadedBags, closeDelay: r.closeDelay, delayPenalty: r.delayPenalty, overtimeSec: r.overtimeSec, overtimeEntered: r.overtimeEntered }; })()"""
# 場內旅客全部視為已處理完（登機），只留下要測的未登機旅客
CLEAR_SCENE = "__fmb.pax.forEach((p) => { if (!p.boarded && p.origIssue !== 'wrongGate' && !p.validDenial && p.status !== 'denied') { p.boarded = true; p.state = 'boarding'; p.returnAt = undefined; p.denyAt = undefined; } })"
# 跳到停止登機；不觸發航班事件；延長登機直接跳到上限
TIME_UP = "(() => { __fmb.globals.forEach((x) => { x.fired = true; }); __fmb.t = __fmb.total - 0.01; const iv = setInterval(() => { if (__fmb.ot && !__fmb.gateClose && __fmb.t < __fmb.ot.cap - 0.02) __fmb.t = __fmb.ot.cap - 0.01; if (__fmb.ended || __fmb.gateClose) clearInterval(iv); }, 50); })()"

def identity(r):
    return r and r['boarded'] + r['waitingLeft'] + r['playerDenied'] == r['boardable'] and r['boardable'] + r['redirected'] + r['validDenied'] == r['total']

async def process_close(pg):
    """照玩家操作處理關艙名單：點旅客查托運 → 沒托運拉掉、有托運通知同事卸載（等回報）"""
    for _ in range(80):
        if await ev(pg, "!!window.__fmb_result"): return True
        rep = pg.locator('.gc-report:not([disabled])')  # Issue #65：名單處理完要按「通報…並關艙」才結算
        if await rep.count(): await rep.first.click(); await pg.wait_for_timeout(250); continue
        go = pg.locator('.gc-row:not(.done) .gc-go')
        if await go.count(): await go.first.click(); await pg.wait_for_timeout(250); continue
        who = pg.locator('.gc-row.open:not(.done) .gc-who')
        if await who.count() and await who.first.get_attribute('aria-expanded') != 'true': await who.first.click(); await pg.wait_for_timeout(250); continue
        await pg.wait_for_timeout(400)
    return await ev(pg, "!!window.__fmb_result")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for vp, mob in [({'width': 1280, 'height': 720}, False), ({'width': 844, 'height': 390}, True)]:
            tag = f"{vp['width']}x{vp['height']}"
            for rid, city in CITIES:
                # ===== A. 有未登機旅客：一位在場（延長登機到上限→改搭下一班，固定 2 件托運）＋一位未抵達（0 件托運）=====
                ctx, pg, errs = await ctx_with(b, REL, vp=vp, mob=mob)
                await start(pg, city); await pg.wait_for_timeout(400)
                bags_all = await ev(pg, "[...__fmb.pax, ...__fmb.late].every((p) => Array.isArray(p.checkedBags))")
                check(f'{tag} {city}：每位旅客都有托運資料', bags_all)
                info = await ev(pg, """(() => {
                  const keep = __fmb.pax.find((p) => p.state === 'queue' && !p.issue && !p.stroller && !p.wcFlow) || __fmb.pax.find((p) => p.state === 'queue');
                  __fmb.pax.forEach((p) => { if (p !== keep && !p.boarded && p.origIssue !== 'wrongGate' && !p.validDenial && p.status !== 'denied') { p.boarded = true; p.state = 'boarding'; p.returnAt = undefined; p.denyAt = undefined; } });
                  keep.checkedBags = ['FM 450001', 'FM 450002'];
                  __fmb.late.forEach((l) => { if (l.unreachable) l.state = 'gone'; });  // 叫不來的旅客另外在情境 C 測
                  let miss = __fmb.late.find((l) => !l.unreachable);
                  if (miss) { miss.state = 'waiting'; miss.spawnAt = 1e9; miss.contacted = false; miss.checkedBags = []; }
                  __fmb.finalCalled = true; __fmb.manualCalls = 9;
                  return { keep: keep.id, miss: miss ? miss.id : null };
                })()""")
                await ev(pg, TIME_UP)
                await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 15000)
                gc = await ev(pg, "__fmb.gateClose && __fmb.gateClose.rows.map((r) => ({ id: r.paxId, where: r.where, bags: r.bags.length }))")
                n_expect = 1 + (1 if info['miss'] is not None else 0)
                check(f'{tag} {city}：有未登機旅客 → 進關艙面板（{n_expect} 位）', gc is not None and len(gc) == n_expect and await pg.locator('.gc-sheet').count() == 1, {'rows': gc, 'info': info})
                if gc:
                    check(f'{tag} {city}：在場未登機的旅客列「在登機門」、2 件托運', any(r['id'] == info['keep'] and r['where'] == 'atGate' and r['bags'] == 2 for r in gc), gc)
                    if info['miss'] is not None:
                        check(f'{tag} {city}：未抵達的旅客列「未到」、沒有托運', any(r['id'] == info['miss'] and r['where'] == 'missing' and r['bags'] == 0 for r in gc), gc)
                check(f'{tag} {city}：協尋只在巴黎、紐約（{"有" if rid in ("par", "nyc") else "沒有"}線索與派人找）', (await ev(pg, "__fmb.noShow")) == (rid in ('par', 'nyc')))
                await pg.wait_for_timeout(900)  # 等面板淡入完成再截圖
                await pg.screenshot(path=OUT + f'{tag}_{rid}_gate_close.png')
                check(f'{tag} {city}：名單還沒處理完不會結算', not await ev(pg, "!!window.__fmb_result"))
                done = await process_close(pg)
                await pg.wait_for_timeout(400)
                r = await ev(pg, RES)
                check(f'{tag} {city}：名單全部處理完才結算（卸下 2 件、拉掉 {n_expect} 位）', done and r and r['offloadedBags'] == 2 and r['pulledPax'] == n_expect, r)
                check(f'{tag} {city}：延誤＝延長登機 30 秒＋關門後，合併扣分', r and (r['overtimeSec'] or 0) >= 29.5 and r['closeDelay'] > r['overtimeSec'] and abs(r['delayPenalty'] - min(250, round((r['closeDelay'] - 5) * 4))) <= 1, r)  # closeDelay 只留一位小數
                check(f'{tag} {city}：人數恆等式成立、未完成登機含這 {n_expect} 位', identity(r) and r['waitingLeft'] >= n_expect, r)
                check(f'{tag} {city}：結算只出現一次', await ev(pg, "document.querySelectorAll('.result, .rs-wrap, [data-screen=result]').length") <= 1)
                check(f'{tag} {city} A 沒有程式錯誤', not errs, errs)
                await ctx.close()
                if mob: continue
                # ===== B. 沒有未登機旅客：不出現面板，直接結算 =====
                ctx, pg, errs = await ctx_with(b, REL, vp=vp, mob=mob)
                await start(pg, city); await pg.wait_for_timeout(400)
                await ev(pg, CLEAR_SCENE + "; __fmb.late.forEach((l) => { l.state = 'gone'; }); __fmb.finalCalled = true")
                await ev(pg, TIME_UP)
                await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 15000)
                r = await ev(pg, RES)
                check(f'{tag} {city}：沒有未登機旅客 → 不出現關艙面板、直接結算', not await ev(pg, "!!__fmb.gateClose") and r and r['closeDelay'] is None and not r['pulledPax'], r)
                check(f'{tag} {city} B：人數恆等式成立', identity(r), r)
                check(f'{tag} {city} B 沒有程式錯誤', not errs, errs)
                await ctx.close()
        # ===== C. Issue #45 方案 B：叫不來的未到旅客（只在沒有協尋的航線：東京、首爾、曼谷，每班 50%）=====
        for rid, city in CITIES[:3]:
            pg = ctx = None
            for attempt in range(25):  # 50% 機率，開到有為止
                ctx, pg, errs = await ctx_with(b, REL)
                await start(pg, city); await pg.wait_for_timeout(200)
                if await ev(pg, "__fmb.late.some((p) => p.unreachable)"): break
                await ctx.close(); ctx = None
            check(f'{city} C：開班時抽到叫不來的未到旅客（{attempt + 1} 次內）', ctx is not None)
            if ctx is None: continue
            gh = await ev(pg, "(() => { const p = __fmb.late.find((x) => x.unreachable); return { id: p.id, name: p.name, spawnAt: p.spawnAt, respond: p.respondOnCall, bags: p.checkedBags.length, state: p.state }; })()")
            check(f'{city} C：不會自己出現、廣播不回應、有托運資料、狀態是未抵達', gh['spawnAt'] >= 1e8 and gh['respond'] == 0 and gh['state'] == 'waiting', gh)
            check(f'{city} C：協尋只在巴黎、紐約（這條航線沒有線索）', not await ev(pg, "__fmb.noShow"))
            # 跳到最後登機後連續再次廣播：旅客都不會回應、不會出現
            await ev(pg, "__fmb.t = Math.max(__fmb.t, 0.6 * __fmb.baseTotal + 0.05)")
            await wait(pg, "() => __fmb.finalCalled || !!__fmb.modal", 6000)
            while await handle_modal(pg): pass
            for _ in range(2):
                await wait(pg, "() => { const b = document.querySelector('.fc-call'); return !b || !b.disabled; }", 20000)
                if await pg.locator('.fc-call:not([disabled])').count():
                    if await pg.locator('.fc-head, .fc-toggle').count() and not await pg.locator('.fc-call').is_visible(): await pg.locator('.fc-head, .fc-toggle').first.click()
                    await pg.locator('.fc-call:not([disabled])').first.click(); await pg.wait_for_timeout(300)
                    await ev(pg, "__fmb.t += 9 * __fmb.rpg")  # 廣播 8 遊戲秒後才有結果
                    await pg.wait_for_timeout(600)
                    while await handle_modal(pg): pass
            st = await ev(pg, f"(() => {{ const p = __fmb.late.find((x) => x.id === {gh['id']}); return {{ contacted: !!p.contacted, state: p.state, inScene: __fmb.pax.some((x) => x.id === {gh['id']}), calls: __fmb.manualCalls }}; }})()")
            check(f'{city} C：再次廣播後仍聯絡不上、沒有走到登機門', not st['contacted'] and st['state'] == 'waiting' and not st['inScene'], st)
            await ev(pg, CLEAR_SCENE + f"; __fmb.late.forEach((l) => {{ if (l.id !== {gh['id']}) l.state = 'gone'; }})")
            await ev(pg, TIME_UP)
            await wait(pg, "() => !!__fmb.gateClose || !!window.__fmb_result", 15000)
            rows = await ev(pg, "__fmb.gateClose && __fmb.gateClose.rows.map((r) => ({ id: r.paxId, where: r.where, bags: r.bags.length }))")
            check(f'{city} C：停止登機後進關艙面板，名單上有這位（未到、托運 {gh["bags"]} 件）', rows is not None and any(r['id'] == gh['id'] and r['where'] == 'missing' and r['bags'] == gh['bags'] for r in rows), rows)
            await pg.wait_for_timeout(900)
            await pg.screenshot(path=OUT + f'unreachable_{rid}_gate_close.png')
            done = await process_close(pg); await pg.wait_for_timeout(400)
            r = await ev(pg, RES + "")
            ur = await ev(pg, "window.__fmb_result && { unreachable: __fmb_result.unreachable, noShow: __fmb_result.noShow, lines: (__fmb_result.log || []).slice(-3) }")
            check(f'{city} C：處理完才結算；結算記「聯絡不上 1 位」，不算進未抵達／未完成登機', done and r and ur['unreachable'] == 1 and ur['noShow'] == 0, {'r': r, 'ur': ur})
            check(f'{city} C：人數恆等式成立（叫不來的旅客不列入應登機人數）', identity(r), r)
            check(f'{city} C：卸載 {gh["bags"]} 件、延誤合併扣分', r and (r['offloadedBags'] or 0) == gh['bags'] and abs(r['delayPenalty'] - min(250, round(max(0, r['closeDelay'] - (5 if r.get('overtimeEntered') else 10)) * 4))) <= 1, r)  # 寬限：沒進延長登機 10 秒、進入過 5 秒（noShow.ts delayGraceS，Iris 2026-12-28）
            check(f'{city} C 沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(main())
