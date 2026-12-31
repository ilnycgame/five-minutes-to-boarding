// 札幌 CTS 成就【冬旅收運達人】（cts_carry，第二批新航線 札幌 PR 3）單元測試：
// npx esbuild tools/cts_carry_achievement.test.ts --bundle --platform=node --format=esm --loader:.png=empty --loader:.webp=empty --outfile=tools/.cts_carry_achievement.test.mjs && node tools/.cts_carry_achievement.test.mjs; rm -f tools/.cts_carry_achievement.test.mjs
// 對照 cts-spec.md（Iris 2026-12-29 待決事項 3 採 A）：
// - 第 126～128 行：札幌單場成功處理 ≥ 3 次（bigBag／dutyFree／winterCarry）＋延誤無扣分＋零違規才給；不要求沒進延長登機。
// - 第 127 行：「成功處理」與 bagDutyHandled 同一套判定（不是 stay、不是 bad／violation）；被退回後再妥善處理那一次算數。
// - 第 89 行：直接放行不計入；今日故事判定維持「曾被直接放行即處理不當」。
// - 第 129 行：徽章先沿用星星；12/31 札幌美術到位後改用專屬徽章 badge_cts_carry。
// - 第 250 行：2 次、延誤扣分、違規、其他航線都不給；直接放行不計入。
import { readFileSync } from 'node:fs';
import { DESTS, EVENTS } from '../src/data';
import { ACHIEVEMENTS, achievementIcon } from '../src/progress';
import { defaultSave, migrateSave, loadSave, writeSave } from '../src/save';
import { isBagDutyEvent } from '../src/wave1';
import { WINTER_CARRY, WINTER_ACH, winterAchDone, isCtsCarryEvent, isCtsCarryHandled, applyWinterBounce, isWinterPassed } from '../src/winterCarry';
import { delayPenalty } from '../src/noShow';
import type { EventOption, FlightResult, Pax, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const opts = (ev: keyof typeof EVENTS): EventOption[] => EVENTS[ev].options(undefined);
const src = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));

const baseResult = (over: Partial<FlightResult>): FlightResult => ({
  dest: byId.cts, faces: [], score: 1000, boarded: 14, referred: 0, boardable: 14, denied: 0, redirected: 0,
  waitingLeft: 0, total: 14, correct: 10, decisions: 10, sat: 90, eventsGood: 3, eventsTotal: 3, violations: 0,
  stars: 3, coins: 100, xp: 100, early: false, timeLeft: 20, log: [], validDenied: 0, playerDenied: 0,
  talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false,
  ...over,
});
/** 札幌、成功處理 3 次、延誤無扣分、零違規（應解鎖） */
const done = (over: Partial<FlightResult> = {}) => baseResult({ ctsCarryHandled: 3, delayPenalty: 0, violations: 0, ...over });
const ach = ACHIEVEMENTS.find((a) => a.id === 'cts_carry')!;
const s0 = defaultSave();

// ---- 1. 成就定義 ----
ok('ACHIEVEMENTS 有 cts_carry', !!ach);
ok('標題【冬旅收運達人】', ach?.title === '冬旅收運達人' && WINTER_ACH.title === '冬旅收運達人');
ok('說明提到札幌、3 次、順利關艙條件', /札幌/.test(ach.desc) && /3 次/.test(ach.desc) && /延誤沒有扣分/.test(ach.desc) && /零違規/.test(ach.desc), ach.desc);
ok('徽章 badge_cts_carry（12/31 札幌美術，取代第 129 行暫用的星星）', ach.icon === 'badge_cts_carry' && achievementIcon(ach) === 'badge_cts_carry');
ok('門檻 3 次', WINTER_ACH.MIN_HANDLED === 3);
ok('成就 id 不重複', new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length);
const idx = (id: string) => ACHIEVEMENTS.findIndex((a) => a.id === id);
ok('不打斷既有順序：hkg_transfer 仍在 transcontinental_master 正前方', idx('hkg_transfer') === idx('transcontinental_master') - 1);

// ---- 2. 第 250 行：3 次＋延誤無扣分＋零違規才給 ----
ok('札幌、3 次、delayPenalty 0、零違規 → 給', ach.check(done(), s0) && winterAchDone(done()));
ok('4 次、5 次也給', ach.check(done({ ctsCarryHandled: 4 }), s0) && ach.check(done({ ctsCarryHandled: 5 }), s0));
ok('delayPenalty 欄位不存在（沒有關艙延誤）視為 0 → 給', ach.check(done({ delayPenalty: undefined }), s0));
ok('2 次 → 不給', !ach.check(done({ ctsCarryHandled: 2 }), s0));
ok('0 次／欄位不存在（舊結果）→ 不給', !ach.check(done({ ctsCarryHandled: 0 }), s0) && !ach.check(done({ ctsCarryHandled: undefined }), s0));
ok('延誤扣分（delayPenalty 4）→ 不給', !ach.check(done({ delayPenalty: 4, closeDelay: 11 }), s0));
ok('延誤扣分很多（250）→ 不給', !ach.check(done({ delayPenalty: 250 }), s0));
ok('違規 1 次 → 不給', !ach.check(done({ violations: 1 }), s0));
ok('違規 2 次 → 不給', !ach.check(done({ violations: 2, ctsCarryHandled: 6 }), s0));
for (const d of DESTS.filter((x) => x.id !== 'cts')) ok(`其他航線（${d.id}）即使統計 ≥ 3、無扣分、零違規 → 不給`, !ach.check(done({ dest: d, ctsCarryHandled: 5 }), s0));
// 第 128 行：延誤在寬限內＝delayPenalty 為 0；不要求沒進延長登機
ok('第 128 行：進入過延長登機、延誤 5 秒內（delayPenalty 0）→ 給（不要求沒進延長登機）',
  delayPenalty(5, true).penalty === 0 && ach.check(done({ overtimeEntered: true, overtimeSec: 5, closeDelay: 5, delayPenalty: delayPenalty(5, true).penalty }), s0));
ok('第 128 行：沒進延長登機、關門後延誤 10 秒內（delayPenalty 0）→ 給',
  delayPenalty(10, false).penalty === 0 && ach.check(done({ closeDelay: 10, delayPenalty: delayPenalty(10, false).penalty }), s0));
ok('第 128 行：延長登機延誤 6 秒（超過 5 秒寬限、有扣分）→ 不給', delayPenalty(6, true).penalty > 0 && !ach.check(done({ overtimeEntered: true, overtimeSec: 6, delayPenalty: delayPenalty(6, true).penalty }), s0));
ok('不要求 3 星（星等不在規格條件內）', ach.check(done({ stars: 1 }), s0));
ok('不看今日故事（直接放行的冬旅新手故事不良，但其他 3 次成功 → 仍給）', ach.check(done({ stories: [{ id: WINTER_CARRY.ID, title: '冬旅新手', text: '…', good: false }] }), s0));

// ---- 3. 第 127 行：「成功處理」判定（與 bagDutyHandled 同一套） ----
ok('相關事件只有 bigBag、dutyFree、winterCarry', Object.keys(EVENTS).filter((e) => isCtsCarryEvent(e)).sort().join(',') === 'bigBag,dutyFree,winterCarry');
ok('bigBag／dutyFree 的相關事件判定與 isBagDutyEvent 一致', Object.keys(EVENTS).every((e) => e === 'winterCarry' || isCtsCarryEvent(e) === isBagDutyEvent(e)));
/** Game.tsx 的 bagDutyHandled 判定（outcome 是實際結果） */
const bagDuty = (ev: string, outcome: string, good: EventOption['good']) => isBagDutyEvent(ev) && outcome !== 'stay' && good !== 'bad' && good !== 'violation';
for (const ev of ['bigBag', 'dutyFree'] as const) {
  for (const o of opts(ev)) {
    const outs = o.outcome === 'repack' ? ['resolve', 'stay'] : [o.outcome];
    for (const out of outs) ok(`${ev}「${o.label}」(${out}/${o.good}) 與 bagDutyHandled 判定相同`, isCtsCarryHandled(ev, out, o.good) === bagDuty(ev, out, o.good));
  }
}
const wc = opts('winterCarry');
const best = wc.find((o) => o.good === 'best')!; const merge = wc.find((o) => o.good === 'ok')!; const pass = wc.find((o) => o.outcome === 'pass')!;
ok('冬旅新手：機邊托運（best）計入', isCtsCarryHandled('winterCarry', best.outcome, best.good));
ok('冬旅新手：合併（ok）計入', isCtsCarryHandled('winterCarry', merge.outcome, merge.good));
ok('第 89 行：冬旅新手直接放行（pass／bad）不計入', !isCtsCarryHandled('winterCarry', pass.outcome, pass.good));
ok('問題仍未解決（stay）不計入', !isCtsCarryHandled('bigBag', 'stay', 'ok'));
ok('違規不計入', !isCtsCarryHandled('bigBag', 'stay', 'violation') && !isCtsCarryHandled('dutyFree', 'resolve', 'violation'));
ok('其他事件（seatChange／scanFail／lostPass／dupSeat／late）不計入', ['seatChange', 'scanFail', 'lostPass', 'dupSeat', 'late'].every((e) => !isCtsCarryHandled(e, 'resolve', 'best')));

// ---- 4. 第 89、127 行：直接放行 → 被退回 → 再妥善處理（用與 Game.tsx 相同的判定與退回函式模擬一場） ----
{
  const mk = (id: number): Pax => ({ id, name: 'P' + id, state: 'queue', status: 'pending', boarded: false, sat: 80, patience: 90 } as unknown as Pax);
  const newbie = { ...mk(1), featured: WINTER_CARRY.ID, issue: 'winterCarry' } as Pax;
  const order = new Map<number, number>([[1, 0], [2, 1], [3, 2]]);
  let handled = 0;
  const choose = (p: Pax | null, ev: string, o: EventOption) => {
    if (isCtsCarryHandled(ev, o.outcome, o.good)) handled++;
    if (p && ev === 'winterCarry' && o.outcome === 'pass') p.winterPassed = true; // Game.tsx 同一行為
  };
  // 第一次：直接放行 → 不計入，旅客先算登機
  choose(newbie, 'winterCarry', pass); newbie.boarded = true; newbie.state = 'boarded' as Pax['state']; newbie.bounceAt = 10;
  ok('直接放行後 handled 仍為 0', handled === 0);
  const bounced = applyWinterBounce(newbie, { t: 12, ended: false, closed: false, order, pax: [newbie, mk(2), mk(3)] });
  ok('空橋口退回成功、事件卡重開', bounced && newbie.issue === 'winterCarry' && !newbie.boarded);
  // 被退回後再選機邊托運 → 這一次計入
  choose(newbie, 'winterCarry', best);
  ok('第 127 行：被退回後再妥善處理 → 計入 1 次', handled === 1);
  ok('第 89 行：今日故事仍記為處理不當（isWinterPassed 維持 true）', isWinterPassed(newbie));
  // 另兩件行李／免稅事件成功處理 → 共 3 次 → 順利關艙即給
  choose(null, 'bigBag', opts('bigBag').find((o) => o.good === 'best')!);
  choose(null, 'dutyFree', opts('dutyFree').find((o) => o.good === 'best')!);
  ok('合計 3 次', handled === 3);
  ok('被退回後妥善處理＋另 2 次＋順利關艙 → 給', ach.check(done({ ctsCarryHandled: handled }), s0));
  // 對照：只直接放行（退回後又直接放行）＋另 2 次 → 只有 2 次 → 不給
  let h2 = 0;
  for (const [ev, o] of [['winterCarry', pass], ['winterCarry', pass], ['bigBag', opts('bigBag')[0]], ['dutyFree', opts('dutyFree')[0]]] as const) if (isCtsCarryHandled(ev, o.outcome, o.good)) h2++;
  ok('直接放行兩次（被退回後又直接放行）＋另 2 次成功 → 2 次 → 不給', h2 === 2 && !ach.check(done({ ctsCarryHandled: h2 }), s0));
}

// ---- 5. Game.tsx 接線（統計只在札幌、用同一個判定、寫進結果） ----
{
  const g = src('src/screens/Game.tsx');
  ok('Game.tsx：兩處初始狀態 ctsCarryHandled: 0', (g.match(/ctsCarryHandled: 0,/g) || []).length === 2);
  ok('Game.tsx：只在札幌、用 isCtsCarryHandled(m.ev, outcome, opt.good) 累加（outcome 為實際結果，含重新整理行李失敗的 stay）',
    /m\.kind === 'pax' && dest\.id === WINTER_CARRY\.ROUTE && isCtsCarryHandled\(m\.ev, outcome, opt\.good\)\) g\.ctsCarryHandled\+\+/.test(g));
  ok('Game.tsx：累加在 bagDutyHandled 之後、違規計數之前（同一次選擇）', g.indexOf('g.bagDutyHandled++') < g.indexOf('g.ctsCarryHandled++') && g.indexOf('g.ctsCarryHandled++') < g.indexOf("if (opt.good === 'violation') { g.violations++"));
  ok('Game.tsx：結果寫入 ctsCarryHandled', /ctsCarryHandled: g\.ctsCarryHandled/.test(g));
  ok('Game.tsx：今日故事判定未改（!isWinterPassed(p)、winterPassed 只設不清）', /isTransferRushSnubbed\(p\) && !isWinterPassed\(p\)/.test(g) && (g.match(/winterPassed\s*=/g) || []).length === 1);
  ok('札幌權重維持提案權重（不改）', JSON.stringify(byId.cts.weights) === JSON.stringify({ bigBag: 4, dutyFree: 4, seatChange: 2, scanFail: 2, lostPass: 1, dupSeat: 1, late: 1 }));
}

// ---- 6. 存檔：寫入、讀回、不收回、舊存檔相容 ----
const unlock = (save: Save, r: FlightResult): Save => {
  const have = new Set(save.achievements || []);
  const newAch = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.check(r, save)).map((a) => a.id);
  return { ...save, achievements: [...have, ...newAch] };
};
{
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); }, removeItem: (k: string) => { delete store[k]; } };
  const old = migrateSave({ coins: 10, xp: 50, flights: 1, achievements: ['first'] });
  ok('舊存檔不會憑空多出 cts_carry', !old.achievements.includes('cts_carry'));
  ok('舊結果（沒有 ctsCarryHandled／delayPenalty）check 不報錯且不給', (() => { try { return !ach.check(baseResult({}), old); } catch { return false; } })());
  const after = unlock(old, done());
  ok('解鎖後寫入存檔', after.achievements.includes('cts_carry') && after.achievements.includes('first') && writeSave(after));
  const back = loadSave();
  ok('讀回後 cts_carry 仍在', back.achievements.includes('cts_carry'), back.achievements);
  const again = unlock(back, done({ ctsCarryHandled: 1, delayPenalty: 40, violations: 1 }));
  ok('已解鎖後再打不符合的班次 → 不收回、不重複', again.achievements.filter((x) => x === 'cts_carry').length === 1);
  ok('2 次的班次寫入存檔後沒有 cts_carry', !unlock(defaultSave(), done({ ctsCarryHandled: 2 })).achievements.includes('cts_carry'));
}

// ---- 7. 範圍：其他成就不受 ctsCarryHandled 影響 ----
ok('其他成就不因 ctsCarryHandled 改變判斷', ACHIEVEMENTS.filter((a) => a.id !== 'cts_carry').every((a) =>
  a.check(done({ ctsCarryHandled: 9 }), s0) === a.check(done({ ctsCarryHandled: undefined }), s0)));
ok('首爾血拚見證者條件不變（首爾 bagDutyHandled 3 給、2 不給）', (() => {
  const sh = ACHIEVEMENTS.find((a) => a.id === 'seoul_shopper')!;
  return sh.check(baseResult({ dest: byId.sel, bagDutyHandled: 3 }), s0) && !sh.check(baseResult({ dest: byId.sel, bagDutyHandled: 2 }), s0) && !sh.check(baseResult({ bagDutyHandled: 5 }), s0);
})());

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
if (fail) process.exit(1);
