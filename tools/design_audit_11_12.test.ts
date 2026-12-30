// 設計檢查 #11（成就曝光、航班紀錄加最佳成績）、#12（娃娃車進度合併、首頁底部合併）的顯示資料測試：
// npx tsx tools/design_audit_11_12.test.ts
// 只測畫面顯示什麼；成就條件、計分、紀錄寫入、娃娃車規則不在這裡改。
import { routeBests, achievementProgress } from '../src/recordsView';
import { ACHIEVEMENTS } from '../src/progress';
import { wrapPhase } from '../src/stroller';
import type { FlightRecord } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const rec = (dest: string, flightNo: string, stars: number, score: number): FlightRecord => ({ dest, flightNo, stars, score, boarded: 10, total: 12, sat: 80, coins: 70, date: 1764400000000 });

// #11 各航線最佳
{
  const b = routeBests({ best: {}, records: [] });
  ok('七條航線都列出（香港在首爾與曼谷之間、札幌在曼谷與巴黎之間）', b.length === 7 && b.map((x) => x.city).join() === '東京,首爾,香港,曼谷,札幌,巴黎,紐約', b.map((x) => x.city));
  ok('沒玩過：0 星、沒有最高分、標為未值勤', b.every((x) => x.stars === 0 && x.bestScore === null && !x.played), b);
}
{
  const b = routeBests({ best: { tyo: 3, sel: 2 }, records: [
    rec('東京', 'FM 102', 2, 860), rec('東京', 'FM 102', 3, 1180), rec('首爾', 'FM 218', 2, 910),
  ] });
  const tyo = b.find((x) => x.id === 'tyo')!, sel = b.find((x) => x.id === 'sel')!, nyc = b.find((x) => x.id === 'nyc')!;
  ok('東京：最佳 3 星、最高分 1180', tyo.stars === 3 && tyo.bestScore === 1180 && tyo.played, tyo);
  ok('首爾：最佳 2 星、最高分 910', sel.stars === 2 && sel.bestScore === 910, sel);
  ok('紐約沒玩過', nyc.stars === 0 && nyc.bestScore === null && !nyc.played, nyc);
}
{
  // 舊紀錄的 dest 若寫航線 id，也能對到同一條航線
  const b = routeBests({ best: {}, records: [rec('bkk', 'FM 365', 2, 990)] });
  const bkk = b.find((x) => x.id === 'bkk')!;
  ok('dest 是航線 id 的舊紀錄也算進曼谷', bkk.bestScore === 990 && bkk.stars === 2 && bkk.played, bkk);
}
{
  // best 有星等但紀錄已被裁掉（只保留最近 60 筆）：星等照 best 顯示，分數顯示「—」
  const b = routeBests({ best: { par: 2 }, records: [] });
  const par = b.find((x) => x.id === 'par')!;
  ok('紀錄被裁掉時仍顯示 best 的星等，且標為已值勤', par.stars === 2 && par.bestScore === null && par.played, par);
}

// #11 成就進度
{
  ok('沒有成就：0／N', JSON.stringify(achievementProgress({ achievements: [] })) === JSON.stringify({ done: 0, total: ACHIEVEMENTS.length }));
  const p = achievementProgress({ achievements: ['first', 'perfect', 'stroller', 'not-an-achievement', 'first'] });
  ok('只算成就清單裡的 id，重複不重複計', p.done === 3 && p.total === ACHIEVEMENTS.length, p);
  const all = achievementProgress({ achievements: ACHIEVEMENTS.map((a) => a.id) });
  ok('全部解鎖：N／N', all.done === all.total, all);
  ok('舊存檔沒有 achievements 欄位也不會出錯', achievementProgress({} as { achievements: string[] }).done === 0);
}

// #12 娃娃車目前階段名稱
{
  ok('0% 是「套進車輪」', wrapPhase(0) === '套進車輪');
  ok('50% 是「往上拉」', wrapPhase(0.5) === '往上拉');
  ok('90% 是「束緊袋口」', wrapPhase(0.9) === '束緊袋口');
  ok('100% 仍是最後一階段', wrapPhase(1) === '束緊袋口');
}

console.log(fail ? `FAILED ${fail}` : 'ALL PASS');
process.exit(fail ? 1 : 0);
