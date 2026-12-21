// 設計檢查第 3、4、9 項：主畫面資訊分層（只檢查畫面要顯示什麼，不涉及規則與計分）
import { readFileSync } from 'node:fs';
import { COUNTER_LED_MARQUEE_MS, FINAL_CALL_BUBBLE_MS, finalCallLine, counterLedMarquee, counterLedText, groupCardText, hudCards, stepTag, speakerId, showFinalCallCard, showStandaloneWcRow } from '../src/mainHud';
let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`); if (!cond) fail++; };

// #3 頂部分層
{
  const duty = hudCards({ tutorial: false, overtime: false });
  ok('值勤中頂部只有：倒數、已登機（不含評分；「目前登機」組別卡已移除，改由櫃檯 LED 顯示）', JSON.stringify(duty) === JSON.stringify(['timer', 'boarded']), duty);
  const ot = hudCards({ tutorial: false, overtime: true });
  ok('延長登機時頂部只留「+0:12／0:30」和已登機', JSON.stringify(ot) === JSON.stringify(['timer', 'boarded']), ot);
  const tut = hudCards({ tutorial: true, overtime: false });
  ok('教學維持：已登機、不計時、第一天上班 n/5（不含「目前登機」組別卡）', JSON.stringify(tut) === JSON.stringify(['boarded', 'timer', 'tutorial']), tut);
  ok('任何狀態頂部都不再有「目前登機」組別卡', [duty, ot, tut].every((c) => !(c as string[]).includes('group')));
  for (const o of [{ tutorial: false, overtime: false }, { tutorial: false, overtime: true }, { tutorial: true, overtime: false }]) {
    const c = hudCards(o);
    ok(`頂部資訊卡最多 3 張主要資訊（${JSON.stringify(o)}）`, c.filter((k) => k !== 'tutorial').length <= 3, c);
  }
}
// #4 最後登機只留廣播卡一處
{
  ok('最後登機：組別文字（櫃檯 LED 用）換成「最後登機」', groupCardText({ finalCall: true, allOpen: true, current: 4 }) === '最後登機');
  ok('組別文字：第 1 組／第 1–3 組／全部組別', groupCardText({ finalCall: false, allOpen: false, current: 1 }) === '第 1 組' && groupCardText({ finalCall: false, allOpen: false, current: 3 }) === '第 1–3 組' && groupCardText({ finalCall: false, allOpen: true, current: 4 }) === '全部組別');
  ok('教學組別文字不變', groupCardText({ tutorialOpen: 1, finalCall: false, allOpen: false, current: 1 }) === '第 1 組' && groupCardText({ tutorialOpen: 2, finalCall: false, allOpen: false, current: 1 }) === '第 1–2 組');
  for (const r of ['time', 'early'] as const) {
    const t = finalCallLine(r);
    ok(`最後登機地勤泡泡只有一句話（${r}）`, (t.match(/[。！？]/g) || []).length === 1 && t.endsWith('。') && t.length <= 24, t);
    ok(`最後登機地勤泡泡不重複廣播卡的人數（${r}）`, !/\d/.test(t), t);
  }
  ok('最後登機泡泡 2 秒後收起', FINAL_CALL_BUBBLE_MS === 2000);
}
// #8 延長登機時廣播卡收起（這時已經不能再廣播、也不能派人找）
{
  const base = { finalCalled: true, overtime: false, closing: false, gateClose: false };
  ok('最後登機、倒數中：顯示廣播卡', showFinalCallCard(base) === true);
  ok('還沒最後登機：不顯示廣播卡', showFinalCallCard({ ...base, finalCalled: false }) === false);
  ok('延長登機進行中：不顯示廣播卡', showFinalCallCard({ ...base, overtime: true }) === false);
  ok('延長登機結束進入關門核對：不顯示廣播卡', showFinalCallCard({ ...base, overtime: true, gateClose: true }) === false && showFinalCallCard({ ...base, gateClose: true }) === false);
  ok('停止登機畫面：不顯示廣播卡', showFinalCallCard({ ...base, closing: true }) === false && showFinalCallCard({ ...base, overtime: true, closing: true }) === false);
  const wc = { pending: true, ...base };
  ok('輪椅待交接：最後登機時併進廣播卡（不另外顯示）', showStandaloneWcRow(wc) === false);
  ok('輪椅待交接：還沒最後登機時獨立顯示', showStandaloneWcRow({ ...wc, finalCalled: false }) === true);
  ok('輪椅待交接：延長登機時廣播卡收起，交接列改回獨立顯示（交接輪椅仍可操作）', showStandaloneWcRow({ ...wc, overtime: true }) === true);
  ok('輪椅待交接：關門核對、停止登機時不顯示', showStandaloneWcRow({ ...wc, overtime: true, gateClose: true }) === false && showStandaloneWcRow({ ...wc, closing: true }) === false);
  ok('沒有待交接輪椅：不顯示交接列', showStandaloneWcRow({ ...wc, pending: false, overtime: true }) === false);
}
// #9 組別橫幅、泡泡最多一個、步驟併進按鈕
{
  ok('換組跑馬燈：第 N 組開始登機', counterLedMarquee({ kind: 'group', n: 3, allOpen: false }) === '第 3 組開始登機' && counterLedMarquee({ kind: 'group', n: 2, allOpen: false }) === '第 2 組開始登機');
  ok('換組跑馬燈：最後一組開放 = 全部組別開放登機', counterLedMarquee({ kind: 'group', n: 4, allOpen: true }) === '全部組別開放登機');
  ok('最後登機跑馬燈：最後登機廣播', counterLedMarquee({ kind: 'final' }) === '最後登機廣播');
  ok('LED 跑馬燈約 2.5 秒（跑一次就停回靜態）', COUNTER_LED_MARQUEE_MS === 2500);
  const S = (cur: number, n: number) => Array.from({ length: n }, (_, i) => ({ cur: i === cur, done: i < cur }));
  ok('步驟小字：掃描 → 確認組別 = 1/2、2/2', stepTag(S(0, 2)) === '1/2' && stepTag(S(1, 2)) === '2/2');
  ok('步驟小字：對話 → 掃描 → 處理 → 確認 = 3/4', stepTag(S(2, 4)) === '3/4');
  ok('只有一步時不顯示', stepTag(S(0, 1)) === null && stepTag([]) === null);
  const now = 1000;
  ok('櫃檯旅客有話時，只顯示櫃檯這位', speakerId({ counter: { id: 1, line: '我有問題' }, waiting: [{ id: 2, line: '好', lineUntil: 2000 }], queueSpeaker: 3, now }) === 1);
  ok('櫃檯沒有話時，換剛到候機區回話的旅客', speakerId({ counter: { id: 1 }, waiting: [{ id: 2, line: '好', lineUntil: 2000 }], queueSpeaker: 3, now }) === 2);
  ok('候機區回話已過時，換排隊中說話的旅客', speakerId({ counter: { id: 1 }, waiting: [{ id: 2, line: '好', lineUntil: 500 }], queueSpeaker: 3, now }) === 3);
  ok('紐約手機最後登機（calm）：只留櫃檯這位', speakerId({ counter: { id: 1 }, waiting: [{ id: 2, line: '好', lineUntil: 2000 }], queueSpeaker: 3, now, counterOnly: true }) === undefined);
}
// 櫃檯正面 LED：常駐靜態文字（組別文字沿用 groupCardText）
{
  const B = { finalCall: false, allOpen: false, current: 1 };
  ok('LED：目前登機 · 第 1 組', counterLedText(B) === '目前登機 · 第 1 組');
  ok('LED：目前登機 · 第 1–2 組', counterLedText({ ...B, current: 2 }) === '目前登機 · 第 1–2 組');
  ok('LED：目前登機 · 全部組別', counterLedText({ ...B, allOpen: true, current: 4 }) === '目前登機 · 全部組別');
  ok('LED：最後登機（不加前綴）', counterLedText({ finalCall: true, allOpen: true, current: 4 }) === '最後登機');
  ok('LED：延長登機', counterLedText({ finalCall: true, allOpen: true, current: 4, overtime: true }) === '延長登機');
  ok('LED：停止登機', counterLedText({ finalCall: true, allOpen: true, current: 4, overtime: true, closing: true }) === '停止登機');
  ok('LED：已關門（關門核對中，延長登機後也一樣）', counterLedText({ finalCall: true, allOpen: true, current: 4, gateClose: true }) === '已關門' && counterLedText({ finalCall: true, allOpen: true, current: 4, overtime: true, gateClose: true }) === '已關門');
  ok('LED：教學組別文字不變', counterLedText({ tutorialOpen: 1, ...B }) === '目前登機 · 第 1 組' && counterLedText({ tutorialOpen: 2, ...B }) === '目前登機 · 第 1–2 組');
  for (const o of [B, { ...B, current: 3 }, { ...B, allOpen: true, current: 4 }, { finalCall: true, allOpen: true, current: 4 }, { tutorialOpen: 2, ...B }]) {
    const card = groupCardText(o), led = counterLedText(o);
    ok(`LED 組別與組別文字一致（${card}）`, led === card || led === `目前登機 · ${card}`, { card, led });
  }
  const all = [counterLedText(B), counterLedText({ ...B, current: 2 }), counterLedText({ ...B, allOpen: true }), counterLedText({ ...B, overtime: true }), counterLedMarquee({ kind: 'group', n: 2, allOpen: false }), counterLedMarquee({ kind: 'group', n: 4, allOpen: true }), counterLedMarquee({ kind: 'final' })];
  ok('LED 文字夠短，放得進櫃檯燈箱（≤ 10 字）', all.every((t) => t.replace(/\s/g, '').length <= 10), all);
}
// 原始碼層級：評分不在值勤中顯示、地勤不再自動打招呼、計分本身還在
{
  const src = readFileSync(new URL('../src/screens/Game.tsx', import.meta.url), 'utf8');
  ok('Game 不再有值勤中的「評分」卡', !/htag yellow"><Img k="ic_score"/.test(src) && !src.includes('<div className="hval">{g.score}</div>'));
  ok('地勤不再自動說「您好，請出示您的登機證與護照」', !src.includes('您好，請出示您的登機證與護照'));
  ok('計分仍然照算（g.score 仍會累加並寫入結算）', src.includes('g.score += n'));
  ok('步驟列只在教學時顯示', /\{T && steps\.length > 0/.test(src));
  ok('Game 的廣播卡由 showFinalCallCard 決定（延長登機時收起）', /\{showFinalCallCard\(\{ finalCalled: !!g\.finalCalled, overtime: !!g\.ot,/.test(src) && !src.includes('{g.finalCalled && !closing && !g.gateClose && (() =>'));
  ok('Game 的獨立輪椅交接列由 showStandaloneWcRow 決定', /\{showStandaloneWcRow\(\{ pending: !!wcPend,[^}]*overtime: !!g\.ot/.test(src));
  ok('舊的 1 秒浮動組別橫幅已移除（改由櫃檯 LED 跑馬燈）', !src.includes('grp-banner') && !src.includes('groupBannerText'));
  ok('櫃檯 LED 在場景內（.world-in）並用 role="status"', /className="cled-screen" role="status" aria-live="polite"/.test(src) && src.indexOf('counter-led') > src.indexOf('<div className="world-in">') && src.indexOf('counter-led') < src.indexOf('{/* key 加前綴'));
  ok('換組跑馬燈：最後登機之後不再公告組別、托運／輪椅畫面時延後', /!g\.stroller && !g\.wc\) \{ g\.bannerGroup = cg; if \(!g\.finalCalled\) playLed\(counterLedMarquee\(\{ kind: 'group'/.test(src));
  ok('最後登機廣播時 LED 跑一次跑馬燈', src.includes("playLed(counterLedMarquee({ kind: 'final' }))"));
  ok('最後登機時目前登機卡不再加紅色樣式', !/group \$\{finalCall\(\) \? 'final'/.test(src));
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
