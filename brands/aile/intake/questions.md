# CIS 手冊：需要您確認的事項

請一次回覆所有題號，例如：`1A 2B 3A 4A 5A 6A 7A 8A 9A 10A 11A 12A 13A`。
選「自訂」時請在題號後附上內容。標示 ★ 的是建議選項。

## 1. 品牌名稱與手冊資訊

來源未提供品牌的正式顯示名稱。檔名與 Design System 標題分別出現 「Aile」、「AilePro」。

- **A** ★　品牌名稱「Aile」；手冊名稱「Aile 品牌識別系統指導手冊」；版本 v1.0
- **B**　品牌名稱「AilePro」；手冊名稱「AilePro 品牌識別系統指導手冊」；版本 v1.0
- **Z**　自訂：請提供中文名稱、英文名稱、手冊名稱、版本與日期

## 2. 標誌概念（設計理念）

未收到品牌說明。手冊不會自行編寫設計理念。

- **A**　我提供設計理念文字（2–4 段即可）
- **B** ★　省略理念文字，只呈現從 Logo 量得的構成說明（圖形與字標的組成、比例）

## 3. Logo 版本

只收到 1 個 SVG。檔名為「Aile_logo_icon.svg」，內容包含 2 個圖形群組（左側圖形、右側字標）。

- **A** ★　以 Aile_logo_icon.svg 作為唯一正式標誌（橫式組合，3.09 : 1）
- **B**　A，另從同一檔案裁出「圖形標誌」（360.9 × 300，不含字標）作為第二款，用於小尺寸／App 圖示。屬衍生版本，須您核准

## 4. Logo 用色與 Design System 色票不一致

Logo 檔使用 #3F8EFC，最接近的色票是 `Color/Secondary/Secondary-500` #408EFB（ΔE 0.56，肉眼難辨，但色碼不同）。

- **A** ★　以 Design System 的 #408EFB 為標準色碼；Logo 檔保持原樣，手冊註明差異並建議日後統一
- **B**　以 Logo 檔的 #3F8EFC 為標準色碼；註明 `Color/Secondary/Secondary-500` 為介面近似色

## 5. 品牌主色

來源沒有明確標示「品牌主色」。`Primary`、`Secondary`、`brand` 這些名稱只是線索，以下依線索排序：
   - **#408EFB** `Component Tokens / Color/Secondary/Secondary-500`
     - 語意別名 `Color/bg/primary` 指向此色（主要底色／主要動作色）
     - 語意別名 `Color/text/brand` 指向此色（名稱含 brand）
     - 語意別名 `Color/border/focus` 指向此色（焦點／強調）
     - 位於 `Color/Secondary` 群組的基準階（群組名稱只作線索）
     - 與 Logo 用色 #3F8EFC 幾乎相同（ΔE 0.56，肉眼難辨）
   - **#363A3E** `Component Tokens / Color/Neutral/Neutral-900`
     - 語意別名 `Color/text/primary` 指向此色（在 text 中通常指主要層級，未必是品牌色）
   - **#6188B5** `Component Tokens / Color/Primary/Primary-500`
     - 位於 `Color/Primary` 群組的基準階（群組名稱只作線索）

- **A** ★　#408EFB（Color/Secondary/Secondary-500）
- **B**　#363A3E（Color/Neutral/Neutral-900）
- **C**　#6188B5（Color/Primary/Primary-500）
- **Z**　其他：請提供色碼

## 6. 輔助色

Design System 有完整的介面色票，但沒有指定哪些屬於品牌輔助色。建議從語意別名挑選：

- **A** ★　收錄建議的輔助色：#1B3C69（`Color/text/info` → Color/Secondary/Secondary-900）、#363A3E（`Color/bg/inverse` → Color/Neutral/Neutral-900）、#F2F3F4（`Color/bg/canvas` → Color/Neutral/Neutral-50）
- **B**　只收錄品牌主色，不列輔助色
- **Z**　自訂：列出要收錄的色票名稱或色碼

## 7. 印刷色值（CMYK／Pantone）

來源只有 HEX，沒有 CMYK 與 Pantone。

- **A** ★　省略，手冊只列 HEX 與 RGB
- **B**　收錄換算近似值（例：主色 ≈ C75 M43 Y0 K2），並標示「僅供參考，請以打樣為準」
- **Z**　我提供正式 CMYK／Pantone 色號

## 8. 可用底色與反白方式

Logo 檔只有原色版本（#3F8EFC）。來源沒有單色或反白檔。手冊以非文字對比 3:1（WCAG 2.1）判斷是否可用：
   - 白色 #FFFFFF（`Color/bg/surface`）：原色 Logo 對比 3.24:1、白色反白 1:1
   - 淺灰底 #F2F3F4（`Color/bg/canvas`）：原色 Logo 對比 2.91:1、白色反白 1.11:1
   - 品牌主色底 #408EFB（`bg/primary`）：原色 Logo 對比 1:1、白色反白 3.24:1
   - 深色底 #363A3E（`Color/bg/inverse`）：原色 Logo 對比 3.54:1、白色反白 11.47:1

- **A** ★　核准「白色反白版」：用於品牌主色底、深色底；原色版用於白色、深色底；淺灰底兩種版本都未達 3:1，列為不建議
- **B**　A ＋ 核准「深色單色版」（Logo 全部改為深色，用於無法印彩色的情境）
- **C**　只用原色版：用於白色、深色底，不製作反白或單色

## 9. 安全留白基準 X

可見圖形高度 H = 300 單位，寬度 W = 926.5。SVG 檔案幾乎無內建留白。

- **A** ★　X = H × 1/4（75 單位）：四邊至少各留 X
- **B**　X = H × 1/2（150 單位）：較寬鬆，適合正式場合
- **Z**　自訂基準（例如以某個字母或圖形高度為 X）

## 10. 最小使用尺寸

來源沒有最小尺寸。建議值以「字標仍清楚可讀」為原則推算，數位用 px、印刷用 mm，並標明量的是寬或高：
   - Aile_logo_icon.svg：數位 ≥ 80 px、印刷 ≥ 19 mm（寬度）

- **A** ★　採用建議值
- **Z**　自訂數值
- **O**　省略最小尺寸規範

## 11. 品牌指定字體

Design System 的字型屬於產品介面規範（中文：Noto Sans TC、英文：Inter、等寬：JetBrains Mono）。不確定是否也適用於品牌識別。

- **A** ★　沿用：中文 Noto Sans TC、英文 Inter，作為品牌指定字體
- **B**　只沿用中文字體，英文另行指定（請提供）
- **Z**　品牌另有指定字體（請提供名稱；若為商用字型，請附字型檔或確認可用的替代字型）
- **O**　省略字體章節

## 12. 排版層級（字級範圍）

Design System 有 9 組字級：Title / XL 24/36 600、Title / M 18/26 500、Title / S 16/24 500、Body / L 16/24 400、Title / XS 14/20 500、Body / M 14/20 400、Label / M 14/20 400、Body / S 12/18 400、Label / S 10/16 400。
   另外，字距數值（-0.02、0.01）未標單位，數值很小，推測為 em（例如 -0.02 = -2%）。需確認。

- **A** ★　收錄代表層級：Title / XL、Title / M、Title / S、Body / L、Body / M、Label / S；字距單位視為 em
- **B**　全部收錄（9 組）；字距單位視為 em
- **Z**　自訂收錄範圍或字距單位

## 13. 輔助圖形

未收到輔助圖形素材或規範。手冊不會自行設計輔助圖形。

- **A** ★　省略輔助圖形章節
- **B**　我會提供輔助圖形 SVG 與使用規則
