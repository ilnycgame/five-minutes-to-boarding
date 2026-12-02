// 先對話再掃描（Issue #9）規則與生成分布測試：
// npx esbuild tools/talk_flow.test.ts --bundle --platform=node --loader:.png=empty | node
import { talkRequired, needsTalk, talkableCount, TALK_ISSUES, TALK_MISSION_N, DEFAULT_TALK_RULE } from '../src/talk';
import { generateFlight } from '../src/engine';
import { pickMissions, MISSIONS, ACHIEVEMENTS } from '../src/progress';
import { getDialog } from '../src/dialogs';
import { DESTS } from '../src/data';
import { defaultSave } from '../src/save';
import type { IssueId, Pax } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const P = (o: Partial<Pax>) => ({ featured: undefined, need: null, origIssue: null, talked: false, ...o }) as Pax;

// ---- 規則 ----
ok('一般旅客（無故事、無異常、無需求）：不需要對話', !talkRequired(P({})) && !needsTalk(P({})));
ok('今日故事旅客：需要對話', talkRequired(P({ featured: 'grandma' })));
ok('語言協助旅客：需要對話', talkRequired(P({ need: 'language' })));
ok('行動協助（長者）旅客：需要對話', talkRequired(P({ need: 'elderly' })));
const ALL: IssueId[] = ['wrongGate', 'scanFail', 'dupSeat', 'bigBag', 'seatChange', 'late', 'passport', 'wheelchair'];
ok('預設為使用者選定的方案 C（只有故事與協助需求）', DEFAULT_TALK_RULE === 'need');
for (const i of ALL) {
  if (i === 'wheelchair') ok('輪椅協助（行動需求）：需要對話', talkRequired(P({ origIssue: i })));
  else ok(`異常 ${i}（非今日故事）：不需要先對話，掃描後以事件處理`, !talkRequired(P({ origIssue: i })));
}
ok('今日故事＋異常（帶著孩子旅行的家長＋座位重複）：因為是今日故事，仍需要對話', talkRequired(P({ featured: 'family_trip', origIssue: 'dupSeat' })));
ok('今日故事＋趕到登機門：需要對話', talkRequired(P({ featured: 'business_trip', origIssue: 'late' })));
ok('對話過的旅客：不需要重做（離開櫃檯再回來也一樣）', !needsTalk(P({ need: 'language', talked: true })));
ok('方案 A（比較用）：事先能察覺的異常都需要對話、座位重複除外', ALL.every((i) => talkRequired(P({ origIssue: i }), 'all') === (i !== 'dupSeat')));
ok('方案 B（比較用）：只有主動提問的異常需要對話', !talkRequired(P({ origIssue: 'passport' }), 'ask') && talkRequired(P({ origIssue: 'bigBag' }), 'ask'));
ok('需要對話的異常都有專屬對話內容（不會落到一般旅客的「可以登機了嗎？」）', [...TALK_ISSUES].every((i) => !getDialog(P({ origIssue: i, issue: i, kind: 'leisure', group: 1, dest: '東京' } as Partial<Pax>), { groupOpen: true, group: 1 }).line.includes('可以登機了嗎')));
ok('每段對話都有 3 個選項（最佳／普通／不佳各一）', [...TALK_ISSUES].every((i) => { const d = getDialog(P({ origIssue: i, issue: i, kind: 'leisure', group: 1, dest: '東京' } as Partial<Pax>), { groupOpen: true, group: 1 }); return d.options.length === 3 && ['best', 'ok', 'bad'].every((g) => d.options.some((o) => o.good === g)); }));

// ---- 任務：需要對話的旅客不足時不出對話任務 ----
let bad = 0;
for (let i = 0; i < 3000; i++) { const t = i % 6; const m = pickMissions(1 + (i % 4), t); if (t < TALK_MISSION_N && m.includes('talk3')) bad++; }
ok(`需要對話的旅客少於 ${TALK_MISSION_N} 位：不會出「好好對話」任務`, bad === 0, bad);
let seen = 0; for (let i = 0; i < 3000; i++) if (pickMissions(2, 5).includes('talk3')) seen++;
ok('需要對話的旅客足夠時：對話任務仍會出現', seen > 0, seen);
ok('任務人數與門檻一致', MISSIONS.find((m) => m.id === 'talk3')!.title.includes(String(TALK_MISSION_N)));
ok('職級 0：沒有每班任務（維持原規則）', pickMissions(0, 9).length === 0);
ok('成就「好好說話」仍存在（單班 4 位以上，可在大航班達成）', !!ACHIEVEMENTS.find((a) => a.id === 'listener'));

// ---- 生成分布：每班需要對話的人數 ----
const N = 2000, save = defaultSave(), rows: string[] = [];
for (const rank of [0, 1, 2, 4]) {
  for (const d of DESTS) {
    if (d.minRank > rank) continue;
    let sum = 0, ge3 = 0, ge4 = 0, featuredNoTalk = 0, mis = 0, firstTalk = 0;
    for (let i = 0; i < N; i++) {
      const f = generateFlight(d, save, rank);
      const c = talkableCount(f.pax);
      sum += c; if (c >= TALK_MISSION_N) ge3++; if (c >= 4) ge4++;
      if (f.pax.some((p) => p.featured && !talkRequired(p))) featuredNoTalk++;
      if (pickMissions(rank, c).includes('talk3') && c < TALK_MISSION_N) mis++;
      if (talkRequired(f.pax[0])) firstTalk++;
    }
    rows.push(`| ${d.city} | ${rank} | ${d.pax} | ${(sum / N).toFixed(1)} | ${(ge3 / N * 100).toFixed(0)}% | ${(ge4 / N * 100).toFixed(0)}% | ${(firstTalk / N * 100).toFixed(0)}% |`);
    ok(`${d.city} 職級 ${rank}：今日故事旅客都需要對話`, featuredNoTalk === 0);
    ok(`${d.city} 職級 ${rank}：不會出現做不到的對話任務`, mis === 0);
  }
}
console.log('\n| 航線 | 職級 | 旅客數 | 平均需要對話 | ≥3 位（可出對話任務） | ≥4 位（成就可達成） | 第 1 位旅客需要對話 |\n|---|---|---|---|---|---|---|\n' + rows.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
