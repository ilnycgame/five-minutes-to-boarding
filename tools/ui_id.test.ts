// Issue #32：uiId 產生的 React key 不重複（取代 Date.now()）
import { uiId } from '../src/uiId';
import { readFileSync } from 'node:fs';
let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`); if (!cond) fail++; };
{
  const ids = Array.from({ length: 10000 }, () => uiId('toast'));
  ok('同一前綴連續 10000 次都不重複', new Set(ids).size === ids.length);
  ok('格式為「前綴-數字」', ids.every((x) => /^toast-\d+$/.test(x)), ids.slice(0, 3));
}
{
  // 同一個「時刻」（同一輪同步程式碼）先後產生成就提示與對話框的 id
  const a = uiId('toast'), b = uiId('fb'), c = uiId('toast'), d = uiId('fb');
  ok('成就提示與對話框同時產生的 id 互不相同', new Set([a, b, c, d]).size === 4, [a, b, c, d]);
  ok('不同前綴的 id 不會相等', !(a === b));
}
{
  // Issue #38：scanTip、act、nudge、wobble、wcExit 也改用 uiId；畫面元件不再用 Date.now() 當 key／id
  const src = ['src/screens/Game.tsx', 'src/screens/StrollerSheet.tsx'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  ok('Game／StrollerSheet 不再用 Date.now() 產生 key 或 id', !/Date\.now\(\)/.test(src), (src.match(/.*Date\.now\(\).*/g) || []).slice(0, 5));
  for (const k of ['scan', 'act', 'nudge', 'wobble', 'wc-exit']) ok(`${k} 使用 uiId('${k}')`, src.includes(`uiId('${k}')`));
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
