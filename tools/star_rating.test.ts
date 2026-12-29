// 星等門檻更新（Iris 2026-12-23）：3 星硬門檻＋結算「未達 3 星原因」提示 的單元測試
// npx esbuild tools/star_rating.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
import { computeStars } from '../src/engine';
import { threeStarMissHint } from '../src/resultView';
import { delayPenalty } from '../src/noShow';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

// 預設：全部滿分 → comp = 1
const base = (o: Partial<FlightResult> = {}): FlightResult => ({
  dest: { id: 'tyo' } as FlightResult['dest'], faces: [], score: 1500, boarded: 12, referred: 0, boardable: 12, denied: 0, redirected: 0, waitingLeft: 0, noShow: 0, unreachable: 0, manualCalls: 0,
  total: 12, correct: 10, decisions: 10, sat: 100, eventsGood: 2, eventsTotal: 2, violations: 0, stars: 3, coins: 100, xp: 50, early: true, timeLeft: 20, log: [],
  validDenied: 0, playerDenied: 0, talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false, ...o,
});
// 模擬遊戲流程：先算星等寫回結果，再算提示
const run = (o: Partial<FlightResult> = {}) => { const r = base(o); const { stars, comp } = computeStars(r); r.stars = stars; return { r, stars, comp, hint: threeStarMissHint(r) }; };

{
  const a = run();
  ok('滿分、零違規、沒延長登機、沒延誤欄位 → 3 星、無提示', a.stars === 3 && a.hint === null, a);
  const pen4 = delayPenalty(4).penalty;
  const b = run({ closeDelay: 4, delayPenalty: pen4 });
  ok('關門後 4 秒（寬限 10 秒內）→ delayPenalty 0 → 3 星、無提示', pen4 === 0 && b.stars === 3 && b.hint === null, { pen4, ...b });
  const c = run({ closeDelay: 5, delayPenalty: delayPenalty(5).penalty, overtimeSec: 0 });
  ok('關門後 5 秒、overtimeSec 0 → 3 星', c.stars === 3 && c.hint === null, c);
  const d = run({ overtimeSec: undefined, delayPenalty: undefined });
  ok('舊結果沒有 overtimeSec／delayPenalty → 視為 0 → 3 星、無提示', d.stars === 3 && d.hint === null, d);
}
{
  const a = run({ overtimeSec: 3, closeDelay: 3, delayPenalty: 0 });
  ok('comp >= 0.84、延長登機 3 秒但延誤沒扣分 → 2 星，提示提延長登機', a.comp >= 0.84 && a.stars === 2 && !!a.hint && a.hint.includes('延長登機') && !a.hint.includes('延誤扣分'), a);
  const b = run({ closeDelay: 14, delayPenalty: delayPenalty(14).penalty }); // 準時關門寬限 10 秒（Iris 2026-12-28），14 秒才會扣分
  ok('comp >= 0.84、沒延長登機、關門後延誤扣分 → 2 星，提示提延誤扣分', b.comp >= 0.84 && (b.r.delayPenalty ?? 0) > 0 && b.stars === 2 && !!b.hint && b.hint.includes('延誤扣分') && !b.hint.includes('延長登機'), b);
  const c = run({ overtimeSec: 12, closeDelay: 15, delayPenalty: delayPenalty(15).penalty });
  ok('comp >= 0.84、延長登機＋延誤扣分 → 2 星，提示兩項都列', c.stars === 2 && c.hint === '未達 3 星原因：進入延長登機、延誤扣分', c);
  const d = run({ violations: 1 });
  ok('comp >= 0.84、違規 1 次 → 2 星，提示提規範違規', d.stars === 2 && !!d.hint && d.hint.includes('規範違規'), d);
  const e = run({ violations: 2 });
  ok('comp >= 0.84、違規 2 次 → 1 星，提示提規範違規', e.stars === 1 && !!e.hint && e.hint.includes('規範違規'), e);
  const f = run({ violations: 1, overtimeSec: 8, closeDelay: 8, delayPenalty: delayPenalty(8, true).penalty }); // 進入延長登機：寬限 5 秒
  ok('三項都有 → 2 星，提示三項都列', f.stars === 2 && f.hint === '未達 3 星原因：進入延長登機、延誤扣分、規範違規 1 次', f);
}
{
  // comp 0.75：correct 1、sat 100、events 1、eff 1/6
  const a = run({ boarded: 2, boardable: 12, overtimeSec: 10, delayPenalty: 20 });
  ok('comp 0.75 → 2 星，comp 本身不到 0.84 → 無提示', Math.abs(a.comp - 0.75) < 1e-9 && a.stars === 2 && a.hint === null, a);
  // comp 0.50：correct 1、sat 100、events 0、eff 0
  const b = run({ eventsGood: 0, boarded: 0, overtimeSec: 10, delayPenalty: 20 });
  ok('comp 0.50 → 1 星，無提示', Math.abs(b.comp - 0.5) < 1e-9 && b.stars === 1 && b.hint === null, b);
  const c = run({ boarded: 2, boardable: 12 });
  ok('comp 0.75、乾淨 → 2 星，無提示', c.stars === 2 && c.hint === null, c);
  const d = run({ violations: 1, boarded: 2, boardable: 12 });
  ok('comp 0.75、違規 1 次 → 2 星，無提示', d.stars === 2 && d.hint === null, d);
}
{
  // 邊界與舊規則保留
  const v2 = run({ violations: 3 });
  ok('違規 >= 2 次一律 1 星', v2.stars === 1, v2);
  const legacy3 = base({ stars: 3, overtimeSec: 10, delayPenalty: 20 });
  ok('舊存檔結果原本是 3 星（舊規則）：不顯示提示，避免和星等矛盾', threeStarMissHint(legacy3) === null);
  const legacy2 = base({ stars: 2 });
  ok('舊結果 2 星但沒有延誤／延長欄位、comp 滿分、零違規：沒有可列原因 → 不顯示', threeStarMissHint(legacy2) === null);
  // 邊界：comp 剛好 0.84（sat 讓 0.22 × sat/100 補到 0.06）→ 仍可 3 星
  const edge = run({ sat: (0.06 / 0.22) * 100 });
  ok('comp 剛好 0.84、乾淨 → 3 星、無提示', Math.abs(edge.comp - 0.84) < 1e-9 && edge.stars === 3 && edge.hint === null, edge.comp);
  const edge2 = run({ sat: (0.06 / 0.22) * 100 - 0.01 });
  ok('comp 略低於 0.84、乾淨 → 2 星、無提示', edge2.comp < 0.84 && edge2.stars === 2 && edge2.hint === null, edge2.comp);
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
if (fail) process.exit(1);
