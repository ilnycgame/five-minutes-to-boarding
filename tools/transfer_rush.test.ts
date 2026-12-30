// 香港 HKG 專屬故事旅客「趕轉機的急驚風商務哥」（transferRush，第二批新航線 PR 2）單元測試：
// npx esbuild tools/transfer_rush.test.ts --bundle --platform=node --format=esm --loader:.png=empty --loader:.webp=empty --outfile=tools/.transfer_rush.test.mjs && node tools/.transfer_rush.test.mjs; rm -f tools/.transfer_rush.test.mjs
// 測 Iris 2026-12-24 拍板的規則：最佳解耗時 4 秒、請他排隊後 25% 再次催促、「安撫，請他照常排隊」不計入妥善處理；
// 出場規則（香港前 2 班必出、之後 50%、香港不抽「急著出差的商務旅客」）；其他航線與既有成就不受影響。
import { readFileSync } from 'node:fs';
import { DESTS, EVENTS, ISSUE_LINE, PAX_SAY, RANKS } from '../src/data';
import { ACHIEVEMENTS, RANK_EVENTS, eventsUnlocked } from '../src/progress';
import { FEATURED } from '../src/personas';
import { generateFlight } from '../src/engine';
import { getDialog } from '../src/dialogs';
import { defaultSave } from '../src/save';
import { ART } from '../src/art';
import {
  TRANSFER_RUSH, transferRushOn, rollTransferUrge, transferRushChoice, isTransferRushHandled, isTransferRushSnubbed,
} from '../src/transferRush';
import type { EventOption, Save } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const src = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const byId = Object.fromEntries(DESTS.map((d) => [d.id, d]));
const hkg = byId.hkg;
const QUEUE_LABEL = '安撫，請他照常排隊';

// ---- 1. Iris 拍板的數值 ----
ok('最佳解耗時常數 BEST_SEC = 4', TRANSFER_RUSH.BEST_SEC === 4);
ok('再次催促機率 URGE_CHANCE = 0.25', TRANSFER_RUSH.URGE_CHANCE === 0.25);
ok('香港前 2 班必出、之後 50%', TRANSFER_RUSH.FORCED_FLIGHTS === 2 && TRANSFER_RUSH.CHANCE === 0.5);
ok('香港倒數仍為 220 秒（3:40，PR #83 不動）', hkg.flightSec === 220);

// ---- 2. 事件卡三選一 ----
const ev = EVENTS.transferRush;
ok('EVENTS.transferRush 存在，id／標題正確', !!ev && ev.id === 'transferRush' && ev.title === '趕轉機的商務旅客');
const opts = ev.options();
ok('三個選項', opts.length === 3, opts.length);
const best = opts.find((o) => o.good === 'best')!;
const verify = opts.find((o) => o.outcome === 'resolve')!;
const queue = opts.find((o) => o.outcome === 'hold')!;
ok('最佳解：請督導引導走優先通道分流登機、耗時 4 秒、陪同登機（refer）、滿意度 +14',
  !!best && best.label === '請督導引導走優先通道分流登機' && best.time === 4 && best.outcome === 'refer' && best.sat === 14, best);
ok('只有一個最佳解', opts.filter((o) => o.good === 'best').length === 1);
ok('穩妥解：現場核對第二段登機證與轉機時間後放行、ok、8 秒、回櫃檯確認（resolve）、+6',
  !!verify && verify.label === '現場核對第二段登機證與轉機時間後放行' && verify.good === 'ok' && verify.time === 8 && verify.sat === 6, verify);
ok(`第三項文案為「${QUEUE_LABEL}」、ok、2 秒、請旅客稍候（hold）、滿意度 −10`,
  !!queue && queue.label === QUEUE_LABEL && queue.good === 'ok' && queue.time === 2 && queue.sat === -10, queue);
ok('三個選項都沒有違規或 bad（商務哥沒有陷阱選項）', opts.every((o) => o.good === 'best' || o.good === 'ok'));
ok('最佳解比穩妥解快、比請他排隊慢（代價是無線電確認時間）', best.time > queue.time && best.time < verify.time);
ok('事件描述帶入旅客姓名與兩段登機證', ev.desc({ name: '林先生' } as never).includes('林先生') && ev.desc({ name: 'x' } as never).includes('兩段登機證'));
ok('事件卡圖示沿用既有美術（ev_late）', (ART as Record<string, unknown>).ev_transferRush === ART.ev_late);

// ---- 3. 妥善處理判定（「安撫，請他照常排隊」不計入） ----
ok('選項對應：督導＝priority、現場核對＝verify、請他排隊＝queue',
  transferRushChoice(best) === 'priority' && transferRushChoice(verify) === 'verify' && transferRushChoice(queue) === 'queue');
ok('督導優先通道算妥善處理', isTransferRushHandled(transferRushChoice(best)));
ok('現場核對算妥善處理', isTransferRushHandled(transferRushChoice(verify)));
ok(`「${QUEUE_LABEL}」不算妥善處理`, !isTransferRushHandled(transferRushChoice(queue)));
ok('其他結果類型（例：stay）不算妥善處理', transferRushChoice({ outcome: 'stay' } as Pick<EventOption, 'outcome'>) === null && !isTransferRushHandled(null));
{
  // 模擬一班依序選三個選項各一次的計數（與 Game.tsx chooseOption 相同的計數方式）
  let handled = 0, queued = 0;
  for (const o of [best, verify, queue, queue]) {
    const c = transferRushChoice(o);
    if (isTransferRushHandled(c)) handled++; else if (c === 'queue') queued++;
  }
  ok('計數器：督導 1 次＋核對 1 次＝妥善處理 2；請他排隊 2 次只記在 queued', handled === 2 && queued === 2, { handled, queued });
}
ok('今日故事回顧：被請照常排隊的商務哥算處理不當', isTransferRushSnubbed({ featured: TRANSFER_RUSH.ID, transferSnub: true }));
ok('今日故事回顧：沒被請排隊的商務哥不受影響', !isTransferRushSnubbed({ featured: TRANSFER_RUSH.ID }) && !isTransferRushSnubbed({ featured: TRANSFER_RUSH.ID, transferSnub: false }));
ok('今日故事回顧：其他故事旅客不受 transferSnub 影響', !isTransferRushSnubbed({ featured: 'grandma', transferSnub: true }));

// ---- 4. 再次催促 25% ----
ok('亂數 < 0.25 再次催促、≥ 0.25 不會', rollTransferUrge(() => 0) && rollTransferUrge(() => 0.2499) && !rollTransferUrge(() => 0.25) && !rollTransferUrge(() => 0.99));
{
  const N = 20000; let n = 0;
  for (let i = 0; i < N; i++) if (rollTransferUrge()) n++;
  ok(`${N} 次試驗再次催促比例落在 23%～27%`, n / N >= 0.23 && n / N <= 0.27, (n / N).toFixed(4));
}
ok('再次催促：延遲 6～10 遊戲秒、滿意度 −5、耐心 −10、只用對話泡泡台詞',
  TRANSFER_RUSH.URGE_DELAY[0] === 6 && TRANSFER_RUSH.URGE_DELAY[1] === 10 && TRANSFER_RUSH.URGE_SAT === -5 && TRANSFER_RUSH.URGE_PATIENCE === -10 && TRANSFER_RUSH.URGE_LINE.length > 0);

// ---- 5. Game.tsx 接線（原始碼檢查） ----
{
  const game = src('src/screens/Game.tsx');
  ok('Game：選「請他排隊」後設定 transferSnub、用 rollTransferUrge 決定再次催促', /ev === 'transferRush'[\s\S]{0,400}transferSnub = true[\s\S]{0,300}rollTransferUrge\(\)/.test(game));
  ok('Game：再次催促只在候機區等候時觸發一次（觸發後清除 urgeAt）', /p\.state === 'waiting' && p\.urgeAt !== undefined && g\.t >= p\.urgeAt\)[\s\S]{0,80}p\.urgeAt = undefined/.test(game));
  ok('Game：故事回顧排除被請排隊的商務哥', game.includes('&& !isTransferRushSnubbed(p)'));
  ok('Game：妥善處理計數只在 isTransferRushHandled 時 +1', /if \(isTransferRushHandled\(choice\)\) g\.transferRushHandled\+\+;/.test(game));
  ok('Game：結算帶出 transferRushHandled／transferRushQueued', game.includes('transferRushHandled: g.transferRushHandled, transferRushQueued: g.transferRushQueued'));
  ok('Game：耗時仍走既有 evCost（不另改計分或耗時規則）', /g\.t \+= evCost\(o, mp\) \* RPG;/.test(game));
}

// ---- 6. 台詞與對話 ----
// 12/28 香港試玩（Iris）：櫃檯泡泡與事件卡上的台詞精簡成一句（寬手機上原本一長行被裁切）；事件卡 desc 與 dialogs.ts 不變
const TR_LINE = '我到香港轉機只剩 50 分鐘，登機箱不能機邊托運，能讓我先上嗎？';
ok('ISSUE_LINE 有 transferRush（走到櫃檯不會出錯），為精簡後的台詞', ISSUE_LINE.transferRush === TR_LINE, ISSUE_LINE.transferRush);
ok('商務旅客開場台詞 transferRush 為精簡後的台詞', PAX_SAY.pax_business.transferRush === TR_LINE, PAX_SAY.pax_business.transferRush);
ok('事件卡描述不變（兩段登機證、倫敦、50 分鐘、不想機邊托運）', (ev.desc({ name: '王' } as never) as string) === '王 手持兩段登機證：台北→香港，再轉機飛倫敦。轉機時間只剩 50 分鐘，他希望能先登機，也不想讓登機箱機邊托運。');
{
  const d = getDialog({ featured: TRANSFER_RUSH.ID, issue: 'transferRush', kind: 'business', group: 3, need: null, dest: '香港', name: 'x', sprite: 'pax_business' } as never, { groupOpen: false, group: 3 });
  ok('先對話台詞（dialogs.ts）不變', d.line === '我到香港接下一班轉機只剩 50 分鐘！能讓我先上嗎？', d.line);
  const b = d.options.filter((o) => o.good === 'best');
  ok('先對話：最佳回應是查驗兩段登機證（scan），不用 prep（不會把 4 秒減半）', b.length === 1 && b[0].action === 'scan' && d.options.every((o) => o.action !== 'prep'), d.options.map((o) => [o.good, o.action]));
}

// ---- 7. 出場規則 ----
const story = FEATURED.find((f) => f.id === TRANSFER_RUSH.ID)!;
ok('FEATURED 有趕轉機的急驚風商務哥：商務旅客、事件 transferRush、Lv.1、耐心 60、只在香港',
  !!story && story.title === '趕轉機的急驚風商務哥' && story.persona === 'pax_business' && story.issue === 'transferRush' && story.minRank === 1 && story.patience === 60 && JSON.stringify(story.onlyRoutes) === '["hkg"]', story);
ok('結局文案', story.goodEnd === '他在登機門前比了個讚，說到香港一定趕得上。' && story.badEnd === '他一路碎念上機，說下次要選別家航空。');
ok('「急著出差的商務旅客」在香港暫停', JSON.stringify(FEATURED.find((f) => f.id === 'business_trip')!.skipRoutes) === '["hkg"]');
ok('transferRush 在 Lv.1 解鎖', RANK_EVENTS[1].includes('transferRush') && eventsUnlocked(1).has('transferRush') && !eventsUnlocked(0).has('transferRush'));
ok('沒有任何航線的事件權重含 transferRush（只隨故事旅客出現）', DESTS.every((d) => !('transferRush' in d.weights)));
ok('transferRushOn：0、1 班必出', transferRushOn(0, () => 0.99) && transferRushOn(1, () => 0.99));
ok('transferRushOn：第 3 班起 < 0.5 出現、≥ 0.5 不出現', transferRushOn(2, () => 0.49) && !transferRushOn(2, () => 0.5) && !transferRushOn(10, () => 0.9));

const save = (n: number) => ({ ...defaultSave(), xp: RANKS[1].xp, flights: n, records: Array.from({ length: n }, () => ({ dest: '香港', flightNo: hkg.flightNo, stars: 2, score: 0, boarded: 0, total: 0, sat: 0, coins: 0, date: 0 })) }) as Save;
for (const done of [0, 1]) {
  let bad = 0, grp = 0, biz = 0, iss = 0;
  for (let i = 0; i < 400; i++) {
    const { pax, late } = generateFlight(hkg, save(done), 1);
    const all = [...pax, ...late];
    const tr = all.filter((p) => p.featured === TRANSFER_RUSH.ID);
    if (tr.length !== 1) bad++;
    else {
      if (tr[0].group < 2 || tr[0].group > 3 || tr[0].state !== 'queue') grp++;
      if (tr[0].issue !== 'transferRush' || tr[0].patience !== 60 || tr[0].sprite !== 'pax_business') iss++;
    }
    if (all.some((p) => p.featured === 'business_trip')) biz++;
    if (all.filter((p) => p.featured).length > 2) bad++;
  }
  ok(`香港已完成 ${done} 班：400 班每班剛好 1 位商務哥、排在第 2～3 組、事件／耐心正確、故事旅客不超過 2 位、沒有急著出差的商務旅客`, bad === 0 && grp === 0 && iss === 0 && biz === 0, { bad, grp, iss, biz });
}
{
  const N = 2000; let n = 0, biz = 0;
  for (let i = 0; i < N; i++) {
    const { pax, late } = generateFlight(hkg, save(5), 1);
    if ([...pax, ...late].some((p) => p.featured === TRANSFER_RUSH.ID)) n++;
    if ([...pax, ...late].some((p) => p.featured === 'business_trip')) biz++;
  }
  ok(`香港第 6 班起 ${N} 班：商務哥出現率 45%～55%、急著出差的商務旅客 0 次`, n / N >= 0.45 && n / N <= 0.55 && biz === 0, { rate: n / N, biz });
}
{
  // 只算其他航線「香港」的紀錄不影響必出判定：用別條航線的紀錄當存檔，香港仍算 0 班 → 必出
  const s = { ...save(0), records: Array.from({ length: 10 }, () => ({ dest: '東京', flightNo: byId.tyo.flightNo, stars: 3, score: 0, boarded: 0, total: 0, sat: 0, coins: 0, date: 0 })) } as Save;
  let miss = 0;
  for (let i = 0; i < 200; i++) if (!generateFlight(hkg, s, 1).pax.some((p) => p.featured === TRANSFER_RUSH.ID)) miss++;
  ok('必出判定只算香港自己的班次（其他航線 10 班紀錄不影響）', miss === 0, miss);
}
{
  const others = DESTS.filter((d) => d.id !== 'hkg');
  let hit = 0, bizSeen = 0;
  for (const d of others) for (let i = 0; i < 300; i++) {
    const { pax, late } = generateFlight(d, { ...defaultSave(), xp: 99999 }, 4);
    const all = [...pax, ...late];
    if (all.some((p) => p.featured === TRANSFER_RUSH.ID || p.issue === 'transferRush')) hit++;
    if (all.some((p) => p.featured === 'business_trip')) bizSeen++;
  }
  ok('其他 5 條航線 1500 班：0 位商務哥、0 張 transferRush 事件卡', hit === 0, hit);
  ok('其他航線仍會出現「急著出差的商務旅客」（只在香港暫停）', bizSeen > 0, bizSeen);
}
{
  // Lv.0 不會有商務哥（即使用 Lv.0 職級硬產生香港航班）
  let hit = 0;
  for (let i = 0; i < 200; i++) if (generateFlight(hkg, { ...defaultSave() }, 0).pax.some((p) => p.featured === TRANSFER_RUSH.ID)) hit++;
  ok('職級 Lv.0 不會出現商務哥', hit === 0, hit);
}

// ---- 8. 範圍：既有成就清單只多了 PR 3 的【轉機不掉棒】（排在跨洲全制霸前） ----
ok('成就清單：既有成就不變，只在 transcontinental_master 前加入 hkg_transfer（PR 3）；札幌上線補的 world_7、transcontinental_master_7 各排在 5 條階之後；札幌 PR 3 的 cts_carry 排在最後',
  JSON.stringify(ACHIEVEMENTS.map((a) => a.id)) === JSON.stringify(['first', 'perfect', 'clean', 'listener', 'helper', 'storyteller', 'all_clear', 'world_3', 'world', 'world_7', 'stroller', 'wheelchair_handover', 'seoul_shopper', 'find_everywhere', 'jfk_gatekeeper', 'hkg_transfer', 'transcontinental_master', 'transcontinental_master_7', 'cts_carry']),
  ACHIEVEMENTS.map((a) => a.id));

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
if (fail) process.exit(1);
