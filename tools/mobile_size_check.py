import asyncio
from playwright.async_api import async_playwright
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w,h,name in [(932,430,'iPhone Pro Max'),(844,390,'iPhone 14'),(740,360,'Android 小'),(667,375,'iPhone SE'),(568,320,'iPhone 5/SE1')]:
            pg = await b.new_page(viewport={'width':w,'height':h}, has_touch=True, is_mobile=True)
            await pg.goto('file:///home/claude/fmb/dist/index.html'); await pg.wait_for_timeout(200)
            await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({tutorialSeen:true}))"); await pg.reload(); await pg.wait_for_timeout(300)
            await pg.tap('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200); await pg.tap('text=開始登機作業'); await pg.wait_for_timeout(1500)
            m = await pg.evaluate("""() => { const r = s => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect());
              const btn = r('.act2 .ubtn'); const txt = getComputedStyle(document.querySelector('.pc-name')).fontSize;
              const sc = document.querySelector('.frame').getBoundingClientRect().width / document.querySelector('.frame').offsetWidth;
              const over = [...document.querySelectorAll('.panel2 *')].filter(e => { const a = e.getBoundingClientRect(), p = document.querySelector('.panel2').getBoundingClientRect(); return a.width && (a.bottom > p.bottom + 1 || a.right > p.right + 1); }).length;
              return { minBtnH: Math.min(...btn.map(x => x.height)).toFixed(0), minBtnW: Math.min(...btn.map(x => x.width)).toFixed(0), name: (parseFloat(txt) * sc).toFixed(1), smallest: (12 * sc).toFixed(1), overflow: over }; }""")
            print(f'{name} {w}x{h}: 按鈕最小 {m["minBtnW"]}×{m["minBtnH"]}px、旅客姓名 {m["name"]}px、最小標籤 {m["smallest"]}px、互動區溢出元素 {m["overflow"]}')
            await pg.close()
        await b.close()
asyncio.run(main())
