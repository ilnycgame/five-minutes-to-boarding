// V6.6 輪椅機邊交接規則測試（Issue #16）：
// npx esbuild tools/wheelchair.test.ts --bundle --platform=node --loader:.png=empty | node
import {
  readWheelchairFlag, WHEELCHAIR_BONUS, WHEELCHAIR_ACH, WHEELCHAIR_CARRY_SEC, wheelchairTeachPending, wheelchairSlot,
  canOpenWheelchair, chairPending, openWheelchair, tagChair, canTransfer, transfer, keepSheetAfterPush, canReceive, receive,
  wheelchairSteps, wheelchairHint, wheelchairCoach, wheelchairToast, saveAfterWheelchair, wheelchairCoins, pendingLine,
  rollWheelchairFlow, WHEELCHAIR_ROUTES, WHEELCHAIR_CHANCE,
} from '../src/wheelchair';
import { eventsUnlocked } from '../src/progress';
import { generateFlight, applyWheelchairFlow } from '../src/engine';
import { DESTS } from '../src/data';
import { defaultSave, migrateSave } from '../src/save';
import { ACHIEVEMENTS } from '../src/progress';
import { needsTalk } from '../src/talk';
import { CREW_STATUS, carryWheelchair, resolveCarry, crewEta, canDispatch, crewIdle } from '../src/noShow';
import { readNoShowFixture, applyNoShowFixture, FIXTURE_WC_NAME } from '../src/noShowFixture';
import type { FlightResult, Pax } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const S = (o: object = {}) => ({ ...defaultSave(), ...o }) as ReturnType<typeof defaultSave>;
const RPG = 0.6;

// ---- 觸發：只有測試網址參數 ----
ok('?wc=1 才開啟；沒有參數或其他值不開', readWheelchairFlag('?wc=1') && !readWheelchairFlag('') && !readWheelchairFlag('?wc=0') && !readWheelchairFlag('?speed=3'));
{
  let noFlow = 0;
  for (const d of DESTS) for (let i = 0; i < 200; i++) { const { pax } = generateFlight(d, S({ xp: 99999 }), 4); if (pax.some((p) => p.wcFlow)) noFlow++; }
  ok('generateFlight 本身不產生輪椅交接流程（自然出現改在開場另外抽，見下方 Issue #22）', noFlow === 0, noFlow);
}

// ---- 生成：一位輪椅旅客、排在後段、總人數不變 ----
for (const d of DESTS) {
  let bad = 0, lenBad = 0, early = 0, sprite = 0, issue = 0, talk = 0, clash = 0, group = 0;
  for (let i = 0; i < 300; i++) {
    const { pax } = generateFlight(d, S({ xp: 99999 }), 4);
    const n = pax.length;
    const wp = applyWheelchairFlow(d, pax);
    const wcs = pax.filter((p) => p.wcFlow);
    if (!wp || wcs.length !== 1) { bad++; continue; }
    if (pax.length !== n) lenBad++;
    const k = pax.indexOf(wp);
    if (k < Math.floor(n * 0.6) || k > n - 2) early++;
    if (wp.sprite !== 'v5_pax_accessibility') sprite++;
    if (wp.issue !== 'wheelchair' || wp.need) issue++;
    if (!needsTalk(wp)) talk++;
    if (pax.some((p, j) => p.stroller && j === k)) clash++;
    if (wp.group !== 0) group++;
  }
  ok(`${d.city}：每班剛好 1 位輪椅交接旅客`, bad === 0, bad);
  ok(`${d.city}：總人數不變`, lenBad === 0, lenBad);
  ok(`${d.city}：排在隊伍後段（60% 之後、不是最後一位）`, early === 0, early);
  ok(`${d.city}：造型是 v5 阿公與協助人員（素材只有這一組）`, sprite === 0, sprite);
  ok(`${d.city}：先對話再掃描、沒有其他協助需求、優先組`, issue === 0 && talk === 0 && group === 0, { issue, talk, group });
  ok(`${d.city}：不和娃娃車同一位`, clash === 0, clash);
}
ok('後段位置：避開娃娃車的位置', [...Array(200)].every(() => { const s = wheelchairSlot(12, [8, 9]); return s >= 7 && s <= 10 && s !== 8 && s !== 9; }));

// ---- 狀態機：缺一不可、不能跳步、連點不重複 ----
const pax = (o: Partial<Pax> = {}) => ({ wcFlow: true, scanned: true, issue: null, need: null, boarded: false, state: 'counter', ...o }) as Pax;
ok('掃描通過才能開啟；還有輪椅協助事件、已登機、不在櫃檯都不行',
  canOpenWheelchair(pax()) && !canOpenWheelchair(pax({ scanned: false })) && !canOpenWheelchair(pax({ issue: 'wheelchair' })) && !canOpenWheelchair(pax({ boarded: true })) && !canOpenWheelchair(pax({ state: 'queue' })) && !canOpenWheelchair(pax({ wcFlow: false })));
let st = openWheelchair(7, false);
ok('開啟：第 1 步貼行李條', st.stage === 'tag' && !st.tagged && !st.boarded && !st.chairDone);
ok('沒貼行李條：不能換乘', !canTransfer(st) && transfer(st) === st);
ok('沒貼行李條、沒推往空橋：不能交接輪椅', !canReceive(pax(), true));
st = tagChair(st);
ok('貼行李條 → 第 2 步換乘', st.stage === 'transfer' && st.tagged);
ok('重複點輪椅：不會再變', tagChair(st) === st);
st = transfer(st);
ok('換乘：推往空橋＝登機，進入第 3 步交接', st.stage === 'receive' && st.boarded && st.anim === 'push');
ok('重複點旅客：不會再登機一次', transfer(st) === st);
ok('計時中推往空橋後收合畫面；教學中留著', !keepSheetAfterPush(st) && keepSheetAfterPush({ ...st, teach: true }));
const pushed = pax({ wcBoarded: true, boarded: true, state: 'boarding' });
ok('推往空橋後：自有輪椅待交接', chairPending(pushed) && !chairPending(pax()) && !chairPending({ ...pushed, wcChairDone: true }));
ok('同事有空：可以交接；同事忙：不行（教學除外）', canReceive(pushed, true) && !canReceive(pushed, false) && canReceive(pushed, false, true));
ok('已交接：不能再交接（不重複發獎）', !canReceive({ ...pushed, wcChairDone: true }, true));
const st2 = receive(st);
ok('交接：輪椅交接完成', st2.stage === 'done' && st2.chairDone && receive(st2) === st2);
ok('步驟列：貼行李條／換乘航空公司輪椅／交接自有輪椅', wheelchairSteps(openWheelchair(1, false)).map((s) => s.label).join() === '貼行李條,換乘航空公司輪椅,交接自有輪椅' && wheelchairSteps(st2).every((s) => s.done));
ok('提示與教學文字每一步都有', (['tag', 'transfer', 'receive', 'done'] as const).every((s) => wheelchairHint({ ...st, stage: s }, null).length > 4 && wheelchairCoach({ ...st, stage: s }).length > 10));
ok('同事忙碌時的提示寫出原因', wheelchairHint({ ...st, stage: 'receive' }, '找人中').includes('找人中'));
ok('狀態列：同事忙／有空', pendingLine('找人中', 12).status === '輪椅待交接｜同事找人中 12 秒' && !pendingLine('找人中', 12).canGo && pendingLine(null, 0).canGo);

// ---- 共用人力：交接輪椅後同事推走，不能派去找人 ----
{
  const c = carryWheelchair(3, 100, RPG, WHEELCHAIR_CARRY_SEC);
  ok('交接後同事推輪椅離開 20 遊戲秒', c.kind === 'wheelchair' && crewEta(c, 100, RPG) === WHEELCHAIR_CARRY_SEC && CREW_STATUS.wheelchair === '交接輪椅中');
  ok('推輪椅中：不能派去找人', (canDispatch({ clue: { paxId: 1, text: '', found: true, used: false }, crew: c, finalCalled: true, ended: false, busy: false, target: { id: 1, state: 'waiting', contacted: false } as any }) as any).reason === 'busy');
  ok('推完回來：回到待命', resolveCarry(c, 100 + WHEELCHAIR_CARRY_SEC * RPG)?.kind === 'idle' && resolveCarry(c, 100) === null && !crewIdle(c));
}

// ---- 獎勵、成就、存檔 ----
ok('獎勵比照娃娃車：+15 分、結算 +10 幣', WHEELCHAIR_BONUS.score === 15 && WHEELCHAIR_BONUS.coins === 10 && wheelchairCoins(1) === 10 && wheelchairCoins(0) === 0);
ok('成就「輪椅也登機」，在成就清單裡', WHEELCHAIR_ACH.title === '輪椅也登機' && ACHIEVEMENTS.some((a) => a.id === WHEELCHAIR_ACH.id && a.check({ wheelchairs: 1 } as FlightResult, S()) && !a.check({ wheelchairs: 0 } as FlightResult, S())));
ok('提示：首次解鎖成就／之後只顯示已協助人數', wheelchairToast(1, true).title.includes('輪椅也登機') && wheelchairToast(2, false).title === '已協助 2 位特殊旅客');
{
  const s0 = S({ achievements: ['first'] });
  const s1 = saveAfterWheelchair(s0);
  ok('交接後存檔：教學完成、成就只加一次、其他欄位不動', s1.wheelchairTutorial === 'done' && s1.achievements.join() === `first,${WHEELCHAIR_ACH.id}` && s1.coins === s0.coins && s1.xp === s0.xp && saveAfterWheelchair(s1) === s1);
  ok('教學只教一次', wheelchairTeachPending(s0) && !wheelchairTeachPending(s1));
  const old = migrateSave({ xp: 2000, coins: 40, flights: 12, tutorialSeen: true } as any);
  ok('舊存檔：沒有教學欄位（會教一次）、經驗與遊戲幣不變', old.wheelchairTutorial === undefined && old.xp === 2000 && old.coins === 40);
  ok('存檔來回：教學標記保留', migrateSave(JSON.parse(JSON.stringify(s1))).wheelchairTutorial === 'done');
}

// ---- QA 晚段交會固定情境（Issue #16：紐約、線索已出、同事起始空閒） ----
{
  const nyc = DESTS.find((d) => d.id === 'nyc')!;
  const fx = readNoShowFixture('nyc', '?qa=noshow&wc=1&bags=0')!;
  ok('固定情境參數 wc=1', fx.wc === true && readNoShowFixture('nyc', '?qa=noshow')!.wc === undefined);
  let f; do { f = generateFlight(nyc, S({ xp: 99999 }), 4); } while (!f.late.length);
  applyWheelchairFlow(nyc, f.pax);
  const g: any = { t: 0, baseTotal: 100, rpg: RPG, pax: f.pax, late: f.late.map((l) => ({ ...l, spawnAt: 80 })), globals: [{}], crew: { kind: 'idle' }, strollerTeach: true, served: new Set(), log: [], wcTeach: true };
  applyNoShowFixture(g, fx);
  const left = g.pax.filter((p: Pax) => p.state !== 'done');
  const wp = left.find((p: Pax) => p.wcFlow);
  ok('場內留輪椅旅客＋1 位一般旅客，輪椅旅客排第一', left.length === 2 && !!wp && g.pax.indexOf(wp) < g.pax.indexOf(left.find((p: Pax) => !p.wcFlow)), left.map((p: Pax) => p.name));
  ok('輪椅旅客保留輪椅協助（要對話、掃描後交接），名字固定', wp.issue === 'wheelchair' && wp.name === FIXTURE_WC_NAME && needsTalk(wp));
  ok('同事起始空閒、不教學、線索幾乎一開始就出現', g.crew.kind === 'idle' && g.wcTeach === false && Math.abs(g.t - (60 - 0.2 * RPG)) < 1e-9);
}

// ---- Issue #22：一般遊玩自然出現（Iris 2026-12-14：巴黎、紐約；每班 50%；第 3 級起） ----
ok('自然出現航線＝巴黎、紐約；機率 50%', WHEELCHAIR_ROUTES.join() === 'par,nyc' && WHEELCHAIR_CHANCE === 0.5);
{
  const N = 20000; const hit: Record<string, number[]> = {};
  for (const d of DESTS) { hit[d.id] = []; for (let r = 0; r <= 4; r++) { let h = 0; for (let i = 0; i < N; i++) if (rollWheelchairFlow(d.id, eventsUnlocked(r))) h++; hit[d.id].push(h / N); } }
  ok('東京、首爾、曼谷不會自然出現', ['tyo', 'sel', 'bkk'].every((id) => hit[id].every((x) => x === 0)), { tyo: hit.tyo, sel: hit.sel, bkk: hit.bkk });
  ok('第 1～2 級（尚未解鎖輪椅事件）不會出現', ['par', 'nyc'].every((id) => hit[id][0] === 0 && hit[id][1] === 0));
  ok('第 3 級起巴黎、紐約約 50%（±2%）', ['par', 'nyc'].every((id) => hit[id].slice(2).every((x) => Math.abs(x - 0.5) < 0.02)), { par: hit.par, nyc: hit.nyc });
  ok('抽籤用傳入的亂數：< 0.5 出現、≥ 0.5 不出現', rollWheelchairFlow('par', eventsUnlocked(4), () => 0.49) && !rollWheelchairFlow('par', eventsUnlocked(4), () => 0.5));
}
{
  // 模擬 Game.tsx 的組合：沒抽中時照原本產生（舊輪椅事件照常）；抽中時改成交接流程，每班最多 1 位輪椅旅客、不和娃娃車同位
  for (const id of ['par', 'nyc']) {
    const d = DESTS.find((x) => x.id === id)!;
    let flows = 0, oldEv = 0, twoWheel = 0, clash = 0, lenBad = 0; const N = 2000;
    for (let i = 0; i < N; i++) {
      const { pax } = generateFlight(d, S({ xp: 99999 }), 4); const n0 = pax.length;
      if (rollWheelchairFlow(id, eventsUnlocked(4))) applyWheelchairFlow(d, pax);
      if (pax.length !== n0) lenBad++;
      if (pax.some((p) => p.wcFlow)) flows++;
      if (pax.some((p) => p.issue === 'wheelchair' && !p.wcFlow)) oldEv++;
      if (pax.filter((p) => p.issue === 'wheelchair').length > 1) twoWheel++;
      if (pax.some((p) => p.wcFlow && p.stroller)) clash++;
    }
    ok(`${id}：約一半班次有輪椅交接、仍有舊輪椅事件班次、每班最多 1 位、人數不變、不和娃娃車同一位`, Math.abs(flows / N - 0.5) < 0.04 && oldEv > 0 && twoWheel === 0 && lenBad === 0 && clash === 0, { flows: flows / N, oldEv: oldEv / N, twoWheel, lenBad, clash });
  }
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
