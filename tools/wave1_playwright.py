#!/usr/bin/env python3
# 第一波輕量版瀏覽器驗證與多解析度截圖（桌面 1280x720、手機橫向 844x390、小手機橫向 568x320）
# 用法：python3 tools/wave1_playwright.py dist/index.html /workspace/fmbt-ui-shots-wave1
import asyncio, sys, os, re
from playwright.async_api import async_playwright

REL = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else '/workspace/fmbt-ui-shots-wave1')
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'

PASS = 0
FAIL = 0

async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print('PASS', name)
    else:
        FAIL += 1
        print('FAIL', name, info)

SV = {
    'version': 2, 'xp': 3200, 'flights': 25, 'coins': 600,
    'tutorialSeen': True, 'tutorial': 'done',
    'strollerTutorial': 'done', 'wheelchairTutorial': 'done',
    'best': {'tyo': 3, 'sel': 3, 'bkk': 3, 'par': 3, 'nyc': 3},
    'achievements': ['first', 'perfect', 'seoul_shopper', 'find_everywhere', 'jfk_gatekeeper', 'transcontinental_master'],
    'stats': {'assisted': 10, 'stories': 5, 'routes': ['tyo', 'sel', 'bkk', 'par', 'nyc'], 'lostPassHelped': 10},
}

TRAITS = {
    '東京': '極速準點・新手熱身',
    '首爾': '搶購熱線・行李爆量',
    '曼谷': '渡假家庭・動線調度',
    '札幌': '冬旅爆買・手提超件',  # 第二批新航線札幌 CTS
    '巴黎': '優雅長程・特殊關照',
    '紐約': '魔王紅眼・突發連鎖',
}

async def open_page(browser, vp, mob=False, query='speed=1.001'):
    ctx = await browser.new_context(viewport=vp, has_touch=mob, is_mobile=mob)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + REL + ('?' + query if query else ''))
    await pg.wait_for_timeout(120)
    await pg.evaluate("""(s) => {
        localStorage.clear();
        localStorage.setItem('fmb_save_v1', JSON.stringify(s));
        localStorage.setItem('fmb_seen_notice_stable', '9.9.9');
        localStorage.setItem('fmb_seen_notice_beta', '9.9.9');
    }""", SV)
    await pg.reload()
    await pg.wait_for_timeout(250)
    ov = pg.locator('.overlay button')
    if await ov.count():
        await ov.first.click()
        await pg.wait_for_timeout(150)
    return ctx, pg, errs

async def check_no_clip(pg, sel):
    return await pg.evaluate("""(sel) => {
        const el = document.querySelector(sel);
        const frame = document.querySelector('.frame');
        if (!el || !frame) return { ok: false, reason: 'missing' };
        const er = el.getBoundingClientRect();
        const fr = frame.getBoundingClientRect();
        const ok = er.width > 0 && er.height > 0 && er.left >= fr.left - 2 && er.right <= fr.right + 2 && er.top >= fr.top - 2 && er.bottom <= fr.bottom + 2;
        return { ok, er: { l: Math.round(er.left), r: Math.round(er.right), t: Math.round(er.top), b: Math.round(er.bottom), w: Math.round(er.width), h: Math.round(er.height) }, fr: { l: Math.round(fr.left), r: Math.round(fr.right), t: Math.round(fr.top), b: Math.round(fr.bottom) } };
    }""", sel)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # 1. 選航班畫面：各航線特色標籤（含札幌）＋3 種解析度無裁切
        for vp, mob, tag in [
            ({'width': 1280, 'height': 720}, False, '1280x720'),
            ({'width': 844, 'height': 390}, True, '844x390'),
            ({'width': 568, 'height': 320}, True, '568x320'),
        ]:
            ctx, pg, errs = await open_page(b, vp, mob)
            await pg.locator('button:has-text("開始值勤")').click(); await pass_checkin(pg)
            await pg.wait_for_timeout(200)
            for city, expected in TRAITS.items():
                await pg.locator(f'.fb-row:has-text("{city}")').click()
                await pg.wait_for_timeout(120)
                txt = await pg.locator('.sd-trait').inner_text()
                box = await check_no_clip(pg, '.sd-trait')
                check(f'{tag} {city} 顯示航線特色「{expected}」且無裁切', expected in txt and box['ok'], f'txt={txt} box={box}')
                if city == '紐約':
                    await pg.screenshot(path=os.path.join(OUT, f'route_nyc_{tag}.png'))
                if city == '首爾' and tag == '1280x720':
                    await pg.screenshot(path=os.path.join(OUT, f'route_sel_{tag}.png'))
            check(f'{tag} 選航班無程式錯誤', len(errs) == 0, str(errs))
            await ctx.close()

        # 2. 新事件卡：登機證找不到（lostPass，3 選 1）與免稅品加購（dutyFree）
        for vp, mob, tag in [
            ({'width': 1280, 'height': 720}, False, '1280x720'),
            ({'width': 844, 'height': 390}, True, '844x390'),
        ]:
            ctx, pg, errs = await open_page(b, vp, mob)
            await pg.locator('button:has-text("開始值勤")').click(); await pass_checkin(pg)
            await pg.locator('.fb-row:has-text("東京")').click()
            await pg.locator('button:has-text("開始登機作業")').click()
            await pg.wait_for_timeout(400)
            # 設定櫃檯旅客為 lostPass（無須先對話）
            await pg.evaluate("""() => {
                const g = window.__fmb;
                const cp = g.pax.find(p => p.state === 'counter') || g.pax[0];
                cp.issue = 'lostPass'; cp.origIssue = 'lostPass'; cp.need = null; cp.featured = undefined; cp.talked = true; cp.scanned = false; cp.group = 1;
            }""")
            await pg.wait_for_timeout(150)
            await pg.locator('button:has-text("掃描登機證")').click()
            await pg.wait_for_selector('.evcard2', timeout=6000)
            await pg.wait_for_timeout(150)
            ev_title = await pg.locator('.evcard2 .ev2-title').inner_text()
            opts = await pg.locator('.ev2-opt b').all_inner_texts()
            img_ok = await pg.evaluate("() => { const im = document.querySelector('.ev2-icon img'); return !!im && im.complete && im.naturalWidth > 0; }")
            ev_box = await check_no_clip(pg, '.evcard2')
            check(f'{tag} lostPass 事件卡標題與 3 選項正確', '登機證找不到' in ev_title and set(opts) == {'幫查電子登機證', '請先靠邊找', '請回櫃檯補印'}, f'title={ev_title} opts={opts}')
            check(f'{tag} lostPass 圖示載入且卡片無裁切', img_ok and ev_box['ok'], f'img_ok={img_ok} box={ev_box}')
            await pg.screenshot(path=os.path.join(OUT, f'event_lostPass_{tag}.png'))
            await pg.locator('.ev2-opt:has-text("幫查電子登機證")').click()
            await pg.wait_for_timeout(150)
            await pg.locator('.evcard2 button:has-text("繼續")').click()
            await pg.wait_for_timeout(150)
            check(f'{tag} lostPass 處理後無程式錯誤', len(errs) == 0, str(errs))
            await ctx.close()

        # dutyFree on Seoul (desktop)
        ctx, pg, errs = await open_page(b, {'width': 1280, 'height': 720}, False)
        await pg.locator('button:has-text("開始值勤")').click(); await pass_checkin(pg)
        await pg.locator('.fb-row:has-text("首爾")').click()
        await pg.locator('button:has-text("開始登機作業")').click()
        await pg.wait_for_timeout(400)
        await pg.evaluate("""() => {
            const g = window.__fmb;
            const cp = g.pax.find(p => p.state === 'counter') || g.pax[0];
            cp.issue = 'dutyFree'; cp.origIssue = 'dutyFree'; cp.need = null; cp.featured = undefined; cp.talked = true; cp.scanned = false; cp.group = 1;
        }""")
        await pg.wait_for_timeout(150)
        await pg.locator('button:has-text("掃描登機證")').click()
        await pg.wait_for_selector('.evcard2', timeout=6000)
        await pg.wait_for_timeout(150)
        df_title = await pg.locator('.evcard2 .ev2-title').inner_text()
        df_img = await pg.evaluate("() => { const im = document.querySelector('.ev2-icon img'); return !!im && im.complete && im.naturalWidth > 0; }")
        check('1280x720 dutyFree 事件卡顯示與圖示正確', '最後一刻的免稅品加購' in df_title and df_img, f'title={df_title} img={df_img}')
        await pg.screenshot(path=os.path.join(OUT, 'event_dutyFree_1280x720.png'))
        await pg.locator('.ev2-opt:has-text("引導併入隨身袋或辦機邊託運")').click()
        await pg.wait_for_timeout(150)
        handled = await pg.evaluate("() => window.__fmb.bagDutyHandled")
        check('首爾處理 dutyFree 後 bagDutyHandled 累計為 1', handled == 1, f'handled={handled}')
        check('dutyFree 無程式錯誤', len(errs) == 0, str(errs))
        await ctx.close()

        # 3. 紐約 JFK 二次抽檢（30 秒）與最後 1 分鐘加速提醒（沿用現有 HUD／廣播卡）
        for vp, mob, tag in [
            ({'width': 1280, 'height': 720}, False, '1280x720'),
            ({'width': 844, 'height': 390}, True, '844x390'),
        ]:
            ctx, pg, errs = await open_page(b, vp, mob)
            await pg.locator('button:has-text("開始值勤")').click(); await pass_checkin(pg)
            await pg.locator('.fb-row:has-text("紐約")').click()
            await pg.locator('button:has-text("開始登機作業")').click()
            await pg.wait_for_timeout(450)
            await pg.evaluate("""() => {
                const g = window.__fmb;
                g.globals.forEach(x => { x.fired = true; });
                g.t = g.secCheck.at + 0.05;
            }""")
            await pg.wait_for_selector('.hcard.timer.sec-check', timeout=4000)
            await pg.wait_for_timeout(200)
            htag = await pg.locator('.hcard.timer.sec-check .htag').inner_text()
            tbox = await check_no_clip(pg, '.hcard.timer.sec-check')
            check(f'{tag} JFK 二次抽檢於既有計時卡顯示「二次抽檢」且無裁切', '二次抽檢' in htag and tbox['ok'], f'htag={htag} box={tbox}')
            await pg.screenshot(path=os.path.join(OUT, f'jfk_sec_check_{tag}.png'))

            if tag == '1280x720':
                # 撥到最後 38 秒並確保至少 1 位未抵達旅客，驗證現有最後登機卡加上 jfk-urgent 脈衝
                await pg.evaluate("""() => {
                    const g = window.__fmb;
                    if (!g.late.length) {
                        const p = g.pax[g.pax.length - 1];
                        g.late.push({ ...p, id: 9999, name: '陳測試', state: 'waiting', spawnAt: g.total + 999, origIssue: 'late', validDenial: false });
                    }
                    g.t = g.total - 38 * g.rpg;
                }""")
                await pg.wait_for_selector('.fc-card.jfk-urgent', timeout=4000)
                await pg.wait_for_timeout(200)
                step_val = await pg.evaluate("() => window.__fmb.jfkUrgentStep")
                check('1280x720 JFK 最後 1 分鐘加速提醒啟動且沿用現有最後登機卡', step_val >= 1, f'step={step_val}')
                await pg.screenshot(path=os.path.join(OUT, 'jfk_lastmin_urgent_1280x720.png'))
            check(f'{tag} JFK 測試無程式錯誤', len(errs) == 0, str(errs))
            await ctx.close()

        # 4. 成就畫面（我的地勤 → 成就）
        for vp, mob, tag in [
            ({'width': 1280, 'height': 720}, False, '1280x720'),
            ({'width': 844, 'height': 390}, True, '844x390'),
        ]:
            ctx, pg, errs = await open_page(b, vp, mob)
            await pg.locator('button:has-text("我的地勤")').click()
            await pg.wait_for_timeout(200)
            await pg.locator('button:has-text("成就")').click()
            await pg.wait_for_timeout(200)
            body_txt = await pg.locator('.screen').inner_text()
            for title in ['首爾血拚見證者', '翻遍全世界', 'JFK 終局守門員', '跨洲全制霸']:
                check(f'{tag} 成就清單顯示「{title}」', title in body_txt)
            # 捲到底部以截圖看到新成就
            # 札幌上線後另有「跨洲全制霸・7 條」，用完全相同的名稱找 5 條階那張卡
            await pg.locator('.uc-name', has_text=re.compile(r'^跨洲全制霸$')).scroll_into_view_if_needed()
            await pg.wait_for_timeout(150)
            await pg.screenshot(path=os.path.join(OUT, f'achievements_{tag}.png'))
            check(f'{tag} 成就畫面無程式錯誤', len(errs) == 0, str(errs))
            await ctx.close()

        await b.close()
    print(f'\nSUMMARY {PASS}/{PASS + FAIL} passed')
    sys.exit(1 if FAIL else 0)

asyncio.run(main())
