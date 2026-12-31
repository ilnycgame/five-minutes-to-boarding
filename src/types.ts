// ===== 共用型別 =====
export type Expr = 'happy' | 'neutral' | 'confused' | 'anxious' | 'angry' | 'thankful';
export type PaxKind = 'business' | 'vacation' | 'family' | 'rush' | 'special' | 'student' | 'elder' | 'foreign';
export type HairStyle = 'short' | 'bob' | 'long' | 'bun' | 'spiky' | 'bald' | 'pony' | 'lowbun';

export interface Look {
  // 舊版 SVG 角色外觀參數（保留給日後擴充用）
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  top: string;
  bottom: string;
  outfit: 'suit' | 'casual' | 'hoodie' | 'dress' | 'uniform' | 'cardigan';
  accessory?: 'glasses' | 'sunglasses' | 'hat' | 'headphones' | 'none';
  bag?: 'roller' | 'backpack' | 'tote' | 'big' | 'none';
  bagColor?: string;
  wheelchair?: boolean;
  kid?: { skin: string; hair: string; top: string };
}

export type IssueId =
  | 'wrongGate' | 'scanFail' | 'dupSeat' | 'bigBag' | 'seatChange'
  | 'late' | 'passport' | 'wheelchair' | 'lostPass' | 'dutyFree' | 'transferRush' | 'winterCarry';

export type GlobalEventId = 'gateChange' | 'captain';
export type EventId = IssueId | GlobalEventId;

export type Need = 'language' | 'elderly' | null;

// 旅客作業狀態（與畫面位置 PaxState 分開）
export type PaxStatus = 'pending' | 'resolved' | 'waiting' | 'boarded' | 'referred' | 'denied' | 'redirected';

export type PaxState = 'queue' | 'counter' | 'boarding' | 'waiting' | 'leaving' | 'done';

import type { ArtKey } from './art';

export interface Pax {
  id: number;
  sprite: ArtKey;
  flip: boolean;
  story: string;
  talked?: boolean;
  name: string;
  kind: PaxKind;
  look?: Look; // 舊版 SVG 角色外觀（已改用 PNG 角色圖，不再生成）
  flightNo: string;
  dest: string;
  seat: string;
  group: number; // 0 = 優先登機
  need: Need;
  issue: IssueId | null;
  patience: number; // 0-100
  sat: number; // 0-100 該旅客滿意度
  state: PaxState;
  status: PaxStatus;
  validDenial?: boolean; // 依規定不得登機（非玩家失誤），不列入可登機人數
  denyAt?: number;
  wasResolved?: boolean;
  featured?: string; // 今日故事旅客 id
  featuredTitle?: string;
  // Final Call Phase 1（僅遲到旅客使用；航班生成時決定，不寫入存檔）
  respondOnCall?: 0 | 1 | 2; // 聽到第幾次手動再次廣播會回應，0＝不會回應
  callTravel?: number;       // 回應後趕到登機門所需遊戲秒數
  contacted?: boolean;       // 已回應廣播、正在趕往登機門
  prepped?: boolean; // 已透過對話事先確認狀況
  violated?: boolean; // 這位旅客的處理中曾出現違規選項
  note?: string; // 查驗狀態說明（顯示在登機證下方）
  talkGood?: boolean;
  hadIssue?: boolean;
  lineUntil?: number;
  origIssue?: IssueId | null; // 生成時的異常（統計用，不會被改寫）
  bag?: 'p_suit_blue' | 'p_suit_pink'; // 額外的行李箱配件（素材包道具），增加外觀變化
  bestEv?: boolean; // 遊戲經過秒數到達後，判定無法提出有效證件
  /** 香港「趕轉機的急驚風商務哥」：選了「安撫，請他照常排隊」（不算妥善處理） */
  transferSnub?: boolean;
  /** 香港商務哥被請回隊伍後，再次催促的遊戲時間（25% 機率；只在候機區等候時觸發一次） */
  urgeAt?: number;
  /** 札幌冬旅新手：曾被「直接放行上機」（設定後不清除；被退回後再妥善處理仍為 true，今日故事記為處理不當） */
  winterPassed?: boolean;
  /** 札幌冬旅新手：直接放行後在空橋口被空服員退回的遊戲時間（每次直接放行各自判定、只觸發一次） */
  bounceAt?: number;
  /** 札幌冬旅新手：曾被空橋口退回 */
  bounced?: boolean;
  scanned: boolean;
  scanFailedOnce?: boolean;
  returnAt?: number; // 遊戲經過秒數 之後回到隊伍
  /** Issue #45 方案 B：叫不來的未到旅客（一直不會到登機門、廣播不回應；停止登機後在關艙面板核對托運） */
  unreachable?: boolean;
  /** Issue #40：延長登機到上限時還沒登機的在場旅客，改搭下一班（仍算未完成登機） */
  rebooked?: boolean;
  holdCount: number;
  line?: string; // 對話泡泡
  expr: Expr;
  x: number; // 場景位置 (0-1280)
  boarded?: boolean;
  /** V6.4（Issue #13）：帶娃娃車的親子旅客，掃描通過後要在登機門完成機邊托運才算登機 */
  stroller?: boolean;
  /** 娃娃車已交給機邊同事（交接當下同時完成登機，只會發生一次） */
  strollerDone?: boolean;
  /** V6.6（Issue #16）：輪椅旅客改走機邊交接流程（?wc=1 測試參數才會開啟）：貼條 → 換乘航空公司輪椅 → 交接自有輪椅 */
  wcFlow?: boolean;
  /** 已換乘航空公司輪椅、由協助人員推往空橋（＝已登機，只會發生一次） */
  wcBoarded?: boolean;
  /** 自有輪椅已交給機邊同事托運（與登機分開判定，只會發生一次） */
  wcChairDone?: boolean;
  /** V6.5（Issue #15）：托運行李的行李條號碼（件數＝長度）；Issue #45 起所有航線都生成，只在關門後的未登機名單顯示 */
  checkedBags?: string[];
}

export interface EventOption {
  label: string;
  sub?: string;
  good: 'best' | 'ok' | 'bad' | 'violation';
  time: number; // 花費秒數
  sat: number; // 旅客/整體滿意度變化
  result: string;
  outcome: 'resolve' | 'refer' | 'hold' | 'redirect' | 'deny' | 'stay' | 'retry' | 'repack' | 'none' | 'pass';
}

export interface GameEventDef {
  id: EventId;
  title: string;
  icon: string; // 簡短標籤
  desc: (p?: Pax) => string;
  options: (p?: Pax) => EventOption[];
}

export interface Destination {
  id: string;
  city: string;
  cityEn: string;
  code: string;
  flightNo: string;
  minRank: number;
  pax: number;
  /** 每班倒數（遊戲秒）：依旅客人數與航班事件調整，見 timing.ts */
  flightSec: number;
  groups: number;
  issueRate: number;
  weights: Partial<Record<IssueId, number>>;
  globals: GlobalEventId[];
  challenge?: string;
  color: string;
  trait: string;
  blurb: string;
  reward: number;
  kinds: PaxKind[];
}

export interface Save {
  coins: number;
  xp: number;
  upgrades: Record<string, number>;
  owned: string[]; // 已購買造型
  uniform: string;
  scene: string;
  records: FlightRecord[];
  best: Record<string, number>; // dest -> best stars
  settings: { sfx: boolean; ambient: boolean; hints: boolean };
  flights: number;
  tutorialSeen: boolean;
  /** V6.3「第一天上班」：done＝完成過、skipped＝選擇跳過；舊存檔沒有這個欄位（undefined） */
  tutorial?: 'done' | 'skipped';
  /** V6.4 娃娃車機邊托運首次教學：完成交接才記為 done；舊存檔沒有這個欄位 */
  strollerTutorial?: 'done';
  /** V6.6 輪椅機邊交接首次教學：完成輪椅交接才記為 done；舊存檔沒有這個欄位 */
  wheelchairTutorial?: 'done';
  /** 12/31 手機橫向精簡最後登機小卡片首次自動展開提示：已展開過（或玩家自己點過）才記為 done；舊存檔沒有這個欄位 */
  fcChipHint?: 'done';
  staff: 'f' | 'm';
  achievements: string[];
  stats: { assisted: number; stories: number; routes: string[]; lostPassHelped?: number };
  challenge: boolean; // 主管挑戰模式
}

export interface FlightRecord {
  dest: string;
  flightNo: string;
  stars: number;
  score: number;
  boarded: number;
  total: number;
  sat: number;
  coins: number;
  date: number;
}

export interface FlightResult {
  dest: Destination;
  faces: ArtKey[];
  score: number;
  boarded: number; // 完成登機（含協助登機）
  referred: number; // 其中由協助人員陪同登機
  boardable: number;
  denied: number;
  redirected: number;
  waitingLeft: number; // 結束時仍在等候／未處理
  noShow?: number;      // Final Call：其中停止登機時仍未抵達登機門的人數（已含在 waitingLeft）
  unreachable?: number; // Issue #45 方案 B：叫不來的未到旅客人數（不含在 noShow／waitingLeft／total，只在關艙核對與延誤）
  manualCalls?: number; // Final Call：本班手動再次廣播次數
  total: number;
  correct: number;
  decisions: number;
  sat: number;
  eventsGood: number;
  eventsTotal: number;
  violations: number;
  stars: number;
  coins: number;
  xp: number;
  early: boolean;
  timeLeft: number;
  log: string[];
  validDenied: number;
  playerDenied: number;
  talkGood: number;
  talkTotal: number;
  /** id＝故事旅客 id（FEATURED.id，例：transfer_rush）；舊結果沒有這個欄位 */
  stories: { id?: string; title: string; text: string; good: boolean }[];
  recap: { ev: string; title: string; name: string; good: 'best' | 'ok' | 'bad' | 'violation'; text: string }[];
  missions: { id: string; title: string; reward: number; done: boolean }[];
  newAch: string[];
  rankBefore: number;
  challenge: boolean;
  /** V6.4：本班完成機邊托運的娃娃車數、因此加入的遊戲幣（已含在 coins） */
  strollers?: number;
  strollerCoins?: number;
  /** V6.6：本班完成輪椅交接的人數、因此加入的遊戲幣（已含在 coins）；已推往空橋但自有輪椅還沒交接的人數 */
  wheelchairs?: number;
  wheelchairCoins?: number;
  wheelchairPending?: number;
  /** 航班中途已解鎖並寫入存檔的成就（例：第一次交接娃娃車），結算畫面一起顯示 */
  midAch?: string[];
  /** 第一波輕量版：本班免稅品／行李事件處理次數、找不到登機證成功登機人數、紐約二次抽檢零失誤通關統計 */
  bagDutyHandled?: number;
  lostPassHelped?: number;
  jfkSecCheckBoarded?: number;
  jfkSecCheckMistakes?: number;
  /** 香港商務哥：本班妥善處理（督導優先通道／現場核對）的次數；「安撫，請他照常排隊」不計入 */
  transferRushHandled?: number;
  /** 香港商務哥：本班選了「安撫，請他照常排隊」的次數 */
  transferRushQueued?: number;
  /** 札幌【冬旅收運達人】：本班成功處理行李超規／免稅品／冬旅新手事件的次數（直接放行、問題仍未解決、不當／違規不計入；舊結果沒有這個欄位） */
  ctsCarryHandled?: number;
  /** V6.5 未到旅客處理（Issue #45 起關門核對適用所有航線；找人只在紐約）：派人找人的結果、關門後的延誤（實際秒）與扣分、卸下的行李件數、拉掉的旅客數 */
  search?: 'found' | 'notFound' | null;
  closeDelay?: number;
  delayPenalty?: number;
  offloadedBags?: number;
  pulledPax?: number;
  /** Issue #40：延長登機的實際秒數（已含在 closeDelay）、延長登機上限到時改搭下一班的在場旅客數 */
  overtimeSec?: number;
  /** 香港 PR 3：本班是否進入過延長登機（不論秒數多短；舊結果沒有這個欄位，改看 overtimeSec） */
  overtimeEntered?: boolean;
  rebooked?: number;
  /** Issue #65：有關艙面板的班次，玩家是否按下「通報裝載組與督導並關艙」（沒有關艙面板＝undefined；舊結果沒有這個欄位） */
  gateCloseReported?: boolean;
}
