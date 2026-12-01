# 《登機前五分鐘》V6 角色素材（V5.1 原圖鎖定版）

**交付：** 4 張 PNG、3 張 native 227×345 版、QA_REPORT.json、對照預覽。

- `pax_businesswoman_happy.png`：使用使用者提供的 V5.1 原圖放大 4 倍（908×1380），未修改設計。
- `pax_businesswoman_worried.png`、`pax_businesswoman_angry.png`：以上述同一原圖為底，只變更臉部 ROI (x=500–788, y=168–468)；臉部外變更像素數 = 0；Alpha 全圖一致。
- 三種表情的腳底、行李箱、服裝和姿勢因共用底圖而完全一致。
- `staff_male_computer.png`：235×339，與原 V5 男地勤和女地勤電腦構圖接近，穿深藍西裝；這張是參考圖新繪，**不是逐像素原人物改圖**。

**提醒：** V5.1 原始商務女性立繪本身就有不透明像素觸及畫布邊界。此版本忠實保留原圖，所以這個邊界特性也被保留；不應誤認為 V6 新增的去背錯誤。男地勤仍需 Claude 做實際遊戲內的尺寸與造型檢查。

請先在 `feature/v6-art-pilot` 做 QA，**不要直接合併 main**。
