"""手機主畫面圖示：工具流程自我測試（Issue #6）
用法：python3 -I tools/app_icon_pipeline_test.py
在暫存資料夾用「測試用幾何圖形」當主圖（不是美術稿，也不會寫入 repo），驗證：
make_app_icons.py 產出、check_app_icon.py 能抓出錯誤、publish_docs.mjs 會連同 manifest 與圖示一起發布。
"""
import json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name + (f'  {info}' if info else ''))
def run(*args, cwd=None):
    p = subprocess.run(list(args), cwd=cwd or ROOT, capture_output=True, text=True); return p.returncode, p.stdout + p.stderr

tmp = tempfile.mkdtemp(prefix='app_icon_test_')
try:
    # 測試用主圖：純色背景＋簡單幾何（只用來驗證流程）
    master = Image.new('RGBA', (1024, 1024), (168, 216, 234, 255)); d = ImageDraw.Draw(master)
    d.rectangle([440, 380, 584, 900], fill=(255, 247, 232, 255)); d.ellipse([380, 250, 644, 470], fill=(114, 185, 212, 255))
    d.polygon([(650, 200), (860, 260), (650, 320)], fill=(255, 248, 239, 255))
    master.save(f'{tmp}/master.png')
    out = f'{tmp}/public'; os.makedirs(out)
    shutil.copy(f'{ROOT}/public/manifest.webmanifest', out)

    code, log = run(sys.executable, '-I', 'tools/make_app_icons.py', '--master', f'{tmp}/master.png', '--out', out, '--preview', f'{tmp}/preview.png')
    check('make_app_icons：由 1024 主圖產生 4 個圖示與預覽', code == 0 and all(os.path.exists(f'{out}/{n}') for n in ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) and os.path.exists(f'{tmp}/preview.png'), log.strip().splitlines()[-1] if log else '')
    check('沒有 maskable 主圖時，明確提示「需目視確認」', '需目視確認' in log)
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', out, '--index', 'index.html', '--require-icons')
    check('check_app_icon：產出的圖示全部通過（尺寸、PNG、不透明）', code == 0, log.strip().splitlines()[-1])

    # 有透明的主圖 → 輸出仍不透明
    tr = master.copy(); ImageDraw.Draw(tr).rectangle([0, 0, 200, 200], fill=(0, 0, 0, 0)); tr.save(f'{tmp}/master_tr.png')
    code, log = run(sys.executable, '-I', 'tools/make_app_icons.py', '--master', f'{tmp}/master_tr.png', '--out', out)
    a = Image.open(f'{out}/apple-touch-icon.png').convert('RGBA').getchannel('A').getextrema()[0]
    check('主圖有透明處：以背景色填滿，輸出完全不透明', code == 0 and a == 255 and '已用背景色' in log)

    # 小於 1024 的主圖 → 拒絕（不放大小圖）
    master.resize((512, 512)).save(f'{tmp}/small.png')
    code, log = run(sys.executable, '-I', 'tools/make_app_icons.py', '--master', f'{tmp}/small.png', '--out', out)
    check('主圖小於 1024：拒絕，不放大小圖', code != 0 and '小於 1024' in log)

    # 預先裁圓角（四角黑色）的主圖 → 拒絕
    blk = master.copy(); bd = ImageDraw.Draw(blk)
    for (x, y) in [(0, 0), (994, 0), (0, 994), (994, 994)]: bd.rectangle([x, y, x + 29, y + 29], fill=(0, 0, 0, 255))
    blk.save(f'{tmp}/black_corner.png')
    code, log = run(sys.executable, '-I', 'tools/make_app_icons.py', '--master', f'{tmp}/black_corner.png', '--out', out)
    check('主圖四角有黑色（預先裁圓角）：拒絕並提示裁切', code != 0 and '深色像素' in log)
    big = master.resize((1200, 1200)); bb = ImageDraw.Draw(big)
    for (x, y) in [(0, 0), (1170, 0), (0, 1170), (1170, 1170)]: bb.rectangle([x, y, x + 29, y + 29], fill=(0, 0, 0, 255))
    big.save(f'{tmp}/black_corner_1200.png')
    code, log = run(sys.executable, '-I', 'tools/prepare_icon_master.py', '--src', f'{tmp}/black_corner_1200.png', '--crop', '40', '--out', f'{tmp}/fixed.png')
    check('prepare_icon_master：裁切後四角無深色像素', code == 0 and os.path.exists(f'{tmp}/fixed.png'), log.strip().splitlines()[-1] if log else '')
    code, log = run(sys.executable, '-I', 'tools/prepare_icon_master.py', '--src', f'{tmp}/black_corner_1200.png', '--crop', '10', '--out', f'{tmp}/fixed2.png')
    check('prepare_icon_master：裁切不足時中止', code != 0 and '加大 --crop' in log)
    bad_corner = f'{tmp}/badcorner'; shutil.copytree(out, bad_corner)
    ic = Image.open(f'{bad_corner}/icon-512.png').convert('RGB'); ImageDraw.Draw(ic).rectangle([0, 0, 11, 11], fill=(0, 0, 0)); ic.save(f'{bad_corner}/icon-512.png')
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', bad_corner, '--require-icons')
    check('check：抓出圖示四角的深色像素', code != 0 and 'FAIL icon-512.png 四角沒有深色像素' in log)

    # 錯誤案例：check 必須抓出來
    bad = f'{tmp}/bad'; shutil.copytree(out, bad)
    Image.new('RGBA', (180, 180), (0, 0, 0, 0)).save(f'{bad}/apple-touch-icon.png')
    Image.new('RGB', (200, 200), (1, 2, 3)).save(f'{bad}/icon-192.png')
    m = json.load(open(f'{bad}/manifest.webmanifest', encoding='utf-8')); m['start_url'] = '/'; m['icons'][0]['src'] = '/icon-192.png'
    json.dump(m, open(f'{bad}/manifest.webmanifest', 'w', encoding='utf-8'), ensure_ascii=False)
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', bad, '--require-icons')
    check('check：抓出透明背景的圖示', code != 0 and 'FAIL apple-touch-icon.png 背景完全不透明' in log)
    check('check：抓出尺寸錯誤的圖示', 'FAIL icon-192.png 尺寸 192×192' in log)
    check('check：抓出絕對路徑的 start_url 與 icon src', 'FAIL start_url 與 scope' in log and 'FAIL icons 的 src 都是相對路徑' in log)
    bad_html = f'{tmp}/bad_index.html'
    open(bad_html, 'w', encoding='utf-8').write(open(f'{ROOT}/index.html', encoding='utf-8').read().replace('href="./manifest.webmanifest"', 'href="/manifest.webmanifest"'))
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', out, '--index', bad_html)
    check('check：抓出 head 中 / 開頭的絕對路徑', code != 0 and 'FAIL head 連結沒有使用 / 開頭的絕對路徑' in log)
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', f'{tmp}/master_dir_missing', '--require-icons')
    check('check：要求圖示時，缺檔算失敗', code != 0)

    # 發布腳本：在暫存的 dist／docs 測試
    dist = f'{tmp}/proj/dist'; os.makedirs(dist); shutil.copy(f'{ROOT}/dist/index.html', dist); shutil.copy(f'{out}/manifest.webmanifest', dist)
    code, log = run('node', f'{ROOT}/tools/publish_docs.mjs', '--out', 'docs', cwd=f'{tmp}/proj')
    check('publish_docs：缺少圖示時中止發布', code != 0 and '缺少主畫面圖示' in log and not os.path.exists(f'{tmp}/proj/docs/index.html'))
    for n in ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']: shutil.copy(f'{out}/{n}', dist)
    code, log = run('node', f'{ROOT}/tools/publish_docs.mjs', '--out', 'docs', cwd=f'{tmp}/proj')
    copied = sorted(os.listdir(f'{tmp}/proj/docs')) if os.path.exists(f'{tmp}/proj/docs') else []
    check('publish_docs：index.html、manifest 與 4 個圖示一起複製到 docs/', code == 0 and copied == sorted(['index.html', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']), copied)
    code, log = run(sys.executable, '-I', 'tools/check_app_icon.py', f'{tmp}/proj/docs', '--index', f'{tmp}/proj/docs/index.html', '--require-icons')
    check('發布後的 docs/ 通過完整檢查', code == 0, log.strip().splitlines()[-1])
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f'\nSUMMARY {sum(results)}/{len(results)} passed')
sys.exit(0 if all(results) else 1)
