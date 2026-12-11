// ===== 遊戲版本資訊（唯一來源）=====
// 所有畫面都從這裡讀取版本號，不在元件裡另外寫死。
// 版本號帶有預發布標記（例如 -beta.1）就是「測試版 Beta」，否則是「正式版」。
// 合併到 main、正式上線時，只要把 APP_VERSION 改成正式版號（例如 6.0.0）並更新 RELEASE_DATE。

declare const __FMB_COMMIT__: string; // 建置時由 vite.config.ts 注入短 commit SHA

export type Channel = 'stable' | 'beta';

export const APP_VERSION = '6.4.0-beta.1';
export const RELEASE_DATE = '2026-12-10';

export const channelOf = (version: string): Channel => (version.includes('-') ? 'beta' : 'stable');
export const CHANNEL: Channel = channelOf(APP_VERSION);
export const CHANNEL_LABEL: Record<Channel, string> = { stable: '正式版', beta: '測試版 Beta' };

/** 建置時的短 commit SHA，僅供追查；開發模式或無法取得時為空字串。不取代正式版號。 */
export const COMMIT: string = typeof __FMB_COMMIT__ === 'string' ? __FMB_COMMIT__ : '';

export const VERSION_TEXT = `v${APP_VERSION}`;
