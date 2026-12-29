// 香港 HKG 美術接入單元測試：專屬背景 bg_gate_hkg、商務哥立繪 pax_hkg_transfer、選航班香港圖示、3 枚新徽章素材
// npx esbuild tools/hkg_art.test.ts --bundle --platform=node --loader:.png=dataurl --loader:.webp=dataurl | node
// （PNG 以 dataurl 載入，才能檢查尺寸與確認是不同素材）
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ART } from '../src/art';
import { gateBg } from '../src/art/skyMask';
import { paxArt, paxScale, FEATURED_ART } from '../src/art/expressions';
import { PERSONAS, FEATURED } from '../src/personas';
import { TRANSFER_RUSH } from '../src/transferRush';
import { PAX_SAY } from '../src/data';
import type { Expr } from '../src/types';

let fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : ''));
  if (!cond) fail++;
};
const A = ART as Record<string, string>;
/** dataurl PNG 的寬高（IHDR） */
const size = (url: string) => { const b = Buffer.from(url.split(',')[1], 'base64'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const src = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf8');

// 1. 素材
ok('bg_gate_hkg 751x256（與 bg_gate 同尺寸，共用前景遮罩）', size(A.bg_gate_hkg).join('x') === '751x256' && size(A.bg_gate).join('x') === '751x256' && A.bg_gate_hkg !== A.bg_gate);
ok('pax_hkg_transfer 258x345（與 v5_pax_businesswoman 同高）', size(A.pax_hkg_transfer).join('x') === '258x345' && size(A.v5_pax_businesswoman)[1] === 345);
for (const k of ['badge_hkg_transfer', 'badge_world_3', 'badge_world_5']) ok(`${k} 128x128`, size(A[k]).join('x') === '128x128');

// 2. 背景：只有香港＋預設白天場景
ok('香港 s_day → bg_gate_hkg', gateBg('hkg', 's_day') === 'bg_gate_hkg');
ok('香港黃昏／夜間場景維持 bg_gate', ['s_sunset', 's_night', 's_dusk', 'x'].every((s) => gateBg('hkg', s) === 'bg_gate'));
ok('其他航線維持 bg_gate', ['tyo', 'sel', 'bkk', 'par', 'nyc', undefined].every((d) => gateBg(d, 's_day') === 'bg_gate'));
const game = src('src/screens/Game.tsx');
ok('Game.tsx 底圖與前景遮罩圖層都用 gateBg', game.includes('const bgKey = gateBg(dest.id, save.scene)') && game.includes('<Img k={bgKey} className="bg-img" style') && game.includes('<Img k={bgKey} className="bg-img bg-fg" style') && !game.includes('k="bg_gate"'));
ok('結算畫面背景用 gateBg', src('src/screens/Menus.tsx').includes('<Img k={gateBg(r.dest.id, save.scene)} className="home-bg blur" />'));
ok('CSS 沒有香港暫用調色', !src('src/styles.css').includes('.route-hkg'));

// 3. 商務哥立繪：只換顯示，persona 仍是 pax_business
const st = FEATURED.find((f) => f.id === TRANSFER_RUSH.ID)!;
ok('商務哥 persona 仍是 pax_business', st.persona === 'pax_business' && st.title === '趕轉機的急驚風商務哥');
const exprs: Expr[] = ['happy', 'neutral', 'thankful', 'anxious', 'confused', 'angry'];
ok('商務哥任何表情都顯示 pax_hkg_transfer', exprs.every((e) => paxArt({ sprite: 'pax_business', expr: e, featured: TRANSFER_RUSH.ID }) === 'pax_hkg_transfer'));
ok('商務哥比例 1.12（同 v5_pax_businesswoman）', paxScale({ sprite: 'pax_business', featured: TRANSFER_RUSH.ID }) === 1.12 && PERSONAS.v5_pax_businesswoman.scale === 1.12 && FEATURED_ART[TRANSFER_RUSH.ID]?.scale === 1.12);
ok('一般 pax_business 維持舊圖與比例', paxArt({ sprite: 'pax_business', expr: 'neutral' }) === 'pax_business' && paxScale({ sprite: 'pax_business' }) === 1);
ok('其他故事旅客不受影響', paxArt({ sprite: 'pax_special', expr: 'neutral', featured: 'grandma' }) === 'pax_special' && paxScale({ sprite: 'v5_pax_tourist', featured: 'grandma' }) === 1.12);
ok('商務哥台詞仍來自 pax_business', !!PAX_SAY.pax_business?.transferRush?.includes('50 分鐘'));
ok('場景立繪高度用 paxScale', game.includes('style={{ height: 176 * paxScale(p) }}'));
ok('頭像（對話框、旅客卡、對話、事件卡）都經 paxArt', (game.match(/<Img k=\{paxArt\(/g) || []).length === 5);

// 4. 選航班香港圖示
ok('選航班香港圖示改用 pax_hkg_transfer', /hkg: 'pax_hkg_transfer'/.test(src('src/screens/Menus.tsx')));

console.log(`\nSUMMARY ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
process.exit(fail ? 1 : 0);
