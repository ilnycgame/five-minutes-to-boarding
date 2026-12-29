// Issue #65（Iris 2026-12-22）：輕量版關艙通報＋結算三維評分明細 的單元測試
// npx tsx tools/gate_close_report_breakdown.test.ts
// 1) 名單處理完 → doneAt 鎖定延誤，等玩家按「通報…並關艙」不再增加延誤或扣分
// 2) closeReportSummary：有卸行李／沒卸行李的摘要、按鈕文字、無線電確認
// 3) resultDimensions：準時性／服務品質／安保程序 三塊說明（含舊結果相容）
// 4) 不變量：總分、星等、任務、成就判定完全不受新欄位影響
import { closeReportSummary, closeProgress, delayHint } from '../src/gateCloseView';
import { resultDimensions, DIMENSION_TONE_TEXT } from '../src/resultView';
import { NO_SHOW, allDone, delayPenalty, type CloseRow, type GateClose } from '../src/noShow';
import { computeStars } from '../src/engine';
import { MISSIONS, ACHIEVEMENTS } from '../src/progress';
import { defaultSave } from '../src/save';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

const row = (paxId: number, o: Partial<CloseRow> = {}): CloseRow => {
  const bags = o.bags ?? [];
  return { paxId, name: `旅客${paxId}`, seat: `${paxId}A`, where: 'missing', bags, bagState: o.bagState ?? bags.map(() => 'pending'), checked: true, status: 'open', ...o };
};
const idle = { kind: 'idle' } as const;

// ===== 1) doneAt 鎖定延誤：等通報鍵不多扣 =====
{
  const at = 10_000;
  const c: GateClose = { at, early: false, rows: [row(1, { status: 'pulled' }), row(2, { bags: ['FM 000001', 'FM 000002'], status: 'offloaded', bagState: ['done', 'done'] })] };
  ok('名單處理完：allDone', allDone(c));
  const doneAt = at + 12_000; // 處理完的當下（關門後 12 秒）
  const locked: GateClose = { ...c, doneAt };
  const frozen = delayPenalty((doneAt - at) / 1000);
  const waitShort = delayHint(locked, doneAt + 3_000);
  const waitLong = delayHint(locked, doneAt + 120_000);
  ok('等通報鍵 3 秒與 120 秒：延誤小字不變', waitShort.text === waitLong.text && waitLong.text === `延誤 ${Math.floor(frozen.delaySec)} 秒`, { waitShort, waitLong });
  const reported: GateClose = { ...locked, reportedAt: doneAt + 60_000 };
  ok('按下通報後（reportedAt）延誤仍停在 doneAt', delayHint(reported, doneAt + 61_000).text === waitShort.text);
  ok('延誤扣分只依 doneAt 計算：等待期間 0 額外秒數、0 額外扣分', frozen.delaySec === 12 && frozen.penalty === Math.round((12 - NO_SHOW.DELAY_GRACE_S) * NO_SHOW.DELAY_PENALTY_PER_S), frozen);
  // 暫停時 at 與 doneAt 一起往後延 → 延誤不變
  const shifted: GateClose = { ...locked, at: at + 5_000, doneAt: doneAt + 5_000 };
  ok('暫停平移 at/doneAt：延誤不變', delayHint(shifted, 1e12).text === waitShort.text);
  ok('含延長登機：鎖定後一樣不變', delayHint(locked, doneAt + 1, 20).text === delayHint(locked, doneAt + 90_000, 20).text);
  const p = closeProgress(locked, idle);
  ok('進度行：處理完引導按通報鍵（不再說自動結算）', p.main.includes('通報') && !p.main.includes('自動結算') && !p.main.includes('不用再按'), p);
  const p2 = closeProgress({ at, early: false, rows: [row(1, { status: 'pulled' }), row(2, { bags: ['FM 1'], status: 'offloading', bagState: ['unloading'] })] }, { kind: 'offload', paxId: 2, until: 0, bags: 1, ackAt: [0] });
  ok('進度行：等卸載中也說明卸完要按通報', p2.main.includes('通報') && !p2.main.includes('自動結算'), p2);
}

// ===== 2) closeReportSummary =====
{
  const withBags: GateClose = { at: 0, early: false, rows: [row(1, { status: 'pulled' }), row(2, { bags: ['FM 1', 'FM 2'], status: 'offloaded', bagState: ['done', 'done'] }), row(3, { bags: ['FM 3'], status: 'offloaded', bagState: ['done'] })] };
  const s = closeReportSummary(withBags);
  ok('有卸行李：ready、人數與件數', s.ready && s.pulledCount === 3 && s.offloadedBags === 3, s);
  ok('有卸行李：摘要一行', s.summaryText === '拉客 3 位・卸載行李 3 件', s.summaryText);
  ok('有卸行李：按鈕＝通報裝載組與督導並關艙', s.buttonLabel === '通報裝載組與督導並關艙');
  ok('有卸行李：確認＝裝載組與督導已確認關艙', s.confirmText === '裝載組與督導已確認關艙');
  const noBags: GateClose = { at: 0, early: false, rows: [row(1, { status: 'pulled' }), row(2, { status: 'pulled' })] };
  const n = closeReportSummary(noBags);
  ok('沒卸行李：按鈕＝通報督導並關艙、確認＝督導已確認關艙', n.ready && n.offloadedBags === 0 && n.buttonLabel === '通報督導並關艙' && n.confirmText === '督導已確認關艙', n);
  ok('沒卸行李：摘要不寫「卸載行李 0 件」', n.summaryText === '拉客 2 位・無托運行李需卸載' && !n.summaryText.includes('0 件'), n.summaryText);
  const notYet: GateClose = { at: 0, early: false, rows: [row(1, { status: 'pulled' }), row(2, { bags: ['FM 1', 'FM 2'], status: 'offloading', bagState: ['done', 'unloading'] })] };
  const y = closeReportSummary(notYet);
  ok('還有行李在卸：not ready（按鈕不出現）', !y.ready && y.pulledCount === 1 && y.offloadedBags === 1, y);
  ok('空名單：not ready', !closeReportSummary({ at: 0, early: false, rows: [] }).ready);
}

// ===== 3) resultDimensions =====
const base = (o: Partial<FlightResult> = {}): FlightResult => ({
  dest: { id: 'tyo' } as FlightResult['dest'], faces: [], score: 1500, boarded: 12, referred: 0, boardable: 12, denied: 0, redirected: 0, waitingLeft: 0, noShow: 0, unreachable: 0, manualCalls: 0,
  total: 12, correct: 10, decisions: 10, sat: 90, eventsGood: 2, eventsTotal: 2, violations: 0, stars: 3, coins: 100, xp: 50, early: true, timeLeft: 20, log: [],
  validDenied: 0, playerDenied: 0, talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false, ...o,
});
const byId = (r: FlightResult) => Object.fromEntries(resultDimensions(r).map((d) => [d.id, d]));
const flat = (r: FlightResult) => resultDimensions(r).map((d) => [d.title, d.headline, ...d.items].join('|')).join('\n');
{
  const dims = resultDimensions(base());
  ok('固定 3 塊、順序：準時性 → 服務品質 → 安保程序', dims.length === 3 && dims.map((d) => d.title).join() === '準時性,服務品質,安保程序', dims.map((d) => d.title));
  ok('每塊明細最多 3 行、每個 tone 都有標籤文字', dims.every((d) => d.items.length <= 3 && !!DIMENSION_TONE_TEXT[d.tone]));

  // 乾淨準時班
  const clean = byId(base());
  ok('乾淨準時：準時性良好、提前完成', clean.punctual.tone === 'good' && clean.punctual.headline.includes('準時放行') && clean.punctual.items[0].includes('提前 20 秒'), clean.punctual);
  ok('乾淨準時：服務品質良好', clean.service.tone === 'good' && clean.service.headline.includes('90%') && clean.service.items[0] === '成功登機 12／12 位', clean.service);
  ok('乾淨準時：安保「證件核對零違規・無未到旅客托運異常」', clean.security.tone === 'good' && clean.security.headline === '證件核對零違規・無未到旅客托運異常', clean.security);
  ok('乾淨準時：非提前也寫準時放行', byId(base({ early: false, timeLeft: 0 })).punctual.headline === '準時放行');

  // 卸行李＋通報＋延誤扣分
  const off = byId(base({ early: false, timeLeft: 0, closeDelay: 41.2, delayPenalty: 145, overtimeSec: 30, offloadedBags: 3, pulledPax: 2, gateCloseReported: true, noShow: 1, waitingLeft: 1, boarded: 11 }));
  ok('延誤扣分：準時性待加強、寫秒數與扣分', off.punctual.tone === 'bad' && off.punctual.headline === '延誤 41 秒・扣 145 分', off.punctual);
  ok('延誤扣分：明細拆延長登機＋關門後、附公式', off.punctual.items[0].includes('延長登機 30 秒＋關門後 11 秒') && off.punctual.items[1].includes(`每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}`), off.punctual.items);
  ok('卸行李＋通報：安保寫拉客、卸載件數、已通報裝載組與督導', off.security.tone === 'good' && off.security.items.includes('未到旅客 2 位已拉客・托運行李 3 件已卸載') && off.security.items.includes('已通報裝載組與督導並關艙'), off.security);
  // 寬限內
  const grace = byId(base({ early: false, closeDelay: 3, delayPenalty: 0, pulledPax: 1, offloadedBags: 0, gateCloseReported: true }));
  ok('寬限內：準時性「寬限內無扣分」', grace.punctual.tone === 'ok' && grace.punctual.headline === '寬限內無扣分' && grace.punctual.items.some((x) => x.includes('沒有扣分')), grace.punctual);
  ok('沒卸行李＋通報：已通報督導並關艙', grace.security.items.includes('未到旅客 1 位已拉客・無托運行李需卸載') && grace.security.items.includes('已通報督導並關艙'), grace.security);
  ok('未通報（gateCloseReported=false）：安保標注意', byId(base({ pulledPax: 1, gateCloseReported: false })).security.tone === 'ok');

  // 證件違規
  const vio = byId(base({ violations: 2, validDenied: 1 }));
  ok('違規：安保待加強、寫次數', vio.security.tone === 'bad' && vio.security.headline === '規範缺失 2 次' && vio.security.items.some((x) => x.includes('違規 2 次')), vio.security);
  ok('違規：依規定拒絕登機列為正確處理', vio.security.items.some((x) => x.includes('依規定拒絕登機 1 位')));

  // 特殊旅客＋協尋
  const sp = byId(base({ wheelchairs: 1, strollers: 2, referred: 1, search: 'found' }));
  ok('特殊旅客：輪椅、娃娃車、協助登機合成一行', sp.service.items.some((x) => x === '輪椅交接 1 位・娃娃車機邊托運 2 台・協助登機 1 位'), sp.service.items);
  ok('協尋找到：服務品質寫成功找到', sp.service.items.some((x) => x.includes('成功找到')));
  const sp2 = byId(base({ wheelchairPending: 1, search: 'notFound', sat: 70 }));
  ok('自有輪椅未交接＋協尋沒找到：寫出來、不算良好', sp2.service.tone !== 'good' && sp2.service.items.some((x) => x.includes('自有輪椅未交接 1 位')) && sp2.service.items.some((x) => x.includes('沒有找到')), sp2.service);
  ok('處理失誤未登機：服務品質待加強', byId(base({ playerDenied: 1, boarded: 11, sat: 70 })).service.tone === 'bad');

  // 舊結果（沒有任何新欄位、也沒有可選欄位）
  const legacy = base({ noShow: undefined, unreachable: undefined, manualCalls: undefined });
  for (const k of ['strollers', 'wheelchairs', 'wheelchairPending', 'search', 'closeDelay', 'delayPenalty', 'offloadedBags', 'pulledPax', 'overtimeSec', 'rebooked', 'gateCloseReported'] as const) delete (legacy as Partial<FlightResult>)[k];
  const lt = flat(legacy);
  ok('舊結果：3 塊都能顯示、沒有 undefined／NaN', resultDimensions(legacy).length === 3 && !/undefined|NaN|null/.test(lt), lt);
  ok('舊結果：安保顯示零違規＋無異常', byId(legacy).security.headline === '證件核對零違規・無未到旅客托運異常');
  const legacyClose = base({ early: false, closeDelay: 8, delayPenalty: 12, pulledPax: 1, offloadedBags: 1 });
  const lc = byId(legacyClose);
  ok('舊結果有關艙但沒 gateCloseReported：不寫通報狀態、不扣成注意', lc.security.tone === 'good' && !lc.security.items.some((x) => x.includes('通報')) && !/undefined|NaN/.test(flat(legacyClose)), lc.security);
}

// ===== 4) 不變量：總分、星等、任務、成就 =====
{
  const r0 = base({ early: false, closeDelay: 20, delayPenalty: 60, pulledPax: 2, offloadedBags: 2, sat: 77, correct: 8, violations: 1 });
  const r1 = { ...r0, gateCloseReported: true };
  const r2 = { ...r0, gateCloseReported: false };
  const s0 = computeStars(r0), s1 = computeStars(r1), s2 = computeStars(r2);
  ok('星等與綜合分：gateCloseReported 有無都相同', s0.stars === s1.stars && s1.stars === s2.stars && s0.comp === s1.comp && s1.comp === s2.comp, { s0, s1, s2 });
  const before = JSON.stringify(r1);
  resultDimensions(r1);
  ok('resultDimensions 不改動結果物件（score/stars/coins/xp 不變）', JSON.stringify(r1) === before && r1.score === r0.score && r1.stars === r0.stars && r1.coins === r0.coins && r1.xp === r0.xp);
  ok('任務判定：gateCloseReported 有無都相同', MISSIONS.every((m) => m.check(r0) === m.check(r1) && m.check(r1) === m.check(r2)));
  const sv = defaultSave();
  ok('成就判定：gateCloseReported 有無都相同', ACHIEVEMENTS.every((a) => a.check(r0, sv) === a.check(r1, sv) && a.check(r1, sv) === a.check(r2, sv)));
  // 延誤鎖定 → 扣分只算一次，等按鈕不增加
  const atClose = 0, doneAt = 14_000; // 沒進延長登機：寬限 10 秒（Iris 2026-12-28），14 秒 → −16
  const pen = delayPenalty((doneAt - atClose) / 1000).penalty;
  ok('延誤扣分：處理完當下鎖定（等按鈕前後扣分相同）', pen === delayPenalty((doneAt - atClose) / 1000).penalty && pen === 16, pen);
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
if (fail) process.exit(1);
