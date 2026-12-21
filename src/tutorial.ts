// ===== V6.3「第一天上班」互動式新手教學（Issue #11）=====
// 固定東京 FM 102 的 5 位教學旅客，一次一位、每位教一個操作。教學直接使用遊戲本身的掃描、對話、事件與判斷流程，
// 只覆寫：旅客資料（固定）、時間（不計時，沒有停止登機）、可以按的按鈕（錯誤選擇會先說明再重選，不扣分）。
// 教學完成／跳過／重玩都不會寫入航班紀錄、班數、遊戲幣、經驗值、任務或成就。
import type { Destination, IssueId, Pax, Save } from './types';
import { PERSONAS } from './personas';
import { makePax } from './engine';

export const TUTORIAL_DEST_ID = 'tyo';
export const TUTORIAL_PAX_N = 5;

/** 真正的新玩家：沒有任何執勤紀錄或進度，也還沒看過／跳過教學。舊玩家（有班數、經驗值或紀錄）不會被送進教學。 */
export function isNewPlayer(s: Pick<Save, 'flights' | 'xp' | 'records' | 'tutorialSeen' | 'tutorial'>): boolean {
  return s.flights === 0 && s.xp === 0 && (s.records?.length || 0) === 0 && !s.tutorialSeen && !s.tutorial;
}

interface TutorialPaxDef { persona: string; name: string; group: number; issue: IssueId | null; seat: string; line: string; topic: string }

/** 5 位固定教學旅客（順序、組別、狀況都固定） */
export const TUTORIAL_PAX: TutorialPaxDef[] = [
  { persona: 'pax_business', name: '陳志豪', group: 1, issue: null, seat: '12A', line: '您好，這是我的登機證。', topic: '掃描登機證，確認登機' },
  { persona: 'pax_vacation', name: '林美玲', group: 2, issue: null, seat: '27C', line: '輪到我了嗎？', topic: '組別還沒開始：請旅客稍候' },
  { persona: 'pax_special', name: '張奶奶', group: 0, issue: null, seat: '3D', line: '不好意思，可以協助我嗎？', topic: '有話想說：先對話、再掃描、安排協助' },
  { persona: 'v5_pax_tourist', name: '黃怡君', group: 1, issue: 'bigBag', seat: '18F', line: '這個箱子可以帶上去吧？', topic: '突發狀況：掃描後處理異常' },
  { persona: 'v5_pax_businesswoman', name: '周以樂', group: 1, issue: null, seat: '9B', line: '麻煩了！', topic: '自己完成一位旅客' },
];

/** 建立第 i 位教學旅客（使用遊戲本身的 makePax，再固定姓名、組別、座位與台詞） */
export function makeTutorialPax(dest: Destination, i: number): Pax {
  const d = TUTORIAL_PAX[i];
  const p = makePax(dest, PERSONAS[d.persona], d.issue, dest.groups);
  Object.assign(p, { name: d.name, group: d.group, seat: d.seat, flightNo: dest.flightNo, dest: dest.city, bag: undefined, patience: 100, expr: 'neutral' as const, line: d.line });
  return p;
}

/** 教學中「下一步應該做什麼」：依遊戲實際狀態推導，不另外記錄假進度 */
export type TutorialAction =
  | 'scan' | 'scanning' | 'talk' | 'talkChoose' | 'talkContinue' | 'eventChoose' | 'eventContinue'
  | 'board' | 'hold' | 'assist' | 'openGroup' | 'waitReturn' | 'next';

export interface TutorialSnapshot {
  modal: null | { kind: 'talk' | 'pax' | 'global'; phase: 'choose' | 'result' };
  counter: null | { needsTalk: boolean; scanned: boolean; scanning: boolean; right: 'board' | 'hold' | 'assist' };
  heldWaiting: boolean; // 目前這位教學旅客在候機區等候
  groupOpen: boolean;   // 他的組別已開放
}

export function tutorialExpected(s: TutorialSnapshot): TutorialAction {
  if (s.modal) {
    if (s.modal.kind === 'talk') return s.modal.phase === 'choose' ? 'talkChoose' : 'talkContinue';
    return s.modal.phase === 'choose' ? 'eventChoose' : 'eventContinue';
  }
  if (!s.counter) return s.heldWaiting ? (s.groupOpen ? 'waitReturn' : 'openGroup') : 'next';
  if (s.counter.needsTalk) return 'talk';
  if (s.counter.scanning) return 'scanning';
  if (!s.counter.scanned) return 'scan';
  return s.counter.right;
}

/** 地勤前輩的提示：每位旅客、每個步驟一句（第 5 位不給逐步提示） */
const COACH: Partial<Record<TutorialAction | 'scanAgain' | 'done', string>>[] = [
  {
    scan: '第一位旅客來了！先按「掃描登機證」，確認登機資格。',
    scanning: '掃描中……',
    board: '登機證是本班 FM 102、第 1 組，櫃檯上的 LED 也顯示第 1 組 → 按「確認登機」。',
    done: '做得好！航班和組別都正確，就可以確認登機。',
  },
  {
    scan: '下一位，一樣先掃描登機證。',
    scanning: '掃描中……',
    hold: '他是第 2 組，但現在只開放第 1 組 → 按「請旅客稍候」，請他先到候機區。',
    openGroup: '稍候不是取消登機喔！他會在候機區等。正式值勤時組別會隨時間開放，現在按「廣播：第 2 組開始登機」。',
    waitReturn: '第 2 組開始登機了，旅客正走回櫃檯……',
    scanAgain: '旅客回到櫃檯了，再掃描一次登機證。',
    board: '現在第 2 組已經開始登機 → 按「確認登機」。',
    done: '稍候的旅客，等組別開放後一樣能順利登機。',
  },
  {
    talk: '出現「旅客有話想說……」時，要先和旅客對話 → 按「與旅客對話」。',
    talkChoose: '奶奶需要行動協助，選一個能讓她安心的回應。',
    talkContinue: '看完結果按「繼續」。',
    scan: '對話不能取代查驗，還是要掃描登機證。',
    scanning: '掃描中……',
    assist: '奶奶需要行動協助 → 按「安排登機協助」，由服務人員陪同登機。',
    done: '需要協助的旅客：先對話、再掃描、最後安排登機協助。',
  },
  {
    scan: '這位旅客沒有特別要說的，直接掃描登機證就好。',
    scanning: '掃描中……',
    eventChoose: '行李超過尺寸，不能直接放行。選一個符合規定、又能解決問題的做法。',
    eventContinue: '問題解決了，按「繼續」。',
    board: '異常處理好之後，還是要確認組別：第 1 組 → 按「確認登機」。',
    done: '遇到突發狀況，先依規定處理好，再確認登機。',
  },
  {
    scan: '最後一位交給你了！自己完成查驗和登機吧。',
    done: '太棒了，五位旅客都順利完成！',
  },
];

export function coachText(i: number, a: TutorialAction | 'scanAgain' | 'done'): string {
  const row = COACH[i] || {};
  if (i === TUTORIAL_PAX_N - 1 && a !== 'done') return row.scan!; // 第 5 位：只有一句開場，不逐步提示
  return row[a] || (a === 'next' ? '下一位旅客正在走過來……' : '');
}

/** 錯誤的處理按鈕：前輩先說明原因，再讓玩家重選（不改變遊戲狀態、不扣分） */
export function wrongDecisionText(right: 'board' | 'hold' | 'assist', chosen: 'board' | 'hold' | 'assist'): string {
  if (right === 'assist') return '這位旅客需要行動協助，不能讓她自己登機，也不該請她在旁邊等。再試一次！';
  if (right === 'hold') return chosen === 'board' ? '現在只開放第 1 組，第 2 組還不能登機喔。再試一次！' : '他沒有需要協助，只是組別還沒輪到。再試一次！';
  return chosen === 'hold' ? '他的組別已經開始登機了，不需要等候。再試一次！' : '這位旅客不需要特別協助。再試一次！';
}

/** 錯誤的對話／事件選項：說明原因後重選 */
export function wrongChoiceText(kind: 'talk' | 'event', good: 'ok' | 'bad' | 'violation', detail: string): string {
  if (kind === 'talk') return `${detail} 再想想，怎麼回應能讓旅客安心？`;
  if (good === 'ok') return '這樣也可以，但不是最好的做法。今天先學最標準、最快解決問題的方式，再選一次！';
  return `${detail.replace(/^❌\s*/, '')} 再選一次！`;
}

/** 完成教學時顯示的學習重點 */
export const TUTORIAL_LEARNED = [
  '先掃描登機證，確認航班與組別',
  '組別還沒開始 → 請旅客稍候，開放後再回來登機',
  '旅客有話想說 → 先對話，再掃描，需要時安排登機協助',
  '突發狀況 → 依規定處理好，再確認登機',
];

/** 教學完成／跳過後的存檔：只記錄教學狀態，不動其他任何資料 */
export function saveAfterTutorial(s: Save, result: 'done' | 'skipped'): Save {
  const tutorial = s.tutorial === 'done' ? 'done' : result; // 曾經完成過，之後跳過也保留「已完成」
  return { ...s, tutorialSeen: true, tutorial };
}
