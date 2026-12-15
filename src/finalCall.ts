// ===== Final Call Phase 1：再次廣播與「尚未抵達登機門」旅客（Issue #5）=====
// 純函式模組：不碰畫面、不碰存檔，由 Game.tsx 以受控方式呼叫，方便單元測試。
//
// 時間單位：g.t、spawnAt 等都是遊戲的「邏輯時鐘」（真實秒）；規格中的「遊戲秒」用 rpg 換算
//（rpg＝每 1 遊戲秒對應的真實秒數，即 Game.tsx 的 RPG）。
//
// 旅客集合（不重複計算）：
// - 場內待處理：g.pax 中 state 為 queue／counter／waiting 的本班旅客
// - 尚未抵達登機門：g.late 中尚未出現的同班旅客（只存在於 g.late；抵達時移入 g.pax 並從 g.late 移除）
// - 已登機、已拒絕、非本航班：都不列入上述兩者
// 我們只知道 late 旅客「還沒到登機門」，不知道他是否已報到，所以文案一律用「尚未抵達登機門」。

/** 平衡初始值（Issue #5 B3），單位為遊戲秒 */
export const FINAL_CALL = {
  MAX_MANUAL: 2,     // 每班最多手動再次廣播次數（第一次自動 Final Call 不計）
  COOLDOWN: 12,      // 兩次手動廣播至少相隔
  COST: 8,           // 每次手動廣播花費
  MIN_REMAIN: 15,    // 剩餘時間少於此值不能廣播
  ARRIVE_CUTOFF: 6,  // 停止登機前最後 6 秒不再有旅客趕到（沿用既有規則）
} as const;

export type RespondOnCall = 0 | 1 | 2;

/** 每位遲到旅客在航班生成時就決定的固定條件（之後的點擊不會重新擲骰） */
export interface LatePlan {
  /** 不廣播時自然抵達的時間（邏輯時鐘）；可能晚於停止登機，代表趕不上 */
  spawnAt: number;
  /** 聽到第幾次手動廣播才會回應：1、2，或 0＝不會回應 */
  respondOnCall: RespondOnCall;
  /** 回應後趕到登機門所需的遊戲秒數 */
  callTravel: number;
}

/** 依固定亂數來源產生遲到旅客的條件（傳入可重現的 rand 即可得到決定性結果） */
export function planLateArrival(total: number, rand: () => number): LatePlan {
  const spawnAt = (0.72 + rand() * 0.3) * total; // 0.72～1.02：多數在 Final Call 之後，約 2 成趕不上
  const r = rand();
  const respondOnCall: RespondOnCall = r < 0.55 ? 1 : r < 0.8 ? 2 : 0;
  const callTravel = 10 + Math.round(rand() * 8); // 10～18 遊戲秒
  return { spawnAt, respondOnCall, callTravel };
}

export interface LateLike {
  id: number;
  name: string;
  state: string;
  spawnAt: number;
  respondOnCall?: RespondOnCall;
  callTravel?: number;
  contacted?: boolean;
  origIssue?: string | null;
  validDenial?: boolean;
}
export interface SceneLike { state: string; origIssue?: string | null; validDenial?: boolean; boarded?: boolean; status?: string; }

/** 尚未抵達登機門、且屬於本航班、可以被廣播的旅客 */
export function missingPassengers<T extends LateLike>(late: T[]): T[] {
  return late.filter((p) => p.state === 'waiting' && p.origIssue !== 'wrongGate' && !p.validDenial);
}

export interface FinalCallSummary {
  missing: number;   // 尚未抵達登機門（含已聯繫、正在趕來）
  enRoute: number;   // 其中已回應、正在趕往登機門
  queue: number;     // 場內：排隊中（含櫃檯查驗中）
  waiting: number;   // 場內：候機區等候
  inScene: number;   // 場內待處理＝queue＋waiting
}

/** 「最後登機」卡片的統計；場內與尚未抵達分開，不混算 */
export function finalCallSummary(pax: SceneLike[], late: LateLike[]): FinalCallSummary {
  const ours = pax.filter((p) => p.origIssue !== 'wrongGate' && !p.validDenial && !p.boarded && p.status !== 'denied' && p.status !== 'redirected');
  const queue = ours.filter((p) => p.state === 'queue' || p.state === 'counter').length;
  const waiting = ours.filter((p) => p.state === 'waiting').length;
  const miss = missingPassengers(late);
  return { missing: miss.length, enRoute: miss.filter((p) => p.contacted).length, queue, waiting, inScene: queue + waiting };
}

export type BlockReason = 'notFinal' | 'ended' | 'busy' | 'none' | 'limit' | 'cooldown' | 'time';
export const BLOCK_TEXT: Record<BlockReason, string> = {
  notFinal: '尚未進入最後登機',
  ended: '已停止登機',
  busy: '請先完成目前的作業',
  none: '目前沒有需要廣播的旅客',
  limit: '再次廣播次數已用完',
  cooldown: '廣播冷卻中',
  time: '剩餘時間不足',
};

export interface CallState {
  t: number; total: number; rpg: number;
  finalCalled: boolean; ended: boolean;
  /** 暫停、教學、事件視窗、掃描中、停止登機動畫等，任一為真就不能操作 */
  busy: boolean;
  manualCalls: number;
  lastManualAt: number | null;
  late: LateLike[];
  /** Issue #40：倒數歸零後的延長登機上限（真實秒）；已聯繫上的旅客在這段時間內趕到仍可登機 */
  overtimeSec?: number;
}

export function canReannounce(s: CallState): { ok: true } | { ok: false; reason: BlockReason; text: string; waitSec?: number } {
  const no = (reason: BlockReason, waitSec?: number) => ({ ok: false as const, reason, text: BLOCK_TEXT[reason], waitSec });
  if (s.ended || s.t >= s.total) return no('ended');
  if (!s.finalCalled) return no('notFinal');
  if (s.busy) return no('busy');
  if (s.manualCalls >= FINAL_CALL.MAX_MANUAL) return no('limit');
  // 還沒聯繫上的旅客才需要廣播；已在趕來路上的不必再廣播
  if (!missingPassengers(s.late).some((p) => !p.contacted)) return no('none');
  const remain = (s.total - s.t) / s.rpg;
  if (remain < FINAL_CALL.MIN_REMAIN) return no('time');
  if (s.lastManualAt !== null) {
    const since = (s.t - s.lastManualAt) / s.rpg;
    if (since < FINAL_CALL.COOLDOWN) return no('cooldown', Math.ceil(FINAL_CALL.COOLDOWN - since));
  }
  return { ok: true };
}

export interface CallResult<T> { callNo: number; contacted: T[]; noResponse: T[]; }

/**
 * 執行一次手動再次廣播（呼叫前必須先通過 canReannounce）。
 * 只更新旅客的已知狀態與合法的抵達排程：回應的旅客改在「廣播結束＋趕路時間」抵達，
 * 但不會比原本的自然抵達更晚（spawnAt 取兩者較早）。不瞬移、不直接登機、不加分；
 * 花費的 8 遊戲秒由呼叫端用 step() 推進邏輯時鐘，之後再用 classifyContacted() 判斷是否趕得上。
 */
export function applyReannounce<T extends LateLike>(s: CallState & { late: T[] }): CallResult<T> {
  const callNo = s.manualCalls + 1;
  const after = s.t + FINAL_CALL.COST * s.rpg;
  const res: CallResult<T> = { callNo, contacted: [], noResponse: [] };
  for (const p of missingPassengers(s.late)) {
    if (p.contacted) continue;
    const need = p.respondOnCall ?? 0;
    if (need > 0 && callNo >= need) {
      p.contacted = true;
      p.spawnAt = Math.min(p.spawnAt, after + (p.callTravel ?? 14) * s.rpg);
      res.contacted.push(p);
    } else res.noResponse.push(p);
  }
  return res;
}

/**
 * 依「實際的最終抵達時間」與「當下的停止登機時間」分類已聯繫的旅客。
 * 在廣播的時間推進之後呼叫（期間若發生機長事件提前停止登機，會以新的時間判斷）。
 */
export function classifyContacted<T extends LateLike>(list: T[], total: number, rpg: number, overtimeSec = 0): { onTheWay: T[]; tooLate: T[] } {
  // Issue #40：已聯繫上的旅客在延長登機上限前趕到都還能登機
  const cutoff = overtimeSec > 0 ? total + overtimeSec : total - FINAL_CALL.ARRIVE_CUTOFF * rpg;
  return { onTheWay: list.filter((p) => p.spawnAt < cutoff), tooLate: list.filter((p) => p.spawnAt >= cutoff) };
}

/** 已聯繫旅客預計再過幾遊戲秒抵達（顯示用，不影響邏輯） */
export function etaSeconds(p: LateLike, t: number, rpg: number): number {
  return Math.max(0, Math.ceil((p.spawnAt - t) / rpg - 1e-6)); // 容許浮點誤差，避免 13.0000001 顯示成 14
}

export type EmptySceneAction = 'finalCall' | 'wait' | 'end';

/**
 * 場內旅客都處理完、只剩尚未抵達的旅客時要怎麼做：
 * - 沒有尚未抵達的旅客：正常提早結束（end），不強制廣播
 * - 還沒進入最後登機：提早進入最後登機（finalCall）。不再讓遲到旅客瞬間出現，
 *   改由玩家用「再次廣播」聯繫；自動廣播每班只有一次（由 finalCalled 旗標保證，時間門檻不會再觸發）
 * - 已在最後登機：不提前、不瞬移。已聯繫的旅客照排定時間抵達；沒聯繫上的旅客照原本時間自然抵達。
 *   只要還能（或冷卻後能）廣播，或有人會在停止登機前抵達，就等待（wait；畫面同時提供「停止登機」按鈕，
 *   玩家不必空等）；都不可能時提早結束登機（end）。
 */
export function emptySceneAction(s: CallState): EmptySceneAction {
  const cutoff = s.total - FINAL_CALL.ARRIVE_CUTOFF * s.rpg;
  const miss = missingPassengers(s.late);
  if (!miss.length) return 'end';
  if (!s.finalCalled) return 'finalCall';
  if (miss.some((p) => p.spawnAt < cutoff || (p.contacted && p.spawnAt < s.total + (s.overtimeSec ?? 0)))) return 'wait';
  const canCall = canReannounce({ ...s, busy: false });
  if (canCall.ok || canCall.reason === 'cooldown') return 'wait';
  return 'end';
}

/**
 * 「停止登機」按鈕：最後登機期間、場內已沒有待處理旅客、只剩尚未抵達的旅客時，玩家可以自行停止登機，
 * 不必等到倒數歸零。尚未抵達者列為未登機（未抵達登機門），不算提前完成、沒有提前完成獎勵。
 */
export function canStopBoarding(s: CallState, sceneEmpty: boolean): boolean {
  return s.finalCalled && !s.ended && !s.busy && sceneEmpty && s.t < s.total && missingPassengers(s.late).length > 0;
}
