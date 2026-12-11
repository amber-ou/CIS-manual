# 素材解析報告

## 一、來源已提供

- Design System：`AilePro Library(1).md`（markdown），122 筆 token、39 個色票、26 個語意別名、9 組字級。
- Logo：`Aile_logo_icon.svg`，viewBox 0 0 927 300，用色 #3F8EFC。
- 語意別名對應（節錄與品牌相關者）：
  - `Color/bg/canvas` → Component Tokens / Color/Neutral/Neutral-50 = #F2F3F4
  - `Color/bg/surface` → Component Tokens / Color/Neutral/Neutral-0 = #FFFFFF
  - `Color/bg/primary` → Component Tokens / Color/Secondary/Secondary-500 = #408EFB
  - `Color/bg/primary-subtle` → Component Tokens / Color/Secondary/Secondary-50 = #ECF4FF
  - `Color/bg/inverse` → Component Tokens / Color/Neutral/Neutral-900 = #363A3E
  - `Color/bg/info-subtle` → Component Tokens / Color/Secondary/Secondary-50 = #ECF4FF
  - `Color/text/primary` → Component Tokens / Color/Neutral/Neutral-900 = #363A3E
  - `Color/text/on-primary` → Component Tokens / Color/Neutral/Neutral-0 = #FFFFFF
  - `Color/text/brand` → Component Tokens / Color/Secondary/Secondary-500 = #408EFB
  - `Color/text/info` → Component Tokens / Color/Secondary/Secondary-900 = #1B3C69
  - `Color/text/on-inverse` → Component Tokens / Color/Neutral/Neutral-0 = #FFFFFF
  - `Color/border/focus` → Component Tokens / Color/Secondary/Secondary-500 = #408EFB
- 字型：中文＝Noto Sans TC（`Font Family / Font（中文）`）、英文＝Inter（`Font Family / Font（英文）`）、等寬＝JetBrains Mono（`Font Family / Font（程式碼、ID、API KEY 顯示）`）

## 二、可從素材量測

### Aile_logo_icon.svg
- 可見圖形邊界：x 0–926.538、y 0–300（926.538 × 300），長寬比 3.09 : 1，橫式組合（圖形與字標左右排列）
- 檔案留白：上 0、右 0.462、下 0、左 0（幾乎無）
- 群組 1：1 個元素，360.942 × 300，位於 x 0–360.942、y 0–300
- 群組 2：4 個元素，529.732 × 225.99，位於 x 396.806–926.538、y 37.01–263
- 群組間距：35.864
- 點陣交叉驗證：最大偏差 0.116 單位（一致）

- Logo 色 #3F8EFC 最接近 `Color/Secondary/Secondary-500` #408EFB，ΔE 0.56
- 字距數值（-0.02、0.01）未標單位，數值很小，推測為 em（例如 -0.02 = -2%）。需確認。

## 三、需由品牌方決定

1. 品牌名稱與手冊資訊
2. 標誌概念（設計理念）
3. Logo 版本
4. Logo 用色與 Design System 色票不一致
5. 品牌主色
6. 輔助色
7. 印刷色值（CMYK／Pantone）
8. 可用底色與反白方式
9. 安全留白基準 X
10. 最小使用尺寸
11. 品牌指定字體
12. 排版層級（字級範圍）
13. 輔助圖形
