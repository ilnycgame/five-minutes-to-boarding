"""正式版發布檢查（瀏覽器）
用法：python3 tools/release_check_playwright.py <dist/index.html 或 docs/index.html> <預期版本，例如 6.0.0> <截圖資料夾>
檢查：版本號沒有 Beta、更新公告只對老玩家顯示且只列正式版紀錄、已讀紀錄寫在正式版 key、存檔不變、V6 功能可運作。
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

FILE, VER, OUT = sys.argv[1], sys.argv[2], sys.argv[3].rstrip('/') + '/'
URL = 'file://' + FILE
VETERAN = {'coins': 321, 'xp': 900, 'flights': 7, 'tutorialSeen': True, 'staff': 'm', 'records': [], 'best': {'tyo': 3}}
results = []
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info else ''))

async def st(pg):
    return await pg.evaluate("""() => ({ notice: !!document.querySelector('.cl-card'),
      versions: [...document.querySelectorAll('.cl-entry .ver-tag')].map(e => e.textContent),
      pill: document.querySelector('.ver-pill')?.textContent || '', body: document.querySelector('.cl-body')?.textContent || '',
      seenStable: localStorage.getItem('fmb_seen_notice_stable'), seenBeta: localStorage.getItem('fmb_seen_notice_beta'),
      save: localStorage.getItem('fmb_save_v1') })""")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for vp, mob, tag in [({'width': 1280, 'height': 720}, False, 'desktop'), ({'width': 844, 'height': 390}, True, 'mobile')]:
            # 新玩家
            ctx = await b.new_context(viewport=vp, has_touch=mob, is_mobile=mob); pg = await ctx.new_page()
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(500); s = await st(pg)
            check(f'[{tag}] 首頁版本號為 v{VER}，沒有 Beta', f'v{VER}' in s['pill'] and 'Beta' not in s['pill'] and 'beta' not in s['pill'], s['pill'])
            check(f'[{tag}] 新玩家不彈公告，記為正式版已讀', not s['notice'] and s['seenStable'] == VER and s['seenBeta'] is None)
            await ctx.close()
            # 老玩家（曾讀過 V5.1 公告）
            ctx = await b.new_context(viewport=vp, has_touch=mob, is_mobile=mob); pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL)
            await pg.evaluate(f"localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(VETERAN)})); localStorage.setItem('fmb_seen_notice_stable', '5.1.0')")
            before = await pg.evaluate("localStorage.getItem('fmb_save_v1')")
            await pg.reload(); await pg.wait_for_timeout(600); s = await st(pg)
            check(f'[{tag}] 老玩家看到 v{VER} 正式版公告（只列這一版）', s['notice'] and s['versions'] == [f'v{VER}'], s['versions'])
            check(f'[{tag}] 正式版公告沒有 Beta 字樣', 'Beta' not in s['body'] and '測試版' not in s['body'])
            await pg.screenshot(path=OUT + f'{tag}_release_notice.png')
            await pg.click('.cl-close'); await pg.wait_for_timeout(200); s = await st(pg)
            check(f'[{tag}] 關閉後記為正式版已讀', s['seenStable'] == VER)
            await pg.reload(); await pg.wait_for_timeout(400); s = await st(pg)
            check(f'[{tag}] 重新整理不再彈出', not s['notice'])
            check(f'[{tag}] 存檔未被改動', s['save'] == before)
            await pg.click('text=設定'); await pg.wait_for_timeout(200)
            vrow = await pg.evaluate("document.querySelector('.ver-row')?.textContent || ''")
            check(f'[{tag}] 設定頁顯示 v{VER} 正式版', f'v{VER}' in vrow and '正式版' in vrow and 'Beta' not in vrow, vrow)
            await pg.click('text=更新紀錄'); await pg.wait_for_timeout(200); s = await st(pg)
            check(f'[{tag}] 更新紀錄只有正式版本', all('Beta' not in v and 'beta' not in v for v in s['versions']) and s['versions'][0] == f'v{VER}', s['versions'])
            await pg.screenshot(path=OUT + f'{tag}_release_changelog.png')
            await pg.click('.cl-close'); await pg.wait_for_timeout(150)
            # V6 功能：男地勤＋商務女在櫃檯遇到護照問題
            await pg.click('text=返回'); await pg.wait_for_timeout(200)
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
            await pg.wait_for_timeout(2500)
            n = await pg.locator('.pax2').count()
            check(f'[{tag}] 可開始航班、旅客出現', n > 0, n)
            await pg.screenshot(path=OUT + f'{tag}_release_game.png')
            check(f'[{tag}] 沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
