// 設計檢查 #5（關艙面板一次一位）、#6（結算三層、分母說明、單句評語）的顯示邏輯測試：
// npx tsx tools/gate_close_result_view.test.ts
// 只測畫面要強調誰、文字怎麼寫；計分、延誤、關艙規則不在這裡改（noshow.test.ts、overtime.test.ts 已涵蓋）
import { focusRowId, rowStatusText, closeProgress, delayHint } from '../src/gateCloseView';
import { splitComment, boardableNote, delayText, COMMENT_PRIORITY } from '../src/resultView';
import { commentLines, makeComment, type CommentLine } from '../src/progress';
import { NO_SHOW, type CloseRow, type GateClose, type CrewTask } from '../src/noShow';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

const row = (paxId: number, o: Partial<CloseRow> = {}): CloseRow => {
  const bags = o.bags ?? [];
  return { paxId, name: `旅客${paxId}`, seat: `${paxId}A`, where: 'missing', bags, bagState: o.bagState ?? bags.map(() => 'pending'), checked: false, status: 'open', ...o };
};
const idle: CrewTask = { kind: 'idle' };

// ===== #5 關艙面板：目前處理的那位 =====
{
  const rows = [row(1), row(2, { bags: ['FM 1', 'FM 2'] }), row(3)];
  ok('一開始：主焦點是名單第一位（還沒查托運）', focusRowId(rows, null) === 1);
  ok('玩家點開別人：主焦點換成那位（仍可以任意順序處理）', focusRowId(rows, 3) === 3);
  ok('點開的旅客不在名單：退回第一位待處理', focusRowId(rows, 99) === 1);
  const r2 = [row(1, { status: 'pulled', checked: true }), row(2, { bags: ['FM 1'], checked: true, status: 'offloading', bagState: ['unloading'] }), row(3)];
  ok('處理完的旅客不再是焦點：自動換到下一位待處理（跳過卸載中的）', focusRowId(r2, null) === 3 && focusRowId(r2, 1) === 3);
  ok('點開卸載中的旅客：可以看他的卸載進度', focusRowId(r2, 2) === 2);
  const r3 = [row(1, { status: 'pulled', checked: true }), row(2, { bags: ['FM 1'], checked: true, status: 'offloading', bagState: ['unloading'] })];
  ok('只剩卸載中：焦點留在卸載中的旅客（顯示行李進度）', focusRowId(r3, null) === 2);
  const r4 = [row(1, { status: 'pulled', checked: true }), row(2, { bags: ['FM 1'], checked: true, status: 'offloaded', bagState: ['done'] })];
  ok('全部完成：沒有焦點', focusRowId(r4, null) === null && focusRowId(r4, 2) === null);
  ok('排隊中也算等待卸載的焦點', focusRowId([row(1, { status: 'pulled' }), row(2, { bags: ['FM 1'], status: 'queued', checked: true })], null) === 2);
}

// ===== #5 收成一行的狀態文字 =====
ok('狀態：還沒查', rowStatusText(row(1)) === '待查托運');
ok('狀態：查完、有托運', rowStatusText(row(1, { checked: true, bags: ['a', 'b'] })) === '托運 2 件・待通知卸載');
ok('狀態：查完、沒托運', rowStatusText(row(1, { checked: true })) === '沒有托運・待拉掉');
ok('狀態：排隊', rowStatusText(row(1, { checked: true, bags: ['a'], status: 'queued' })) === '排隊等卸載');
ok('狀態：卸載中（含「已卸載」進度）', rowStatusText(row(1, { checked: true, bags: ['a', 'b'], status: 'offloading', bagState: ['done', 'unloading'] })) === '卸載中・已卸載 1／2');
ok('狀態：完成', rowStatusText(row(1, { checked: true, bags: ['a'], status: 'offloaded', bagState: ['done'] })) === '已卸載・完成拉客' && rowStatusText(row(1, { status: 'pulled' })) === '已從名單拉掉');

// ===== #5 進度行 =====
{
  const c: GateClose = { at: 0, early: false, rows: [row(1), row(2, { bags: ['a', 'b'], checked: true, status: 'offloading', bagState: ['done', 'unloading'] }), row(3, { bags: ['c'], checked: true, status: 'queued' })] };
  const crew: CrewTask = { kind: 'offload', paxId: 2, until: 0, ackAt: [0, 0] } as unknown as CrewTask;
  const p = closeProgress(c, crew);
  ok('進度行：還有幾位＋同事卸載進度＋排隊人數合成一行', p.left === 1 && p.main === '還有 1 位待處理' && p.crew === '機邊同事卸載中・已回報 1／3 件・1 位排隊', p);
  const c2: GateClose = { ...c, rows: [row(1, { status: 'pulled' }), c.rows[1]] };
  const p2 = closeProgress(c2, crew);
  ok('進度行：都派出去了 → 卸完後按通報關艙（Issue #65 不再自動結算）', p2.left === 0 && p2.main.includes('通報') && !p2.main.includes('自動結算') && p2.crew === '機邊同事卸載中・已回報 1／2 件', p2);
  const p3 = closeProgress({ at: 0, early: false, rows: [row(1), row(2)] }, idle);
  ok('進度行：同事有空時不顯示同事', p3.crew === null && p3.main === '還有 2 位待處理', p3);
  const p4 = closeProgress({ at: 0, early: false, rows: [row(1, { status: 'pulled' })], doneAt: 1 }, idle);
  ok('進度行：全部完成 → 引導按通報鍵', p4.main.startsWith('全部處理完成') && p4.main.includes('通報') && p4.crew === null, p4);
}

// ===== #5 延誤小字（不顯示扣分） =====
{
  const c: GateClose = { at: 1000, early: false, rows: [row(1)] };
  ok('延誤：寬限內顯示剩幾秒', delayHint(c, 1000 + 2000).text === `寬限 ${NO_SHOW.DELAY_GRACE_S - 2} 秒` && !delayHint(c, 3000).over);
  const h = delayHint(c, 1000 + 31_400);
  ok('延誤：超過寬限顯示秒數（整數）、不含扣分', h.text === '延誤 31 秒' && h.over && !h.text.includes('分'), h);
  ok('延誤：含延長登機的秒數', delayHint(c, 1000 + 1000, 30).text === '延誤 31 秒' && delayHint(c, 2000, 30).label.includes('延長登機'));
  ok('延誤：完成後停在完成時間', delayHint({ ...c, doneAt: 1000 + 10_000 }, 1e9).text === '延誤 10 秒');
}

// ===== #6 單句評語 =====
const base = (o: Partial<FlightResult> = {}): FlightResult => ({
  dest: { id: 'par' } as FlightResult['dest'], faces: [], score: 900, boarded: 12, referred: 0, boardable: 13, denied: 0, redirected: 1, waitingLeft: 1, noShow: 0, unreachable: 1, manualCalls: 0,
  total: 14, correct: 10, decisions: 10, sat: 70, eventsGood: 0, eventsTotal: 0, violations: 0, stars: 2, coins: 100, xp: 50, early: false, timeLeft: 0, log: [],
  validDenied: 0, playerDenied: 0, talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false, ...o,
});
{
  const L = (kind: CommentLine['kind']): CommentLine => ({ kind, text: kind });
  ok('評語：規範缺失最優先', splitComment([L('pace'), L('sat'), L('violation')]).headline === 'violation');
  ok('評語：處理失誤排在節奏、滿意度前面', splitComment([L('pace'), L('sat'), L('playerDenied')]).headline === 'playerDenied');
  ok('評語：故事、聯絡不上說明不會搶第一句', splitComment([L('story'), L('unreachable'), L('sat')]).headline === 'sat');
  const sp = splitComment([L('sat'), L('pace'), L('story')]);
  ok('評語：只留 1 句，其餘依原順序收進細節', sp.headline === 'pace' && JSON.stringify(sp.more) === '["sat","story"]', sp);
  ok('評語：空的時候有預設句', splitComment([]).headline.length > 0 && splitComment([]).more.length === 0);
  ok('評語：每一種都有排序', (['violation', 'pace', 'sat', 'events', 'playerDenied', 'noShow', 'unreachable', 'story', 'default'] as const).every((k) => COMMENT_PRIORITY.includes(k)));
  // makeComment 與原本一致（最多 3 句、順序相同）；commentLines 不截斷
  const r = base({ violations: 1, sat: 50, playerDenied: 1, noShow: 1, unreachable: 1, stories: [{ title: 't', text: '好結局', good: true }] });
  const all = commentLines(r);
  ok('評語：commentLines 保留全部、makeComment 仍是前 3 句', all.length === 6 && JSON.stringify(makeComment(r)) === JSON.stringify(all.slice(0, 3).map((l) => l.text)), all.map((l) => l.kind));
  const s2 = splitComment(all);
  ok('評語：實際結果 → 第一句是規範缺失，其他 5 句在細節', s2.headline.includes('不符合規定') && s2.more.length === 5, s2);
  ok('評語：沒有特別狀況 → 一句預設', splitComment(commentLines(base({ boarded: 9, boardable: 13, unreachable: 0 }))).headline.length > 0);
}

// ===== #6 分母說明 =====
ok('分母：應登機＋排除的人數寫清楚', boardableNote(base()) === '應登機 13 位（另有非本航班 1、聯絡不上 1，不計入）', boardableNote(base()));
ok('分母：證件問題也列出', boardableNote(base({ redirected: 0, validDenied: 2, unreachable: 0 })) === '應登機 13 位（另有證件問題不能登機 2，不計入）');
ok('分母：沒有排除時只寫應登機', boardableNote(base({ redirected: 0, unreachable: 0 })) === '應登機 13 位');
ok('分母：說明的數字就是結算的分母（不另外計算）', boardableNote(base({ boardable: 7 })).startsWith('應登機 7 位'));

// ===== #6 延誤：第一層小提示、細節放公式 =====
ok('延誤：沒有關門流程也沒有延長登機 → 不顯示', delayText(base()) === null);
{
  const d = delayText(base({ closeDelay: 41.2, delayPenalty: 145, overtimeSec: 30, offloadedBags: 3, rebooked: 1 }))!;
  ok('延誤：總分旁只放「延誤 −N」', d.hint === '延誤 −145', d);
  ok('延誤：細節有延長登機＋關門後、卸行李與改搭', d.label === '延誤 41 秒' && d.detail === '延長登機 30 秒＋關門後 11 秒' && d.extra === '卸下行李 3 件・改搭下一班 1 位', d);
  ok('延誤：公式用 noShow.ts 的數值，扣分沿用結算結果', d.formula.includes(`前 ${NO_SHOW.OVERTIME_DELAY_GRACE_S} 秒不扣分`) && d.formula.includes(`每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}`) && d.formula.includes(`−${NO_SHOW.DELAY_PENALTY_MAX}`) && d.formula.includes('−145 分'), d.formula);
  const d2 = delayText(base({ closeDelay: 3, delayPenalty: 0, offloadedBags: 0 }))!;
  ok('延誤：寬限內沒扣分 → 總分旁不放提示，細節寫「關門後延誤」', d2.hint === null && d2.label === '關門後延誤 3 秒' && d2.detail === '' && d2.formula.includes('沒有扣分'), d2);
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
if (fail) process.exit(1);
