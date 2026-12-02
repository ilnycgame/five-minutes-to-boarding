// ===== 先對話再掃描（Issue #9）=====
// 需要對話的旅客：進櫃檯時只能先「與旅客對話」，完成對話後才開放「掃描登機證」。
// 一般旅客：只有「掃描登機證」，不需要也不能和每位旅客對話（不會因此少拿分數）。
// 對話不取代查驗：對話後仍要掃描登機證、核對航班、組別與資格。
import type { IssueId, Pax } from './types';

/**
 * 在櫃檯前就能從旅客的樣子或第一句話察覺的異常，需要先對話。
 * 「座位重複（dupSeat）」是系統配位衝突，旅客自己不知道（招呼台詞只是「這是我的登機證。」），
 * 要掃描後才會發現，所以不列入，維持掃描時才出現的突發狀況。
 */
export const TALK_ISSUES: ReadonlySet<IssueId> = new Set<IssueId>([
  'wrongGate', 'scanFail', 'bigBag', 'seatChange', 'late', 'passport', 'wheelchair',
]);

type TalkPax = Pick<Pax, 'featured' | 'need' | 'origIssue' | 'talked'>;

/** 這位旅客是否屬於「需要對話」：今日故事 ★、語言／行動協助、事先能察覺的異常。以生成時的狀況判斷，問題解決後也不會改變。 */
export function talkRequired(p: TalkPax): boolean {
  return !!p.featured || !!p.need || (!!p.origIssue && TALK_ISSUES.has(p.origIssue));
}

/** 目前是否必須先對話（需要對話且還沒對話過）。離開櫃檯再回來時不需要重做同一段對話。 */
export function needsTalk(p: TalkPax): boolean {
  return talkRequired(p) && !p.talked;
}

/** 這班一開始就在隊伍裡、需要對話的旅客人數（不含尚未抵達的遲到旅客），用來決定對話任務是否可行。 */
export function talkableCount(pax: TalkPax[]): number {
  return pax.filter(talkRequired).length;
}

/** 「與 3 位旅客好好對話」任務的人數；這班需要對話的旅客少於這個數字時，不出這個任務。 */
export const TALK_MISSION_N = 3;
