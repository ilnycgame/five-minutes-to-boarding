// 第一波美術視覺強化（Iris 2026-12-23）單元測試：新事件專屬圖示、4 個新成就專屬徽章、各航線背景氛圍 CSS（香港、札幌改用專屬背景 bg_gate_hkg／bg_gate_cts，見 tools/hkg_art.test.ts、tools/cts_art.test.ts）
// npx esbuild tools/wave1_visuals.test.ts --bundle --platform=node --loader:.png=dataurl --loader:.webp=dataurl | node
// （PNG 以 dataurl 載入，才能比較兩張圖是否為不同素材）
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ART } from '../src/art';
import { ACHIEVEMENTS, achievementIcon } from '../src/progress';
import { DESTS } from '../src/data';

let fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : ''));
  if (!cond) fail++;
};
const isImg = (v: unknown) => typeof v === 'string' && (v as string).length > 0;

// 1. 新事件專屬圖示
ok('ART.ev_dutyFree 已定義', isImg(ART.ev_dutyFree) && isImg(ART.ev_bigBag));
ok('ART.ev_lostPass 已定義', isImg(ART.ev_lostPass) && isImg(ART.ev_scanFail));
ok('ev_dutyFree 不再複用 ev_bigBag', ART.ev_dutyFree !== ART.ev_bigBag);
ok('ev_lostPass 不再複用 ev_scanFail', ART.ev_lostPass !== ART.ev_scanFail);

// 2. 成就徽章
const expectBadge: Record<string, string> = {
  seoul_shopper: 'badge_seoul_shopper',
  find_everywhere: 'badge_lost_found',
  jfk_gatekeeper: 'badge_jfk_gatekeeper',
  transcontinental_master: 'badge_global_master',
  // 香港美術（第二批新航線）：航線數 2 個＋香港轉機 1 個
  world_3: 'badge_world_3',
  world: 'badge_world_5',
  hkg_transfer: 'badge_hkg_transfer',
  // 札幌美術（2026-12-31）：航線數 7 條階、跨洲全制霸 7 條階、冬旅收運達人
  world_7: 'badge_world_7',
  transcontinental_master_7: 'badge_global_master_7',
  cts_carry: 'badge_cts_carry',
};
for (const [id, key] of Object.entries(expectBadge)) {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  ok(`成就 ${id} 使用專屬徽章 ${key}`, !!a && achievementIcon(a) === key && isImg((ART as Record<string, string>)[key]));
}
const older = ACHIEVEMENTS.filter((a) => !(a.id in expectBadge));
ok('既有成就沿用星星 p_star', older.length === ACHIEVEMENTS.length - Object.keys(expectBadge).length && older.every((a) => !a.icon && achievementIcon(a) === 'p_star'), `older=${older.length}`);
ok('achievementIcon(undefined) 回傳 p_star', achievementIcon(undefined) === 'p_star');
const menus = readFileSync(resolve(process.cwd(), 'src/screens/Menus.tsx'), 'utf8');
ok('成就分頁使用 achievementIcon', /tab === 'ach'[\s\S]*?achievementIcon\(a\)/.test(menus));
ok('結算「新成就」晶片使用 achievementIcon', /className="ach-chip"><Img k=\{achievementIcon\(a\)\}/.test(menus));

// 3. 航線背景氛圍 CSS
const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
const ids = DESTS.map((d) => d.id);
const ROUTE_IDS = ['tyo', 'sel', 'hkg', 'bkk', 'cts', 'par', 'nyc'];
const TINT_IDS = ROUTE_IDS.filter((id) => id !== 'hkg' && id !== 'cts'); // 香港、札幌有專屬背景圖，不另外調色
ok('航線 id 為 tyo/sel/hkg/bkk/cts/par/nyc（香港排在首爾與曼谷之間、札幌排在曼谷與巴黎之間）', ids.join(',') === ROUTE_IDS.join(','), ids.join(','));
for (const id of TINT_IDS) {
  ok(`CSS 有 .game2.scene-s_day.route-${id} 的背景調色與疊色`, css.includes(`.game2.scene-s_day.route-${id} .bg-img`) && css.includes(`.game2.scene-s_day.route-${id} .scene-grade`));
}
ok('香港暫用的濾鏡與暖色疊層已移除', !css.includes('.route-hkg'));
ok('札幌暫用的冷色濾鏡與疊色已移除', !css.includes('.route-cts'));
const routeRules = css.split('\n').filter((l) => /\.route-(tyo|sel|hkg|bkk|cts|par|nyc)\b/.test(l));
ok('所有航線調色規則都限定 .game2.scene-s_day（不影響黃昏／夜間場景）', routeRules.length > 0 && routeRules.every((l) => l.trim().startsWith('.game2.scene-s_day.route-')), `rules=${routeRules.length}`);
const game = readFileSync(resolve(process.cwd(), 'src/screens/Game.tsx'), 'utf8');
ok('Game.tsx 的 .game2 加上 route-${dest.id}', game.includes('game2 scene-${save.scene} route-${dest.id}'));

console.log(`\nSUMMARY ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
process.exit(fail ? 1 : 0);
