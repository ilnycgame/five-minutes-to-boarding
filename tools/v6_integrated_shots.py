import asyncio
from playwright.async_api import async_playwright
DIST='file:///home/claude/five-minutes-to-boarding/dist/index.html?speed=0.5'
OUT='qa/v6_pilot/round3/raw_shots/'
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
        for vp,mob,tag in [({'width':1280,'height':720},False,'desktop'),({'width':844,'height':390},True,'mobile')]:
            pg = await b.new_page(viewport=vp, has_touch=mob, is_mobile=mob, device_scale_factor=2 if mob else 1)
            await pg.goto(DIST); await pg.wait_for_timeout(200)
            await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({xp:5000,tutorialSeen:true,staff:'m'}))"); await pg.reload(); await pg.wait_for_timeout(300)
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
            await pg.wait_for_function("() => window.__fmb && __fmb.pax.some(p=>p.state==='counter')", timeout=10000)
            await pg.evaluate("() => { const c=__fmb.pax.find(p=>p.state==='counter'); c.sprite='v5_pax_businesswoman'; c.name='林小安'; c.kind='business'; c.expr='happy'; c.issue='passport'; c.need=null; c.prepped=false; }")
            await pg.wait_for_timeout(300); await pg.screenshot(path=f'{OUT}{tag}_1_happy.png')
            await pg.click('.u-scan'); await pg.wait_for_selector('.ev2-opt', timeout=20000); await pg.wait_for_timeout(500)
            await pg.screenshot(path=f'{OUT}{tag}_2_passport_event.png')
            # 關閉事件視窗，讓場景顯示擔心表情與男地勤電腦姿勢
            await pg.evaluate("() => { __fmb.modal=null; }"); await pg.wait_for_timeout(150)
            await pg.screenshot(path=f'{OUT}{tag}_3_worried_scene.png')
            await pg.evaluate("() => { const c=__fmb.pax.find(p=>p.sprite==='v5_pax_businesswoman'); c.patience=20; }"); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'{OUT}{tag}_4_angry_fallback.png')
            await pg.close()
        await b.close()
asyncio.run(main())
