// 札幌 CTS 美術接入單元測試（Iris 2026-12-31 核准）：專屬背景 bg_gate_cts、冬旅新手立繪 pax_cts_winter、事件卡圖示 ev_winterCarry、
// 選航班札幌圖示、3 枚新徽章、最後登機精簡標籤的「再次廣播」小喇叭 ic_reannounce
// npx esbuild tools/cts_art.test.ts --bundle --platform=node --loader:.png=dataurl --loader:.webp=dataurl | node
// （PNG 以 dataurl 載入，才能檢查尺寸與確認是不同素材）
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ART } from '../src/art';
import { gateBg } from '../src/art/skyMask';
import { paxArt, paxScale, FEATURED_ART } from '../src/art/expressions';
import { PERSONAS, FEATURED } from '../src/personas';
import { WINTER_CARRY, WINTER_ACH } from '../src/winterCarry';
import { TRANSFER_RUSH } from '../src/transferRush';
import { ACHIEVEMENTS, achievementIcon } from '../src/progress';
import { PAX_SAY, EVENTS } from '../src/data';
import type { Expr } from '../src/types';

let fail = 0;
const ok = (name: string, cond: boolean, info: unknown = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? ' ' + JSON.stringify(info) : ''));
  if (!cond) fail++;
};
const A = ART as Record<string, string>;
/** dataurl PNG 的寬高（IHDR） */
const size = (url: string) => { const b = Buffer.from(url.split(',')[1], 'base64'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const src = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf8');
const isPng = (u: string | undefined) => typeof u === 'string' && u.startsWith('data:image/png;base64,');

// 1. 素材：尺寸、格式（比照香港：PNG 直接放 src/assets，高解析檔不進 repo）
ok('bg_gate_cts 751x256（與 bg_gate 同尺寸，共用前景遮罩），且與 bg_gate／bg_gate_hkg 不同', size(A.bg_gate_cts).join('x') === '751x256' && A.bg_gate_cts !== A.bg_gate && A.bg_gate_cts !== A.bg_gate_hkg);
ok('pax_cts_winter 211x345（與 v5_pax_tourist 同高 345）', size(A.pax_cts_winter).join('x') === '211x345' && size(A.v5_pax_tourist)[1] === 345 && A.pax_cts_winter !== A.v5_pax_tourist);
ok('ev_winterCarry 71x65（與 ev_bigBag／ev_dutyFree 同尺寸），且不再借用 ev_bigBag', size(A.ev_winterCarry).join('x') === '71x65' && size(A.ev_bigBag).join('x') === '71x65' && A.ev_winterCarry !== A.ev_bigBag && A.ev_winterCarry !== A.ev_dutyFree);
ok('ic_reannounce 64x64', size(A.ic_reannounce).join('x') === '64x64');
for (const k of ['badge_cts_carry', 'badge_world_7', 'badge_global_master_7']) ok(`${k} 128x128`, size(A[k]).join('x') === '128x128');
const NEW = ['bg_gate_cts', 'pax_cts_winter', 'ev_winterCarry', 'ic_reannounce', 'badge_cts_carry', 'badge_world_7', 'badge_global_master_7'];
ok('7 張新素材都是 PNG、彼此不同', NEW.every((k) => isPng(A[k])) && new Set(NEW.map((k) => A[k])).size === NEW.length);
ok('新徽章與既有徽章、星星都不同', ['badge_cts_carry', 'badge_world_7', 'badge_global_master_7'].every((k) => ![A.p_star, A.badge_world_3, A.badge_world_5, A.badge_global_master, A.badge_hkg_transfer].includes(A[k])));
const artSrc = src('src/art.ts');
ok('art.ts 由 ./assets/*.png 匯入 7 張新素材（不放高解析檔、不轉 webp）', NEW.every((k) => artSrc.includes(`import ${k} from './assets/${k}.png';`)));

// 2. 背景：只有札幌（與香港）＋預設白天場景
ok('札幌 s_day → bg_gate_cts', gateBg('cts', 's_day') === 'bg_gate_cts');
ok('札幌黃昏／夜間場景維持 bg_gate', ['s_sunset', 's_night', 's_dusk', 'x'].every((s) => gateBg('cts', s) === 'bg_gate'));
ok('香港 s_day 仍是 bg_gate_hkg、其他場景 bg_gate', gateBg('hkg', 's_day') === 'bg_gate_hkg' && gateBg('hkg', 's_sunset') === 'bg_gate');
ok('其他航線維持 bg_gate', ['tyo', 'sel', 'bkk', 'par', 'nyc', undefined, '', 'CTS'].every((d) => gateBg(d, 's_day') === 'bg_gate'));
const game = src('src/screens/Game.tsx');
ok('Game.tsx 底圖與前景遮罩圖層都用 gateBg（遊戲與結算畫面不需另改）', game.includes('const bgKey = gateBg(dest.id, save.scene)') && game.includes('<Img k={bgKey} className="bg-img" style') && game.includes('<Img k={bgKey} className="bg-img bg-fg" style') && !game.includes('k="bg_gate"'));
ok('結算畫面背景用 gateBg', src('src/screens/Menus.tsx').includes('<Img k={gateBg(r.dest.id, save.scene)} className="home-bg blur" />'));
ok('沿用 bg_gate_fgmask（沒有新遮罩）', src('src/art/skyMask.ts').includes("import fgMask from '../assets/bg_gate_fgmask.png';") && !/fgmask_cts|cts_fgmask/.test(src('src/art/skyMask.ts')));
const css = src('src/styles.css');
ok('CSS 沒有札幌暫用調色（.route-cts 濾鏡與疊色）', !css.includes('.route-cts'));
ok('其他航線白天調色保留', ['tyo', 'sel', 'bkk', 'par', 'nyc'].every((id) => css.includes(`.game2.scene-s_day.route-${id} .bg-img`) && css.includes(`.game2.scene-s_day.route-${id} .scene-grade`)));

// 3. 冬旅新手立繪：只換顯示，persona 仍是 v5_pax_tourist
const st = FEATURED.find((f) => f.id === WINTER_CARRY.ID)!;
ok('冬旅新手 persona 仍是 v5_pax_tourist（台詞、標籤、規則不變）', st.persona === 'v5_pax_tourist' && st.title === '第一次去北海道的冬旅新手' && st.issue === 'winterCarry');
const exprs: Expr[] = ['happy', 'neutral', 'thankful', 'anxious', 'confused', 'angry'];
ok('冬旅新手任何表情都顯示 pax_cts_winter', exprs.every((e) => paxArt({ sprite: 'v5_pax_tourist', expr: e, featured: WINTER_CARRY.ID }) === 'pax_cts_winter'));
ok('冬旅新手比例 1.12（同 v5_pax_tourist，345px 高原圖）', paxScale({ sprite: 'v5_pax_tourist', featured: WINTER_CARRY.ID }) === 1.12 && PERSONAS.v5_pax_tourist.scale === 1.12 && FEATURED_ART[WINTER_CARRY.ID]?.scale === 1.12);
ok('一般觀光客維持舊圖與比例', exprs.every((e) => paxArt({ sprite: 'v5_pax_tourist', expr: e }) === 'v5_pax_tourist') && paxScale({ sprite: 'v5_pax_tourist' }) === 1.12);
ok('香港商務哥不受影響', paxArt({ sprite: 'pax_business', expr: 'angry', featured: TRANSFER_RUSH.ID }) === 'pax_hkg_transfer');
ok('其他故事旅客不受影響', paxArt({ sprite: 'pax_special', expr: 'neutral', featured: 'grandma' }) === 'pax_special');
ok('冬旅新手台詞仍來自 v5_pax_tourist', !!PAX_SAY.v5_pax_tourist?.winterCarry?.includes('大件雪具') && EVENTS.winterCarry.title === '手提塞爆的冬旅新手');
ok('場景立繪與頭像（對話框、旅客卡、對話、事件卡）都經 paxArt／paxScale', game.includes('style={{ height: 176 * paxScale(p) }}') && (game.match(/<Img k=\{paxArt\(/g) || []).length === 5);
ok('Game.tsx／Menus.tsx 沒有直接以 v5_pax_tourist 或 persona 畫圖', !/k=["{]'?v5_pax_tourist/.test(game) && !/<Img k=\{[^}]*\.(sprite|persona)\}/.test(game + src('src/screens/Menus.tsx')));
ok('personas.ts 不再寫「立繪先沿用觀光客」', !src('src/personas.ts').includes('立繪先沿用觀光客'));

// 4. 選航班札幌圖示
ok('選航班札幌圖示改用 pax_cts_winter', /cts: 'pax_cts_winter'/.test(src('src/screens/Menus.tsx')) && !/cts: 'v5_pax_tourist'/.test(src('src/screens/Menus.tsx')));

// 5. 事件卡圖示（Game.tsx 以 `ev_${issue}` 取圖）
ok('事件卡以 ev_${ev} 取圖，winterCarry 對到 ev_winterCarry', /ev_\$\{/.test(game) && 'ev_winterCarry' in ART);

// 6. 徽章
const ach = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
ok('【冬旅收運達人】cts_carry → badge_cts_carry', ach[WINTER_ACH.id]?.title === '冬旅收運達人' && achievementIcon(ach.cts_carry) === 'badge_cts_carry');
ok('【飛遍七條航線】world_7 → badge_world_7', ach.world_7?.title === '飛遍七條航線' && achievementIcon(ach.world_7) === 'badge_world_7');
ok('【跨洲全制霸・7 條】transcontinental_master_7 → badge_global_master_7', ach.transcontinental_master_7?.title === '跨洲全制霸・7 條' && achievementIcon(ach.transcontinental_master_7) === 'badge_global_master_7');
ok('成就標題、說明、順序不變（只加 icon）', JSON.stringify(ACHIEVEMENTS.map((a) => a.id)) === JSON.stringify(['first', 'perfect', 'clean', 'listener', 'helper', 'storyteller', 'all_clear', 'world_3', 'world', 'world_7', 'stroller', 'wheelchair_handover', 'seoul_shopper', 'find_everywhere', 'jfk_gatekeeper', 'hkg_transfer', 'transcontinental_master', 'transcontinental_master_7', 'cts_carry'])
  && ach.world_7.desc === '在 7 條不同航線各至少完成一班' && ach.transcontinental_master_7.desc === '在 7 條不同航線拿過 3 星');

// 7. 最後登機精簡標籤「再次廣播」小喇叭
const spk = game.match(/<button type="button" className="fc-call fc-spk fc-icbtn"[^>]*>([\s\S]*?)<\/button>/);
ok('精簡標籤喇叭按鈕：保留 disabled／aria-label／title／onClick', !!spk && /disabled=\{!can\.ok\}/.test(spk[0]) && /aria-label=\{callLabel\}/.test(spk[0]) && /title=\{callLabel\}/.test(spk[0]) && /onClick=\{reannounce\}/.test(spk[0]));
ok('喇叭改用 ic_reannounce 圖（裝飾用，alt 空字串），不再是 SVG／文字符號', !!spk && spk[1].trim() === '<Img k="ic_reannounce" className="fc-ic spk" />' && !/<svg|🔊|📢/.test(spk[1]));
ok('Img 預設 alt=""（圖是裝飾，名稱由按鈕 aria-label 提供）', /export function Img\(\{ k, className, style, alt = '' \}/.test(src('src/art/Sprites.tsx')));
ok('桌面與其他最後登機卡片的「再次廣播」按鈕維持文字（沒有改成圖示）', (game.match(/ic_reannounce/g) || []).length === 1 && game.includes('<span>再次廣播</span><small>剩 {left} 次</small>') && game.includes('再次廣播<small className="fc-left">'));
const spkRule = css.split('\n').find((l) => l.includes('.fc-spk .fc-ic.spk'));
ok('圖示大小跟按鈕走（62%，按鈕 0.75×--tap ≈ 33px → 約 20px），只在手機精簡標籤（.m960 … .mini.mini）', !!spkRule && spkRule.trim().startsWith('.m960 .game2 .fc-card.mini.mini > .fc-foot > .fc-spk .fc-ic.spk') && /width: 62%; height: 62%;/.test(spkRule));
ok('點擊範圍維持 0.75×--tap（≥ 32px）', css.includes('width: calc(var(--tap) * .75); height: calc(var(--tap) * .75); min-width: calc(var(--tap) * .75); min-height: calc(var(--tap) * .75);'));
ok('冷卻／停用時按鈕整顆 grayscale(1)（圖示一起變灰）', css.includes('.m960 .game2 .fc-card.mini.mini > .fc-foot > .fc-spk:disabled { filter: grayscale(1) opacity(.5);'));

console.log(`\nSUMMARY ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
process.exit(fail ? 1 : 0);
