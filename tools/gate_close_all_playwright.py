#!/usr/bin/env python3
# Issue #45：關艙行李核對推廣到所有航線（協尋維持紐約限定）
# 用法：npm run build:qa && npx vite build && python3 tools/gate_close_all_playwright.py dist-qa/index.html dist/index.html <截圖資料夾>
# 每條航線兩種結束：
#   A. 有未登機旅客（未抵達的遲到旅客、延長登機到上限仍在場的旅客）→ 關艙面板：查托運 → 卸載或拉掉 → 全部處理完才結算
#   B. 沒有未登機旅客 → 不出現面板，直接結算
# 也檢查：協尋（線索、派人找）只在紐約；托運資料所有航線都有；人數恆等式；結算只出現一次
import asyncio, sys, os, json
_QA = sys.argv[1] if len(sys.argv) > 1 else 'dist-qa/index.html'
_REL = sys.argv[2] if len(sys.argv) > 2 else 'dist/index.html'
_OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp/gate_close_all_qa'
sys.argv = [sys.argv[0], _QA, _REL, _OUT]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noshow_playwright.py'), encoding='utf-8').read().split('async def main():')[0])

CITIES = [('tyo', '東京'), ('sel', '首爾'), ('bkk', '曼谷'), ('par', '巴黎'), ('nyc', '紐約')]
RES = """(() => { const r = window.__fmb_result; if (!r) return null;
  return { boarded: r.boarded, waitingLeft: r.waitingLeft, playerDenied: r.playerDenied, boardable: r.boardable, redirected: r.redirected, validDenied: r.validDenied,
    total: r.total, noShow: r.noShow, pulledPax: r.pulledPax, offloadedBags: r.offloadedBags, closeDelay: r.closeDelay, delayPenalty: r.delayPenalty, overtimeSec: r.overtimeSec }; })()"""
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
                  let miss = __fmb.late[0];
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
                check(f'{tag} {city}：協尋只在紐約（{"有" if rid == "nyc" else "沒有"}線索與派人找）', (await ev(pg, "__fmb.noShow")) == (rid == 'nyc'))
                await pg.wait_for_timeout(900)  # 等面板淡入完成再截圖
                await pg.screenshot(path=OUT + f'{tag}_{rid}_gate_close.png')
                check(f'{tag} {city}：名單還沒處理完不會結算', not await ev(pg, "!!window.__fmb_result"))
                done = await process_close(pg)
                await pg.wait_for_timeout(400)
                r = await ev(pg, RES)
                check(f'{tag} {city}：名單全部處理完才結算（卸下 2 件、拉掉 {n_expect} 位）', done and r and r['offloadedBags'] == 2 and r['pulledPax'] == n_expect, r)
                check(f'{tag} {city}：延誤＝延長登機 30 秒＋關門後，合併扣分', r and (r['overtimeSec'] or 0) >= 29.5 and r['closeDelay'] > r['overtimeSec'] and r['delayPenalty'] == min(250, round((r['closeDelay'] - 5) * 4)), r)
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
        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    if FAIL: sys.exit(1)
asyncio.run(main())
