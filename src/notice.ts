// ===== 更新公告：何時顯示 =====
// 策略（記錄於 PR 與 README）：
// 1. 已讀版號存在 localStorage，正式版與測試版分開存放，互不干擾。
// 2. 老玩家（已有存檔，且玩過至少一班或看過新手教學）第一次開啟新版本時，在首頁顯示公告；關閉後記為已讀。
// 3. 首次造訪的新玩家不彈公告，以免干擾新手教學；直接把目前版本記為已讀，之後的新版本才會顯示。
// 4. 同一版本已讀就不再彈出；隨時可從「設定 → 更新紀錄」再次查看。
// 5. 只「讀取」遊戲存檔（fmb_save_v1）來判斷是否為老玩家；公告功能不會寫入、刪除或重置存檔。
//    已讀紀錄只寫在下方兩個專用 key。
// 6. localStorage 依網址（origin）分開：正式版網址與預覽網址的存檔、已讀紀錄各自獨立，不會同步。
import type { Save } from './types';
import type { Channel } from './version';

export const SEEN_KEY: Record<Channel, string> = {
  stable: 'fmb_seen_notice_stable',
  beta: 'fmb_seen_notice_beta',
};

export type NoticeDecision = 'show' | 'mark' | 'none';

export function isReturningPlayer(hadSave: boolean, save: Pick<Save, 'flights' | 'tutorialSeen'>): boolean {
  return hadSave && (save.flights > 0 || save.tutorialSeen);
}

/**
 * show：顯示公告（關閉後才記為已讀）
 * mark：不顯示，直接記為已讀（新玩家）
 * none：不做任何事（已讀；或這個版本還沒有更新紀錄——不記為已讀，之後補上紀錄時老玩家仍會看到）
 */
export function decideNotice(o: {
  hadSave: boolean;
  save: Pick<Save, 'flights' | 'tutorialSeen'>;
  seen: string | null;
  version: string;
  hasEntry: boolean;
}): NoticeDecision {
  if (o.seen === o.version) return 'none';
  if (!isReturningPlayer(o.hadSave, o.save)) return 'mark';
  return o.hasEntry ? 'show' : 'none';
}

export function readSeen(channel: Channel): string | null {
  try { return localStorage.getItem(SEEN_KEY[channel]); } catch { return null; }
}
export function writeSeen(channel: Channel, version: string): void {
  try { localStorage.setItem(SEEN_KEY[channel], version); } catch { /* 無痕模式或空間不足 */ }
}
