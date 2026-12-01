// 正式發布：把建置結果複製到 docs/（GitHub Pages 使用的資料夾）
// 用法：npm run build:release（＝ vite build ＋ 本腳本）
// 除了單檔遊戲 index.html，也會複製「加入主畫面」需要的 manifest 與圖示（Issue #6）。
// 圖示缺少時預設停止發布，避免正式網站只更新一半；開發測試可加 --allow-missing-icons。
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist', DOCS = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'docs';
const allowMissing = process.argv.includes('--allow-missing-icons');
const REQUIRED = ['index.html', 'manifest.webmanifest'];
const ICONS = ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

const missing = [...REQUIRED, ...ICONS].filter((f) => !existsSync(join(DIST, f)));
const missingRequired = missing.filter((f) => REQUIRED.includes(f));
if (missingRequired.length) { console.error(`發布中止：dist/ 缺少 ${missingRequired.join('、')}，請先執行 vite build。`); process.exit(1); }
if (missing.length && !allowMissing) {
  console.error(`發布中止：缺少主畫面圖示 ${missing.join('、')}。\n請先用 tools/make_app_icons.py 產生圖示到 public/，或在開發測試時加上 --allow-missing-icons。`);
  process.exit(1);
}
mkdirSync(DOCS, { recursive: true });
for (const f of [...REQUIRED, ...ICONS]) {
  if (!existsSync(join(DIST, f))) { console.warn(`略過（不存在）：${f}`); continue; }
  copyFileSync(join(DIST, f), join(DOCS, f));
  console.log(`已複製 ${f}（${statSync(join(DOCS, f)).size.toLocaleString()} bytes）→ ${DOCS}/`);
}
