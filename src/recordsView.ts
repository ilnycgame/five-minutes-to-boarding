// 設計檢查 #11（成就曝光、航班紀錄加最佳成績）的顯示資料：只整理存檔裡已有的數字，不改成就條件、計分或紀錄寫入。
import type { Save } from './types';
import { DESTS } from './data';
import { ACHIEVEMENTS } from './progress';

export interface RouteBest { id: string; city: string; flightNo: string; stars: number; bestScore: number | null; played: boolean; }

/**
 * 每條航線的最佳星等與最佳分數。
 * 最佳星等沿用存檔的 best（與首頁航班看板相同）；最佳分數取最近保留的航班紀錄（最多 60 筆）中同航線的最高分。
 * 紀錄裡的 dest 是城市名；舊資料若寫的是航線 id 或航班號也一併比對。
 */
export function routeBests(save: Pick<Save, 'best' | 'records'>): RouteBest[] {
  return DESTS.map((d) => {
    const mine = (save.records || []).filter((r) => r && (r.dest === d.city || r.dest === d.id || r.flightNo === d.flightNo));
    const scores = mine.map((r) => r.score).filter((s) => typeof s === 'number' && Number.isFinite(s));
    const stars = Math.max(0, Math.min(3, Math.round((save.best || {})[d.id] || 0)), ...mine.map((r) => Math.max(0, Math.min(3, Math.round(r.stars || 0)))));
    return { id: d.id, city: d.city, flightNo: d.flightNo, stars, bestScore: scores.length ? Math.max(...scores) : null, played: stars > 0 || mine.length > 0 };
  });
}

/** 成就進度：已解鎖 n／全部 N（只算目前成就清單裡的 id） */
export function achievementProgress(save: Pick<Save, 'achievements'>): { done: number; total: number } {
  const have = new Set(save.achievements || []);
  return { done: ACHIEVEMENTS.filter((a) => have.has(a.id)).length, total: ACHIEVEMENTS.length };
}
