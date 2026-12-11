---
name: CIS-manual
description: 由 Logo SVG 與 Design System（Markdown 或 JSON）產生可交付的繁體中文 CIS 品牌識別手冊「基本系統」，輸出 A4 橫式 PDF 與可編輯的 HTML／CSS／SVG 原始檔。當使用者提供 Logo SVG 與 Design System／色票／Figma 匯出檔，並要求製作 CIS 手冊、品牌識別手冊、VI 手冊、品牌規範、Logo 使用規範、brand guidelines 時使用。流程會先解析素材，再一次問齊所有需由品牌方決定的事項，確認後才生成手冊。
---

# CIS-manual：品牌識別手冊（基本系統）

設計師提供 Logo SVG 和 Design System，回答一輪集中問題後，產生可交付的繁體中文 CIS 手冊。
範圍只到「基本系統」：品牌識別元素的規則與示意圖。不含事務用品、應用系統。

## 觸發條件

- 使用者要製作 CIS／VI／品牌識別手冊、品牌規範、Logo 使用規範，並提供（或即將提供）Logo SVG 與 Design System。
- 使用者要更新既有的手冊（修改 `brands/<品牌>/brand.config.json` 後重新建置）。

## 輸入

| 項目 | 必要 | 說明 |
| --- | --- | --- |
| Logo SVG | 必要，一個以上 | 只有一個也可以。多個時須確認各自用途。 |
| Design System | 必要 | Markdown（含 Figma 匯出的表格、別名、字型模式、字級）或 JSON（W3C Design Tokens、Tokens Studio、巢狀物件）。 |
| 品牌說明、輔助圖形、參考手冊 | 選填 | 沒有也能透過問題完成。參考手冊只借用結構與標註方法，不借用其色彩、字體與風格。 |

## 工作資料夾

每個品牌一個資料夾（相對於專案根目錄）：

```
brands/<品牌代號>/
  input/                  使用者提供的原始素材（原樣保留）
  intake/                 解析報告與問題（intake.cjs 產出）
  brand.config.json       使用者確認後的設定（status 必須為 "approved"）
  manual/                 交付物：index.html、manual.css、assets/、fonts/、PDF
```

以下 `$SKILL` 代表本 Skill 資料夾（`.claude/skills/CIS-manual`）。

## 決策流程

### 步驟 1：先解析，不要先問

```bash
node $SKILL/scripts/intake.cjs --logo brands/<b>/input/logo.svg [--logo 其他.svg] --ds "brands/<b>/input/<ds>.md" [--brief 品牌說明.md] --out brands/<b>/intake
```

讀 `intake/report.md`。它把資訊分成三類：

1. **來源已提供**：色票、透明度、語意別名的完整對應鏈（例如 `bg/primary → Component Tokens / Color/Secondary/Secondary-500 = #408EFB`）、字型模式、字級。
2. **可從素材量測**：SVG 的 viewBox、可見圖形邊界（幾何量測，並以點陣交叉驗證）、檔案留白、長寬比、圖形與字標的分群與間距、用色。
3. **需由品牌方決定**：對應 `intake/questions.md` 的題目。

解析原則（腳本已實作，判讀報告時遵守）：

- 量測一律以**可見圖形邊界**為準，原始 SVG 不修改。檔案留白與品牌規定的安全留白分開處理。
- `Primary`、`Secondary`、`brand` 這些名稱**只是線索**。腳本列出候選色與理由，`brandPrimary.decided` 永遠是 `false`，必須由使用者確認。
- Logo 用色與色票接近但不相同（ΔE 小於 5）時，一定要問以哪個色碼為準。

### 步驟 2：一次問齊

把 `intake/questions.md` 的內容整理成**一則訊息**給使用者。每題都附建議選項（★）或「省略」，讓使用者用一行回覆，例如 `1A 2B 3A …`。

- 只問未定或有衝突的事項。來源已明確提供的資訊不再問。
- 可能出現的題目：品牌名稱與手冊資訊、設計理念、Logo 版本與用途、Logo 色與色票不一致、品牌主色、輔助色、CMYK／Pantone、可用底色與反白方式、安全留白基準、最小尺寸、品牌字體是否沿用介面字型、字級範圍、輔助圖形。
- 題目數量依實際缺漏而定。不要追加 questions.md 以外的問題，除非使用者的素材有腳本未涵蓋的矛盾。
- **使用者回覆前，不要產生正式手冊。**

### 步驟 3：寫入確認後的設定

依回覆，以 `intake/brand.config.draft.json` 為底，寫成 `brands/<b>/brand.config.json`。欄位說明見 [references/config-schema.md](references/config-schema.md)。

- 只寫入使用者核准的內容。選「省略」的項目設為 `null` 或空陣列，對應章節就不會產生。
- 以下項目沒有來源也沒有使用者核准時，**不得收錄**：CMYK、Pantone、反白版、單色版、衍生的 Logo 版本、設計理念文字、輔助圖形。
- 建議數值（安全留白、最小尺寸）經使用者確認後才寫入。
- 全部確認後把 `status` 設為 `"approved"`。草稿狀態會被建置腳本拒絕。

### 步驟 4：建置與匯出

```bash
node $SKILL/scripts/build-manual.cjs --config brands/<b>/brand.config.json --out brands/<b>/manual
node $SKILL/scripts/export-pdf.cjs brands/<b>/manual/index.html --pdf brands/<b>/manual/<品牌>_CIS_Manual.pdf --png-dir brands/<b>/previews
python3 $SKILL/scripts/verify_pdf.py brands/<b>/manual/<品牌>_CIS_Manual.pdf --expect-text 安全留白 --expect-text 錯誤使用
```

- `export-pdf.cjs` 會在匯出前檢查：字型已載入、每頁沒有溢出、每個正式 Logo 的長寬比與原檔一致（錯誤示範除外）。任何一項失敗就以非零代碼結束。
- `verify_pdf.py` 檢查 A4 橫式、字型皆已嵌入（且不是 Type 3）、可抽出繁體中文、沒有點陣影像（Logo 與圖例保持向量）。
- 打開 `previews/*.png` 實際看過每一頁，再交付。

### 步驟 5：交付

回報：建立的檔案、手冊頁數與章節、PDF 匯出指令、驗證結果，以及所有「依使用者決定省略」的項目。

## 手冊章節（依核准內容自動增減）

| 章節 | 內容 | 出現條件 |
| --- | --- | --- |
| 封面、目錄 | 品牌名稱、手冊名稱、版本、日期；章節與頁碼 | 一定 |
| 標誌概念 | 使用者提供的理念；未提供時只寫量測到的構成，不自行撰寫理念 | 一定 |
| 標誌型態與組合 | 每款核准的標誌：名稱、使用情境、檔案、比例 | 一定 |
| 標誌比例 | 原始 SVG 加上導引線、尺寸箭頭；以 H 為單位標註 | 每款一頁 |
| 安全留白 | X 的定義、四邊留白區、X 方塊、H 參照 | `clearSpace` 不為 null |
| 最小使用尺寸 | 印刷（mm，實際尺寸）與數位（px），標明量寬或量高 | `minSize` 有值 |
| 色彩計畫 | 主色、輔助色、HEX／RGB／（核准的）CMYK、Pantone、來源 Token 與別名、來源色階 | 一定 |
| 標誌色彩與背景應用 | 底色 × 核准版本的矩陣，以 3:1 對比判定可用與否 | `backgrounds` 有值 |
| 品牌指定字體 | 中英文字體與字重示範、排版層級表與示意 | `typography` 不為 null |
| 輔助圖形 | 構成、裁切、配色 | 有來源素材或核准規範 |
| 標誌錯誤使用 | 正確與錯誤並排，錯誤以紅框、斜線與「錯誤」標籤標示 | 一定 |
| 附錄：檔案與來源 | 交付檔案與來源素材 | 一定 |

每頁標題右側寫明「適用版本」與「適用情境」，頁尾有說明與圖例。圖解細節見 [references/chapter-spec.md](references/chapter-spec.md)。

## 輸出

- `manual/index.html`：所有頁面。Logo 以 `<symbol>` 引用原始 SVG 的內容，標註都是可編輯的 SVG 與文字，不是整頁圖片。
- `manual/manual.css`：版面樣式（跨品牌共用）。品牌色與字型在 `index.html` 的 `:root` 變數中。
- `manual/assets/logos/`：原始 SVG（逐位元組不變）＋核准的衍生檔。
- `manual/fonts/`：開源字型（Fontsource，woff2，靜態字重）與授權檔，離線也能正確顯示。
- `manual/<品牌>_CIS_Manual.pdf`：從同一份 HTML 匯出。

## 環境需求

- Node.js 18 以上、Playwright（Chromium）。若 `require('playwright')` 失敗，在 `$SKILL` 執行 `npm install && npx playwright install chromium`。
- Python 3 與 `pypdf`（`pip install pypdf`）。有 poppler 的 `pdftotext` 時會用它抽取文字。
- 第一次建置需要連線到 npm registry 下載字型，之後使用快取（`~/.cache/cis-manual/fonts`）。
- 商用字型（Fontsource 沒有的字型）會出現警告。請使用者提供字型檔，或在問題中確認替代字型。

## 測試

```bash
node $SKILL/tests/run-tests.cjs [--aile-dir brands/aile/input]
```

驗證 AilePro 別名解析、「只有一款 Logo」與「多款核准 Logo」兩條完整流程，以及衍生版本的原檔保護。測試用素材與答案都標示為 TEST。
