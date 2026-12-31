// ===== 札幌 CTS 專屬故事旅客「第一次去北海道・手提塞爆的冬旅新手」 =====
// Iris 2026-12-29 核准 cts-spec.md「需要 Iris 決定的事項」全部 A：
// - 機邊托運（最佳解）只用時間表現：事件卡 8 秒，不佔用、不引入巴黎／紐約的機邊同事共用人力。
// - 直接放行：不是督導當場攔下（stay），而是延後的風險——旅客先算登機，65% 在 10～16 遊戲秒後
//   被空服員從空橋口退回（置物櫃塞不下），回到隊伍最前面、事件卡重開。
// - 前 2 班必出、之後 50%（比照香港商務哥）。
// 【冬旅收運達人】成就（PR 3）：判定在本檔末段 WINTER_ACH／winterAchDone，統計 ctsCarryHandled 在 Game.tsx。
import type { EventOption, FlightResult, Pax } from './types';
import { isBagDutyEvent } from './wave1';

export const WINTER_CARRY = {
  /** 今日故事旅客 id（FEATURED） */
  ID: 'winter_newbie',
  /** 事件卡 id（IssueId） */
  ISSUE: 'winterCarry',
  /** 只在札幌出現 */
  ROUTE: 'cts',
  /** 札幌前 N 班必出 */
  FORCED_FLIGHTS: 2,
  /** 之後每班出現機率 */
  CHANCE: 0.5,
  /** 最佳解（辦理登機箱機邊托運、提醒取出行動電源）的耗時（事件卡秒數；遊戲內 ×1.6） */
  BEST_SEC: 8,
  /** 穩妥解（羽絨衣先穿上、小袋合併成兩件）的耗時 */
  MERGE_SEC: 5,
  /** 直接放行的耗時 */
  PASS_SEC: 1,
  /** 直接放行後，在空橋口被空服員退回的機率 */
  BOUNCE_CHANCE: 0.65,
  /** 直接放行後多久被退回（遊戲秒，介於兩者之間） */
  BOUNCE_DELAY: [10, 16] as const,
  /** 被退回：滿意度、耐心下降 */
  BOUNCE_SAT: -8,
  BOUNCE_PATIENCE: -15,
  /** 被退回時的對話泡泡（要比香港商務哥的催促台詞短，且看得出是被空服員退回） */
  BOUNCE_LINE: '置物櫃滿了，空服員請我回來。',
  /** 被退回當下櫃檯正面 LED 的靜態提示（不捲動；要在 568×320 的 LED 框內完整顯示，所以只有 9 個字；誰被退回看他的焦急表情與退回泡泡） */
  BOUNCE_ALERT: '被退回・請重查手提',
  /** LED 提示停留時間（實際毫秒）；期間換組／最後登機等跑馬燈排隊，結束後依序再跑 */
  BOUNCE_ALERT_MS: 4000,
  /** 被退回當下，他的退回泡泡優先於櫃檯旅客台詞的時間（實際毫秒；極小螢幕除外） */
  BOUNCE_SAY_MS: 3500,
  /** 耐心（一般旅客 100；他不趕時間，只是手忙腳亂） */
  PATIENCE: 90,
} as const;

/** 這一班札幌是否出現冬旅新手：flightsDone＝已完成的札幌班次數 */
export const winterNewbieOn = (flightsDone: number, rand: () => number = Math.random): boolean =>
  flightsDone < WINTER_CARRY.FORCED_FLIGHTS || rand() < WINTER_CARRY.CHANCE;

/** 直接放行後是否在空橋口被退回（每次直接放行各自判定） */
export const rollWinterBounce = (rand: () => number = Math.random): boolean => rand() < WINTER_CARRY.BOUNCE_CHANCE;

/** 直接放行後的退回時間（遊戲經過秒數）；不退回時為 undefined */
export function planWinterBounce(t: number, rpg: number, rand: () => number = Math.random): number | undefined {
  if (!rollWinterBounce(rand)) return undefined;
  const [lo, hi] = WINTER_CARRY.BOUNCE_DELAY;
  return t + (lo + rand() * (hi - lo)) * rpg;
}

/**
 * 退回時要插入的排序值：排在櫃檯旅客之後、隊伍其他人之前，不改動任何人的既有排序值。
 * counterOrder：櫃檯旅客的排序值（沒有人在櫃檯時為 undefined）；queueOrders：櫃檯以外排隊旅客的排序值。
 */
export function bounceFrontOrder(counterOrder: number | undefined, queueOrders: number[]): number {
  const hi = queueOrders.length ? Math.min(...queueOrders) : undefined;
  if (counterOrder !== undefined && hi !== undefined) return (counterOrder + hi) / 2;
  if (counterOrder !== undefined) return counterOrder + 0.5;
  if (hi !== undefined) return hi - 1;
  return 0;
}

export interface BounceCtx {
  /** 遊戲經過秒數 */
  t: number;
  /** 航班已結算 */
  ended: boolean;
  /** 已停止登機、進入關艙流程（關門核對面板） */
  closed: boolean;
  /** 排序表（與 Game.tsx g.order 相同） */
  order: Map<number, number>;
  /** 目前所有在場旅客 */
  pax: Pax[];
  /** 已處理過的旅客（滿意度結算用） */
  served?: Set<number>;
}

/** 這位旅客現在是否該被退回（只在登機中／延長登機中；停止登機、關艙流程或結算後一律不退回） */
export const bounceDue = (p: Pax, c: Pick<BounceCtx, 't' | 'ended' | 'closed'>): boolean =>
  p.bounceAt !== undefined && !c.ended && !c.closed && !!p.boarded && c.t >= p.bounceAt;

/**
 * 空橋口退回：已登機 → 回到隊伍最前面（櫃檯旅客之後），問題重新出現（掃描後事件卡重開）。
 * 只改這位旅客本身與他的排序值；回傳是否真的退回。
 */
export function applyWinterBounce(p: Pax, c: BounceCtx): boolean {
  if (!bounceDue(p, c)) {
    // 停止登機後才到期：取消，不再退回（已結算的結果與人數不會變）
    if (p.bounceAt !== undefined && (c.ended || c.closed)) p.bounceAt = undefined;
    return false;
  }
  p.bounceAt = undefined; p.bounced = true;
  p.boarded = false; p.state = 'queue'; p.status = 'pending'; p.scanned = false;
  p.issue = WINTER_CARRY.ISSUE as Pax['issue']; p.wasResolved = false;
  p.sat += WINTER_CARRY.BOUNCE_SAT;
  p.patience = Math.max(0, Math.min(100, p.patience + WINTER_CARRY.BOUNCE_PATIENCE));
  p.expr = 'anxious'; p.note = '空服員從空橋口退回・手提件數待處理';
  const counter = c.pax.find((x) => x.state === 'counter' && x.id !== p.id);
  const others = c.pax.filter((x) => x.state === 'queue' && x.id !== p.id).map((x) => c.order.get(x.id)!).filter((v) => v !== undefined);
  c.order.set(p.id, bounceFrontOrder(counter ? c.order.get(counter.id) : undefined, others));
  c.served?.delete(p.id);
  return true;
}

/** 今日故事：曾被直接放行（不論有沒有被退回、之後有沒有再妥善處理）就記為處理不當（規格第 89 行，Iris 2026-12-29） */
export const isWinterPassed = (p: Pick<Pax, 'featured' | 'winterPassed'>) => p.featured === WINTER_CARRY.ID && !!p.winterPassed;

// ===== 成就【冬旅收運達人】（第二批新航線 札幌 PR 3，Iris 2026-12-29 核准 cts-spec.md 待決事項 3 採 A） =====
// 規格第 126～129 行：札幌單場成功處理至少 3 次相關事件並順利關艙；徽章 badge_cts_carry（2026-12-31 札幌美術，見 progress.ts）。
export const WINTER_ACH = {
  id: 'cts_carry',
  title: '冬旅收運達人',
  desc: '在札幌（CTS）單場成功處理至少 3 次手提超件／機邊托運／免稅品相關事件，並順利關艙（延誤沒有扣分、零違規）',
  /** 至少成功處理幾次 */
  MIN_HANDLED: 3,
} as const;

/** 相關事件：行李超規（bigBag）、免稅品（dutyFree）、冬旅新手（winterCarry）三種（規格第 127 行） */
export const isCtsCarryEvent = (ev: string): boolean => isBagDutyEvent(ev) || ev === WINTER_CARRY.ISSUE;

/**
 * 這一次事件卡選擇算不算「成功處理」（規格第 127 行，與【首爾血拚見證者】bagDutyHandled 同一套判定）：
 * 相關事件，且結果不是「問題仍未解決」（stay），也不是不當／違規選項（bad／violation）。
 * outcome 為實際結果（重新整理行李失敗時是 stay）。直接放行（pass，bad）不計入；
 * 冬旅新手被退回後事件卡重開，那一次再選最佳解或合併就會計入（各次選擇各自判定）。
 */
export const isCtsCarryHandled = (ev: string, outcome: string, good: EventOption['good']): boolean =>
  isCtsCarryEvent(ev) && outcome !== 'stay' && good !== 'bad' && good !== 'violation';

/**
 * 【冬旅收運達人】解鎖條件（全部成立才算）：
 * 1. 札幌（CTS）航線；
 * 2. 本班成功處理相關事件至少 3 次（ctsCarryHandled ≥ 3）；
 * 3. 順利關艙＝延誤沒有扣分（delayPenalty 為 0 或沒有，即延誤在 10 秒／5 秒寬限內）且零違規（規格第 128 行）。
 * 不要求「沒進延長登機」（避免與【轉機不掉棒】重複同一條件）。
 */
export function winterAchDone(r: Pick<FlightResult, 'dest' | 'ctsCarryHandled' | 'delayPenalty' | 'violations'>): boolean {
  return r.dest.id === WINTER_CARRY.ROUTE
    && (r.ctsCarryHandled || 0) >= WINTER_ACH.MIN_HANDLED
    && (r.delayPenalty || 0) === 0
    && (r.violations || 0) === 0;
}
