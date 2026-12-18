// 設計檢查第 3、4、9 項：主畫面資訊分層（只檢查畫面要顯示什麼，不涉及規則與計分）
import { readFileSync } from 'node:fs';
import { GROUP_BANNER_MS, FINAL_CALL_BUBBLE_MS, finalCallLine, groupBannerText, groupCardText, hudCards, stepTag, speakerId } from '../src/mainHud';
let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`); if (!cond) fail++; };

// #3 頂部分層
{
  const duty = hudCards({ tutorial: false, overtime: false });
  ok('值勤中頂部只有：目前登機、倒數、已登機（不含評分）', JSON.stringify(duty) === JSON.stringify(['group', 'timer', 'boarded']), duty);
  const ot = hudCards({ tutorial: false, overtime: true });
  ok('延長登機時頂部只留「+0:12／0:30」和已登機', JSON.stringify(ot) === JSON.stringify(['timer', 'boarded']), ot);
  const tut = hudCards({ tutorial: true, overtime: false });
  ok('教學維持原本的四張（不計時、第一天上班 n/5）', JSON.stringify(tut) === JSON.stringify(['group', 'boarded', 'timer', 'tutorial']), tut);
  for (const o of [{ tutorial: false, overtime: false }, { tutorial: false, overtime: true }, { tutorial: true, overtime: false }]) {
    const c = hudCards(o);
    ok(`頂部資訊卡最多 3 張主要資訊（${JSON.stringify(o)}）`, c.filter((k) => k !== 'tutorial').length <= 3, c);
  }
}
// #4 最後登機只留廣播卡一處
{
  ok('最後登機：目前登機卡只換文字', groupCardText({ finalCall: true, allOpen: true, current: 4 }) === '最後登機');
  ok('組別文字：第 1 組／第 1–3 組／全部組別', groupCardText({ finalCall: false, allOpen: false, current: 1 }) === '第 1 組' && groupCardText({ finalCall: false, allOpen: false, current: 3 }) === '第 1–3 組' && groupCardText({ finalCall: false, allOpen: true, current: 4 }) === '全部組別');
  ok('教學組別文字不變', groupCardText({ tutorialOpen: 1, finalCall: false, allOpen: false, current: 1 }) === '第 1 組' && groupCardText({ tutorialOpen: 2, finalCall: false, allOpen: false, current: 1 }) === '第 1–2 組');
  for (const r of ['time', 'early'] as const) {
    const t = finalCallLine(r);
    ok(`最後登機地勤泡泡只有一句話（${r}）`, (t.match(/[。！？]/g) || []).length === 1 && t.endsWith('。') && t.length <= 24, t);
    ok(`最後登機地勤泡泡不重複廣播卡的人數（${r}）`, !/\d/.test(t), t);
  }
  ok('最後登機泡泡 2 秒後收起', FINAL_CALL_BUBBLE_MS === 2000);
}
// #9 組別橫幅、泡泡最多一個、步驟併進按鈕
{
  ok('組別開放橫幅文字', groupBannerText(3) === '第 3 組開始登機');
  ok('組別開放橫幅 1 秒', GROUP_BANNER_MS === 1000);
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
// 原始碼層級：評分不在值勤中顯示、地勤不再自動打招呼、計分本身還在
{
  const src = readFileSync(new URL('../src/screens/Game.tsx', import.meta.url), 'utf8');
  ok('Game 不再有值勤中的「評分」卡', !/htag yellow"><Img k="ic_score"/.test(src) && !src.includes('<div className="hval">{g.score}</div>'));
  ok('地勤不再自動說「您好，請出示您的登機證與護照」', !src.includes('您好，請出示您的登機證與護照'));
  ok('計分仍然照算（g.score 仍會累加並寫入結算）', src.includes('g.score += n'));
  ok('步驟列只在教學時顯示', /\{T && steps\.length > 0/.test(src));
  ok('最後登機時目前登機卡不再加紅色樣式', !/group \$\{finalCall\(\) \? 'final'/.test(src));
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
