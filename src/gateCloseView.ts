// 設計檢查 #5（Iris 2026-12-16：同一時間最多注意三樣東西）：關艙面板「一次一位」的顯示邏輯。
// 只決定畫面要強調誰、進度行怎麼寫；不改任何關艙規則、操作結果、計分或延誤計算（規則都在 noShow.ts）。
import { rowDone, allDone, bagProgress, delayPenalty, delayGraceS, type CloseRow, type CrewTask, type GateClose } from './noShow';

/**
 * 目前要處理的那位旅客（主焦點，同一時間只有一位）：
 * 1. 玩家點開的那位（還沒處理完）
 * 2. 否則：名單上第一位還沒處理的旅客（還沒查托運，或查完還沒拉掉／通知卸載）
 * 3. 都處理過了：第一位還在排隊或卸載中的旅客（顯示行李卸載進度）
 * 4. 全部完成：沒有主焦點
 */
export function focusRowId(rows: readonly CloseRow[], openId: number | null): number | null {
  const picked = openId === null ? undefined : rows.find((r) => r.paxId === openId && !rowDone(r));
  if (picked) return picked.paxId;
  const open = rows.find((r) => r.status === 'open');
  if (open) return open.paxId;
  const busy = rows.find((r) => r.status === 'offloading' || r.status === 'queued');
  return busy ? busy.paxId : null;
}

/** 收成一行時的狀態文字（名字後面那一小段） */
export function rowStatusText(r: CloseRow): string {
  const done = r.bagState.filter((b) => b === 'done').length;
  switch (r.status) {
    case 'open': return !r.checked ? '待查托運' : r.bags.length ? `托運 ${r.bags.length} 件・待通知卸載` : '沒有托運・待拉掉';
    case 'queued': return '排隊等卸載';
    case 'offloading': return `卸載中・已卸載 ${done}／${r.bags.length}`;
    case 'offloaded': return rowDone(r) ? '已卸載・完成拉客' : `卸載中・已卸載 ${done}／${r.bags.length}`;
    case 'pulled': return '已從名單拉掉';
  }
}

/**
 * 進度行（一行）：還有幾位待處理＋機邊同事卸載進度。原本分散在同事狀態列、底部進度列、最下面訊息三處。
 * 同事有空時不顯示同事（只有忙碌時才有用）。
 */
export function closeProgress(c: GateClose, crew: CrewTask): { left: number; main: string; crew: string | null } {
  const left = c.rows.filter((r) => r.status === 'open').length; // 還沒派卸載、也還沒拉掉的旅客
  const prog = bagProgress(c);
  const waiting = prog.total > 0 && prog.done < prog.total;
  const queued = c.rows.filter((r) => r.status === 'queued').length;
  // Issue #65：處理完不再自動結算，改由玩家按「通報…並關艙」（處理完當下延誤就鎖定，等按鈕不會多扣分）
  const main = left ? `還有 ${left} 位待處理` : waiting ? '卸完後按通報關艙' : '全部處理完成・請通報關艙';
  const crewText = waiting || crew.kind === 'offload'
    ? `機邊同事卸載中・已回報 ${prog.done}／${prog.total} 件${queued ? `・${queued} 位排隊` : ''}`
    : null;
  return { left, main, crew: crewText };
}

/**
 * 延誤小字（放在進度行右邊，不顯示扣分；扣分只在結算畫面）。
 * overtimeEntered 必須與計分（Game.tsx finishCloseIfDone）傳給 delayPenalty 的旗標相同：
 * 沒有進入延長登機 → 寬限 10 秒；進入過延長登機 → 寬限 5 秒。未傳時以 overtimeSec > 0 判斷。
 */
export function delayHint(c: GateClose, now: number, overtimeSec = 0, overtimeEntered = overtimeSec > 0): { text: string; over: boolean; label: string } {
  const end = c.doneAt ?? now;
  const sec = (end - c.at) / 1000 + overtimeSec;
  const d = delayPenalty(sec, overtimeEntered);
  const grace = Math.max(0, Math.ceil(delayGraceS(overtimeEntered) - sec));
  const label = overtimeSec ? '延誤（含延長登機）' : '關門後延誤';
  if (!c.doneAt && grace > 0) return { text: `寬限 ${grace} 秒`, over: false, label };
  return { text: `延誤 ${Math.floor(d.delaySec)} 秒`, over: d.penalty > 0, label };
}

/**
 * Issue #65 輕量版關艙通報（Iris 2026-12-22）：名單全部處理完後，底部一行摘要＋一個主按鈕。
 * 有卸行李 → 通報裝載組與督導；沒有卸行李 → 只通報督導。只決定文字，不改延誤或計分。
 */
export function closeReportSummary(c: GateClose): { ready: boolean; pulledCount: number; offloadedBags: number; summaryText: string; buttonLabel: string; confirmText: string } {
  const ready = allDone(c);
  const pulledCount = c.rows.filter(rowDone).length;
  const offloadedBags = c.rows.reduce((a, r) => a + r.bagState.filter((b) => b === 'done').length, 0);
  const summaryText = offloadedBags > 0 ? `拉客 ${pulledCount} 位・卸載行李 ${offloadedBags} 件` : `拉客 ${pulledCount} 位・無托運行李需卸載`;
  const buttonLabel = offloadedBags > 0 ? '通報裝載組與督導並關艙' : '通報督導並關艙';
  const confirmText = offloadedBags > 0 ? '裝載組與督導已確認關艙' : '督導已確認關艙';
  return { ready, pulledCount, offloadedBags, summaryText, buttonLabel, confirmText };
}
