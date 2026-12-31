// ===== V6 旅客表情切換 =====
// p.sprite 代表「這位旅客是誰」（人物設定、台詞、標籤、比例都以它為準），生成後不改寫。
// 顯示時才依 p.expr 選擇表情圖；沒有表情圖的角色一律顯示原圖。
import type { ArtKey } from '../art';
import type { Expr, Pax } from '../types';
import { PERSONAS } from '../personas';
import { TRANSFER_RUSH } from '../transferRush';
import { WINTER_CARRY } from '../winterCarry';

export type Face = 'base' | 'worried' | 'angry';

// 只登錄已通過驗收的表情圖。商務女的「開心」就是 V5.1 原圖；
// 「擔心」第 3 輪通過、「生氣」第 4 輪通過。未登錄生氣圖的角色會改用擔心圖。
export const PAX_FACES: Partial<Record<string, Partial<Record<Exclude<Face, 'base'>, ArtKey>>>> = {
  v5_pax_businesswoman: { worried: 'v6_pax_businesswoman_worried', angry: 'v6_pax_businesswoman_angry' },
};

export function faceOf(expr: Expr): Face {
  if (expr === 'angry') return 'angry';
  if (expr === 'anxious' || expr === 'confused') return 'worried';
  return 'base'; // happy / thankful / neutral
}

/**
 * 今日故事旅客的專屬立繪（只換顯示用的圖與比例）：p.sprite 仍是原 persona，
 * 台詞、標籤、規則等以 persona 為依據的邏輯都不受影響。
 * 香港「趕轉機的急驚風商務哥」：persona 仍是 pax_business，畫面改用 pax_hkg_transfer；
 * 與 v5_pax_businesswoman 同為 345px 高的原圖，比例同樣用 1.12。
 * 札幌「第一次去北海道的冬旅新手」：persona 仍是 v5_pax_tourist（台詞、標籤不變），畫面改用 pax_cts_winter；
 * 與 v5_pax_tourist 同為 345px 高的原圖，比例同樣用 1.12。觀光客的表情圖（若日後登錄）不會套到冬旅新手身上。
 */
export const FEATURED_ART: Partial<Record<string, { sprite: ArtKey; scale: number }>> = {
  [TRANSFER_RUSH.ID]: { sprite: 'pax_hkg_transfer', scale: 1.12 },
  [WINTER_CARRY.ID]: { sprite: 'pax_cts_winter', scale: 1.12 },
};

/** 場景中旅客立繪的高度倍率（以 176px 為基準） */
export function paxScale(p: Pick<Pax, 'sprite' | 'featured'>): number {
  const own = p.featured ? FEATURED_ART[p.featured] : undefined;
  return own ? own.scale : PERSONAS[p.sprite]?.scale || 1;
}

export function paxArt(p: Pick<Pax, 'sprite' | 'expr' | 'featured'>): ArtKey {
  const own = p.featured ? FEATURED_ART[p.featured] : undefined;
  if (own) return own.sprite; // 專屬立繪目前沒有表情圖
  const set = PAX_FACES[p.sprite];
  const face = faceOf(p.expr);
  if (!set || face === 'base') return p.sprite;
  if (face === 'angry') return set.angry || set.worried || p.sprite;
  return set.worried || p.sprite;
}
