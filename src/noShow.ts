// ===== V6.5 未到旅客處理（Issue #15）：找人 → 關門 → 查托運 → 卸行李或拉掉 =====
// 純規則模組：不碰畫面與存檔，由 Game.tsx 呼叫，方便單元測試。
//
// 時間單位：
// - 找人、交代同事：遊戲秒（與廣播 8 秒相同，用 rpg 換算到邏輯時鐘 g.t）
// - 關門後的卸載回報、延誤：實際秒（倒數已經停止，以真實時間計算）
//
// 2026-12-11 Issue #15 暫定值（lazylab：先照 Milu 的版本，試玩後再定案）＋ Claude 開工前確認的預設：
// - 首版只做紐約（NO_SHOW_ROUTES）
// - 派人找到率 70%，只套用在派人找的那位旅客；再廣播仍照原本 55／25／20（finalCall.ts）
// - 派人約 40 遊戲秒；卸載「派出後 5 秒內自動回報」以實際秒計
// - 延誤只扣分、不扣星
import type { Pax } from './types';

export const NO_SHOW_ROUTES: readonly string[] = ['nyc'];
export const isNoShowRoute = (destId: string) => NO_SHOW_ROUTES.includes(destId);

/** 數值集中在這裡（★＝Issue 未寫明、Claude 暫定，Draft PR 標示待確認） */
export const NO_SHOW = {
  /** 派機邊同事去找人，到有結果約需幾遊戲秒（使用者 2026-12-11 同意的預設） */
  SEARCH_SEC: 40,
  /** ★ 交代同事去找人花費的遊戲秒（與廣播 8 秒同概念，派人不是白送的機會） */
  DISPATCH_COST: 5,
  /** 派人找到率（lazylab 2026-12-11 決定） */
  FOUND_RATE: 0.7,
  /** 卸載回報時間（實際毫秒；Issue：派出後 5 秒內自動回報） */
  OFFLOAD_MS: 5000,
  /** ★ 關門後延誤：前幾秒不算（拉一位沒有托運的旅客大約要這麼久） */
  DELAY_GRACE_S: 5,
  /** ★ 關門後延誤：每多 1 實際秒扣幾分（只扣分、不扣星） */
  DELAY_PENALTY_PER_S: 4,
  /** ★ 關門後延誤扣分上限（tzugumi 提醒：避免無限拖長；未處理旅客很多時仍有封頂） */
  DELAY_PENALTY_MAX: 150,
  /** 托運件數機率：0／1／2 件 */
  BAG_ODDS: [0.35, 0.45, 0.2] as const,
} as const;

/** 線索（同事看到旅客往哪裡走）；地點只是情境，不影響找人時間 */
export const CLUES: readonly string[] = [
  '同事剛看到他往 B15 走',
  '免稅店店員說他在 C3 排隊結帳',
  '同事看到他在 B20 美食街買咖啡',
  '安檢的同事說他剛過安檢，正往這裡走',
  '貴賓室櫃檯說他半小時前就離開了',
];

// ---- 托運行李 ----
/** 產生托運件數與行李條號碼（FM＋6 位數字）。只在 NO_SHOW_ROUTES 生成 */
export function makeCheckedBags(rand: () => number = Math.random): string[] {
  const r = rand();
  const [p0, p1] = NO_SHOW.BAG_ODDS;
  const n = r < p0 ? 0 : r < p0 + p1 ? 1 : 2;
  return Array.from({ length: n }, () => `FM ${String(Math.floor(rand() * 1e6)).padStart(6, '0')}`);
}

// ---- 機邊同事（共用人力）----
/** 機邊同事目前在做什麼：待命、找人（到遊戲時間 until）、卸行李（到實際時間 until） */
export type CrewTask =
  | { kind: 'idle' }
  | { kind: 'search'; paxId: number; until: number; found: boolean }
  | { kind: 'offload'; paxId: number; until: number; bags: number };
export const crewIdle = (c: CrewTask) => c.kind === 'idle';
export function crewLabel(c: CrewTask, name?: string): string {
  switch (c.kind) {
    case 'idle': return '待命';
    case 'search': return `去找${name ?? '旅客'}`;
    case 'offload': return `卸${name ?? '旅客'}的行李（${c.bags} 件）`;
  }
}

// ---- 找人 ----
export interface Clue {
  paxId: number;
  text: string;
  /** 派人時才會用到的結果；在線索出現時就決定（之後的點擊不重新擲骰，可重現） */
  found: boolean;
  /** 已派過人（每班最多一次） */
  used: boolean;
  /** 派人的結果：找到／沒找到（同事回報後才有） */
  result?: 'found' | 'notFound';
}

/** 最後登機（第一次廣播）發布時，挑一位尚未聯繫上的未到旅客給線索（每班最多一位） */
export function makeClue<T extends { id: number; contacted?: boolean }>(missing: T[], rand: () => number = Math.random): Clue | null {
  const target = missing.find((p) => !p.contacted);
  if (!target) return null;
  return { paxId: target.id, text: CLUES[Math.floor(rand() * CLUES.length) % CLUES.length], found: rand() < NO_SHOW.FOUND_RATE, used: false };
}

export type DispatchBlock = 'used' | 'busy' | 'contacted' | 'arrived' | 'ended' | 'notFinal' | 'paused';
export const DISPATCH_TEXT: Record<DispatchBlock, string> = {
  used: '這班已經派過人了',
  busy: '機邊同事正在忙',
  contacted: '旅客已經聯繫上，正在趕來',
  arrived: '旅客已經到登機門了',
  ended: '已停止登機',
  notFinal: '尚未進入最後登機',
  paused: '請先完成目前的作業',
};

export function canDispatch(s: { clue: Clue | null; crew: CrewTask; finalCalled: boolean; ended: boolean; busy: boolean; target?: { state: string; contacted?: boolean } | null }):
  { ok: true } | { ok: false; reason: DispatchBlock; text: string } {
  const no = (reason: DispatchBlock) => ({ ok: false as const, reason, text: DISPATCH_TEXT[reason] });
  if (s.ended) return no('ended');
  if (!s.finalCalled || !s.clue) return no('notFinal');
  if (s.clue.used) return no('used');
  if (!s.target || s.target.state !== 'waiting') return no('arrived');
  if (s.target.contacted) return no('contacted');
  if (!crewIdle(s.crew)) return no('busy');
  if (s.busy) return no('paused');
  return { ok: true };
}

/** 派人：同事出發，SEARCH_SEC 後回報。t 為派出當下（已扣掉交代時間）的邏輯時鐘 */
export function dispatchSearch(clue: Clue, t: number, rpg: number): { clue: Clue; crew: CrewTask } {
  return { clue: { ...clue, used: true }, crew: { kind: 'search', paxId: clue.paxId, until: t + NO_SHOW.SEARCH_SEC * rpg, found: clue.found } };
}

/** 派人後預計還要幾遊戲秒才有結果（顯示用） */
export const searchEta = (crew: CrewTask, t: number, rpg: number) => (crew.kind === 'search' ? Math.max(0, Math.ceil((crew.until - t) / rpg - 1e-6)) : 0);

/**
 * 找人回報：到時間就讓同事回來。找到 → 旅客改在「現在」抵達登機門（不會比原本自然抵達更晚），仍要照常掃證；
 * 沒找到 → 旅客維持原本的抵達排程（還是可能聽到廣播或自己走回來）。
 * 停止登機前最後 6 秒不再有旅客趕到（finalCall.ts ARRIVE_CUTOFF），所以太晚找到也來不及。
 */
export function resolveSearch<T extends { id: number; spawnAt: number; contacted?: boolean }>(crew: CrewTask, clue: Clue, late: T[], t: number):
  { crew: CrewTask; clue: Clue; arrivedSoon?: T } | null {
  if (crew.kind !== 'search' || t < crew.until) return null;
  const p = late.find((x) => x.id === crew.paxId);
  if (crew.found && p) {
    p.contacted = true;
    p.spawnAt = Math.min(p.spawnAt, t);
    return { crew: { kind: 'idle' }, clue: { ...clue, result: 'found' }, arrivedSoon: p };
  }
  return { crew: { kind: 'idle' }, clue: { ...clue, result: 'notFound' } };
}

// ---- 關門後：查托運、拉客或卸行李 ----
export type RowStatus = 'open' | 'queued' | 'offloading' | 'offloaded' | 'pulled';
export interface CloseRow {
  paxId: number;
  name: string;
  seat: string;
  /** 未抵達登機門，或已在門口但沒有完成登機 */
  where: 'missing' | 'atGate';
  bags: string[];
  /** 玩家點開過這位旅客（才看得到件數與行李條） */
  checked: boolean;
  status: RowStatus;
}
export interface GateClose {
  /** 關門的實際時間（performance.now()） */
  at: number;
  rows: CloseRow[];
  early: boolean;
  /** 全部處理完的實際時間 */
  doneAt?: number;
}

/** 關門時要處理的名單：本航班、尚未登機、沒有被正確拒絕或引導（未抵達＋在門口沒登機） */
export function closeRows(scene: (Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'> & { outcome: string })[], missing: Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'>[]): CloseRow[] {
  const row = (p: Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'>, where: CloseRow['where']): CloseRow =>
    ({ paxId: p.id, name: p.name, seat: p.seat, where, bags: p.checkedBags ?? [], checked: false, status: 'open' });
  return [...missing.map((p) => row(p, 'missing')), ...scene.filter((p) => p.outcome === 'notBoarded').map((p) => row(p, 'atGate'))];
}

export const rowDone = (r: CloseRow) => r.status === 'pulled' || r.status === 'offloaded';
export const allDone = (c: GateClose) => c.rows.every(rowDone);

export type RowAct = 'pull' | 'offload';
export type ActBlock = 'unchecked' | 'hasBags' | 'noBags' | 'done';
export const ACT_TEXT: Record<ActBlock, string> = {
  unchecked: '先點旅客，查有沒有托運行李',
  hasBags: '這位旅客有托運行李，要先請機邊同事卸下來才能拉掉',
  noBags: '這位旅客沒有托運行李，直接從名單拉掉就好',
  done: '這位旅客已經處理完了',
};

export function canAct(r: CloseRow, act: RowAct, _crew?: CrewTask): { ok: true } | { ok: false; reason: ActBlock; text: string } {
  const no = (reason: ActBlock) => ({ ok: false as const, reason, text: ACT_TEXT[reason] });
  if (r.status !== 'open') return no('done');
  if (!r.checked) return no('unchecked');
  if (act === 'pull' && r.bags.length > 0) return no('hasBags');
  if (act === 'offload' && r.bags.length === 0) return no('noBags');
  return { ok: true };
}

/**
 * 派卸載：同事有空就馬上去行李艙找這幾件行李（OFFLOAD_MS 後回報）；
 * 同事正在卸別人的行李時先排隊，前一位回報後自動接著卸（一次只做一件事，但玩家不必等著再按）。
 */
export function requestOffload(c: GateClose, crew: CrewTask, paxId: number, now: number): { close: GateClose; crew: CrewTask; queued: boolean } {
  const r = c.rows.find((x) => x.paxId === paxId);
  if (!r || r.status !== 'open') return { close: c, crew, queued: false };
  if (crewIdle(crew)) {
    return { close: { ...c, rows: c.rows.map((x) => (x.paxId === paxId ? { ...x, status: 'offloading' } : x)) }, crew: { kind: 'offload', paxId, until: now + NO_SHOW.OFFLOAD_MS, bags: r.bags.length }, queued: false };
  }
  return { close: { ...c, rows: c.rows.map((x) => (x.paxId === paxId ? { ...x, status: 'queued' } : x)) }, crew, queued: true };
}

/** 卸載回報：時間到就完成（行李已卸下＝這位旅客拉客完成）；有人排隊就接著卸，否則同事回到待命 */
export function tickOffload(c: GateClose, crew: CrewTask, now: number): { close: GateClose; crew: CrewTask; reported?: CloseRow; next?: CloseRow } | null {
  if (crew.kind !== 'offload' || now < crew.until) return null;
  let reported: CloseRow | undefined;
  let rows = c.rows.map((r) => (r.paxId === crew.paxId && r.status === 'offloading' ? (reported = { ...r, status: 'offloaded' as RowStatus }) : r));
  const next = rows.find((r) => r.status === 'queued');
  if (next) {
    rows = rows.map((r) => (r.paxId === next.paxId ? { ...r, status: 'offloading' as RowStatus } : r));
    return { close: { ...c, rows }, crew: { kind: 'offload', paxId: next.paxId, until: crew.until + NO_SHOW.OFFLOAD_MS, bags: next.bags.length }, reported, next };
  }
  return { close: { ...c, rows }, crew: { kind: 'idle' }, reported };
}

/** 關門後的延誤（實際秒）與扣分：寬限秒數內不扣 */
export function delayPenalty(delaySec: number): { delaySec: number; penalty: number } {
  const d = Math.max(0, delaySec);
  return { delaySec: Math.round(d * 10) / 10, penalty: Math.min(NO_SHOW.DELAY_PENALTY_MAX, Math.round(Math.max(0, d - NO_SHOW.DELAY_GRACE_S) * NO_SHOW.DELAY_PENALTY_PER_S)) };
}
