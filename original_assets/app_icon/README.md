# 手機主畫面圖示：美術交付規格（Issue #6）

**美術方向以 Issue #6「已確認的美術方向」為準：Q 版機場塔台＋小飛機，韓系可愛插畫風。**
本文件只說明交付檔案與技術條件，方便 Claude 直接整合。

## 目前採用的美術（2026-12-01）

| 檔案 | 說明 |
|---|---|
| `source_chatgpt_1254.png` | ChatGPT 交付、使用者指定的唯一主方案原檔（1254×1254），保持原樣 |
| `icon_master_1024.png` | 由原檔整理的 1024 主圖：原檔四角已預先裁成圓角並填黑，因此四邊各裁 56px 去除黑角，再縮放到 1024；**沒有重畫或修改主視覺** |
| `icon_maskable_master_1024.png` | 由主圖產生的 maskable 版：主圖縮到 64% 置中，外圍以邊緣天空色延伸並羽化接縫，塔台與飛機輪廓全部落在中央 80% 圓形內 |

重現指令：

```bash
python3 -I tools/prepare_icon_master.py --src original_assets/app_icon/source_chatgpt_1254.png --crop 56 --out original_assets/app_icon/icon_master_1024.png
python3 -I tools/make_app_icons.py --master original_assets/app_icon/icon_master_1024.png --maskable-scale 0.64 \
  --write-maskable-master original_assets/app_icon/icon_maskable_master_1024.png --out public --preview qa/app_icon/icon_preview.png --bg "#76C4FC"
```

## 流程

1. ChatGPT 製作主視覺，交付下方檔案。
2. 使用者目視確認：看 1024 主圖，以及 64／48 px 縮圖。
3. 確認後，Claude 執行 `tools/make_app_icons.py` 產生各尺寸，以 `tools/check_app_icon.py` 檢查，並在 PR 附上預覽圖。
4. ChatGPT 審查 PR，使用者同意後才發布。

Claude **不重畫、不修改主視覺**，只做縮放、平鋪背景與 maskable 構圖處理。

## 要交付的檔案（放在本資料夾）

| 檔案 | 規格 | 必要 |
|---|---|---|
| `icon_master_1024.png` | 1024×1024 正方形 PNG，sRGB，**背景不透明**（淺藍天空 `#A8D8EA` 系），**不要自行加圓角、黑角或外框**（工具會偵測四角深色像素並拒絕） | 必要 |
| `icon_maskable_master_1024.png` | 同一主視覺的 maskable 版：塔台與飛機縮小、集中在中央 **80% 圓形安全區**內，四周用天空背景延伸 | 強烈建議 |

- 沒有 maskable 主圖時，工具會把主圖縮到 80% 置中、邊緣用背景色延伸，但這只是暫代做法，需要目視確認。
- 不要交 180／192／512 的小圖，由工具從 1024 主圖縮小，避免各尺寸構圖不一致。
- 工具會拒絕小於 1024 的主圖，不會放大小圖。

## 技術條件（工具會自動檢查）

- **背景完全不透明：** 有透明處時，工具會用 `#A8D8EA` 填滿並提示。
- **重要物件在安全區內：**
  - 主圖：塔台與飛機的主要輪廓在中央直徑 66% 圓形內。
  - maskable：主要輪廓在 80% 圓形內。
- **縮圖辨識：** 48×48 時仍能分辨塔台與飛機（預覽圖會模擬 iOS 圓角、Android 圓形與方圓遮罩，以及淺色、深色桌布）。
- **不放文字：** 不放遊戲名稱、版本號或 Beta 字樣（主畫面名稱由網頁設定為「登機前五分鐘」）。

## 產出（由 Claude 執行，放在 `public/`，發布時一起複製到 `docs/`）

| 檔案 | 尺寸 | 用途 |
|---|---|---|
| `apple-touch-icon.png` | 180×180 | iPhone「加入主畫面」 |
| `icon-192.png` | 192×192 | Android、網頁圖示 |
| `icon-512.png` | 512×512 | Android 安裝 |
| `icon-maskable-512.png` | 512×512 | Android 自適應圖示（maskable） |

指令：

```bash
python3 -I tools/make_app_icons.py --master original_assets/app_icon/icon_master_1024.png \
  --maskable-master original_assets/app_icon/icon_maskable_master_1024.png \
  --out public --preview qa/app_icon/preview.png
python3 -I tools/check_app_icon.py public --index index.html --require-icons
```
