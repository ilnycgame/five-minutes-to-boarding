// Issue #40：延長登機（純規則）
import { OVERTIME, scenePending, enRoute, needOvertime, startOvertime, overtimeStep, canArriveNow, overtimeSec } from '../src/overtime';
import { classifyContacted, emptySceneAction, FINAL_CALL } from '../src/finalCall';
import { delayPenalty, NO_SHOW } from '../src/noShow';
import { DESTS } from '../src/data';
let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`); if (!cond) fail++; };
const RPG = 0.6, TOTAL = 180;
const P = (o: Record<string, unknown>) => ({ state: 'queue', boarded: false, status: 'pending', origIssue: null, validDenial: false, ...o });
const L = (o: Record<string, unknown>) => ({ id: 1, name: 'x', state: 'waiting', spawnAt: 999, contacted: false, origIssue: null, validDenial: false, ...o });

ok('上限 30 實際秒（Iris 2026-12-15）', OVERTIME.MAX_SEC === 30);
ok('Issue #45＋設計檢查方案 A＋香港 3:40＋札幌 4:00：各航線 Lv.0 倒數（東京 3:00／首爾 3:40／香港 3:40／曼谷 3:45／札幌 4:00／巴黎 4:45／紐約 5:15）', DESTS.find((d) => d.id === 'nyc')!.flightSec === 315 && DESTS.filter((d) => d.id !== 'nyc').map((d) => d.flightSec).join() === '180,220,220,225,240,285', DESTS.map((d) => [d.id, d.flightSec]));

// 場內待處理
const scene = [P({ state: 'queue' }), P({ state: 'counter' }), P({ state: 'waiting', returnAt: 10 }), P({ state: 'waiting', denyAt: 10 }), P({ state: 'waiting' }),
  P({ state: 'boarding', boarded: true }), P({ state: 'queue', status: 'denied' }), P({ state: 'queue', validDenial: true }), P({ state: 'queue', origIssue: 'wrongGate' })];
ok('場內待處理：排隊、櫃檯、候機區（會回到櫃檯或待確認證件）', scenePending(scene).length === 4, scenePending(scene));

// 進入延長登機的條件
ok('有人在排隊 → 延長登機', needOvertime([P({})], [], TOTAL));
ok('場內清空、沒人在路上 → 直接停止登機', !needOvertime([P({ state: 'boarding', boarded: true })], [L({})], TOTAL));
ok('場內清空、已聯繫的旅客會在上限前趕到 → 延長登機等他', needOvertime([], [L({ contacted: true, spawnAt: TOTAL + 20 })], TOTAL));
ok('已聯繫但上限後才到 → 不等', !needOvertime([], [L({ contacted: true, spawnAt: TOTAL + 31 })], TOTAL));
ok('聯絡不上的旅客不會讓延長登機開始', !needOvertime([], [L({ contacted: false, spawnAt: TOTAL + 5 })], TOTAL));

// 延長登機的每一幀
const ot = startOvertime(TOTAL);
ok('延長登機：開始＝停止登機時間、上限＝＋30 秒', ot.start === TOTAL && ot.cap === TOTAL + 30);
ok('還有人在排隊 → 繼續', overtimeStep({ t: TOTAL + 5, ot, pax: [P({})], late: [] }) === 'continue');
ok('在場旅客都處理完、沒人在路上 → 結束（done）', overtimeStep({ t: TOTAL + 5, ot, pax: [P({ state: 'boarding', boarded: true })], late: [L({})] }) === 'done');
ok('還有已聯繫的旅客會在上限前到 → 繼續等', overtimeStep({ t: TOTAL + 5, ot, pax: [], late: [L({ contacted: true, spawnAt: TOTAL + 12 })] }) === 'continue');
ok('到 30 秒上限 → 結束（cap），即使還有人', overtimeStep({ t: TOTAL + 30, ot, pax: [P({})], late: [] }) === 'cap');
ok('延長登機秒數：不超過上限', overtimeSec(TOTAL + 12, ot) === 12 && overtimeSec(TOTAL + 45, ot) === 30 && overtimeSec(TOTAL, null) === 0);

// 遲到旅客能不能走到登機門
const cut = TOTAL - FINAL_CALL.ARRIVE_CUTOFF * RPG;
ok('停止登機前 6 秒之前：照原本時間抵達（不論是否聯繫上）', canArriveNow(L({ spawnAt: 100 }), cut - 1, TOTAL, RPG, null));
ok('最後 6 秒：聯絡不上的旅客不會出現', !canArriveNow(L({ spawnAt: cut }), cut + 1, TOTAL, RPG, null));
ok('最後 6 秒：已聯繫的旅客照常抵達', canArriveNow(L({ spawnAt: cut, contacted: true }), cut + 1, TOTAL, RPG, null));
ok('延長登機中：已聯繫的旅客趕到可以登機', canArriveNow(L({ spawnAt: TOTAL + 10, contacted: true }), TOTAL + 10, TOTAL, RPG, ot));
ok('延長登機中：聯絡不上的旅客不會出現（之後拉行李）', !canArriveNow(L({ spawnAt: TOTAL + 10 }), TOTAL + 10, TOTAL, RPG, ot));
ok('延長登機上限後：誰都不會再出現', !canArriveNow(L({ spawnAt: TOTAL + 10, contacted: true }), TOTAL + 30, TOTAL, RPG, ot));

// 廣播結果分類與場內清空時的判斷
const cc = classifyContacted([L({ id: 1, spawnAt: TOTAL + 10 }), L({ id: 2, spawnAt: TOTAL + 40 })], TOTAL, RPG, OVERTIME.MAX_SEC);
ok('廣播：延長登機上限前會到的算「正在趕來」，之後才到的算趕不上', cc.onTheWay.length === 1 && cc.tooLate.length === 1, cc);
const cs = { t: 100, total: TOTAL, rpg: RPG, finalCalled: true, ended: false, busy: false, manualCalls: 2, lastManualAt: 90, overtimeSec: OVERTIME.MAX_SEC };
ok('場內清空、已聯繫的旅客會在延長登機期間到 → 等（不提早結束）', emptySceneAction({ ...cs, late: [L({ contacted: true, spawnAt: TOTAL + 10 })] }) === 'wait');
ok('場內清空、只剩聯絡不上且廣播已用完 → 結束', emptySceneAction({ ...cs, late: [L({ spawnAt: TOTAL + 10 })] }) === 'end');

// 延誤扣分
ok('延誤扣分（進入延長登機）：前 5 秒不扣、之後每秒 4 分（Iris 2026-12-28 放寬準時關門後，延長登機不變）', delayPenalty(5, true).penalty === 0 && delayPenalty(15, true).penalty === 40 && NO_SHOW.OVERTIME_DELAY_GRACE_S === 5 && NO_SHOW.DELAY_PENALTY_PER_S === 4);
ok('延誤扣分上限 250（30 秒延長＋卸行李最多約 75 秒）', delayPenalty(75, true).penalty === 250 && delayPenalty(500, true).penalty === 250);
ok('延長登機讓一位在場旅客登機（約 10 秒、−40 分）仍比拉掉划算（登機 +100～130）', delayPenalty(15, true).penalty - delayPenalty(5, true).penalty < 100);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
