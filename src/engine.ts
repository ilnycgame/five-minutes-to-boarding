import type { Destination, IssueId, Pax, Save, FlightResult } from './types';
import { DESTS } from './data';
import { PERSONAS, personasForIssue, FEATURED, type Persona, type FeaturedStory } from './personas';
import { TRANSFER_RUSH, transferRushOn } from './transferRush';
import { WINTER_CARRY, winterNewbieOn } from './winterCarry';
import { eventsUnlocked } from './progress';
import { isStrollerRoute, strollerSlot, STROLLER_PER_FLIGHT, STROLLER_SLOT_MAX } from './stroller';
import { isGateCheckRoute, makeCheckedBags, rollUnreachable } from './noShow';
import { wheelchairSlot } from './wheelchair';

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const ri = (a: number, b: number) => Math.floor(rnd(a, b + 1));
export const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

function weighted(w: Partial<Record<IssueId, number>>): IssueId {
  const entries = Object.entries(w) as [IssueId, number][];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  let r = Math.random() * total;
  for (const [k, v] of entries) { r -= v; if (r <= 0) return k; }
  return entries[0][0];
}

const OTHER_FLIGHTS = [['FM 731', '大阪'], ['FM 615', '名古屋'], ['FM 842', '新加坡'], ['FM 509', '福岡'], ['FM 923', '雪梨']];
const LETTERS = 'ABCDEFGHJK';

let uid = 1;
// 依人物設定建立旅客：外觀、類型、姓名、故事、需求、異常全部來自同一個 persona，生成後不再改寫
export function makePax(dest: Destination, persona: Persona, issue: IssueId | null, groups: number, featured?: FeaturedStory): Pax {
  const other = pick(OTHER_FLIGHTS);
  const need: Pax['need'] = persona.need && issue !== 'wheelchair' ? persona.need : null;
  const name = featured?.name || pick(persona.names);
  const p: Pax = {
    id: uid++, name, kind: persona.kind, 
    sprite: persona.sprite, flip: false, // 不使用鏡像，避免角色失真
    bag: persona.extraBag && Math.random() < 0.6 ? pick(['p_suit_blue', 'p_suit_pink'] as const) : undefined,
    story: featured?.story || pick(persona.stories),
    flightNo: issue === 'wrongGate' ? other[0] : dest.flightNo,
    dest: issue === 'wrongGate' ? other[1] : dest.city,
    seat: `${ri(3, 42)}${LETTERS[ri(0, 9)]}`,
    group: persona.priority || need || issue === 'wheelchair' ? 0 : ri(1, groups),
    need, issue,
    patience: featured?.patience ?? (persona.kind === 'rush' ? 70 : 100),
    sat: 78, state: 'queue', status: 'pending', scanned: false, holdCount: 0,
    expr: persona.kind === 'rush' ? 'anxious' : 'neutral', x: 1400,
    featured: featured?.id, featuredTitle: featured?.title, origIssue: issue,
  };
  return p;
}

// 在相容的人物設定中，挑目前出現次數最少的（平均分配，又不違背人物設定）
function pickPersona(cands: Persona[], count: Record<string, number>, weighted = false): Persona {
  // 協助旅客、外籍旅客每班最多 2 位；年長／需要協助的旅客（共用輪椅或長者造型）合計最多 3 位
  const elders = Object.keys(count).filter((k) => PERSONAS[k]?.kind === 'elder').reduce((a, k) => a + count[k], 0);
  const capped = cands.filter((c) => !(c.weight <= 1 && (count[c.sprite] || 0) >= 2) && !(c.kind === 'elder' && elders >= 3));
  if (capped.length) cands = capped;
  const min = Math.min(...cands.map((c) => count[c.sprite] || 0));
  let pool = cands.filter((c) => (count[c.sprite] || 0) === min);
  if (weighted) { const w: Persona[] = []; pool.forEach((c) => { for (let i = 0; i < Math.max(1, c.weight); i++) w.push(c); }); pool = w; }
  const pz = pick(pool);
  count[pz.sprite] = (count[pz.sprite] || 0) + 1;
  return pz;
}

// Final Call Phase 1：遲到旅客（每班最多 1 位）的出現機率，依航線權重 weights.late 決定；
// 「今日故事」的遲到旅客只在這個判定成功時才會被抽中，所以整體機率就是下表，不會因故事或權重而必定出現。
export const LATE_CHANCE = [0.4, 0.5, 0.6, 0.7] as const; // weights.late = 0／1／2／3（以上）
export function lateChanceFor(dest: Destination, rank: number): number {
  if (!eventsUnlocked(rank).has('late')) return 0; // 職級尚未解鎖遲到旅客事件
  return LATE_CHANCE[Math.min(3, Math.max(0, dest.weights.late || 0))];
}

export function generateFlight(dest: Destination, save: Save, rank: number, challenge = false): { pax: Pax[]; late: Pax[] } {
  const scLv = save.upgrades.scanner || 0;
  const allowed = eventsUnlocked(rank);
  const w: Partial<Record<IssueId, number>> = {};
  (Object.entries(dest.weights) as [IssueId, number][]).forEach(([k, v]) => { if (allowed.has(k) && k !== 'late') w[k] = v; });
  if (w.scanFail) w.scanFail = w.scanFail * [1, 0.7, 0.4, 0.12][scLv];
  if (!Object.keys(w).length) w.scanFail = 1;
  const nPax = dest.pax + (challenge ? 3 : 0);
  const rate = Math.min(0.75, dest.issueRate + (challenge ? 0.15 : 0));
  const count: Record<string, number> = {};
  // 今日故事旅客：每班 2 位（依職級解鎖的事件決定可出現的故事）
  const lateOn = Math.random() < lateChanceFor(dest, rank);
  const eligible = FEATURED.filter((f) => f.minRank <= rank && (!f.issue || allowed.has(f.issue)) && (f.issue !== 'late' || lateOn)
    && (!f.onlyRoutes || f.onlyRoutes.includes(dest.id)) && !(f.skipRoutes || []).includes(dest.id));
  // 航線專屬故事旅客（香港商務哥）：前 2 班必出、之後 50%；出現時佔兩位故事旅客的其中一位
  const routeDone = (save.records || []).filter((r) => r.flightNo === dest.flightNo).length;
  // 札幌冬旅新手比照：前 2 班必出、之後 50%（依 id 分派；香港規則不變）
  const forced = eligible.filter((f) => f.onlyRoutes && (f.id === TRANSFER_RUSH.ID ? transferRushOn(routeDone) : f.id === WINTER_CARRY.ID ? winterNewbieOn(routeDone) : true));
  const stories = [...forced, ...eligible.filter((f) => !f.onlyRoutes).sort(() => Math.random() - 0.5)].slice(0, 2);
  const lateStory = stories.find((f) => f.issue === 'late');
  const inQueueStories = stories.filter((f) => f.issue !== 'late');

  const slots: { issue: IssueId | null; story?: FeaturedStory }[] = [];
  inQueueStories.forEach((f) => slots.push({ issue: f.issue, story: f }));
  const nIssues = Math.max(0, Math.round(nPax * rate) - inQueueStories.filter((f) => f.issue).length);
  // 只能由單一人物設定處理的異常（輪椅協助）每班最多 1 件，避免同一張角色圖重複
  let wheel = inQueueStories.some((f) => PERSONAS[f.persona].sprite === 'pax_special') ? 1 : 0;
  for (let i = 0; i < nIssues; i++) {
    let iss = weighted(w);
    for (let k = 0; k < 5 && iss === 'wheelchair' && wheel >= 1; k++) iss = weighted(w);
    if (iss === 'wheelchair') { if (wheel >= 1) continue; wheel++; }
    slots.push({ issue: iss });
  }
  while (slots.length < nPax) slots.push({ issue: null });
  slots.sort(() => Math.random() - 0.5);
  // 第一位旅客一定是沒有異常的一般旅客（新手好上手）
  const firstPlain = slots.findIndex((s) => !s.issue && !s.story);
  if (firstPlain > 0) [slots[0], slots[firstPlain]] = [slots[firstPlain], slots[0]];

  const normal = Object.values(PERSONAS).filter((p) => p.weight > 0);
  const pax = slots.map((sl) => {
    if (sl.story) { const pz = PERSONAS[sl.story.persona]; count[pz.sprite] = (count[pz.sprite] || 0) + 1; return makePax(dest, pz, sl.issue, dest.groups, sl.story); }
    const cands = sl.issue ? personasForIssue(sl.issue) : normal;
    return makePax(dest, pickPersona(cands, count, !sl.issue), sl.issue, dest.groups);
  });
  if (pax[0].group > 1) pax[0].group = 1;
  // 香港商務哥排在第 2～3 組（還沒輪到他，才有「能讓我先上嗎」的情境）
  pax.forEach((p) => { if (p.featured === TRANSFER_RUSH.ID) p.group = Math.min(dest.groups, ri(TRANSFER_RUSH.GROUPS[0], TRANSFER_RUSH.GROUPS[1])); });
  // 同一航班內姓名不重複
  const used = new Set<string>();
  pax.forEach((p) => {
    if (p.featured) { used.add(p.name); return; }
    const pz = PERSONAS[p.sprite];
    for (let k = 0; k < 8 && used.has(p.name); k++) p.name = pick(pz.names);
    used.add(p.name);
  });
  // 排隊順序：避免相同角色圖前後相鄰（P1-4），只交換順序，不改變任何人物資料
  // 外觀相近的角色視為同一組（例如兩種輪椅旅客、兩種親子旅客）
  const lookGroup = (p: Pax) => ({ pax_special: 'wheel', v5_pax_accessibility: 'wheel', pax_family: 'family', v5_pax_parent_child: 'family', pax_rush: 'rush', v5_pax_late: 'rush', stroller_family: 'family' } as Record<string, string>)[p.sprite] || p.sprite;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < pax.length; i++) {
      if (lookGroup(pax[i]) !== lookGroup(pax[i - 1])) continue;
      const j = pax.findIndex((q, k) => k > i && lookGroup(q) !== lookGroup(pax[i - 1]) && lookGroup(pax[k - 1]) !== lookGroup(pax[i]) && (k + 1 >= pax.length || lookGroup(pax[k + 1]) !== lookGroup(pax[i])));
      if (j > 0) [pax[i], pax[j]] = [pax[j], pax[i]];
    }
  }

  // V6.4（Issue #13）：曼谷以上的航線每班固定 1 位帶娃娃車的親子旅客，排在第 2～4 位（確保會輪到）。
  // 取代該位置一位沒有異常、不是今日故事的一般旅客，總人數不變；避免與另一位親子旅客前後相鄰。
  if (isStrollerRoute(dest.id)) {
    const plain = (i: number) => i >= 1 && i < pax.length && !pax[i].issue && !pax[i].featured && !pax[i].stroller;
    for (let k = 0; k < STROLLER_PER_FLIGHT; k++) {
      // 1) 取代一位一般旅客（優先第 2～4 位，其次任何位置）
      const src = [1, 2, 3].find(plain) ?? pax.findIndex((_, i) => plain(i));
      if (src < 1) continue;
      const sp = makePax(dest, PERSONAS.stroller_family, null, dest.groups);
      for (let t = 0; t < 8 && used.has(sp.name); t++) sp.name = pick(PERSONAS.stroller_family.names);
      used.delete(pax[src].name); used.add(sp.name);
      sp.stroller = true;
      pax[src] = sp;
      // 2) 只交換順序，把娃娃車旅客排到第 2～4 位；盡量不和另一位親子旅客前後相鄰
      const max = Math.min(STROLLER_SLOT_MAX, pax.length - 1);
      const want = strollerSlot(pax.length);
      const slots = [want, ...[1, 2, 3].filter((i) => i !== want)].filter((i) => i <= max);
      // 模擬交換後的排隊順序，檢查左右鄰居是不是另一位親子旅客
      const fine = (i: number) => { const o = [...pax]; [o[src], o[i]] = [o[i], o[src]]; return ![i - 1, i + 1].some((j) => j >= 0 && j < o.length && lookGroup(o[j]) === 'family'); };
      const dst = slots.find(fine) ?? (src <= max ? src : slots[0]);
      if (dst !== src) [pax[src], pax[dst]] = [pax[dst], pax[src]];
    }
  }

  const late: Pax[] = [];
  if (lateOn) {
    const pz = lateStory ? PERSONAS[lateStory.persona] : pickPersona(personasForIssue('late'), count);
    const lp = makePax(dest, pz, 'late', dest.groups, lateStory);
    for (let k = 0; k < 8 && !lateStory && used.has(lp.name); k++) lp.name = pick(pz.names);
    lp.state = 'waiting'; late.push(lp);
    // 遲到旅客（今日故事的名字固定）不能與排隊中的旅客同名；同名時改排隊那位的名字（V6.5 未登機名單會同時列出兩位）
    pax.forEach((p) => {
      if (p.name !== lp.name) return;
      const names = Object.values(PERSONAS).find((x) => x.sprite === p.sprite)?.names ?? [];
      const taken = new Set([...pax.map((x) => x.name), lp.name]);
      const free = names.filter((n) => !taken.has(n));
      p.name = free.length ? pick(free) : `${p.name}（同行）`;
    });
  }
  // Issue #45 方案 B：紐約以外每班 30% 多 1 位叫不來的未到旅客（不在排隊名單、廣播不會回應、停止登機後進關艙核對）
  if (rollUnreachable(dest.id, allowed.has('late'))) {
    const pz = pickPersona(personasForIssue('late'), count);
    const up = makePax(dest, pz, null, dest.groups);
    const taken = new Set([...pax.map((x) => x.name), ...late.map((x) => x.name)]);
    for (let k = 0; k < 12 && taken.has(up.name); k++) up.name = pick(pz.names);
    if (taken.has(up.name)) up.name = `${up.name}（同行）`;
    up.state = 'waiting'; up.unreachable = true; // 抵達時間與廣播回應在 Game.tsx 開班時固定為「永遠不到、不回應」
    late.push(up);
  }
  // V6.5（Issue #15）：每位旅客都有托運資料（0～2 件），關門後查未登機名單時使用。Issue #45：由紐約推廣到所有航線
  if (isGateCheckRoute(dest.id)) [...pax, ...late].forEach((p) => { p.checkedBags = makeCheckedBags(); });
  // Issue #45：叫不來的旅客一定有托運（1～2 件，沿用 1 件與 2 件的相對比例），停止登機後一定要拉行李
  late.forEach((p) => { if (p.unreachable) while (!p.checkedBags || !p.checkedBags.length) p.checkedBags = makeCheckedBags(); });
  return { pax, late };
}

// ===== 旅客最終分類（P0-1）：每位旅客只會落在一個分類 =====
export type PaxOutcome = 'boarded' | 'referred' | 'notBoarded' | 'deniedDocs' | 'deniedByPlayer' | 'otherFlight';
export function classifyPax(p: Pax): PaxOutcome {
  if (p.origIssue === 'wrongGate') return 'otherFlight';        // 走錯登機門、不屬於本航班
  if (p.boarded) return p.status === 'referred' ? 'referred' : 'boarded';
  if (p.validDenial) return 'deniedDocs';                       // 證件或資格問題，依規定無法登機
  if (p.status === 'denied') return 'deniedByPlayer';           // 玩家處理不當（例如請仍來得及的旅客改搭下一班）
  return 'notBoarded';                                          // 停止登機時尚未完成（排隊、等候、待確認）
}
export interface PaxSummary { counts: Record<PaxOutcome, number>; boardable: number; boardedAll: number; total: number; }
export function summarizePax(list: Pax[]): PaxSummary {
  const counts: Record<PaxOutcome, number> = { boarded: 0, referred: 0, notBoarded: 0, deniedDocs: 0, deniedByPlayer: 0, otherFlight: 0 };
  list.forEach((p) => { counts[classifyPax(p)]++; });
  const boardedAll = counts.boarded + counts.referred;
  // 本班應登機人數＝全部旅客扣除「非本航班」與「依規定不能登機」
  const boardable = list.length - counts.otherFlight - counts.deniedDocs;
  return { counts, boardable, boardedAll, total: list.length };
}

export type StarInput = Pick<FlightResult, 'decisions' | 'correct' | 'eventsTotal' | 'eventsGood' | 'boardable' | 'boarded' | 'sat' | 'violations' | 'overtimeSec' | 'delayPenalty'>;
export function computeStars(r: StarInput) {
  const correctRate = r.decisions ? r.correct / r.decisions : 1;
  const eventRate = r.eventsTotal ? r.eventsGood / r.eventsTotal : 1;
  const eff = r.boardable ? Math.min(1, r.boarded / r.boardable) : 1;
  const comp = 0.28 * correctRate + 0.22 * (r.sat / 100) + 0.2 * eventRate + 0.3 * eff;
  // 星等門檻（Iris 2026-12-23 拍板）：
  // - 3 星：comp >= 0.84＋零違規＋未進延長登機（overtimeSec 為 0 或沒有）＋延誤無扣分（delayPenalty 為 0 或沒有；關門後寬限內不扣分，所以不算；寬限：沒進延長登機 10 秒、進入過延長登機 5 秒，見 noShow.ts delayGraceS）
  // - 2 星：comp >= 0.62 且違規 <= 1 次（comp 達 0.84 但沒滿足 3 星硬門檻時停在 2 星）
  // - 1 星：其餘（comp < 0.62，或違規 >= 2 次）
  // 舊結果沒有 overtimeSec／delayPenalty 欄位時視為 0。
  let stars: number;
  if (r.violations >= 2 || comp < 0.62) stars = 1;
  else if (comp >= 0.84 && r.violations === 0 && (r.overtimeSec ?? 0) === 0 && (r.delayPenalty ?? 0) === 0) stars = 3;
  else stars = 2;
  return { stars, comp };
}

export const destById = (id: string) => DESTS.find((d) => d.id === id) || DESTS[0];

/**
 * V6.6（Issue #16，?wc=1 測試參數）：這班的輪椅旅客改走機邊交接流程，並排到隊伍後段（晚段排程）。
 * 已有輪椅旅客就沿用（每班最多 1 位）；沒有就取代一位一般旅客，總人數不變。其他旅客不受影響。
 */
export function applyWheelchairFlow(dest: Destination, pax: Pax[], rand: () => number = Math.random): Pax | null {
  // 素材（阿公與協助人員、推往空橋）只有 v5 輪椅阿公一組：原本的輪椅旅客若是別的造型就換成他（總人數不變）
  let i = pax.findIndex((p) => p.issue === 'wheelchair' && !p.featured);
  if (i >= 0 && pax[i].sprite !== 'v5_pax_accessibility') {
    const wp = makePax(dest, PERSONAS.v5_pax_accessibility, 'wheelchair', dest.groups);
    wp.checkedBags = pax[i].checkedBags; pax[i] = wp;
  }
  if (i < 0) {
    const plain = pax.map((p, k) => (k >= 1 && !p.issue && !p.featured && !p.stroller ? k : -1)).filter((k) => k >= 0);
    if (!plain.length) return null;
    i = plain[plain.length - 1];
    const used = new Set(pax.map((p) => p.name));
    const wp = makePax(dest, PERSONAS.v5_pax_accessibility, 'wheelchair', dest.groups);
    for (let t = 0; t < 8 && used.has(wp.name); t++) wp.name = pick(PERSONAS.v5_pax_accessibility.names);
    if (isGateCheckRoute(dest.id)) wp.checkedBags = pax[i].checkedBags;
    pax[i] = wp;
  }
  const wp = pax[i];
  wp.wcFlow = true;
  // 排到後段：不排第一位、不和娃娃車同位
  const taken = pax.map((p, k) => (p.stroller ? k : -1)).filter((k) => k >= 0);
  const to = wheelchairSlot(pax.length, taken, rand);
  pax.splice(i, 1); pax.splice(Math.min(to, pax.length), 0, wp);
  return wp;
}

