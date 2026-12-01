// Final Call Phase 1 單元測試（Issue #5）：
// npx esbuild tools/final_call.test.ts --bundle --platform=node --loader:.png=empty | node
import { FINAL_CALL as FC, planLateArrival, canReannounce, applyReannounce, classifyContacted, etaSeconds, finalCallSummary, missingPassengers, emptySceneAction, canStopBoarding, type CallState, type LateLike } from '../src/finalCall';
import { REAL_PER_GAME_SEC, AUTO_FINAL_CALL as FCP } from '../src/timing';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

const RPG = REAL_PER_GAME_SEC, TOTAL = 210 * RPG; // 與遊戲相同：東京／首爾 3:30 遊戲時間＝126 真實秒
const gs = (sec: number) => sec * RPG;   // 遊戲秒 → 邏輯時鐘
// 可重現的亂數
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const late = (o: Partial<LateLike> = {}): LateLike => ({ id: 1, name: '王小明', state: 'waiting', spawnAt: TOTAL * 2, respondOnCall: 1, callTravel: 12, contacted: false, ...o });
const st = (o: Partial<CallState> = {}): CallState => ({ t: TOTAL * 0.75, total: TOTAL, rpg: RPG, finalCalled: true, ended: false, busy: false, manualCalls: 0, lastManualAt: null, late: [late()], ...o });

// ---- 固定條件（決定性） ----
const a = planLateArrival(TOTAL, seeded(42)), b = planLateArrival(TOTAL, seeded(42));
ok('同一個亂數種子得到相同的遲到條件（決定性）', JSON.stringify(a) === JSON.stringify(b), a);
let after70 = 0, never = 0; const resp = { 0: 0, 1: 0, 2: 0 } as Record<number, number>;
const r = seeded(7);
for (let i = 0; i < 2000; i++) { const p = planLateArrival(TOTAL, r); if (p.spawnAt > TOTAL * FCP) after70++; if (p.spawnAt >= TOTAL - gs(FC.ARRIVE_CUTOFF)) never++; resp[p.respondOnCall]++; if (p.callTravel < 10 || p.callTravel > 18) fail++; }
ok('自然抵達全部在自動 Final Call（60%）之後', after70 === 2000, after70 / 2000);
ok('約 1～3 成旅客不廣播就趕不上', never / 2000 > 0.1 && never / 2000 < 0.3, never / 2000);
ok('回應條件 1／2／不回應 都會出現', resp[0] > 0 && resp[1] > 0 && resp[2] > 0, resp);

// ---- 啟用條件 ----
ok('進入 Final Call 後、有待廣播旅客：可以廣播', canReannounce(st()).ok);
const reason = (s: CallState) => { const c = canReannounce(s); return c.ok ? 'ok' : c.reason; };
ok('尚未進入 Final Call：不能廣播', reason(st({ finalCalled: false, t: TOTAL * 0.5 })) === 'notFinal');
ok('沒有尚未抵達的旅客：不能廣播', reason(st({ late: [] })) === 'none');
ok('尚未抵達的旅客都已聯繫：不能廣播', reason(st({ late: [late({ contacted: true })] })) === 'none');
ok('剩餘不到 15 遊戲秒：不能廣播', reason(st({ t: TOTAL - gs(14.9) })) === 'time');
ok('剩餘剛好 15 遊戲秒：可以廣播', reason(st({ t: TOTAL - gs(15) })) === 'ok');
ok('暫停／教學／事件視窗／掃描中（busy）：不能廣播', reason(st({ busy: true })) === 'busy');
ok('已停止登機：不能廣播', reason(st({ ended: true })) === 'ended' && reason(st({ t: TOTAL })) === 'ended');
ok('已用完 2 次：不能廣播', reason(st({ manualCalls: 2 })) === 'limit');
const cd = canReannounce(st({ manualCalls: 1, lastManualAt: TOTAL * 0.75 - gs(5) }));
ok('冷卻中（距上次 5 秒）：不能廣播並顯示剩餘秒數', !cd.ok && cd.reason === 'cooldown' && cd.waitSec === 7, cd);
ok('冷卻 12 秒後可以再廣播', reason(st({ manualCalls: 1, lastManualAt: TOTAL * 0.75 - gs(12) })) === 'ok');

// ---- 廣播結果：固定條件、不重骰 ----
{
  const p1 = late({ id: 1, respondOnCall: 1, callTravel: 12 }), p2 = late({ id: 2, name: '李大華', respondOnCall: 2, callTravel: 10 }), p0 = late({ id: 3, name: '陳美美', respondOnCall: 0 });
  const s = st({ late: [p1, p2, p0] });
  const r1 = applyReannounce(s);
  ok('第 1 次：只有「第 1 次就回應」的旅客回應', r1.callNo === 1 && r1.contacted.map((p) => p.id).join() === '1' && r1.noResponse.length === 2, r1.callNo);
  ok('回應旅客改在「廣播結束＋趕路時間」抵達，不會瞬移', Math.abs(p1.spawnAt - (s.t + gs(FC.COST) + gs(12))) < 1e-9 && p1.contacted === true);
  ok('回應不會讓旅客直接登機或改變狀態', p1.state === 'waiting');
  const s2 = { ...s, manualCalls: 1, lastManualAt: s.t, t: s.t + gs(20) };
  const r2 = applyReannounce(s2);
  ok('第 2 次：「第 2 次才回應」的旅客回應；已聯繫的不重複處理', r2.callNo === 2 && r2.contacted.map((p) => p.id).join() === '2' && r2.noResponse.map((p) => p.id).join() === '3');
  ok('不會回應的旅客兩次都不回應（不重骰）', !p0.contacted && p0.spawnAt === TOTAL * 2);
}
{
  const early = late({ spawnAt: TOTAL * 0.78 });
  const s = st({ late: [early] });
  applyReannounce(s);
  ok('廣播不會讓原本較早抵達的旅客變晚', early.spawnAt === TOTAL * 0.78);
}
{
  const tl = late({ callTravel: 18 });
  const s = st({ t: TOTAL - gs(16), late: [tl] });
  const r3 = applyReannounce(s);
  const c3 = classifyContacted(r3.contacted, TOTAL, RPG);
  ok('回應但最終抵達時間超過停止登機：列為「恐怕趕不上」', c3.tooLate.length === 1 && c3.onTheWay.length === 0);
}
{
  // ChatGPT Review：回應較慢、但原定自然抵達較早 → 以實際最終抵達時間判斷，算「趕得上」
  const slowButEarly = late({ callTravel: 18, spawnAt: TOTAL - gs(10) });
  const s = st({ t: TOTAL - gs(16), late: [slowButEarly] });
  const r4 = applyReannounce(s);
  const c4 = classifyContacted(r4.contacted, TOTAL, RPG);
  ok('回應較慢但自然抵達較早：spawnAt 取較早的自然抵達', slowButEarly.spawnAt === TOTAL - gs(10));
  ok('回應較慢但自然抵達較早：分類為「正在趕來」而非「恐怕趕不上」', c4.onTheWay.length === 1 && c4.tooLate.length === 0);
}
{
  // ChatGPT Review：廣播的時間推進中，機長事件把停止登機提前 → 用新的時間重新判斷
  const p = late({ callTravel: 12 });
  const s = st({ t: TOTAL * 0.85, late: [p] }); // 廣播後約 119.1 抵達：原本截止 122.4 趕得上，提前 30 遊戲秒後截止 104.4 趕不上
  const r5 = applyReannounce(s);
  const before = classifyContacted(r5.contacted, TOTAL, RPG);
  const newTotal = TOTAL - gs(30);
  const after = classifyContacted(r5.contacted, newTotal, RPG);
  ok('機長事件提前停止登機前：判定趕得上', before.onTheWay.length === 1);
  ok('機長事件提前停止登機後：同一位旅客改判為趕不上', after.tooLate.length === 1, { spawn: p.spawnAt, cutoff: newTotal - gs(FC.ARRIVE_CUTOFF) });
}
{
  const p = late({ spawnAt: TOTAL * 0.8 + gs(13) });
  ok('預估抵達秒數（顯示用）', etaSeconds(p, TOTAL * 0.8, RPG) === 13 && etaSeconds(p, TOTAL, RPG) === 0);
}

// ---- 60% 邊界 ----
ok('剛好 60%（已觸發 Final Call）且有待廣播旅客：可以廣播', canReannounce(st({ t: TOTAL * FCP })).ok);
ok('無 Final Call、無遲到旅客：場內清空即結束', emptySceneAction(st({ finalCalled: false, t: TOTAL * 0.3, late: [] })) === 'end');

// ---- 名單與統計：不混算 ----
{
  const pax = [
    { state: 'queue' }, { state: 'counter' }, { state: 'waiting' },
    { state: 'done', boarded: true }, { state: 'leaving', status: 'denied' }, { state: 'leaving', validDenial: true },
    { state: 'leaving', origIssue: 'wrongGate', status: 'redirected' }, { state: 'queue', origIssue: 'wrongGate' },
  ];
  const lateList = [late({ id: 1 }), late({ id: 2, contacted: true }), late({ id: 3, origIssue: 'wrongGate' }), late({ id: 4, state: 'queue' })];
  const sum = finalCallSummary(pax, lateList);
  ok('場內待處理只算排隊／櫃檯／候機區的本班旅客', sum.queue === 2 && sum.waiting === 1 && sum.inScene === 3, sum);
  ok('尚未抵達只算 g.late 中尚未出現的本班旅客', sum.missing === 2 && sum.enRoute === 1, sum);
  ok('已抵達（已在場內）的旅客不會同時算作尚未抵達', missingPassengers(lateList).every((p) => p.state === 'waiting'));
}

// ---- 場內處理完、只剩尚未抵達 ----
ok('Final Call 前場內清空、仍有旅客未抵達：提早進入最後登機（不再瞬間出現）', emptySceneAction(st({ finalCalled: false, t: TOTAL * 0.4 })) === 'finalCall');
ok('Final Call 前場內清空、沒有未抵達旅客：正常提早結束，不強制廣播', emptySceneAction(st({ finalCalled: false, t: TOTAL * 0.4, late: [] })) === 'end');
ok('提早進入後（finalCalled＝true）不會再要求觸發一次', emptySceneAction(st({ t: TOTAL * 0.4 })) === 'wait');
ok('Final Call 前場內清空、未抵達者為非本航班：正常結束', emptySceneAction(st({ finalCalled: false, t: TOTAL * 0.4, late: [late({ origIssue: 'wrongGate' })] })) === 'end');
ok('沒有尚未抵達的旅客：結束登機', emptySceneAction(st({ late: [] })) === 'end');
ok('Final Call 後、還能廣播：等待玩家決定（不提前、不瞬移）', emptySceneAction(st()) === 'wait');
ok('已聯繫的旅客會在停止前抵達：等待抵達', emptySceneAction(st({ manualCalls: 2, late: [late({ contacted: true, spawnAt: TOTAL * 0.8 })] })) === 'wait');
ok('冷卻中但之後還能廣播：等待', emptySceneAction(st({ manualCalls: 1, lastManualAt: TOTAL * 0.75 - gs(3) })) === 'wait');
ok('不能再廣播、也沒人趕得上：提早結束，不讓玩家空等', emptySceneAction(st({ manualCalls: 2 })) === 'end');
ok('時間不足以廣播、沒人趕得上：提早結束', emptySceneAction(st({ t: TOTAL - gs(10) })) === 'end');

// ---- 停止登機按鈕 ----
ok('最後登機、場內清空、有旅客未抵達：可以停止登機', canStopBoarding(st(), true));
ok('場內還有旅客：不能停止登機', !canStopBoarding(st(), false));
ok('尚未進入最後登機：不能停止登機', !canStopBoarding(st({ finalCalled: false }), true));
ok('沒有尚未抵達的旅客：不顯示停止登機（會自動結束）', !canStopBoarding(st({ late: [] }), true));
ok('暫停／事件視窗中：不能停止登機', !canStopBoarding(st({ busy: true }), true));
ok('已停止登機：不能再停止', !canStopBoarding(st({ ended: true }), true) && !canStopBoarding(st({ t: TOTAL }), true));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
