// V6.5 未到旅客處理規則測試（Issue #15）：
// npx esbuild tools/noshow.test.ts --bundle --platform=node --loader:.png=empty | node
import {
  NO_SHOW, NO_SHOW_ROUTES, CLUES, isNoShowRoute, makeCheckedBags, makeClue, canDispatch, dispatchSearch, resolveSearch, searchEta,
  closeRows, canAct, requestOffload, tickOffload, allDone, rowDone, delayPenalty, crewIdle, crewLabel, type CrewTask, type GateClose,
} from '../src/noShow';
import { planLateArrival } from '../src/finalCall';
import { generateFlight } from '../src/engine';
import { DESTS } from '../src/data';
import { defaultSave } from '../src/save';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const RPG = 0.6;

// ---- 範圍與數值 ----
ok('首版只做紐約', JSON.stringify([...NO_SHOW_ROUTES]) === '["nyc"]' && isNoShowRoute('nyc') && !isNoShowRoute('par') && !isNoShowRoute('tyo'));
ok('數值：找人 40 遊戲秒、找到率 70%、卸載 5 秒（實際）', NO_SHOW.SEARCH_SEC === 40 && NO_SHOW.FOUND_RATE === 0.7 && NO_SHOW.OFFLOAD_MS === 5000);
ok('再廣播的回應率不變（55／25／20）', (() => { const c = [0, 0, 0]; for (let i = 0; i < 20000; i++) c[planLateArrival(100, Math.random).respondOnCall]++; const r1 = c[1] / 20000, r2 = c[2] / 20000, r0 = c[0] / 20000; return Math.abs(r1 - 0.55) < 0.02 && Math.abs(r2 - 0.25) < 0.02 && Math.abs(r0 - 0.2) < 0.02; })());

// ---- 托運行李 ----
ok('托運：0 件', makeCheckedBags(seq(0.1)).length === 0);
ok('托運：1 件、行李條格式 FM＋6 位數字', (() => { const b = makeCheckedBags(seq(0.5, 0.123456)); return b.length === 1 && /^FM \d{6}$/.test(b[0]); })());
ok('托運：2 件', makeCheckedBags(seq(0.9, 0.1, 0.2)).length === 2);
ok('托運件數分布約 35／45／20', (() => { const c = [0, 0, 0]; for (let i = 0; i < 20000; i++) c[makeCheckedBags().length]++; return Math.abs(c[0] / 2e4 - 0.35) < 0.02 && Math.abs(c[1] / 2e4 - 0.45) < 0.02 && Math.abs(c[2] / 2e4 - 0.2) < 0.02; })());
{
  let nycAll = true, otherNone = true, dup = 0;
  for (const d of DESTS) for (let i = 0; i < 200; i++) {
    const { pax, late } = generateFlight(d, { ...defaultSave(), xp: 99999 } as any, 4);
    const all = [...pax, ...late];
    if (d.id === 'nyc') nycAll = nycAll && all.every((p) => Array.isArray(p.checkedBags));
    else otherNone = otherNone && all.every((p) => p.checkedBags === undefined);
    if (late.length && pax.some((p) => p.name === late[0].name)) dup++;
  }
  ok('紐約每位旅客（含遲到旅客）都有托運資料', nycAll);
  ok('其他航線沒有托運資料（流程不變）', otherNone);
  ok('遲到旅客不會和排隊旅客同名（未登機名單才分得清楚）', dup === 0, dup);
}

// ---- 線索與派人 ----
const L = (o: object = {}) => ({ id: 7, name: '王小明', state: 'waiting', spawnAt: 999, contacted: false, ...o });
ok('線索：挑尚未聯繫上的未到旅客', makeClue([L({ id: 1, contacted: true }), L({ id: 2 })], seq(0, 0.5))?.paxId === 2);
ok('線索：都已聯繫上就沒有線索', makeClue([L({ contacted: true })]) === null && makeClue([]) === null);
ok('線索：找到與否在出現時就決定（70%）', makeClue([L()], seq(0, 0.69))!.found === true && makeClue([L()], seq(0, 0.7))!.found === false);
ok('線索文字都有地點', CLUES.length >= 3 && CLUES.every((c) => c.length > 6));
const clue = makeClue([L()], seq(0, 0.1))!;
const base = { clue, crew: { kind: 'idle' } as CrewTask, finalCalled: true, ended: false, busy: false, target: L() };
ok('可以派人：最後登機中、同事待命、旅客還沒聯繫上', canDispatch(base).ok);
ok('不能派：還沒最後登機', !canDispatch({ ...base, finalCalled: false }).ok);
ok('不能派：同事正在忙', (canDispatch({ ...base, crew: { kind: 'offload', paxId: 1, until: 9, bags: 1 } }) as any).reason === 'busy');
ok('不能派：旅客已聯繫上', (canDispatch({ ...base, target: L({ contacted: true }) }) as any).reason === 'contacted');
ok('不能派：旅客已到登機門', (canDispatch({ ...base, target: L({ state: 'queue' }) }) as any).reason === 'arrived');
ok('不能派：已停止登機', (canDispatch({ ...base, ended: true }) as any).reason === 'ended');
const d = dispatchSearch(clue, 100, RPG);
ok('派人：每班只能一次、同事約 40 遊戲秒後回報', d.clue.used && d.crew.kind === 'search' && Math.abs((d.crew as any).until - (100 + 40 * RPG)) < 1e-9);
ok('派過就不能再派', (canDispatch({ ...base, clue: d.clue }) as any).reason === 'used');
ok('派人中：顯示剩餘秒數', searchEta(d.crew, 100 + 10 * RPG, RPG) === 30 && !crewIdle(d.crew) && crewLabel(d.crew, '王小明').includes('王小明'));
{
  const late = [L()];
  ok('時間還沒到：沒有回報', resolveSearch(d.crew, d.clue, late, 100 + 39 * RPG) === null);
  const r = resolveSearch(d.crew, d.clue, late, 100 + 40 * RPG)!;
  ok('找到：旅客改成現在抵達、標記已聯繫，同事回到待命', r.clue.result === 'found' && late[0].contacted && late[0].spawnAt === 100 + 40 * RPG && crewIdle(r.crew));
  ok('找到不等於登機（只改抵達時間，要照常掃證）', !(late[0] as any).boarded && late[0].state === 'waiting');
  const late2 = [L({ spawnAt: 120 })];
  resolveSearch(d.crew, d.clue, late2, 100 + 40 * RPG);
  ok('找到時不會比原本自然抵達更晚', late2[0].spawnAt === 120);
  const nf = dispatchSearch({ ...clue, found: false }, 100, RPG);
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
let s = requestOffload(gc, crew, 9, 1000); gc = s.close; crew = s.crew;
ok('派卸載：同事待命就馬上去卸，5 秒後回報', !s.queued && gc.rows[0].status === 'offloading' && crew.kind === 'offload' && (crew as any).until === 6000 && (crew as any).bags === 2);
s = requestOffload(gc, crew, 2, 1500); gc = s.close; crew = s.crew;
ok('同事正在卸別人的行李：排隊，不必等著再按', s.queued && gc.rows[2].status === 'queued' && (crew as any).paxId === 9);
ok('已處理過的旅客不能再派', (canAct(gc.rows[0], 'offload') as any).reason === 'done');
ok('卸載回報前：不能算完成（不能結算）', tickOffload(gc, crew, 5999) === null && !allDone(gc));
let t = tickOffload(gc, crew, 6000)!; gc = t.close; crew = t.crew;
ok('回報：行李已卸下＝完成拉客；排隊的下一位自動接著卸', t.reported?.paxId === 9 && gc.rows[0].status === 'offloaded' && rowDone(gc.rows[0]) && gc.rows[2].status === 'offloading' && (crew as any).paxId === 2 && (crew as any).until === 11000);
gc = { ...gc, rows: gc.rows.map((r) => (r.paxId === 1 ? { ...r, status: 'pulled' } : r)) };
ok('還有人在卸載：仍不能結算', !allDone(gc));
t = tickOffload(gc, crew, 11000)!; gc = t.close; crew = t.crew;
ok('全部處理完：可以結算，同事回到待命', allDone(gc) && crewIdle(crew) && !t.next);

// ---- 延誤扣分 ----
ok('寬限 5 秒內不扣分', delayPenalty(0).penalty === 0 && delayPenalty(5).penalty === 0);
ok('超過寬限每秒扣 4 分', delayPenalty(10).penalty === 20 && delayPenalty(15.5).penalty === 42);
ok('延誤扣分有上限 150', delayPenalty(500).penalty === 150 && NO_SHOW.DELAY_PENALTY_MAX === 150);
ok('延誤秒數保留一位小數', delayPenalty(12.345).delaySec === 12.3);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
