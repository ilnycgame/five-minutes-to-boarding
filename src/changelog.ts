// ===== 更新紀錄（結構化資料）=====
// 新版本加在最前面。每版 2～5 項，用玩家看得懂的話描述。
// channel 為 'beta' 的紀錄只會出現在測試版；正式版不顯示，避免把尚未上線的內容寫成正式版公告。
import { APP_VERSION, CHANNEL, type Channel } from './version';

export interface ChangelogEntry {
  version: string;
  date: string;
  channel: Channel;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '6.2.0-beta.1', date: '2026-12-02', channel: 'beta',
    items: [
      '有話想說的旅客（今日故事、需要協助、看得出狀況的旅客）會顯示「旅客有話想說……」，先對話才能掃描登機證。',
      '一般旅客直接掃描登機證，不需要對話，也不會因此少拿分數。',
      '離開櫃檯再回來的旅客，不需要重複同一段對話。',
      '「好好對話」任務只在這班有足夠的旅客需要對話時才會出現。',
    ],
  },
  {
    version: '6.1.0', date: '2026-12-02', channel: 'stable',
    items: [
      '最後登機時新增「再次廣播」與資訊卡，可以幫尚未抵達登機門的旅客趕上（升到職級 1 後會遇到遲到旅客）。',
      '每班倒數依航線調整：東京 3:30、首爾與曼谷 4:00，巴黎與紐約維持 5:00。',
      '最後登機廣播提早到倒數經過六成時發布；場內提早處理完、還有旅客未抵達時，也會提早發布。',
      '最後登機時可以按「停止登機」；未抵達的旅客會列入結算，並另外顯示人數。',
      '手機可以把遊戲加入主畫面，會顯示塔台與小飛機圖示。',
    ],
  },
  {
    version: '6.1.0-beta.2', date: '2026-12-01', channel: 'beta',
    items: [
      '每班倒數依航線調整：東京 3:30、首爾與曼谷 4:00，巴黎與紐約維持 5:00。',
      '最後登機廣播提早到倒數經過六成時發布。',
      '場內旅客提早處理完、但還有旅客尚未抵達時，會提早進入最後登機，可以再次廣播聯繫。',
      '最後登機時場內已處理完畢，可以按「停止登機」，不必等到倒數結束。',
    ],
  },
  {
    version: '6.1.0-beta.1', date: '2026-12-01', channel: 'beta',
    items: [
      '最後登機時新增「再次廣播」，每班最多 2 次，可以幫助尚未抵達登機門的旅客趕上。',
      '新增「最後登機」資訊卡，分開顯示尚未抵達登機門與場內待處理的人數。',
      '停止登機時仍未抵達的旅客會列入結算，並另外顯示人數。',
      '最後一分鐘提醒會分開說明場內與尚未抵達的人數。',
    ],
  },
  {
    version: '6.0.0', date: '2026-12-01', channel: 'stable',
    items: [
      '商務女性旅客新增擔心與生氣表情。',
      '男地勤新增操作電腦動作，處理突發事件時會切換。',
      '旅客遇到尚未解決的問題或在候機區等候時，會露出擔心的表情。',
      '新增版本號與更新紀錄，可在「設定 → 更新紀錄」查看。',
    ],
  },
  {
    version: '6.0.0-beta.1', date: '2026-12-01', channel: 'beta',
    items: [
      '商務女性旅客新增擔心與生氣表情。',
      '男地勤新增操作電腦動作，處理突發事件時會切換。',
      '旅客遇到尚未解決的問題或在候機區等候時，會露出擔心的表情。',
      '新增版本資訊與更新紀錄。',
    ],
  },
  {
    version: '5.1.0', date: '2026-12-01', channel: 'stable',
    items: [
      '更換登機門後，背景的登機門告示牌會同步顯示新號碼。',
      '新加入的旅客角色邊緣更乾淨，和其他角色的比例更協調。',
    ],
  },
  {
    version: '5.0.0', date: '2026-11-30', channel: 'stable',
    items: [
      '新增 6 位旅客角色，每位都有自己的小故事與台詞。',
      '女地勤會依情況切換歡迎、掃描、操作電腦、指引動作。',
      '新增候機區，請旅客稍候時會走到旁邊等待。',
      '結算畫面清楚列出每位旅客的去向。',
      '手機橫向畫面的按鈕與文字放大，更容易點選。',
    ],
  },
];

/** 目前版本可以看到的更新紀錄：正式版只列正式版紀錄，測試版列出全部。 */
export function visibleChangelog(channel: Channel = CHANNEL, list: ChangelogEntry[] = CHANGELOG): ChangelogEntry[] {
  return channel === 'beta' ? list : list.filter((e) => e.channel === 'stable');
}

/** 目前版本的更新紀錄；找不到時為 null（不顯示公告）。 */
export function currentEntry(version: string = APP_VERSION, list: ChangelogEntry[] = CHANGELOG): ChangelogEntry | null {
  return list.find((e) => e.version === version) || null;
}
