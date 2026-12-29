import type { Save } from './types';
import { DESTS } from './data';

/** 航線是否飛過：對齊選航班畫面的慣例（best 為 0／缺欄位顯示「準備登機」，有星數顯示星星；完成一班至少 1 星） */
export const hasFlown = (save: Pick<Save, 'best'>, id: string) => !!(save.best && save.best[id]);

/**
 * 選航班畫面的預設選取（Iris 2026-12-28）：
 * 1. 第一次正式值勤（flights === 0）預選東京（Issue #11）
 * 2. 否則依 DESTS 順序，選第一條已解鎖但還沒飛過的航線
 * 3. 已解鎖航線全都飛過，才選最後一條已解鎖航線
 */
export function defaultFlightSelection(save: Pick<Save, 'flights' | 'best'>, rank: number): string {
  if (save.flights === 0) return 'tyo';
  const unlocked = DESTS.filter((d) => d.minRank <= rank);
  return (unlocked.find((d) => !hasFlown(save, d.id)) ?? unlocked.slice(-1)[0]).id;
}
