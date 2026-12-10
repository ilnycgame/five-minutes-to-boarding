// V6.4 娃娃車機邊托運規則測試（Issue #13）：
// npx esbuild tools/stroller.test.ts --bundle --platform=node --loader:.png=empty | node
import {
  STROLLER_ROUTES, STROLLER_BONUS, STROLLER_ACH, WRAP_HOLD_MS, isStrollerRoute, strollerTeachPending, strollerSlot,
  canOpenStroller, openStroller, tapStroller, holdWrap, releaseWrap, canHandover, handover, strollerSteps, strollerHint,
  strollerCoach, handoverToast, saveAfterStroller, strollerCoins, wrapPhase, holdEndsBy,
} from '../src/stroller';
import { generateFlight } from '../src/engine';
import { DESTS } from '../src/data';
import { defaultSave, migrateSave } from '../src/save';
import { ACHIEVEMENTS } from '../src/progress';
import { needsTalk } from '../src/talk';
import { PERSONAS } from '../src/personas';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const S = (o: object = {}) => ({ ...defaultSave(), ...o }) as ReturnType<typeof defaultSave>;

// ---- 航線與生成 ----
ok('出現航線：曼谷、巴黎、紐約', JSON.stringify([...STROLLER_ROUTES]) === '["bkk","par","nyc"]');
ok('東京、首爾不會出現', !isStrollerRoute('tyo') && !isStrollerRoute('sel'));
for (const d of DESTS) {
  for (const challenge of [false, true]) {
    let bad = 0; let pos: number[] = []; let issues = 0; let talks = 0; let notFamily = 0; let wrongGroup = 0; let lenBad = 0;
    for (let i = 0; i < 300; i++) {
      const { pax } = generateFlight(d, S({ xp: 99999 }), 4, challenge);
      const st = pax.map((p, k) => [p, k] as const).filter(([p]) => p.stroller);
      if (st.length !== (isStrollerRoute(d.id) ? 1 : 0)) bad++;
      if (pax.length !== d.pax + (challenge ? 3 : 0)) lenBad++;
      st.forEach(([p, k]) => {
        pos.push(k);
        if (p.issue || p.origIssue || p.featured) issues++;
        if (needsTalk(p)) talks++;
        if (p.sprite !== 'stroller_family') notFamily++;
        if (p.group !== 0) wrongGroup++;
      });
    }
    const tag = `${d.city}${challenge ? '（主管挑戰）' : ''}`;
    ok(`${tag}：300 班都${isStrollerRoute(d.id) ? '剛好 1 位' : '沒有'}娃娃車旅客、總人數不變`, bad === 0 && lenBad === 0, { bad, lenBad });
    if (isStrollerRoute(d.id)) {
      ok(`${tag}：排在第 2～4 位（一定會輪到），不是第 1 位`, pos.every((k) => k >= 1 && k <= 3), [Math.min(...pos), Math.max(...pos)]);
      ok(`${tag}：娃娃車旅客沒有異常、不是今日故事、不需要先對話、優先登機、使用親子娃娃車角色`, issues === 0 && talks === 0 && wrongGroup === 0 && notFamily === 0, { issues, talks, wrongGroup, notFamily });
    }
  }
}
ok('一般抽選不會抽到娃娃車親子角色（weight 0、沒有異常）', PERSONAS.stroller_family.weight === 0 && PERSONAS.stroller_family.issues.length === 0);
ok('插入位置：人數很少時也不會超出範圍', [2, 3, 4, 10].every((n) => [0, 0.5, 0.999].every((r) => { const k = strollerSlot(n, () => r); return k >= 1 && k <= Math.min(3, n - 1); })));

// ---- 開啟條件 ----
const P = (o: object = {}) => ({ stroller: true, scanned: true, issue: null, need: null, boarded: false, strollerDone: false, state: 'counter', ...o }) as any;
ok('掃描通過的娃娃車旅客：可以開啟托運畫面', canOpenStroller(P()));
ok('未掃描：不能開窗', !canOpenStroller(P({ scanned: false })));
ok('驗證未過（還有異常）：不能開窗', !canOpenStroller(P({ issue: 'scanFail' })));
ok('有協助需求：不能開窗（要走原本的協助流程）', !canOpenStroller(P({ need: 'elderly' })));
ok('一般旅客：不會開窗', !canOpenStroller(P({ stroller: false })));
ok('已交接／已登機：不能再開窗', !canOpenStroller(P({ strollerDone: true })) && !canOpenStroller(P({ boarded: true })));
ok('不在櫃檯（排隊、候機區）：不能開窗', !canOpenStroller(P({ state: 'queue' })) && !canOpenStroller(P({ state: 'waiting' })));

// ---- 三步驟狀態機 ----
let st = openStroller(7, true);
ok('開啟：第 1 步貼行李條、進度 0、未貼標', st.stage === 'tag' && st.wrap === 0 && !st.tagged && st.teach && st.paxId === 7);
ok('還沒貼標：長按不會有進度（不能跳步）', holdWrap(st, 5000) === st);
ok('還沒套袋：不能交接（不能跳步）', !canHandover(st) && handover(st) === st);
st = tapStroller(st);
ok('點一下：貼上行李條，進入長按套袋', st.stage === 'wrap' && st.tagged && st.wrap === 0);
ok('再點一下：不會重複貼標或跳步', tapStroller(st) === st);
ok('套袋中：不能交接', !canHandover(st));
const w0 = holdWrap(st, 0), w50 = holdWrap(st, WRAP_HOLD_MS / 2), w99 = holdWrap(st, WRAP_HOLD_MS - 1), w100 = holdWrap(st, WRAP_HOLD_MS);
ok('按住 0%：進度 0', w0.wrap === 0 && w0.stage === 'wrap');
ok('按住 50%：進度 0.5、仍在套袋', Math.abs(w50.wrap - 0.5) < 1e-9 && w50.stage === 'wrap');
ok('短按（未滿 3 秒）：不會完成（防誤觸）', w99.stage === 'wrap' && w99.wrap < 1);
ok('按住 100%（約 3 秒）：套袋完成、可以交接', w100.stage === 'handover' && w100.wrap === 1 && canHandover(w100));
const slip = releaseWrap(w50);
ok('手滑放開：進度歸零、行李條保留、仍在套袋步驟', slip.wrap === 0 && slip.tagged && slip.stage === 'wrap');
ok('重新按住可以繼續完成', holdWrap(slip, WRAP_HOLD_MS * 1.2).stage === 'handover');
ok('套好袋後放開：不會歸零', releaseWrap(w100) === w100);
const h1 = handover(w100);
ok('交接：進入推走動畫、只發一次獎勵', h1.stage === 'leaving' && h1.awarded && !canHandover(h1));
ok('連點交接：第二次沒有任何變化（不會重複登機或發獎）', handover(h1) === h1);

// 中斷來源：鍵盤按住時滑鼠飄出娃娃車不能中斷；滑鼠／觸控按住時移出仍要中斷
ok('鍵盤開始的長按：滑鼠離開（pointerleave 等）不會結束', !holdEndsBy('key', 'pointer'));
ok('滑鼠／觸控開始的長按：pointerleave 仍會結束', holdEndsBy('pointer', 'pointer'));
ok('放開按鍵、Escape、失焦、暫停（any）：兩種長按都會結束', holdEndsBy('key', 'any') && holdEndsBy('pointer', 'any'));

ok('長按時間：3 秒（2026-12-10 實機試玩後由 1 秒調整）', WRAP_HOLD_MS === 3000);
ok('三階段：0%「套上車頂」、50%「拉到底」、90%「束緊袋口」', wrapPhase(0) === '套上車頂' && wrapPhase(0.5) === '拉到底' && wrapPhase(0.9) === '束緊袋口' && wrapPhase(1) === '束緊袋口');
ok('套袋中的說明會顯示目前階段', strollerHint(w50).includes('拉到底') && strollerHint(holdWrap(st, WRAP_HOLD_MS * 0.1)).includes('套上車頂') && strollerHint(openStroller(1, false)).length > 0);
ok('前輩提示寫 3 秒與三個階段', strollerCoach({ ...st, stage: 'wrap' }).includes('3 秒') && strollerCoach({ ...st, stage: 'wrap' }).includes('束緊袋口'));

// ---- 文字 ----
ok('步驟列：三步依序', JSON.stringify(strollerSteps(openStroller(1, false)).map((s) => s.cur)) === '[true,false,false]' && strollerSteps(w100).map((s) => s.done).join() === 'true,true,false' && strollerSteps(h1).every((s) => s.done));
ok('每個步驟都有操作說明與前輩提示', (['tag', 'wrap', 'handover', 'leaving'] as const).every((s) => strollerHint({ ...st, stage: s }).length > 4 && strollerCoach({ ...st, stage: s }).length > 10));
ok('手滑時前輩說明行李條還在', strollerCoach(slip, true).includes('行李條還在'));
const t1 = handoverToast(1, true), t2 = handoverToast(2, false);
ok('首次交接：成就與「已協助 1 位特殊旅客」共用一則提示', t1.title.includes(STROLLER_ACH.title) && t1.sub.includes('已協助 1 位特殊旅客'));
ok('之後交接：只顯示已協助人數與獎勵', t2.title === '已協助 2 位特殊旅客' && !t2.title.includes('成就'));

// ---- 獎勵與存檔 ----
ok('獎勵集中定義：每台 +10 遊戲幣、+15 分', STROLLER_BONUS.coins === 10 && STROLLER_BONUS.score === 15);
ok('結算遊戲幣：每台一次', strollerCoins(0) === 0 && strollerCoins(1) === 10 && strollerCoins(2) === 20 && strollerCoins(-3) === 0);
ok('不沿用每班任務 assist2 的 30 遊戲幣', STROLLER_BONUS.coins !== 30);
ok('新存檔：需要首次教學', strollerTeachPending(defaultSave()));
const vet = S({ coins: 500, xp: 3000, flights: 20, achievements: ['first', 'helper'], stats: { assisted: 12, stories: 3, routes: ['tyo', 'bkk'] }, records: [{ dest: '曼谷' }] });
const s1 = saveAfterStroller(vet);
ok('交接後存檔：記錄教學完成、加入成就', s1.strollerTutorial === 'done' && s1.achievements.includes(STROLLER_ACH.id) && !strollerTeachPending(s1));
ok('交接後存檔：其他欄位完全不變（遊戲幣在航班結算才加）', s1.coins === 500 && s1.xp === 3000 && s1.flights === 20 && s1.stats === vet.stats && s1.records === vet.records);
const s2 = saveAfterStroller(s1);
ok('再次交接：成就不會重複加入', s2 === s1 && s2.achievements.filter((a) => a === STROLLER_ACH.id).length === 1);
ok('舊存檔沒有 strollerTutorial：讀取後需要教學', migrateSave({ flights: 30, xp: 5000 }).strollerTutorial === undefined && strollerTeachPending(migrateSave({ flights: 30 })));
ok('strollerTutorial=done 會保留；其他值丟棄', migrateSave({ strollerTutorial: 'done' }).strollerTutorial === 'done' && migrateSave({ strollerTutorial: 'yes' }).strollerTutorial === undefined);
const ach = ACHIEVEMENTS.find((a) => a.id === STROLLER_ACH.id)!;
ok('成就「小車也登機」已列入成就表', !!ach && ach.title === '小車也登機');
ok('成就結算檢查：本班有交接才成立', ach.check({ strollers: 1 } as FlightResult, vet) && !ach.check({ strollers: 0 } as FlightResult, vet) && !ach.check({} as FlightResult, vet));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
