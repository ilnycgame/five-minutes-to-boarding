#!/usr/bin/env python3
# Issue #60：制服換裝系統與 5 階升職配件 Playwright 驗證＋視覺截圖
# 用法：python3 tools/uniform_playwright.py /abs/path/dist/index.html /workspace/fmbt-ui-shots-uniform
import asyncio, json, os, sys
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/workspace/fmbt-ui-shots-uniform').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
URL = 'file://' + FILE

PASS_N = 0
FAIL_N = 0

def ok(name, cond, info=''):
    global PASS_N, FAIL_N
    if cond:
        PASS_N += 1
        print(f'PASS {name}')
    else:
        FAIL_N += 1
        print(f'FAIL {name} {info}')

async def new_page(browser, vp, save_dict):
    ctx = await browser.new_context(viewport=vp, device_scale_factor=2)
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    await page.add_init_script(f"if (!localStorage.getItem('fmb_save_v1')) localStorage.setItem('fmb_save_v1', {json.dumps(json.dumps(save_dict))});")
    await page.add_init_script("localStorage.setItem('fmb_seen_notice_stable', '6.10.0');")
    await page.goto(URL, wait_until='load')
    await page.wait_for_timeout(350)
    # Close version notice modal if present
    close_notice = page.locator('.overlay button', has_text='我知道了')
    if await close_notice.count() > 0:
        await close_notice.first.click()
        await page.wait_for_timeout(200)
    return ctx, page, errs

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True)

        # 1. Desktop (1280x800): 購買、換穿、扣幣、試穿預覽、重整持久化、移除佔位文字
        save_d = {
            'version': 3, 'coins': 900, 'xp': 3200, 'flights': 15, 'tutorialSeen': True, 'tutorial': 'done',
            'staff': 'f', 'owned': ['u_navy', 's_day'], 'uniform': 'u_navy', 'scene': 's_day',
            'upgrades': {'scanner': 1, 'monitor': 1, 'seats': 0, 'mic': 0},
            'records': [], 'best': {}, 'settings': {'sfx': False, 'ambient': False, 'hints': True},
            'achievements': ['first'], 'stats': {'assisted': 2, 'stories': 1, 'routes': ['tyo']}, 'challenge': False,
        }
        ctx, page, errs = await new_page(browser, {'width': 1280, 'height': 800}, save_d)

        # Home screen check
        home_info = await page.evaluate("""() => {
          const st = document.querySelector('.hc-staff');
          const acc = st?.querySelector('.staff-acc');
          const btns = [...document.querySelectorAll('button.ubtn')].map((b) => b.innerText.trim());
          return { uni: st?.dataset.uniform, rank: st?.dataset.rank, tier: acc?.dataset.accTier, btns };
        }""")
        ok('首頁不新增按鈕且顯示預設制服＋5階配件',
           home_info['uni'] == 'default' and home_info['rank'] == '4' and home_info['tier'] == '4' and len(home_info['btns']) >= 4 and not any('制服' in b for b in home_info['btns']),
           home_info)

        # Open 我的地勤
        await page.get_by_role('button', name='我的地勤').click()
        await page.wait_for_timeout(250)

        # Check placeholders removed on 機場場景 & 升職獎勵
        await page.locator('.tabs2 button', has_text='機場場景').click()
        await page.wait_for_timeout(150)
        scene_txt = await page.locator('.staff-right').inner_text()
        ok('「機場場景」已移除「素材到位後開放」佔位文字', '素材到位後開放' not in scene_txt)

        await page.locator('.tabs2 button', has_text='升職獎勵').click()
        await page.wait_for_timeout(150)
        rank_txt = await page.locator('.staff-right').inner_text()
        ok('「升職獎勵」已移除佔位文字並列出制服配件', '素材到位後會加入升職獎勵' not in rank_txt and '制服配件：' in rank_txt)

        # Switch to 制服 tab
        await page.locator('.tabs2 button', has_text='制服').click()
        await page.wait_for_timeout(250)
        cards = await page.locator('[data-uniform-card]').count()
        ok('「制服」分頁顯示 4 張款式卡片', cards == 4, cards)

        # Try-on preview (click u_summer card without buying)
        await page.locator('[data-uniform-card="u_summer"]').click()
        await page.wait_for_timeout(150)
        preview_uni = await page.locator('.pick.on .staffimg').get_attribute('data-uniform')
        preview_txt = await page.locator('.uni-preview-bar').inner_text()
        ok('點擊未購款式卡片可在左欄即時試穿預覽', preview_uni == 'summer' and '試穿預覽' in preview_txt, (preview_uni, preview_txt))

        # Buy u_summer (200 -> 700), u_longhaul (300 -> 400), u_vintage (300 -> 100)
        await page.locator('[data-uniform-btn="u_summer"]').click()
        await page.wait_for_timeout(150)
        c1 = await page.locator('.wallet2').inner_text()
        ok('購買夏季短袖款扣 200 幣（餘 700）', '700' in c1, c1)

        await page.locator('[data-uniform-btn="u_longhaul"]').click()
        await page.wait_for_timeout(150)
        c2 = await page.locator('.wallet2').inner_text()
        ok('購買長程線大衣款扣 300 幣（餘 400）', '400' in c2, c2)

        await page.locator('[data-uniform-btn="u_vintage"]').click()
        await page.wait_for_timeout(250)
        c3 = await page.locator('.wallet2').inner_text()
        left_uni = await page.locator('.pick.on .staffimg').get_attribute('data-uniform')
        left_tier = await page.locator('.pick.on .staff-acc').get_attribute('data-acc-tier')
        ok('購買復古航空風扣 300 幣（餘 100）且保留 5 階配件', '100' in c3 and left_uni == 'vintage' and left_tier == '4', (c3, left_uni, left_tier))

        await page.screenshot(path=OUT + '01_desktop_wardrobe_vintage.png')

        # Back to home -> check vintage persists on home screen
        await page.locator('.topbar button, button.back2, button.back').first.click()
        await page.wait_for_timeout(250)
        home_uni2 = await page.locator('.hc-staff').get_attribute('data-uniform')
        ok('返回首頁立即顯示新穿戴的復古航空風', home_uni2 == 'vintage', home_uni2)
        await page.screenshot(path=OUT + '02_desktop_home_vintage.png')

        # Reload page -> verify persistence across reload
        await page.reload(wait_until='load')
        await page.wait_for_timeout(350)
        reloaded = await page.evaluate("""() => {
          const s = JSON.parse(localStorage.getItem('fmb_save_v1') || '{}');
          const st = document.querySelector('.hc-staff');
          return { coins: s.coins, uniform: s.uniform, owned: s.owned, domUni: st?.dataset.uniform, domRank: st?.dataset.rank };
        }""")
        ok('重新整理後制服與金幣完整保留',
           reloaded['coins'] == 100 and reloaded['uniform'] == 'u_vintage' and reloaded['domUni'] == 'vintage' and 'u_summer' in reloaded['owned'],
           reloaded)
        ok('桌面端流程無 JS 錯誤', len(errs) == 0, errs)
        await ctx.close()

        # 2. Mobile Landscape (844x390): 長程線大衣款 + 登機門督導 (rank 3, 一槓銀色肩章)
        save_m = {
            **save_d, 'coins': 450, 'xp': 1600, 'staff': 'm',
            'owned': ['u_navy', 'u_summer', 'u_longhaul', 's_day'], 'uniform': 'u_longhaul',
        }
        ctx, page, errs = await new_page(browser, {'width': 844, 'height': 390}, save_m)
        await page.get_by_role('button', name='我的地勤').click()
        await page.wait_for_timeout(250)
        await page.locator('.tabs2 button', has_text='制服').click()
        await page.wait_for_timeout(250)
        mob_info = await page.evaluate("""() => {
          const body = document.querySelector('.staff-body');
          const card = document.querySelector('[data-uniform-card="u_longhaul"]');
          const st = document.querySelector('.pick.on .staffimg');
          const acc = st?.querySelector('.staff-acc');
          return {
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
            uni: st?.dataset.uniform,
            tier: acc?.dataset.accTier,
            cardVisible: !!card && card.getBoundingClientRect().width > 120,
            bodyH: body?.getBoundingClientRect().height || 0,
          };
        }""")
        ok('手機橫向 844x390 制服分頁無水平溢位且正常顯示',
           not mob_info['overflowX'] and mob_info['uni'] == 'longhaul' and mob_info['tier'] == '3' and mob_info['cardVisible'],
           mob_info)
        await page.screenshot(path=OUT + '03_mobile_wardrobe_longhaul.png')
        ok('手機橫向流程無 JS 錯誤', len(errs) == 0, errs)
        await ctx.close()

        # 3. In-game gameplay: 玩家穿復古航空風＋5階配件 vs 地勤前輩（學長姐）維持預設制服
        save_g = {
            **save_d, 'coins': 100, 'xp': 3200, 'flights': 0, 'staff': 'f', 'tutorialSeen': False,
            'owned': ['u_navy', 'u_summer', 'u_longhaul', 'u_vintage', 's_day'], 'uniform': 'u_vintage',
        }
        del save_g['tutorial']
        ctx, page, errs = await new_page(browser, {'width': 1280, 'height': 800}, save_g)
        await page.get_by_role('button', name='設定').click()
        await page.wait_for_timeout(250)
        await page.locator('button.set-btn').click()
        await page.wait_for_timeout(600)

        game_info = await page.evaluate("""() => {
          const p = document.querySelector('.staff3');
          const pImg = p?.querySelector('img.staff-pose');
          const pAcc = p?.querySelector('.staff-acc');
          const senpaiImg = document.querySelector('.dlg.coach .ava-staff');
          const senpaiAcc = document.querySelector('.dlg.coach .staff-acc');
          return {
            playerUni: p?.dataset.uniform,
            playerRank: p?.dataset.rank,
            playerTier: pAcc?.dataset.accTier,
            playerSrcPrefix: (pImg?.getAttribute('src') || '').slice(0, 32),
            senpaiFound: !!senpaiImg,
            senpaiSrcPrefix: (senpaiImg?.getAttribute('src') || '').slice(0, 32),
            senpaiHasAcc: !!senpaiAcc,
          };
        }""")
        ok('遊戲中玩家穿戴復古航空風（WebP）並保留 5 階配件',
           game_info['playerUni'] == 'vintage' and game_info['playerTier'] == '4' and 'image/webp' in game_info['playerSrcPrefix'],
           game_info)
        ok('遊戲中地勤前輩（學長姐）維持原始預設制服（PNG）且不疊加玩家配件',
           game_info['senpaiFound'] and 'image/png' in game_info['senpaiSrcPrefix'] and not game_info['senpaiHasAcc'],
           game_info)
        await page.screenshot(path=OUT + '04_ingame_player_vs_colleague.png')
        ok('遊戲中無 JS 錯誤', len(errs) == 0, errs)
        await ctx.close()

        # 4. 5-Tier Rank Accessories & Multi-Style Preview Sheet (female & male across tiers 0..4)
        # Use MyStaff left-column snapshots for tiers 0, 1, 2, 3, 4 on summer + vintage
        tier_shots = []
        xp_by_tier = [0, 260, 750, 1600, 3200]
        styles_by_tier = ['u_navy', 'u_summer', 'u_summer', 'u_longhaul', 'u_vintage']
        for tier, (xp, uid) in enumerate(zip(xp_by_tier, styles_by_tier)):
            sv = {
                **save_d, 'xp': xp, 'staff': 'f',
                'owned': ['u_navy', 'u_summer', 'u_longhaul', 'u_vintage', 's_day'], 'uniform': uid,
            }
            ctx, page, errs = await new_page(browser, {'width': 1280, 'height': 800}, sv)
            await page.get_by_role('button', name='我的地勤').click()
            await page.wait_for_timeout(200)
            await page.locator('.tabs2 button', has_text='制服').click()
            await page.wait_for_timeout(200)
            shot_path = OUT + f'_tier_{tier}.png'
            await page.locator('.staff-left2').screenshot(path=shot_path)
            tier_shots.append((tier, uid, shot_path))
            await ctx.close()

        await browser.close()

    # Keep per-tier shots for external stitching or direct inspection
    print('Saved tier shots:', [p for _, _, p in tier_shots])

    print(f'\nSUMMARY {PASS_N}/{PASS_N + FAIL_N} passed')
    if FAIL_N:
        sys.exit(1)

asyncio.run(main())
