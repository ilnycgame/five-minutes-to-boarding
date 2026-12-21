// 設計檢查 #8：任務在選航班與值勤中可見。這裡只決定「任務怎麼顯示」，不改任務內容、條件、獎勵或判定。
import { MISSIONS } from './progress';
import { TALK_MISSION_N } from './talk';

export interface MissionRow { id: string; title: string; reward: number }

/** 任務 id → 顯示用的標題與獎勵（和結算畫面同一份 MISSIONS） */
export function missionRows(ids: string[]): MissionRow[] {
  return ids.map((id) => MISSIONS.find((m) => m.id === id)).filter((m): m is typeof MISSIONS[number] => !!m)
    .map((m) => ({ id: m.id, title: m.title, reward: m.reward }));
}

/** 選航班：職級 0（地勤實習生）還沒有每班任務時的說明 */
export const NO_MISSION_TEXT = '升到「地勤服務員」後，每班會有任務可以挑戰。';

export type LiveState = 'done' | 'failed' | 'doing' | 'end';
export interface LiveMission extends MissionRow { state: LiveState; note: string }
/** 值勤中看得到的進度（只讀，不影響任務判定；最終結果仍以結算為準） */
export interface LiveStats { talkGood: number; referred: number; violations: number }

/**
 * 值勤中的任務狀態：
 * - 對話、協助登機：做到門檻就算完成（之後不會再變回未完成）
 * - 督導任務（零缺失）：出現缺失就確定無法完成
 * - 滿意度、今日故事、停止登機時沒有未處理旅客：要到結算才知道，顯示「結算時判定」
 */
export function liveMissions(ids: string[], s: LiveStats): LiveMission[] {
  return missionRows(ids).map((m) => {
    if (m.id === 'talk3') {
      const n = Math.min(s.talkGood, TALK_MISSION_N);
      return { ...m, state: s.talkGood >= TALK_MISSION_N ? 'done' : 'doing', note: `${n}/${TALK_MISSION_N} 位` };
    }
    if (m.id === 'assist2') {
      const n = Math.min(s.referred, 2);
      return { ...m, state: s.referred >= 2 ? 'done' : 'doing', note: `${n}/2 位` };
    }
    if (m.id === 'zero') return s.violations > 0 ? { ...m, state: 'failed', note: `缺失 ${s.violations} 次` } : { ...m, state: 'doing', note: '目前零缺失' };
    return { ...m, state: 'end', note: '結算時判定' };
  });
}

/** 小標籤文字：任務 已確定完成數/總數 */
export function missionBadgeText(list: LiveMission[]): string {
  return `任務 ${list.filter((m) => m.state === 'done').length}/${list.length}`;
}

/** 剛確定完成的任務（用來跳 1 秒提示）；已經提示過的不再重複 */
export function newlyDone(list: LiveMission[], announced: ReadonlySet<string>): LiveMission[] {
  return list.filter((m) => m.state === 'done' && !announced.has(m.id));
}
