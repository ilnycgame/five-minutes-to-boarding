// 札幌 CTS 航線資料（第二批新航線 PR 1）與航線數 7 條里程碑（PR 4）單元測試：
// npx esbuild tools/cts_route.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
// 只測航線資料、共用系統開關、RANK_REWARDS、選航班圖示、7 條里程碑成就。
// 冬旅新手、事件卡、空橋口退回已在 PR 2 加入（細節見 tools/cts_winter.test.ts）；【冬旅收運達人】已在 PR 3 加入（細節見 tools/cts_carry_achievement.test.ts），本檔只確認範圍。
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DESTS, EVENTS, ISSUE_LINE, RANKS, rankOf } from '../src/data';
import { ACHIEVEMENTS, RANK_REWARDS, RANK_EVENTS, eventsUnlocked, achievementIcon } from '../src/progress';
import { GATE_CHECK_ROUTES, NO_SHOW_ROUTES, UNREACHABLE_ROUTES, isGateCheckRoute, isNoShowRoute } from '../src/noShow';
import { STROLLER_ROUTES, isStrollerRoute } from '../src/stroller';
import { WHEELCHAIR_ROUTES } from '../src/wheelchair';
import { ROUTE_MILESTONES } from '../src/wave1';
import { flightGameSeconds } from '../src/timing';
import { generateFlight } from '../src/engine';
import { FEATURED } from '../src/personas';
import { ART } from '../src/art';
import { defaultSave, migrateSave } from '../src/save';
import type { FlightResult, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

// ---- 1. 航線資料（cts-spec.md「航線參數」，Iris 2026-12-29 核准 A 案：Lv.1、4:00） ----
const cts = DESTS.find((d) => d.id === 'cts')!;
ok('DESTS 有札幌 cts', !!cts);
ok('城市／英文／機場代碼／航班號：札幌・SAPPORO・CTS・FM 126', cts.city === '札幌' && cts.cityEn === 'SAPPORO' && cts.code === 'CTS' && cts.flightNo === 'FM 126', cts);
ok('解鎖職等 Lv.1（地勤服務員）', cts.minRank === 1 && RANKS[1].name === '地勤服務員', RANKS[1].name);
ok('旅客 14 人、4 批', cts.pax === 14 && cts.groups === 4);
ok('倒數 240 秒（4:00）', cts.flightSec === 240);
ok('異常率 0.44', cts.issueRate === 0.44);
ok('基本獎勵 100 遊戲幣（介於曼谷 95、巴黎 120）', cts.reward === 100);
ok('特色標籤「冬旅爆買・手提超件」', cts.trait === '冬旅爆買・手提超件', cts.trait);
ok('選航班色塊 #CFE3F2', cts.color === '#CFE3F2', cts.color);
ok('事件權重 bigBag 4／dutyFree 4／seatChange 2／scanFail 2／lostPass 1／dupSeat 1／late 1（無其他事件）',
  JSON.stringify(cts.weights) === JSON.stringify({ bigBag: 4, dutyFree: 4, seatChange: 2, scanFail: 2, lostPass: 1, dupSeat: 1, late: 1 }), cts.weights);
ok('事件權重只用 Lv.1 已解鎖的事件', Object.keys(cts.weights).every((k) => eventsUnlocked(1).has(k as never)));
{
  const w = cts.weights as Record<string, number>;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  ok('行李＋免稅佔權重 8/15', total === 15 && w.bigBag + w.dutyFree === 8, { total });
}
ok('航班事件只有改登機門 gateChange（Lv.3 才解鎖）', JSON.stringify(cts.globals) === '["gateChange"]' && !eventsUnlocked(1).has('gateChange') && eventsUnlocked(3).has('gateChange'), cts.globals);
ok('沒有特殊挑戰文字', !cts.challenge);
ok('有介紹文字與旅客類型', cts.blurb.trim().length > 0 && cts.kinds.length > 0);
ok('清單順序：東京、首爾 → 香港、曼谷、札幌 → 巴黎 → 紐約', DESTS.map((d) => d.id).join() === 'tyo,sel,hkg,bkk,cts,par,nyc', DESTS.map((d) => d.id));
const iBkk = DESTS.findIndex((d) => d.id === 'bkk'), iCts = DESTS.findIndex((d) => d.id === 'cts'), iPar = DESTS.findIndex((d) => d.id === 'par');
ok('札幌緊接在曼谷之後、巴黎之前', iCts === iBkk + 1 && iPar === iCts + 1, { iBkk, iCts, iPar });
ok('清單依解鎖職等排列（不遞減）', DESTS.every((d, i) => i === 0 || DESTS[i - 1].minRank <= d.minRank));
ok('共 7 條航線、id／航班號／城市都不重複', DESTS.length === 7 && new Set(DESTS.map((d) => d.id)).size === 7 && new Set(DESTS.map((d) => d.flightNo)).size === 7 && new Set(DESTS.map((d) => d.city)).size === 7);
ok('Lv.0 不能選札幌、Lv.1 可以選', !(cts.minRank <= rankOf(0)) && cts.minRank <= rankOf(RANKS[1].xp));
ok('Lv.1 可選：東京、首爾、香港、曼谷、札幌', DESTS.filter((d) => d.minRank <= 1).map((d) => d.id).join() === 'tyo,sel,hkg,bkk,cts');
ok('設備每級仍縮 2 秒：Lv.0 240、全滿 222', flightGameSeconds(cts, {}) === 240 && flightGameSeconds(cts, { scanner: 3, monitor: 2, seats: 2, mic: 2 }) === 222);

// ---- 2. 共用系統開關（與香港相同：關艙核對開，娃娃車／輪椅／協尋不開） ----
ok('關艙行李核對：札幌開啟', isGateCheckRoute('cts') && GATE_CHECK_ROUTES.includes('cts'));
ok('娃娃車：札幌不開', !isStrollerRoute('cts') && !STROLLER_ROUTES.includes('cts'), STROLLER_ROUTES);
ok('輪椅機邊交接：札幌不開', !WHEELCHAIR_ROUTES.includes('cts'), WHEELCHAIR_ROUTES);
ok('未到旅客協尋：札幌不開', !isNoShowRoute('cts') && !NO_SHOW_ROUTES.includes('cts'), NO_SHOW_ROUTES);
ok('札幌屬於非協尋航線：會有「叫不來的未到旅客」（關艙時查托運）', UNREACHABLE_ROUTES.includes('cts'), UNREACHABLE_ROUTES);
{
  // 用現有機制實際產生札幌航班（Lv.1、已飛過 3 班）：人數、異常件數、旅客資料都正常
  const save = { ...defaultSave(), xp: RANKS[1].xp, flights: 3 } as Save;
  const allowed = eventsUnlocked(1);
  let strollers = 0, wheelchairs = 0, noBags = 0, wrongFlight = 0, badIssue = 0, badCount = 0, lateFlights = 0, issues = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    const { pax, late } = generateFlight(cts, save, 1);
    if (pax.length !== 14) badCount++; // 隊伍 14 人；趕到登機門的遲到旅客／叫不來的未到旅客另列在 late（與其他航線相同）
    if (late.length) lateFlights++;
    for (const p of [...pax, ...late]) {
      if ((p as { stroller?: unknown }).stroller) strollers++;
      if (p.issue === 'wheelchair' || p.need === 'wheelchair') wheelchairs++;
      if (!Array.isArray(p.checkedBags)) noBags++;
      if (p.issue !== 'wrongGate' && (p.flightNo !== 'FM 126' || p.dest !== '札幌')) wrongFlight++;
      if (p.issue) { issues++; if (!allowed.has(p.issue)) badIssue++; }
    }
  }
  ok(`札幌 ${N} 班：每班隊伍 14 位旅客`, badCount === 0, { badCount });
  ok(`札幌 ${N} 班：沒有娃娃車、沒有輪椅旅客、每位旅客都有托運資料、航班號／目的地正確`, strollers === 0 && wheelchairs === 0 && noBags === 0 && wrongFlight === 0, { strollers, wheelchairs, noBags, wrongFlight });
  ok(`札幌 ${N} 班：異常事件都在 Lv.1 已解鎖範圍`, badIssue === 0, { badIssue });
  ok(`札幌 ${N} 班：每班平均約 6 件異常（含故事旅客，5～7.5）`, issues / N >= 5 && issues / N <= 7.5, (issues / N).toFixed(2));
  ok(`札幌 ${N} 班：有些班次有趕到登機門的遲到旅客（late 權重 1）`, lateFlights > 0, lateFlights);
}
{
  // Lv.0 存檔（雖然選不到）也不會產生 Lv.1 事件
  const { pax, late } = generateFlight(cts, { ...defaultSave(), flights: 3 } as Save, 0);
  ok('職級 0 產生札幌航班：只會出現 Lv.0 事件', [...pax, ...late].every((p) => !p.issue || eventsUnlocked(0).has(p.issue)));
}

// ---- 3. 相關資料 ----
const engineSrc = src('src/engine.ts');
const other = engineSrc.match(/const OTHER_FLIGHTS = (\[.*\]);/);
const otherList: [string, string][] = other ? JSON.parse(other[1].replace(/'/g, '"')) : [];
ok('OTHER_FLIGHTS（走錯登機門的其他航班）不是札幌、也不是 FM 126', otherList.length >= 5 && otherList.every(([no, city]) => city !== '札幌' && no !== 'FM 126'), otherList);
ok('RANK_REWARDS：地勤服務員（Lv.1）新航線為香港、曼谷、札幌', JSON.stringify(RANK_REWARDS[1].routes) === '["香港","曼谷","札幌"]', RANK_REWARDS[1].routes);
ok('RANK_REWARDS：札幌只出現在 Lv.1', RANK_REWARDS.filter((r) => r.routes.includes('札幌')).length === 1);
ok('RANK_REWARDS 列出的城市與 DESTS 的 minRank 一致', DESTS.every((d) => RANK_REWARDS[d.minRank].routes.includes(d.city)) && RANK_REWARDS.flatMap((r) => r.routes).length === DESTS.length);
const menusSrc = src('src/screens/Menus.tsx');
const sprite = menusSrc.match(/const DEST_SPRITE[^{]*\{([^}]*)\}/);
const spriteMap: Record<string, string> = sprite ? Object.fromEntries([...sprite[1].matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]])) : {};
ok('選航班圖示：每條航線都有，札幌用正式美術冬旅新手立繪 pax_cts_winter（12/31 札幌美術，細節見 tools/cts_art.test.ts）', DESTS.every((d) => !!spriteMap[d.id] && spriteMap[d.id] in ART) && spriteMap.cts === 'pax_cts_winter', spriteMap);
const artSrc = src('src/art.ts');
// 12/31 札幌美術到位：art.ts 只新增這 7 張札幌素材（細節見 tools/cts_art.test.ts）；冬旅事件卡不再借用 ev_bigBag
const CTS_ART_IMPORTS = ['bg_gate_cts', 'pax_cts_winter', 'ev_winterCarry', 'ic_reannounce', 'badge_world_7', 'badge_global_master_7', 'badge_cts_carry'];
const ctsImports = artSrc.split('\n').filter((l) => /^import/.test(l) && /cts|sapporo|winter|reannounce|_7\b/i.test(l)).map((l) => l.match(/^import (\w+)/)?.[1]);
ok('札幌美術素材：art.ts 只新增札幌 7 張素材；冬旅事件卡圖示不再借用 ev_bigBag', JSON.stringify([...ctsImports].sort()) === JSON.stringify([...CTS_ART_IMPORTS].sort()) && !/ev_winterCarry: ev_bigBag/.test(artSrc) && /ev_winterCarry,/.test(artSrc), ctsImports);
const css = src('src/styles.css');
ok('札幌暫定調色已移除（改用專屬背景 bg_gate_cts，不重複調色）', !css.includes('.game2.scene-s_day.route-cts .bg-img') && !css.includes('.game2.scene-s_day.route-cts .scene-grade')
  && css.split('\n').filter((l) => /\.route-cts\b/.test(l)).length === 0);
ok('札幌背景不飄雪（沒有雪花動畫或 snow 樣式）', !/snow/i.test(css));
ok('札幌白天用專屬背景 bg_gate_cts（與香港同一套 gateBg；只有白天）', /const DAY_BG[^=]*= \{ hkg: 'bg_gate_hkg', cts: 'bg_gate_cts' \}/.test(src('src/art/skyMask.ts')) && /scene === 's_day'/.test(src('src/art/skyMask.ts')));

// ---- 4. 航線數 7 條固定里程碑 ----
const ach = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
const r0 = { dest: cts, stars: 2 } as unknown as FlightResult;
const sv = (routes: string[], best: Record<string, number> = {}) => ({ ...defaultSave(), best, stats: { assisted: 0, stories: 0, routes, lostPassHelped: 0 } }) as Save;
const SEVEN = ['tyo', 'sel', 'hkg', 'bkk', 'cts', 'par', 'nyc'];
const all3 = Object.fromEntries(SEVEN.map((k) => [k, 3]));
const idx = (id: string) => ACHIEVEMENTS.findIndex((a) => a.id === id);
ok('固定門檻常數：3／5／7 條通關、5／7 條 3 星', ROUTE_MILESTONES.WORLD_3 === 3 && ROUTE_MILESTONES.WORLD_5 === 5 && ROUTE_MILESTONES.WORLD_7 === 7 && ROUTE_MILESTONES.THREE_STAR_5 === 5 && ROUTE_MILESTONES.THREE_STAR_7 === 7, ROUTE_MILESTONES);

const w7 = ach.world_7;
ok('【飛遍七條航線】world_7：標題與說明', w7?.title === '飛遍七條航線' && w7.desc === '在 7 條不同航線各至少完成一班', w7 && { title: w7.title, desc: w7.desc });
ok('world_7 徽章 badge_world_7（12/31 札幌美術）', !!w7 && w7.icon === 'badge_world_7' && achievementIcon(w7) === 'badge_world_7');
ok('world_7：6 條不解鎖、7 條解鎖', !w7.check(r0, sv(SEVEN.slice(0, 6))) && !w7.check(r0, sv(SEVEN.slice(1))) && w7.check(r0, sv(SEVEN)));
ok('world_7：重複航線只算一次（6 條各飛兩次不解鎖）', !w7.check(r0, sv([...SEVEN.slice(0, 6), ...SEVEN.slice(0, 6)])));
ok('world_7：沒有 stats／routes 不報錯也不解鎖', !w7.check(r0, { ...defaultSave(), stats: undefined } as unknown as Save) && !w7.check(r0, sv([])));
ok('world_7 排在 world 正後方（成就頁 3 → 5 → 7）', idx('world_3') + 1 === idx('world') && idx('world') + 1 === idx('world_7'));

const tm7 = ach.transcontinental_master_7;
ok('【跨洲全制霸・7 條】transcontinental_master_7：標題與說明', tm7?.title === '跨洲全制霸・7 條' && tm7.desc === '在 7 條不同航線拿過 3 星', tm7 && { title: tm7.title, desc: tm7.desc });
ok('transcontinental_master_7 徽章 badge_global_master_7（12/31 札幌美術）', !!tm7 && tm7.icon === 'badge_global_master_7' && achievementIcon(tm7) === 'badge_global_master_7');
ok('跨洲全制霸・7 條：7 條全 3 星解鎖', tm7.check(r0, sv([], all3)));
ok('跨洲全制霸・7 條：6 條 3 星（札幌 2 星）不解鎖', !tm7.check(r0, sv([], { ...all3, cts: 2 })));
ok('跨洲全制霸・7 條：只看 3 星不看通關數（7 條都飛過但只有 6 條 3 星不解鎖）', !tm7.check(r0, sv(SEVEN, { ...all3, nyc: 1 })));
ok('跨洲全制霸・7 條：空存檔不解鎖', !tm7.check(r0, sv([], {})) && !tm7.check(r0, { ...defaultSave(), best: undefined } as unknown as Save));
ok('transcontinental_master_7 排在 transcontinental_master 正後方', idx('transcontinental_master') + 1 === idx('transcontinental_master_7'));

// 既有 3／5 條階不受影響
ok('world_3／world 判定不變（3 條、5 條）', ach.world_3.check(r0, sv(['tyo', 'sel', 'cts'])) && !ach.world_3.check(r0, sv(['tyo', 'cts'])) && ach.world.check(r0, sv(['tyo', 'sel', 'hkg', 'bkk', 'cts'])) && !ach.world.check(r0, sv(['tyo', 'sel', 'hkg', 'cts'])));
ok('transcontinental_master 判定不變（任 5 條 3 星，可含札幌）', ach.transcontinental_master.check(r0, sv([], { tyo: 3, sel: 3, hkg: 3, bkk: 3, cts: 3 })) && !ach.transcontinental_master.check(r0, sv([], { tyo: 3, sel: 3, hkg: 3, cts: 3, par: 2 })));
ok('既有 3／5 條階的 id、標題、徽章不變',
  ach.world_3?.title === '飛遍三條航線' && ach.world_3.icon === 'badge_world_3' && ach.world?.title === '飛遍五條航線' && ach.world.icon === 'badge_world_5'
  && ach.transcontinental_master?.title === '跨洲全制霸' && ach.transcontinental_master.icon === 'badge_global_master' && ach.transcontinental_master.desc === '在 5 條不同航線拿過 3 星');
ok('成就 id 不重複', new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length);
ok('航線數成就說明文字不依航線清單產生', [w7, tm7].every((a) => !/全部|所有|每條航線|東京|首爾|香港|曼谷|札幌|巴黎|紐約/.test(a.desc)));
{
  // 已解鎖存檔不被收回：載入存檔保留成就；結算只「加入」新成就（App.tsx 只篩選 !have.has(a.id)）
  const old = migrateSave({ xp: 5000, flights: 30, achievements: ['world_3', 'world', 'transcontinental_master'], best: { tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 3 }, stats: { assisted: 0, stories: 0, routes: ['tyo', 'sel', 'bkk', 'par', 'nyc'], lostPassHelped: 0 } });
  ok('舊存檔載入後保留 world_3／world／transcontinental_master', ['world_3', 'world', 'transcontinental_master'].every((id) => old.achievements.includes(id)), old.achievements);
  ok('舊存檔（5 條）不會自動拿到 7 條階', !w7.check(r0, old) && !tm7.check(r0, old));
  const appSrc = src('src/App.tsx');
  ok('結算時成就只增不減（App.tsx 以 !have.has(a.id) 篩新成就）', /ACHIEVEMENTS\.filter\(\(a\) => !have\.has\(a\.id\) && a\.check\(r, ns\)\)/.test(appSrc));
}
ok('wave1.ts／progress.ts 不依 DESTS 動態判定航線數成就', !/DESTS|ALL_ROUTE_IDS|hasAllRoutesThreeStars/.test(src('src/progress.ts') + src('src/wave1.ts')));

// ---- 5. 範圍：冬旅新手等後續 PR 內容還沒進來 ----
ok('PR 2：冬旅新手事件卡 winterCarry 已加入（EVENTS／ISSUE_LINE／RANK_EVENTS Lv.1）', ('winterCarry' in EVENTS) && ('winterCarry' in ISSUE_LINE) && RANK_EVENTS[1].includes('winterCarry' as never));
ok('PR 2：札幌專屬故事旅客只有冬旅新手 winter_newbie', JSON.stringify(FEATURED.filter((f) => (f.onlyRoutes || []).includes('cts')).map((f) => f.id)) === '["winter_newbie"]');
ok('PR 3：札幌相關成就只有【冬旅收運達人】cts_carry 一個（12/31 札幌美術：徽章 badge_cts_carry）', JSON.stringify(ACHIEVEMENTS.filter((a) => /冬旅|winter|cts_/i.test(a.id + a.title)).map((a) => [a.id, a.title, a.icon ?? null])) === '[["cts_carry","冬旅收運達人","badge_cts_carry"]]');
ok('PR 2：有 src/winterCarry.ts；沒有模擬工具 tools/cts_sim/', existsSync(resolve(process.cwd(), 'src/winterCarry.ts')) && !existsSync(resolve(process.cwd(), 'tools/cts_sim')));
{
  const all = ['src/types.ts', 'src/engine.ts', 'src/data.ts', 'src/progress.ts', 'src/personas.ts', 'src/screens/Game.tsx', 'src/art.ts', 'src/winterCarry.ts'].map(src).join('\n');
  ok('PR 3：src 有【冬旅收運達人】統計與判定（ctsCarryHandled、winterAchDone、WINTER_ACH）',
    /ctsCarryHandled/.test(all) && /winterAchDone/.test(all) && /WINTER_ACH/.test(all));
  ok('src 沒有規格外的退回統計 ctsBounced（規格只要求 ctsCarryHandled）', !/ctsBounced/.test(all));
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
