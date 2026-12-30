// ===== 第一波輕量版：紐約 JFK 試點差異化與成就統計（純函式模組） =====

export const JFK_SEC_CHECK = {
  GAME_SEC: 30,          // 二次抽檢持續 30 遊戲秒
  SCAN_MULT: 1.35,       // 抽檢期間掃描／核對時間略微拉長 35%
  TRIGGER_MIN_FRAC: 0.32,// 登機中段觸發區間下限
  TRIGGER_MAX_FRAC: 0.52,// 登機中段觸發區間上限
  ACH_BOARDED: 3,        // 【JFK 終局守門員】至少 3 位零失誤通關
} as const;

/**
 * 航線數相關成就改為「固定數字里程碑」（Iris 2026-12-24 定案）：門檻鎖死為數字，不隨航線清單增加而後移。
 * 香港上線時做 3／5 條兩階；札幌上線（第 7 條航線）補上 7 條階。
 */
export const ROUTE_MILESTONES = {
  /** 【飛遍三條航線】world_3：3 條不同航線各至少完成一班 */
  WORLD_3: 3,
  /** 【飛遍五條航線】world：5 條不同航線各至少完成一班 */
  WORLD_5: 5,
  /** 【跨洲全制霸】transcontinental_master：5 條不同航線拿過 3 星 */
  THREE_STAR_5: 5,
  /** 【飛遍七條航線】world_7：7 條不同航線各至少完成一班 */
  WORLD_7: 7,
  /** 【跨洲全制霸・7 條】transcontinental_master_7：7 條不同航線拿過 3 星 */
  THREE_STAR_7: 7,
} as const;

export interface JfkSecCheckState {
  /** 預計觸發的邏輯時鐘（g.t） */
  at: number;
  /** 實際開始的邏輯時鐘；null 代表尚未觸發 */
  startedAt: number | null;
  /** 預計結束的邏輯時鐘；null 代表尚未觸發 */
  endsAt: number | null;
  /** 抽檢期間完成登機的人數 */
  boarded: number;
  /** 抽檢期間的失誤次數（包含決策失誤與事件不佳／違規選項） */
  mistakes: number;
  /** 是否已寫入結束紀錄 */
  endedLogged?: boolean;
}

/** 只有紐約（nyc）航線會在登機中段排程一次 30 秒二次抽檢 */
export function planJfkSecCheck(destId: string, baseTotal: number, rand: () => number = Math.random): JfkSecCheckState | null {
  if (destId !== 'nyc') return null;
  const frac = JFK_SEC_CHECK.TRIGGER_MIN_FRAC + rand() * (JFK_SEC_CHECK.TRIGGER_MAX_FRAC - JFK_SEC_CHECK.TRIGGER_MIN_FRAC);
  return { at: baseTotal * frac, startedAt: null, endsAt: null, boarded: 0, mistakes: 0 };
}

/** 是否已到觸發時間且畫面上沒有其他全螢幕／彈窗遮擋 */
export function shouldStartSecCheck(sc: JfkSecCheckState | null, t: number, total: number, blocked: boolean): boolean {
  if (!sc || sc.startedAt !== null || blocked) return false;
  return t >= sc.at && t < total;
}

/** 啟動 30 遊戲秒二次抽檢 */
export function startSecCheck(sc: JfkSecCheckState, t: number, rpg: number): JfkSecCheckState {
  return { ...sc, startedAt: t, endsAt: t + JFK_SEC_CHECK.GAME_SEC * rpg };
}

/** 二次抽檢是否正在生效 */
export function isSecCheckActive(sc: JfkSecCheckState | null, t: number): boolean {
  return !!sc && sc.startedAt !== null && sc.endsAt !== null && t >= sc.startedAt && t < sc.endsAt;
}

/** 二次抽檢剩餘遊戲秒數（未啟動或已結束時為 0） */
export function secCheckRemainSec(sc: JfkSecCheckState | null, t: number, rpg: number): number {
  if (!isSecCheckActive(sc, t) || !sc || sc.endsAt === null) return 0;
  return Math.max(0, Math.ceil((sc.endsAt - t) / rpg));
}

/** 掃描時間：二次抽檢期間略微拉長，讓玩家有感但不破壞手速節奏 */
export function scanDurationForSecCheck(baseDur: number, sc: JfkSecCheckState | null, t: number): number {
  return isSecCheckActive(sc, t) ? Number((baseDur * JFK_SEC_CHECK.SCAN_MULT).toFixed(2)) : baseDur;
}

/**
 * 紐約最後 1 分鐘加速提醒（沿用現有廣播提醒機制，不加新卡片）：
 * 在原本 60 秒警示之後，若仍有未抵達登機門旅客，於剩餘 40 秒與 20 秒再各加速提醒一次。
 * 回傳新的 stage（1＝40 秒、2＝20 秒），不需要提醒時回傳 null。
 */
export function jfkLastMinReminderStep(destId: string, remainGameSec: number, missingCount: number, lastStep: number): 1 | 2 | null {
  if (destId !== 'nyc' || missingCount <= 0 || remainGameSec <= 0) return null;
  if (remainGameSec <= 20 && lastStep < 2) return 2;
  if (remainGameSec <= 40 && remainGameSec > 20 && lastStep < 1) return 1;
  return null;
}

/** 紐約最後 1 分鐘且仍有未抵達旅客時，現有最後登機卡加上脈衝強調（不增新卡） */
export function isJfkUrgentLastMin(destId: string, remainGameSec: number, missingCount: number, overtime: boolean): boolean {
  return destId === 'nyc' && !overtime && remainGameSec > 0 && remainGameSec <= 60 && missingCount > 0;
}

/** 是否屬於「免稅品／行李相關事件」（用於【首爾血拚見證者】） */
export function isBagDutyEvent(ev: string): boolean {
  return ev === 'dutyFree' || ev === 'bigBag';
}

/** 完成過的不同航線數（stats.routes 為完成過的航線 id；舊存檔若有重複 id 也只算一次） */
export function distinctRoutesFlown(routes: readonly string[] | undefined): number {
  return new Set(routes || []).size;
}

/** 拿過 3 星的不同航線數（best 以航線 id 為 key，每條航線一筆） */
export function threeStarRouteCount(best: Record<string, number> | undefined): number {
  if (!best) return 0;
  return Object.values(best).filter((v) => (v || 0) >= 3).length;
}
