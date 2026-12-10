# 《登機前五分鐘》V6.4｜娃娃車素材包
對應 [GitHub Issue #13](https://github.com/ilnycgame/five-minutes-to-boarding/issues/13)。給 Claude Code：解壓後先讀 `CLAUDE_PROMPT.md`，圖檔對照見 `manifest.json`。

| 遊戲用透明 PNG | 尺寸 | 用途 |
| --- | --- | --- |
| `sprites/stroller_empty.png` | 512 × 548 | 空車；待貼標／貼好標／套袋底圖 |
| `sprites/stroller_bag_tag.png` | 224 × 224 | 獨立行李條；從把手掛點移到袋口掛點 |
| `sprites/stroller_bagged.png` | 512 × 548 | 同車包好的大袋；套袋進度與交接共用 |
| `sprites/stroller_ramp_staff.png` | 464 × 804 | 機邊同事；右方朝左接車 |
| `sprites/stroller_family.png` | 524 × 804 | 抱幼童的旅客；在原登機門等待／退場 |

- `source/`：五張未裁切原圖。實作載入 `sprites/` 即可。
- `preview/`：手機橫向三步驟樣張、寬畫布對照，以及三步驟總覽。只是靜態圖，未接遊戲、也未做 iPhone 實機驗收。
- 包裝中不用再產一張圖：固定同一車身盒，用進度同步裁切底層車身及上層袋子，滿格後只留下袋子。標籤疊圖不要變成兩張。若兩圖局部輪廓不符，可用 2–4px 柔邊做過渡，不要直接把整台車移位。
- 登機門背景、原掃描介面、既有圖示維持原檔。橫向版型、按鈕、進度條、動畫和台詞由程式完成，不會在素材圖中出現。
- 素材已做 PNG 格式、尺寸、透明留白、可見主體與共用底線檢查。功能、實際疊層及觸控仍以 Draft PR 測試與 Iris 實機驗收為準。
