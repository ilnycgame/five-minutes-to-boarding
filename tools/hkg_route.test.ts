// 香港 HKG 航線資料（第二批新航線 PR 1）與航線數固定里程碑成就單元測試：
// npx esbuild tools/hkg_route.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
// 只測航線資料、共用系統開關、RANK_REWARDS、成就判定；商務哥（transferRush）與事件卡見 tools/transfer_rush.test.ts。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DESTS, rankOf, RANKS } from '../src/data';
import { ACHIEVEMENTS, RANK_REWARDS, eventsUnlocked } from '../src/progress';
import { GATE_CHECK_ROUTES, NO_SHOW_ROUTES, UNREACHABLE_ROUTES, isGateCheckRoute, isNoShowRoute } from '../src/noShow';
import { STROLLER_ROUTES, isStrollerRoute } from '../src/stroller';
import { WHEELCHAIR_ROUTES } from '../src/wheelchair';
import { ROUTE_MILESTONES } from '../src/wave1';
import { generateFlight } from '../src/engine';
import { defaultSave } from '../src/save';
import type { FlightResult, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

// ---- 1. 航線資料 ----
const hkg = DESTS.find((d) => d.id === 'hkg')!;
ok('DESTS 有香港 hkg', !!hkg);
ok('城市／英文／機場代碼／航班號：香港・HONG KONG・HKG・FM 208', hkg.city === '香港' && hkg.cityEn === 'HONG KONG' && hkg.code === 'HKG' && hkg.flightNo === 'FM 208', hkg);
ok('解鎖職級 Lv.1（地勤服務員）', hkg.minRank === 1 && RANKS[1].name === '地勤服務員');
ok('13 人、4 組', hkg.pax === 13 && hkg.groups === 4);
ok('倒數 220 秒（3:40）', hkg.flightSec === 220);
ok('異常率 0.40', hkg.issueRate === 0.4);
ok('基本獎勵 85 遊戲幣', hkg.reward === 85);
ok('特色標籤「極速轉機・連環催促」', hkg.trait === '極速轉機・連環催促', hkg.trait);
ok('事件權重 late 3／seatChange 3／dupSeat 2／lostPass 2／scanFail 2／bigBag 1（無其他事件）',
  JSON.stringify(hkg.weights) === JSON.stringify({ late: 3, seatChange: 3, dupSeat: 2, lostPass: 2, scanFail: 2, bigBag: 1 }), hkg.weights);
ok('事件權重只用 Lv.1 已解鎖的事件', Object.keys(hkg.weights).every((k) => eventsUnlocked(1).has(k as never)));
ok('航班事件只有改登機門 gateChange', JSON.stringify(hkg.globals) === '["gateChange"]', hkg.globals);
ok('清單順序：東京、首爾、香港、曼谷、札幌、巴黎、紐約', DESTS.map((d) => d.id).join() === 'tyo,sel,hkg,bkk,cts,par,nyc', DESTS.map((d) => d.id));
const iSel = DESTS.findIndex((d) => d.id === 'sel'), iHkg = DESTS.findIndex((d) => d.id === 'hkg'), iBkk = DESTS.findIndex((d) => d.id === 'bkk');
ok('香港排在首爾之後、曼谷之前（緊鄰）', iHkg === iSel + 1 && iBkk === iHkg + 1, { iSel, iHkg, iBkk });
ok('航班號不和其他航線重複', new Set(DESTS.map((d) => d.flightNo)).size === DESTS.length);
ok('Lv.0 不能選香港、Lv.1 可以選', !(hkg.minRank <= rankOf(0)) && hkg.minRank <= rankOf(RANKS[1].xp));

// ---- 2. 共用系統開關 ----
ok('關艙行李核對：香港開啟', isGateCheckRoute('hkg') && GATE_CHECK_ROUTES.includes('hkg'));
ok('娃娃車：香港不開', !isStrollerRoute('hkg') && !STROLLER_ROUTES.includes('hkg'), STROLLER_ROUTES);
ok('輪椅機邊交接：香港不開', !WHEELCHAIR_ROUTES.includes('hkg'), WHEELCHAIR_ROUTES);
ok('未到旅客協尋：香港不開', !isNoShowRoute('hkg') && !NO_SHOW_ROUTES.includes('hkg'), NO_SHOW_ROUTES);
ok('香港屬於非協尋航線：會有「叫不來的未到旅客」（關艙時查托運）', UNREACHABLE_ROUTES.includes('hkg'), UNREACHABLE_ROUTES);
{
  // 實際產生香港航班：沒有娃娃車與輪椅旅客；旅客都有托運資料（關艙核對用）
  const save = { ...defaultSave(), xp: RANKS[1].xp, flights: 3 } as Save;
  let strollers = 0, wheelchairs = 0, noBags = 0, wrongFlight = 0;
  for (let i = 0; i < 300; i++) {
    const { pax, late } = generateFlight(hkg, save, 1);
    for (const p of [...pax, ...late]) {
      if ((p as { stroller?: unknown }).stroller) strollers++;
      if (p.issue === 'wheelchair' || p.need === 'wheelchair') wheelchairs++;
      if (!Array.isArray(p.checkedBags)) noBags++;
      if (p.issue !== 'wrongGate' && (p.flightNo !== 'FM 208' || p.dest !== '香港')) wrongFlight++;
    }
  }
  ok('香港 300 班：沒有娃娃車、沒有輪椅旅客、每位旅客都有托運資料、航班號／目的地正確', strollers === 0 && wheelchairs === 0 && noBags === 0 && wrongFlight === 0, { strollers, wheelchairs, noBags, wrongFlight });
}

// ---- 3. 小修正 ----
const engineSrc = readFileSync(resolve(process.cwd(), 'src/engine.ts'), 'utf8');
const other = engineSrc.match(/const OTHER_FLIGHTS = (\[.*\]);/);
const otherList: [string, string][] = other ? JSON.parse(other[1].replace(/'/g, '"')) : [];
ok('OTHER_FLIGHTS 讀得到', otherList.length >= 5, otherList);
ok('FM 615 不再是香港', otherList.some(([no, city]) => no === 'FM 615' && city !== '香港'), otherList);
ok('OTHER_FLIGHTS 城市不和任何可玩航線重複', otherList.every(([, city]) => !DESTS.some((d) => d.city === city)), otherList);
ok('OTHER_FLIGHTS 城市彼此不重複、航班號不和可玩航線重複', new Set(otherList.map(([, c]) => c)).size === otherList.length && otherList.every(([no]) => !DESTS.some((d) => d.flightNo === no)), otherList);
{
  // 走錯登機門旅客拿的「其他航班」不會是香港
  const save = { ...defaultSave(), xp: 0, flights: 3 } as Save;
  const tyo = DESTS.find((d) => d.id === 'tyo')!;
  let wg = 0, hk = 0;
  for (let i = 0; i < 400; i++) for (const p of generateFlight(tyo, save, 0).pax) if (p.issue === 'wrongGate') { wg++; if (p.dest === '香港') hk++; }
  ok('走錯登機門旅客的其他航班目的地不會是香港', wg > 0 && hk === 0, { wg, hk });
}
ok('RANK_REWARDS：地勤服務員（Lv.1）新航線含香港，與曼谷同一階', RANK_REWARDS[1].routes.includes('香港') && RANK_REWARDS[1].routes.includes('曼谷'), RANK_REWARDS[1].routes);
ok('RANK_REWARDS：香港只出現在 Lv.1', RANK_REWARDS.filter((r) => r.routes.includes('香港')).length === 1);
ok('RANK_REWARDS 列出的城市與 DESTS 的 minRank 一致', DESTS.every((d) => RANK_REWARDS[d.minRank].routes.includes(d.city)) && RANK_REWARDS.flatMap((r) => r.routes).length === DESTS.length);

// ---- 4. 航線數固定里程碑成就 ----
const ach = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
const r0 = { dest: hkg, stars: 2 } as unknown as FlightResult;
const sv = (routes: string[], best: Record<string, number> = {}) => ({ ...defaultSave(), best, stats: { assisted: 0, stories: 0, routes, lostPassHelped: 0 } }) as Save;
ok('固定門檻常數：3／5 條通關、5 條 3 星', ROUTE_MILESTONES.WORLD_3 === 3 && ROUTE_MILESTONES.WORLD_5 === 5 && ROUTE_MILESTONES.THREE_STAR_5 === 5);
ok('【飛遍三條航線】world_3：標題、說明、徽章 badge_world_3', ach.world_3?.title === '飛遍三條航線' && ach.world_3.desc === '在 3 條不同航線各至少完成一班' && ach.world_3.icon === 'badge_world_3', ach.world_3 && { title: ach.world_3.title, desc: ach.world_3.desc });
ok('world_3：2 條不解鎖、3 條解鎖、重複航線只算一次',
  !ach.world_3.check(r0, sv(['tyo', 'sel'])) && ach.world_3.check(r0, sv(['tyo', 'sel', 'hkg'])) && !ach.world_3.check(r0, sv(['tyo', 'tyo', 'sel', 'sel'])));
ok('【飛遍五條航線】world：保留 id 與標題、徽章 badge_world_5，說明明確寫 5 條不同航線', ach.world?.title === '飛遍五條航線' && ach.world.desc === '在 5 條不同航線各至少完成一班' && ach.world.icon === 'badge_world_5', ach.world && ach.world.desc);
ok('world：原本 5 條仍解鎖；任 5 條不同航線解鎖；4 條（含重複）不解鎖',
  ach.world.check(r0, sv(['tyo', 'sel', 'bkk', 'par', 'nyc'])) && ach.world.check(r0, sv(['tyo', 'sel', 'hkg', 'bkk', 'par'])) &&
  !ach.world.check(r0, sv(['tyo', 'sel', 'hkg', 'bkk'])) && !ach.world.check(r0, sv(['tyo', 'sel', 'hkg', 'bkk', 'hkg'])));
ok('world_3 排在 world 前面（成就頁由少到多）', ACHIEVEMENTS.findIndex((a) => a.id === 'world_3') === ACHIEVEMENTS.findIndex((a) => a.id === 'world') - 1);
const tm = ach.transcontinental_master;
ok('【跨洲全制霸】保留 id、標題與徽章，說明明確寫 5 條不同航線', tm?.title === '跨洲全制霸' && tm.icon === 'badge_global_master' && tm.desc === '在 5 條不同航線拿過 3 星', tm && tm.desc);
ok('跨洲全制霸：原本 5 條全 3 星仍解鎖（沒玩香港也可以）', tm.check(r0, sv([], { tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 3 })));
ok('跨洲全制霸：任 5 條不同航線 3 星解鎖', tm.check(r0, sv([], { tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 3, nyc: 1 })) && tm.check(r0, sv([], { sel: 3, hkg: 3, bkk: 3, par: 3, nyc: 3 })));
ok('跨洲全制霸：只有 4 條 3 星不解鎖', !tm.check(r0, sv([], { tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 2, nyc: 2 })) && !tm.check(r0, sv([], {})));
ok('跨洲全制霸：6 條全 3 星當然也解鎖', tm.check(r0, sv([], { tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 3, nyc: 3 })));
ok('7 條階隨札幌上線補上：只有 world_7 與 transcontinental_master_7（細節見 tools/cts_route.test.ts）',
  JSON.stringify(ACHIEVEMENTS.filter((a) => /7|seven/.test(a.id) || /七條|7 條/.test(a.title + a.desc)).map((a) => a.id)) === '["world_7","transcontinental_master_7"]', ACHIEVEMENTS.map((a) => a.id));
ok('航線數成就說明文字不依航線清單產生（不含城市清單或「全部／所有航線」）',
  [ach.world_3, ach.world, tm, ach.world_7, ach.transcontinental_master_7].every((a) => !!a && !/全部|所有|每條航線|東京|首爾|香港|曼谷|札幌|巴黎|紐約/.test(a.desc)));
const progressSrc = readFileSync(resolve(process.cwd(), 'src/progress.ts'), 'utf8');
const wave1Src = readFileSync(resolve(process.cwd(), 'src/wave1.ts'), 'utf8');
ok('progress.ts／wave1.ts 不依 DESTS 判定航線數成就（無動態全部航線判定）',
  !/from '\.\/data'/.test(progressSrc) && !/from '\.\/data'/.test(wave1Src) && !/DESTS/.test(progressSrc + wave1Src) && !/ALL_ROUTE_IDS|hasAllRoutesThreeStars/.test(progressSrc + wave1Src));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
