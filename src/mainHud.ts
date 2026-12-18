// 設計檢查（Iris 2026-12-16）第 3、4、9 項：主畫面資訊分層。
// 這裡只決定「畫面上顯示什麼」，不碰規則、計分或倒數；Game.tsx 照這些結果畫出頂部資訊列、橫幅與泡泡。

/** 組別開放橫幅停留時間（實際毫秒） */
export const GROUP_BANNER_MS = 1000;
/** 最後登機時地勤泡泡停留時間（實際毫秒）；細節都在廣播卡 */
export const FINAL_CALL_BUBBLE_MS = 2000;

/** 最後登機的地勤泡泡：只留一句話 */
export function finalCallLine(reason: 'time' | 'early'): string {
  return reason === 'early' ? '場內旅客已處理完畢，提早發布最後登機廣播。' : '最後登機廣播已發布。';
}

export function groupBannerText(n: number): string {
  return `第 ${n} 組開始登機`;
}

/** 頂部「目前登機」卡的文字。最後登機時只把文字換成「最後登機」，卡片樣式不變（第 4 項） */
export function groupCardText(o: { tutorialOpen?: number; finalCall: boolean; allOpen: boolean; current: number }): string {
  if (o.tutorialOpen !== undefined) return o.tutorialOpen <= 1 ? '第 1 組' : `第 1–${o.tutorialOpen} 組`;
  if (o.finalCall) return '最後登機';
  if (o.allOpen) return '全部組別';
  return o.current === 1 ? '第 1 組' : `第 1–${o.current} 組`;
}

export type HudCard = 'group' | 'timer' | 'boarded' | 'tutorial';
/**
 * 頂部資訊卡（由左到右；航班資訊另外縮成左上一行小字，不算卡片）。
 * 值勤中：目前登機（主要）、倒數（主要、最大）、已登機（次要、較小）。評分不在值勤中顯示，結算才出現。
 * 延長登機：只留「+0:12／0:30」和已登機。
 * 教學：沿用「不計時」與「第一天上班 n/5」。
 */
export function hudCards(o: { tutorial: boolean; overtime: boolean }): HudCard[] {
  if (o.tutorial) return ['group', 'boarded', 'timer', 'tutorial'];
  if (o.overtime) return ['timer', 'boarded'];
  return ['group', 'timer', 'boarded'];
}

/** 大按鈕上的步驟小字（例如「1/2」）：取代獨立的「1 掃描 → 2 確認組別」步驟列 */
export function stepTag(steps: { cur: boolean; done: boolean }[]): string | null {
  if (steps.length < 2) return null;
  let i = steps.findIndex((s) => s.cur);
  if (i < 0) i = steps.findIndex((s) => !s.done);
  if (i < 0) return null;
  return `${i + 1}/${steps.length}`;
}

/**
 * 場景中同時最多一個「需要你做事」的旅客泡泡。優先順序：
 * 櫃檯這位 → 剛被請到候機區、正在回話的旅客 → 排隊中說話的那位（例如等太久）。
 * 回傳要顯示泡泡的旅客 id（沒有則 undefined）。走向登機通道的道謝泡泡不在此限（一閃即逝、不需要處理）。
 */
export function speakerId(o: { counter?: { id: number; line?: string }; waiting: { id: number; line?: string; lineUntil?: number }[]; queueSpeaker?: number; now: number; counterOnly?: boolean }): number | undefined {
  if (o.counter?.line) return o.counter.id;
  if (o.counterOnly) return undefined;
  const w = o.waiting.find((p) => p.line && (p.lineUntil || 0) > o.now);
  if (w) return w.id;
  return o.queueSpeaker;
}

/**
 * 最後登機廣播卡（含紐約手機橫向的 calm 版）要不要顯示。
 * 設計檢查第 8 項：延長登機時已經不能再廣播（倒數已歸零）、也不能再派人找，廣播卡收起；
 * 停止登機（closing）與關門核對（gateClose）時本來就不顯示。
 */
export function showFinalCallCard(o: { finalCalled: boolean; overtime: boolean; closing: boolean; gateClose: boolean }): boolean {
  return o.finalCalled && !o.overtime && !o.closing && !o.gateClose;
}

/**
 * 輪椅待交接列平常獨立顯示在左上；廣播卡出現時併進卡片裡。
 * 延長登機時廣播卡收起，但交接輪椅仍可操作，所以改回獨立顯示，不讓按鈕跟著消失。
 */
export function showStandaloneWcRow(o: { pending: boolean; finalCalled: boolean; overtime: boolean; closing: boolean; gateClose: boolean }): boolean {
  if (!o.pending || o.closing || o.gateClose) return false;
  return !showFinalCallCard(o);
}
