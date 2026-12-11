/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** '1'＝QA 建置：開啟 Issue #15 固定試玩情境（?qa=noshow）。正式版不設定 */
  readonly VITE_FMB_QA?: string;
}
