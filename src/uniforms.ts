// ===== 制服換裝系統（Issue #60）=====
// 3 套遊戲幣購買剪裁款式（純外觀、只套用於玩家）＋ 5 階升職免費配件（換裝仍保留）
import type { Save } from './types';

export type UniformId = 'u_navy' | 'u_summer' | 'u_longhaul' | 'u_vintage';
export type UniformStyle = 'default' | 'summer' | 'longhaul' | 'vintage';
export type StaffGender = 'f' | 'm';
export type StaffPoseKey = 'welcome' | 'scan' | 'computer' | 'guide';

export interface UniformDef {
  id: UniformId;
  style: UniformStyle;
  name: string;
  cost: number;
  color: string;
  desc: string;
}

export const DEFAULT_UNIFORM_ID: UniformId = 'u_navy';

export const UNIFORMS: readonly UniformDef[] = [
  { id: 'u_navy', style: 'default', name: '經典海軍藍制服', cost: 0, color: '#45556C', desc: '入職配發的標準海軍藍西裝套裝' },
  { id: 'u_summer', style: 'summer', name: '夏季短袖款', cost: 200, color: '#89C4E8', desc: '淺藍短袖襯衫搭海軍藍裙／西褲，清爽俐落' },
  { id: 'u_longhaul', style: 'longhaul', name: '冬季大衣款', cost: 300, color: '#C69D6B', desc: '駝色長風衣／深藍大衣配白襯衫，冬天值勤暖呼呼' },
  { id: 'u_vintage', style: 'vintage', name: '復古航空風', cost: 300, color: '#7D2F3B', desc: '藥盒帽／船形帽與奶油滾邊套裝，經典黃金年代' },
] as const;

const UNIFORM_BY_ID: Record<string, UniformDef> = Object.fromEntries(UNIFORMS.map((u) => [u.id, u]));

export const isValidUniformId = (id: unknown): id is UniformId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(UNIFORM_BY_ID, id);

export const getUniformDef = (id: string | undefined): UniformDef =>
  (id && UNIFORM_BY_ID[id]) || UNIFORMS[0];

/** 將存檔中的 uniform id 正規化為有效且已擁有的款式（舊版 u_mint 等無效 id 安全退回 u_navy） */
export function resolveUniformId(uniformId: unknown, owned?: readonly string[]): UniformId {
  if (!isValidUniformId(uniformId)) return DEFAULT_UNIFORM_ID;
  if (uniformId === DEFAULT_UNIFORM_ID) return DEFAULT_UNIFORM_ID;
  if (owned && !owned.includes(uniformId)) return DEFAULT_UNIFORM_ID;
  return uniformId;
}

export function uniformStyleOf(uniformId: unknown): UniformStyle {
  return isValidUniformId(uniformId) ? UNIFORM_BY_ID[uniformId].style : 'default';
}

/** 決定角色應顯示的制服款式：學長姐／同事永遠維持 default，只有玩家本人套用已購或試穿款式 */
export function resolveStaffUniform(opts: {
  isPlayer: boolean;
  saveUniform?: string;
  owned?: readonly string[];
  previewUniform?: string;
}): UniformStyle {
  if (!opts.isPlayer) return 'default';
  if (opts.previewUniform && isValidUniformId(opts.previewUniform)) {
    return UNIFORM_BY_ID[opts.previewUniform].style;
  }
  return UNIFORM_BY_ID[resolveUniformId(opts.saveUniform, opts.owned)].style;
}

export type UniformActionStatus = 'purchased' | 'equipped' | 'already_equipped' | 'insufficient_coins' | 'invalid';

export interface UniformActionResult {
  save: Save;
  status: UniformActionStatus;
  uniform?: UniformDef;
}

/** 購買或換穿制服（純函式：扣幣、防重複購買、防餘額不足、保留原有欄位） */
export function purchaseOrEquipUniform(save: Save, uniformId: string): UniformActionResult {
  if (!isValidUniformId(uniformId)) return { save, status: 'invalid' };
  const uniform = UNIFORM_BY_ID[uniformId];
  const ownedSet = new Set([...(save.owned || []), DEFAULT_UNIFORM_ID]);
  const current = resolveUniformId(save.uniform, Array.from(ownedSet));

  if (ownedSet.has(uniformId)) {
    if (current === uniformId) return { save, status: 'already_equipped', uniform };
    return { save: { ...save, uniform: uniformId }, status: 'equipped', uniform };
  }
  if (save.coins < uniform.cost) {
    return { save, status: 'insufficient_coins', uniform };
  }
  const nextOwned = [...(save.owned || []), uniformId];
  return {
    save: { ...save, coins: save.coins - uniform.cost, owned: nextOwned, uniform: uniformId },
    status: 'purchased',
    uniform,
  };
}

// ===== 5 階升職免費配件（換裝時仍自動保留）=====
export interface RankAccessoryDef {
  tier: 0 | 1 | 2 | 3 | 4;
  label: string;
  detail: string;
  nameplateSilver: boolean;
  scarfColor: 'mint' | 'gold' | null;
  epaulet: 'silver1' | 'gold2' | null;
}

export const RANK_ACCESSORIES: readonly RankAccessoryDef[] = [
  { tier: 0, label: '基準制服', detail: '現行海軍藍基準', nameplateSilver: false, scarfColor: null, epaulet: null },
  { tier: 1, label: '銀邊名牌', detail: '名牌加銀色細邊', nameplateSilver: true, scarfColor: null, epaulet: null },
  { tier: 2, label: '薄荷綠領巾／領帶', detail: '領巾／領帶換薄荷綠（含銀邊名牌）', nameplateSilver: true, scarfColor: 'mint', epaulet: null },
  { tier: 3, label: '銀色一槓肩章', detail: '加一槓銀色肩章（含薄荷綠領巾／領帶）', nameplateSilver: true, scarfColor: 'mint', epaulet: 'silver1' },
  { tier: 4, label: '金色領巾＋兩槓金肩章', detail: '金色領巾＋兩槓金色肩章', nameplateSilver: true, scarfColor: 'gold', epaulet: 'gold2' },
] as const;

export function rankAccessoryOf(rank: number | undefined): RankAccessoryDef {
  const idx = typeof rank === 'number' && isFinite(rank) ? Math.max(0, Math.min(4, Math.floor(rank))) : 0;
  return RANK_ACCESSORIES[idx];
}

// ===== 28 張立繪（4 款式 × 7 動作）的 SVG 配件精準定位點（以各素材原圖像素空間 W×H 定義）=====
export interface PoseAnchor {
  w: number;
  h: number;
  /** 領巾（女）或領帶（男）中心點與縮放 */
  neck: { x: number; y: number; s?: number };
  /** 胸口名牌框（中心 x, y 與寬高） */
  badge: { x: number; y: number; w: number; h: number };
  /** 左肩章（畫面左側）中心與角度 */
  ls: { x: number; y: number; rot: number; s?: number };
  /** 右肩章（畫面右側）中心與角度 */
  rs: { x: number; y: number; rot: number; s?: number };
}

export const ACCESSORY_ANCHORS: Record<UniformStyle, Record<StaffGender, Record<StaffPoseKey, PoseAnchor>>> = {
  default: {
    f: {
      welcome:  { w: 213, h: 341, neck: { x: 86, y: 154, s: 1.0 }, badge: { x: 103, y: 212, w: 18, h: 21 }, ls: { x: 56, y: 162, rot: -26 }, rs: { x: 122, y: 160, rot: 22 } },
      scan:     { w: 205, h: 340, neck: { x: 88, y: 152, s: 0.96 }, badge: { x: 104, y: 214, w: 18, h: 21 }, ls: { x: 56, y: 160, rot: -26 }, rs: { x: 118, y: 158, rot: 22 } },
      computer: { w: 235, h: 339, neck: { x: 86, y: 154, s: 0.96 }, badge: { x: 102, y: 194, w: 16, h: 12 }, ls: { x: 56, y: 160, rot: -24 }, rs: { x: 116, y: 160, rot: 24 } },
      guide:    { w: 234, h: 339, neck: { x: 88, y: 152, s: 0.96 }, badge: { x: 106, y: 206, w: 17, h: 20 }, ls: { x: 58, y: 160, rot: -26 }, rs: { x: 122, y: 154, rot: 12 } },
    },
    m: {
      welcome:  { w: 200, h: 348, neck: { x: 84, y: 146, s: 1.0 }, badge: { x: 88, y: 215, w: 19, h: 22 }, ls: { x: 46, y: 156, rot: -24 }, rs: { x: 118, y: 156, rot: 22 } },
      scan:     { w: 157, h: 345, neck: { x: 84, y: 146, s: 0.96 }, badge: { x: 86, y: 221, w: 18, h: 22 }, ls: { x: 46, y: 156, rot: -24 }, rs: { x: 114, y: 156, rot: 22 } },
      computer: { w: 235, h: 339, neck: { x: 96, y: 210, s: 0.62 }, badge: { x: 106, y: 227, w: 13, h: 9 }, ls: { x: 68, y: 214, rot: -22, s: 0.72 }, rs: { x: 116, y: 214, rot: 22, s: 0.72 } },
      guide:    { w: 200, h: 348, neck: { x: 84, y: 146, s: 1.0 }, badge: { x: 88, y: 215, w: 19, h: 22 }, ls: { x: 46, y: 156, rot: -24 }, rs: { x: 118, y: 156, rot: 22 } },
    },
  },
  summer: {
    f: {
      welcome:  { w: 204, h: 341, neck: { x: 88, y: 154, s: 0.94 }, badge: { x: 96, y: 213, w: 18, h: 21 }, ls: { x: 56, y: 162, rot: -24 }, rs: { x: 118, y: 160, rot: 22 } },
      scan:     { w: 185, h: 340, neck: { x: 86, y: 154, s: 0.92 }, badge: { x: 94, y: 215, w: 18, h: 21 }, ls: { x: 54, y: 162, rot: -24 }, rs: { x: 114, y: 160, rot: 22 } },
      computer: { w: 221, h: 339, neck: { x: 88, y: 154, s: 0.92 }, badge: { x: 98, y: 194, w: 16, h: 12 }, ls: { x: 56, y: 162, rot: -24 }, rs: { x: 116, y: 162, rot: 24 } },
      guide:    { w: 207, h: 339, neck: { x: 88, y: 152, s: 0.92 }, badge: { x: 96, y: 207, w: 17, h: 20 }, ls: { x: 56, y: 160, rot: -24 }, rs: { x: 118, y: 155, rot: 14 } },
    },
    m: {
      welcome:  { w: 194, h: 348, neck: { x: 82, y: 148, s: 0.96 }, badge: { x: 85, y: 216, w: 19, h: 22 }, ls: { x: 46, y: 158, rot: -24 }, rs: { x: 116, y: 158, rot: 22 } },
      scan:     { w: 140, h: 345, neck: { x: 74, y: 146, s: 0.92 }, badge: { x: 76, y: 218, w: 18, h: 22 }, ls: { x: 38, y: 156, rot: -24 }, rs: { x: 104, y: 156, rot: 22 } },
      computer: { w: 253, h: 339, neck: { x: 98, y: 160, s: 0.92 }, badge: { x: 102, y: 202, w: 16, h: 12 }, ls: { x: 64, y: 168, rot: -22 }, rs: { x: 130, y: 168, rot: 22 } },
      guide:    { w: 194, h: 348, neck: { x: 82, y: 148, s: 0.96 }, badge: { x: 85, y: 216, w: 19, h: 22 }, ls: { x: 46, y: 158, rot: -24 }, rs: { x: 116, y: 158, rot: 22 } },
    },
  },
  longhaul: {
    f: {
      welcome:  { w: 188, h: 341, neck: { x: 86, y: 154, s: 0.9 }, badge: { x: 92, y: 211, w: 17, h: 20 }, ls: { x: 56, y: 162, rot: -24 }, rs: { x: 114, y: 160, rot: 22 } },
      scan:     { w: 169, h: 340, neck: { x: 82, y: 154, s: 0.88 }, badge: { x: 88, y: 212, w: 17, h: 20 }, ls: { x: 52, y: 162, rot: -24 }, rs: { x: 108, y: 160, rot: 22 } },
      computer: { w: 210, h: 339, neck: { x: 86, y: 154, s: 0.88 }, badge: { x: 94, y: 196, w: 15, h: 12 }, ls: { x: 56, y: 162, rot: -24 }, rs: { x: 112, y: 162, rot: 24 } },
      guide:    { w: 197, h: 339, neck: { x: 84, y: 152, s: 0.88 }, badge: { x: 90, y: 206, w: 16, h: 19 }, ls: { x: 54, y: 160, rot: -24 }, rs: { x: 112, y: 156, rot: 14 } },
    },
    m: {
      welcome:  { w: 192, h: 348, neck: { x: 82, y: 150, s: 0.92 }, badge: { x: 84, y: 218, w: 18, h: 21 }, ls: { x: 48, y: 160, rot: -24 }, rs: { x: 114, y: 160, rot: 22 } },
      scan:     { w: 139, h: 345, neck: { x: 74, y: 148, s: 0.88 }, badge: { x: 76, y: 220, w: 17, h: 21 }, ls: { x: 40, y: 158, rot: -24 }, rs: { x: 102, y: 158, rot: 22 } },
      computer: { w: 256, h: 339, neck: { x: 104, y: 160, s: 0.88 }, badge: { x: 108, y: 204, w: 15, h: 12 }, ls: { x: 70, y: 168, rot: -22 }, rs: { x: 132, y: 168, rot: 22 } },
      guide:    { w: 192, h: 348, neck: { x: 82, y: 150, s: 0.92 }, badge: { x: 84, y: 218, w: 18, h: 21 }, ls: { x: 48, y: 160, rot: -24 }, rs: { x: 114, y: 160, rot: 22 } },
    },
  },
  vintage: {
    f: {
      welcome:  { w: 193, h: 341, neck: { x: 84, y: 162, s: 0.88 }, badge: { x: 92, y: 216, w: 17, h: 20 }, ls: { x: 56, y: 168, rot: -24 }, rs: { x: 112, y: 166, rot: 22 } },
      scan:     { w: 170, h: 340, neck: { x: 80, y: 162, s: 0.86 }, badge: { x: 88, y: 218, w: 16, h: 19 }, ls: { x: 52, y: 168, rot: -24 }, rs: { x: 106, y: 166, rot: 22 } },
      computer: { w: 209, h: 339, neck: { x: 84, y: 162, s: 0.86 }, badge: { x: 94, y: 200, w: 15, h: 12 }, ls: { x: 56, y: 168, rot: -24 }, rs: { x: 110, y: 168, rot: 24 } },
      guide:    { w: 191, h: 339, neck: { x: 82, y: 160, s: 0.86 }, badge: { x: 90, y: 212, w: 16, h: 19 }, ls: { x: 54, y: 166, rot: -24 }, rs: { x: 110, y: 160, rot: 14 } },
    },
    m: {
      welcome:  { w: 186, h: 348, neck: { x: 80, y: 160, s: 0.88 }, badge: { x: 84, y: 222, w: 17, h: 20 }, ls: { x: 48, y: 168, rot: -24 }, rs: { x: 110, y: 168, rot: 22 } },
      scan:     { w: 139, h: 345, neck: { x: 74, y: 158, s: 0.86 }, badge: { x: 76, y: 224, w: 16, h: 20 }, ls: { x: 42, y: 166, rot: -24 }, rs: { x: 100, y: 166, rot: 22 } },
      computer: { w: 265, h: 339, neck: { x: 112, y: 168, s: 0.86 }, badge: { x: 116, y: 208, w: 15, h: 12 }, ls: { x: 78, y: 176, rot: -22 }, rs: { x: 138, y: 176, rot: 22 } },
      guide:    { w: 186, h: 348, neck: { x: 80, y: 160, s: 0.88 }, badge: { x: 84, y: 222, w: 17, h: 20 }, ls: { x: 48, y: 168, rot: -24 }, rs: { x: 110, y: 168, rot: 22 } },
    },
  },
};
