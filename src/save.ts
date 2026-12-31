import type { Save } from './types';
import { resolveUniformId } from './uniforms';
// 存檔 key 沿用 v1，確保舊版玩家進度不會遺失；內容以 SAVE_VERSION 標示並在讀取時轉換
const KEY = 'fmb_save_v1';
export const SAVE_VERSION = 3;
export const defaultSave = (): Save => ({
  coins: 0, xp: 0, upgrades: { scanner: 0, monitor: 0, seats: 0, mic: 0 },
  owned: ['u_navy', 's_day'], uniform: 'u_navy', scene: 's_day', records: [], best: {},
  settings: { sfx: true, ambient: true, hints: true }, flights: 0, tutorialSeen: false, staff: 'f',
  achievements: [], stats: { assisted: 0, stories: 0, routes: [], lostPassHelped: 0 }, challenge: false,
});

const num = (v: unknown, d: number, min = 0, max = 1e9) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const LIMITS: Record<string, number> = { scanner: 3, monitor: 2, seats: 2, mic: 2 };

// 驗證並補齊存檔：舊版（缺少欄位）、手動修改或損毀的資料都會被修正成可用的格式
export function migrateSave(d: any): Save {
  const base = defaultSave();
  if (!d || typeof d !== 'object') return base;
  const upgrades: Record<string, number> = {};
  Object.keys(LIMITS).forEach((k) => { upgrades[k] = Math.round(num(d.upgrades?.[k], 0, 0, LIMITS[k])); });
  const owned = Array.from(new Set([...base.owned, ...strArr(d.owned)]));
  const scene = typeof d.scene === 'string' && owned.includes(d.scene) ? d.scene : 's_day';
  const best: Record<string, number> = {};
  if (d.best && typeof d.best === 'object') Object.entries(d.best).forEach(([k, v]) => { best[k] = Math.round(num(v, 0, 0, 3)); });
  const records = Array.isArray(d.records) ? d.records.filter((r: any) => r && typeof r === 'object' && typeof r.dest === 'string').slice(-60) : [];
  return {
    coins: Math.round(num(d.coins, 0)), xp: Math.round(num(d.xp, 0)), upgrades, owned,
    uniform: resolveUniformId(d.uniform, owned), scene, records, best,
    settings: { sfx: bool(d.settings?.sfx, true), ambient: bool(d.settings?.ambient, true), hints: bool(d.settings?.hints, true) },
    flights: Math.round(num(d.flights, records.length)), tutorialSeen: bool(d.tutorialSeen, false),
    staff: d.staff === 'm' ? 'm' : 'f',
    achievements: strArr(d.achievements),
    stats: { assisted: Math.round(num(d.stats?.assisted, 0)), stories: Math.round(num(d.stats?.stories, 0)), routes: strArr(d.stats?.routes), lostPassHelped: Math.round(num(d.stats?.lostPassHelped, 0)) },
    challenge: bool(d.challenge, false),
    ...(d.tutorial === 'done' || d.tutorial === 'skipped' ? { tutorial: d.tutorial as 'done' | 'skipped' } : {}),
    ...(d.strollerTutorial === 'done' ? { strollerTutorial: 'done' as const } : {}),
    ...(d.wheelchairTutorial === 'done' ? { wheelchairTutorial: 'done' as const } : {}),
    ...(d.fcChipHint === 'done' ? { fcChipHint: 'done' as const } : {}),
  };
}

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    return migrateSave(JSON.parse(raw));
  } catch { return defaultSave(); }
}
export function writeSave(s: Save): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...s, version: SAVE_VERSION })); return true; } catch { return false; /* 無痕模式或空間不足 */ }
}
/** 這台裝置是否已有遊戲存檔（只檢查是否存在，不讀取、不修改內容）。 */
export function hasStoredSave(): boolean {
  try { return localStorage.getItem(KEY) !== null; } catch { return false; }
}
export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
