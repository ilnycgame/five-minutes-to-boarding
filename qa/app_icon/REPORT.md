# 手機主畫面圖示 測試報告（Issue #6）— 安裝架構完成，美術待定稿

- 分支：`feature/app-icon`（從 `main` `23c9b67` 建立）
- 測試對象：本報告所在的提交
- 測試日期：2026-12-01
- **狀態：** manifest、head 連結、發布腳本、轉檔與檢查工具已完成並測試通過。**圖示美術尚未提供**，由 ChatGPT 製作、使用者確認後才整合，所以本 PR 不含任何圖示檔，Issue #6 的美術驗收尚未完成。

## 已完成

| 項目 | 內容 |
|---|---|
| `public/manifest.webmanifest` | `name`／`short_name`「登機前五分鐘」、`start_url`／`scope` `./`、`display: standalone`、`background_color`／`theme_color` `#A8D8EA`、icons：192、512、maskable 512 |
| `index.html` | `apple-touch-icon`、`icon`、`manifest` 連結（相對路徑 `./`）與 `apple-mobile-web-app-title`；保留 viewport、字體、theme-color、iOS meta |
| 發布流程 | `npm run build:release`＝`vite build`＋`tools/publish_docs.mjs`：`index.html`、manifest、4 個圖示一起複製到 `docs/`；缺少圖示時中止，避免正式網站只更新一半 |
| `tools/make_app_icons.py` | 由 1024 主圖產生 180／192／512／maskable 512；透明處用背景色填滿；拒絕小於 1024 的主圖；可指定專用 maskable 主圖；產生預覽圖（66%／80% 安全區、iOS 圓角、Android 圓形與方圓、64／48 px、淺色與深色桌布） |
| `tools/check_app_icon.py` | manifest 欄位與相對路徑、head 連結、圖示尺寸、PNG、背景完全不透明 |
| `original_assets/app_icon/README.md` | 給 ChatGPT 的交付規格（檔名、尺寸、安全區、流程） |

## 測試結果

| 測試 | 結果 |
|---|---|
| TypeScript 型別／建置 | 0 錯誤／成功；建置後 `dist/` 含 `manifest.webmanifest`，head 連結維持相對路徑 |
| 靜態檢查 `check_app_icon.py`（`public` 與 `dist`） | 14／14；4 個圖示列為「待美術」 |
| 工具自我測試 `app_icon_pipeline_test.py` | 13／13（用暫存的測試幾何圖形驗證轉檔、錯誤偵測與發布腳本） |
| GitHub Pages 子路徑模擬 `app_icon_playwright.py`（尚無圖示） | 13／13；圖示 URL 目前為 404（待美術） |
| GitHub Pages 子路徑模擬（放入暫存測試圖示） | 14／14；manifest 與 4 個圖示 URL 都回 200 |
| 事件規則／表情切換／版本與公告 | 全部通過 |
| QA 檢查清單／邏輯回歸 10 班／登機門標示 | 29／29、10／10、2／2 |
| 手機頁面 5 種尺寸 | 小按鈕 0（與 v6.0.0 相同） |

### 子路徑模擬的內容

在本機用 http 伺服器把建置結果放在 `/five-minutes-to-boarding/` 下，用 Chrome 內建的 `Page.getAppManifest` 解析：
- manifest 位於子路徑下、解析沒有錯誤、回應 200（`application/manifest+json`）。
- `start_url`、`scope` 都解析為 `/five-minutes-to-boarding/`，不會導向網站根目錄。
- head 的 3 個連結都解析到子路徑下。
- Chrome 可安裝性檢查（只供參考）：
  - 沒有圖示時為 `no-acceptable-icon`，符合預期。
  - 放入測試圖示後只剩 `in-incognito`，這是測試用無痕環境造成的。
- 844×390、568×320 開啟遊戲：更新公告、開始航班、倒數都正常，沒有程式錯誤。
- 以單一檔案開啟（等同 Claude 預覽頁）：讀不到外部圖示也不影響遊戲，沒有程式錯誤。

## 截圖與預覽

- `desktop_home_subpath.jpg`：子路徑下的首頁
- `mobile_844x390_game_subpath.jpg`、`mobile_568x320_game_subpath.jpg`：子路徑下的遊戲畫面
- `tool_preview_sheet_TEST_SHAPES_not_art.jpg`：**預覽圖版面範例**，用測試幾何圖形產生，**不是美術稿**。美術定稿後會用同一版面給使用者確認。

## 尚未完成／尚未驗證

- **圖示美術：** 等 ChatGPT 製作並經使用者確認。之後要做的事：
  1. 執行 `make_app_icons.py`。
  2. 附上 48／64 px 縮圖比較。
  3. 以 `check_app_icon.py --require-icons` 檢查。
  4. 更新本 PR。
- **iPhone Safari「加入主畫面」、Android Chrome「安裝／加入主畫面」實機驗證：** 需要部署到 GitHub Pages 後才能完整驗證，目前列為待驗。
- **V6 預覽頁：** Claude 預覽頁是單一檔案，不能附帶外部 manifest 與圖示，所以本 PR 無法在預覽頁驗證主畫面圖示；遊戲畫面本身沒有變化。
- **離線支援：** 沒有加入 Service Worker，不支援離線遊玩，也不保證 Android 一定顯示「安裝」按鈕。
