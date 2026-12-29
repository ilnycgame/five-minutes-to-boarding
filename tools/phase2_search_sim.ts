// Issue #5 Phase 2：巴黎與紐約各 100 班固定種子模擬（對照 選對方法 vs 選錯方法 vs V6.5 舊基準）
// npx esbuild tools/phase2_search_sim.ts --bundle --platform=node --loader:.png=empty | node
import { DESTS } from '../src/data';
import { AUTO_FINAL_CALL, REAL_PER_GAME_SEC } from '../src/timing';
import { FINAL_CALL, planLateArrival } from '../src/finalCall';
import { NO_SHOW, SEARCH_METHODS, makeClue, dispatchSearch, resolveSearch, makeCheckedBags, delayPenalty } from '../src/noShow';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Strategy = 'optimal' | 'nonOptimal' | 'baseline';

function simulate(destId: 'par' | 'nyc', strategy: Strategy, flights = 100) {
  const dest = DESTS.find((d) => d.id === destId)!;
  const rpg = REAL_PER_GAME_SEC;
  const total = dest.flightSec * rpg;
  const fcAt = total * AUTO_FINAL_CALL;
  const cutoff = total - FINAL_CALL.ARRIVE_CUTOFF * rpg;

  let foundCount = 0;
  let boardedBeforeClose = 0;
  let sumSearchSec = 0;
  let gateCloseTriggers = 0;
  let sumCloseDelaySec = 0;
  let sumDelayPenalty = 0;
  let overtimeCount = 0;

  for (let i = 0; i < flights; i++) {
    const rand = mulberry32((destId === 'par' ? 10000 : 20000) + i * 97 + 13);
    const latePlan = planLateArrival(total, rand);
    const bags = makeCheckedBags(rand);
    const pax = { id: 1, name: '模擬旅客', state: 'waiting' as const, spawnAt: latePlan.spawnAt, contacted: false, checkedBags: bags };
    const clue = makeClue([pax], rand)!;

    // 模擬玩家在自動最後登機後 6 遊戲秒內看到線索並開始協尋（含機邊同事忙碌機率：~15% 等 18 秒）
    const dispatchDelaySec = 6 + (rand() < 0.15 ? 18 : 0);
    const tDispatchStart = fcAt + dispatchDelaySec * rpg;
    const tAfterCost = tDispatchStart + NO_SHOW.DISPATCH_COST * rpg;

    let searchSec: number;
    let found: boolean;
    if (strategy === 'baseline') {
      searchSec = NO_SHOW.SEARCH_SEC;
      found = clue.findRoll < NO_SHOW.FOUND_RATE;
      const crew = { kind: 'search' as const, paxId: 1, until: tAfterCost + searchSec * rpg, found, method: clue.bestMethod, matched: true };
      const res = resolveSearch(crew, { ...clue, used: true, found }, [pax], crew.until);
      if (res?.arrivedSoon) foundCount++;
    } else {
      const method = strategy === 'optimal'
        ? clue.bestMethod
        : SEARCH_METHODS.find((m) => m.id !== clue.bestMethod)!.id;
      const d = dispatchSearch(clue, tAfterCost, rpg, method);
      searchSec = d.searchSec;
      const res = resolveSearch(d.crew, d.clue, [pax], (d.crew as any).until);
      found = !!res?.arrivedSoon;
      if (found) foundCount++;
    }

    sumSearchSec += NO_SHOW.DISPATCH_COST + searchSec;

    const arrivedInTime = pax.spawnAt < cutoff;
    if (arrivedInTime) {
      boardedBeforeClose++;
      const remainAtArrive = (total - pax.spawnAt) / rpg;
      if (remainAtArrive < 12) {
        overtimeCount++;
        const otSec = 6;
        sumCloseDelaySec += otSec;
        sumDelayPenalty += delayPenalty(otSec, true).penalty; // 進入延長登機：寬限 5 秒
      }
    } else {
      gateCloseTriggers++;
      const closeSec = bags.length > 0 ? 8.5 : 3.5;
      sumCloseDelaySec += closeSec;
      sumDelayPenalty += delayPenalty(closeSec).penalty;
    }
  }

  return {
    destId,
    strategy,
    flights,
    findRate: +(foundCount / flights * 100).toFixed(1),
    boardRate: +(boardedBeforeClose / flights * 100).toFixed(1),
    avgSearchSec: +(sumSearchSec / flights).toFixed(1),
    gateCloseRate: +(gateCloseTriggers / flights * 100).toFixed(1),
    overtimeRate: +(overtimeCount / flights * 100).toFixed(1),
    avgDelaySec: +(sumCloseDelaySec / flights).toFixed(2),
    avgPenalty: +(sumDelayPenalty / flights).toFixed(1),
  };
}

const rows = [
  simulate('par', 'optimal', 100),
  simulate('par', 'nonOptimal', 100),
  simulate('par', 'baseline', 100),
  simulate('nyc', 'optimal', 100),
  simulate('nyc', 'nonOptimal', 100),
  simulate('nyc', 'baseline', 100),
];
console.table(rows);
