"""手機主畫面圖示：GitHub Pages 子路徑模擬與遊戲回歸測試（Issue #6）
用法：python3 tools/app_icon_playwright.py <dist 資料夾> <截圖資料夾> [--icons <圖示資料夾>]
- 在本機以 http 伺服器把 dist 放在 /five-minutes-to-boarding/ 子路徑下（模擬 GitHub Pages）
- 用 Chrome 的 Page.getAppManifest 解析 manifest，確認圖示 URL 都回 200、start_url／scope 留在子路徑
- --icons：額外複製圖示（例如工具測試產生的暫存圖示），用來驗證圖示存在時的完整路徑
- 以 844×390、568×320 開啟遊戲確認沒有回歸；另以 file:// 單檔開啟（等同 Claude 預覽頁）確認缺圖示時也沒有程式錯誤
注意：這是本機模擬；iPhone／Android 實機加入主畫面仍須在正式網站部署後另外驗證。
"""
import asyncio, http.server, json, os, shutil, socketserver, sys, tempfile, threading, urllib.request
from playwright.async_api import async_playwright

DIST, OUT = sys.argv[1], sys.argv[2].rstrip('/') + '/'
ICONS = sys.argv[sys.argv.index('--icons') + 1] if '--icons' in sys.argv else None
SUB = 'five-minutes-to-boarding'
results = []
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info != '' else ''))

root = tempfile.mkdtemp(prefix='pages_sim_')
site = os.path.join(root, SUB); shutil.copytree(DIST, site)
if ICONS:
    for f in os.listdir(ICONS):
        if f.endswith('.png'): shutil.copy(os.path.join(ICONS, f), site)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=root, **k)
    def log_message(self, *a): pass
H.extensions_map['.webmanifest'] = 'application/manifest+json'
class Quiet(socketserver.ThreadingTCPServer):
    daemon_threads = True
    def handle_error(self, request, client_address): pass  # 瀏覽器提早關閉連線（例如取消重複的圖片請求）不算錯誤
srv = Quiet(('127.0.0.1', 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{port}/{SUB}/'

def status(url):
    try:
        with urllib.request.urlopen(url) as r: return r.status, r.headers.get('Content-Type', '')
    except urllib.error.HTTPError as e: return e.code, ''

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE); await pg.wait_for_timeout(800)
        cdp = await ctx.new_cdp_session(pg)
        man = await cdp.send('Page.getAppManifest')
        check('Chrome 找到 manifest，位於子路徑下', man.get('url') == BASE + 'manifest.webmanifest', man.get('url'))
        check('Chrome 解析 manifest 沒有錯誤', not man.get('errors'), man.get('errors'))
        data = json.loads(man.get('data') or '{}')
        from urllib.parse import urljoin
        start = urljoin(man['url'], data.get('start_url', '')); scope = urljoin(man['url'], data.get('scope', ''))
        check('start_url 解析為子路徑（不會導向網站根目錄）', start == BASE, start)
        check('scope 解析為子路徑', scope == BASE, scope)
        check('名稱為「登機前五分鐘」', data.get('name') == '登機前五分鐘' and data.get('short_name') == '登機前五分鐘')
        st, ct = status(man['url'])
        check('manifest 回應 200', st == 200, (st, ct))
        links = await pg.evaluate("[...document.querySelectorAll('link[rel=apple-touch-icon], link[rel=icon], link[rel=manifest]')].map(l => [l.rel, l.href])")
        check('head 連結都解析到子路徑下', all(h.startswith(BASE) for _, h in links), links)
        icon_urls = [urljoin(man['url'], i['src']) for i in data.get('icons', [])] + [h for r, h in links if r == 'apple-touch-icon']
        codes = {u.rsplit('/', 1)[-1]: status(u)[0] for u in icon_urls}
        if ICONS or all(os.path.exists(os.path.join(site, n)) for n in ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']):
            check('圖示 URL 全部回應 200（含 apple-touch-icon）', all(c == 200 for c in codes.values()), codes)
            types = {u.rsplit('/', 1)[-1]: status(u)[1] for u in icon_urls}
            check('圖示以 image/png 提供', all(t.startswith('image/png') for t in types.values()), types)
            await pg.goto(BASE + 'icon-512.png'); await pg.wait_for_timeout(200)
            dims = await pg.evaluate("(() => { const i = document.querySelector('img'); return i ? [i.naturalWidth, i.naturalHeight] : null; })()")
            check('瀏覽器可正常解碼 icon-512.png（512×512）', dims == [512, 512], dims)
            await pg.goto(BASE); await pg.wait_for_timeout(500)
        else:
            print(f'PEND 圖示尚未提供，目前回應：{codes}（待美術定稿後應全部為 200）')
        try:
            inst = await cdp.send('Page.getInstallabilityErrors')
            print('INFO Chrome 可安裝性檢查（僅供參考，實際由瀏覽器決定）：', [e.get('errorId') for e in inst.get('installabilityErrors', [])] or '無錯誤')
        except Exception as e:
            print('INFO 無法取得可安裝性資訊：', e)
        check('首頁正常顯示、沒有程式錯誤', await pg.locator('.home-btn').count() == 4 and not errs, errs)
        await pg.screenshot(path=OUT + 'desktop_home_subpath.png')
        await ctx.close()

        for w, h in [(844, 390), (568, 320)]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True); pg = await ctx.new_page()
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(BASE + '?speed=2'); await pg.wait_for_timeout(300)
            await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({xp: 900, flights: 2, tutorialSeen: true})); localStorage.removeItem('fmb_seen_notice_stable'); localStorage.removeItem('fmb_seen_notice_beta')")
            await pg.reload(); await pg.wait_for_timeout(500)
            notice = await pg.locator('.cl-card').count()
            check(f'{w}×{h}：老玩家的更新公告照常顯示', notice == 1)
            if notice: await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row >> nth=0'); await pg.click('text=開始登機作業')
            await pg.wait_for_function("() => window.__fmb && __fmb.pax.some(p => p.state === 'counter')", timeout=15000)
            t0 = await pg.evaluate('__fmb.t'); await pg.wait_for_timeout(800); t1 = await pg.evaluate('__fmb.t')
            check(f'{w}×{h}：可開始航班、倒數正常前進、沒有程式錯誤', t1 > t0 and not errs, errs)
            await pg.screenshot(path=OUT + f'mobile_{w}x{h}_game_subpath.png')
            await ctx.close()

        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file://' + os.path.abspath(os.path.join(DIST, 'index.html'))); await pg.wait_for_timeout(600)
        check('單檔開啟（等同 Claude 預覽頁）：缺少外部圖示時遊戲正常、沒有程式錯誤', await pg.locator('.home-btn').count() == 4 and not errs, errs)
        await ctx.close(); await b.close()
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
    failed = [n for n, c in results if not c]
    print(f'\nSUMMARY {len(results) - len(failed)}/{len(results)} passed' + (f'; FAILED: {failed}' if failed else ''))

asyncio.run(main())
