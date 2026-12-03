// 「第一天上班」教學規則測試（Issue #11）：
// npx esbuild tools/tutorial.test.ts --bundle --platform=node --loader:.png=empty | node
import { isNewPlayer, makeTutorialPax, tutorialExpected, coachText, wrongDecisionText, wrongChoiceText, saveAfterTutorial, TUTORIAL_PAX, TUTORIAL_PAX_N, TUTORIAL_DEST_ID, type TutorialAction } from '../src/tutorial';
import { talkRequired } from '../src/talk';
import { defaultSave, migrateSave } from '../src/save';
import { DESTS } from '../src/data';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };

// ---- 新玩家判定 ----
const S = (o: object) => ({ ...defaultSave(), ...o });
ok('全新存檔：新玩家，進入教學入口', isNewPlayer(S({})));
ok('已有執勤班數：不是新玩家（即使 tutorialSeen=false）', !isNewPlayer(S({ flights: 1 })));
ok('有經驗值：不是新玩家', !isNewPlayer(S({ xp: 40 })));
ok('有航班紀錄：不是新玩家', !isNewPlayer(S({ records: [{ dest: '東京' }] })));
ok('已看過教學（tutorialSeen=true）：不是新玩家', !isNewPlayer(S({ tutorialSeen: true })));
ok('已跳過教學：不是新玩家', !isNewPlayer(S({ tutorial: 'skipped' })));
ok('已完成教學：不是新玩家', !isNewPlayer(S({ tutorial: 'done' })));
ok('舊存檔缺少 tutorialSeen、0 班 0 經驗：視為新玩家', isNewPlayer(migrateSave({ coins: 0 })));
ok('舊存檔缺少 tutorialSeen、5 班：不是新玩家', !isNewPlayer(migrateSave({ flights: 5 })));
ok('舊存檔只有紀錄（flights 缺少，依紀錄數補）：不是新玩家', !isNewPlayer(migrateSave({ records: [{ dest: '東京' }, { dest: '首爾' }] })));

// ---- 存檔 ----
ok('舊存檔沒有 tutorial 欄位：讀取後仍沒有（undefined）', migrateSave({ flights: 3 }).tutorial === undefined);
ok('tutorial 欄位 done／skipped 會保留', migrateSave({ tutorial: 'done' }).tutorial === 'done' && migrateSave({ tutorial: 'skipped' }).tutorial === 'skipped');
ok('tutorial 欄位不正確的值會被丟棄', migrateSave({ tutorial: 'hacked' }).tutorial === undefined);
const vet = { ...S({ coins: 999, xp: 1234, flights: 17, tutorialSeen: true, owned: ['u_navy', 's_day', 'l_plant'], achievements: ['first'], best: { tyo: 3 }, stats: { assisted: 5, stories: 2, routes: ['tyo'] }, records: [{ dest: '東京' }] }) } as ReturnType<typeof defaultSave>;
const done = saveAfterTutorial(vet, 'done');
const { tutorial: _t, tutorialSeen: _s, ...restA } = done; const { tutorial: _t2, tutorialSeen: _s2, ...restB } = vet;
ok('完成教學：只改 tutorial／tutorialSeen，其他資料（遊戲幣、經驗、班數、紀錄、成就、造型）完全不變', JSON.stringify(restA) === JSON.stringify(restB) && done.tutorial === 'done' && done.tutorialSeen);
ok('跳過教學：記為 skipped、tutorialSeen=true', saveAfterTutorial(S({}), 'skipped').tutorial === 'skipped' && saveAfterTutorial(S({}), 'skipped').tutorialSeen);
ok('曾完成教學，之後跳過：仍保留「已完成」', saveAfterTutorial(S({ tutorial: 'done' }), 'skipped').tutorial === 'done');
ok('跳過後再完成：改為已完成', saveAfterTutorial(S({ tutorial: 'skipped' }), 'done').tutorial === 'done');

// ---- 5 位固定旅客 ----
const tyo = DESTS.find((d) => d.id === TUTORIAL_DEST_ID)!;
ok('教學固定東京 FM 102', tyo.flightNo === 'FM 102' && tyo.city === '東京');
ok('教學旅客 5 位', TUTORIAL_PAX.length === 5 && TUTORIAL_PAX_N === 5);
const a = Array.from({ length: 5 }, (_, i) => makeTutorialPax(tyo, i));
const b = Array.from({ length: 5 }, (_, i) => makeTutorialPax(tyo, i));
const sig = (p: typeof a[0]) => [p.name, p.sprite, p.group, p.issue, p.need, p.seat, p.flightNo, p.dest, p.featured || '', p.line].join('|');
ok('每次產生的教學旅客都相同（姓名、外觀、組別、狀況、座位、航班、台詞）', a.map(sig).join() === b.map(sig).join(), a.map(sig));
ok('全部是本班旅客（FM 102 東京），沒有今日故事', a.every((p) => p.flightNo === 'FM 102' && p.dest === '東京' && !p.featured));
ok('第 1 位：一般旅客、第 1 組、沒有狀況', a[0].group === 1 && !a[0].issue && !a[0].need);
ok('第 2 位：第 2 組（一開始尚未開放）', a[1].group === 2 && !a[1].issue && !a[1].need);
ok('第 3 位：需要行動協助（方案 C 需要先對話）', a[2].need === 'elderly' && !a[2].issue && talkRequired(a[2]));
ok('第 4 位：隨身行李超出限制（方案 C 不需要先對話，直接掃描）', a[3].issue === 'bigBag' && !a[3].need && !talkRequired(a[3]));
ok('第 5 位：一般旅客、第 1 組', a[4].group === 1 && !a[4].issue && !a[4].need);
ok('只有第 3 位需要先對話', a.map((p) => talkRequired(p)).join() === 'false,false,true,false,false');
ok('教學旅客耐心都是滿的', a.every((p) => p.patience === 100));

// ---- 下一步推導 ----
const C = (o: Partial<{ needsTalk: boolean; scanned: boolean; scanning: boolean; right: 'board' | 'hold' | 'assist' }>) => ({ needsTalk: false, scanned: false, scanning: false, right: 'board' as const, ...o });
const E = (s: Partial<Parameters<typeof tutorialExpected>[0]>) => tutorialExpected({ modal: null, counter: null, heldWaiting: false, groupOpen: true, ...s });
ok('需要先對話 → 與旅客對話', E({ counter: C({ needsTalk: true }) }) === 'talk');
ok('未掃描 → 掃描登機證', E({ counter: C({}) }) === 'scan');
ok('掃描中 → 等待', E({ counter: C({ scanning: true }) }) === 'scanning');
ok('掃描完成 → 正確的處理按鈕（確認登機／稍候／協助）', E({ counter: C({ scanned: true }) }) === 'board' && E({ counter: C({ scanned: true, right: 'hold' }) }) === 'hold' && E({ counter: C({ scanned: true, right: 'assist' }) }) === 'assist');
ok('對話視窗：選擇 → 繼續', E({ modal: { kind: 'talk', phase: 'choose' } }) === 'talkChoose' && E({ modal: { kind: 'talk', phase: 'result' } }) === 'talkContinue');
ok('事件視窗：選擇 → 繼續', E({ modal: { kind: 'pax', phase: 'choose' } }) === 'eventChoose' && E({ modal: { kind: 'pax', phase: 'result' } }) === 'eventContinue');
ok('旅客在候機區、組別未開放 → 廣播開放組別', E({ heldWaiting: true, groupOpen: false }) === 'openGroup');
ok('組別已開放、旅客走回櫃檯中 → 等待', E({ heldWaiting: true, groupOpen: true }) === 'waitReturn');
ok('櫃檯沒有旅客 → 下一位走過來', E({}) === 'next');

// ---- 前輩提示 ----
const need: [number, TutorialAction][] = [[0, 'scan'], [0, 'board'], [1, 'scan'], [1, 'hold'], [1, 'openGroup'], [1, 'waitReturn'], [1, 'board'], [2, 'talk'], [2, 'talkChoose'], [2, 'talkContinue'], [2, 'scan'], [2, 'assist'], [3, 'scan'], [3, 'eventChoose'], [3, 'eventContinue'], [3, 'board'], [4, 'scan']];
ok('每位旅客的每個步驟都有前輩提示', need.every(([i, x]) => coachText(i, x).length > 0), need.filter(([i, x]) => !coachText(i, x)));
ok('每位旅客完成時都有前輩的一句話', [0, 1, 2, 3, 4].every((i) => coachText(i, 'done').length > 0));
ok('第 2 位回到櫃檯後有「再掃描一次」的提示', coachText(1, 'scanAgain').includes('再掃描'));
ok('第 5 位不逐步提示（任何步驟都只顯示同一句開場）', coachText(4, 'board') === coachText(4, 'scan') && coachText(4, 'hold') === coachText(4, 'scan'));
const R: ('board' | 'hold' | 'assist')[] = ['board', 'hold', 'assist'];
ok('所有錯誤處理按鈕組合都有說明', R.every((r) => R.filter((c) => c !== r).every((c) => wrongDecisionText(r, c).includes('再試一次'))));
ok('錯誤對話／事件選項有說明並要求重選', wrongChoiceText('talk', 'bad', '旅客聽不懂。').includes('旅客聽不懂') && wrongChoiceText('event', 'ok', '').includes('再選一次') && !wrongChoiceText('event', 'violation', '❌ 不可以').includes('❌'));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
