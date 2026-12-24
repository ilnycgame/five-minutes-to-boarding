// 登機證下方說明（Iris 2026-12-23）：掃描後請旅客稍候，旅客回到櫃檯時 scanned 會被重設為 false，
// 但舊的「登機證確認完成…」說明還留著，畫面會同時出現「尚未掃描」與「登機證確認完成」。這裡檢查顯示文字。
// npx esbuild tools/boarding_pass_note.test.ts --bundle --platform=node --loader:.png=empty | node
import { boardingPassNote } from '../src/mainHud';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const DONE = '登機證確認完成，請核對登機組別';

ok('未掃描的一般旅客：請先掃描登機證', boardingPassNote({ isCounter: true, scanned: false, needsTalk: false }) === '請先掃描登機證');
ok('未掃描、有話想說的旅客：旅客有話想說，請先與旅客對話', boardingPassNote({ isCounter: true, scanned: false, needsTalk: true }) === '旅客有話想說，請先與旅客對話');
ok('掃描後請稍候、回到櫃檯：不再顯示舊的「登機證確認完成」，改為請先掃描登機證', boardingPassNote({ note: DONE, isCounter: true, scanned: false, needsTalk: false }) === '請先掃描登機證');
ok('掃描後請稍候、回到櫃檯且有話想說：改為先與旅客對話', boardingPassNote({ note: DONE, isCounter: true, scanned: false, needsTalk: true }) === '旅客有話想說，請先與旅客對話');
ok('娃娃車旅客掃描後稍候回來：舊的「登機資格已確認」不顯示', boardingPassNote({ note: '登機資格已確認・娃娃車要在登機門托運', isCounter: true, scanned: false, needsTalk: false }) === '請先掃描登機證');
ok('輪椅旅客掃描後稍候回來：舊的「登機資格已確認」不顯示', boardingPassNote({ note: '登機資格已確認・自有輪椅要在登機門托運', isCounter: true, scanned: false, needsTalk: false }) === '請先掃描登機證');
ok('掃描完成：保留「登機證確認完成，請核對登機組別」', boardingPassNote({ note: DONE, isCounter: true, scanned: true, needsTalk: false }) === DONE);
ok('掃描完成、沒有說明：不顯示文字', boardingPassNote({ isCounter: true, scanned: true, needsTalk: false }) === '');
ok('對話選擇稍候的原因保留：等候第 N 組開始登機', boardingPassNote({ note: '等候第 3 組開始登機', isCounter: true, scanned: false, needsTalk: false }) === '等候第 3 組開始登機');
ok('協尋護照中的說明保留', boardingPassNote({ note: '協助尋找護照中', isCounter: true, scanned: false, needsTalk: false }) === '協助尋找護照中');
for (const n of ['人工核對完成，登機資格已確認', '座位已調整為 12C', '行李問題已處理，符合規定', '電子登機證已核對完成', '已事先向旅客確認狀況，處理會更順利'])
  ok(`已解決問題的說明保留：${n}`, boardingPassNote({ note: n, isCounter: true, scanned: false, needsTalk: false }) === n);
ok('查看排隊中旅客：沒有說明時顯示尚未查驗', boardingPassNote({ isCounter: false, scanned: false, needsTalk: false }) === '尚未查驗');
ok('查看稍候中旅客：掃描後稍候的舊說明不顯示，改為尚未查驗', boardingPassNote({ note: DONE, isCounter: false, scanned: false, needsTalk: false }) === '尚未查驗');
ok('查看稍候中旅客：稍候原因保留', boardingPassNote({ note: '找到登機證後將回到隊伍', isCounter: false, scanned: false, needsTalk: false }) === '找到登機證後將回到隊伍');

console.log(fail ? `FAILED ${fail}` : 'ALL PASS');
process.exit(fail ? 1 : 0);
