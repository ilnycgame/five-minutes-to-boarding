// 設計檢查 #6（Iris 2026-12-16：同一時間最多注意三樣東西）：結算畫面「成績 → 收穫 → 細節」的顯示文字。
// 只決定怎麼說明、先說哪一句；不改任何數字的計算（計分、星等、遊戲幣、EXP、成就都在 Game.tsx／engine.ts／progress.ts）。
import type { FlightResult } from './types';
import { NO_SHOW } from './noShow';
import type { CommentKind, CommentLine } from './progress';

/**
 * 第一層只留 1 句評語：依重要性挑（規範缺失 → 處理失誤 → 這班的節奏 → 未抵達 → 滿意度 → 突發事件 → 今日故事 → 聯絡不上），
 * 其餘依原本順序收進細節。
 */
export const COMMENT_PRIORITY: readonly CommentKind[] = ['violation', 'playerDenied', 'pace', 'noShow', 'sat', 'events', 'story', 'unreachable', 'default'];
export function splitComment(lines: readonly CommentLine[]): { headline: string; more: string[] } {
  if (!lines.length) return { headline: '本次登機作業順利結束，辛苦了！', more: [] };
  const rank = (k: CommentKind) => { const i = COMMENT_PRIORITY.indexOf(k); return i < 0 ? COMMENT_PRIORITY.length : i; };
  const top = lines.reduce((best, l) => (rank(l.kind) < rank(best.kind) ? l : best), lines[0]);
  return { headline: top.text, more: lines.filter((l) => l !== top).map((l) => l.text) };
}

/**
 * 成功登機的分母說明。結算的「應登機」＝本班旅客扣掉非本航班（走錯登機門）、依規定不能登機（證件問題），
 * 聯絡不上的旅客本來就不列入；遊戲中「已登機 n／N」的 N 是全部名單，所以要寫清楚差在哪，避免以為少算。
 */
export function boardableNote(r: Pick<FlightResult, 'boardable' | 'redirected' | 'validDenied' | 'unreachable'>): string {
  const ex = [
    r.redirected ? `非本航班 ${r.redirected}` : '',
    r.validDenied ? `證件問題不能登機 ${r.validDenied}` : '',
    r.unreachable ? `聯絡不上 ${r.unreachable}` : '',
  ].filter(Boolean);
  return `應登機 ${r.boardable} 位${ex.length ? `（另有${ex.join('、')}，不計入）` : ''}`;
}

/** 延誤：第一層只在總分旁放一個小提示；明細與公式放在細節 */
export function delayText(r: Pick<FlightResult, 'closeDelay' | 'delayPenalty' | 'overtimeSec' | 'offloadedBags' | 'rebooked'>): { hint: string | null; label: string; detail: string; formula: string; extra: string } | null {
  if (r.closeDelay === undefined) return null;
  const sec = Math.round(r.closeDelay);
  const ot = r.overtimeSec ? Math.round(r.overtimeSec) : 0;
  const after = r.overtimeSec ? Math.round(r.closeDelay - r.overtimeSec) : 0;
  const label = r.overtimeSec ? '延誤' : '關門後延誤';
  const detail = r.overtimeSec ? `延長登機 ${ot} 秒${r.closeDelay - r.overtimeSec >= 0.5 ? `＋關門後 ${after} 秒` : ''}` : '';
  const formula = `前 ${NO_SHOW.DELAY_GRACE_S} 秒不扣分，之後每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}（最多 −${NO_SHOW.DELAY_PENALTY_MAX}）${r.delayPenalty ? `：本班 −${r.delayPenalty} 分，已從總分扣除` : '：本班沒有扣分'}`;
  const extra = [r.offloadedBags ? `卸下行李 ${r.offloadedBags} 件` : '', r.rebooked ? `改搭下一班 ${r.rebooked} 位` : ''].filter(Boolean).join('・');
  return { hint: r.delayPenalty ? `延誤 −${r.delayPenalty}` : null, label: `${label} ${sec} 秒`, detail, formula, extra };
}
