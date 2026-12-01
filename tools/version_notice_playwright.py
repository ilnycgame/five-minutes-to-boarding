"""版本號與更新公告的瀏覽器情境測試（Issue #3）
用法：python3 tools/version_notice_playwright.py <測試版 dist/index.html> <正式版 index.html> <截圖資料夾>
測試版用目前分支的建置；正式版用 main 的 docs/index.html（git show main:docs/index.html > stable.html）。
預期的版本號從 src/version.ts 與 src/changelog.ts 讀取，不寫死（V6.1 起修正：先前寫死 6.0.0-beta.1／5.1.0）。
"""
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright

BETA, STABLE, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3].rstrip('/') + '/'
_ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
_VER_TS = open(os.path.join(_ROOT, 'src/version.ts')).read()
BETA_V = re.search(r"APP_VERSION = '([^']+)'", _VER_TS).group(1)
REL_DATE = re.search(r"RELEASE_DATE = '([^']+)'", _VER_TS).group(1)
_CL = open(os.path.join(_ROOT, 'src/changelog.ts')).read()
_ENTRIES = re.findall(r"version: '([^']+)', date: '[^']+', channel: '(\w+)',\s*items: \[(.*?)\]", _CL, re.S)
STABLE_V = next(v for v, ch, _ in _ENTRIES if ch == 'stable')            # 最新正式版（main 上線的版本）
PREV_STABLE_V = [v for v, ch, _ in _ENTRIES if ch == 'stable'][1]          # 前一個正式版
_FIRST_STABLE = next(i for i, e in enumerate(_ENTRIES) if e[1] == 'stable')
BETA_ITEMS = [t for v, ch, items in _ENTRIES[:_FIRST_STABLE] if ch == 'beta' for t in re.findall(r"'([^']+)'", items)]  # 尚未正式上線的測試版內容
assert BETA_V.count('-') and BETA_ITEMS, '測試版號或測試版更新紀錄讀取失敗'
BETA_URL, STABLE_URL = 'file://' + BETA, 'file://' + STABLE
VETERAN = {'coins': 321, 'xp': 900, 'flights': 7, 'tutorialSeen': True, 'staff': 'm', 'records': [], 'best': {'tyo': 3}}
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info else ''))

async def state(pg):
    return await pg.evaluate("""() => ({
      notice: !!document.querySelector('.cl-card'),
      title: document.querySelector('.cl-head .ev2-title')?.textContent || '',
      versions: [...document.querySelectorAll('.cl-entry .ver-tag')].map(e => e.textContent),
      pill: document.querySelector('.ver-pill')?.textContent || '',
      seenBeta: localStorage.getItem('fmb_seen_notice_beta'),
      seenStable: localStorage.getItem('fmb_seen_notice_stable'),
      save: localStorage.getItem('fmb_save_v1'),
    })""")

async def fresh_page(b, vp=None, mob=False):
    ctx = await b.new_context(viewport=vp or {'width': 1280, 'height': 720}, has_touch=mob, is_mobile=mob)
    return ctx, await ctx.new_page()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # 1. 首次造訪的新玩家
        ctx, pg = await fresh_page(b)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BETA_URL); await pg.wait_for_timeout(500)
        s = await state(pg)
        check('新玩家：首頁不彈公告', not s['notice'])
        check('新玩家：目前版本記為已讀', s['seenBeta'] == BETA_V, s['seenBeta'])
        check('新玩家：不會因此建立遊戲存檔', s['save'] is None)
        check('首頁顯示版本號與測試版標示', f'v{BETA_V}' in s['pill'] and '測試版 Beta' in s['pill'], s['pill'])
        await pg.screenshot(path=OUT + 'desktop_home_new_player.png')
        await pg.reload(); await pg.wait_for_timeout(400)
        check('新玩家重新整理：仍不彈公告', not (await state(pg))['notice'])
        check('沒有程式錯誤（新玩家）', not errs, errs)
        await ctx.close()

        # 2. 老玩家第一次開新版本 → 顯示公告 → 關閉 → 重新整理不再顯示
        ctx, pg = await fresh_page(b)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BETA_URL)
        await pg.evaluate(f"localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(VETERAN)}))")
        before = await pg.evaluate("localStorage.getItem('fmb_save_v1')")
        await pg.reload(); await pg.wait_for_timeout(600)
        s = await state(pg)
        check('老玩家：首頁顯示更新公告', s['notice'] and s['title'] == '更新公告', s['title'])
        check('公告只列目前版本', s['versions'] == [f'v{BETA_V}Beta'], s['versions'])
        n_items = await pg.locator('.cl-entry li').count()
        check('公告重點 2～5 項', 2 <= n_items <= 5, n_items)
        check('關閉前尚未記為已讀', s['seenBeta'] is None, s['seenBeta'])
        await pg.screenshot(path=OUT + 'desktop_notice.png')
        await pg.click('.cl-close'); await pg.wait_for_timeout(300)
        s = await state(pg)
        check('關閉後公告消失並記為已讀', not s['notice'] and s['seenBeta'] == BETA_V)
        check('首頁按鈕可正常使用（公告關閉後）', await pg.locator('.home-btn').first.is_enabled())
        await pg.reload(); await pg.wait_for_timeout(500)
        s = await state(pg)
        check('重新整理：同版本不再彈出', not s['notice'])
        check('存檔未被重置或修改', s['save'] == before)
        loaded = await pg.evaluate("document.querySelector('.home-badges')?.textContent || ''")
        check('首頁仍顯示老玩家的進度', '321' in loaded and '已執勤 7 班' in loaded, loaded)

        # 3. 設定 → 更新紀錄（測試版看得到全部）
        await pg.click('text=設定'); await pg.wait_for_timeout(300)
        vtxt = await pg.evaluate("document.querySelector('.ver-row')?.textContent || ''")
        check('設定頁顯示版本、日期與建置編號', f'v{BETA_V}' in vtxt and REL_DATE in vtxt and '建置' in vtxt, vtxt)
        await pg.screenshot(path=OUT + 'desktop_settings.png')
        await pg.click('text=更新紀錄'); await pg.wait_for_timeout(300)
        s = await state(pg)
        check('測試版更新紀錄包含測試版紀錄與正式版紀錄', f'v{BETA_V}Beta' in s['versions'] and f'v{STABLE_V}' in s['versions'] and len(s['versions']) >= 3, s['versions'])
        scrollable = await pg.evaluate("(() => { const b = document.querySelector('.cl-body'); return b.scrollHeight > b.clientHeight && getComputedStyle(b).overflowY === 'auto'; })()")
        check('更新紀錄內容可捲動', scrollable)
        await pg.screenshot(path=OUT + 'desktop_changelog.png')
        await pg.click('.cl-close'); await pg.wait_for_timeout(200)
        check('沒有程式錯誤（老玩家）', not errs, errs)

        # 4. 切換到正式版：已讀紀錄分開，正式版第一次開也會顯示正式版公告，且看不到測試版內容
        await pg.goto(STABLE_URL); await pg.wait_for_timeout(600)
        s = await state(pg)
        check('切到正式版：顯示正式版公告', s['notice'] and s['versions'] == [f'v{STABLE_V}'], s['versions'])
        notice_text = await pg.evaluate("document.querySelector('.cl-body')?.textContent || ''")
        check('正式版公告不含測試版內容', not any(t[:12] in notice_text for t in BETA_ITEMS), notice_text[:60])
        check('正式版首頁版本號沒有 Beta 標示', f'v{STABLE_V}' in s['pill'] and 'Beta' not in s['pill'], s['pill'])
        await pg.screenshot(path=OUT + 'desktop_stable_notice.png')
        await pg.click('.cl-close'); await pg.wait_for_timeout(200)
        s = await state(pg)
        check('正式版已讀不影響測試版紀錄', s['seenStable'] == STABLE_V and s['seenBeta'] == BETA_V, (s['seenStable'], s['seenBeta']))
        await pg.click('text=設定'); await pg.wait_for_timeout(200); await pg.click('text=更新紀錄'); await pg.wait_for_timeout(200)
        s = await state(pg)
        check('正式版更新紀錄只有正式版本', len(s['versions']) >= 2 and f'v{PREV_STABLE_V}' in s['versions'] and all('Beta' not in v and 'beta' not in v for v in s['versions']), s['versions'])
        # 切回測試版：不再彈出
        await pg.goto(BETA_URL); await pg.wait_for_timeout(500)
        s = await state(pg)
        check('切回測試版：已讀過，不再彈出', not s['notice'])
        check('正式版與測試版切換後存檔仍相同', s['save'] == before)
        await ctx.close()

        # 5. 跨版本：已讀舊測試版號 → 新測試版會再顯示
        ctx, pg = await fresh_page(b)
        await pg.goto(BETA_URL)
        await pg.evaluate(f"localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(VETERAN)})); localStorage.setItem('fmb_seen_notice_beta', '0.0.0-beta.0')")
        await pg.reload(); await pg.wait_for_timeout(500)
        check('老玩家跨測試版號：再次顯示公告', (await state(pg))['notice'])
        # 公告只在首頁出現：關閉前不會蓋到遊戲中
        await pg.click('.cl-close'); await ctx.close()

        # 5b. 還沒關閉公告就重新整理 → 尚未記為已讀，下次仍會顯示
        ctx, pg = await fresh_page(b)
        await pg.goto(BETA_URL)
        await pg.evaluate(f"localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(VETERAN)}))")
        await pg.reload(); await pg.wait_for_timeout(500)
        await pg.reload(); await pg.wait_for_timeout(500)
        s = await state(pg)
        check('未關閉公告就重新整理：仍會顯示、未記為已讀', s['notice'] and s['seenBeta'] is None)
        await ctx.close()

        # 5c. 存檔損毀：不出錯、不彈公告、不改動損毀的存檔內容
        ctx, pg = await fresh_page(b)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BETA_URL)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('fmb_save_v1', '{broken json')")
        await pg.reload(); await pg.wait_for_timeout(500)
        s = await state(pg)
        check('存檔損毀：首頁正常、不彈公告', not s['notice'] and await pg.locator('.home-btn').count() == 4)
        check('存檔損毀：公告功能不改動存檔內容', s['save'] == '{broken json', s['save'])
        check('沒有程式錯誤（存檔損毀）', not errs, errs)
        await ctx.close()

        # 5d. localStorage 讀寫都會丟出例外（例如部分無痕模式）
        ctx, pg = await fresh_page(b)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("""
          Storage.prototype.getItem = function () { throw new Error('storage disabled'); };
          Storage.prototype.setItem = function () { throw new Error('storage disabled'); };
        """)
        await pg.goto(BETA_URL); await pg.wait_for_timeout(600)
        notice = await pg.locator('.cl-card').count()
        check('localStorage 無法使用：首頁正常、不彈公告', notice == 0 and await pg.locator('.home-btn').count() == 4)
        check('沒有程式錯誤（localStorage 無法使用）', not errs, errs)
        await ctx.close()

        # 6. 5 種手機橫向尺寸
        for w, h in [(932, 430), (844, 390), (740, 360), (667, 375), (568, 320)]:
            ctx, pg = await fresh_page(b, {'width': w, 'height': h}, True)
            await pg.goto(BETA_URL)
            await pg.evaluate(f"localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(VETERAN)}))")
            await pg.reload(); await pg.wait_for_timeout(600)
            m = await pg.evaluate("""() => {
              const r = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; };
              const card = r('.cl-card'), btn = r('.cl-close'), pill = r('.ver-pill');
              const btns = [...document.querySelectorAll('.home-btn')].map(e => e.getBoundingClientRect());
              const hit = (a, b2) => a && b2 && !(a.right <= b2.left || b2.right <= a.left || a.bottom <= b2.top || b2.bottom <= a.top);
              const body = document.querySelector('.cl-body');
              const fs = [...document.querySelectorAll('.cl-card li, .cl-meta, .cl-foot, .ver-pill')].map(e => parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().height / (e.offsetHeight || 1)));
              return { card: card && [card.left, card.top, card.right, card.bottom], btnH: btn && btn.height,
                       inView: card && card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight,
                       pillHitsBtn: btns.some(b2 => hit(pill, b2)), pillInView: pill && pill.right <= innerWidth && pill.bottom <= innerHeight,
                       scroll: body && getComputedStyle(body).overflowY, minFont: Math.min(...fs) };
            }""")
            check(f'{w}×{h}：公告完整在畫面內', m['inView'], m['card'])
            check(f'{w}×{h}：關閉鈕觸控高度 ≥ 44 CSS px', m['btnH'] and m['btnH'] >= 44, round(m['btnH'] or 0, 1))
            check(f'{w}×{h}：公告內容可捲動', m['scroll'] == 'auto')
            check(f'{w}×{h}：公告文字 ≥ 12 CSS px', m['minFont'] >= 12, round(m['minFont'], 1))
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_notice.png')
            await pg.click('.cl-close'); await pg.wait_for_timeout(200)
            m2 = await pg.evaluate("""() => { const p = document.querySelector('.ver-pill').getBoundingClientRect();
              const hit = [...document.querySelectorAll('.home-btn')].some(e => { const b2 = e.getBoundingClientRect(); return !(p.right <= b2.left || b2.right <= p.left || p.bottom <= b2.top || b2.bottom <= p.top); });
              return { inView: p.right <= innerWidth && p.bottom <= innerHeight && p.left >= 0, hit }; }""")
            check(f'{w}×{h}：首頁版本號在畫面內且不遮擋按鈕', m2['inView'] and not m2['hit'], m2)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_home.png')
            # 手機設定頁：捲到底點「重置遊戲進度」→ 出現確認視窗 → 取消，存檔不變
            save_before = await pg.evaluate("localStorage.getItem('fmb_save_v1')")
            await pg.click('text=設定'); await pg.wait_for_timeout(200)
            if (w, h) == (844, 390): await pg.screenshot(path=OUT + 'mobile_844x390_settings.png')
            await pg.evaluate("document.querySelector('.set-body').scrollTop = 99999"); await pg.wait_for_timeout(200)
            await pg.click('.set-row.danger'); await pg.wait_for_timeout(200)
            dlg = await pg.locator('text=確定要重置嗎？').count()
            await pg.click('text=取消'); await pg.wait_for_timeout(150)
            check(f'{w}×{h}：設定頁捲到底可點「重置」並出現確認，取消後存檔不變', dlg == 1 and await pg.evaluate("localStorage.getItem('fmb_save_v1')") == save_before)
            if (w, h) == (844, 390):
                await pg.evaluate("document.querySelector('.set-body').scrollTop = 0")
                await pg.click('text=更新紀錄'); await pg.wait_for_timeout(200); await pg.screenshot(path=OUT + 'mobile_844x390_changelog.png')
            await ctx.close()
        await b.close()
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
