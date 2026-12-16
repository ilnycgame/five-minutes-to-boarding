// 遲到旅客生成分布測試（Issue #5／PR #7 Review）：
// npx esbuild tools/late_generation.test.ts --bundle --platform=node --loader:.png=empty | node
// 實際呼叫 generateFlight 多次，量測各航線、職級、挑戰模式下遲到旅客的出現率，並確認「今日故事」不會讓遲到旅客必定出現。
import { generateFlight, lateChanceFor, LATE_CHANCE } from '../src/engine';
import { DESTS } from '../src/data';
import { defaultSave } from '../src/save';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const N = 4000;
const save = defaultSave();
const rows: string[] = [];
for (const rank of [0, 1, 4]) {
  for (const challenge of rank === 4 ? [false, true] : [false]) {
    for (const d of DESTS) {
      let late = 0, story = 0, multi = 0;
      for (let i = 0; i < N; i++) {
        const f0 = generateFlight(d, save, rank, challenge);
        // Issue #45 方案 B：叫不來的未到旅客（紐約以外 30%）是另一種旅客，另外在 noshow.test 測；這裡只看遲到旅客事件
        const f = { ...f0, late: f0.late.filter((p) => !p.unreachable) };
        if (f.late.length) late++;
        if (f.late.length > 1) multi++;
        if (f.late.some((p) => p.featured)) story++;
      }
      const want = lateChanceFor(d, rank), got = late / N;
      rows.push(`${d.city}（${d.flightNo}）職級 ${rank}${challenge ? '＋挑戰' : ''}：預期 ${Math.round(want * 100)}%，實測 ${(got * 100).toFixed(1)}%，其中今日故事 ${(story / N * 100).toFixed(1)}%`);
      ok(`${d.city} 職級 ${rank}${challenge ? ' 挑戰' : ''}：出現率符合設定（±3%）`, Math.abs(got - want) <= 0.03, { want, got: +got.toFixed(3) });
      ok(`${d.city} 職級 ${rank}${challenge ? ' 挑戰' : ''}：每班最多 1 位`, multi === 0);
      if (want > 0 && want < 1) ok(`${d.city} 職級 ${rank}${challenge ? ' 挑戰' : ''}：不是每班必定出現（含今日故事）`, late < N);
    }
  }
}
ok('職級 0（尚未解鎖遲到事件）：不會出現', DESTS.every((d) => lateChanceFor(d, 0) === 0));
ok('機率表依 weights.late 0／1／2／3', JSON.stringify(LATE_CHANCE) === JSON.stringify([0.4, 0.5, 0.6, 0.7]));
console.log('\n分布：\n' + rows.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
