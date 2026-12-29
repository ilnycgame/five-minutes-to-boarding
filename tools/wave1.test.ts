// 第一波輕量版單元測試：
// npx esbuild tools/wave1.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty | node
import { DESTS, EVENTS, ISSUE_LINE } from '../src/data';
import { ART } from '../src/art';
import { ACHIEVEMENTS, RANK_EVENTS, eventsUnlocked } from '../src/progress';
import { defaultSave, migrateSave } from '../src/save';
import { personasForIssue } from '../src/personas';
import {
  planJfkSecCheck, shouldStartSecCheck, startSecCheck, isSecCheckActive,
  secCheckRemainSec, scanDurationForSecCheck, jfkLastMinReminderStep,
  isJfkUrgentLastMin, isBagDutyEvent, threeStarRouteCount, distinctRoutesFlown, ROUTE_MILESTONES, JFK_SEC_CHECK,
} from '../src/wave1';
import type { FlightResult } from '../src/types';

let fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : ''));
  if (!cond) fail++;
};

// 1. 各航線特色標籤與事件權重傾斜
ok('所有航線（含香港、札幌共 7 條）皆有非空白的特色標籤 trait', DESTS.length === 7 && DESTS.every((d) => typeof d.trait === 'string' && d.trait.trim().length > 0));
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));
ok('東京／紐約 lostPass 權重高於巴黎', (byId.tyo.weights.lostPass || 0) >= 3 && (byId.nyc.weights.lostPass || 0) >= 3 && (byId.tyo.weights.lostPass || 0) > (byId.par.weights.lostPass || 0));
ok('首爾／曼谷 dutyFree 權重高於巴黎與紐約', (byId.sel.weights.dutyFree || 0) >= 3 && (byId.bkk.weights.dutyFree || 0) >= 3 && (byId.sel.weights.dutyFree || 0) > (byId.par.weights.dutyFree || 0) && (byId.bkk.weights.dutyFree || 0) > (byId.nyc.weights.dutyFree || 0));
ok('Lv.0 已解鎖 lostPass 與 dutyFree', eventsUnlocked(0).has('lostPass') && eventsUnlocked(0).has('dutyFree') && RANK_EVENTS[0].includes('lostPass') && RANK_EVENTS[0].includes('dutyFree'));

// 2. 新事件卡與零新美術資源複用
const fakePax: any = { name: '林小安', flightNo: 'FM 102', dest: '東京', seat: '14A' };
const lpOpts = EVENTS.lostPass.options(fakePax);
ok('lostPass 有 3 個選項（幫查電子登機證／請先靠邊找／請回櫃檯補印）',
  lpOpts.length === 3 &&
  lpOpts.some((o) => o.label === '幫查電子登機證' && o.good === 'best' && o.outcome === 'resolve') &&
  lpOpts.some((o) => o.label === '請先靠邊找' && o.good === 'ok' && o.outcome === 'hold') &&
  lpOpts.some((o) => o.label === '請回櫃檯補印' && o.good === 'bad' && o.outcome === 'stay'),
);
const dfOpts = EVENTS.dutyFree.options(fakePax);
ok('dutyFree 有最佳／可接受／不佳三個選項且符合事件規則',
  dfOpts.length === 3 &&
  dfOpts.some((o) => o.good === 'best' && o.outcome === 'resolve') &&
  dfOpts.some((o) => o.good === 'ok' && o.outcome === 'resolve') &&
  dfOpts.some((o) => o.good === 'bad' && o.outcome === 'stay'),
);
ok('ART 具備 ev_lostPass 與 ev_dutyFree 圖示鍵（複用現有素材）', 'ev_lostPass' in ART && 'ev_dutyFree' in ART);
ok('ISSUE_LINE 具備 lostPass 與 dutyFree 台詞', !!ISSUE_LINE.lostPass && !!ISSUE_LINE.dutyFree);
ok('personasForIssue 可為 lostPass 與 dutyFree 找到相容旅客', personasForIssue('lostPass').length >= 3 && personasForIssue('dutyFree').length >= 3);
ok('isBagDutyEvent 只包含 dutyFree 與 bigBag', isBagDutyEvent('dutyFree') && isBagDutyEvent('bigBag') && !isBagDutyEvent('lostPass'));

// 3. 紐約 JFK 二次抽檢（30 遊戲秒）與最後 1 分鐘加速提醒
ok('只有紐約會排程二次抽檢，巴黎與其他航線為 null', planJfkSecCheck('par', 180) === null && planJfkSecCheck('tyo', 180) === null && planJfkSecCheck('nyc', 180) !== null);
const sc0 = planJfkSecCheck('nyc', 200, () => 0.5)!;
ok('二次抽檢排程落在登機中段（32%～52%）', Math.abs(sc0.at - 200 * 0.42) < 0.01);
ok('未到時間或被遮擋時不啟動二次抽檢', !shouldStartSecCheck(sc0, sc0.at - 1, 200, false) && !shouldStartSecCheck(sc0, sc0.at, 200, true));
ok('到達時間且無遮擋時啟動二次抽檢', shouldStartSecCheck(sc0, sc0.at, 200, false));
const rpg = 0.6;
const scActive = startSecCheck(sc0, 84, rpg);
ok('二次抽檢持續 30 遊戲秒', isSecCheckActive(scActive, 84) && isSecCheckActive(scActive, 84 + 29 * rpg) && !isSecCheckActive(scActive, 84 + 30 * rpg));
ok('secCheckRemainSec 正確換算剩餘遊戲秒', secCheckRemainSec(scActive, 84, rpg) === JFK_SEC_CHECK.GAME_SEC && secCheckRemainSec(scActive, 84 + 10 * rpg, rpg) === 20 && secCheckRemainSec(scActive, 84 + 31 * rpg, rpg) === 0);
ok('抽檢期間掃描時間略微拉長，結束後恢復原值', scanDurationForSecCheck(1.0, scActive, 84 + 5 * rpg) > 1.0 && scanDurationForSecCheck(1.0, scActive, 84 + 35 * rpg) === 1.0);

ok('紐約最後 1 分鐘有未抵達旅客時，40s 與 20s 各觸發一次加速提醒',
  jfkLastMinReminderStep('nyc', 50, 1, 0) === null &&
  jfkLastMinReminderStep('nyc', 39, 1, 0) === 1 &&
  jfkLastMinReminderStep('nyc', 35, 1, 1) === null &&
  jfkLastMinReminderStep('nyc', 19, 1, 1) === 2 &&
  jfkLastMinReminderStep('nyc', 10, 1, 2) === null,
);
ok('非紐約或無未抵達旅客不觸發加速提醒與緊急脈衝',
  jfkLastMinReminderStep('par', 19, 1, 0) === null &&
  jfkLastMinReminderStep('nyc', 19, 0, 0) === null &&
  isJfkUrgentLastMin('nyc', 45, 1, false) &&
  !isJfkUrgentLastMin('nyc', 45, 1, true) &&
  !isJfkUrgentLastMin('par', 45, 1, false),
);

// 4. 四個新成就與舊存檔向下相容
const ach = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
const baseResult = (over: Partial<FlightResult>): FlightResult => ({
  dest: byId.sel, faces: [], score: 1000, boarded: 10, referred: 0, boardable: 10, denied: 0, redirected: 0,
  waitingLeft: 0, total: 10, correct: 10, decisions: 10, sat: 90, eventsGood: 3, eventsTotal: 3, violations: 0,
  stars: 3, coins: 100, xp: 100, early: false, timeLeft: 20, log: [], validDenied: 0, playerDenied: 0,
  talkGood: 0, talkTotal: 0, stories: [], recap: [], missions: [], newAch: [], rankBefore: 0, challenge: false,
  ...over,
});
const s0 = defaultSave();

ok('【首爾血拚見證者】需在首爾且單場處理 >= 3 次免稅品／行李事件',
  !ach.seoul_shopper.check(baseResult({ dest: byId.sel, bagDutyHandled: 2 }), s0) &&
  ach.seoul_shopper.check(baseResult({ dest: byId.sel, bagDutyHandled: 3 }), s0) &&
  !ach.seoul_shopper.check(baseResult({ dest: byId.bkk, bagDutyHandled: 3 }), s0),
);
ok('【翻遍全世界】需累計幫助 >= 10 位找不到登機證旅客登機',
  !ach.find_everywhere.check(baseResult({}), { ...s0, stats: { ...s0.stats, lostPassHelped: 9 } }) &&
  ach.find_everywhere.check(baseResult({}), { ...s0, stats: { ...s0.stats, lostPassHelped: 10 } }),
);
ok('【JFK 終局守門員】需在紐約二次抽檢期間零失誤通關 >= 3 位',
  !ach.jfk_gatekeeper.check(baseResult({ dest: byId.nyc, jfkSecCheckBoarded: 2, jfkSecCheckMistakes: 0 }), s0) &&
  !ach.jfk_gatekeeper.check(baseResult({ dest: byId.nyc, jfkSecCheckBoarded: 3, jfkSecCheckMistakes: 1 }), s0) &&
  !ach.jfk_gatekeeper.check(baseResult({ dest: byId.par, jfkSecCheckBoarded: 3, jfkSecCheckMistakes: 0 }), s0) &&
  ach.jfk_gatekeeper.check(baseResult({ dest: byId.nyc, jfkSecCheckBoarded: 3, jfkSecCheckMistakes: 0 }), s0),
);
ok('【跨洲全制霸】固定里程碑：5 條不同航線拿過 3 星（區別於飛遍五條航線）',
  ROUTE_MILESTONES.THREE_STAR_5 === 5 &&
  threeStarRouteCount({ tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 2 }) === 4 &&
  threeStarRouteCount({ tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 3, nyc: 3 }) === 6 &&
  threeStarRouteCount(undefined) === 0 &&
  // 原本 5 條全 3 星的存檔仍解鎖（香港沒玩過也一樣）
  ach.transcontinental_master.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 3 } }) &&
  // 任 5 條不同航線 3 星即解鎖（含香港、少一條原本航線）
  ach.transcontinental_master.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 3, nyc: 2 } }) &&
  ach.transcontinental_master.check(baseResult({}), { ...s0, best: { tyo: 3, hkg: 3, bkk: 3, par: 3, nyc: 3 } }) &&
  // 只有 4 條 3 星不解鎖
  !ach.transcontinental_master.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, bkk: 3, par: 3, nyc: 2 } }) &&
  !ach.transcontinental_master.check(baseResult({}), { ...s0, best: { tyo: 3, sel: 3, hkg: 3, bkk: 3, par: 2, nyc: 2 } }),
);
ok('【飛遍三條／五條航線】固定里程碑：以不同航線數判定（重複 id 只算一次）',
  ROUTE_MILESTONES.WORLD_3 === 3 && ROUTE_MILESTONES.WORLD_5 === 5 &&
  distinctRoutesFlown(['tyo', 'tyo', 'sel']) === 2 && distinctRoutesFlown(undefined) === 0 &&
  !ach.world_3.check(baseResult({}), { ...s0, stats: { ...s0.stats, routes: ['tyo', 'sel', 'tyo', 'sel'] } }) &&
  ach.world_3.check(baseResult({}), { ...s0, stats: { ...s0.stats, routes: ['tyo', 'sel', 'hkg'] } }) &&
  !ach.world.check(baseResult({}), { ...s0, stats: { ...s0.stats, routes: ['tyo', 'sel', 'hkg', 'bkk', 'bkk'] } }) &&
  ach.world.check(baseResult({}), { ...s0, stats: { ...s0.stats, routes: ['tyo', 'sel', 'bkk', 'par', 'nyc'] } }) &&
  ach.world.check(baseResult({}), { ...s0, stats: { ...s0.stats, routes: ['tyo', 'sel', 'hkg', 'bkk', 'par'] } }),
);

// 舊版 localStorage 存檔（沒有 stats.lostPassHelped）應乾淨相容
const legacyRaw = {
  version: 2, coins: 350, xp: 800, upgrades: { scanner: 1 }, owned: ['u_navy', 's_day'],
  uniform: 'u_navy', scene: 's_day', records: [], best: { tyo: 3, sel: 2 },
  settings: { sfx: true, ambient: false, hints: true }, flights: 5, tutorialSeen: true,
  staff: 'f', achievements: ['first', 'perfect'],
  stats: { assisted: 4, stories: 2, routes: ['tyo', 'sel'] },
};
const migrated = migrateSave(legacyRaw);
ok('舊存檔 migrateSave 向下相容，lostPassHelped 預設為 0',
  migrated.stats.lostPassHelped === 0 && migrated.stats.assisted === 4 && migrated.best.tyo === 3 && migrated.achievements.includes('perfect'),
);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
