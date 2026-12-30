// V6.5 未到旅客處理規則測試（Issue #15）：
// npx esbuild tools/noshow.test.ts --bundle --platform=node --loader:.png=empty | node
import {
  NO_SHOW, NO_SHOW_ROUTES, GATE_CHECK_ROUTES, isGateCheckRoute, UNREACHABLE_ROUTES, UNREACHABLE_CHANCE, rollUnreachable, CLUES, CLUE_SCENARIOS, SEARCH_METHODS, evaluateSearchMethod, searchFeedbackText, isNoShowRoute, makeCheckedBags, makeClue, canDispatch, dispatchSearch, resolveSearch, searchEta,
  closeRows, canAct, requestOffload, tickOffload, allDone, rowDone, delayPenalty, crewIdle, crewLabel, ackBag, bagProgress, shiftCrew,
  carryStroller, resolveCarry, crewEta, CREW_STATUS, STROLLER_CARRY_SEC, type CrewTask, type GateClose,
} from '../src/noShow';
import { readNoShowFixture, applyNoShowFixture, fixtureClue, FIXTURE_CLUE, FIXTURE_TAGS } from '../src/noShowFixture';
import { planLateArrival } from '../src/finalCall';
import { generateFlight } from '../src/engine';
import { DESTS } from '../src/data';
import { defaultSave } from '../src/save';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const RPG = 0.6;

// ---- 範圍與數值 ----
ok('協尋（看線索選方法）開放巴黎與紐約兩條長程線（Issue #5 Phase 2）', JSON.stringify([...NO_SHOW_ROUTES]) === '["par","nyc"]' && isNoShowRoute('par') && isNoShowRoute('nyc') && !isNoShowRoute('tyo') && !isNoShowRoute('sel') && !isNoShowRoute('hkg') && !isNoShowRoute('bkk'));
ok('關艙行李核對：所有航線（Issue #45）', DESTS.every((d) => isGateCheckRoute(d.id)) && GATE_CHECK_ROUTES.length === DESTS.length, GATE_CHECK_ROUTES);
ok('數值：選對 25 秒／85%、選錯 45 秒／45%、卸載 5 秒（實際）', NO_SHOW.OPTIMAL_SEARCH_SEC === 25 && NO_SHOW.OPTIMAL_FOUND_RATE === 0.85 && NO_SHOW.NON_OPTIMAL_SEARCH_SEC === 45 && NO_SHOW.NON_OPTIMAL_FOUND_RATE === 0.45 && NO_SHOW.OFFLOAD_MS === 5000);
ok('再廣播的回應率不變（55／25／20）', (() => { const c = [0, 0, 0]; for (let i = 0; i < 20000; i++) c[planLateArrival(100, Math.random).respondOnCall]++; const r1 = c[1] / 20000, r2 = c[2] / 20000, r0 = c[0] / 20000; return Math.abs(r1 - 0.55) < 0.02 && Math.abs(r2 - 0.25) < 0.02 && Math.abs(r0 - 0.2) < 0.02; })());

// ---- 托運行李 ----
ok('托運：0 件', makeCheckedBags(seq(0.1)).length === 0);
ok('托運：1 件、行李條格式 FM＋6 位數字', (() => { const b = makeCheckedBags(seq(0.5, 0.123456)); return b.length === 1 && /^FM \d{6}$/.test(b[0]); })());
ok('托運：2 件', makeCheckedBags(seq(0.9, 0.1, 0.2)).length === 2);
ok('托運件數分布約 35／45／20', (() => { const c = [0, 0, 0]; for (let i = 0; i < 20000; i++) c[makeCheckedBags().length]++; return Math.abs(c[0] / 2e4 - 0.35) < 0.02 && Math.abs(c[1] / 2e4 - 0.45) < 0.02 && Math.abs(c[2] / 2e4 - 0.2) < 0.02; })());
{
  let allBags = true, dup = 0;
  for (const d of DESTS) for (let i = 0; i < 200; i++) {
    const { pax, late } = generateFlight(d, { ...defaultSave(), xp: 99999 } as any, 4);
    const all = [...pax, ...late];
    allBags = allBags && all.every((p) => Array.isArray(p.checkedBags) && p.checkedBags.length <= 2);
    if (late.length && pax.some((p) => p.name === late[0].name)) dup++;
  }
  ok('每條航線每位旅客（含遲到旅客）都有托運資料（0～2 件，Issue #45）', allBags);
  ok('遲到旅客不會和排隊旅客同名（未登機名單才分得清楚）', dup === 0, dup);
}

// ---- 線索與派人 ----
const L = (o: object = {}) => ({ id: 7, name: '王小明', state: 'waiting', spawnAt: 999, contacted: false, ...o });
ok('線索：挑尚未聯繫上的未到旅客', makeClue([L({ id: 1, contacted: true }), L({ id: 2 })], seq(0, 0.5))?.paxId === 2);
ok('線索：都已聯繫上就沒有線索', makeClue([L({ contacted: true })]) === null && makeClue([]) === null);
ok('線索：findRoll 在出現時固定，選對 85%／選錯 45%（不重抽）', (() => {
  const cMid = makeClue([L()], seq(0, 0.6))!;
  const opt = evaluateSearchMethod(cMid, cMid.bestMethod);
  const wrongMethod = SEARCH_METHODS.find((m) => m.id !== cMid.bestMethod)!.id;
  const wrong = evaluateSearchMethod(cMid, wrongMethod);
  const cLow = makeClue([L()], seq(0, 0.3))!;
  const wrongHit = evaluateSearchMethod(cLow, wrongMethod);
  const cHigh = makeClue([L()], seq(0, 0.9))!;
  const optMiss = evaluateSearchMethod(cHigh, cHigh.bestMethod);
  return opt.matched && opt.found && opt.searchSec === 25 && !wrong.matched && !wrong.found && wrong.searchSec === 45 && wrongHit.found && !optMiss.found;
})());
ok('線索：絕不挑選 unreachable 旅客', makeClue([L({ id: 1, unreachable: true }), L({ id: 2 })], seq(0, 0.5))?.paxId === 2 && makeClue([L({ id: 1, unreachable: true })]) === null);
ok('4 種協尋調查方法都各自有對應線索情境', SEARCH_METHODS.length === 4 && SEARCH_METHODS.every((m) => CLUE_SCENARIOS.some((s) => s.bestMethod === m.id)));
ok('線索文字都有地點', CLUES.length >= 3 && CLUES.every((c) => c.length > 6));
const clue = makeClue([L()], seq(0, 0.1))!;
const base = { clue, crew: { kind: 'idle' } as CrewTask, finalCalled: true, ended: false, busy: false, target: L() };
ok('可以派人：最後登機中、同事待命、旅客還沒聯繫上', canDispatch(base).ok);
ok('不能派：還沒最後登機', !canDispatch({ ...base, finalCalled: false }).ok);
ok('不能派：同事正在忙', (canDispatch({ ...base, crew: { kind: 'offload', paxId: 1, until: 9, bags: 1, ackAt: [9] } }) as any).reason === 'busy');
ok('不能派：旅客已聯繫上', (canDispatch({ ...base, target: L({ contacted: true }) }) as any).reason === 'contacted');
ok('不能派：旅客已到登機門', (canDispatch({ ...base, target: L({ state: 'queue' }) }) as any).reason === 'arrived');
ok('不能派：已停止登機', (canDispatch({ ...base, ended: true }) as any).reason === 'ended');
const d = dispatchSearch(clue, 100, RPG);
ok('派人：每班只能一次、選對方法約 25 遊戲秒後回報', d.clue.used && d.crew.kind === 'search' && Math.abs((d.crew as any).until - (100 + 25 * RPG)) < 1e-9);
ok('派過就不能再派', (canDispatch({ ...base, clue: d.clue }) as any).reason === 'used');
ok('派人中：顯示剩餘秒數', searchEta(d.crew, 100 + 10 * RPG, RPG) === 15 && !crewIdle(d.crew) && crewLabel(d.crew, '王小明').includes('王小明'));
{
  const late = [L()];
  ok('選對方法：24 秒還沒回報，25 秒回報', resolveSearch(d.crew, d.clue, late, 100 + 24 * RPG) === null);
  const r = resolveSearch(d.crew, d.clue, late, 100 + 25 * RPG)!;
  ok('找到：旅客改成現在抵達、標記已聯繫，同事回到待命', r.clue.result === 'found' && late[0].contacted && late[0].spawnAt === 100 + 25 * RPG && crewIdle(r.crew));
  ok('找到不等於登機（只改抵達時間，要照常掃證）', !(late[0] as any).boarded && late[0].state === 'waiting');
  const late2 = [L({ spawnAt: 110 })];
  resolveSearch(d.crew, d.clue, late2, 100 + 25 * RPG);
  ok('找到時不會比原本自然抵達更晚', late2[0].spawnAt === 110);
  const wrongM = SEARCH_METHODS.find((m) => m.id !== clue.bestMethod)!.id;
  const dw = dispatchSearch({ ...clue, findRoll: 0.3 }, 100, RPG, wrongM);
  ok('選錯方法：44 秒還沒回報，45 秒回報（仍有機會找到）', resolveSearch(dw.crew, dw.clue, [L({ spawnAt: 999 })], 100 + 44 * RPG) === null && !!resolveSearch(dw.crew, dw.clue, [L({ spawnAt: 999 })], 100 + 45 * RPG)?.arrivedSoon);
  ok('回饋文案：區分對準線索／未對準但找到／沒找到', searchFeedbackText({ bestMethod: 'nearbyGate', method: 'nearbyGate', matched: true }, '林志明', true).includes('對準線索')
    && searchFeedbackText({ bestMethod: 'nearbyGate', method: 'supervisor', matched: false }, '林志明', true).includes('仍找到')
    && searchFeedbackText({ bestMethod: 'nearbyGate', method: 'supervisor', matched: false }, '林志明', false).includes('較適合'));
  const nf = dispatchSearch({ ...clue, findRoll: 0.99, found: false }, 100, RPG);
  const late3 = [L()];
  const r3 = resolveSearch(nf.crew, nf.clue, late3, 200)!;
  ok('沒找到：旅客維持原本的抵達排程、同事回到待命', r3.clue.result === 'notFound' && late3[0].spawnAt === 999 && !late3[0].contacted && crewIdle(r3.crew));
}

// ---- 關門後 ----
const P = (id: number, bags: string[], outcome = 'notBoarded') => ({ id, name: `旅客${id}`, seat: `${id}A`, checkedBags: bags, outcome });
const rows = closeRows([P(1, []), P(2, ['FM 000001']), P(3, [], 'boarded'), P(4, [], 'deniedDocs'), P(5, ['FM 1', 'FM 2'], 'otherFlight')], [{ id: 9, name: '遲到', seat: '9C', checkedBags: ['FM 000009', 'FM 000010'] }]);
ok('名單：未抵達＋在門口未登機；不含已登機、證件拒絕、非本航班', rows.map((r) => r.paxId).join() === '9,1,2' && rows[0].where === 'missing' && rows[1].where === 'atGate');
ok('名單：一開始都待處理、還沒查托運', rows.every((r) => r.status === 'open' && !r.checked));
const [r9, r1, r2] = rows;
ok('沒查托運：不能拉、不能卸', (canAct(r1, 'pull') as any).reason === 'unchecked' && (canAct(r9, 'offload') as any).reason === 'unchecked');
const c1 = { ...r1, checked: true }, c9 = { ...r9, checked: true }, c2 = { ...r2, checked: true };
ok('沒有托運：可以直接拉掉；派卸載會被擋下並說明', canAct(c1, 'pull').ok && (canAct(c1, 'offload') as any).reason === 'noBags');
ok('有托運：不能直接拉掉（要先卸行李）；可以派卸載', (canAct(c9, 'pull') as any).reason === 'hasBags' && canAct(c9, 'offload').ok);
let gc: GateClose = { at: 0, rows: [c9, c1, c2], early: false };
let crew: CrewTask = { kind: 'idle' };
ok('名單：每件行李一開始都是「待卸載」', c9.bagState.join() === 'pending,pending' && c1.bagState.length === 0);
let s = requestOffload(gc, crew, 9, 1000); gc = s.close; crew = s.crew;
ok('通知卸載：一次交出全部行李條，同事待命就馬上卸；每件都變「卸載中」', !s.queued && gc.rows[0].status === 'offloading' && gc.rows[0].bagState.join() === 'unloading,unloading' && crew.kind === 'offload' && (crew as any).until === 6000 && (crew as any).bags === 2);
ok('每件在 5 秒內各自回報（2 件＝2.5 秒、5 秒）', JSON.stringify((crew as any).ackAt) === '[3500,6000]');
ok('沒有托運的旅客不能派卸載（requestOffload 不動作）', requestOffload(gc, crew, 1, 1000).close === gc);
s = requestOffload(gc, crew, 2, 1500); gc = s.close; crew = s.crew;
ok('同事正在卸別人的行李：排隊，不必等著再按', s.queued && gc.rows[2].status === 'queued' && (crew as any).paxId === 9);
ok('已處理過的旅客不能再派', (canAct(gc.rows[0], 'offload') as any).reason === 'done');
ok('還沒到回報時間：沒有變化、不能結算', tickOffload(gc, crew, 3499) === null && !allDone(gc));
let t = tickOffload(gc, crew, 3500)!; gc = t.close; crew = t.crew;
ok('第 1 件回報：已卸載 1／2 件，旅客還沒完成（混合狀態）', t.acked.length === 1 && t.acked[0].idx === 0 && !t.reported && gc.rows[0].bagState.join() === 'done,unloading' && gc.rows[0].status === 'offloading' && !rowDone(gc.rows[0]) && (crew as any).paxId === 9);
ok('進度：已回報 1／3 件（含排隊中的旅客）', JSON.stringify(bagProgress(gc)) === '{"done":1,"total":3}');
ok('少一件回報就不能結算', !allDone({ ...gc, rows: gc.rows.map((r) => (r.paxId === 9 ? r : { ...r, status: 'pulled' })) }));
{
  const dup = ackBag(gc, 9, 0);
  ok('重複回報同一件（重複回呼）：沒有任何變化', !dup.changed && dup.close === gc);
  const bad = ackBag(gc, 9, 5);
  ok('不存在的行李編號：沒有變化', !bad.changed);
}
ok('同一時間再跑一次：不會重複回報', tickOffload(gc, crew, 3500) === null);
t = tickOffload(gc, crew, 6000)!; gc = t.close; crew = t.crew;
ok('最後一件回報：旅客完成拉客；排隊的下一位自動接著卸', t.reported?.paxId === 9 && gc.rows[0].status === 'offloaded' && rowDone(gc.rows[0]) && gc.rows[2].status === 'offloading' && gc.rows[2].bagState.join() === 'unloading' && (crew as any).paxId === 2 && (crew as any).until === 11000);
ok('已完成的旅客再收到回報：不會改變', !ackBag(gc, 9, 1).changed);
gc = { ...gc, rows: gc.rows.map((r) => (r.paxId === 1 ? { ...r, status: 'pulled' } : r)) };
ok('還有人在卸載：仍不能結算', !allDone(gc));
{
  const paused = shiftCrew(crew, 2000);
  ok('暫停：卸載回報時間一起往後延', (paused as any).until === 13000 && (paused as any).ackAt[0] === 13000 && shiftCrew({ kind: 'idle' }, 5).kind === 'idle');
}
t = tickOffload(gc, crew, 11000)!; gc = t.close; crew = t.crew;
ok('全部處理完：可以結算，同事回到待命', allDone(gc) && crewIdle(crew) && !t.next);
ok('全部完成後再跑：沒有變化（不會結算兩次）', tickOffload(gc, crew, 99999) === null);
ok('空名單不算完成（不會誤結算）', !allDone({ at: 0, rows: [], early: false }));

// ---- 機邊同事：忙碌原因分開寫；娃娃車交接後同事離開一段時間（紐約）----
ok('忙碌原因各自有文字', CREW_STATUS.idle === '可派遣' && CREW_STATUS.search === '協尋中' && CREW_STATUS.stroller === '交接娃娃車中' && CREW_STATUS.offload === '卸載中');
{
  const c = carryStroller(3, 100, RPG);
  ok('交接娃娃車：同事離開 STROLLER_CARRY_SEC 遊戲秒', c.kind === 'stroller' && Math.abs((c as any).until - (100 + STROLLER_CARRY_SEC * RPG)) < 1e-9 && crewEta(c, 100, RPG) === STROLLER_CARRY_SEC);
  ok('推娃娃車中：不能派人找', (canDispatch({ ...base, crew: c }) as any).reason === 'busy');
  ok('推完回來：回到待命', resolveCarry(c, 100 + STROLLER_CARRY_SEC * RPG - 0.01) === null && resolveCarry(c, 100 + STROLLER_CARRY_SEC * RPG)?.kind === 'idle' && resolveCarry({ kind: 'idle' }, 999) === null);
}

// ---- QA 固定情境（Issue #15 交接：同一時間、同一位旅客）----
ok('固定情境只在 ?qa=noshow 且巴黎或紐約時開啟', readNoShowFixture('nyc', '?qa=noshow') !== null && readNoShowFixture('par', '?qa=noshow') !== null && readNoShowFixture('tyo', '?qa=noshow') === null && readNoShowFixture('nyc', '?speed=3') === null);
ok('固定情境預設：同事閒置、2 件、找得到、再廣播不回應', JSON.stringify(readNoShowFixture('nyc', '?qa=noshow')) === '{"staff":"idle","bags":2,"find":true,"resp":0}');
ok('固定情境參數：staff=stroller bags=0 find=0 resp=2；不合法的值用預設', JSON.stringify(readNoShowFixture('nyc', '?qa=noshow&staff=stroller&bags=0&find=0&resp=2')) === '{"staff":"stroller","bags":0,"find":false,"resp":2}' && readNoShowFixture('nyc', '?qa=noshow&bags=9')!.bags === 2);
{
  const mk = () => {
    const { pax, late } = (() => { for (;;) { const f = generateFlight(DESTS.find((d) => d.id === 'nyc')!, { ...defaultSave(), xp: 99999 } as any, 4); if (f.late.length) return f; } })();
    return { t: 0, baseTotal: 100, rpg: RPG, pax, late: late.map((l) => ({ ...l, spawnAt: 80 })), globals: [{}], crew: { kind: 'idle' } as CrewTask, strollerTeach: true, served: new Set<number>(), log: [] as string[] };
  };
  const g1 = mk(), g2 = mk();
  applyNoShowFixture(g1 as any, readNoShowFixture('nyc', '?qa=noshow&bags=2')!);
  applyNoShowFixture(g2 as any, readNoShowFixture('nyc', '?qa=noshow&staff=stroller&bags=0&resp=1')!);
  ok('固定情境：同一個時間點（最後登機前 2 遊戲秒）', Math.abs(g1.t - (60 - 2 * RPG)) < 1e-9 && g1.t === g2.t);
  ok('固定情境：同一位未到旅客、不會自己走回來', g1.late.length === 1 && g1.late[0].name === g2.late[0].name && g1.late[0].spawnAt === 1e9 && g1.late[0].respondOnCall === 0 && g2.late[0].respondOnCall === 1);
  ok('固定情境：托運 2 件／0 件、行李條固定', g1.late[0].checkedBags!.join() === FIXTURE_TAGS.join() && g2.late[0].checkedBags!.length === 0);
  ok('固定情境：場內只留 2 位、沒有航班事件與娃娃車教學', g1.pax.filter((p) => !p.boarded && p.state !== 'done').length === 2 && g1.globals.length === 0 && !g1.strollerTeach);
  ok('固定情境：同事閒置／推娃娃車中', g1.crew.kind === 'idle' && g2.crew.kind === 'stroller' && crewEta(g2.crew, g2.t, RPG) === 32);
  ok('固定情境：線索文字與找不找得到固定', (() => { const c = fixtureClue(makeClue(g1.late as any, seq(0.9, 0.99))!, readNoShowFixture('nyc', '?qa=noshow&find=1')!); return c.text === FIXTURE_CLUE && c.found; })());
}

// ---- 延誤扣分 ----
ok('準時關門（沒進延長登機）：寬限 10 秒內不扣分（Iris 2026-12-28）', delayPenalty(0).penalty === 0 && delayPenalty(10).penalty === 0 && NO_SHOW.DELAY_GRACE_S === 10);
ok('準時關門：超過 10 秒寬限每秒扣 4 分', delayPenalty(15).penalty === 20 && delayPenalty(20.5).penalty === 42);
ok('進入延長登機：寬限維持 5 秒、每秒扣 4 分', delayPenalty(5, true).penalty === 0 && delayPenalty(10, true).penalty === 20 && delayPenalty(15.5, true).penalty === 42);
ok('延誤扣分有上限 250（Issue #40 由 150 提高）', delayPenalty(500).penalty === 250 && NO_SHOW.DELAY_PENALTY_MAX === 250);
ok('延誤秒數保留一位小數', delayPenalty(12.345).delaySec === 12.3);

// ---- Issue #45 方案 B：叫不來的未到旅客 ----
ok('叫不來的未到旅客：非協尋五條航線（東京／首爾／香港／曼谷／札幌）、機率 50%', JSON.stringify([...UNREACHABLE_ROUTES]) === '["tyo","sel","hkg","bkk","cts"]' && UNREACHABLE_CHANCE === 0.5);
ok('抽籤：< 0.5 出現、≥ 0.5 不出現；紐約、遲到旅客未解鎖時不出現',
  rollUnreachable('tyo', true, () => 0.49) && !rollUnreachable('tyo', true, () => 0.5) && !rollUnreachable('nyc', true, () => 0) && !rollUnreachable('par', false, () => 0));
{
  const N = 4000; const rate: Record<string, number> = {}; let badName = 0, badBags = 0, twoGhost = 0, lowRank = 0;
  for (const d of DESTS) {
    let n = 0;
    for (let i = 0; i < N; i++) {
      const { pax, late } = generateFlight(d, { ...defaultSave(), xp: 99999 } as any, 4);
      const gh = late.filter((p) => p.unreachable);
      if (gh.length > 1) twoGhost++;
      if (gh.length) {
        n++;
        const names = [...pax, ...late].map((p) => p.name);
        if (names.filter((x) => x === gh[0].name).length > 1) badName++; // 排隊旅客彼此同名是既有狀況，這裡只看叫不來的旅客
        if (!Array.isArray(gh[0].checkedBags) || gh[0].checkedBags.length < 1 || gh[0].checkedBags.length > 2 || gh[0].state !== 'waiting' || gh[0].issue) badBags++;
      }
    }
    rate[d.id] = n / N;
    for (let i = 0; i < 300; i++) if (generateFlight(d, { ...defaultSave(), xp: 0 } as any, 0).late.some((p) => p.unreachable)) lowRank++;
  }
  ok('非協尋航線（東京／首爾／香港／曼谷）約 50%（±3%）多 1 位叫不來的未到旅客；巴黎與紐約不會', ['tyo', 'sel', 'hkg', 'bkk'].every((k) => Math.abs(rate[k] - 0.5) < 0.03) && rate.par === 0 && rate.nyc === 0, rate);
  ok('每班最多 1 位、名字不和其他旅客重複（關艙名單分得清楚）、一定有 1～2 件托運、狀態是未抵達、沒有異常事件', twoGhost === 0 && badName === 0 && badBags === 0, { twoGhost, badName, badBags });
  ok('職級 0（遲到旅客尚未解鎖）不會出現', lowRank === 0, lowRank);
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
