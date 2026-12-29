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
        for vp,mob,tag in [({'width':1280,'height':720},False,'d'),({'width':844,'height':390},True,'m')]:
            pg = await b.new_page(viewport=vp, has_touch=mob, is_mobile=mob)
            await pg.goto('file:///home/claude/fmb/dist/index.html?speed=2'); await pg.wait_for_timeout(200)
            await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({xp:5000,tutorialSeen:true}))"); await pg.reload(); await pg.wait_for_timeout(300)
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row:has-text("紐約")'); await pg.click('text=開始登機作業'); await pg.wait_for_timeout(600)
            await pg.evaluate("() => { const g = __fmb; g.globals = g.globals.filter(x => x.id !== 'gateChange'); g.globals.push({id:'gateChange', at: g.t + 0.3, fired:false}); }")
            await pg.wait_for_selector('.ev2-opt:has-text("立即中英文廣播")', timeout=8000)
            await pg.screenshot(path=f'gate_{tag}_before.png')
            await pg.locator('.ev2-opt:has-text("立即中英文廣播")').click(); await pg.wait_for_timeout(300)
            await pg.locator('.evcard2 .u-board').click(); await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'gate_{tag}_after.png')
            hud = await pg.locator('.hgate').inner_text(); patch = await pg.locator('.gate-patch').inner_text()
            print(tag, 'HUD', hud, 'sign', patch)
            await pg.close()
        await b.close()
asyncio.run(main())
