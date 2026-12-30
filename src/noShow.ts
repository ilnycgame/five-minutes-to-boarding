// ===== V6.5 / Issue #5 Phase 2 未到旅客處理：看線索選方法協尋 → 關門 → 查托運 → 卸行李或拉掉 =====
// 純規則模組：不碰畫面與存檔，由 Game.tsx 呼叫，方便單元測試。
//
// 時間單位：
// - 找人、交代同事：遊戲秒（與廣播 8 秒相同，用 rpg 換算到邏輯時鐘 g.t）
// - 關門後的卸載回報、延誤：實際秒（倒數已經停止，以真實時間計算）
//
// Issue #5 Phase 2（Iris 2026-12-21 拍板）：
// - 開放巴黎與紐約兩條長程航線（NO_SHOW_ROUTES = ['par', 'nyc']）
// - 完整 5 種處理方法：4 種協尋調查方法（向鄰近登機門查詢／聯繫地勤協尋／通知督導／確認轉機資料）＋ 再次廣播（沿用 finalCall.ts）
// - 看線索選對方法：更快（25 遊戲秒，含交代共 30 秒）且找到率更高（85%）
// - 選錯方法：仍有機會找到但較慢（45 遊戲秒，含交代共 50 秒、找到率 45%），線索出現時固定擲骰不重抽
// - 每班最多 1 件協尋、維持現有機邊同事共用人力排程不變
import type { Pax } from './types';

/** 協尋（看線索選方法、派機邊同事找人）、娃娃車由同事推到機邊：巴黎與紐約兩條長程線 */
export const NO_SHOW_ROUTES: readonly string[] = ['par', 'nyc'];
export const isNoShowRoute = (destId: string) => NO_SHOW_ROUTES.includes(destId);
/**
 * Issue #45（Iris 2026-12-16）：關艙行李核對推廣到所有航線。
 * 這些航線的旅客都有托運資料；停止登機（含延長登機）後還有未登機旅客，就進關艙面板：查托運 → 卸載或拉掉 → 全部處理完才結算。
 * 沒有未登機旅客的班次不出現面板，直接結算。
 */
export const GATE_CHECK_ROUTES: readonly string[] = ['tyo', 'sel', 'hkg', 'bkk', 'cts', 'par', 'nyc'];
export const isGateCheckRoute = (destId: string) => GATE_CHECK_ROUTES.includes(destId);
/**
 * Issue #45 方案 B：非協尋航線（東京／首爾／香港／曼谷／札幌），每班有機率多 1 位「叫不來的未到旅客」：
 * 一直沒到登機門、廣播也不會回應，停止登機後一定要在關艙面板查托運處理。
 * 巴黎與紐約已開放 Phase 2 協尋，不額外塞叫不來的幽靈旅客，避免與協尋對象衝突。
 */
export const UNREACHABLE_ROUTES: readonly string[] = GATE_CHECK_ROUTES.filter((id) => !NO_SHOW_ROUTES.includes(id));
/** Issue #45：30% → 50%，而且一定有 1～2 件托運（Iris 2026-12-16 選「選項 2＋倒數縮短 15 秒」） */
export const UNREACHABLE_CHANCE = 0.5;
export const rollUnreachable = (destId: string, lateUnlocked: boolean, rand: () => number = Math.random) =>
  lateUnlocked && UNREACHABLE_ROUTES.includes(destId) && rand() < UNREACHABLE_CHANCE;
/** 叫不來的旅客永遠不會走到登機門（邏輯時鐘上的「無限遠」；不用 Infinity，避免序列化問題） */
export const NEVER = 1e9;

/** 數值集中在這裡 */
export const NO_SHOW = {
  /** V6.5 舊基準值（保留給模擬對照） */
  SEARCH_SEC: 40,
  /** 交代同事／聯繫協尋花費的遊戲秒（與廣播 8 秒同概念，不是白送的機會） */
  DISPATCH_COST: 5,
  /** V6.5 舊基準找到率（保留給模擬對照） */
  FOUND_RATE: 0.7,
  /** Phase 2：選對符合線索的方法 → 較快（25 遊戲秒，含交代共 30 秒） */
  OPTIMAL_SEARCH_SEC: 25,
  /** Phase 2：選錯方法 → 較慢（45 遊戲秒，含交代共 50 秒） */
  NON_OPTIMAL_SEARCH_SEC: 45,
  /** Phase 2：選對符合線索的方法 → 較高找到率（85%） */
  OPTIMAL_FOUND_RATE: 0.85,
  /** Phase 2：選錯方法 → 仍有機會找到（45%），不嚴苛懲罰 */
  NON_OPTIMAL_FOUND_RATE: 0.45,
  /** 卸載回報時間（實際毫秒；Issue：派出後 5 秒內自動回報） */
  OFFLOAD_MS: 5000,
  /** 關門後延誤：前幾秒不算——沒有進入延長登機、準時關門的班次（Iris 2026-12-28 核准由 5 秒放寬為 10 秒）。
   *  規則：寬限依「本班是否進入過延長登機」決定，不依延誤長短；一律透過 delayGraceS() 取得，不要直接比較這兩個常數。
   *  - 沒有進入延長登機就關門 → DELAY_GRACE_S（10 秒，只看關門後卸行李／拉客的延誤）
   *  - 進入過延長登機（再短都算，與 FlightResult.overtimeEntered 相同）→ OVERTIME_DELAY_GRACE_S（維持 5 秒），
   *    延長登機＋關門後延誤合併計算的扣分與 12/28 之前完全相同 */
  DELAY_GRACE_S: 10,
  /** 進入過延長登機的班次：延誤寬限維持 5 秒（延長登機的計分不變，見 DELAY_GRACE_S 說明） */
  OVERTIME_DELAY_GRACE_S: 5,
  /** 關門後延誤：每多 1 實際秒扣幾分（扣總分；有扣分時本班最多 2 星，Iris 2026-12-23） */
  DELAY_PENALTY_PER_S: 4,
  /** 延誤扣分上限（Issue #40：延長登機＋卸行李合併計算，Iris 2026-12-15 由 150 提高到 250） */
  DELAY_PENALTY_MAX: 250,
  /** 托運件數機率：0／1／2 件 */
  BAG_ODDS: [0.35, 0.45, 0.2] as const,
} as const;

// ---- Phase 2：4 種協尋調查方法（第 5 種「再次廣播」沿用 finalCall.ts）----
export type SearchMethodId = 'nearbyGate' | 'groundStaff' | 'supervisor' | 'transferInfo';

export interface SearchMethodDef {
  id: SearchMethodId;
  label: string;
  shortLabel: string;
  hint: string;
}

export const SEARCH_METHODS: readonly SearchMethodDef[] = [
  { id: 'nearbyGate', label: '向鄰近登機門查詢', shortLabel: '鄰近登機門查詢', hint: '聯絡隔壁登機門，確認旅客是否在那邊' },
  { id: 'groundStaff', label: '聯繫地勤協尋', shortLabel: '地勤協尋', hint: '請地勤到免稅店、美食街、貴賓室等航廈區域找人' },
  { id: 'supervisor', label: '通知督導', shortLabel: '通知督導', hint: '請督導協調安檢、證照查驗或航空公司其他單位' },
  { id: 'transferInfo', label: '確認轉機資料', shortLabel: '確認轉機資料', hint: '查前段航班是否晚到、轉機旅客目前的位置' },
];

export const searchMethodInfo = (id: SearchMethodId): SearchMethodDef =>
  SEARCH_METHODS.find((m) => m.id === id) ?? SEARCH_METHODS[0];

/** 線索情境：每條線索都給出真實地勤情境提示，對應最適合的協尋方法 */
export interface ClueScenario {
  text: string;
  bestMethod: SearchMethodId;
}

export const CLUE_SCENARIOS: readonly ClueScenario[] = [
  { text: '同事剛看到他往隔壁 B15 登機門的方向走', bestMethod: 'nearbyGate' },
  { text: 'B15 登機門剛開始另一班航班登機，他剛才在那邊問過班次', bestMethod: 'nearbyGate' },
  { text: '免稅店店員說他剛在店裡結帳，應該還在商店街', bestMethod: 'groundStaff' },
  { text: '同事看到他在美食街買咖啡，一邊喝一邊慢慢逛', bestMethod: 'groundStaff' },
  { text: '貴賓室櫃檯說他剛離開，應該還在航廈裡', bestMethod: 'groundStaff' },
  { text: '他是別的航班轉過來的，前段航班預計晚到', bestMethod: 'transferInfo' },
  { text: '他的前段航班剛落地，還在轉機通道趕過來', bestMethod: 'transferInfo' },
  { text: '安檢線說他被抽查，還在安檢區等檢查', bestMethod: 'supervisor' },
  { text: '證照查驗櫃檯說他還在核對資料，暫時還在等放行', bestMethod: 'supervisor' },
];

/** 相容舊欄位：純文字線索列表 */
export const CLUES: readonly string[] = CLUE_SCENARIOS.map((c) => c.text);

/** 把線索裡的「他」換成旅客姓名（處理「同事剛看到他」等句型） */
export const formatClueText = (text: string, name: string): string =>
  text.includes('他') ? text.replace('他', name) : `${name}：${text}`;

// ---- 托運行李 ----
/** 產生托運件數與行李條號碼（FM＋6 位數字）。Issue #45：所有 GATE_CHECK_ROUTES 都生成 */
export function makeCheckedBags(rand: () => number = Math.random): string[] {
  const r = rand();
  const [p0, p1] = NO_SHOW.BAG_ODDS;
  const n = r < p0 ? 0 : r < p0 + p1 ? 1 : 2;
  return Array.from({ length: n }, () => `FM ${String(Math.floor(rand() * 1e6)).padStart(6, '0')}`);
}

// ---- 機邊同事（共用人力）----
/**
 * 機邊同事目前在做什麼：待命、找人（到遊戲時間 until）、把娃娃車推到機邊（到遊戲時間 until）、卸行李（實際時間）。
 * 卸行李一件一件回報：ackAt[i] 是第 i 件行李回報卸下的實際時間（performance.now()），until＝最後一件。
 */
export type CrewTask =
  | { kind: 'idle' }
  | { kind: 'search'; paxId: number; until: number; found: boolean; method: SearchMethodId; matched: boolean }
  | { kind: 'stroller'; paxId: number; until: number }
  | { kind: 'wheelchair'; paxId: number; until: number }
  | { kind: 'offload'; paxId: number; until: number; bags: number; ackAt: number[] };
export const crewIdle = (c: CrewTask) => c.kind === 'idle';
export function crewLabel(c: CrewTask, name?: string): string {
  switch (c.kind) {
    case 'idle': return '待命';
    case 'search': return `${searchMethodInfo(c.method).shortLabel}協尋${name ?? '旅客'}`;
    case 'stroller': return '把娃娃車推到機邊';
    case 'wheelchair': return '把旅客的輪椅推到機邊';
    case 'offload': return `卸${name ?? '旅客'}的行李（${c.bags} 件）`;
  }
}
/** 同事狀態的短標籤（畫面上搭配 fc_staff_busy 圖示；忙碌原因要分開寫，不只寫「忙碌」） */
export const CREW_STATUS: Record<CrewTask['kind'], string> = { idle: '可派遣', search: '協尋中', stroller: '交接娃娃車中', wheelchair: '交接輪椅中', offload: '卸載中' };

/**
 * 交接娃娃車後，機邊同事把車推到機邊、交給裝載組要多久（遊戲秒）。
 * 同事同一時間只能做一件事（協尋／卸行李／娃娃車交接／輪椅交接）。
 */
export const STROLLER_CARRY_SEC = 20;
/** 娃娃車交接後，同事推車離開（巴黎／紐約）。t＝交接當下的邏輯時鐘 */
export const carryStroller = (paxId: number, t: number, rpg: number): CrewTask => ({ kind: 'stroller', paxId, until: t + STROLLER_CARRY_SEC * rpg });
/** 同事推完娃娃車／輪椅回到登機門（遊戲時間到）：回到待命 */
export const resolveCarry = (c: CrewTask, t: number): CrewTask | null => ((c.kind === 'stroller' || c.kind === 'wheelchair') && t >= c.until ? { kind: 'idle' } : null);
/** V6.6（Issue #16）：交接自有輪椅後，同事把輪椅推到機邊（遊戲時鐘） */
export const carryWheelchair = (paxId: number, t: number, rpg: number, sec: number): CrewTask => ({ kind: 'wheelchair', paxId, until: t + sec * rpg });
/** 同事還要多久才回來（遊戲秒，顯示用；找人、推娃娃車用遊戲時鐘） */
export const crewEta = (c: CrewTask, t: number, rpg: number) => (c.kind === 'search' || c.kind === 'stroller' || c.kind === 'wheelchair' ? Math.max(0, Math.ceil((c.until - t) / rpg - 1e-6)) : 0);

// ---- 找人（Phase 2：看線索選方法）----
export interface Clue {
  paxId: number;
  text: string;
  /** 最適合此線索的方法 */
  bestMethod: SearchMethodId;
  /** 固定擲骰值 [0, 1)，線索出現時決定（之後的點擊與重試不重新擲骰，完全可重現） */
  findRoll: number;
  /** 預估或實際的找到結果（派人前＝選對方法的結果，派人後＝所選方法的結果） */
  found: boolean;
  /** 已派過協尋（每班最多一次） */
  used: boolean;
  /** 玩家實際選擇的協尋方法 */
  method?: SearchMethodId;
  /** 所選方法是否符合線索 */
  matched?: boolean;
  /** 協尋回報結果：找到／沒找到（同事回報後才有） */
  result?: 'found' | 'notFound';
}

/** 最後登機（第一次廣播）發布時，挑一位可追蹤且尚未聯繫上的未到旅客給線索（每班最多一位；絕不挑 unreachable） */
export function makeClue<T extends { id: number; contacted?: boolean; unreachable?: boolean }>(missing: T[], rand: () => number = Math.random): Clue | null {
  const target = missing.find((p) => !p.contacted && !p.unreachable);
  if (!target) return null;
  const scenario = CLUE_SCENARIOS[Math.floor(rand() * CLUE_SCENARIOS.length) % CLUE_SCENARIOS.length];
  const findRoll = rand();
  return {
    paxId: target.id,
    text: scenario.text,
    bestMethod: scenario.bestMethod,
    findRoll,
    found: findRoll < NO_SHOW.OPTIMAL_FOUND_RATE,
    used: false,
  };
}

/** 計算某個方法套用在這條線索上的結果（純函式，方便單元測試與模擬） */
export function evaluateSearchMethod(clue: Pick<Clue, 'bestMethod' | 'findRoll'>, method: SearchMethodId): {
  matched: boolean;
  found: boolean;
  searchSec: number;
  totalSec: number;
  foundRate: number;
} {
  const matched = method === clue.bestMethod;
  const searchSec = matched ? NO_SHOW.OPTIMAL_SEARCH_SEC : NO_SHOW.NON_OPTIMAL_SEARCH_SEC;
  const foundRate = matched ? NO_SHOW.OPTIMAL_FOUND_RATE : NO_SHOW.NON_OPTIMAL_FOUND_RATE;
  const found = clue.findRoll < foundRate;
  return { matched, found, searchSec, totalSec: NO_SHOW.DISPATCH_COST + searchSec, foundRate };
}

export type DispatchBlock = 'used' | 'busy' | 'contacted' | 'arrived' | 'ended' | 'notFinal' | 'paused';
export const DISPATCH_TEXT: Record<DispatchBlock, string> = {
  used: '這班已經協尋過了',
  busy: '機邊同事正在忙，可以先再廣播',
  contacted: '旅客已經聯繫上，正在趕來',
  arrived: '旅客已經到登機門了',
  ended: '已停止登機',
  notFinal: '尚未進入最後登機',
  paused: '請先完成目前的作業',
};

export function canDispatch(s: { clue: Clue | null; crew: CrewTask; finalCalled: boolean; ended: boolean; busy: boolean; target?: { state: string; contacted?: boolean } | null }):
  { ok: true } | { ok: false; reason: DispatchBlock; text: string } {
  const no = (reason: DispatchBlock) => ({ ok: false as const, reason, text: DISPATCH_TEXT[reason] });
  if (s.ended) return no('ended');
  if (!s.finalCalled || !s.clue) return no('notFinal');
  if (s.clue.used) return no('used');
  if (!s.target || s.target.state !== 'waiting') return no('arrived');
  if (s.target.contacted) return no('contacted');
  if (!crewIdle(s.crew)) return no('busy');
  if (s.busy) return no('paused');
  return { ok: true };
}

/** 派人／執行協尋：依所選方法與線索決定耗時與結果。t 為派出當下（已扣掉交代時間）的邏輯時鐘 */
export function dispatchSearch(clue: Clue, t: number, rpg: number, method: SearchMethodId = clue.bestMethod): { clue: Clue; crew: CrewTask; searchSec: number; matched: boolean } {
  const ev = evaluateSearchMethod(clue, method);
  return {
    clue: { ...clue, used: true, method, matched: ev.matched, found: ev.found },
    crew: { kind: 'search', paxId: clue.paxId, until: t + ev.searchSec * rpg, found: ev.found, method, matched: ev.matched },
    searchSec: ev.searchSec,
    matched: ev.matched,
  };
}

/** 派人後預計還要幾遊戲秒才有結果（顯示用） */
export const searchEta = (crew: CrewTask, t: number, rpg: number) => (crew.kind === 'search' ? crewEta(crew, t, rpg) : 0);

/**
 * 找人回報：到時間就讓同事回來。找到 → 旅客改在「現在」抵達登機門（不會比原本自然抵達更晚），仍要照常掃證；
 * 沒找到 → 旅客維持原本的抵達排程（還是可能聽到廣播或自己走回來）。
 * 停止登機前最後 6 秒不再有旅客趕到（finalCall.ts ARRIVE_CUTOFF），所以太晚找到也來不及。
 */
export function resolveSearch<T extends { id: number; spawnAt: number; contacted?: boolean }>(crew: CrewTask, clue: Clue, late: T[], t: number):
  { crew: CrewTask; clue: Clue; arrivedSoon?: T } | null {
  if (crew.kind !== 'search' || t < crew.until) return null;
  const p = late.find((x) => x.id === crew.paxId);
  if (crew.found && p) {
    p.contacted = true;
    p.spawnAt = Math.min(p.spawnAt, t);
    return { crew: { kind: 'idle' }, clue: { ...clue, result: 'found' }, arrivedSoon: p };
  }
  return { crew: { kind: 'idle' }, clue: { ...clue, result: 'notFound' } };
}

/** 協尋回報的誠實回饋文案（說明使用了哪種方法、是否對準線索與結果） */
export function searchFeedbackText(clue: Pick<Clue, 'bestMethod' | 'method' | 'matched'>, name: string, found: boolean, tooLate = false): string {
  const used = searchMethodInfo(clue.method ?? clue.bestMethod).shortLabel;
  const best = searchMethodInfo(clue.bestMethod).shortLabel;
  const matched = clue.matched ?? (clue.method === clue.bestMethod);
  if (found && tooLate) {
    return `「${used}」已找到 ${name}，但時間已來不及趕到登機門。`;
  }
  if (found && matched) {
    return `「${used}」對準線索！已找到 ${name}，正帶他回到登機門，記得照常掃描登機證。`;
  }
  if (found && !matched) {
    return `雖然線索原指向「${best}」，透過「${used}」仍找到 ${name}，正帶他回到登機門，記得照常掃描登機證。`;
  }
  if (matched) {
    return `「${used}」方向符合線索，但暫時沒找到 ${name}，他可能還在路上，也可以再廣播一次。`;
  }
  return `「${used}」未找到 ${name}（線索較適合「${best}」），他可能還在路上，也可以再廣播一次。`;
}

// ---- 關門後：查托運、拉客或卸行李 ----
export type RowStatus = 'open' | 'queued' | 'offloading' | 'offloaded' | 'pulled';
/** 每件行李的狀態：待卸載（還沒交給同事，或排隊中）→ 卸載中 → 已卸載（同事回報） */
export type BagState = 'pending' | 'unloading' | 'done';
export const BAG_TEXT: Record<BagState, string> = { pending: '待卸載', unloading: '卸載中', done: '已卸載' };
export interface CloseRow {
  paxId: number;
  name: string;
  seat: string;
  /** 未抵達登機門，或已在門口但沒有完成登機 */
  where: 'missing' | 'atGate';
  bags: string[];
  /** 每件行李的卸載狀態（與 bags 一一對應）；每件都要有回報才算完成 */
  bagState: BagState[];
  /** 玩家點開過這位旅客（才看得到件數與行李條） */
  checked: boolean;
  status: RowStatus;
}
export interface GateClose {
  /** 關門的實際時間（performance.now()） */
  at: number;
  rows: CloseRow[];
  early: boolean;
  /** 全部處理完的實際時間（Issue #65：一處理完就鎖定，之後等玩家按「通報」不再增加延誤） */
  doneAt?: number;
  /** Issue #65：玩家按下「通報裝載組與督導並關艙」的實際時間（約 550ms 確認訊息後進結算） */
  reportedAt?: number;
}

/** 關門時要處理的名單：本航班、尚未登機、沒有被正確拒絕或引導（未抵達＋在門口沒登機） */
export function closeRows(scene: (Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'> & { outcome: string })[], missing: Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'>[]): CloseRow[] {
  const row = (p: Pick<Pax, 'id' | 'name' | 'seat' | 'checkedBags'>, where: CloseRow['where']): CloseRow => {
    const bags = p.checkedBags ?? [];
    return { paxId: p.id, name: p.name, seat: p.seat, where, bags, bagState: bags.map(() => 'pending'), checked: false, status: 'open' };
  };
  return [...missing.map((p) => row(p, 'missing')), ...scene.filter((p) => p.outcome === 'notBoarded').map((p) => row(p, 'atGate'))];
}

export const rowDone = (r: CloseRow) => r.status === 'pulled' || (r.status === 'offloaded' && r.bagState.every((b) => b === 'done'));
export const allDone = (c: GateClose) => c.rows.length > 0 && c.rows.every(rowDone);
/** 已回報卸下的行李件數／需要卸的總件數（已派卸載或排隊中的旅客） */
export function bagProgress(c: GateClose): { done: number; total: number } {
  const rows = c.rows.filter((r) => r.status === 'queued' || r.status === 'offloading' || r.status === 'offloaded');
  return { done: rows.reduce((a, r) => a + r.bagState.filter((b) => b === 'done').length, 0), total: rows.reduce((a, r) => a + r.bags.length, 0) };
}

export type RowAct = 'pull' | 'offload';
export type ActBlock = 'unchecked' | 'hasBags' | 'noBags' | 'done';
export const ACT_TEXT: Record<ActBlock, string> = {
  unchecked: '先點旅客，查有沒有托運行李',
  hasBags: '這位旅客有托運行李，要先請機邊同事卸下來才能拉掉',
  noBags: '這位旅客沒有托運行李，不必派機邊同事，直接從名單拉掉',
  done: '這位旅客已經處理完了',
};

export function canAct(r: CloseRow, act: RowAct, _crew?: CrewTask): { ok: true } | { ok: false; reason: ActBlock; text: string } {
  const no = (reason: ActBlock) => ({ ok: false as const, reason, text: ACT_TEXT[reason] });
  if (r.status !== 'open') return no('done');
  if (!r.checked) return no('unchecked');
  if (act === 'pull' && r.bags.length > 0) return no('hasBags');
  if (act === 'offload' && r.bags.length === 0) return no('noBags');
  return { ok: true };
}

/** 同事開始卸這位旅客的行李：每件行李依序在 OFFLOAD_MS 內回報（1 件＝5 秒；2 件＝2.5 秒、5 秒） */
function startOffload(r: CloseRow, start: number): { row: CloseRow; crew: CrewTask } {
  const n = Math.max(1, r.bags.length);
  const ackAt = r.bags.map((_, i) => start + (NO_SHOW.OFFLOAD_MS * (i + 1)) / n);
  return { row: { ...r, status: 'offloading', bagState: r.bags.map(() => 'unloading') }, crew: { kind: 'offload', paxId: r.paxId, until: start + NO_SHOW.OFFLOAD_MS, bags: r.bags.length, ackAt } };
}

/**
 * 派卸載：一次把這位旅客全部的行李條交給機邊同事。同事有空就馬上去行李艙卸；
 * 同事正在卸別人的行李時先排隊，前一位全部回報後自動接著卸（一次只做一件事，但玩家不必等著再按）。
 */
export function requestOffload(c: GateClose, crew: CrewTask, paxId: number, now: number): { close: GateClose; crew: CrewTask; queued: boolean } {
  const r = c.rows.find((x) => x.paxId === paxId);
  if (!r || r.status !== 'open' || r.bags.length === 0) return { close: c, crew, queued: false };
  if (crewIdle(crew)) {
    const s = startOffload(r, now);
    return { close: { ...c, rows: c.rows.map((x) => (x.paxId === paxId ? s.row : x)) }, crew: s.crew, queued: false };
  }
  return { close: { ...c, rows: c.rows.map((x) => (x.paxId === paxId ? { ...x, status: 'queued' } : x)) }, crew, queued: true };
}

/**
 * 單件行李回報「已卸下」。重複回報同一件（重複的回呼）不會有任何變化；
 * 最後一件回報時這位旅客才算完成拉客（status＝offloaded）。
 */
export function ackBag(c: GateClose, paxId: number, idx: number): { close: GateClose; changed: boolean; rowComplete: boolean } {
  const r = c.rows.find((x) => x.paxId === paxId);
  if (!r || r.status !== 'offloading' || idx < 0 || idx >= r.bags.length || r.bagState[idx] === 'done') return { close: c, changed: false, rowComplete: false };
  const bagState = r.bagState.map((b, i) => (i === idx ? 'done' : b)) as BagState[];
  const complete = bagState.every((b) => b === 'done');
  const row: CloseRow = { ...r, bagState, status: complete ? 'offloaded' : 'offloading' };
  return { close: { ...c, rows: c.rows.map((x) => (x.paxId === paxId ? row : x)) }, changed: true, rowComplete: complete };
}

/**
 * 每一幀：到時間的行李逐件回報；這位旅客全部回報後，有人排隊就接著卸，否則同事回到待命。
 * 沒有任何變化時回傳 null。
 */
export function tickOffload(c: GateClose, crew: CrewTask, now: number):
  { close: GateClose; crew: CrewTask; acked: { row: CloseRow; idx: number }[]; reported?: CloseRow; next?: CloseRow } | null {
  if (crew.kind !== 'offload') return null;
  let close = c; const acked: { row: CloseRow; idx: number }[] = []; let reported: CloseRow | undefined;
  crew.ackAt.forEach((at, i) => {
    if (now < at) return;
    const a = ackBag(close, crew.paxId, i);
    if (!a.changed) return;
    close = a.close;
    const row = close.rows.find((x) => x.paxId === crew.paxId)!;
    acked.push({ row, idx: i });
    if (a.rowComplete) reported = row;
  });
  const cur = close.rows.find((x) => x.paxId === crew.paxId);
  if (cur && cur.status === 'offloading') return acked.length ? { close, crew, acked } : null; // 還有行李沒回報：同事繼續卸
  const nextRow = close.rows.find((r) => r.status === 'queued');
  if (nextRow) {
    const s = startOffload(nextRow, crew.until); // 前一位最後一件回報的時間接著卸
    close = { ...close, rows: close.rows.map((r) => (r.paxId === nextRow.paxId ? s.row : r)) };
    return { close, crew: s.crew, acked, reported, next: s.row };
  }
  return { close, crew: { kind: 'idle' }, acked, reported };
}

/** 暫停（含切走頁面）時：卸載回報與關門時間一起往後延 */
export function shiftCrew(c: CrewTask, ms: number): CrewTask {
  return c.kind === 'offload' ? { ...c, until: c.until + ms, ackAt: c.ackAt.map((a) => a + ms) } : c;
}

/** 延誤寬限秒數：沒有進入延長登機 10 秒、進入過延長登機 5 秒（Iris 2026-12-28，見 NO_SHOW.DELAY_GRACE_S） */
export const delayGraceS = (overtimeEntered: boolean): number => (overtimeEntered ? NO_SHOW.OVERTIME_DELAY_GRACE_S : NO_SHOW.DELAY_GRACE_S);

/**
 * 關門後的延誤（實際秒）與扣分：寬限秒數內不扣，之後每秒扣 DELAY_PENALTY_PER_S，上限 DELAY_PENALTY_MAX。
 * overtimeEntered：本班是否進入過延長登機（Game 的 !!g.ot）。進入過 → 寬限 5 秒（計分與以前相同）；沒有 → 寬限 10 秒。
 * 計分（Game.tsx）、關艙面板的剩餘寬限（gateCloseView.ts delayHint）、結算說明（resultView.ts）都要傳同一個旗標。
 */
export function delayPenalty(delaySec: number, overtimeEntered = false): { delaySec: number; penalty: number } {
  const d = Math.max(0, delaySec);
  return { delaySec: Math.round(d * 10) / 10, penalty: Math.min(NO_SHOW.DELAY_PENALTY_MAX, Math.round(Math.max(0, d - delayGraceS(overtimeEntered)) * NO_SHOW.DELAY_PENALTY_PER_S)) };
}
