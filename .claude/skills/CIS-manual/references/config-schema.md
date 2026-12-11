# brand.config.json 欄位說明

`intake.cjs` 會產生 `brand.config.draft.json`，其中需確認的欄位都是 `null`。
依使用者的回覆填寫，另存為 `brand.config.json`，並把 `status` 改為 `"approved"`。

路徑（`logos[].file`、`supportGraphics.items[].file`）相對於設定檔所在的資料夾。

```jsonc
{
  "status": "approved",                 // "draft" 時建置腳本會拒絕
  "meta": {
    "brandName": "Aile",                // 內文使用的品牌名稱（題 1）
    "brandNameEn": "Aile",
    "manualTitle": "Aile 品牌識別系統指導手冊",
    "manualTitleEn": "Aile Brand Identity Guidelines",
    "version": "1.0",
    "date": "2026.12",
    "org": null                         // 選填：封面顯示的單位名稱
  },

  // 題 2。null：概念頁只寫量測到的構成，不撰寫理念
  "concept": { "paragraphs": ["……", "……"] },

  // 題 3。只列核准的版本。第一個為主標誌（用於封面、色彩矩陣、錯誤示範）
  "logos": [
    { "id": "primary", "file": "input/logo.svg", "name": "主標誌（橫式組合）", "usage": "網站、簡報、文件", "approved": true },
    // 衍生版本：同一檔案只裁切 viewBox 到某個圖形群組（cluster 編號見 intake/report.md），須使用者核准
    { "id": "symbol", "file": "input/logo.svg", "crop": { "cluster": 0 }, "name": "圖形標誌", "usage": "App 圖示", "approved": true }
  ],

  "colors": {
    // 題 5。token 保留來源完整名稱；aliases 列出指向此色的語意別名
    "primary": { "name": "品牌主色", "role": "Aile Blue", "hex": "#408EFB",
                 "token": "Component Tokens / Color/Secondary/Secondary-500",
                 "aliases": ["bg/primary", "text/brand", "border/focus"],
                 "cmyk": null, "pantone": null },     // 題 7：未提供也未核准時維持 null
    "secondary": [ { "name": "深藍", "role": "資訊文字", "hex": "#1B3C69", "token": "…", "aliases": ["text/info"] } ],
    "logoColourNote": "Logo 檔使用 #3F8EFC …",       // 題 4 的決定，顯示在色彩頁頁尾
    "sourceRamp": { "title": "Color / Secondary", "colors": [ { "name": "500", "hex": "#408EFB" } ] },  // 選填：來源色階
    "ink": null                                       // 選填：手冊內文色，預設 #1F2937
  },

  "print": null,                        // { "mode": "approx" } 換算近似值；{ "mode": "official" } 品牌方提供

  // 題 8。reverse／monoDark 為 null 代表未核准，不會出現在手冊中
  "versions": { "fullColor": true, "reverse": { "name": "白色反白版", "hex": "#FFFFFF" }, "monoDark": null },
  "backgrounds": [ { "name": "白色", "hex": "#FFFFFF", "token": "bg/surface" } ],

  // 題 9。X = 每款標誌可見高度 × ratioOfHeight
  "clearSpace": { "ratioOfHeight": 0.25, "label": "X = 標誌高度 H × 1/4" },

  // 題 10。dimension："width" 或 "height"，標明量測的是寬或高
  "minSize": [ { "logo": "primary", "dimension": "width", "digitalPx": 80, "printMm": 19 } ],

  // 題 11、12。null：省略字體章節
  "typography": {
    "fonts": [ { "role": "中文", "family": "Noto Sans TC", "source": "Font Family / Font（中文）" },
               { "role": "英文", "family": "Inter", "source": "Font Family / Font（英文）" } ],
    "letterSpacingUnit": "em",          // 來源未標單位時須經使用者確認
    "scale": [ { "name": "Title / XL", "size": 24, "lineHeight": 36, "weight": 600, "letterSpacing": -0.02 } ],
    "note": null                        // 選填：字體頁頁尾說明
  },

  // 題 13。null：省略章節
  "supportGraphics": null,              // { "items": [{ "file", "name", "usage" }], "rules": ["…"], "scope": "…" }

  // 錯誤示範（依序）。只有一個圖形群組的標誌會自動略過 rearrange
  "misuse": ["stretch", "recolor", "rotate", "clearspace", "effects", "contrast", "rearrange", "frame", "crop"],

  "sourceFiles": { "designSystem": "input/ds.md", "logos": ["input/logo.svg"] }
}
```
