// 設計檢查 #8（任務在選航班與值勤中可見）、#10（選航班右欄精簡、旅客數定義一致）的顯示邏輯測試：
// npx tsx tools/design_audit_8_10.test.ts
// 只測畫面顯示什麼；任務內容、條件、獎勵、旅客產生規則不在這裡改。
import { readFileSync } from 'node:fs';
import { missionRows, liveMissions, missionBadgeText, newlyDone, NO_MISSION_TEXT } from '../src/missionView';
import { plannedCount, plannedPaxText, holdPrepared, takePrepared, type PreparedFlight } from '../src/flightPrep';
import { MISSIONS } from '../src/progress';
import type { Destination, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

// #8 任務顯示
{
  const rows = missionRows(['talk3', 'assist2', 'zero']);
  ok('任務列的標題與獎勵和 MISSIONS（結算畫面）相同', rows.length === 3 && rows.every((r) => { const m = MISSIONS.find((x) => x.id === r.id)!; return m.title === r.title && m.reward === r.reward; }), rows);
  ok('未知的任務 id 會被略過', missionRows(['nope']).length === 0);
  ok('職級 0 沒有任務時有說明文字', NO_MISSION_TEXT.includes('任務'));
  const a = liveMissions(['talk3', 'assist2', 'zero'], { talkGood: 1, referred: 2, violations: 0 });
  ok('對話任務顯示進度 1/3', a[0].state === 'doing' && a[0].note === '1/3 位', a[0]);
  ok('協助登機做到 2 位＝確定完成', a[1].state === 'done' && a[1].note === '2/2 位', a[1]);
  ok('零缺失目前仍在進行', a[2].state === 'doing' && a[2].note === '目前零缺失', a[2]);
  const b = liveMissions(['talk3', 'zero', 'sat80', 'story', 'nowait'], { talkGood: 5, referred: 0, violations: 1 });
  ok('對話超過 3 位仍顯示 3/3 且完成', b[0].state === 'done' && b[0].note === '3/3 位', b[0]);
  ok('出現缺失時督導任務標為無法完成', b[1].state === 'failed', b[1]);
  ok('滿意度、故事、停止登機時未處理旅客：結算時判定', b.slice(2).every((m) => m.state === 'end' && m.note === '結算時判定'), b.slice(2));
  ok('小標籤文字：任務 已完成/總數', missionBadgeText(a) === '任務 1/3' && missionBadgeText(b) === '任務 1/5', [missionBadgeText(a), missionBadgeText(b)]);
  ok('剛完成的任務只提示一次', newlyDone(a, new Set()).map((m) => m.id).join() === 'assist2' && newlyDone(a, new Set(['assist2'])).length === 0);
}

// #10 旅客數定義
{
  ok('預計旅客＝開班名單＋遲到／聯絡不上的旅客（和遊戲中「已登機 n／N」的 N 相同）', plannedCount({ pax: new Array(14), late: new Array(1) } as any) === 15 && plannedCount({ pax: new Array(10), late: [] } as any) === 10);
  ok('旅客數文字：預計旅客 N 位（含可能遲到的旅客）', plannedPaxText(15) === '預計旅客 15 位（含可能遲到的旅客）');
  const menus = readFileSync(new URL('../src/screens/Menus.tsx', import.meta.url), 'utf8');
  ok('選航班不再顯示「約 N 位」', !menus.includes('約 {d.pax} 位'));
  ok('選航班使用統一的預計旅客文字', menus.includes('plannedPaxText(plannedCount(prep))'));
  const game = readFileSync(new URL('../src/screens/Game.tsx', import.meta.url), 'utf8');
  ok('遊戲中「已登機」的分母仍是 pax＋late（定義沒變）', game.includes('const totalPlanned = g.pax.length + g.late.length;'));
  ok('Game 沿用選航班準備好的同一班（任務一致）', game.includes('takePrepared(dest, save) ?? prepareFlight(dest, save)') && game.includes('missions: prep.missions'));
}

// 預先準備的航班只在航線、職級、主管挑戰都相同時沿用
{
  const dest = { id: 'par' } as Destination;
  const save = { xp: 2000 } as Save;
  const p = { destId: 'par', rank: 3, challenge: false, pax: [], late: [], wc: false, missions: ['zero'], fx: null } as PreparedFlight;
  holdPrepared(p);
  ok('同一條航線：沿用選航班看到的那一班', takePrepared(dest, save) === p);
  ok('換航線：不沿用', takePrepared({ id: 'nyc' } as Destination, save) === null);
  ok('職級不同：不沿用', takePrepared(dest, { xp: 0 } as Save) === null);
  holdPrepared(null);
  ok('沒有預先準備：回傳 null（Game 照原本方式產生）', takePrepared(dest, save) === null);
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
