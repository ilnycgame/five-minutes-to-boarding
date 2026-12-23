// 事件規則單元測試：npx esbuild tools/event_rules.test.ts --bundle --platform=node --loader:.png=empty | node
import { EVENTS } from '../src/data';
let fail = 0; const ok = (name: string, cond: boolean, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : '')); if (!cond) fail++; };
const PAX_EVENTS = ['wrongGate', 'scanFail', 'dupSeat', 'bigBag', 'seatChange', 'late', 'passport', 'wheelchair', 'lostPass', 'dutyFree'];
const fake: any = { name: '測試旅客', flightNo: 'FM 731', dest: '大阪', seat: '12A', scanFailedOnce: false };
for (const id of Object.keys(EVENTS)) {
  const opts = EVENTS[id].options(fake);
  const best = opts.filter((o) => o.good === 'best');
  ok(`${id}：至少有一個最佳選項`, best.length >= 1);
  ok(`${id}：每個選項都有非空白的說明文字`, opts.every((o) => o.label.trim().length > 0));
  // 違規選項不能讓旅客完成登機或被視為問題已解決
  const v = opts.filter((o) => o.good === 'violation');
  ok(`${id}：違規選項不會解決問題或讓旅客登機`, v.every((o) => !['resolve', 'refer'].includes(o.outcome)), v.map((o) => o.outcome).join(','));
  const bad = opts.filter((o) => o.good === 'bad');
  ok(`${id}：不佳選項不會讓旅客登機`, bad.every((o) => o.outcome !== 'refer' && (o.outcome !== 'resolve')), bad.map((o) => o.outcome).join(','));
  if (PAX_EVENTS.includes(id)) ok(`${id}：至少有一個錯誤陷阱選項（不佳或違規）`, opts.some((o) => o.good === 'bad' || o.good === 'violation'));
  ok(`${id}：沒有「荒謬」選項用語`, !opts.some((o) => /反正|直接跑進去|試試看|直接放行$/.test(o.label)), opts.map((o) => o.label).join('／').slice(0, 40));
  ok(`${id}：最佳選項不是違規`, best.every((o) => o.good === 'best'));
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
