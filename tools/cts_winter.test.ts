// 札幌冬旅新手與事件卡（第二批新航線 PR 2）單元測試：
// npx esbuild tools/cts_winter.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
// 出場規則、三個選項、空橋口延後退回（機率／延遲／位置／只一次／邊界情況）、今日故事判定、其他旅客與航線不變。
// Game.tsx 的接線（pass → boardPax＋planWinterBounce、step 內 applyWinterBounce、故事判定 isWinterPassed）以原始碼檢查確認。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DESTS, EVENTS, ISSUE_LINE, PAX_SAY, RANKS, WINTER_OPEN_LINE, paxSay } from '../src/data';
import { eventsUnlocked } from '../src/progress';
import { generateFlight, makePax, summarizePax, classifyPax } from '../src/engine';
import { FEATURED, PERSONAS } from '../src/personas';
import { TRANSFER_RUSH } from '../src/transferRush';
import { ART } from '../src/art';
import { needOvertime, overtimeStep, startOvertime } from '../src/overtime';
import { WINTER_CARRY, winterNewbieOn, rollWinterBounce, planWinterBounce, bounceFrontOrder, bounceDue, applyWinterBounce, isWinterPassed } from '../src/winterCarry';
import { defaultSave } from '../src/save';
import type { Pax, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));
const cts = byId.cts;
const save = (dest: typeof cts, n: number) => ({ ...defaultSave(), xp: RANKS[1].xp, flights: n, records: Array.from({ length: n }, () => ({ dest: dest.city, flightNo: dest.flightNo, stars: 2, score: 0, boarded: 0, total: 0, sat: 0, coins: 0, date: 0 })) }) as Save;
const winterIn = (list: Pax[]) => list.filter((p) => p.featured === WINTER_CARRY.ID);

// ---- 1. 數值 ----
ok('數值：最佳 8 秒、合併 5 秒、放行 1 秒；退回 65%、10～16 秒、滿意度 −8、耐心 −15；耐心 90',
  WINTER_CARRY.BEST_SEC === 8 && WINTER_CARRY.MERGE_SEC === 5 && WINTER_CARRY.PASS_SEC === 1 && WINTER_CARRY.BOUNCE_CHANCE === 0.65
  && WINTER_CARRY.BOUNCE_DELAY[0] === 10 && WINTER_CARRY.BOUNCE_DELAY[1] === 16 && WINTER_CARRY.BOUNCE_SAT === -8 && WINTER_CARRY.BOUNCE_PATIENCE === -15 && WINTER_CARRY.PATIENCE === 90);
ok('退回泡泡比香港商務哥催促台詞短，且提到空服員', WINTER_CARRY.BOUNCE_LINE.length < TRANSFER_RUSH.URGE_LINE.length && WINTER_CARRY.BOUNCE_LINE.includes('空服員'), [WINTER_CARRY.BOUNCE_LINE.length, TRANSFER_RUSH.URGE_LINE.length]);

// ---- 2. FEATURED 與開場台詞 ----
const st = FEATURED.find((f) => f.id === 'winter_newbie')!;
ok('FEATURED winter_newbie：標題、persona v5_pax_tourist（畫面立繪 pax_cts_winter 見 tools/cts_art.test.ts）、耐心 90、事件 winterCarry、只在札幌、Lv.1',
  !!st && st.title === '第一次去北海道的冬旅新手' && st.persona === 'v5_pax_tourist' && st.patience === 90 && st.issue === 'winterCarry' && JSON.stringify(st.onlyRoutes) === '["cts"]' && st.minRank === 1);
ok('結局文案照規格', st.goodEnd === '他把行動電源收進外套口袋，笑著說：「第一次去北海道就學到一課！」' && st.badEnd === '他抱著三袋行李在空橋口被攔下，只好再回登機門一趟。');
const OPEN = '大件雪具我已經在櫃檯托運了，但羽絨衣、毛帽加上免稅店伴手禮一塞變三袋⋯登機箱真的不能直接帶上去嗎？';
ok('企劃原文保留：事件卡 PAX_SAY 與先對話台詞', WINTER_OPEN_LINE === OPEN && PAX_SAY.v5_pax_tourist.winterCarry === OPEN);
// 櫃檯泡泡用 Iris 核准的縮短版（只縮短泡泡，保留原意）
const SHORT = '大件托運了，手提還是有三袋⋯登機箱能直接帶上機嗎？';
ok('櫃檯泡泡 ISSUE_LINE 為縮短版（含標點不超過 25 字、比香港縮短版台詞短；保留大件已托運／手提三袋／登機箱帶上機）', ISSUE_LINE.winterCarry === SHORT && [...SHORT].length <= 25
  && SHORT.length < ISSUE_LINE.transferRush.length && ['托運', '手提', '三袋', '登機箱', '帶上機'].every((k) => SHORT.includes(k)), [...SHORT].length);
ok('退回 LED 靜態提示：不超過 9 字（568×320 LED 框內放得下）、提到退回與手提，停留 4 秒', [...WINTER_CARRY.BOUNCE_ALERT].length <= 9 && WINTER_CARRY.BOUNCE_ALERT.includes('退回') && WINTER_CARRY.BOUNCE_ALERT.includes('手提') && WINTER_CARRY.BOUNCE_ALERT_MS === 4000, WINTER_CARRY.BOUNCE_ALERT);
// 12/31 札幌美術：事件卡圖示改用專屬 ev_winterCarry（本檔以 --loader:.png=empty 執行，素材內容比較見 tools/cts_art.test.ts）
ok('事件卡圖示 ev_winterCarry 用專屬素材（不再借用 ev_bigBag）', 'ev_winterCarry' in ART && /import ev_winterCarry from '\.\/assets\/ev_winterCarry\.png'/.test(readFileSync('src/art.ts', 'utf8')) && !/ev_winterCarry: ev_bigBag/.test(readFileSync('src/art.ts', 'utf8')));
ok('winterCarry 在 Lv.1 解鎖，但不在任何航線事件權重裡（只隨故事旅客出現）', eventsUnlocked(1).has('winterCarry') && !eventsUnlocked(0).has('winterCarry') && DESTS.every((d) => !('winterCarry' in d.weights)));

// ---- 3. 事件卡三選一 ----
const opts = EVENTS.winterCarry.options();
const [best, merge, pass] = opts;
ok('三個選項，順序與文字', opts.length === 3 && best.label === '辦理登機箱機邊托運（提醒取出行動電源）' && merge.label === '請他把羽絨衣先穿上、小袋合併成兩件' && pass.label === '直接放行上機');
ok('機邊托運：best、8 秒、+12、resolve', best.good === 'best' && best.time === 8 && best.sat === 12 && best.outcome === 'resolve');
ok('合併：ok、5 秒、+4、resolve', merge.good === 'ok' && merge.time === 5 && merge.sat === 4 && merge.outcome === 'resolve');
ok('直接放行：bad、1 秒、−4、pass', pass.good === 'bad' && pass.time === 1 && pass.sat === -4 && pass.outcome === 'pass');
ok('秒數：最佳 > 合併 > 放行', best.time > merge.time && merge.time > pass.time);
ok('最佳解不引入機邊同事共用人力（winterCarry.ts／事件卡文字沒有 crew／carryStroller）', !/crew|carryStroller|staffBusy/.test(src('src/winterCarry.ts')) && !opts.some((o) => /同事/.test(o.label)));
{
  // 其他事件的不當選項仍是督導當場攔下 stay；pass 只出現在冬旅新手
  const all = Object.entries(EVENTS).flatMap(([id, e]) => (id === 'gateChange' || id === 'captain' ? e.options() : e.options({ name: '測試', dest: '札幌' } as Pax)).map((o) => ({ id, o })));
  ok('outcome pass 只出現在 winterCarry', all.filter((x) => x.o.outcome === 'pass').every((x) => x.id === 'winterCarry') && all.filter((x) => x.o.outcome === 'pass').length === 1);
  const otherBad = all.filter((x) => x.id !== 'winterCarry' && (x.o.good === 'bad' || x.o.good === 'violation'));
  ok('其他事件的不當／違規選項結果沒有變成 pass', otherBad.length > 0 && otherBad.every((x) => x.o.outcome !== 'pass'));
}

// ---- 4. 出場規則 ----
{
  let first2 = 0;
  for (const done of [0, 1]) for (let i = 0; i < 200; i++) if (winterIn(generateFlight(cts, save(cts, done), 1).pax).length === 1) first2++;
  ok('札幌前 2 班必出（各 200 次都剛好 1 位）', first2 === 400, first2);
  let hit = 0; let stories2 = 0;
  for (let i = 0; i < 1000; i++) {
    const { pax, late } = generateFlight(cts, save(cts, 5), 1);
    const w = winterIn([...pax, ...late]).length; if (w) hit++;
    if ([...pax, ...late].filter((p) => p.featured).length <= 2) stories2++;
    if (w > 1) ok('一班最多 1 位冬旅新手', false);
  }
  ok('之後 1000 班出現率 45%～55%', hit >= 450 && hit <= 550, hit);
  ok('故事旅客每班仍最多 2 位（冬旅新手佔其中一位）', stories2 === 1000);
  ok('winterNewbieOn：0、1 班必出；之後依亂數 50%', winterNewbieOn(0, () => 0.99) && winterNewbieOn(1, () => 0.99) && !winterNewbieOn(2, () => 0.5) && winterNewbieOn(2, () => 0.49));
  let other = 0;
  for (const d of DESTS.filter((x) => x.id !== 'cts')) for (let i = 0; i < 150; i++) { const r = generateFlight(d, save(d, 0), 4); other += winterIn([...r.pax, ...r.late]).length; }
  ok('其他六條航線 0 位冬旅新手（各 150 班）', other === 0, other);
  // 香港商務哥規則不變：前 2 班必出、之後約 50%，不會出現在札幌
  const hkg = byId.hkg;
  let hk2 = 0, hkLater = 0, hkInCts = 0;
  for (const done of [0, 1]) for (let i = 0; i < 100; i++) if (generateFlight(hkg, save(hkg, done), 1).pax.some((p) => p.featured === TRANSFER_RUSH.ID)) hk2++;
  for (let i = 0; i < 1000; i++) if (generateFlight(hkg, save(hkg, 5), 1).pax.some((p) => p.featured === TRANSFER_RUSH.ID)) hkLater++;
  for (let i = 0; i < 300; i++) if (generateFlight(cts, save(cts, 0), 1).pax.some((p) => p.featured === TRANSFER_RUSH.ID)) hkInCts++;
  ok('香港商務哥不變：前 2 班必出、之後 45%～55%、不在札幌', hk2 === 200 && hkLater >= 450 && hkLater <= 550 && hkInCts === 0, { hk2, hkLater, hkInCts });
  const w = winterIn(generateFlight(cts, save(cts, 0), 1).pax)[0];
  ok('產生的冬旅新手：事件 winterCarry、耐心 90、persona 觀光客 v5_pax_tourist（畫面立繪改用 pax_cts_winter，見 tools/cts_art.test.ts）', w.issue === 'winterCarry' && w.patience === 90 && w.sprite === 'v5_pax_tourist', { issue: w.issue, patience: w.patience, sprite: w.sprite });
  ok('事件卡台詞（paxSay）是開場原文', paxSay(w, 'winterCarry') === OPEN);
}

// ---- 5. 退回機率與延遲 ----
{
  let b = 0; let n = 0; let lo = Infinity; let hi = -Infinity;
  for (let i = 0; i < 1000; i++) { if (rollWinterBounce()) b++; }
  for (let i = 0; i < 1000; i++) { const at = planWinterBounce(100, 1.6); if (at !== undefined) { n++; lo = Math.min(lo, at - 100); hi = Math.max(hi, at - 100); } }
  ok('1000 次直接放行退回率 60%～70%', b >= 600 && b <= 700, b);
  ok('planWinterBounce 退回率 60%～70%', n >= 600 && n <= 700, n);
  ok('退回時間 10～16 遊戲秒（rpg 參數 1.6）', lo >= 10 * 1.6 && hi <= 16 * 1.6, [lo, hi]);
  ok('不退回時 bounceAt 為 undefined', planWinterBounce(5, 1.6, () => 0.9) === undefined && planWinterBounce(5, 1.6, () => 0.1) !== undefined);
}

// ---- 6. 退回位置與狀態（模擬 Game.tsx 的狀態） ----
const persona = PERSONAS.v5_pax_tourist;
type Scene = { pax: Pax[]; order: Map<number, number>; served: Set<number>; t: number; ended: boolean; closed: boolean };
function scene(nQueue: number, counter: boolean): { s: Scene; w: Pax } {
  const s: Scene = { pax: [], order: new Map(), served: new Set(), t: 0, ended: false, closed: false };
  const w = makePax(cts, persona, 'winterCarry', 4, st);
  // 直接放行：先算登機（等同 Game.tsx boardPax）
  w.issue = null; w.state = 'boarding'; w.boarded = true; w.status = 'boarded'; w.winterPassed = true; s.served.add(w.id);
  s.order.set(w.id, 0); s.pax.push(w);
  for (let i = 0; i < nQueue + (counter ? 1 : 0); i++) {
    const p = makePax(cts, persona, i === 0 ? 'bigBag' : null, 4); p.state = counter && i === 0 ? 'counter' : 'queue';
    s.order.set(p.id, 10 + i); s.pax.push(p);
  }
  // 另一位已登機旅客與一位候機區等候旅客
  const b = makePax(cts, persona, null, 4); b.state = 'boarding'; b.boarded = true; b.status = 'boarded'; s.order.set(b.id, 1); s.pax.push(b);
  const wt = makePax(cts, persona, null, 4); wt.state = 'waiting'; wt.status = 'waiting'; wt.returnAt = 999; s.order.set(wt.id, 2); s.pax.push(wt);
  return { s, w };
}
const queueOf = (s: Scene) => s.pax.filter((p) => p.state === 'queue' || p.state === 'counter').sort((a, b) => s.order.get(a.id)! - s.order.get(b.id)!);
const snapshot = (s: Scene, skip: number) => JSON.stringify(s.pax.filter((p) => p.id !== skip).map((p) => [p.id, p.state, p.status, p.issue, p.boarded, p.scanned, p.sat, p.patience, s.order.get(p.id)]));
{
  const { s, w } = scene(3, true);
  w.bounceAt = 20;
  const before = summarizePax(s.pax); const otherBefore = snapshot(s, w.id); const qBefore = queueOf(s).map((p) => p.id);
  s.t = 19.9; ok('到期前不退回', !applyWinterBounce(w, s) && w.boarded && w.bounceAt === 20);
  s.t = 20; const sat0 = w.sat; const pat0 = w.patience;
  ok('到期退回', applyWinterBounce(w, s));
  const q = queueOf(s).map((p) => p.id);
  ok('櫃檯有人：插在櫃檯旅客之後、隊伍其他人之前', q[0] === qBefore[0] && q[1] === w.id && JSON.stringify(q.slice(2)) === JSON.stringify(qBefore.slice(1)), { q, qBefore });
  ok('其他旅客的狀態與排序值完全不變', snapshot(s, w.id) === otherBefore);
  ok('退回後：未登機、排隊、待處理、未掃描、問題 winterCarry（掃描後事件卡重開）', !w.boarded && w.state === 'queue' && w.status === 'pending' && !w.scanned && w.issue === 'winterCarry' && classifyPax(w) === 'notBoarded');
  ok('滿意度 −8、耐心 −15', w.sat === sat0 - 8 && w.patience === Math.max(0, pat0 - 15), { sat: [sat0, w.sat], pat: [pat0, w.patience] });
  const after = summarizePax(s.pax);
  ok('已登機人數減 1、未登機加 1、總數不變', after.boardedAll === before.boardedAll - 1 && after.counts.notBoarded === before.counts.notBoarded + 1 && after.total === before.total, { before: before.boardedAll, after: after.boardedAll });
  ok('從 served 移除（結算滿意度改用未處理旅客的算法）', !s.served.has(w.id));
  ok('bounceAt 清除、標記 bounced', w.bounceAt === undefined && !!w.bounced);
  s.t = 40; ok('同一次放行只退回一次', !applyWinterBounce(w, s));
  // 被退回後再妥善處理（resolve → 確認登機）：winterPassed 不清除，今日故事仍記為處理不當（規格第 89 行）
  ok('退回不清除 winterPassed', w.winterPassed === true);
  w.issue = null; w.state = 'boarding'; w.boarded = true; w.status = 'boarded';
  ok('被退回後再妥善處理：今日故事仍記為處理不當（isWinterPassed true）', isWinterPassed(w));
  ok('再登機後人數回到原本、不超過總人數', summarizePax(s.pax).boardedAll === before.boardedAll && summarizePax(s.pax).boardedAll <= s.pax.length);
}
{
  const { s, w } = scene(2, false); w.bounceAt = 5; s.t = 5; const qBefore = queueOf(s).map((p) => p.id); const other = snapshot(s, w.id);
  applyWinterBounce(w, s);
  const q = queueOf(s).map((p) => p.id);
  ok('櫃檯沒人：排在隊伍最前面，其他人順序不變', q[0] === w.id && JSON.stringify(q.slice(1)) === JSON.stringify(qBefore) && snapshot(s, w.id) === other, { q, qBefore });
}
{
  const { s, w } = scene(0, false); w.bounceAt = 5; s.t = 5;
  ok('隊伍為空：退回後他是唯一排隊的人', applyWinterBounce(w, s) && JSON.stringify(queueOf(s).map((p) => p.id)) === JSON.stringify([w.id]));
}
{
  const { s, w } = scene(0, true); w.bounceAt = 5; s.t = 5; const c = queueOf(s)[0];
  ok('只有櫃檯一位（事件卡開著時的櫃檯旅客）：櫃檯旅客不變、他排第二', applyWinterBounce(w, s) && JSON.stringify(queueOf(s).map((p) => p.id)) === JSON.stringify([c.id, w.id]) && c.state === 'counter');
}
ok('bounceFrontOrder：介於櫃檯與隊首之間、沒有櫃檯時在隊首之前', bounceFrontOrder(3, [5, 9]) === 4 && bounceFrontOrder(3, []) === 3.5 && bounceFrontOrder(undefined, [5, 9]) === 4 && bounceFrontOrder(undefined, []) === 0);
{
  // 每次直接放行各自判定：被退回後又直接放行，可以再退回一次
  const { s, w } = scene(1, false); w.bounceAt = 5; s.t = 5; applyWinterBounce(w, s);
  w.issue = null; w.state = 'boarding'; w.boarded = true; w.status = 'boarded'; w.winterPassed = true; w.bounceAt = planWinterBounce(s.t, 1.6, () => 0.1);
  s.t = w.bounceAt!; ok('第二次直接放行各自判定，可再退回', applyWinterBounce(w, s) && isWinterPassed(w));
}

// ---- 7. 邊界：延長登機、停止登機／關艙、結算 ----
{
  // 倒數歸零時他已登機、場內沒人 → 不需延長登機；若退回時間落在延長登機中（場內還有人）→ 仍退回、延長登機繼續
  const { s, w } = scene(1, false); const total = 100; s.t = total; w.bounceAt = total + 5;
  ok('倒數歸零、場內還有人 → 延長登機', needOvertime(s.pax, [], total));
  const ot = startOvertime(total);
  queueOf(s).forEach((p) => { p.state = 'boarding'; p.boarded = true; p.status = 'boarded'; });
  s.pax.find((p) => p.state === 'waiting')!.returnAt = undefined;
  s.t = total + 4; ok('他之外都處理完 → 延長登機結束（done）', overtimeStep({ t: s.t, ot, pax: s.pax, late: [] }) === 'done');
  // 同一幀先跑退回（Game.tsx step：旅客迴圈在延長登機判定之前）
  s.t = total + 5; ok('延長登機中到期：仍會退回', applyWinterBounce(w, s));
  ok('退回後延長登機繼續（拉長延長登機）', overtimeStep({ t: s.t, ot, pax: s.pax, late: [] }) === 'continue');
  // 延長登機上限到了他仍在隊伍 → 結算算未登機
  s.t = ot.cap; ok('延長登機上限到 → cap；結算時仍在隊伍的冬旅新手不算已登機', overtimeStep({ t: s.t, ot, pax: s.pax, late: [] }) === 'cap' && classifyPax(w) === 'notBoarded' && summarizePax(s.pax).boardedAll === s.pax.filter((p) => p.boarded).length);
}
{
  const { s, w } = scene(1, false); w.bounceAt = 10; s.t = 12; s.closed = true; const before = summarizePax(s.pax);
  ok('已停止登機、進入關艙流程：不再退回，bounceAt 取消', !applyWinterBounce(w, s) && w.boarded && w.bounceAt === undefined && classifyPax(w) === 'boarded');
  ok('關艙流程中人數不變', JSON.stringify(summarizePax(s.pax)) === JSON.stringify(before));
  s.closed = false; s.t = 30; ok('取消後即使之後再呼叫也不會退回（不卡流程）', !applyWinterBounce(w, s) && w.boarded);
}
{
  const { s, w } = scene(1, false); w.bounceAt = 10; s.t = 12; s.ended = true;
  ok('已結算：不再退回、已登機結果不變', !applyWinterBounce(w, s) && w.boarded && w.state === 'boarding' && w.bounceAt === undefined);
  ok('bounceDue：沒登機的旅客不會退回', !bounceDue({ ...w, boarded: false, bounceAt: 1 } as Pax, { t: 5, ended: false, closed: false }));
}

// ---- 8. 今日故事判定 ----
ok('直接放行沒被退回：處理不當', isWinterPassed({ featured: WINTER_CARRY.ID, winterPassed: true }));
ok('直接放行被退回後再妥善處理：仍是處理不當', isWinterPassed({ featured: WINTER_CARRY.ID, winterPassed: true, bounced: true } as Pax));
ok('從未直接放行、妥善處理：不算處理不當', !isWinterPassed({ featured: WINTER_CARRY.ID, winterPassed: false }) && !isWinterPassed({ featured: WINTER_CARRY.ID }));
{
  // 故事結局文字：處理不當用既有 badEnd（不是成功的 goodEnd）
  const f = FEATURED.find((x) => x.id === WINTER_CARRY.ID)!;
  ok('冬旅新手故事有既有的處理不當結局文案，且與妥善處理不同', !!f.badEnd && f.badEnd !== f.goodEnd && !f.badEnd.includes('行動電源'));
}
ok('其他故事旅客不受影響', !isWinterPassed({ featured: 'grandma', winterPassed: true }));

// ---- 9. Game.tsx 接線（原始碼檢查） ----
{
  const g = src('src/screens/Game.tsx');
  ok("Game.tsx：case 'pass' 先 boardPax 再 planWinterBounce", /case 'pass':[\s\S]{0,300}boardPax\(p\);\s*p\.bounceAt = planWinterBounce\(g\.t, RPG\)/.test(g));
  ok('Game.tsx：step 迴圈用 applyWinterBounce（傳入 ended／gateClose／served），並顯示退回泡泡', /applyWinterBounce\(p, \{ t: g\.t, ended: g\.ended, closed: !!g\.gateClose, order: g\.order, pax: g\.pax, served: g\.served \}\)/.test(g) && /p\.line = WINTER_CARRY\.BOUNCE_LINE/.test(g));
  ok('Game.tsx：退回在延長登機／結束判定之前執行（同一幀可延長登機）', g.indexOf('applyWinterBounce(p,') < g.indexOf('if (g.ot) {\n      const st = overtimeStep'));
  ok('Game.tsx：今日故事加上 !isWinterPassed(p)', /isTransferRushSnubbed\(p\) && !isWinterPassed\(p\)/.test(g));
  ok("Game.tsx：選冬旅「直接放行」時設定 winterPassed＝true（只設不清）", /m\.ev === 'winterCarry' && outcome === 'pass'\) mp\.winterPassed = true/.test(g));
  ok('Game.tsx：沒有任何地方把 winterPassed 改回 false 或依結果重設', (g.match(/winterPassed\s*=/g) || []).length === 1 && !/winterPassed\s*=\s*(false|outcome)/.test(g));
  ok('Game.tsx：故事文字由同一個 good 決定 goodEnd／badEnd', /text: good \? st\.goodEnd : st\.badEnd, good/.test(g));
  ok('Game.tsx：被退回到櫃檯時保留退回泡泡', /q\[0\]\.line === WINTER_CARRY\.BOUNCE_LINE/.test(g));
  ok('Game.tsx：PR 3【冬旅收運達人】統計只用 isCtsCarryHandled 累加 ctsCarryHandled（不在 Game.tsx 判定成就、沒有 ctsBounced）',
    (g.match(/g\.ctsCarryHandled\+\+/g) || []).length === 1 && /isCtsCarryHandled\(m\.ev, outcome, opt\.good\)\) g\.ctsCarryHandled\+\+/.test(g) && !/ctsBounced|winterAchDone/.test(g));
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
