#!/usr/bin/env python3
# Issue #28：航班選擇右側詳情太長時，「開始登機作業」不能被擠出畫面
# 設計檢查 #10 之後，主管挑戰開關在「航線細節」裡（預設收合），檢查前會先展開。
# 用法：npx vite build && python3 tools/flight_select_playwright.py dist/index.html <截圖資料夾> [修前 index.html]
# 給了修前版本時，另外比對低職級東京的開始按鈕位置（應該完全相同）。
# Iris 2026-12-28：另外檢查預設選取（.fb-row.on）——flights 0 → 東京；否則第一條已解鎖但還沒飛過；已解鎖全都飛過 → 最後一條已解鎖。
# 札幌 CTS（第 7 條航線）：尺寸加入 568×320；手機橫向另外逐條捲到並點選 7 條航線，確認選得到、右側詳情同步、「開始登機作業」不被擠出，
# 最後從 568×320 選札幌開始一班（.game2.route-cts）。
# Iris 2026-12-31 機長事件提前到 Lv.2：「航線細節」的特殊挑戰提示（.sd-challenge）——巴黎 Lv.2 起顯示「停止登機時間提前 30 秒」，
# 巴黎 Lv.3、紐約 Lv.3 維持顯示；Lv.2 其他航線沒有。展開後提示在詳情區內看得到，「開始登機作業」不被擠出（含 568×320、844×390）。
import asyncio, sys, os, json
from playwright.async_api import async_playwright
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/tmp/fsel_qa').rstrip('/') + '/'
OLD = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
TOP = {'xp': 99999, 'flights': 80, 'coins': 500, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
LOW = {'xp': 0, 'flights': 1, 'coins': 0, 'tutorialSeen': True, 'tutorial': 'done'}
P = F = 0
def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False))); P += bool(c); F += (not c)
BTN = """(sel) => { const b = document.querySelector(sel); if (!b) return null; const r = b.getBoundingClientRect(); const f = document.querySelector('.frame').getBoundingClientRect();
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { inside: r.top >= f.top - 1 && r.bottom <= f.bottom + 1 && r.left >= f.left - 1 && r.right <= f.right + 1 && r.bottom <= innerHeight + 1, hit: !!e && b.contains(e), rect: [r.left, r.top, r.width, r.height].map((x) => Math.round(x)) }; }"""
async def open_select(b, src, save, w, h):
    mob = h <= 430
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + src); await pg.evaluate("s => { localStorage.setItem('fmb_save_v1', JSON.stringify(s)); localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }", save)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pg.wait_for_timeout(250)
    # 「今日執勤報到」：每個工作階段第一次進入選航班會自動彈出（新的 context＝新的工作階段），先按確認關掉；舊版建置（argv[3]）沒有這個視窗
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(300)
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h in [(1280, 720), (1366, 768), (1920, 1080), (844, 390), (667, 375), (568, 320)]:
            ctx, pg, errs = await open_select(b, SRC, TOP, w, h)
            for city in ['巴黎', '紐約']:
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(250)
                await pg.evaluate("() => { const s = document.querySelector('.sd-scroll'); if (s) s.scrollTop = 0; }")
                r = await pg.evaluate(BTN, '.u-start')
                check(f'{w}x{h} 最高職級{city}：「開始登機作業」完整在畫面內、點得到', r and r['inside'] and r['hit'], r)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{city}.png')
                # 設計檢查 #10：主管挑戰開關收進「航線細節」（預設收合），先展開再檢查
                if await pg.locator('.sd-more').count(): await pg.evaluate("() => { document.querySelector('.sd-more').open = true; }")
                await pg.evaluate("() => { const s = document.querySelector('.sd-scroll'); s.scrollTop = s.scrollHeight; }"); await pg.wait_for_timeout(150)
                t = await pg.evaluate(BTN, '.sd-toggle')
                check(f'{w}x{h} 最高職級{city}：詳情捲到底，主管挑戰開關看得到、點得到', t and t['inside'] and t['hit'], t)
                before = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(150)
                after = await pg.evaluate("JSON.parse(localStorage.getItem('fmb_save_v1')).challenge || false")
                check(f'{w}x{h} 最高職級{city}：主管挑戰開關可以切換', before != after, [before, after])
                await pg.click('.sd-toggle'); await pg.wait_for_timeout(100)
                await pg.screenshot(path=OUT + f'{w}x{h}_top_{city}_scrolled.png')
            await pg.click('.u-start'); await pg.wait_for_timeout(400)
            check(f'{w}x{h} 按「開始登機作業」可以進入航班', await pg.locator('.game2').count() == 1)
            check(f'{w}x{h} 沒有程式錯誤', not errs, errs)
            await ctx.close()
            # 低職級東京：版面不變
            ctx, pg, errs = await open_select(b, SRC, LOW, w, h)
            r = await pg.evaluate(BTN, '.u-start')
            check(f'{w}x{h} 低職級東京：開始按鈕完整、點得到', r and r['inside'] and r['hit'], r)
            await pg.screenshot(path=OUT + f'{w}x{h}_low_tokyo.png')
            if OLD:
                c2, p2, _ = await open_select(b, OLD, LOW, w, h)
                r0 = await p2.evaluate(BTN, '.u-start')
                # 修後詳情區會填滿剩餘高度，按鈕貼齊卡片底部；修前內容下方剛好留 1px，所以容許 2px 內的差異
                check(f'{w}x{h} 低職級東京：開始按鈕位置與修前相同（±2px）', r0 and all(abs(a - c) <= 2 for a, c in zip(r0['rect'], r['rect'])), {'before': r0 and r0['rect'], 'after': r['rect']})
                await c2.close()
            await ctx.close()
        # Iris 2026-12-28：預設選取（看 .fb-row.on 是哪一列）
        base = {'coins': 0, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done'}
        CASES = [
            ('flights 0 → 東京', {**base, 'xp': 0, 'flights': 0}, '東京'),
            ('flights 0、最高職級 → 東京', {**base, 'xp': 99999, 'flights': 0}, '東京'),
            ('Lv.2 東京/首爾/香港飛過、曼谷未飛 → 曼谷（不是巴黎）', {**base, 'xp': 700, 'flights': 3, 'best': {'tyo': 2, 'sel': 1, 'hkg': 3}}, '曼谷'),
            ('Lv.1 東京/首爾飛過、香港未飛 → 香港', {**base, 'xp': 250, 'flights': 2, 'best': {'tyo': 1, 'sel': 2}}, '香港'),
            ('東京飛過、首爾未飛 → 首爾', {**base, 'xp': 0, 'flights': 1, 'best': {'tyo': 1}}, '首爾'),
            ('Lv.1 東京/首爾/香港/曼谷飛過、札幌未飛 → 札幌', {**base, 'xp': 250, 'flights': 4, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1}}, '札幌'),
            ('Lv.1 已解鎖全部飛過 → 札幌（最後一條已解鎖）', {**base, 'xp': 250, 'flights': 5, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1, 'cts': 1}}, '札幌'),
            ('Lv.2 東京/首爾/香港/曼谷飛過、札幌未飛 → 札幌（不是巴黎）', {**base, 'xp': 700, 'flights': 4, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1}}, '札幌'),
            ('Lv.2 已解鎖全部飛過 → 巴黎（最後一條已解鎖）', {**base, 'xp': 700, 'flights': 6, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1, 'cts': 1, 'par': 1}}, '巴黎'),
            ('最高職級全部飛過 → 紐約', {**base, 'xp': 99999, 'flights': 9, 'best': {'tyo': 3, 'sel': 3, 'hkg': 3, 'bkk': 3, 'cts': 3, 'par': 3, 'nyc': 3}}, '紐約'),
            ('Lv.0 東京/首爾飛過 → 首爾（札幌未解鎖，不會被選）', {**base, 'xp': 0, 'flights': 2, 'best': {'tyo': 1, 'sel': 1}}, '首爾'),
            ('舊存檔沒有 best 欄位、flights 2 → 東京', {**base, 'xp': 250, 'flights': 2}, '東京'),
        ]
        for w, h in [(1280, 720), (844, 390), (568, 320)]:
            for name, save, city in CASES:
                ctx, pg, errs = await open_select(b, SRC, save, w, h)
                on = await pg.evaluate("() => [...document.querySelectorAll('.fb-row.on')].map((e) => e.textContent)")
                check(f'{w}x{h} 預設選取：{name}', len(on) == 1 and city in on[0], on)
                ttl = await pg.evaluate("() => (document.querySelector('.sd') || {}).textContent || ''")
                check(f'{w}x{h} 預設選取：{name}（右側詳情同步顯示{city}）', city in ttl, ttl[:60])
                check(f'{w}x{h} 預設選取：{name}（沒有程式錯誤）', not errs, errs)
                await ctx.close()
        # Iris 2026-12-31 機長事件提前到 Lv.2：「航線細節」特殊挑戰提示（.sd-challenge）跟著機長事件解鎖職級
        LV2 = {**base, 'xp': 700, 'flights': 6, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1, 'cts': 1, 'par': 1}}
        LV3 = {**base, 'xp': 1500, 'flights': 7, 'best': {'tyo': 1, 'sel': 1, 'hkg': 1, 'bkk': 1, 'cts': 1, 'par': 1}}
        CH = """() => { const c = document.querySelectorAll('.sd-challenge'); const el = c[0]; const sc = document.querySelector('.sd-scroll');
          const ev = (document.querySelector('.sd-events') || {}).textContent || '';
          const docOX = document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1;
          if (!el) return { n: c.length, ev, docOX };
          el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(), s = sc.getBoundingClientRect();
          const e = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 10));
          return { n: c.length, text: el.textContent, ev, vis: r.height > 0 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1, hit: !!e && el.contains(e),
            rect: [r.left, r.top, r.width, r.height].map((x) => Math.round(x)), ox: el.scrollWidth > el.clientWidth + 1 || sc.scrollWidth > sc.clientWidth + 1, docOX }; }"""
        CH_CASES = [
            ('Lv.2 巴黎', LV2, '巴黎', '停止登機時間提前 30 秒'),
            ('Lv.3 巴黎', LV3, '巴黎', '停止登機時間提前 30 秒'),
            ('Lv.3 紐約', LV3, '紐約', '二次抽檢'),
        ]
        for w, h in [(1280, 720), (844, 390), (568, 320)]:
            for name, save, city, want in CH_CASES:
                ctx, pg, errs = await open_select(b, SRC, save, w, h)
                await pg.locator(f'.fb-row:has-text("{city}")').scroll_into_view_if_needed()
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(200)
                on = await pg.evaluate("() => (document.querySelector('.fb-row.on') || {}).textContent || ''")
                check(f'{w}x{h} 特殊挑戰：{name} 可以選取', city in on, on)
                # 新版 Chrome 收合的 <details> 內容仍保留版面尺寸（content-visibility），所以用 checkVisibility 判斷「看不到」
                closed = await pg.evaluate("() => { const c = document.querySelector('.sd-challenge'), d = document.querySelector('.sd-more'); return { exists: !!c, open: !!d && d.open, visible: !!c && (c.checkVisibility ? c.checkVisibility() : c.getBoundingClientRect().height > 0) }; }")
                check(f'{w}x{h} 特殊挑戰：{name} 提示收在「航線細節」裡，預設收合時看不到', closed['exists'] and not closed['open'] and not closed['visible'], closed)
                await pg.click('.sd-more summary'); await pg.wait_for_timeout(200)
                c = await pg.evaluate(CH)
                check(f'{w}x{h} 特殊挑戰：{name} 展開「航線細節」顯示 .sd-challenge（含「{want}」）', c['n'] == 1 and want in c.get('text', ''), c)
                check(f'{w}x{h} 特殊挑戰：{name} 提示完整在詳情區內、沒有被蓋住、沒有橫向溢出', c['n'] == 1 and c['vis'] and c['hit'] and not c['ox'], c)
                if city == '巴黎':
                    check(f'{w}x{h} 特殊挑戰：{name}「目前職級會遇到的事件」含「停止登機時間調整」', '停止登機時間調整' in c['ev'], c['ev'])
                if name == 'Lv.2 巴黎':
                    check(f'{w}x{h} 特殊挑戰：Lv.2 巴黎「目前職級會遇到的事件」不含「航班臨時更換登機門」（仍是 Lv.3）', '航班臨時更換登機門' not in c['ev'], c['ev'])
                await pg.screenshot(path=OUT + f'{w}x{h}_challenge_{name.replace(" ", "_")}.png')
                await pg.evaluate("() => { const s = document.querySelector('.sd-scroll'); s.scrollTop = 0; }"); await pg.wait_for_timeout(100)
                r = await pg.evaluate(BTN, '.u-start')
                check(f'{w}x{h} 特殊挑戰：{name} 展開後「開始登機作業」完整在畫面內、點得到；頁面沒有溢出', r and r['inside'] and r['hit'] and not c['docOX'], {'btn': r, 'docOX': c['docOX']})
                check(f'{w}x{h} 特殊挑戰：{name}（沒有程式錯誤）', not errs, errs)
                await ctx.close()
            # Lv.2 其他已解鎖航線沒有特殊挑戰提示
            ctx, pg, errs = await open_select(b, SRC, LV2, w, h)
            none = []
            for city in ['東京', '首爾', '香港', '曼谷', '札幌']:
                await pg.locator(f'.fb-row:has-text("{city}")').scroll_into_view_if_needed()
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(150)
                none.append([city, await pg.locator('.sd-challenge').count()])
            check(f'{w}x{h} 特殊挑戰：Lv.2 東京、首爾、香港、曼谷、札幌都沒有 .sd-challenge', all(n == 0 for _, n in none), none)
            check(f'{w}x{h} 特殊挑戰：Lv.2 其他航線（沒有程式錯誤）', not errs, errs)
            await ctx.close()
        # 札幌 CTS（第 7 條航線）：手機橫向逐條捲到並點選每一條航線
        ROUTES = ['東京', '首爾', '香港', '曼谷', '札幌', '巴黎', '紐約']
        ROWINFO = """(city) => { const fb = document.querySelector('.fids-board'), f = document.querySelector('.frame').getBoundingClientRect();
          const rows = [...document.querySelectorAll('.fb-row')]; const on = document.querySelector('.fb-row.on'); const b = fb.getBoundingClientRect();
          const r = on && on.getBoundingClientRect(); const sd = (document.querySelector('.sd') || {}).textContent || '';
          return { n: rows.length, order: rows.map((x) => (x.querySelector('.fb-city') || x).textContent.trim()), on: on && on.textContent, sdHas: sd.includes(city),
            frac: r ? +(Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top)) / r.height).toFixed(2) : 0,
            pageMoved: !!(window.scrollX || window.scrollY || document.querySelector('.frame').scrollTop), docOX: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1 }; }"""
        for w, h in [(568, 320), (667, 375), (844, 390)]:
            ctx, pg, errs = await open_select(b, SRC, TOP, w, h)
            first = await pg.evaluate(ROWINFO, '東京')
            check(f'{w}x{h} 航班表共 7 條、順序為東京→首爾→香港→曼谷→札幌→巴黎→紐約', first['n'] == 7 and all(c in t for c, t in zip(ROUTES, first['order'])), first['order'])
            for city in ROUTES:
                await pg.locator(f'.fb-row:has-text("{city}")').scroll_into_view_if_needed()
                await pg.click(f'.fb-row:has-text("{city}")'); await pg.wait_for_timeout(200)
                info = await pg.evaluate(ROWINFO, city)
                r = await pg.evaluate(BTN, '.u-start')
                check(f'{w}x{h} 捲到並點選{city}：被選取、右側詳情同步、該列完整可見', info['on'] and city in info['on'] and info['sdHas'] and info['frac'] >= 0.99, info)
                check(f'{w}x{h} 選{city}時「開始登機作業」完整在畫面內、點得到；頁面沒有溢出或跟著捲動', r and r['inside'] and r['hit'] and not info['pageMoved'] and not info['docOX'], {'btn': r, 'info': info})
            await pg.click('.fb-row:has-text("札幌")'); await pg.wait_for_timeout(200)
            sd = await pg.evaluate("() => [(document.querySelector('.fb-row.on') || {}).textContent || '', (document.querySelector('.sd') || {}).textContent || '']")
            check(f'{w}x{h} 札幌：航班列顯示 FM 126，詳情顯示 CTS、特色標籤「冬旅爆買・手提超件」與倒數 4:00', 'FM 126' in sd[0] and 'CTS' in sd[1] and '冬旅爆買・手提超件' in sd[1] and '倒數 4:00' in sd[1], sd)
            if w == 568: await pg.screenshot(path=OUT + f'{w}x{h}_top_札幌.png')
            await pg.click('.u-start'); await pg.wait_for_timeout(500)
            check(f'{w}x{h} 選札幌按「開始登機作業」進入札幌航班（.game2.route-cts）', await pg.locator('.game2.route-cts').count() == 1)
            check(f'{w}x{h} 札幌：沒有程式錯誤', not errs, errs)
            await ctx.close()
        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    if F: sys.exit(1)
asyncio.run(main())
