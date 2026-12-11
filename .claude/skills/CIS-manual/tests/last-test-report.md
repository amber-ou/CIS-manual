# CIS-manual 測試結果

輸出：（暫存資料夾）

| 測試 | 項目 | 結果 | 說明 |
| --- | --- | --- | --- |
| T1 | bg/primary → Secondary-500 | 通過 | Component Tokens / Color/Secondary/Secondary-500 = #408EFB |
| T1 | text/brand → Secondary-500 | 通過 | Component Tokens / Color/Secondary/Secondary-500 = #408EFB |
| T1 | 品牌主色未自動決定（需使用者確認） | 通過 |  |
| T1 | 候選色第一名為 #408EFB 並附理由 | 通過 | #408EFB、#363A3E、#6188B5 |
| T1 | 保留來源名稱（Component Tokens / Color/Secondary/Secondary-500） | 通過 |  |
| T1 | 字型模式（中文／英文／程式碼）皆解析 | 通過 | 中文=Noto Sans TC、英文=Inter、等寬=JetBrains Mono |
| T1 | 字級階層 9 組 | 通過 |  |
| T1 | 透明度解析（Blue Gray-30%） | 通過 |  |
| T2 | intake 產出報告與問題 | 通過 | 已輸出：（暫存資料夾）/T2-single/intake/report.md、questions.md（13 題）、analysis.json、brand.config.draft.json |
| T2 | 問題含品牌主色確認 | 通過 |  |
| T2 | 問題含 Logo 色與色票差異（#3F8EFC vs #408EFB） | 通過 |  |
| T2 | 單一 Logo 問題：以唯一檔為正式標誌，衍生版本需核准 | 通過 |  |
| T2 | 每題附建議值或省略選項 | 通過 |  |
| T2 | 草稿設定未確認前不可建置（status=draft） | 通過 |  |
| T2 | 以草稿建置會被拒絕 | 通過 | 設定檔 status 為「draft」。所有問題確認後請改為 "approved" 再產生手冊。 |
| T2 | 建置 HTML | 通過 | 已產生 13 頁：（暫存資料夾）/T2-single/manual/index.html |
| T2 | 匯出 PDF 與版面檢查（無溢出、字型載入、Logo 長寬比） | 通過 | Logo 長寬比檢查：25 處，0 處不符 / 版面檢查通過：無溢出、字型已載入、Logo 比例正確 |
| T2 | PDF 驗證（A4 橫式、字型嵌入、可選取繁中、向量圖形） | 通過 | 嵌入字型：Inter-Medium（Type0）、Inter-Regular（Type0）、Inter-SemiBold（Type0）、NotoSansTCThin-Medium（Type0）、NotoSansTCThin-Regular（Type0）、NotoSansTCThin-SemiBold（Type0） / 點陣影像：0（0 表示 Logo 與圖例皆為向量） / 可抽出的中文字數：1997 |
| T2 | 只收錄 1 款標誌 | 通過 |  |
| T2 | 原始 SVG 原樣保留 | 通過 |  |
| T3 | intake 產出報告與問題 | 通過 | 已輸出：（暫存資料夾）/T3-multi/intake/report.md、questions.md（12 題）、analysis.json、brand.config.draft.json |
| T3 | 多款 Logo：逐一列出並詢問用途 | 通過 | TEST-logo-horizontal.svg=橫式組合，4.2 : 1；TEST-logo-vertical.svg=直式組合，1.32 : 1；TEST-logo-mark.svg=單一圖形，1 : 1 |
| T3 | 辨識橫式組合 | 通過 |  |
| T3 | 辨識直式組合（寬大於高仍判為直式） | 通過 |  |
| T3 | 區分檔案留白（橫式含 20 單位留白） | 通過 |  |
| T3 | JSON 兩層別名解析（text/brand → bg/primary → teal/700） | 通過 | semantic/bg/primary → color/teal/700 |
| T3 | 建置 HTML | 通過 | 已產生 17 頁：（暫存資料夾）/T3-multi/manual/index.html |
| T3 | 匯出 PDF 與版面檢查（無溢出、字型載入、Logo 長寬比） | 通過 | Logo 長寬比檢查：44 處，0 處不符 / 版面檢查通過：無溢出、字型已載入、Logo 比例正確 |
| T3 | PDF 驗證（A4 橫式、字型嵌入、可選取繁中、向量圖形） | 通過 | 嵌入字型：Inter-Medium（Type0）、Inter-Regular（Type0）、Inter-SemiBold（Type0）、NotoSansTCThin-Medium（Type0）、NotoSansTCThin-Regular（Type0）、NotoSansTCThin-SemiBold（Type0） / 點陣影像：0（0 表示 Logo 與圖例皆為向量） / 可抽出的中文字數：2568 |
| T3 | 收錄 3 款標誌 | 通過 |  |
| T3 | 每款各有比例與安全留白頁 | 通過 |  |
| T4 | 建置 HTML | 通過 | 已產生 15 頁：（暫存資料夾）/T4-derived/manual/index.html |
| T4 | 匯出 PDF 與版面檢查（無溢出、字型載入、Logo 長寬比） | 通過 | Logo 長寬比檢查：31 處，0 處不符 / 版面檢查通過：無溢出、字型已載入、Logo 比例正確 |
| T4 | PDF 驗證（A4 橫式、字型嵌入、可選取繁中、向量圖形） | 通過 | 嵌入字型：Inter-Medium（Type0）、Inter-Regular（Type0）、Inter-SemiBold（Type0）、NotoSansTCThin-Medium（Type0）、NotoSansTCThin-Regular（Type0）、NotoSansTCThin-SemiBold（Type0） / 點陣影像：0（0 表示 Logo 與圖例皆為向量） / 可抽出的中文字數：2470 |
| T4 | 產生衍生檔（僅裁切 viewBox） | 通過 | viewBox="0 0 360.942 300" |
| T4 | 原始 SVG 原樣保留 | 通過 |  |

共 36 項，通過 36 項，失敗 0 項。
