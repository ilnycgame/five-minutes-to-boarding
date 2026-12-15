// ===== V6.6 輪椅機邊交接（Issue #16，德里班第 1 張）=====
// 輪椅旅客：對話 → 掃描通過後開啟「機邊托運」畫面，三次點擊：
//   1. 點旅客自己的輪椅，貼行李條
//   2. 點旅客，換乘航空公司輪椅（方案 A，Iris 2026-12-11 選定）→ 協助人員把旅客推往空橋＝登機 +1（不用再按確認登機）
//   3. 點機邊同事「接收輪椅」，同事把自有輪椅推走托運＝「輪椅交接完成」（與登機分開判定）
// 計時中（非教學）：推往空橋後就收合交接畫面、叫下一位，輪椅交接留在一列狀態「輪椅待交接｜同事找人中」，
// 同事有空時同一個位置變成「交接輪椅」（Milu 素材包 FMB-issue16-wheelchair 交接說明）。櫃檯照常叫號、對話、掃證。
// 第一次不計時教學：畫面留著，完整帶到交接完成才關掉、恢復倒數。
// 機邊同事是共用人力（沿用 #15）：同事去找人時不能接收輪椅；回來再交接。登機與輪椅交接分開判定，交接沒完成不會扣回登機。
// 這裡只放規則與數值，畫面在 WheelchairSheet.tsx、流程在 Game.tsx。
import type { Pax, Save } from './types';

/** 先用測試網址參數觸發（Issue #16「不改動現有 5 條航線」）：?wc=1 讓這班的輪椅旅客改走機邊交接流程 */
export const readWheelchairFlag = (search: string = typeof location !== 'undefined' ? location.search : '') =>
  new URLSearchParams(search).get('wc') === '1';

/**
 * V6.7（Issue #22）：一般遊玩自然出現，不需網址參數。2026-12-14 Iris 決定：
 * 只在巴黎、紐約；每班 50% 有一位輪椅交接旅客；和舊輪椅事件同時解鎖（第 3 級「資深地勤服務員」）。
 * 沒抽中的班次照原本產生旅客（舊輪椅事件照常會出現）；?wc=1 保留給 QA 強制觸發。
 */
export const WHEELCHAIR_ROUTES: readonly string[] = ['par', 'nyc'];
export const WHEELCHAIR_CHANCE = 0.5;
/** 這班要不要自然出現輪椅交接旅客：航線符合、職級已解鎖舊輪椅事件，再抽機率 */
export function rollWheelchairFlow(destId: string, unlocked: { has(id: string): boolean }, rand: () => number = Math.random): boolean {
  if (!WHEELCHAIR_ROUTES.includes(destId) || !unlocked.has('wheelchair')) return false;
  return rand() < WHEELCHAIR_CHANCE;
}

/** 成功交接的額外報酬：比照娃娃車（Issue #16）。+15 分在交接當下加，+10 遊戲幣在航班結算加，每位只發一次 */
export const WHEELCHAIR_BONUS = { coins: 10, score: 15 } as const;
/** 第一次成功交接解鎖的成就（名稱由 tzugumi 提案，Issue #16） */
export const WHEELCHAIR_ACH = { id: 'wheelchair_handover', title: '輪椅也登機', desc: '第一次在登機門完成輪椅機邊交接' } as const;

/**
 * ★ 機邊同事把自有輪椅推到機邊、交給裝載組要多久（遊戲秒）。比照 #15 娃娃車交接後的 20 秒（STROLLER_CARRY_SEC）。
 * 這段時間同事不能去找人、卸行李（共用人力）。試玩值，待確認。
 */
export const WHEELCHAIR_CARRY_SEC = 20;
/** 協助人員把旅客推往空橋的動畫；旅客在點下換乘的當下就算登機 */
export const PUSH_ANIM_MS = 1100;
/** Issue #23：計時版從狀態列交接後，「同事推走輪椅」從場景左下角滑進來、停一下再往右淡出的總時間（純畫面，不影響規則） */
export const WC_EXIT_MS = 2400;
/** 機邊同事把輪椅推走的動畫；交接狀態在點下的當下就完成 */
export const RECEIVE_ANIM_MS = 950;
/** ?wc=1 時輪椅旅客排在隊伍的後段（晚段排程，Issue #16：讓交接有機會和最後廣播後的協尋重疊）。確切位置是試玩值 */
export const WHEELCHAIR_LATE_FRACTION = 0.6;

export type WheelchairStage = 'tag' | 'transfer' | 'receive' | 'done';
export interface WheelchairState {
  paxId: number;
  stage: WheelchairStage;
  /** 自有輪椅已貼行李條 */
  tagged: boolean;
  /** 已換乘航空公司輪椅、協助人員推往空橋（＝已登機，只會發生一次） */
  boarded: boolean;
  /** 自有輪椅已交給機邊同事（＝輪椅交接完成，只會發生一次） */
  chairDone: boolean;
  /** 首次教學：這次交接期間暫停航班倒數 */
  teach: boolean;
  /** 推往空橋／推走輪椅的動畫進行中（畫面用） */
  anim?: 'push' | 'receive';
}

/** 首次教學：這個存檔還沒有完成過輪椅教學（完成輪椅交接才標記，中途離開下次仍會教） */
export const wheelchairTeachPending = (s: Pick<Save, 'wheelchairTutorial'>) => s.wheelchairTutorial !== 'done';

/** ?wc=1 時輪椅旅客的位置：隊伍後段（第 60% 位起），但不排最後一位、不和娃娃車同位 */
export function wheelchairSlot(n: number, taken: number[] = [], rand: () => number = Math.random): number {
  const lo = Math.max(1, Math.floor(n * WHEELCHAIR_LATE_FRACTION));
  const hi = Math.max(lo, n - 2);
  const free = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((i) => !taken.includes(i));
  return free.length ? free[Math.floor(rand() * free.length)] : lo;
}

type WcPax = Pick<Pax, 'wcFlow' | 'wcBoarded' | 'wcChairDone' | 'scanned' | 'issue' | 'need' | 'boarded' | 'state'>;
/** 掃描通過後可以開啟交接畫面：走交接流程的輪椅旅客、已掃描、沒有其他未解決的異常、還在櫃檯、尚未登機 */
export function canOpenWheelchair(p: WcPax): boolean {
  return !!p.wcFlow && !p.wcBoarded && p.scanned && !p.issue && !p.need && !p.boarded && p.state === 'counter';
}
/** 旅客已登機、自有輪椅還沒交接：可以重新打開畫面完成交接 */
export const chairPending = (p: WcPax) => !!p.wcFlow && !!p.wcBoarded && !p.wcChairDone;

export function openWheelchair(paxId: number, teach: boolean): WheelchairState {
  return { paxId, stage: 'tag', tagged: false, boarded: false, chairDone: false, teach };
}

/** 1. 點自有輪椅：貼行李條。貼完才開放換乘 */
export function tagChair(st: WheelchairState): WheelchairState {
  if (st.stage !== 'tag') return st;
  return { ...st, stage: 'transfer', tagged: true };
}

/** 2. 點旅客：換乘航空公司輪椅，協助人員推往空橋＝登機（只會成功一次；沒貼行李條不能換乘） */
export const canTransfer = (st: WheelchairState | null | undefined) => !!st && st.stage === 'transfer' && st.tagged && !st.boarded;
export function transfer(st: WheelchairState): WheelchairState {
  if (!canTransfer(st)) return st;
  return { ...st, stage: 'receive', boarded: true, anim: 'push' };
}

/** 推往空橋後：教學中畫面留著帶到交接；計時中收合畫面，交接改在狀態列 */
export const keepSheetAfterPush = (st: WheelchairState) => st.teach;

/** 3. 機邊同事接收自有輪椅：旅客已推往空橋、輪椅還沒交接、同事有空（教學期間不受同事忙碌影響）；只會成功一次 */
export const canReceive = (p: WcPax, crewIdle: boolean, teach = false) => chairPending(p) && (crewIdle || teach);
/** 畫面上的交接狀態（教學畫面開著時同步更新） */
export function receive(st: WheelchairState): WheelchairState {
  if (st.stage !== 'receive' || st.chairDone) return st;
  return { ...st, stage: 'done', chairDone: true, anim: 'receive' };
}
/** 狀態列文字：「輪椅待交接｜同事找人中 12 秒」；同事有空時按鈕「交接輪椅」 */
export function pendingLine(crewBusy: string | null, eta: number): { status: string; canGo: boolean } {
  return crewBusy ? { status: `輪椅待交接｜同事${crewBusy} ${eta} 秒`, canGo: false } : { status: '輪椅待交接｜同事可接手', canGo: true };
}

/** 三個步驟的完成狀態（畫面上方步驟列） */
export function wheelchairSteps(st: WheelchairState): { label: string; done: boolean; cur: boolean }[] {
  const at = st.stage === 'tag' ? 0 : st.stage === 'transfer' ? 1 : st.stage === 'receive' ? 2 : 3;
  return ['貼行李條', '換乘航空公司輪椅', '交接自有輪椅'].map((label, i) => ({ label, done: i < at, cur: i === at }));
}

/** 畫面上的操作說明 */
export function wheelchairHint(st: WheelchairState, crewBusy: string | null): string {
  switch (st.stage) {
    case 'tag': return '點一下旅客自己的輪椅，貼上行李條';
    case 'transfer': return '協助人員推來航空公司輪椅了，點旅客完成換乘';
    case 'receive': return crewBusy ? `旅客已登機。機邊同事${crewBusy}，回來後再交接輪椅` : '旅客已登機。點右側機邊同事，接收旅客自己的輪椅';
    case 'done': return '輪椅交接完成';
  }
}

/** 首次教學：地勤前輩的提示（倒數暫停中） */
export function wheelchairCoach(st: WheelchairState): string {
  switch (st.stage) {
    case 'tag': return '輪椅旅客要在登機門把自己的輪椅托運。先點一下旅客的輪椅，掛上行李條。倒數先幫你暫停。';
    case 'transfer': return '接著換乘：協助人員推來航空公司的輪椅，點旅客，請他換到航空公司輪椅上。換好協助人員就會陪他走向空橋，這時就算登機。';
    case 'receive': return '旅客登機了，但他自己的輪椅還在這裡。點右邊的機邊同事，請他收走輪椅托運，兩件都完成才算交接好。';
    case 'done': return '完成！之後再遇到輪椅旅客，推往空橋後畫面會先收起來，輪椅交接留在左上角狀態列，同事有空就按「交接輪椅」。';
  }
}

/** 交接後角落的小提示：同一次交接若首次解鎖成就，共用一則提示 */
export function wheelchairToast(assistedThisFlight: number, firstAch: boolean): { title: string; sub: string } {
  return firstAch
    ? { title: `解鎖成就「${WHEELCHAIR_ACH.title}」`, sub: `已協助 ${assistedThisFlight} 位特殊旅客・+${WHEELCHAIR_BONUS.score} 分，結算 +${WHEELCHAIR_BONUS.coins} 遊戲幣` }
    : { title: `已協助 ${assistedThisFlight} 位特殊旅客`, sub: `輪椅交接完成・+${WHEELCHAIR_BONUS.score} 分，結算 +${WHEELCHAIR_BONUS.coins} 遊戲幣` };
}

/** 交接完成後的存檔更新：只標記教學完成與成就（成就只加一次），不動其他欄位 */
export function saveAfterWheelchair(s: Save): Save {
  const ach = s.achievements.includes(WHEELCHAIR_ACH.id) ? s.achievements : [...s.achievements, WHEELCHAIR_ACH.id];
  if (s.wheelchairTutorial === 'done' && ach === s.achievements) return s;
  return { ...s, wheelchairTutorial: 'done', achievements: ach };
}

/** 航班結算的額外遊戲幣（每位完成輪椅交接的旅客一次） */
export const wheelchairCoins = (handovers: number) => Math.max(0, handovers) * WHEELCHAIR_BONUS.coins;
