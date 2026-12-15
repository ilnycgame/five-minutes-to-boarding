# Issue #32：成就提示與對話框的 React key 改用不重複的 id（分支 fix/unique-ui-ids）

測試日期：2026-12-15。分支從 main 開，已跟上 `c2c960b` 之後的最新 main（含 #33）。環境是 Linux 上的 Google Chrome（Playwright）。

## 改了什麼
- 新增 `src/uiId.ts`：`uiId(前綴)` 回傳「前綴-遞增數字」，同一個前綴每次都不同，不同前綴之間也不會撞。
- `toast.id` 改成 `uiId('toast')`，`feedback.id` 改成 `uiId('fb')`，原本都是 `Date.now()`；型別從 number 改成 string。
- 只改了 key 的產生方式，顯示時間、文字、規則、計時、機率、計分都沒動。

## 重現與結果
- **怎麼重現「同一毫秒」：** 在測試裡把 `Date.now()` 固定成同一個值，然後用計時版輪椅交接，讓地勤招呼框還在畫面上時跳出成就提示。
- **修前（main）：** 成就提示和對話框的 key 相同，React 對不上元素。成就提示在 4.5 秒內越疊越多，最多同時 45 個，而且一個都沒被移除。
- **修後：** 兩者同時正常顯示，過程中各最多 1 個，時間到都被移除。

| 項目 | 結果 |
|---|---|
| tsc／vite build／build:qa | 通過 |
| `tools/ui_id.test.ts`（新增） | ALL PASSED：連續 10000 次不重複、格式正確、同時產生的成就提示和對話框 id 互不相同 |
| `tools/ui_key_playwright.py`（新增） | 24/24（1280×720、844×390 各跑 2 次）。修前 8 項失敗 |
| 回歸 | toast_dialog 24/24（#33）、wheelchair 139/139、stroller 142/142、talk_flow 165/165；單元 10 組 ALL PASSED |

## 備註
- 同類型但這次沒改的：`scanTip`、`act`、`nudge`、`wobble`、`wcExit` 也用 `Date.now()` 當 id 或值。
  - `scanTip` 在場景裡當 key，但它的兄弟元素是旅客（key 是小數字），不會撞。
  - 其餘不是當同一層的 key 用，或只用來比對自己的計時器。
  - Issue 範圍只有 toast／feedback，所以沒動；要一併改成 `uiId` 很簡單，可以另開 Issue。
