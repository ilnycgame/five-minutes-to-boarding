// ===== 今日執勤報到（換裝視窗）＋「第一天上班」女／男地勤切換 =====
// 取代 PR #78 的「執勤形象快選列」。只換外觀（save.staff、save.uniform）與購買制服（沿用 purchaseOrEquipUniform），
// 不碰規則、平衡或計分。
//
// 試穿：點「未解鎖」制服只改視窗內的預覽狀態（不寫入存檔、不扣遊戲幣）；按「購買」才扣幣並穿上。
// 關閉視窗或確認報到時沒有購買 → 預覽直接丟掉，存檔裡的制服從頭到尾沒變，所以自然「還原」成原本穿著的款式。
// 點「已解鎖」制服＝立刻穿上（寫入存檔）。女／男切換也立刻寫入，所以會保留玩家最後選的性別。
import type { Save } from './types';
import { UNIFORMS, isValidUniformId, purchaseOrEquipUniform, resolveUniformId, type StaffGender, type UniformActionResult, type UniformId } from './uniforms';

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

// ---------- 工作階段（session）：每次開啟遊戲只自動彈出一次 ----------
// 「一個工作階段」＝同一個瀏覽器分頁（或主畫面 App）從開啟到關閉。用 sessionStorage 記錄：
// - 同一分頁內重新整理不會再彈（sessionStorage 保留）；關掉分頁／App 再開就是新的工作階段。
// - 不寫 localStorage、不寫遊戲存檔，所以不影響存檔與其他裝置。
// - 無痕模式等 sessionStorage 不能用時，退回模組層級變數（等同「這次載入頁面」）。
export const CHECKIN_SESSION_KEY = 'fmb_duty_checkin_session';
export type CheckinSessionMark = 'shown' | 'tutorial';
let memoryMark: CheckinSessionMark | null = null;

export function readCheckinSession(): CheckinSessionMark | null {
  try {
    const v = sessionStorage.getItem(CHECKIN_SESSION_KEY);
    if (v === 'shown' || v === 'tutorial') return v;
  } catch { /* sessionStorage 不可用 */ }
  return memoryMark;
}

/** 記錄本工作階段已處理過報到：shown＝已自動彈出過；tutorial＝剛完成或跳過「第一天上班」，本階段不彈 */
export function markCheckinSession(mark: CheckinSessionMark): void {
  memoryMark = mark;
  try { sessionStorage.setItem(CHECKIN_SESSION_KEY, mark); } catch { /* 無痕模式或空間不足 */ }
}

/** 只給單元測試用：清掉記錄 */
export function resetCheckinSessionForTest(): void {
  memoryMark = null;
  try { sessionStorage.removeItem(CHECKIN_SESSION_KEY); } catch { /* */ }
}

/**
 * 進入選航班時是否自動彈出「今日執勤報到」。
 * - 本工作階段已彈過或剛完成／跳過「第一天上班」→ 不彈
 * - 更新公告還開著（只會出現在首頁；保險起見）→ 先不彈，等公告關閉
 */
export function shouldAutoOpenCheckin(o: { session: CheckinSessionMark | null; noticeOpen: boolean }): boolean {
  return !o.session && !o.noticeOpen;
}

// ---------- 制服格與試穿 ----------
export interface CheckinUniformCard {
  id: UniformId;
  name: string;
  cost: number;
  color: string;
  owned: boolean;
  /** 存檔中實際穿著的款式 */
  equipped: boolean;
  /** 正在試穿（未解鎖、尚未購買） */
  trying: boolean;
  /** 未擁有時：目前遊戲幣是否買得起 */
  affordable: boolean;
}

export function checkinUniformCards(save: Pick<Save, 'owned' | 'uniform' | 'coins'>, preview: string | null): CheckinUniformCard[] {
  const current = resolveUniformId(save.uniform, save.owned);
  return UNIFORMS.map((u) => {
    const owned = ownsUniform(save, u.id);
    return { id: u.id, name: u.name, cost: u.cost, color: u.color, owned, equipped: current === u.id, trying: !owned && preview === u.id, affordable: owned || save.coins >= u.cost };
  });
}

export type CheckinPickStatus = 'equipped' | 'already_equipped' | 'preview' | 'invalid';
export interface CheckinPickResult { save: Save; preview: UniformId | null; status: CheckinPickStatus }

/** 點制服格：已擁有＝立刻穿上（清掉試穿）；未擁有＝只改試穿預覽，存檔不變、不扣幣 */
export function pickCheckinUniform(save: Save, id: string): CheckinPickResult {
  if (!isValidUniformId(id)) return { save, preview: null, status: 'invalid' };
  if (!ownsUniform(save, id)) return { save, preview: id, status: 'preview' };
  if (resolveUniformId(save.uniform, save.owned) === id) return { save, preview: null, status: 'already_equipped' };
  return { save: { ...save, uniform: id }, preview: null, status: 'equipped' };
}

/** 視窗裡要顯示的款式：試穿中的未解鎖款，否則是存檔穿著的款式 */
export function shownCheckinUniform(save: Pick<Save, 'owned' | 'uniform'>, preview: string | null): UniformId {
  if (preview && isValidUniformId(preview) && !ownsUniform(save, preview)) return preview;
  return resolveUniformId(save.uniform, save.owned);
}

/** 按「購買」：沿用「我的地勤」的 purchaseOrEquipUniform（扣幣、加入 owned、穿上；幣不足時存檔不變） */
export function buyCheckinUniform(save: Save, id: string): UniformActionResult {
  return purchaseOrEquipUniform(save, id);
}
