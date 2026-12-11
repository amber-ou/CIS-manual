#!/usr/bin/env node
'use strict';
// 第一階段：解析素材，產出「三類分類報告」與「一次問齊」的問題清單。
// 用法：
//   node intake.cjs --logo a.svg [--logo b.svg ...] --ds design-system.md [--brief brand.md] --out <brand-dir>/intake
// 產出：
//   analysis.json             SVG 與 Design System 的完整解析結果
//   report.md                 來源已提供／可從素材量測／需由品牌方決定
//   questions.md              給使用者的一組集中問題（每題附建議值或「省略」）
//   brand.config.draft.json   草稿設定；所有需確認的欄位為 null，回答後才填入

const fs = require('fs');
const path = require('path');
const C = require('./lib/common.cjs');
const { analyzeSvg } = require('./analyze-svg.cjs');
const { parseDesignSystem, lookup } = require('./parse-design-system.cjs');

function guessBrandNames(logos, ds) {
  const names = new Set();
  for (const l of logos) {
    const base = l.fileName.replace(/\.svg$/i, '').split(/[_\-\s]+/)[0];
    if (base && !/^(logo|test|測試)$/i.test(base)) names.add(base);
  }
  if (ds.source.title) {
    const t = ds.source.title.replace(/\b(library|design system|ds|ui ?kit|tokens?)\b/ig, '').replace(/元件庫|設計系統/g, '').trim();
    if (t) names.add(t);
  }
  return [...names];
}

function fmt(n) { return Number.isInteger(n) ? String(n) : String(C.round(n, 1)); }

function buildQuestions(ctx) {
  const { logos, ds, brief, brandNames } = ctx;
  const Q = [];
  const primaryLogo = logos[0];
  const H = primaryLogo.visibleBounds.height, W = primaryLogo.visibleBounds.width;

  // 1. Name / manual meta
  Q.push({
    id: 'brand', topic: '品牌名稱與手冊資訊',
    why: '來源未提供品牌的正式顯示名稱。' + (brandNames.length ? `檔名與 Design System 標題分別出現 ${brandNames.map((n) => `「${n}」`).join('、')}。` : ''),
    options: [
      ...brandNames.map((n, i) => ({ key: String.fromCharCode(65 + i), label: `品牌名稱「${n}」；手冊名稱「${n} 品牌識別系統指導手冊」；版本 v1.0` })),
      { key: 'Z', label: '自訂：請提供中文名稱、英文名稱、手冊名稱、版本與日期' },
    ],
    recommended: 'A',
  });

  // 2. Concept
  if (!brief) Q.push({
    id: 'concept', topic: '標誌概念（設計理念）',
    why: '未收到品牌說明。手冊不會自行編寫設計理念。',
    options: [
      { key: 'A', label: '我提供設計理念文字（2–4 段即可）' },
      { key: 'B', label: '省略理念文字，只呈現從 Logo 量得的構成說明（圖形與字標的組成、比例）' },
    ],
    recommended: 'B',
  });

  // 3. Logo versions
  if (logos.length === 1) {
    const l = logos[0];
    const opts = [{ key: 'A', label: `以 ${l.fileName} 作為唯一正式標誌（${{ 'horizontal-lockup': '橫式組合', 'stacked-lockup': '直式組合', 'single-group': '標誌' }[l.layout]}，${l.aspectLabel}）` }];
    if (l.clusters.length === 2) {
      const [a, b] = l.clusters;
      opts.push({ key: 'B', label: `A，另從同一檔案裁出「圖形標誌」（${fmt(a.bbox.width)} × ${fmt(a.bbox.height)}，不含字標）作為第二款，用於小尺寸／App 圖示。屬衍生版本，須您核准` });
    }
    Q.push({
      id: 'logos', topic: 'Logo 版本',
      why: `只收到 1 個 SVG。檔名為「${l.fileName}」，內容包含 ${l.clusters.length} 個圖形群組${l.layout === 'horizontal-lockup' ? '（左側圖形、右側字標）' : l.layout === 'stacked-lockup' ? '（上方圖形、下方字標）' : ''}。`,
      options: opts, recommended: 'A',
    });
  } else {
    Q.push({
      id: 'logos', topic: 'Logo 版本與用途',
      why: `收到 ${logos.length} 個 SVG。請逐一確認名稱與使用情境，未核准者不收錄。`,
      perItem: logos.map((l) => ({ file: l.fileName, measured: `${{ 'horizontal-lockup': '橫式組合', 'stacked-lockup': '直式組合', 'single-group': '單一圖形' }[l.layout]}，${l.aspectLabel}`, suggest: l.layout === 'horizontal-lockup' ? '橫式組合：網站頁首、簡報、文件抬頭' : l.layout === 'stacked-lockup' ? '直式組合：海報、直式看板、社群封面' : l.orientation === 'square' ? '圖形標誌：App 圖示、社群頭像、小尺寸' : '標誌（請指定用途）' })),
      options: [
        { key: 'A', label: '依建議的名稱與用途全部收錄（第一個檔案為主標誌）' },
        { key: 'Z', label: '逐一指定：檔名 → 名稱／用途／不收錄' },
      ],
      recommended: 'A',
    });
  }

  // 4. Logo colour vs DS colour mismatch
  const mism = (ds.logoColourMatches || []).filter((m) => m && m.deltaE > 0 && m.deltaE < 5);
  for (const m of mism) {
    Q.push({
      id: 'logoColour', topic: 'Logo 用色與 Design System 色票不一致',
      why: `Logo 檔使用 ${m.logoHex}，最接近的色票是 \`${m.token}\` ${m.hex}（ΔE ${m.deltaE}，肉眼難辨，但色碼不同）。`,
      options: [
        { key: 'A', label: `以 Design System 的 ${m.hex} 為標準色碼；Logo 檔保持原樣，手冊註明差異並建議日後統一` },
        { key: 'B', label: `以 Logo 檔的 ${m.logoHex} 為標準色碼；註明 \`${m.token}\` 為介面近似色` },
      ],
      recommended: 'A',
    });
  }

  // 5. Brand primary
  const cands = ds.brandCandidates;
  Q.push({
    id: 'primary', topic: '品牌主色',
    why: '來源沒有明確標示「品牌主色」。`Primary`、`Secondary`、`brand` 這些名稱只是線索，以下依線索排序：',
    candidates: cands.map((c) => ({ hex: c.hex, tokens: c.tokens, reasons: c.reasons })),
    options: [
      ...cands.slice(0, 3).map((c, i) => ({ key: String.fromCharCode(65 + i), label: `${c.hex}（${c.tokens[0] ? c.tokens[0].split(' / ').pop() : ''}）` })),
      { key: 'Z', label: '其他：請提供色碼' },
    ],
    recommended: 'A',
  });

  // 6. Secondary colours
  const primHex = cands[0] && cands[0].hex;
  const pickAlias = (p) => { const r = lookup(ds, p); return r && r.resolved ? { alias: r.path, hex: r.resolved.hex, token: r.chain[r.chain.length - 1] } : null; };
  const secSuggest = [];
  for (const p of ['text/info', 'bg/inverse', 'text/primary', 'bg/canvas', 'bg/primary-subtle']) {
    const s = pickAlias(p);
    if (s && s.hex !== primHex && !secSuggest.find((x) => x.hex === s.hex)) secSuggest.push(s);
  }
  Q.push({
    id: 'secondary', topic: '輔助色',
    why: 'Design System 有完整的介面色票，但沒有指定哪些屬於品牌輔助色。建議從語意別名挑選：',
    options: [
      { key: 'A', label: '收錄建議的輔助色：' + secSuggest.slice(0, 3).map((s) => `${s.hex}（\`${s.alias}\` → ${s.token.split(' / ').pop()}）`).join('、') },
      { key: 'B', label: '只收錄品牌主色，不列輔助色' },
      { key: 'Z', label: '自訂：列出要收錄的色票名稱或色碼' },
    ],
    recommended: 'A', suggestions: secSuggest,
  });

  // 7. Print colour specs
  const cmyk = primHex ? C.naiveCmyk(primHex) : null;
  Q.push({
    id: 'print', topic: '印刷色值（CMYK／Pantone）',
    why: '來源只有 HEX，沒有 CMYK 與 Pantone。',
    options: [
      { key: 'A', label: '省略，手冊只列 HEX 與 RGB' },
      { key: 'B', label: `收錄換算近似值（例：主色 ≈ C${cmyk ? cmyk.join(' M').replace(/ M(\d+) M(\d+) M(\d+)$/, ' M$1 Y$2 K$3') : ''}），並標示「僅供參考，請以打樣為準」` },
      { key: 'Z', label: '我提供正式 CMYK／Pantone 色號' },
    ],
    recommended: 'A',
  });

  // 8. Backgrounds & reverse
  const bgSuggest = [];
  const push = (name, hex, src) => { if (hex && !bgSuggest.find((b) => b.hex === hex)) bgSuggest.push({ name, hex, src }); };
  const w = pickAlias('bg/surface'); push('白色', (w && w.hex) || '#FFFFFF', w && w.alias);
  const cv = pickAlias('bg/canvas'); if (cv) push('淺灰底', cv.hex, cv.alias);
  if (primHex) push('品牌主色底', primHex, 'bg/primary');
  const dk = pickAlias('bg/inverse'); if (dk) push('深色底', dk.hex, dk.alias);
  const logoHex = primaryLogo.colours[0] && primaryLogo.colours[0].hex;
  const bgLines = bgSuggest.map((b) => `${b.name} ${b.hex}${b.src ? `（\`${b.src}\`）` : ''}：原色 Logo 對比 ${C.round(C.contrastRatio(logoHex, b.hex), 2)}:1、白色反白 ${C.round(C.contrastRatio('#FFFFFF', b.hex), 2)}:1`);
  Q.push({
    id: 'backgrounds', topic: '可用底色與反白方式',
    why: `Logo 檔只有原色版本（${primaryLogo.colours.map((c) => c.hex).join('、')}）。來源沒有單色或反白檔。手冊以非文字對比 3:1（WCAG 2.1）判斷是否可用：\n` + bgLines.map((l) => `   - ${l}`).join('\n'),
    options: (() => {
      const ok = (fg) => bgSuggest.filter((b) => C.contrastRatio(fg, b.hex) >= 3).map((b) => b.name);
      const full = ok(logoHex), rev = ok('#FFFFFF');
      const fails = bgSuggest.filter((b) => C.contrastRatio(logoHex, b.hex) < 3 && C.contrastRatio('#FFFFFF', b.hex) < 3).map((b) => b.name);
      const tail = fails.length ? `；${fails.join('、')}兩種版本都未達 3:1，列為不建議` : '';
      return [
        { key: 'A', label: `核准「白色反白版」：用於${rev.join('、') || '（無）'}；原色版用於${full.join('、') || '（無）'}${tail}` },
        { key: 'B', label: 'A ＋ 核准「深色單色版」（Logo 全部改為深色，用於無法印彩色的情境）' },
        { key: 'C', label: `只用原色版：用於${full.join('、') || '（無）'}，不製作反白或單色` },
      ];
    })(),
    recommended: 'A', suggestions: bgSuggest,
  });

  // 9. Clear space
  Q.push({
    id: 'clearspace', topic: '安全留白基準 X',
    why: `可見圖形高度 H = ${fmt(H)} 單位，寬度 W = ${fmt(W)}${primaryLogo.hasFilePadding ? '。SVG 檔案本身有留白，手冊以可見邊界計算，不含檔案留白' : '。SVG 檔案幾乎無內建留白'}。`,
    options: [
      { key: 'A', label: `X = H × 1/4（${fmt(H / 4)} 單位）：四邊至少各留 X` },
      { key: 'B', label: `X = H × 1/2（${fmt(H / 2)} 單位）：較寬鬆，適合正式場合` },
      { key: 'Z', label: '自訂基準（例如以某個字母或圖形高度為 X）' },
    ],
    recommended: 'A',
  });

  // 10. Min size
  const minSugg = logos.map((l) => {
    const horizontalLockup = l.aspectRatio > 1.6;
    const tall = l.aspectRatio < 0.625;
    const dim = tall ? 'height' : 'width';
    const pxH = horizontalLockup ? 24 : 32, mmH = horizontalLockup ? 6 : 8;
    const ratio = l.aspectRatio;
    const px = dim === 'width' ? Math.ceil((pxH * ratio) / 10) * 10 : pxH;
    const mm = dim === 'width' ? Math.ceil(mmH * ratio) : mmH;
    return { file: l.fileName, dimension: dim, px, mm };
  });
  Q.push({
    id: 'minsize', topic: '最小使用尺寸',
    why: '來源沒有最小尺寸。建議值以「字標仍清楚可讀」為原則推算，數位用 px、印刷用 mm，並標明量的是寬或高：\n' +
      minSugg.map((m) => `   - ${m.file}：數位 ≥ ${m.px} px、印刷 ≥ ${m.mm} mm（${m.dimension === 'width' ? '寬度' : '高度'}）`).join('\n'),
    options: [
      { key: 'A', label: '採用建議值' },
      { key: 'Z', label: '自訂數值' },
      { key: 'O', label: '省略最小尺寸規範' },
    ],
    recommended: 'A', suggestions: minSugg,
  });

  // 11. Fonts
  const fams = ds.fontFamilies || [];
  if (fams.length) {
    const zh = fams.find((f) => f.role === '中文'), en = fams.find((f) => f.role === '英文');
    Q.push({
      id: 'fonts', topic: '品牌指定字體',
      why: `Design System 的字型屬於產品介面規範（${fams.map((f) => `${f.role}：${f.family}`).join('、')}）。不確定是否也適用於品牌識別。`,
      options: [
        { key: 'A', label: `沿用：${[zh && `中文 ${zh.family}`, en && `英文 ${en.family}`].filter(Boolean).join('、')}，作為品牌指定字體` },
        { key: 'B', label: '只沿用中文字體，英文另行指定（請提供）' },
        { key: 'Z', label: '品牌另有指定字體（請提供名稱；若為商用字型，請附字型檔或確認可用的替代字型）' },
        { key: 'O', label: '省略字體章節' },
      ],
      recommended: 'A',
    });
  }

  // 12. Type scale
  if (ds.typeScale.length) {
    const ls = ds.notes.find((n) => n.includes('字距'));
    const lsTail = ls ? '；字距單位視為 em' : '';
    const rep = ['Title / XL', 'Title / M', 'Title / S', 'Body / L', 'Body / M', 'Label / S'].filter((n) => ds.typeScale.find((s) => s.name === n));
    const options = [];
    if (ds.typeScale.length > 6 && rep.length >= 4) options.push({ key: 'A', label: `收錄代表層級：${rep.join('、')}${lsTail}` });
    options.push({ key: options.length ? 'B' : 'A', label: `全部收錄（${ds.typeScale.length} 組）${lsTail}` });
    options.push({ key: 'Z', label: '自訂收錄範圍' + (ls ? '或字距單位' : '') });
    Q.push({
      id: 'typescale', topic: '排版層級（字級範圍）',
      why: `Design System 有 ${ds.typeScale.length} 組字級：${ds.typeScale.map((s) => `${s.name} ${s.size}/${s.lineHeight} ${s.weight}`).join('、')}。` + (ls ? `\n   另外，${ls}` : ''),
      options, recommended: 'A',
    });
  }

  // 13. Supporting graphics
  Q.push({
    id: 'graphics', topic: '輔助圖形',
    why: '未收到輔助圖形素材或規範。手冊不會自行設計輔助圖形。',
    options: [
      { key: 'A', label: '省略輔助圖形章節' },
      { key: 'B', label: '我會提供輔助圖形 SVG 與使用規則' },
    ],
    recommended: 'A',
  });

  return Q;
}

function renderQuestions(Q) {
  const out = ['# CIS 手冊：需要您確認的事項', '', '請一次回覆所有題號，例如：`1A 2B 3A 4A 5A 6A 7A 8A 9A 10A 11A 12A 13A`。', '選「自訂」時請在題號後附上內容。標示 ★ 的是建議選項。', ''];
  Q.forEach((q, i) => {
    out.push(`## ${i + 1}. ${q.topic}`);
    out.push('');
    out.push(q.why);
    if (q.candidates) q.candidates.forEach((c) => {
      out.push(`   - **${c.hex}** ${c.tokens.map((t) => '`' + t + '`').join('、')}`);
      c.reasons.forEach((r) => out.push(`     - ${r}`));
    });
    if (q.perItem) q.perItem.forEach((p) => out.push(`   - \`${p.file}\`（${p.measured}）→ 建議：${p.suggest}`));
    out.push('');
    q.options.forEach((o) => out.push(`- **${o.key}**${o.key === q.recommended ? ' ★' : ''}　${o.label}`));
    out.push('');
  });
  return out.join('\n');
}

function renderReport(ctx, Q) {
  const { logos, ds, brief } = ctx;
  const L = ['# 素材解析報告', ''];
  L.push('## 一、來源已提供', '');
  L.push(`- Design System：\`${path.basename(ds.source.file)}\`（${ds.source.format}），${ds.counts.tokens} 筆 token、${ds.counts.colors} 個色票、${ds.counts.aliases} 個語意別名、${ds.counts.typeStyles} 組字級。`);
  for (const l of logos) L.push(`- Logo：\`${l.fileName}\`，viewBox ${l.viewBox.x} ${l.viewBox.y} ${l.viewBox.width} ${l.viewBox.height}，用色 ${l.colours.map((c) => c.hex + (c.alpha < 1 ? `（${Math.round(c.alpha * 100)}%）` : '')).join('、')}。`);
  L.push('- 語意別名對應（節錄與品牌相關者）：');
  for (const a of ds.aliases.filter((x) => /primary|brand|focus|inverse|canvas|surface|info/.test(x.path))) {
    L.push(`  - \`${a.path}\` → ${a.chain.join(' → ')} = ${a.resolved ? (a.resolved.hex || a.resolved.value) : '（無法解析）'}`);
  }
  if ((ds.fontFamilies || []).length) L.push(`- 字型：${ds.fontFamilies.map((f) => `${f.role}＝${f.family}（\`${f.source}\`）`).join('、')}`);
  if (brief) L.push(`- 品牌說明：\`${path.basename(brief)}\``);
  L.push('', '## 二、可從素材量測', '');
  for (const l of logos) {
    const v = l.visibleBounds;
    L.push(`### ${l.fileName}`);
    L.push(`- 可見圖形邊界：x ${v.x}–${v.x1}、y ${v.y}–${v.y1}（${v.width} × ${v.height}），長寬比 ${l.aspectLabel}，${{ 'horizontal-lockup': '橫式組合（圖形與字標左右排列）', 'stacked-lockup': '直式組合（圖形與字標上下排列）', 'single-group': '單一圖形群組' }[l.layout]}`);
    L.push(`- 檔案留白：上 ${l.filePadding.top}、右 ${l.filePadding.right}、下 ${l.filePadding.bottom}、左 ${l.filePadding.left}${l.hasFilePadding ? '（有留白：與品牌安全留白分開處理）' : '（幾乎無）'}`);
    l.clusters.forEach((c, i) => L.push(`- 群組 ${i + 1}：${c.elementCount} 個元素，${c.bbox.width} × ${c.bbox.height}，位於 x ${c.bbox.x}–${c.bbox.x1}、y ${c.bbox.y}–${c.bbox.y1}`));
    if (l.clusterGaps.length) L.push(`- 群組間距：${l.clusterGaps.join('、')}`);
    if (l.rasterCheck) L.push(`- 點陣交叉驗證：最大偏差 ${l.rasterCheck.maxDeviation} 單位（${l.rasterCheck.agrees ? '一致' : '不一致，請檢查 clip-path 或濾鏡'}）`);
    L.push('');
  }
  (ds.logoColourMatches || []).forEach((m) => m && L.push(`- Logo 色 ${m.logoHex} 最接近 \`${m.token}\` ${m.hex}，ΔE ${m.deltaE}`));
  ds.notes.forEach((n) => L.push(`- ${n}`));
  L.push('', '## 三、需由品牌方決定', '');
  Q.forEach((q, i) => L.push(`${i + 1}. ${q.topic}`));
  L.push('');
  return L.join('\n');
}

function draftConfig(ctx) {
  const { logos, ds } = ctx;
  return {
    $schema: 'references/config-schema.md',
    status: 'draft',
    meta: { brandName: null, brandNameEn: null, manualTitle: null, manualTitleEn: 'Brand Identity Guidelines', version: null, date: null },
    concept: null,
    logos: logos.map((l, i) => ({ id: i === 0 ? 'primary' : `logo-${i + 1}`, file: `assets/logos/${l.fileName}`, name: null, usage: null, approved: null })),
    colors: { primary: null, secondary: [], logoColourNote: null, showSourceRamp: true },
    print: null,
    versions: { fullColor: true, reverse: null, monoDark: null },
    backgrounds: [],
    clearSpace: null,
    minSize: null,
    typography: null,
    supportGraphics: null,
    misuse: ['stretch', 'recolor', 'rotate', 'clearspace', 'effects', 'contrast', 'rearrange'],
    sourceFiles: { designSystem: ds.source.file, logos: logos.map((l) => l.file) },
  };
}

async function main() {
  const args = C.parseArgs(process.argv.slice(2));
  const logoFiles = [].concat(args.logo || []);
  if (!logoFiles.length || !args.ds || !args.out) {
    console.error('用法：node intake.cjs --logo a.svg [--logo b.svg] --ds ds.md [--brief brief.md] --out <dir>');
    process.exit(1);
  }
  const browser = await C.launchBrowser();
  const logos = [];
  for (const f of logoFiles) logos.push(await analyzeSvg(f, browser));
  await browser.close();
  const logoColours = [...new Set(logos.flatMap((l) => l.colours.map((c) => c.hex)))];
  const ds = parseDesignSystem(args.ds, { logoColours });
  const brief = args.brief || null;
  const ctx = { logos, ds, brief, brandNames: guessBrandNames(logos, ds) };
  const Q = buildQuestions(ctx);
  C.ensureDir(args.out);
  C.writeJson(path.join(args.out, 'analysis.json'), { logos, designSystem: ds, brief });
  C.writeJson(path.join(args.out, 'questions.json'), Q);
  fs.writeFileSync(path.join(args.out, 'questions.md'), renderQuestions(Q));
  fs.writeFileSync(path.join(args.out, 'report.md'), renderReport(ctx, Q));
  C.writeJson(path.join(args.out, 'brand.config.draft.json'), draftConfig(ctx));
  console.log(`已輸出：${args.out}/report.md、questions.md（${Q.length} 題）、analysis.json、brand.config.draft.json`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { buildQuestions };
