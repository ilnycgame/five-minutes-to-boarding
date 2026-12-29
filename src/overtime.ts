// ===== 延長登機（Issue #40，Iris 2026-12-15 拍板）=====
// 真實地勤：已經到登機門的旅客，造成小延誤也要讓他登機；只有聯絡不上、也沒到登機門的旅客才拉行李。
// 所以倒數歸零（停止登機時間到）時：
// - 場內還有沒處理完的本班旅客（排隊、櫃檯、候機區），或已聯繫上、正在趕來的旅客 → 進入「延長登機」，照常處理
// - 延長登機最多 OVERTIME.MAX_SEC 實際秒；到上限時還沒登機的在場旅客改搭下一班（紐約：托運行李一樣要卸）
// - 聯絡不上、沒到登機門的旅客不會在延長登機期間出現（紐約照原本的關門流程查托運、拉行李）
// - 延誤＝延長登機秒數＋關門後卸行李秒數，進入過延長登機的班次前 5 秒不扣（沒進延長登機、準時關門的班次寬限 10 秒，Iris 2026-12-28），之後每秒扣 4 分，上限 250（noShow.ts delayPenalty）；但進入延長登機或延誤有扣分時，本班最多 2 星（Iris 2026-12-23，見 engine.ts computeStars）
// 套用所有航線。純規則模組，不碰畫面，方便單元測試。
//
// 時間單位：與 finalCall.ts 相同，g.t、spawnAt、total 都是邏輯時鐘（真實秒；?speed= 測試時等比例加速）。
import { FINAL_CALL, missingPassengers, type LateLike } from './finalCall';

export const OVERTIME = {
  /** 延長登機上限（實際秒；Iris 2026-12-15） */
  MAX_SEC: 30,
} as const;

export interface Overtime {
  /** 延長登機開始的邏輯時鐘（＝當時的停止登機時間） */
  start: number;
  /** 延長登機上限（邏輯時鐘） */
  cap: number;
}

/** 場內旅客最少需要的欄位 */
export interface ScenePaxLike { state: string; boarded?: boolean; status?: string; origIssue?: string | null; validDenial?: boolean; returnAt?: number; denyAt?: number; }

/**
 * 場內還沒處理完的本班旅客：排隊、櫃檯，以及候機區裡還會回到櫃檯的旅客（與 Game.tsx sceneEmpty 相同的判斷）。
 * 不含已登機、被拒、依規定不能登機、走錯登機門。
 */
export function scenePending<T extends ScenePaxLike>(pax: T[]): T[] {
  return pax.filter((p) => (p.state === 'queue' || p.state === 'counter' || (p.state === 'waiting' && (p.returnAt !== undefined || p.denyAt !== undefined)))
    && !p.boarded && p.status !== 'denied' && !p.validDenial && p.origIssue !== 'wrongGate');
}

/** 已聯繫上、會在 before 之前趕到登機門的旅客 */
export function enRoute<T extends LateLike>(late: T[], before: number): T[] {
  return missingPassengers(late).filter((p) => p.contacted && p.spawnAt < before);
}

/** 倒數歸零時要不要進入延長登機（有人在場，或有已聯繫的旅客會在上限前趕到） */
export function needOvertime(pax: ScenePaxLike[], late: LateLike[], total: number): boolean {
  return scenePending(pax).length > 0 || enRoute(late, total + OVERTIME.MAX_SEC).length > 0;
}

export const startOvertime = (total: number): Overtime => ({ start: total, cap: total + OVERTIME.MAX_SEC });

/** 延長登機的每一幀：繼續、都處理完了（done），或到上限（cap） */
export function overtimeStep(s: { t: number; ot: Overtime; pax: ScenePaxLike[]; late: LateLike[] }): 'continue' | 'done' | 'cap' {
  if (s.t >= s.ot.cap) return 'cap';
  if (!scenePending(s.pax).length && !enRoute(s.late, s.ot.cap).length) return 'done';
  return 'continue';
}

/**
 * 遲到旅客此刻能不能走到登機門：
 * - 停止登機前 6 秒（ARRIVE_CUTOFF）之前：照原本的時間抵達
 * - 之後：只有已聯繫上的旅客可以，最晚到延長登機上限（還沒進入延長登機時，以「停止登機＋上限」計）
 */
export function canArriveNow(p: LateLike, t: number, total: number, rpg: number, ot: Overtime | null): boolean {
  if (p.state !== 'waiting' || t < p.spawnAt) return false;
  if (t < total - FINAL_CALL.ARRIVE_CUTOFF * rpg) return true;
  return !!p.contacted && t < (ot ? ot.cap : total + OVERTIME.MAX_SEC);
}

/** 延長登機的實際秒數（顯示「延誤 +0:12」用，也計入延誤扣分） */
export const overtimeSec = (t: number, ot: Overtime | null) => (ot ? Math.max(0, Math.min(t, ot.cap) - ot.start) : 0);
