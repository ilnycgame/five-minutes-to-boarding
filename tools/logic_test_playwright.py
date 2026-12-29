import asyncio, random, json
from playwright.async_api import async_playwright
URL='file:///home/claude/fmb/dist/index.html?speed=6'
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

async def safe(pg, sel):
    try: await pg.click(sel, timeout=1200)
    except Exception: pass
CHECK = """() => { const g = window.__fmb; if (!g) return null;
  const bad = [];
  for (const p of g.pax) {
    if (p.boarded && !(p.status === 'boarded' || p.status === 'referred')) bad.push('boarded-status ' + p.name + ' ' + p.status);
    if (p.boarded && p.issue) bad.push('boarded-with-issue ' + p.name + ' ' + p.issue);
    if (p.status === 'redirected' && p.boarded) bad.push('redirected-boarded ' + p.name);
  }
  return bad; }"""
async def run(b, dest, mode, seed):
    random.seed(seed)
    pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(300)
    await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({coins:0,xp:5000,tutorialSeen:true,challenge:true}))")
    await pg.reload(); await pg.wait_for_timeout(300)
    await safe(pg,'text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200)
    await safe(pg, f'.fb-row:has-text("{dest}")'); await safe(pg,'text=開始登機作業'); await pg.wait_for_timeout(400)
    problems=set(); viol=0
    for i in range(1500):
        if await pg.locator('.res4').count(): break
        if await pg.locator('.pause2').count(): await safe(pg,'text=繼續值勤'); continue
        bad = await pg.evaluate(CHECK)
        if bad: problems.update(bad)
        n = await pg.locator('.ev2-opt').count()
        if n:
            if mode=='violate':
                # 優先選違規／不佳選項，驗證不會因此登機
                texts=[await pg.locator('.ev2-opt').nth(k).inner_text() for k in range(n)]
                k = next((k for k,t in enumerate(texts) if any(w in t for w in ['直接放行','帶上去','先讓他上機','直接跑進去','上機後','自己慢慢走','自己找空位','反正都要出國'])), None)
                if k is None or viol > 25: k = random.randrange(n)
                else: viol += 1
            else: k = random.randrange(n)
            try: await pg.locator('.ev2-opt').nth(k).click(timeout=1200)
            except Exception: pass
            await pg.wait_for_timeout(60); continue
        if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
        if await pg.locator('.overlay').count(): await pg.wait_for_timeout(80); continue
        if await pg.locator('.u-scan:not([disabled])').count():
            if random.random() < 0.3: await safe(pg,'.act2 .u-talk'); await pg.wait_for_timeout(80); continue
            await safe(pg,'.u-scan'); await pg.wait_for_timeout(80); continue
        if await pg.locator('.act-grid').count():
            await safe(pg, random.choice(['.act-grid .u-board','.act-grid .u-board','.act-grid .u-holdpink','.act-grid .u-assist','.act-grid .u-talk'])); await pg.wait_for_timeout(80); continue
        await pg.wait_for_timeout(100)
    await pg.wait_for_timeout(600)
    r = await pg.evaluate("() => window.__fmb_result && {validDenied: __fmb_result.validDenied, playerDenied: __fmb_result.playerDenied, talk: __fmb_result.talkTotal, stories: __fmb_result.stories.length, missions: __fmb_result.missions.length, ach: __fmb_result.newAch.length, recap: __fmb_result.recap.length, boarded: __fmb_result.boarded, referred: __fmb_result.referred, boardable: __fmb_result.boardable, denied: __fmb_result.denied, redirected: __fmb_result.redirected, waitingLeft: __fmb_result.waitingLeft, total: __fmb_result.total, violations: __fmb_result.violations, stars: __fmb_result.stars}")
    final = await pg.evaluate("""() => { const g = window.__fmb; const c = {}; for (const p of g.pax) c[p.status] = (c[p.status]||0)+1;
      const playerDenied = g.pax.filter(p => p.status==='denied' && !p.validDenial).length;
      const wrongGateLeft = g.pax.filter(p => p.issue==='wrongGate' && p.status!=='redirected').length;
      const validOut = g.pax.filter(p => p.validDenial).length;
      return {c, playerDenied, wrongGateLeft, validOut}; }""")
    ok_sum = r and (r['boarded'] + r['waitingLeft'] + r['playerDenied'] == r['boardable']) and (r['boardable'] + r['redirected'] + r['validDenied'] == r['total']) and r['playerDenied'] == final['playerDenied']
    ok_total = r and (r['boardable'] + r['redirected'] + final['wrongGateLeft'] + final['validOut'] - len([1 for _ in []]) >= r['total'] - 0)
    print(dest, mode, 'result' if r else 'NO RESULT', r, final['c'], 'sum-ok' if ok_sum else 'SUM-MISMATCH', 'problems:', sorted(problems)[:5], errs[:3])
    await pg.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for i,(d,m) in enumerate([('紐約','violate'),('巴黎','violate'),('紐約','random'),('曼谷','random'),('首爾','violate'),('東京','random'),('巴黎','random'),('紐約','violate'),('曼谷','violate'),('東京','violate')]):
            await run(b, d, m, i)
        await b.close()
asyncio.run(main())
