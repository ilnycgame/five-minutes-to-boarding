// ===== V6 旅客表情切換 =====
// p.sprite 代表「這位旅客是誰」（人物設定、台詞、標籤、比例都以它為準），生成後不改寫。
// 顯示時才依 p.expr 選擇表情圖；沒有表情圖的角色一律顯示原圖。
import type { ArtKey } from '../art';
import type { Expr, Pax } from '../types';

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

export function paxArt(p: Pick<Pax, 'sprite' | 'expr'>): ArtKey {
  const set = PAX_FACES[p.sprite];
  const face = faceOf(p.expr);
  if (!set || face === 'base') return p.sprite;
  if (face === 'angry') return set.angry || set.worried || p.sprite;
  return set.worried || p.sprite;
}
