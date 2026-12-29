import asyncio, json, sys
from playwright.async_api import async_playwright
BASE='file:///home/claude/fmb/dist/index.html'
SAVE={'coins':900,'xp':1600,'tutorialSeen':True,'achievements':['first','perfect'],'owned':['u_navy','s_day','s_sunset','l_plant'],
      'records':[{'dest':'東京','flightNo':'FM 102','stars':3,'score':2400,'boarded':10,'total':10,'sat':88,'coins':150,'date':1764400000000},{'dest':'巴黎','flightNo':'FM 470','stars':2,'score':1800,'boarded':12,'total':14,'sat':74,'coins':120,'date':1764480000000}],
      'flights':2,'best':{'tyo':3,'par':2},'stats':{'assisted':4,'stories':2,'routes':['tyo','par']}}
MEASURE = """() => {
  const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const inView = r => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const btns = [...document.querySelectorAll('button, .fb-row, summary, .set-row, label.sd-toggle')].filter(vis).filter(b => inView(b.getBoundingClientRect()) && !b.closest('.hud2 .hcard'));
  const small = btns.filter(b => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(b => (b.innerText||b.className).trim().slice(0,14) + ' ' + Math.round(b.getBoundingClientRect().width) + '×' + Math.round(b.getBoundingClientRect().height));
  let minF = 99, minTxt = '';
  const walker = document.createTreeWalker(document.querySelector('.frame'), NodeFilter.SHOW_TEXT);
  let n; while ((n = walker.nextNode())) { const t = n.textContent.trim(); if (!t) continue; const el = n.parentElement; if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (!inView(r)) continue;
    const sc = el.getBoundingClientRect().height ? (function(){ let m = new DOMMatrix(getComputedStyle(document.querySelector('.frame')).transform); return m.a; })() : 1;
    const f = parseFloat(getComputedStyle(el).fontSize) * sc * (el.closest('.world') ? 0.75 : 1); if (f < minF) { minF = f; minTxt = t.slice(0, 12); } }
  const fr = document.querySelector('.frame').getBoundingClientRect();
  const out = btns.filter(b => { const r = b.getBoundingClientRect(); return r.right > fr.right + 1 || r.bottom > fr.bottom + 1 || r.left < fr.left - 1; }).length;
  return { small: small.slice(0, 6), nSmall: small.length, minFont: Math.round(minF * 10) / 10, minTxt, outOfFrame: out };
}"""
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

async def main():
    sizes=[(932,430),(844,390),(740,360),(667,375),(568,320)]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w,h in sizes:
            pg = await b.new_page(viewport={'width':w,'height':h}, has_touch=True, is_mobile=True); errs=[]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(BASE); await pg.wait_for_timeout(200)
            await pg.evaluate("s => localStorage.setItem('fmb_save_v1', s)", json.dumps(SAVE)); await pg.reload(); await pg.wait_for_timeout(500)
            async def shot(name):
                await pg.wait_for_timeout(350)
                m = await pg.evaluate(MEASURE)
                await pg.screenshot(path=f'/home/claude/test/v5/{w}x{h}_{name}.png')
                print(f'{w}x{h} {name:8s} 小按鈕 {m["nSmall"]} {m["small"]}  最小字 {m["minFont"]}px「{m["minTxt"]}」 超出畫面 {m["outOfFrame"]}')
            await shot('home')
            await pg.tap('text=開始值勤'); await pass_checkin(pg); await shot('select')
            await pg.tap('.back2'); await pg.wait_for_timeout(200)
            await pg.tap('text=我的地勤'); await shot('staff')
            await pg.tap('.tabs2 button:has-text("升職獎勵")'); await shot('rank')
            await pg.tap('.back2'); await pg.wait_for_timeout(200)
            await pg.tap('text=航班紀錄'); await shot('records')
            await pg.tap('.back2'); await pg.wait_for_timeout(200)
            await pg.tap('text=設定'); await shot('settings')
            await pg.tap('.back2'); await pg.wait_for_timeout(200)
            await pg.tap('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200); await pg.tap('text=開始登機作業'); await pg.wait_for_timeout(1600)
            await shot('game')
            await pg.tap('.u-scan'); await pg.wait_for_timeout(1500)
            if await pg.locator('.ev2-opt').count(): await shot('event')
            else: await shot('scanned')
            if errs: print('ERRORS', errs[:2])
            await pg.close()
        await b.close()
asyncio.run(main())
