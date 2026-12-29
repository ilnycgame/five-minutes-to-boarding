// ===== 香港 HKG 專屬故事旅客「趕轉機的急驚風商務哥」（第二批新航線 PR 2，純函式模組） =====
// Iris 2026-12-24 拍板：
// - 香港前 2 班必出，之後每班 50%；香港暫停抽現有的「急著出差的商務旅客」。
// - 事件卡三選一：最佳解「請督導引導走優先通道分流登機」代價為無線電確認 4 秒（不借用巴黎／紐約的機邊同事）。
// - 「安撫，請他照常排隊」之後有 25% 機率再次催促一次（只用現有對話泡泡，不加新卡）。
// - 「安撫，請他照常排隊」不算妥善處理：今日故事回顧記為處理不當，也不計入 transferRushHandled。
import type { EventOption, FlightResult } from './types';

export const TRANSFER_RUSH = {
  /** 今日故事旅客 id（FEATURED） */
  ID: 'transfer_rush',
  /** 事件卡 id（IssueId） */
  ISSUE: 'transferRush',
  /** 只在香港出現 */
  ROUTE: 'hkg',
  /** 香港前 N 班必出 */
  FORCED_FLIGHTS: 2,
  /** 之後每班出現機率 */
  CHANCE: 0.5,
  /** 最佳解（請督導引導走優先通道分流登機）的耗時：無線電確認 4 秒 */
  BEST_SEC: 4,
  /** 穩妥解（現場核對第二段登機證與轉機時間）的耗時 */
  VERIFY_SEC: 8,
  /** 安撫請他照常排隊的耗時 */
  QUEUE_SEC: 2,
  /** 被請回隊伍後再次催促的機率 */
  URGE_CHANCE: 0.25,
  /** 再次催促發生在請回隊伍後的第幾遊戲秒（介於兩者之間） */
  URGE_DELAY: [6, 10] as const,
  /** 再次催促：滿意度與耐心下降 */
  URGE_SAT: -5,
  URGE_PATIENCE: -10,
  URGE_LINE: '還沒輪到我嗎？我真的會趕不上轉機！',
  /** 耐心（一般旅客 100、現有趕時間旅客 70） */
  PATIENCE: 60,
  /** 排在第 2～3 組（還沒輪到他，才有「能讓我先上嗎」的情境） */
  GROUPS: [2, 3] as const,
} as const;

/** 這一班香港是否出現商務哥：flightsDone＝已完成的香港班次數 */
export const transferRushOn = (flightsDone: number, rand: () => number = Math.random): boolean =>
  flightsDone < TRANSFER_RUSH.FORCED_FLIGHTS || rand() < TRANSFER_RUSH.CHANCE;

/** 被請回隊伍後是否會再次催促（25%） */
export const rollTransferUrge = (rand: () => number = Math.random): boolean => rand() < TRANSFER_RUSH.URGE_CHANCE;

/** 事件卡三個選項，依結果類型對應：priority＝督導優先通道（best）、verify＝現場核對（ok）、queue＝安撫請他照常排隊（ok，但不算妥善處理） */
export type TransferRushChoice = 'priority' | 'verify' | 'queue';
export function transferRushChoice(o: Pick<EventOption, 'outcome'>): TransferRushChoice | null {
  if (o.outcome === 'refer') return 'priority';
  if (o.outcome === 'resolve') return 'verify';
  if (o.outcome === 'hold') return 'queue';
  return null;
}

/** 是否算「妥善處理」商務哥：只有督導優先通道與現場核對；「安撫，請他照常排隊」不算 */
export const isTransferRushHandled = (choice: TransferRushChoice | null): boolean => choice === 'priority' || choice === 'verify';

/** 今日故事回顧用：這位旅客是不是「被請照常排隊」的商務哥（是的話不算妥善處理） */
export const isTransferRushSnubbed = (p: { featured?: string; transferSnub?: boolean }): boolean =>
  p.featured === TRANSFER_RUSH.ID && !!p.transferSnub;

// ===== 成就【轉機不掉棒】（第二批新航線 PR 3，Iris 2026-12-24 定案） =====
// 徽章：專屬美術未到，先沿用星星（不指定 icon）。
export const TRANSFER_ACH = {
  id: 'hkg_transfer',
  title: '轉機不掉棒',
  desc: '在香港（HKG）航線沒有進入延長登機，並妥善處理「趕轉機的急驚風商務哥」',
} as const;

/** 本班是否進入過延長登機：新結果看 overtimeEntered（再短都算），舊結果沒有這個欄位時看 overtimeSec */
export const enteredOvertime = (r: Pick<FlightResult, 'overtimeEntered' | 'overtimeSec'>): boolean =>
  !!r.overtimeEntered || (r.overtimeSec || 0) > 0;

/**
 * 【轉機不掉棒】解鎖條件（全部成立才算）：
 * 1. 香港（HKG）航線；
 * 2. 本班沒有進入延長登機；
 * 3. 商務哥被「妥善處理」：事件卡選了督導優先通道或現場核對（transferRushHandled ≥ 1），
 *    且沒有任何一次「安撫，請他照常排隊」（transferRushQueued = 0）；
 * 4. 今日故事回顧裡商務哥記為妥善處理（沒有違規、完成登機、沒被請照常排隊）。
 * 「安撫，請他照常排隊」不論後續如何都不會解鎖。
 */
export function transferAchDone(r: Pick<FlightResult, 'dest' | 'overtimeEntered' | 'overtimeSec' | 'transferRushHandled' | 'transferRushQueued' | 'stories'>): boolean {
  return r.dest.id === TRANSFER_RUSH.ROUTE
    && !enteredOvertime(r)
    && (r.transferRushHandled || 0) >= 1
    && (r.transferRushQueued || 0) === 0
    && r.stories.some((x) => x.id === TRANSFER_RUSH.ID && x.good);
}
