// 關門後卸行李延誤寬限 5 → 10 秒（Iris 2026-12-28 核准，12/28 香港試玩）單元測試：
// - 沒有進入延長登機就關門的班次：寬限 10 秒（只放寬準時關門）。
// - 進入過延長登機的班次：寬限維持 5 秒，延長登機（含延長登機＋關門後合併）的計分與以前完全相同。
// - 計分（Game.tsx）、關艙面板的剩餘寬限（gateCloseView.ts delayHint）、結算說明（resultView.ts）用同一個寬限。
// - 卸行李時間 5 秒、每秒 −4、上限 250、曼谷 225 秒都不變。
// npx esbuild tools/delay_grace.test.ts --bundle --platform=node --format=esm --loader:.png=empty --loader:.webp=empty --outfile=tools/.delay_grace.test.mjs && node tools/.delay_grace.test.mjs; rm -f tools/.delay_grace.test.mjs
import { readFileSync } from 'fs';
import { NO_SHOW, delayPenalty, delayGraceS, type GateClose, type CloseRow } from '../src/noShow';
import { delayHint } from '../src/gateCloseView';
import { delayText, resultDimensions, threeStarMissHint, resultGraceS } from '../src/resultView';
import { computeStars } from '../src/engine';
import { DESTS } from '../src/data';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || info === '' ? '' : '  ' + JSON.stringify(info))); if (!c) fail++; };

// 5 秒以前的公式（12/28 之前）：用來證明延長登機的計分完全不變
const oldPenalty = (sec: number) => Math.min(250, Math.round(Math.max(0, Math.max(0, sec) - 5) * 4));

// ---- 常數 ----
ok('寬限：準時關門 10 秒、進入延長登機 5 秒', NO_SHOW.DELAY_GRACE_S === 10 && NO_SHOW.OVERTIME_DELAY_GRACE_S === 5 && delayGraceS(false) === 10 && delayGraceS(true) === 5);
ok('不變：卸行李 5 秒（實際）、每秒 −4、上限 250', NO_SHOW.OFFLOAD_MS === 5000 && NO_SHOW.DELAY_PENALTY_PER_S === 4 && NO_SHOW.DELAY_PENALTY_MAX === 250);
ok('不變：曼谷倒數 225 秒', DESTS.find((d) => d.id === 'bkk')?.flightSec === 225, DESTS.find((d) => d.id === 'bkk')?.flightSec);
ok('delayPenalty 未傳旗標時視為沒有進入延長登機（10 秒）', delayPenalty(10).penalty === 0 && delayPenalty(11).penalty === 4);

// ---- 沒有進入延長登機：卸行李總共 9 秒 → 不扣分、可拿 3 星 ----
const base = (o: Partial<FlightResult> = {}): FlightResult => ({
  dest: { id: 'bkk' } as FlightResult['dest'], faces: [], score: 1500, boarded: 12, referred: 0, boardable: 12, denied: 0, redirected: 0, waitingLeft: 0, noShow: 1, unreachable: 1, manualCalls: 1,
  total: 12, correct: 10, decisions: 10, sat: 100, eventsGood: 2, eventsTotal: 2, violations: 0, stars: 3, coins: 100, xp: 50, early: false, timeLeft: 0, log: [],
  validDenied: 0, playerDenied: 0, talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false, ...o,
});
const result = (o: Partial<FlightResult>) => { const r = base(o); r.stars = computeStars(r).stars; return r; };
{
  const d = delayPenalty(9, false);
  ok('無延長登機＋卸行李 9 秒 → 延誤 9 秒、不扣分', d.delaySec === 9 && d.penalty === 0, d);
  const r = result({ closeDelay: d.delaySec, delayPenalty: d.penalty, overtimeSec: undefined, overtimeEntered: false, offloadedBags: 1 });
  ok('無延長登機＋卸行李 9 秒 → 3 星、沒有「未達 3 星」提示', r.stars === 3 && threeStarMissHint(r) === null, { stars: r.stars, hint: threeStarMissHint(r) });
  const t = delayText(r)!;
  ok('結算說明：寫「前 10 秒不扣分」、本班沒有扣分', t.formula.startsWith('前 10 秒不扣分') && t.formula.includes('本班沒有扣分') && t.hint === null, t);
  const p = resultDimensions(r).find((x) => x.id === 'punctual')!;
  ok('準時性：「寬限內無扣分」，明細寫 10 秒寬限', p.headline === '寬限內無扣分' && p.items.some((x) => x.includes('前 10 秒寬限內')), p);
  ok('剛好 10 秒 → 不扣分、3 星', delayPenalty(10, false).penalty === 0 && result({ closeDelay: 10, delayPenalty: 0, overtimeEntered: false }).stars === 3);
}

// ---- 沒有進入延長登機：超過 10 秒 → 扣分（最多 2 星） ----
{
  const d = delayPenalty(10.5, false);
  ok('無延長登機 10.5 秒 → 扣 2 分', d.penalty === 2, d);
  const d2 = delayPenalty(14, false);
  ok('無延長登機 14 秒 → 扣 16 分（每秒 −4）', d2.penalty === 16, d2);
  const r = result({ closeDelay: 14, delayPenalty: d2.penalty, overtimeEntered: false });
  ok('無延長登機 14 秒 → 有延誤扣分，最多 2 星，提示寫延誤扣分', r.stars <= 2 && (threeStarMissHint(r) || '').includes('延誤扣分'), { stars: r.stars, hint: threeStarMissHint(r) });
  const t = delayText(r)!;
  ok('結算說明：前 10 秒不扣分，本班 −16', t.formula.startsWith('前 10 秒不扣分') && t.formula.includes('−16 分') && t.hint === '延誤 −16', t);
  ok('上限仍是 250', delayPenalty(500, false).penalty === 250);
}

// ---- 進入延長登機：計分與以前（5 秒寬限）完全相同 ----
{
  const secs = [0, 1, 3, 4.9, 5, 5.2, 6, 9, 10, 12.3, 15, 20, 30, 41.2, 60, 67.5, 75, 120, 500];
  const diff = secs.filter((s) => delayPenalty(s, true).penalty !== oldPenalty(s) || delayPenalty(s, true).delaySec !== Math.round(s * 10) / 10);
  ok('進入延長登機：各種延誤秒數的扣分與 5 秒寬限公式完全相同', diff.length === 0, diff);
  ok('進入延長登機：延誤 9 秒（例：延長登機 6 秒＋關門後 3 秒）→ 照舊扣 16 分', delayPenalty(9, true).penalty === 16);
  const r = result({ closeDelay: 9, delayPenalty: delayPenalty(9, true).penalty, overtimeSec: 6, overtimeEntered: true });
  ok('進入延長登機 → 2 星（與以前相同）', r.stars === 2, r.stars);
  const t = delayText(r)!;
  ok('進入延長登機的結算說明：寫「前 5 秒不扣分」', t.formula.startsWith('前 5 秒不扣分') && t.formula.includes('−16 分'), t);
  const p = resultDimensions(r).find((x) => x.id === 'punctual')!;
  ok('進入延長登機的準時性明細：前 5 秒不扣分', p.items.some((x) => x.startsWith('前 5 秒不扣分')), p);
  // 舊結果沒有 overtimeEntered：看 overtimeSec
  ok('舊結果沒有 overtimeEntered：overtimeSec > 0 視為進入延長登機（5 秒）', resultGraceS({ overtimeSec: 3 }) === 5 && resultGraceS({}) === 10 && resultGraceS({ overtimeEntered: true, overtimeSec: 0 }) === 5);
}

// ---- 關艙面板的剩餘寬限顯示與計分一致 ----
const row = (): CloseRow => ({ paxId: 1, name: '測試', bags: ['FM 000001'], checked: true, status: 'offloading', bagState: ['unloading'] } as CloseRow);
{
  const c: GateClose = { at: 1000, early: false, rows: [row()] };
  ok('面板（無延長登機）：關門後 2 秒 → 寬限 8 秒', delayHint(c, 1000 + 2000).text === '寬限 8 秒' && !delayHint(c, 3000).over);
  ok('面板（無延長登機）：關門後 9 秒 → 仍在寬限（剩 1 秒）', delayHint(c, 1000 + 9000).text === '寬限 1 秒');
  ok('面板（無延長登機）：關門後 10 秒 → 延誤 10 秒、不標扣分', (() => { const h = delayHint(c, 1000 + 10_000); return h.text === '延誤 10 秒' && !h.over; })());
  ok('面板（無延長登機）：關門後 11 秒 → 延誤、標紅（與計分 −4 一致）', delayHint(c, 1000 + 11_000).over && delayPenalty(11, false).penalty === 4);
  // 進入延長登機但延長登機秒數為 0（剛進就結束）：仍是 5 秒寬限
  ok('面板（進入延長登機、0 秒）：關門後 2 秒 → 寬限 3 秒（與以前相同）', delayHint(c, 1000 + 2000, 0, true).text === '寬限 3 秒');
  ok('面板（進入延長登機、0 秒）：關門後 6 秒 → 延誤、標紅', delayHint(c, 1000 + 6000, 0, true).over && delayPenalty(6, true).penalty === 4);
  ok('面板（延長登機 30 秒）：直接顯示延誤 31 秒、標紅', (() => { const h = delayHint(c, 2000, 30); return h.text === '延誤 31 秒' && h.over && h.label.includes('延長登機'); })());
  // 逐秒比對：面板「是否標紅」與計分「是否扣分」一致，「寬限 N 秒」只在計分寬限內出現
  const bad: unknown[] = [];
  for (const ot of [false, true]) for (let ms = 0; ms <= 20_000; ms += 250) {
    const h = delayHint(c, 1000 + ms, 0, ot); const pen = delayPenalty(ms / 1000, ot).penalty;
    if (h.over !== pen > 0) bad.push({ ot, ms, h, pen });
    if (h.text.startsWith('寬限') && ms / 1000 >= delayGraceS(ot)) bad.push({ ot, ms, h, grace: delayGraceS(ot) });
  }
  ok('面板逐 0.25 秒：標紅＝有扣分、寬限顯示＝計分寬限（有／無延長登機）', bad.length === 0, bad.slice(0, 3));
  const done: GateClose = { ...c, doneAt: 1000 + 9000 };
  ok('面板：處理完時停在完成時間（9 秒 → 延誤 9 秒、不標紅）', (() => { const h = delayHint(done, 1e9); return h.text === '延誤 9 秒' && !h.over; })());
}

// ---- Game.tsx：計分與面板傳同一個旗標（!!g.ot） ----
{
  const game = readFileSync(new URL('../src/screens/Game.tsx', import.meta.url), 'utf8');
  ok('Game：關艙處理完的延誤用 delayPenalty(…, !!g.ot)', /delayPenalty\(\(c\.doneAt - c\.at\) \/ 1000 \+ \(g\.otSec \?\? 0\), !!g\.ot\)/.test(game));
  ok('Game：只有延長登機（沒有關艙）的延誤用 5 秒寬限（delayPenalty(g.otSec, true)）', /delayPenalty\(g\.otSec, true\)/.test(game));
  ok('Game：關艙面板傳 overtimeEntered={!!g.ot}', /overtimeEntered=\{!!g\.ot\}/.test(game));
  ok('Game：結果的 overtimeEntered 也是 !!g.ot', /overtimeEntered: !!g\.ot/.test(game));
  ok('Game：沒有其他未傳旗標的 delayPenalty 呼叫', (game.match(/delayPenalty\(/g) || []).length === 2, (game.match(/delayPenalty\([^)]*\)/g) || []));
  const panel = readFileSync(new URL('../src/screens/GateClosePanel.tsx', import.meta.url), 'utf8');
  ok('GateClosePanel：delayHint 傳 overtimeEntered', /delayHint\(close, now, overtimeSec, overtimeEntered\)/.test(panel));
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
