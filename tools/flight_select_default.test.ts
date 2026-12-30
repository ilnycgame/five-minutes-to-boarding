// 選航班畫面預設選取（Iris 2026-12-28）單元測試：
// npx esbuild tools/flight_select_default.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
// 規則：flights === 0 → 東京；否則第一條已解鎖但還沒飛過的航線；已解鎖全都飛過才選最後一條已解鎖航線。
import { DESTS, RANKS, rankOf } from '../src/data';
import { defaultFlightSelection, hasFlown } from '../src/flightSelectDefault';
import { defaultSave, migrateSave } from '../src/save';
import type { Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const mk = (flights: number, best: Record<string, number>): Save => ({ ...defaultSave(), flights, best });
const flownAll = (rank: number) => Object.fromEntries(DESTS.filter((d) => d.minRank <= rank).map((d) => [d.id, 1]));
const lastUnlocked = (rank: number) => DESTS.filter((d) => d.minRank <= rank).slice(-1)[0].id;
const TOP = RANKS.length - 1;

// 前提：航線順序與解鎖職級
ok('DESTS 順序：東京、首爾、香港、曼谷、札幌、巴黎、紐約', DESTS.map((d) => d.id).join() === 'tyo,sel,hkg,bkk,cts,par,nyc', DESTS.map((d) => d.id));
ok('Lv.2 資深地勤服務員 xp 700', rankOf(700) === 2 && RANKS[2].name === '資深地勤服務員');

// (a) 第一次正式值勤
ok('(a) flights 0、職級 0 → tyo', defaultFlightSelection(mk(0, {}), 0) === 'tyo');
ok('(a) flights 0、最高職級 → tyo', defaultFlightSelection(mk(0, {}), TOP) === 'tyo');
ok('(a) flights 0、即使 best 有東京紀錄 → 仍是 tyo', defaultFlightSelection(mk(0, { tyo: 3 }), 2) === 'tyo');

// (b) Iris 回報情境：東京、首爾、香港飛過，Lv.2（曼谷、巴黎都解鎖，曼谷未飛）
const iris = mk(3, { tyo: 2, sel: 1, hkg: 3 });
ok('(b) 東京／首爾／香港飛過、Lv.2 → bkk（不是 par）', defaultFlightSelection(iris, 2) === 'bkk', defaultFlightSelection(iris, 2));
ok('(b) 同上、最高職級 → bkk', defaultFlightSelection(iris, TOP) === 'bkk');

// (c) 已解鎖全部飛過 → 最後一條已解鎖
for (let r = 0; r <= TOP; r++) {
  const got = defaultFlightSelection(mk(10, flownAll(r)), r);
  ok(`(c) 職級 ${r} 已解鎖全部飛過 → 最後一條已解鎖 ${lastUnlocked(r)}`, got === lastUnlocked(r), got);
}
ok('(c) 職級 1 全飛過 → cts（札幌是 Lv.1 最後一條）', defaultFlightSelection(mk(5, flownAll(1)), 1) === 'cts', defaultFlightSelection(mk(5, flownAll(1)), 1));
ok('(c) 職級 2 全飛過 → par', defaultFlightSelection(mk(6, flownAll(2)), 2) === 'par');
ok('(c) 最高職級全飛過 → nyc', defaultFlightSelection(mk(20, flownAll(TOP)), TOP) === 'nyc');
ok('(c) 職級 0 全飛過 → sel', defaultFlightSelection(mk(2, flownAll(0)), 0) === 'sel');

// (d) 職級 1
ok('(d) 職級 1、東京首爾飛過、香港未飛 → hkg', defaultFlightSelection(mk(2, { tyo: 1, sel: 2 }), 1) === 'hkg');
ok('(d) 職級 1、香港飛過、曼谷未飛 → bkk', defaultFlightSelection(mk(3, { tyo: 1, sel: 2, hkg: 1 }), 1) === 'bkk');
ok('(d) 職級 1、曼谷飛過、札幌未飛 → cts', defaultFlightSelection(mk(4, { tyo: 1, sel: 2, hkg: 1, bkk: 3 }), 1) === 'cts', defaultFlightSelection(mk(4, { tyo: 1, sel: 2, hkg: 1, bkk: 3 }), 1));
ok('(d) 職級 0、札幌未解鎖：東京首爾飛過 → sel（不會選到 cts）', defaultFlightSelection(mk(2, { tyo: 1, sel: 2 }), 0) === 'sel');
ok('(b) 東京／首爾／香港／曼谷飛過、Lv.2 → cts（不是 par）', defaultFlightSelection(mk(4, { tyo: 2, sel: 1, hkg: 3, bkk: 2 }), 2) === 'cts');

// 跳過中間
ok('跳過中間：東京飛過、首爾未飛 → sel', defaultFlightSelection(mk(1, { tyo: 1 }), 0) === 'sel');
ok('跳過中間：Lv.2、東京/香港/巴黎飛過、首爾未飛 → sel', defaultFlightSelection(mk(5, { tyo: 1, hkg: 1, par: 2 }), 2) === 'sel');
ok('flights > 0 但 best 全空 → tyo（第一條未飛）', defaultFlightSelection(mk(1, {}), 3) === 'tyo');
ok('未解鎖航線的紀錄不影響：職級 0、東京首爾全飛、best 有 nyc → sel', defaultFlightSelection(mk(3, { tyo: 1, sel: 1, nyc: 1 }), 0) === 'sel');

// 「飛過」判斷：best 為 0 視為未飛（畫面顯示「準備登機」）
ok('best 為 0 視為未飛', !hasFlown(mk(1, { tyo: 0 }), 'tyo') && defaultFlightSelection(mk(1, { tyo: 0, sel: 1 }), 0) === 'tyo');

// 舊存檔／best 缺欄位
let threw: unknown = null; let got = '';
try { got = defaultFlightSelection({ flights: 2 } as unknown as Save, 1); } catch (e) { threw = e; }
ok('best 缺欄位（未經 migrate）不報錯 → tyo', !threw && got === 'tyo', String(threw ?? got));
try { got = defaultFlightSelection({ flights: 2, best: null } as unknown as Save, 1); } catch (e) { threw = e; }
ok('best 為 null 不報錯 → tyo', !threw && got === 'tyo', String(threw ?? got));
const old = migrateSave({ xp: 300, flights: 4, records: [] });
ok('舊存檔經 migrateSave 補上 best: {}', !!old.best && Object.keys(old.best).length === 0);
ok('舊存檔（無 best）職級 1 → tyo', defaultFlightSelection(old, rankOf(old.xp)) === 'tyo');
const old2 = migrateSave({ xp: 700, flights: 3, best: { tyo: 2, sel: 1, hkg: 3 } });
ok('經 migrateSave 的 Iris 存檔 → bkk', defaultFlightSelection(old2, rankOf(old2.xp)) === 'bkk');

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
if (fail) process.exit(1);
