// 香港 HKG 成就【轉機不掉棒】（hkg_transfer，第二批新航線 PR 3）單元測試：
// npx esbuild tools/hkg_transfer_achievement.test.ts --bundle --platform=node --format=esm --loader:.png=empty --loader:.webp=empty --outfile=tools/.hkg_transfer_achievement.test.mjs && node tools/.hkg_transfer_achievement.test.mjs; rm -f tools/.hkg_transfer_achievement.test.mjs
// 測 Iris 2026-12-24 定案：香港、沒進延長登機、妥善處理商務哥才解鎖；
// 「安撫，請他照常排隊」（transferRushQueued）絕對不解鎖；進延長登機不解鎖；沒有商務哥的班次不解鎖；
// 存檔保存與舊存檔相容；徽章 badge_hkg_transfer；排在【跨洲全制霸】之前；其他成就條件不變。
import { readFileSync } from 'node:fs';
import { DESTS } from '../src/data';
import { ACHIEVEMENTS, achievementIcon } from '../src/progress';
import { FEATURED } from '../src/personas';
import { defaultSave, migrateSave, loadSave, writeSave } from '../src/save';
import { TRANSFER_RUSH, TRANSFER_ACH, transferAchDone, enteredOvertime } from '../src/transferRush';
import type { FlightResult, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const src = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));
const rush = FEATURED.find((f) => f.id === TRANSFER_RUSH.ID)!;
const goodStory = { id: TRANSFER_RUSH.ID, title: rush.title, text: rush.goodEnd, good: true };
const badStory = { id: TRANSFER_RUSH.ID, title: rush.title, text: rush.badEnd, good: false };
const otherStory = { id: 'grandma', title: '第一次搭飛機的阿嬤', text: '…', good: true };

const baseResult = (over: Partial<FlightResult>): FlightResult => ({
  dest: byId.hkg, faces: [], score: 1000, boarded: 10, referred: 0, boardable: 10, denied: 0, redirected: 0,
  waitingLeft: 0, total: 10, correct: 10, decisions: 10, sat: 90, eventsGood: 3, eventsTotal: 3, violations: 0,
  stars: 3, coins: 100, xp: 100, early: false, timeLeft: 20, log: [], validDenied: 0, playerDenied: 0,
  talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false,
  ...over,
});
/** 香港、沒進延長登機、督導優先通道／現場核對處理商務哥並完成登機（應解鎖） */
const handled = (over: Partial<FlightResult> = {}) => baseResult({ stories: [goodStory, otherStory], transferRushHandled: 1, transferRushQueued: 0, overtimeEntered: false, ...over });

const ach = ACHIEVEMENTS.find((a) => a.id === 'hkg_transfer')!;
const s0 = defaultSave();

// ---- 1. 成就定義 ----
ok('ACHIEVEMENTS 有 hkg_transfer', !!ach);
ok('標題【轉機不掉棒】', ach.title === '轉機不掉棒' && TRANSFER_ACH.title === '轉機不掉棒');
ok('說明與企劃一致', ach.desc === '在香港（HKG）航線沒有進入延長登機，並妥善處理「趕轉機的急驚風商務哥」', ach.desc);
ok('徽章使用專屬 badge_hkg_transfer', ach.icon === 'badge_hkg_transfer' && achievementIcon(ach) === 'badge_hkg_transfer');
const idx = (id: string) => ACHIEVEMENTS.findIndex((a) => a.id === id);
ok('排在 transcontinental_master 正前方', idx('hkg_transfer') === idx('transcontinental_master') - 1 && idx('hkg_transfer') > idx('jfk_gatekeeper'));
ok('成就 id 不重複', new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length);

// ---- 2. 解鎖：香港、無延長登機、妥善處理 ----
ok('香港、無延長登機、督導優先通道／現場核對 → 解鎖', ach.check(handled(), s0) && transferAchDone(handled()));
ok('香港、同上，但沒有 overtimeEntered 欄位（undefined）也解鎖', ach.check(handled({ overtimeEntered: undefined, overtimeSec: undefined }), s0));
ok('只有商務哥一位故事旅客也解鎖', ach.check(handled({ stories: [goodStory] }), s0));
ok('另一位故事旅客處理不當不影響本成就', ach.check(handled({ stories: [goodStory, { ...otherStory, good: false }] }), s0));
ok('不需 3 星（企劃只要求香港、無延長登機、妥善處理商務哥）', ach.check(handled({ stars: 1, violations: 0 }), s0));

// ---- 3. 「安撫，請他照常排隊」絕不解鎖 ----
ok('選「安撫，請他照常排隊」（queued=1、handled=0、故事處理不當）→ 不解鎖',
  !ach.check(handled({ transferRushHandled: 0, transferRushQueued: 1, stories: [badStory] }), s0));
ok('即使故事被誤記為 good，只要 queued=1、handled=0 → 不解鎖',
  !ach.check(handled({ transferRushHandled: 0, transferRushQueued: 1, stories: [goodStory] }), s0));
ok('handled 與 queued 同時出現（防呆）→ 只要有 queued 就不解鎖',
  !ach.check(handled({ transferRushHandled: 1, transferRushQueued: 1 }), s0));
ok('queued 計數再多也不會被當成妥善處理',
  !ach.check(handled({ transferRushHandled: 0, transferRushQueued: 3 }), s0));

// ---- 4. 延長登機不解鎖 ----
ok('香港進入延長登機（overtimeEntered + overtimeSec）→ 不解鎖', !ach.check(handled({ overtimeEntered: true, overtimeSec: 12.3 }), s0));
ok('進入延長登機但秒數四捨五入為 0（overtimeSec undefined）→ 仍不解鎖', !ach.check(handled({ overtimeEntered: true, overtimeSec: undefined }), s0));
ok('舊結果沒有 overtimeEntered，但 overtimeSec > 0 → 不解鎖', !ach.check(handled({ overtimeEntered: undefined, overtimeSec: 0.4 }), s0));
ok('enteredOvertime 判斷', enteredOvertime({ overtimeEntered: true }) && enteredOvertime({ overtimeSec: 1 }) && !enteredOvertime({}) && !enteredOvertime({ overtimeEntered: false, overtimeSec: 0 }));

// ---- 5. 沒有商務哥的班次不解鎖 ----
ok('香港沒有商務哥（無故事、handled 0）→ 不解鎖', !ach.check(baseResult({ stories: [otherStory] }), s0));
ok('香港沒有商務哥（handled、queued 欄位都缺）→ 不解鎖', !ach.check(baseResult({ stories: [] }), s0));
for (const d of DESTS.filter((x) => x.id !== 'hkg')) {
  ok(`其他航線 ${d.id}：即使欄位與香港妥善處理相同也不解鎖`, !ach.check(handled({ dest: d }), s0));
  ok(`其他航線 ${d.id}：一般班次不解鎖`, !ach.check(baseResult({ dest: d, stories: [otherStory] }), s0));
}
ok('商務哥在故事回顧記為處理不當（例如沒完成登機）→ 即使 handled=1 也不解鎖', !ach.check(handled({ stories: [badStory] }), s0));
ok('故事沒有 id（舊結果）→ 不解鎖（不靠標題猜）', !ach.check(handled({ stories: [{ title: rush.title, text: rush.goodEnd, good: true }] }), s0));
ok('handled=0、queued=0（沒點事件卡）→ 不解鎖', !ach.check(handled({ transferRushHandled: 0 }), s0));

// ---- 6. Game.tsx 接線 ----
{
  const game = src('src/screens/Game.tsx');
  ok('Game：今日故事回顧帶 id（FEATURED.id）', game.includes('return { id: st.id, title: st.title, text: good ? st.goodEnd : st.badEnd, good };'));
  ok('Game：結算帶 overtimeEntered: !!g.ot', game.includes('overtimeEntered: !!g.ot'));
  ok('Game：transferRushHandled 只在 isTransferRushHandled 時 +1（PR #84 不變）', /if \(isTransferRushHandled\(choice\)\) g\.transferRushHandled\+\+;/.test(game));
  ok('Game：故事 good 仍排除被請照常排隊的商務哥', game.includes('!isTransferRushSnubbed(p)'));
  const prog = src('src/progress.ts');
  ok('progress：hkg_transfer 以 transferAchDone 判斷', prog.includes('check: (r) => transferAchDone(r)'));
}

// ---- 7. 存檔保存與舊存檔相容 ----
// 模擬 App.tsx onEnd 的成就寫入流程
const unlock = (save: Save, r: FlightResult): Save => {
  const have = new Set(save.achievements || []);
  const newAch = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.check(r, save)).map((a) => a.id);
  return { ...save, achievements: [...have, ...newAch] };
};
{
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); }, removeItem: (k: string) => { delete store[k]; } };

  // 舊存檔：沒有 hkg_transfer、沒有 lostPassHelped、沒有 stats、沒有 achievements
  const old1 = { coins: 500, xp: 1200, flights: 12, best: { tyo: 3, sel: 2 }, achievements: ['first', 'perfect'], stats: { assisted: 3, stories: 2, routes: ['tyo', 'sel'] }, records: [] };
  const old2 = { coins: 10, xp: 50, flights: 1 };
  let threw = false; let m1: Save | null = null; let m2: Save | null = null;
  try { m1 = migrateSave(old1); m2 = migrateSave(old2); } catch { threw = true; }
  ok('舊存檔（缺新成就／缺計數欄位）可正常載入不報錯', !threw && !!m1 && !!m2);
  ok('舊存檔既有成就保留、不會憑空多出 hkg_transfer', JSON.stringify(m1!.achievements) === '["first","perfect"]' && !m2!.achievements.includes('hkg_transfer'));
  ok('舊存檔沒有 achievements 欄位 → 空陣列', Array.isArray(m2!.achievements) && m2!.achievements.length === 0);
  ok('舊存檔每個成就 check 對舊結果（無新欄位）都不報錯', (() => { try { ACHIEVEMENTS.forEach((a) => a.check(baseResult({}), m2!)); return true; } catch { return false; } })());

  // 舊存檔 + 香港妥善處理 → 解鎖、寫入、讀回仍在
  const after = unlock(m1!, handled());
  ok('舊存檔打香港妥善處理 → 新解鎖 hkg_transfer', after.achievements.includes('hkg_transfer') && after.achievements.includes('first'));
  ok('writeSave 成功', writeSave(after));
  const back = loadSave();
  ok('存檔讀回後 hkg_transfer 仍在', back.achievements.includes('hkg_transfer'), back.achievements);
  // 已解鎖後再打一班「請他排隊」不會被收回、不會重複
  const again = unlock(back, handled({ transferRushHandled: 0, transferRushQueued: 1, stories: [badStory] }));
  ok('已解鎖後再打一班不解鎖的班次 → 不收回、不重複', again.achievements.filter((x) => x === 'hkg_transfer').length === 1);

  // 「安撫，請他照常排隊」的班次寫入存檔後也沒有 hkg_transfer
  const queued = unlock(defaultSave(), handled({ transferRushHandled: 0, transferRushQueued: 1, stories: [badStory] }));
  ok('請他照常排隊的班次：存檔沒有 hkg_transfer', !queued.achievements.includes('hkg_transfer'));
  const ot = unlock(defaultSave(), handled({ overtimeEntered: true, overtimeSec: 5 }));
  ok('延長登機的班次：存檔沒有 hkg_transfer', !ot.achievements.includes('hkg_transfer'));
  // 存檔裡含未知成就 id 也能正常載入
  ok('存檔含未知成就 id 也能載入', migrateSave({ achievements: ['hkg_transfer', 'future_ach'] }).achievements.length === 2);
}

// ---- 8. 範圍：其他成就條件不變 ----
{
  const tm = ACHIEVEMENTS.find((a) => a.id === 'transcontinental_master')!;
  ok('跨洲全制霸條件不變（5 條 3 星解鎖、4 條不解鎖）',
    tm.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 3 } }) && !tm.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, bkk: 3, par: 3 } }));
  ok('其他成就不因 overtimeEntered／stories.id 改變判斷', ACHIEVEMENTS.filter((a) => a.id !== 'hkg_transfer').every((a) =>
    a.check(handled({ overtimeEntered: true }), s0) === a.check(handled({ overtimeEntered: undefined, stories: [{ ...goodStory, id: undefined }, { ...otherStory, id: undefined }] }), s0)));
  ok('沒有「延長登機不超過 25%」目標', !ACHIEVEMENTS.some((a) => /25%|25％/.test(a.title + a.desc)));
  ok('7 條航線里程碑階只有札幌上線補的 world_7 與 transcontinental_master_7', JSON.stringify(ACHIEVEMENTS.filter((a) => /7 條|七條/.test(a.title + a.desc)).map((a) => a.id)) === '["world_7","transcontinental_master_7"]');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
if (fail) process.exit(1);
