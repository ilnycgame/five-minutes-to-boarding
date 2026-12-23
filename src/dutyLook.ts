// ===== 執勤形象快選（Iris 2026-12-23）=====
// 「選擇今日航班」的「執勤形象快選列」與「第一天上班」的女／男地勤切換共用的純函式。
// 只換外觀（save.staff、save.uniform），不碰遊戲幣、規則、計分；快選列不會購買制服。
import type { Save } from './types';
import { UNIFORMS, isValidUniformId, resolveUniformId, type StaffGender, type UniformId } from './uniforms';

export const DUTY_LOCK_HINT = '需至「我的地勤」解鎖';

/** 是否已擁有這套制服（u_navy 為入職配發，永遠擁有） */
export function ownsUniform(save: Pick<Save, 'owned'>, id: string): boolean {
  const def = UNIFORMS.find((u) => u.id === id);
  if (!def) return false;
  return def.cost === 0 || (save.owned || []).includes(def.id);
}

/** 選擇執勤地勤（女／男）；相同或無效值時原樣回傳 */
export function pickStaff(save: Save, staff: StaffGender): Save {
  if (staff !== 'f' && staff !== 'm') return save;
  if (save.staff === staff) return save;
  return { ...save, staff };
}

export type QuickUniformStatus = 'equipped' | 'already_equipped' | 'locked' | 'invalid';
export interface QuickUniformResult { save: Save; status: QuickUniformStatus; uniform?: UniformId }

/** 快選列換穿制服：只換已擁有的款式；未擁有回傳 locked 且存檔不變（不扣遊戲幣、不開購買流程） */
export function quickEquipUniform(save: Save, id: string): QuickUniformResult {
  if (!isValidUniformId(id)) return { save, status: 'invalid' };
  if (!ownsUniform(save, id)) return { save, status: 'locked', uniform: id };
  if (resolveUniformId(save.uniform, save.owned) === id) return { save, status: 'already_equipped', uniform: id };
  return { save: { ...save, uniform: id }, status: 'equipped', uniform: id };
}

export interface QuickUniformChip {
  id: UniformId;
  name: string;
  color: string;
  owned: boolean;
  equipped: boolean;
}

/** 快選列的 4 個制服小圖示狀態（順序同 UNIFORMS） */
export function quickUniformChips(save: Pick<Save, 'owned' | 'uniform'>): QuickUniformChip[] {
  const current = resolveUniformId(save.uniform, save.owned);
  return UNIFORMS.map((u) => ({ id: u.id, name: u.name, color: u.color, owned: ownsUniform(save, u.id), equipped: current === u.id }));
}
