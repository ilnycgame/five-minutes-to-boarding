// 設計檢查 #8：任務在選航班時就要看得到。
// 任務是開班時依這班旅客抽出的（pickMissions），所以把「抽旅客＋抽輪椅流程＋抽任務」提前到選航班畫面做一次，
// 開始登機時 Game 直接沿用同一份，選航班看到的任務就是這班真正的任務。
// 抽取的函式、順序與條件都和原本 Game 初始化相同；只是發生的時間點提前，規則、機率、任務內容都不變。
import type { Destination, Pax, Save } from './types';
import { rankOf } from './data';
import { eventsUnlocked, pickMissions } from './progress';
import { generateFlight, applyWheelchairFlow } from './engine';
import { talkableCount } from './talk';
import { readWheelchairFlag, rollWheelchairFlow } from './wheelchair';
import { readNoShowFixture, type NoShowFixture } from './noShowFixture';

export interface PreparedFlight {
  destId: string; rank: number; challenge: boolean;
  pax: Pax[]; late: Pax[];
  /** 這班是否走輪椅機邊交接流程（原本 Game 初始化的 WC） */
  wc: boolean;
  missions: string[];
  fx: NoShowFixture | null;
}

/** 原本 Game 初始化裡「產生旅客 → QA 固定情境補抽 → 輪椅流程 → 抽任務」這一段，原樣搬過來 */
export function prepareFlight(dest: Destination, save: Save): PreparedFlight {
  const rank = rankOf(save.xp);
  const challenge = !!save.challenge && rank >= 4;
  const unlocked = eventsUnlocked(rank);
  const FX = import.meta.env.VITE_FMB_QA === '1' ? readNoShowFixture(dest.id) : null;
  let { pax, late } = generateFlight(dest, save, rank, challenge);
  for (let i = 0; FX && !late.length && i < 60; i++) ({ pax, late } = generateFlight(dest, save, rank, challenge));
  const WC = readWheelchairFlag() || !!FX?.wc || (!FX && rollWheelchairFlow(dest.id, unlocked));
  if (WC) applyWheelchairFlow(dest, pax);
  return { destId: dest.id, rank, challenge, pax, late, wc: WC, missions: pickMissions(rank, talkableCount(pax)), fx: FX };
}

/** 選航班畫面看過、按「開始登機作業」要玩的那一班 */
let held: PreparedFlight | null = null;
export function holdPrepared(p: PreparedFlight | null) { held = p; }
/** Game 開始時取用：航線、職級、主管挑戰都相同才沿用（例如教學後直接開始、測試直接進遊戲時沒有預先準備，就照原本方式產生） */
export function takePrepared(dest: Destination, save: Save): PreparedFlight | null {
  const rank = rankOf(save.xp);
  const challenge = !!save.challenge && rank >= 4;
  if (!held || held.destId !== dest.id || held.rank !== rank || held.challenge !== challenge) return null;
  return held;
}

/** 設計檢查 #10：旅客數統一用「預計旅客」——遊戲中「已登機 n／N」的 N（開班時的名單＋可能遲到／聯絡不上的旅客） */
export const plannedCount = (p: Pick<PreparedFlight, 'pax' | 'late'>): number => p.pax.length + p.late.length;
export const plannedPaxText = (n: number): string => `預計旅客 ${n} 位（含可能遲到的旅客）`;
