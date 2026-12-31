// 機長事件（captain：機長提早關門，停止登機提前 30 秒）解鎖職級單元測試（Iris 2026-12-31 核准由 Lv.3 提前到 Lv.2）：
// npx esbuild tools/captain_rank.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty --outfile=/tmp/captain_rank.cjs && node /tmp/captain_rank.cjs
import { DESTS, EVENTS, RANKS, rankOf } from '../src/data';
import { RANK_EVENTS, RANK_REWARDS, eventsUnlocked } from '../src/progress';
import type { GlobalEventId } from '../src/types';

let fail = 0;
const ok = (name: string, cond: boolean, info: unknown = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? ' ' + JSON.stringify(info) : ''));
  if (!cond) fail++;
};

// 1. RANK_EVENTS：captain 移到 Lv.2，gateChange 仍在 Lv.3
ok('RANK_EVENTS 共 5 級', RANK_EVENTS.length === 5, RANK_EVENTS.length);
ok('RANK_EVENTS[2]（資深地勤服務員）為 passport、wheelchair、captain', JSON.stringify(RANK_EVENTS[2]) === '["passport","wheelchair","captain"]', RANK_EVENTS[2]);
ok('RANK_EVENTS[3]（登機門督導）只剩 gateChange', JSON.stringify(RANK_EVENTS[3]) === '["gateChange"]', RANK_EVENTS[3]);
ok('captain 在 RANK_EVENTS 只出現一次', RANK_EVENTS.flat().filter((e) => e === 'captain').length === 1);
ok('gateChange 在 RANK_EVENTS 只出現一次', RANK_EVENTS.flat().filter((e) => e === 'gateChange').length === 1);

// 2. eventsUnlocked：captain Lv.0、Lv.1 未解鎖；Lv.2、Lv.3（以及 Lv.4）已解鎖
ok('Lv.0 未解鎖 captain', !eventsUnlocked(0).has('captain'));
ok('Lv.1 未解鎖 captain', !eventsUnlocked(1).has('captain'));
ok('Lv.2 已解鎖 captain', eventsUnlocked(2).has('captain'));
ok('Lv.3 已解鎖 captain', eventsUnlocked(3).has('captain'));
ok('Lv.4 已解鎖 captain', eventsUnlocked(4).has('captain'));
// gateChange 不變：仍在 Lv.3 才解鎖
ok('Lv.0～Lv.2 未解鎖 gateChange', [0, 1, 2].every((r) => !eventsUnlocked(r).has('gateChange')));
ok('Lv.3、Lv.4 已解鎖 gateChange', eventsUnlocked(3).has('gateChange') && eventsUnlocked(4).has('gateChange'));
// 其他事件的解鎖職級不變
ok('passport、wheelchair 仍在 Lv.2 解鎖', !eventsUnlocked(1).has('passport') && !eventsUnlocked(1).has('wheelchair') && eventsUnlocked(2).has('passport') && eventsUnlocked(2).has('wheelchair'));
ok('Lv.0～Lv.4 累計解鎖事件數 6／10／13／14／14（Lv.2 由 12 種變 13 種，其他不變）', [0, 1, 2, 3, 4].map((r) => eventsUnlocked(r).size).join('/') === '6/10/13/14/14', [0, 1, 2, 3, 4].map((r) => eventsUnlocked(r).size));
ok('所有 EVENTS 都在某一級解鎖', Object.keys(EVENTS).every((id) => RANK_EVENTS.flat().includes(id as never)));

// 3. 依經驗值換算的職級邊界（資深地勤服務員 700、登機門督導 1500）
ok('職級門檻：700 經驗為 Lv.2、1500 為 Lv.3', RANKS[2].xp === 700 && RANKS[3].xp === 1500 && rankOf(699) === 1 && rankOf(700) === 2 && rankOf(1499) === 2 && rankOf(1500) === 3);
ok('經驗 699（Lv.1）未解鎖 captain、700（Lv.2）已解鎖', !eventsUnlocked(rankOf(699)).has('captain') && eventsUnlocked(rankOf(700)).has('captain'));

// 4. 各航線實際可能出現的航班事件（同 Game.tsx：dest.globals 依 eventsUnlocked(rank) 過濾）
const flightGlobals = (destId: string, rank: number): GlobalEventId[] => {
  const d = DESTS.find((x) => x.id === destId)!;
  const u = eventsUnlocked(rank);
  return d.globals.filter((g) => u.has(g));
};
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));
ok('只有巴黎、紐約的航班事件含 captain', DESTS.filter((d) => d.globals.includes('captain')).map((d) => d.id).join(',') === 'par,nyc');
ok('巴黎 minRank 2、紐約 minRank 3（不變）', byId.par.minRank === 2 && byId.nyc.minRank === 3);
ok('巴黎 Lv.2：可能出現機長事件，不會出現改登機門', JSON.stringify(flightGlobals('par', 2)) === '["captain"]', flightGlobals('par', 2));
ok('巴黎 Lv.3：改登機門與機長事件都可能出現（不變）', JSON.stringify(flightGlobals('par', 3)) === '["gateChange","captain"]', flightGlobals('par', 3));
ok('紐約 Lv.3：改登機門與機長事件都可能出現（不變）', JSON.stringify(flightGlobals('nyc', 3)) === '["gateChange","captain"]', flightGlobals('nyc', 3));
ok('東京、首爾、香港、曼谷、札幌在任何職級都不會出現機長事件', ['tyo', 'sel', 'hkg', 'bkk', 'cts'].every((id) => [0, 1, 2, 3, 4].every((r) => !flightGlobals(id, r).includes('captain'))));
ok('東京、首爾、香港、曼谷、札幌 Lv.2 沒有任何航班事件（改登機門仍要 Lv.3）', ['tyo', 'sel', 'hkg', 'bkk', 'cts'].every((id) => flightGlobals(id, 2).length === 0));
ok('巴黎選航班說明本來就寫「可能接獲停止登機時間提前 30 秒」', (byId.par.challenge || '').includes('停止登機時間提前 30 秒'));

// 5. RANK_REWARDS：升職獎勵文字跟著移動
const capTitle = EVENTS.captain.title;
ok('機長事件標題為「停止登機時間調整」', capTitle === '停止登機時間調整', capTitle);
ok('RANK_REWARDS[2]（巴黎）事件含「停止登機時間調整」', RANK_REWARDS[2].events.includes(capTitle), RANK_REWARDS[2].events);
ok('RANK_REWARDS[3]（紐約）事件不再含「停止登機時間調整」，仍含「航班臨時更換登機門」', !RANK_REWARDS[3].events.includes(capTitle) && RANK_REWARDS[3].events.includes(EVENTS.gateChange.title), RANK_REWARDS[3].events);
ok('「停止登機時間調整」在 RANK_REWARDS 只出現一次', RANK_REWARDS.flatMap((r) => r.events).filter((e) => e === capTitle).length === 1);
ok('RANK_REWARDS[2] 事件順序：護照、特殊登機協助、停止登機時間調整', JSON.stringify(RANK_REWARDS[2].events) === JSON.stringify([EVENTS.passport.title, '需要特殊登機協助', capTitle]), RANK_REWARDS[2].events);
// 選航班（FlightSelect →「航線細節」.sd-events）「目前職級會遇到的事件」= RANK_REWARDS.slice(0, r + 1).flatMap(events)
// （我的地勤 → 升職獎勵是逐級列出 RANK_REWARDS[i]，已由上面的 RANK_REWARDS[2]／[3] 檢查涵蓋）
const seen = (r: number) => RANK_REWARDS.slice(0, r + 1).flatMap((x) => x.events);
ok('選航班「目前職級會遇到的事件」：Lv.1 不列出停止登機時間調整', !seen(1).includes(capTitle));
ok('選航班「目前職級會遇到的事件」：Lv.2 起列出停止登機時間調整', seen(2).includes(capTitle) && seen(3).includes(capTitle));
// 其他獎勵內容不變
ok('RANK_REWARDS 航線、場景、功能不變', JSON.stringify(RANK_REWARDS.map((r) => [r.routes, r.scenes, r.features.length])) === JSON.stringify([[['東京', '首爾'], ['晴空白天航廈'], 1], [['香港', '曼谷', '札幌'], ['黃昏航廈（免費解鎖）'], 2], [['巴黎'], ['夜間航廈（免費解鎖）'], 2], [['紐約'], [], 2], [[], [], 2]]));

if (fail) { console.log(`${fail} FAILED`); process.exit(1); }
console.log('ALL PASSED');
