// PR #10 第一輪 Review：比較三種「需要先對話」範圍（all／ask／need）
// npx esbuild tools/talk_rule_compare.test.ts --bundle --platform=node --loader:.png=empty | node
// 每條航線、職級各生成 3,000 班，統計需要對話的人數與比例、任務／成就可行性、異常的對話內容覆蓋率。
import { talkRequired, talkableCount, TALK_RULE_ISSUES, TALK_MISSION_N, type TalkRule } from '../src/talk';
import { generateFlight } from '../src/engine';
import { pickMissions } from '../src/progress';
import { DESTS } from '../src/data';
import { defaultSave } from '../src/save';
import type { IssueId } from '../src/types';

const RULES: TalkRule[] = ['all', 'ask', 'need'];
const NAME: Record<TalkRule, string> = { all: 'A 全部可察覺異常（目前）', ask: 'B 主動提問＋需求', need: 'C 只有故事與協助需求' };
const ISSUE_NAME: Record<IssueId, string> = { wrongGate: '走錯登機門', scanFail: '掃描失敗', dupSeat: '座位重複', bigBag: '行李超出限制', seatChange: '要求換座位', late: '趕到登機門', passport: '找不到護照', wheelchair: '輪椅協助' };
const N = 3000, save = defaultSave();
let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { if (!c) { console.log('FAIL ' + n + '  ' + JSON.stringify(info)); fail++; } };

console.log('### 各航線：每班需要先對話的人數（比例）\n');
console.log('| 航線（旅客數） | 職級 | ' + RULES.map((r) => NAME[r]).join(' | ') + ' |');
console.log('|---|---|' + RULES.map(() => '---|').join(''));
const agg: Record<TalkRule, { talk: number; pax: number; ge3: number; ge4: number; flights: number; issues: number; issuesTalk: number; mis: number }> = {} as never;
RULES.forEach((r) => (agg[r] = { talk: 0, pax: 0, ge3: 0, ge4: 0, flights: 0, issues: 0, issuesTalk: 0, mis: 0 }));
const perIssue: Record<string, number> = {};
for (const rank of [1, 4]) {
  for (const d of DESTS) {
    if (d.minRank > rank) continue;
    const s: Record<TalkRule, { talk: number; pax: number }> = {} as never;
    RULES.forEach((r) => (s[r] = { talk: 0, pax: 0 }));
    for (let i = 0; i < N; i++) {
      const f = generateFlight(d, save, rank);
      const everyone = [...f.pax, ...f.late];
      for (const r of RULES) {
        const c = talkableCount(f.pax, r), cAll = everyone.filter((p) => talkRequired(p, r)).length;
        s[r].talk += cAll; s[r].pax += everyone.length;
        const a = agg[r]; a.talk += cAll; a.pax += everyone.length; a.flights++;
        if (c >= TALK_MISSION_N) a.ge3++; if (c >= 4) a.ge4++;
        if (pickMissions(rank, c).includes('talk3') && c < TALK_MISSION_N) a.mis++;
        everyone.forEach((p) => { if (p.origIssue) { a.issues++; if (talkRequired(p, r)) a.issuesTalk++; } });
      }
      everyone.forEach((p) => { if (p.origIssue && !p.featured) perIssue[p.origIssue] = (perIssue[p.origIssue] || 0) + 1; });
    }
    console.log(`| ${d.city}（${d.pax}） | ${rank} | ` + RULES.map((r) => `${(s[r].talk / N).toFixed(1)} 位（${Math.round(s[r].talk / s[r].pax * 100)}%）`).join(' | ') + ' |');
  }
}
console.log('\n### 全部航線合計\n');
console.log('| 項目 | ' + RULES.map((r) => NAME[r]).join(' | ') + ' |');
console.log('|---|' + RULES.map(() => '---|').join(''));
const row = (label: string, f: (r: TalkRule) => string) => console.log(`| ${label} | ` + RULES.map(f).join(' | ') + ' |');
row('需要先對話的旅客比例', (r) => `${Math.round(agg[r].talk / agg[r].pax * 100)}%`);
row('有異常的旅客中，先對話的比例', (r) => `${Math.round(agg[r].issuesTalk / agg[r].issues * 100)}%`);
row('可以出「好好對話」任務的班（≥ 3 位）', (r) => `${Math.round(agg[r].ge3 / agg[r].flights * 100)}%`);
row('成就「好好說話」可達成的班（≥ 4 位）', (r) => `${Math.round(agg[r].ge4 / agg[r].flights * 100)}%`);
row('出現做不到的對話任務', (r) => `${agg[r].mis} 班`);
console.log('\n### 異常的對話內容覆蓋（非今日故事的旅客）\n');
console.log('| 異常 | 第一句話 | 出現比例 | ' + RULES.map((r) => NAME[r]).join(' | ') + ' |');
console.log('|---|---|---|' + RULES.map(() => '---|').join(''));
const LINE: Record<IssueId, string> = { wrongGate: '請問這裡是去○○嗎？', scanFail: '我的登機證在手機裡～', dupSeat: '這是我的登機證。', bigBag: '這個箱子可以帶上去吧？', seatChange: '那個……可以換座位嗎？', late: '等等我！還來得及嗎！', passport: '護照……護照呢？', wheelchair: '麻煩協助一下。' };
const tot = Object.values(perIssue).reduce((a, b) => a + b, 0);
(Object.keys(ISSUE_NAME) as IssueId[]).forEach((i) => console.log(`| ${ISSUE_NAME[i]} | 「${LINE[i]}」 | ${Math.round((perIssue[i] || 0) / tot * 100)}% | ` + RULES.map((r) => (TALK_RULE_ISSUES[r].has(i) ? '先對話' : '掃描後處理')).join(' | ') + ' |'));
for (const r of RULES) ok(`${r}：不會出現做不到的對話任務`, agg[r].mis === 0, agg[r].mis);
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
