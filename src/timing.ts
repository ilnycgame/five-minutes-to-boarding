import { UPGRADES } from './data';

// ===== 每班時間設定（PR #7 時間平衡，Issue #5）=====
// 遊戲內的「遊戲秒」以固定比例換算成真實秒，各項操作花費（掃描、事件、廣播 8 秒等）的手感與 v6.0 相同；
// 只縮短每班的總倒數，並把自動最後登機廣播提早。

/** 1 遊戲秒＝0.6 真實秒（與 v6.0 相同） */
export const REAL_PER_GAME_SEC = 0.6;
/**
 * 每班倒數依航線而定（Destination.flightSec，v6.0 全部為 5:00）：
 * 東京 3:00／首爾 3:40／香港 3:40／曼谷 3:45／札幌 4:00／巴黎 4:45／紐約 5:15（香港、札幌為第二批新航線，Iris 2026-12-24／12-29 模擬後定案；Issue #40 紐約由 5:00 放寬到 5:30；Issue #45 五條航線各縮短 15 秒，Iris 2026-12-16；
 * 設計檢查方案 A 東京再縮短 15 秒、首爾 5 秒，Iris 2026-12-18）。以上是設備 Lv.0 的倒數，升級後見 equipmentTimeCut。
 * 依自動遊玩模擬（tools/pacing_sim.py，qa/final_call/PACING.md）調整：短程不再常剩 2 分鐘以上；
 * 巴黎、紐約旅客多且有機長提前停止登機事件，縮短到 4:00 以下會經常無法完成，維持 5:00。
 */
/** 經過這個比例的時間自動發布最後登機廣播（v6.0 為 70%） */
export const AUTO_FINAL_CALL = 0.6;

/**
 * 設計檢查 #1／#2 方案 A（Iris 2026-12-18）：難度跟著設備升級。
 * 設備等級＝四項設備等級總和（掃描器 0～3＋雙螢幕 0～2＋座椅 0～2＋麥克風 0～2，全滿＝9）；
 * 每升一級，本班倒數少 EQUIP_SEC_PER_LEVEL 遊戲秒（全滿 −18 秒）。Lv.0 的倒數與航線設定相同，不受影響。
 */
export const EQUIP_SEC_PER_LEVEL = 2;
/** 各設備的最高等級（取自 data.ts UPGRADES） */
export const EQUIP_MAX: Record<string, number> = Object.fromEntries(UPGRADES.map((u) => [u.id, u.max]));

/** 設備等級總和（0～9）；未知項目不計，超出範圍的值夾在 0～上限之間 */
export function equipmentLevel(upgrades?: Record<string, number> | null): number {
  if (!upgrades) return 0;
  return Object.keys(EQUIP_MAX).reduce((n, k) => {
    const v = Math.round(Number(upgrades[k]) || 0);
    return n + Math.min(EQUIP_MAX[k], Math.max(0, v));
  }, 0);
}

/** 設備升級讓本班倒數縮短的遊戲秒數（Lv.0＝0，全滿＝18） */
export function equipmentTimeCut(upgrades?: Record<string, number> | null): number {
  return equipmentLevel(upgrades) * EQUIP_SEC_PER_LEVEL;
}

/**
 * 本班倒數（遊戲秒）＝航線設定 − 設備縮短秒數（方案 A）。
 * 網址加上 ?fsec=240 可把所有航線改為 4:00（限 150～300，不再套用設備縮短），只供 QA 比較不同長度時使用，
 * 一般遊玩不會帶這個參數。
 */
export function flightGameSeconds(dest: { flightSec: number }, upgrades?: Record<string, number> | null): number {
  try {
    const v = Number(new URLSearchParams(location.search).get('fsec'));
    if (v >= 150 && v <= 300) return Math.round(v);
  } catch { /* 非瀏覽器環境 */ }
  return dest.flightSec - equipmentTimeCut(upgrades);
}

/** 遊戲秒 → 「3:30」 */
export function fmtGameTime(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

/** 遊戲秒 → 約略的真實時間文字（四捨五入到 10 秒）：「2 分 10 秒」「3 分鐘」 */
export function fmtRealTime(gameSec: number): string {
  const r = Math.round(gameSec * REAL_PER_GAME_SEC / 10) * 10;
  const m = Math.floor(r / 60), s = r % 60;
  return s ? `${m} 分 ${s} 秒` : `${m} 分鐘`;
}
