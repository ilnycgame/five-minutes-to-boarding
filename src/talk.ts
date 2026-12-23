// ===== 先對話再掃描（Issue #9）=====
// 需要對話的旅客（使用者選定方案 C）：今日故事 ★、語言／行動協助、輪椅協助。
// 進櫃檯時只能先「與旅客對話」，完成對話後才開放「掃描登機證」；其他異常照原本在掃描後以事件處理。
// 一般旅客：只有「掃描登機證」，不需要也不能和每位旅客對話（不會因此少拿分數）。
// 對話不取代查驗：對話後仍要掃描登機證、核對航班、組別與資格。
import type { IssueId, Pax } from './types';

/**
 * 方案 A 的範圍：在櫃檯前就能從旅客的樣子或第一句話察覺的異常（座位重複除外，那是系統配位衝突，旅客不知道）。
 * 現在預設改用方案 C（見 DEFAULT_TALK_RULE），這份清單只供比較與測試。
 */
export const TALK_ISSUES: ReadonlySet<IssueId> = new Set<IssueId>([
  'wrongGate', 'scanFail', 'bigBag', 'seatChange', 'late', 'passport', 'wheelchair', 'lostPass', 'dutyFree',
]);

type TalkPax = Pick<Pax, 'featured' | 'need' | 'origIssue' | 'talked'>;

/**
 * 需要先對話的範圍（PR #10 第一輪 Review：比較降低強制對話比例的方案，由使用者選定）
 * - all：今日故事、語言／行動協助、所有事先能察覺的異常（方案 A，第一版）
 * - ask：今日故事、語言／行動協助（含輪椅）、第一句話就主動提問的異常（走錯登機門、行李、換座位、趕到登機門）
 * - need：只有今日故事與語言／行動協助（含輪椅）；其他異常都在掃描後處理（方案 C，使用者選定，預設）
 */
export type TalkRule = 'all' | 'ask' | 'need';
export const TALK_RULE_ISSUES: Record<TalkRule, ReadonlySet<IssueId>> = {
  all: TALK_ISSUES,
  ask: new Set<IssueId>(['wheelchair', 'wrongGate', 'bigBag', 'seatChange', 'late']),
  need: new Set<IssueId>(['wheelchair']),
};
export const DEFAULT_TALK_RULE: TalkRule = 'need'; // 2026-12-02 使用者選定方案 C（PR #10 第一輪 Review 後）

/** 目前使用的規則。網址加 ?talkrule=ask／need 只供 QA 比較，一般遊玩不會帶這個參數。 */
export function currentTalkRule(): TalkRule {
  try {
    const v = new URLSearchParams(location.search).get('talkrule');
    if (v === 'all' || v === 'ask' || v === 'need') return v;
  } catch { /* 非瀏覽器環境 */ }
  return DEFAULT_TALK_RULE;
}

/** 這位旅客是否屬於「需要對話」。以生成時的狀況判斷，問題解決後也不會改變。 */
export function talkRequired(p: TalkPax, rule: TalkRule = currentTalkRule()): boolean {
  return !!p.featured || !!p.need || (!!p.origIssue && TALK_RULE_ISSUES[rule].has(p.origIssue));
}

/** 目前是否必須先對話（需要對話且還沒對話過）。離開櫃檯再回來時不需要重做同一段對話。 */
export function needsTalk(p: TalkPax, rule: TalkRule = currentTalkRule()): boolean {
  return talkRequired(p, rule) && !p.talked;
}

/** 這班一開始就在隊伍裡、需要對話的旅客人數（不含尚未抵達的遲到旅客），用來決定對話任務是否可行。 */
export function talkableCount(pax: TalkPax[], rule: TalkRule = currentTalkRule()): number {
  return pax.filter((p) => talkRequired(p, rule)).length;
}

/** 「與 3 位旅客好好對話」任務的人數；這班需要對話的旅客少於這個數字時，不出這個任務。 */
export const TALK_MISSION_N = 3;
