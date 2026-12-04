# V6 美術原型品質檢查報告

- 檢查日期：2026-12-01
- 檢查對象：`boarding_v6_42_sprite_prototypes.zip`（42 張 PNG，含 manifest.json、README.txt）
- 基準版本：`main` 的 V5.1（`da860b2`）
- 對照圖：`qa/` 資料夾內的 5 張總覽圖（深藍棋盤底，可看出透明區域）

## 結論

**42 張全部不合格，0 張進入正式遊戲。** 本分支只把原型存放在 `original_assets/v6_prototypes/` 供審查，**沒有修改** `src/`、`src/assets/`、`src/art.ts` 或任何遊戲程式。V5.1 的遊戲內容與 `docs/index.html` 完全不變。

## 共通問題（影響全部或大部分素材）

| # | 問題 | 影響 |
|---|---|---|
| 1 | **旅客圖只有頭部或胸像，沒有全身**（105～135px 高）。遊戲中的旅客是全身立繪，會排隊、走動、登機，表情差分必須是同一張全身圖「只換臉」 | 39 張旅客表情都無法替換遊戲中的旅客圖 |
| 2 | **自動去背時把頭髮、帽子一起刪除**，許多角色看起來像沒有頭髮，或臉缺一角 | 3 張男地勤、約 25 張旅客 |
| 3 | **表情與檔名不符**：多張 angry、worried 實際是笑臉或眨眼 | 約 12 張 |
| 4 | **角色設計和遊戲中現有角色不是同一人**（髮型、服裝、配件不同），即使換臉也會變成另一個人 | 多數角色 |
| 5 | **解析度不足**：旅客約 110×130px；遊戲現有的 V5 角色約 220×345px。放大不會增加細節 | 39 張旅客 |
| 6 | 角色清單與遊戲不一致：學生（男女）、外國旅客（女）、年長旅客（男）、行李較多旅客，目前遊戲中**沒有對應的全身角色** | 需要先有全身圖，才能有表情差分 |

## 男地勤動作（3 張）

| 檔案 | 結果 | 問題 |
|---|---|---|
| staff_male_computer.png | 不合格 | 頭髮被去背刪除；只有上半身；與 V5 男地勤（`src/assets/v5/staff_male_welcome.png`）髮型不一致 |
| staff_male_guide.png | 不合格 | 頭髮被刪除（見 `qa/compare_…png`）；黃色光芒特效黏在輪廓上；只有上半身 |
| staff_male_scan.png | 不合格 | 頭髮與右肩被刪除；只有上半身 |

## 旅客表情（39 張）

| 角色 | happy | worried | angry |
|---|---|---|---|
| business_male | 頭髮缺損 | 可作臉部參考（但表情偏微笑，不像擔心） | 表情不像生氣（偏得意笑） |
| business_female | 右側頭髮被裁 | 可作臉部參考 | 可作臉部參考 |
| tourist_male | 帽子消失、臉右側缺損 | 可作臉部參考 | 帽子消失，和另兩張不一致 |
| tourist_female | 臉完全缺失，只剩帽子與頭髮 | 頭髮缺損 | 可作臉部參考 |
| parent_child | 只有大人、頭髮缺損，**孩子不見** | 眨眼微笑，不是擔心 | 眨眼微笑，不是生氣；孩子不見 |
| senior_female | 頭髮被刪除 | 與 happy 幾乎相同 | 表情不像生氣 |
| senior_male | 頭頂缺損 | 笑臉，不是擔心 | 笑臉，不是生氣 |
| student_female | 部分頭髮缺損 | 頭髮被刪除 | 頭髮被刪除 |
| student_male | 頭髮被刪除 | 頭髮被刪除 | 大笑瞇眼，不是生氣 |
| foreign_male | 頭髮被刪除、臉被裁 | 笑臉，不是擔心 | 笑臉，不是生氣 |
| foreign_female | **破圖**（只剩臉的一部分） | **破圖**（只剩頭髮碎片） | **破圖** |
| accessibility | **破圖**（只剩輪椅碎片） | **破圖** | **破圖** |
| heavy_luggage | **破圖** | 大笑，不是擔心；頭髮缺損 | 大笑，不是生氣 |

「可作臉部參考」：臉部表情可以給美術當重繪參考，但仍只有頭部、解析度不足，不能直接進遊戲。

## 重新製作需求（合格標準）

1. **獨立繪製或匯出**，不要從總覽圖自動裁切；透明背景 PNG，四周留 8px 以上透明邊，沒有白邊、沒有被刪除的頭髮或配件。
2. **男地勤 3 張**：與 `src/assets/v5/staff_male_welcome.png` 同一位角色（同髮型、制服、比例），**全身**，高約 340px 以上，腳底對齊畫布底部。
   - `staff_male_computer`（可含櫃檯與筆電，比照 `v5/staff_female_computer.png`）
   - `staff_male_guide`（不要加光芒特效，或特效分成獨立圖層）
   - `staff_male_scan`
3. **旅客表情**：每張都必須是**遊戲中現有那張全身立繪的同一姿勢，只換臉**（同畫布尺寸、同位置），高約 340px 以上。優先製作遊戲中已有的 13 個角色：

| 遊戲角色（現有全身圖） | 需要的檔名 |
|---|---|
| src/assets/pax_business.png（商務男） | pax_business_{happy,worried,angry} |
| src/assets/v5/pax_businesswoman.png（商務女） | pax_businesswoman_{…} |
| src/assets/pax_vacation.png（度假女，草帽墨鏡） | pax_vacation_{…} |
| src/assets/v5/pax_tourist.png（觀光男） | pax_tourist_{…} |
| src/assets/pax_family.png（母子） | pax_family_{…} |
| src/assets/v5/pax_parent_child.png（母女，孩子也要入鏡） | pax_parent_child_{…} |
| src/assets/pax_rush.png、v5/pax_late.png（趕時間男） | pax_rush_{…}、pax_late_{…} |
| src/assets/pax_special.png（輪椅阿嬤＋孫子） | pax_special_{…} |
| src/assets/v5/pax_accessibility.png（輪椅阿公＋陪同人員） | pax_accessibility_{…} |
| src/assets/v5/pax_senior.png（步行阿嬤） | pax_senior_{…} |
| src/assets/pax_foreign.png（外籍男，金髮） | pax_foreign_{…} |
| src/assets/pax_lost.png（自由行男） | pax_lost_{…} |

4. 新角色（學生男女、外國女、年長男、行李較多男）需要**先有一般全身圖**，再做表情差分，之後才能加入遊戲。
5. 表情要明確可辨：happy＝笑；worried＝皺眉、嘴角下垂或冒汗；angry＝眉毛下壓、嘴角向下或噘嘴。

## 合格後的整合規劃（尚未實作）

- 素材放在 `src/assets/v6/`，由 `src/art.ts` 以 `v6_` 前綴匯入，不覆蓋 V5.1 既有圖片。
- `src/art/Sprites.tsx`：男地勤的 `POSE_ART.m` 改指向 computer／guide／scan。
- `src/personas.ts`：每個人物設定新增 `faces?: { happy, worried, angry }`；沒有表情素材的角色維持現有圖片。
- `src/screens/Game.tsx`：依旅客狀態選圖。
  - happy：處理正確、完成登機、對話選擇合適回應。
  - worried：等候中、證件或掃描異常、需要協助、耐心偏低。
  - angry：處理不當（不佳或違規選項）、耐心耗盡。
  - 一般正常登機流程不會出現生氣。現有的頭頂情緒符號保留。
- 驗收：TypeScript、建置、`tools/` 內全部自動測試，以及電腦與 5 種手機尺寸截圖。
