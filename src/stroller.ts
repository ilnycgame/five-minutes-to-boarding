// ===== V6.4 機邊托運娃娃車（Issue #13）=====
// 帶娃娃車的親子旅客：掃描通過後開啟「機邊托運」畫面，依序「貼行李條 → 長按套大袋 → 交給機邊同事」，
// 交接的當下才算完成登機（不用再按一次「確認登機」）。這裡只放規則與數值，畫面在 Game.tsx。
import type { Pax, Save } from './types';

/** 會出現娃娃車旅客的航線：曼谷（★★）以上全部（2026-12-10 使用者確認） */
export const STROLLER_ROUTES: readonly string[] = ['bkk', 'par', 'nyc'];
/** 這些航線每班必定 1 位（2026-12-10 使用者確認；Issue 建議每班最多一件） */
export const STROLLER_PER_FLIGHT = 1;
/** 娃娃車旅客在隊伍中的位置：第 2～4 位，確保每班都會輪到 */
export const STROLLER_SLOT_MIN = 1;
export const STROLLER_SLOT_MAX = 3;

/**
 * 成功交接的額外報酬（每位旅客只發一次）。
 * 現有遊戲沒有「每完成一次特殊服務就給獎勵」的規則，數值集中在這裡，Draft PR 標示待確認。
 * 2026-12-10 使用者選擇：每台 +10 遊戲幣（航班結算時加入，不乘挑戰倍率或家具加成）、+15 分（交接當下加分）。
 * 不使用每班任務 assist2 的 30 遊戲幣，也不把娃娃車算成「陪同登機」去觸發任務。
 */
export const STROLLER_BONUS = { coins: 10, score: 15 } as const;
/** 第一次成功交接解鎖的成就 */
export const STROLLER_ACH = { id: 'stroller', title: '小車也登機', desc: '第一次在登機門完成娃娃車機邊托運' } as const;

/** 長按套袋需要的時間（毫秒）：3 秒；放開就歸零。
 * 2026-12-10 Iris 實機試玩覺得 1 秒太快（像點一下），Slack 討論後定 3 秒（5 秒容易變成乾等，手滑還要重來）。 */
export const WRAP_HOLD_MS = 3000;
/** 套袋三個階段（依進度顯示，讓玩家看得到袋子一步步套上去） */
export const WRAP_PHASES = [
  { until: 1 / 3, label: '套進車輪' },
  { until: 2 / 3, label: '往上拉' },
  { until: 1, label: '束緊袋口' },
] as const;
export const wrapPhase = (wrap: number) => WRAP_PHASES.find((p) => wrap < p.until)?.label ?? WRAP_PHASES[WRAP_PHASES.length - 1].label;
/** 交接動畫（同事把車推走）的時間；狀態在點下的當下就已完成，動畫結束才關掉畫面 */
export const HANDOVER_ANIM_MS = 950;

export type StrollerStage = 'tag' | 'wrap' | 'handover' | 'leaving';
export interface StrollerState {
  paxId: number;
  stage: StrollerStage;
  /** 套袋進度 0～1（只有 wrap 階段會變動；放開就歸零） */
  wrap: number;
  /** 行李條已貼上（貼上後就不會再拿掉，套袋中斷也保留） */
  tagged: boolean;
  /** 首次教學：這次托運期間暫停航班倒數 */
  teach: boolean;
  /** 已完成交接並發放獎勵（防止連點重複發放） */
  awarded: boolean;
}

export const isStrollerRoute = (destId: string) => STROLLER_ROUTES.includes(destId);

/** 首次教學：這個存檔還沒有完成過娃娃車教學（完成交接才標記，中途離開下次仍會教） */
export const strollerTeachPending = (s: Pick<Save, 'strollerTutorial'>) => s.strollerTutorial !== 'done';

/** 娃娃車旅客要插入隊伍的位置（避開第 1 位：第一位固定是沒有異常的一般旅客） */
export function strollerSlot(n: number, rand: () => number = Math.random): number {
  const max = Math.max(STROLLER_SLOT_MIN, Math.min(STROLLER_SLOT_MAX, n - 1));
  return STROLLER_SLOT_MIN + Math.floor(rand() * (max - STROLLER_SLOT_MIN + 1));
}

/** 可以開啟托運畫面：娃娃車旅客、已對話（若需要）並掃描通過、沒有未解決的異常或協助需求、尚未登機 */
export function canOpenStroller(p: Pick<Pax, 'stroller' | 'scanned' | 'issue' | 'need' | 'boarded' | 'strollerDone' | 'state'>): boolean {
  return !!p.stroller && !p.strollerDone && p.scanned && !p.issue && !p.need && !p.boarded && p.state === 'counter';
}

export function openStroller(paxId: number, teach: boolean): StrollerState {
  return { paxId, stage: 'tag', wrap: 0, tagged: false, teach, awarded: false };
}

/** 1. 點娃娃車貼行李條：貼好才開放套袋 */
export function tapStroller(st: StrollerState): StrollerState {
  if (st.stage !== 'tag') return st;
  return { ...st, stage: 'wrap', tagged: true, wrap: 0 };
}

/** 2. 長按套袋：依按住的時間更新進度；滿格就進入可交接 */
export function holdWrap(st: StrollerState, heldMs: number): StrollerState {
  if (st.stage !== 'wrap') return st;
  const wrap = Math.max(0, Math.min(1, heldMs / WRAP_HOLD_MS));
  return wrap >= 1 ? { ...st, wrap: 1, stage: 'handover' } : { ...st, wrap };
}

/** 手滑放開、離開範圍、觸控取消、切走頁面、暫停：套袋進度歸零，行李條保留 */
export function releaseWrap(st: StrollerState): StrollerState {
  if (st.stage !== 'wrap') return st;
  return { ...st, wrap: 0 };
}

/** 長按是怎麼開始的：滑鼠／觸控（pointer）或鍵盤空白鍵／Enter（key） */
export type HoldSrc = 'pointer' | 'key';
/** 中斷來源：滑鼠／觸控事件（放開、移出、取消、失去 capture）只會結束「由滑鼠／觸控開始」的長按；
 * 'any'（放開按鍵、Escape、失焦、暫停、切走頁面）一律結束。用鍵盤按住時滑鼠飄出娃娃車，不會中斷套袋。 */
export const holdEndsBy = (held: HoldSrc, by: 'pointer' | 'any') => by === 'any' || by === held;

/** 3. 交給機邊同事：只有套好袋才可以；同一位旅客只會成功一次 */
export const canHandover = (st: StrollerState | null | undefined) => !!st && st.stage === 'handover' && !st.awarded;
export function handover(st: StrollerState): StrollerState {
  if (!canHandover(st)) return st;
  return { ...st, stage: 'leaving', awarded: true };
}

/** 三個步驟的完成狀態（畫面上方步驟列） */
export function strollerSteps(st: StrollerState): { label: string; done: boolean; cur: boolean }[] {
  const order: StrollerStage[] = ['tag', 'wrap', 'handover'];
  const at = st.stage === 'leaving' ? 3 : order.indexOf(st.stage);
  return ['貼行李條', '長按套袋', '交給機邊同事'].map((label, i) => ({ label, done: i < at, cur: i === at }));
}

/** 畫面上的操作說明（一般與教學都會顯示） */
export function strollerHint(st: StrollerState): string {
  switch (st.stage) {
    case 'tag': return '點一下娃娃車，貼上行李條';
    case 'wrap': return st.wrap > 0 ? `${wrapPhase(st.wrap)}中……繼續按住` : '按住娃娃車約 3 秒，直到進度條跑滿';
    case 'handover': return '套袋完成，點右側的機邊同事交接';
    case 'leaving': return '機邊同事把娃娃車推走了';
  }
}

/** 首次教學：地勤前輩的提示（倒數暫停中） */
export function strollerCoach(st: StrollerState, slipped = false): string {
  if (slipped) return '手放開了，袋子掉下來，沒關係！行李條還在，再按住娃娃車一次就好。';
  switch (st.stage) {
    case 'tag': return '帶娃娃車的旅客要在登機門把車收下來托運。先點一下娃娃車，掛上行李條。倒數先幫你暫停。';
    case 'wrap': return '接著套大袋：按住娃娃車不要放，大約 3 秒，袋子會從車輪套進去、往上拉、束緊袋口，進度條跑滿就套好了。';
    case 'handover': return '套好了！點右邊的機邊同事，請他把車送到機邊。交接完旅客就算登機，不用再按確認登機。';
    case 'leaving': return '完成！之後再遇到娃娃車就要自己來，倒數會照常進行喔。';
  }
}

/** 交接後角落的小提示：同一次交接若首次解鎖成就，共用一則提示 */
export function handoverToast(assistedThisFlight: number, firstAch: boolean): { title: string; sub: string } {
  return firstAch
    ? { title: `解鎖成就「${STROLLER_ACH.title}」`, sub: `已協助 ${assistedThisFlight} 位特殊旅客・+${STROLLER_BONUS.score} 分，結算 +${STROLLER_BONUS.coins} 遊戲幣` }
    : { title: `已協助 ${assistedThisFlight} 位特殊旅客`, sub: `機邊托運完成・+${STROLLER_BONUS.score} 分，結算 +${STROLLER_BONUS.coins} 遊戲幣` };
}

/** 交接完成後的存檔更新：只標記教學完成與成就（成就只加一次），不動其他欄位 */
export function saveAfterStroller(s: Save): Save {
  const ach = s.achievements.includes(STROLLER_ACH.id) ? s.achievements : [...s.achievements, STROLLER_ACH.id];
  if (s.strollerTutorial === 'done' && ach === s.achievements) return s;
  return { ...s, strollerTutorial: 'done', achievements: ach };
}

/** 航班結算的額外遊戲幣（每位完成交接的旅客一次） */
export const strollerCoins = (handovers: number) => Math.max(0, handovers) * STROLLER_BONUS.coins;
