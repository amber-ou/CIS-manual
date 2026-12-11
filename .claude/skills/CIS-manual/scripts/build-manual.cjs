#!/usr/bin/env node
'use strict';
// 第二階段：依「已確認」的 brand.config.json 產生手冊 HTML／CSS／SVG 原始檔。
// 用法：node build-manual.cjs --config <brand>/brand.config.json --out <brand>/manual
// 產出：index.html、manual.css、assets/logos/*.svg（原始檔原樣保留＋核准的衍生檔）、fonts/
// 之後以 export-pdf.cjs 從同一份 index.html 匯出 PDF。

const fs = require('fs');
const path = require('path');
const C = require('./lib/common.cjs');
const { analyzeSvg } = require('./analyze-svg.cjs');
const { fetchFonts } = require('./fetch-fonts.cjs');

const SKILL = path.resolve(__dirname, '..');
const esc = C.esc;
const r1 = (n) => C.round(n, 1);
// Inline SVG icons: check/cross/box symbol characters are missing from the brand
// fonts and would fall back to whatever system font is installed.
const ICON = {
  ok: '<svg class="ico" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.6 5.3 4.1 7.7 8.6 2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ng: '<svg class="ico" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  dashed: '<svg class="ico wide" viewBox="0 0 16 10" aria-hidden="true"><rect x="1" y="1.5" width="14" height="7" fill="none" stroke="currentColor" stroke-width="0.8" stroke-dasharray="1.6 1"/></svg>',
  thin: '<svg class="ico wide" viewBox="0 0 16 10" aria-hidden="true"><rect x="1" y="1.5" width="14" height="7" fill="none" stroke="currentColor" stroke-width="0.6"/></svg>',
  slash: '<svg class="ico" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 9 9 1" stroke="currentColor" stroke-width="1"/></svg>',
  outlined: '<svg class="ico" viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="1" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
};
const fmtU = (n) => (Number.isInteger(C.round(n, 1)) ? String(C.round(n, 1)) : C.round(n, 1).toFixed(1));

// ---------------------------------------------------------------- SVG source
function parseSvgSource(raw, prefix) {
  const m = raw.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>/i);
  if (!m) throw new Error('不是有效的 SVG');
  const attrs = {};
  m[1].replace(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k] = a !== undefined ? a : b; });
  let inner = m[2].replace(/<\?xml[^>]*>/g, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  // Prefix ids so several copies (original / mono) can live in one document.
  const ids = prefix ? [...inner.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]) : [];
  for (const id of ids) {
    const re = new RegExp(`(id="|#)${id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?=["')])`, 'g');
    inner = inner.replace(re, `$1${prefix}-${id}`);
  }
  const keep = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'fill-rule', 'clip-rule', 'opacity', 'style', 'color'];
  const gAttrs = keep.filter((k) => attrs[k] !== undefined).map((k) => `${k}="${esc(attrs[k])}"`).join(' ');
  return { attrs, inner, gAttrs };
}

function toMono(inner) {
  // Replace every paint value with currentColor; keep "none" and url(#gradient) → currentColor.
  return inner
    .replace(/\b(fill|stroke|stop-color)="(?!none)[^"]*"/g, '$1="currentColor"')
    .replace(/\b(fill|stroke|stop-color)\s*:\s*(?!none)[^;"]+/g, '$1:currentColor');
}

// ---------------------------------------------------------------- SVG drawing helpers (units: mm)
function arrowDefs(id = 'arr') {
  return `<defs><marker id="${id}" viewBox="0 0 6 6" refX="5.4" refY="3" markerUnits="userSpaceOnUse" markerWidth="1.6" markerHeight="1.6" orient="auto-start-reverse"><path d="M0,0.4 L5.6,3 L0,5.6 Z" fill="var(--anno)"/></marker></defs>`;
}
function dim(x1, y1, x2, y2, label, opts = {}) {
  const horizontal = Math.abs(y2 - y1) < Math.abs(x2 - x1);
  const ext = opts.ext || [];
  const extLines = ext.map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="var(--anno)" stroke-width="0.15" stroke-dasharray="0.6 0.6"/>`).join('');
  const lx = horizontal ? (x1 + x2) / 2 : x1 + (opts.labelSide === 'right' ? 1.6 : -1.6);
  const ly = horizontal ? y1 + (opts.labelSide === 'below' ? 3.4 : -1.4) : (y1 + y2) / 2 + 1;
  const anchor = horizontal ? 'middle' : opts.labelSide === 'right' ? 'start' : 'end';
  return `<g class="dim" data-role="annotation">${extLines}<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--anno)" stroke-width="0.25" marker-start="url(#arr)" marker-end="url(#arr)"/>` +
    `<text x="${lx}" y="${ly}" font-size="${opts.size || 2.6}" fill="var(--anno)" text-anchor="${anchor}">${esc(label)}</text></g>`;
}
function useLogo(sym, x, y, w, h, extra = '') {
  return `<use href="#${sym}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" ${extra}/>`;
}
function fitBox(aspect, maxW, maxH) {
  let w = maxW, h = w / aspect;
  if (h > maxH) { h = maxH; w = h * aspect; }
  return { w, h };
}

// ---------------------------------------------------------------- Page shell
function makePager(cfg) {
  const runningLeft = `<div><div>${esc(cfg.meta.manualTitle)}</div><div class="en">${esc(cfg.meta.manualTitleEn || '')}</div></div>`;
  const runningRight = `<div class="chapter"><div>1.0　基本系統</div><div class="en">Basic System</div></div>`;
  return function page({ no, zh, en, scope, body, foot = '', cls = '', contentCls = '' }) {
    const title = no ? `<div class="section-title"><div class="no">${esc(no)}</div><div><div class="zh">${esc(zh)}</div><span class="en">${esc(en)}</span></div><div class="scope">${scope || ''}</div></div>` : '';
    return `<section class="page ${cls}" data-section="${esc(no || '')}">
  <header class="running-head">${runningLeft}${runningRight}</header>
  ${title}
  <div class="content ${contentCls}">${body}</div>
  ${foot ? `<footer class="page-foot">${foot}</footer>` : ''}
  <div class="folio">{{FOLIO}}</div>
</section>`;
  };
}

function scopeLine(versionNames, situation) {
  return `適用版本：<b>${esc(versionNames)}</b><br>適用情境：${esc(situation)}`;
}

// ---------------------------------------------------------------- Main build
async function build(configPath, outDir) {
  const cfgDir = path.dirname(path.resolve(configPath));
  const cfg = C.readJson(configPath);
  if (cfg.status !== 'approved') throw new Error(`設定檔 status 為「${cfg.status}」。所有問題確認後請改為 "approved" 再產生手冊。`);
  C.ensureDir(outDir);
  const assetDir = C.ensureDir(path.join(outDir, 'assets', 'logos'));

  // ---- Logos: copy originals untouched, analyse, build symbols.
  const browser = await C.launchBrowser();
  const logos = [];
  const analysed = new Map();
  for (const L of cfg.logos.filter((l) => l.approved)) {
    const src = path.resolve(cfgDir, L.file);
    const fileName = path.basename(src);
    if (!analysed.has(src)) {
      fs.copyFileSync(src, path.join(assetDir, fileName));
      analysed.set(src, await analyzeSvg(src, browser));
    }
    const a = analysed.get(src);
    const box = L.crop ? a.clusters[L.crop.cluster].bbox : a.visibleBounds;
    const raw = fs.readFileSync(src, 'utf8');
    const s = parseSvgSource(raw, `${L.id}`);
    const sm = parseSvgSource(raw, `${L.id}-m`);
    let delivered = fileName;
    if (L.crop) {
      // Approved derived version: same artwork, viewBox cropped to one cluster.
      delivered = fileName.replace(/\.svg$/i, `-${L.id}.svg`);
      const vb = `${box.x} ${box.y} ${box.width} ${box.height}`;
      const derived = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${box.width}" height="${box.height}" overflow="hidden">\n<!-- 衍生自 ${fileName}，僅裁切 viewBox，圖形未修改。經品牌方核准收錄。 -->\n<g ${s.gAttrs}>${parseSvgSource(raw, null).inner}</g>\n</svg>\n`;
      fs.writeFileSync(path.join(assetDir, delivered), derived);
    }
    logos.push({
      ...L, src, fileName: delivered, sourceFile: fileName, analysis: a, box,
      aspect: box.width / box.height,
      clusters: L.crop ? [] : a.clusters,
      axis: a.clusterAxis,
      sym: `logo-${L.id}`, symMono: `logo-${L.id}-mono`,
      symbolMarkup: `<symbol id="logo-${L.id}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" overflow="hidden"><g ${s.gAttrs}>${s.inner}</g></symbol>` +
        `<symbol id="logo-${L.id}-mono" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" overflow="hidden"><g ${sm.gAttrs.replace(/\b(fill|stroke)="(?!none)[^"]*"/g, '$1="currentColor"')}>${toMono(sm.inner)}</g></symbol>`,
      colours: a.colours.map((c) => c.hex),
    });
  }
  await browser.close();
  if (!logos.length) throw new Error('沒有核准的 Logo。');
  const P = logos[0];

  // ---- Fonts
  const fontFamilies = cfg.typography ? cfg.typography.fonts.map((f) => f.family) : [];
  const manualFonts = [...new Set([...fontFamilies, 'Noto Sans TC', 'Inter'])];
  // Weights actually used: manual chrome (400/500/600) plus the approved type scale.
  const usedWeights = [...new Set([400, 500, 600, ...((cfg.typography && cfg.typography.scale) || []).map((x) => x.weight)])].sort();
  fs.rmSync(path.join(outDir, 'fonts'), { recursive: true, force: true });
  const fontReport = fetchFonts(manualFonts, path.join(outDir, 'fonts'), usedWeights);
  const latin = (cfg.typography && cfg.typography.fonts.find((f) => /英|latin|en/i.test(f.role))) || { family: 'Inter' };
  const cjk = (cfg.typography && cfg.typography.fonts.find((f) => /中|cjk|zh/i.test(f.role))) || { family: 'Noto Sans TC' };

  // ---- Colours
  const primary = cfg.colors.primary;
  const onBrand = C.contrastRatio('#FFFFFF', primary.hex) >= C.contrastRatio('#1F2937', primary.hex) ? '#FFFFFF' : '#1F2937';
  const ink = (cfg.colors.ink && cfg.colors.ink.hex) || '#1F2937';
  const candidatesAnno = ['#D6336C', '#0C8599', '#E8590C'];
  const anno = candidatesAnno.find((c) => C.deltaE(c, primary.hex) > 30) || '#D6336C';

  const page = makePager(cfg);
  const sections = [];   // {no, zh, en, pages:[html]}
  let secNo = 0;
  const nextNo = () => `1.${String(++secNo).padStart(2, '0')}`;
  const allNames = logos.map((l) => l.name).join('、');
  const unitNote = '尺寸單位：SVG 座標單位，以可見圖形邊界量測（不含檔案留白）。';

  // ============ 1. 標誌概念
  {
    const no = nextNo();
    const fig = conceptFigure(P);
    const textHtml = cfg.concept && cfg.concept.paragraphs && cfg.concept.paragraphs.length
      ? cfg.concept.paragraphs.map((p) => `<p class="lead">${esc(p)}</p>`).join('')
      : compositionText(P);
    sections.push({ no, zh: '標誌概念', en: 'Logo Concept', pages: [page({
      no, zh: '標誌概念', en: 'Logo Concept', scope: scopeLine(P.name, '品牌介紹與說明'),
      body: `<div class="cols cols-12"><div class="stack">${textHtml}</div><div style="display:flex;align-items:center;justify-content:center">${fig}</div></div>`,
      foot: `<div><p>${cfg.concept && cfg.concept.paragraphs ? '設計理念由品牌方提供。' : '本頁只說明從原始 Logo 量測到的構成。設計理念未提供，因此不在手冊中撰寫。'}</p><p>${unitNote}</p></div>` +
        `<div class="legend">${P.clusters.length === 2 ? `<div><span class="key">①</span>圖形：左側群組</div><div><span class="key">②</span>字標：右側群組</div>` : ''}<div><span class="key">W × H</span>可見圖形的寬與高</div></div>`,
    })] });
  }

  // ============ 2. 標誌型態與組合
  {
    const no = nextNo();
    const n = logos.length;
    const cards = logos.map((l, i) => {
      const fb = fitBox(l.aspect, n === 1 ? 170 : n === 2 ? 95 : 60, n === 1 ? 62 : 48);
      return `<div class="version-card"><div class="stage"><svg class="fig" viewBox="0 0 ${r1(fb.w)} ${r1(fb.h)}" style="width:${r1(fb.w)}mm;height:${r1(fb.h)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${useLogo(l.sym, 0, 0, fb.w, fb.h, `data-logo-use="${l.id}"`)}</svg></div>
<dl class="info"><dt><span class="marker">${i + 1}</span></dt><dd class="name">${esc(l.name)}${l.crop ? '（衍生版本）' : ''}</dd><dt>使用情境</dt><dd>${esc(l.usage)}</dd><dt>檔案</dt><dd>assets/logos/${esc(l.fileName)}</dd><dt>比例</dt><dd class="num">${C.round(l.aspect, 2)} : 1（${fmtU(l.box.width)} × ${fmtU(l.box.height)}）</dd></dl></div>`;
    }).join('');
    sections.push({ no, zh: '標誌型態與組合', en: 'Logo Versions', pages: [page({
      no, zh: '標誌型態與組合', en: 'Logo Versions', scope: scopeLine(allNames, '依各版本的使用情境選用'),
      body: `<div class="version-grid" style="grid-template-columns:repeat(${Math.min(n, 3)},1fr)">${cards}</div>`,
      foot: `<div><p>${n === 1 ? '目前核准的正式標誌只有 1 款。所有應用都使用此版本，不另行組合或改排。' : `目前核准 ${n} 款標誌，請依使用情境選用，不自行組合新版本。`}</p>${logos.some((l) => l.crop) ? '<p>衍生版本由原始檔裁切 viewBox 而來，圖形未修改，經品牌方核准收錄。</p>' : ''}</div>` +
        `<div class="legend"><p>使用時請直接取用 assets/logos/ 內的原始檔，勿重新描繪或從本手冊截圖。</p></div>`,
    })] });
  }

  // ============ 3. 標誌比例
  {
    const no = nextNo();
    const pages = logos.map((l) => page({
      no, zh: '標誌比例', en: 'Proportions', scope: scopeLine(l.name, '所有應用；縮放時須等比例'),
      body: `<div class="content center" style="height:100%;padding:0">${proportionFigure(l)}</div>`,
      foot: `<div><p>以標誌高度 H 為單位描述各部位比例。縮放時須鎖定長寬比 ${C.round(l.aspect, 2)} : 1，不可單獨拉寬或壓扁。</p><p>${unitNote}</p></div>` +
        `<div class="legend"><div><span class="key">W</span>可見圖形寬度 ${fmtU(l.box.width)}（${C.round(l.box.width / l.box.height, 2)}H）</div><div><span class="key">H</span>可見圖形高度 ${fmtU(l.box.height)}</div>${l.clusters.length === 2 ? '<div><span class="key">①②</span>圖形、字標與其間距</div>' : ''}</div>`,
    }));
    sections.push({ no, zh: '標誌比例', en: 'Proportions', pages });
  }

  // ============ 4. 安全留白
  if (cfg.clearSpace) {
    const no = nextNo();
    const cs = cfg.clearSpace;
    const pages = logos.map((l) => {
      const H = l.box.height;
      const X = (cs.ratioOfHeight || 0.25) * H;
      return page({
        no, zh: '安全留白', en: 'Clear Space', scope: scopeLine(l.name, '數位與印刷；四周不得放置文字、圖片或其他圖形'),
        body: `<div class="content center" style="height:100%;padding:0">${clearSpaceFigure(l, X, cs)}</div>`,
        foot: `<div><p>${esc(cs.label)}。標誌四周至少保留 X 的淨空，留白範圍內不得放置文字、圖片、邊框或其他圖形。</p><p>安全留白是品牌規定的最小淨空，與 SVG 檔案內建的留白不同。${l.analysis.hasFilePadding ? `本檔案另有內建留白（上 ${fmtU(l.analysis.filePadding.top)}、右 ${fmtU(l.analysis.filePadding.right)}、下 ${fmtU(l.analysis.filePadding.bottom)}、左 ${fmtU(l.analysis.filePadding.left)}），量測時已排除。` : '本檔案幾乎沒有內建留白，請自行預留。'}</p></div>` +
          `<div class="legend"><div><span class="key">X</span>${fmtU(X)} 單位（${esc(cs.label)}）</div><div><span class="key">${ICON.dashed} 虛線</span>安全留白範圍</div><div><span class="key">${ICON.thin} 細線</span>可見圖形邊界</div></div>`,
      });
    });
    sections.push({ no, zh: '安全留白', en: 'Clear Space', pages });
  }

  // ============ 5. 最小尺寸
  if (cfg.minSize && cfg.minSize.length) {
    const no = nextNo();
    const items = cfg.minSize.map((m) => ({ ...m, logo: logos.find((l) => l.id === m.logo) })).filter((m) => m.logo);
    sections.push({ no, zh: '最小使用尺寸', en: 'Minimum Size', pages: [page({
      no, zh: '最小使用尺寸', en: 'Minimum Size', scope: scopeLine(items.map((m) => m.logo.name).join('、'), '印刷（mm）與數位螢幕（px）分別規範'),
      body: minSizeFigure(items),
      foot: `<div><p>小於最小尺寸時，字標與細節將難以辨識，請改用較大尺寸${logos.length > 1 ? '或改用適合小尺寸的版本' : ''}。</p><p>印刷尺寸以 100% 列印本頁時為實際大小；數位尺寸以 CSS px 計算（1 px = 1/96 英吋）。</p></div>` +
        `<div class="legend">${items.map((m) => `<div><span class="key">${esc(m.logo.name)}</span>印刷 ≥ ${m.printMm} mm、數位 ≥ ${m.digitalPx} px（量測${m.dimension === 'height' ? '高度' : '寬度'}）</div>`).join('')}</div>`,
    })] });
  }

  // ============ 6. 色彩計畫
  {
    const no = nextNo();
    sections.push({ no, zh: '色彩計畫', en: 'Brand Colors', pages: [page({
      no, zh: '色彩計畫', en: 'Brand Colors', scope: scopeLine('品牌主色與輔助色', '所有數位與印刷應用'),
      body: colorPage(cfg),
      foot: `<div><p>色碼以 Design System 來源為準，色票名稱保留來源命名以便對照。${cfg.print && cfg.print.mode === 'approx' ? 'CMYK 為由 RGB 換算的近似值，僅供參考，印刷前請以打樣確認。' : ''}</p>${cfg.colors.logoColourNote ? `<p>${esc(cfg.colors.logoColourNote)}</p>` : ''}</div>` +
        `<div class="legend"><div><span class="key">Token</span>Design System 中的色票路徑</div><div><span class="key">別名</span>指向此色的語意別名</div>${cfg.colors.sourceRamp ? `<div><span class="key">${ICON.outlined}</span>色階中外框標示者為核准色</div>` : ''}</div>`,
    })] });
  }

  // ============ 7. 標誌色彩與背景應用
  if (cfg.backgrounds && cfg.backgrounds.length) {
    const no = nextNo();
    sections.push({ no, zh: '標誌色彩與背景應用', en: 'Logo on Backgrounds', pages: [page({
      no, zh: '標誌色彩與背景應用', en: 'Logo on Backgrounds', scope: scopeLine(P.name, '依底色選用原色、反白或單色版本'),
      body: matrixPage(cfg, P),
      foot: `<div><p>以 WCAG 2.1 非文字內容對比（1.4.11）3 : 1 為門檻：達標標示「可用」，未達標以紅色斜線標示「不建議」。</p><p>${['反白版', '單色版'].filter((_, i) => i === 0 ? cfg.versions.reverse : cfg.versions.monoDark).length ? '反白與單色版本由品牌方核准，以原始圖形整體改色製作，不改變圖形。' : '品牌方只核准原色版本，未製作反白或單色版本。'}</p></div>` +
        `<div class="legend"><div><span class="key">比值</span>標誌顏色與底色的對比</div><div><span class="key" style="color:var(--ng)">${ICON.slash}</span>不建議的組合</div></div>`,
    })] });
  }

  // ============ 8. 品牌指定字體
  if (cfg.typography) {
    const no = nextNo();
    const t = cfg.typography;
    sections.push({ no, zh: '品牌指定字體', en: 'Typography', pages: [
      page({
        no, zh: '品牌指定字體', en: 'Typefaces', scope: scopeLine('所有文字應用', '中文與英文分別指定'),
        body: specimenPage(cfg),
        foot: `<div><p>${esc(t.note || '品牌指定字體沿用 Design System 的字型設定。')}</p></div>` +
          `<div class="legend">${t.fonts.map((f) => `<div><span class="key">${esc(f.role)}</span>${esc(f.family)}${f.source ? `（來源：${esc(f.source)}）` : ''}</div>`).join('')}</div>`,
      }),
      page({
        no, zh: '品牌指定字體', en: 'Type Scale', scope: scopeLine('標題、內文與標籤', '依層級選用字級，勿自行增加層級'),
        body: scalePage(cfg),
        foot: `<div><p>字級與行高單位為 px（來源為數位介面規範）；字距單位為 ${t.letterSpacingUnit === 'em' ? 'em（例如 -0.02 em = -2%）' : esc(t.letterSpacingUnit || 'px')}。印刷時 1 px 約等於 0.75 pt。</p></div>` +
          `<div class="legend"><div><span class="key">字級／行高</span>font-size / line-height</div><div><span class="key">字重</span>400 Regular、500 Medium、600 SemiBold</div></div>`,
      }),
    ] });
  }

  // ============ 9. 輔助圖形
  if (cfg.supportGraphics && cfg.supportGraphics.items && cfg.supportGraphics.items.length) {
    const no = nextNo();
    const g = cfg.supportGraphics;
    const items = g.items.map((it) => {
      const src = path.resolve(cfgDir, it.file);
      fs.copyFileSync(src, path.join(assetDir, path.basename(src)));
      return `<figure style="margin:0"><img src="assets/logos/${esc(path.basename(src))}" alt="${esc(it.name)}" style="max-width:100%;max-height:70mm"><figcaption class="callout">${esc(it.name)}：${esc(it.usage || '')}</figcaption></figure>`;
    }).join('');
    sections.push({ no, zh: '輔助圖形', en: 'Supporting Graphics', pages: [page({
      no, zh: '輔助圖形', en: 'Supporting Graphics', scope: scopeLine('輔助圖形', esc(g.scope || '版面裝飾與延伸應用')),
      body: `<div class="cols cols-2"><div>${items}</div><div class="stack">${(g.rules || []).map((r) => `<p>${esc(r)}</p>`).join('')}</div></div>`,
      foot: `<div><p>輔助圖形的構成、裁切與配色依品牌方提供的規範。</p></div><div></div>`,
    })] });
  }

  // ============ 10. 錯誤使用
  {
    const no = nextNo();
    sections.push({ no, zh: '標誌錯誤使用', en: 'Incorrect Use', pages: [page({
      no, zh: '標誌錯誤使用', en: 'Incorrect Use', scope: scopeLine(P.name, '所有應用；其他版本同樣適用'),
      body: misusePage(cfg, P),
      foot: `<div><p>每組左側為正確示範，右側為錯誤示範。錯誤示範以紅框、紅色斜線與「錯誤」標示，僅用於說明，請勿仿用。</p></div>` +
        `<div class="legend"><div><span class="key" style="color:var(--ok)">${ICON.ok} 正確</span>依本手冊規範使用</div><div><span class="key" style="color:var(--ng)">${ICON.ng} 錯誤</span>不可使用的做法</div></div>`,
    })] });
  }

  // ============ Appendix: files & sources
  {
    const fileRows = fs.readdirSync(assetDir).map((f) => `<tr><td>assets/logos/${esc(f)}</td><td>${logos.filter((l) => l.fileName === f).map((l) => esc(l.name)).join('、') || '原始檔'}</td></tr>`).join('');
    sections.push({ no: '', zh: '檔案與來源', en: 'Files & Sources', appendix: true, pages: [page({
      no: 'A', zh: '檔案與來源', en: 'Files & Sources', scope: '',
      body: `<div class="cols cols-2"><div><div class="label">交付檔案</div><table class="scale-table"><tr><th>檔案</th><th>內容</th></tr>${fileRows}<tr><td>index.html、manual.css</td><td>本手冊原始檔，可直接編輯</td></tr><tr><td>fonts/</td><td>${fontReport.filter((r) => r.ok).map((r) => esc(r.family)).join('、')}（開源字型，授權見各資料夾）</td></tr></table></div>` +
        `<div><div class="label">來源素材</div><table class="scale-table"><tr><th>項目</th><th>來源</th></tr><tr><td>Design System</td><td>${esc(path.basename(cfg.sourceFiles.designSystem))}</td></tr>${cfg.sourceFiles.logos.map((f) => `<tr><td>Logo</td><td>${esc(path.basename(f))}</td></tr>`).join('')}<tr><td>手冊版本</td><td>v${esc(cfg.meta.version)}（${esc(cfg.meta.date)}）</td></tr></table>` +
        `<p class="callout" style="margin-top:5mm">本手冊所有規範均依上述來源素材與品牌方確認的事項建立。未經確認的項目（如未提供的印刷色號、未核准的標誌版本）未列入。</p></div></div>`,
      foot: '',
    })] });
  }

  // ---- Cover & TOC, then folios
  let pageNo = 2;
  for (const s of sections) { s.start = pageNo + 1; pageNo += s.pages.length; }
  const cover = coverPage(cfg, P);
  const toc = tocPage(cfg, sections, page);
  let folio = 1;
  const body = [cover, toc, ...sections.flatMap((s) => s.pages)].map((h) => h.replace('{{FOLIO}}', String(folio++).padStart(2, '0'))).join('\n');

  const html = `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<title>${esc(cfg.meta.manualTitle)} v${esc(cfg.meta.version)}</title>
<link rel="stylesheet" href="fonts/fonts.css">
<link rel="stylesheet" href="manual.css">
<style>
/* 品牌變數：由 brand.config.json 產生，可直接修改 */
:root {
  --brand: ${primary.hex};
  --on-brand: ${onBrand};
  --ink: ${ink};
  --rule: ${ink};
  --anno: ${anno};
  --font-latin: '${latin.family}';
  --font-cjk: '${cjk.family}';
}
</style>
</head>
<body>
<!-- Logo 圖形庫：內容取自 assets/logos/ 的原始 SVG；viewBox 設為可見圖形邊界 -->
<svg class="sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
${logos.map((l) => l.symbolMarkup).join('\n')}
</defs></svg>
${body}
</body>
</html>
`;
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  fs.copyFileSync(path.join(SKILL, 'templates', 'manual.css'), path.join(outDir, 'manual.css'));
  C.writeJson(path.join(outDir, 'build-info.json'), {
    builtAt: new Date().toISOString(), config: path.relative(outDir, path.resolve(configPath)),
    pages: folio - 1, sections: sections.map((s) => ({ no: s.no, zh: s.zh, pages: s.pages.length, start: s.start })),
    logos: logos.map((l) => ({ id: l.id, file: l.fileName, aspect: C.round(l.aspect, 4), box: l.box })),
    fonts: fontReport,
  });
  return { pages: folio - 1, outDir, fontReport };

  // ================================================================ page builders (closures over cfg)
  function compositionText(l) {
    const b = l.box;
    const mono = l.colours.length === 1 ? `標誌全部使用單一顏色 ${l.colours[0]}。` : `標誌使用 ${l.colours.length} 個顏色：${l.colours.join('、')}。`;
    if (l.clusters.length === 2) {
      const [a, w] = l.clusters;
      const gap = fmtU(l.analysis.clusterGaps[0]);
      if (l.axis === 'y') {
        const centred = Math.abs((a.bbox.x + a.bbox.x1) / 2 - (w.bbox.x + w.bbox.x1) / 2) < b.width * 0.03;
        return `<p class="lead">${esc(cfg.meta.brandName)} 的標誌由兩部分組成：上方的圖形①與下方的字標②，以垂直方式排列。</p>` +
          `<p>整體可見範圍為 ${fmtU(b.width)} × ${fmtU(b.height)}，長寬比 ${C.round(l.aspect, 2)} : 1。圖形 ${fmtU(a.bbox.width)} × ${fmtU(a.bbox.height)}；字標 ${fmtU(w.bbox.width)} × ${fmtU(w.bbox.height)}，寬度約為整體的 ${Math.round((w.bbox.width / b.width) * 100)}%。圖形與字標${centred ? '水平置中對齊' : '未置中對齊'}，上下間距 ${gap}。</p><p>${mono}</p>`;
      }
      const centred = Math.abs((w.bbox.y + w.bbox.y1) / 2 - (b.y + b.y1) / 2) < b.height * 0.03;
      return `<p class="lead">${esc(cfg.meta.brandName)} 的標誌由兩部分組成：左側的圖形①與右側的字標②，以水平方式排列。</p>` +
        `<p>整體可見範圍為 ${fmtU(b.width)} × ${fmtU(b.height)}，長寬比 ${C.round(l.aspect, 2)} : 1。圖形 ${fmtU(a.bbox.width)} × ${fmtU(a.bbox.height)}${Math.abs(a.bbox.height - b.height) < 1 ? '，佔滿整體高度' : ''}；字標 ${fmtU(w.bbox.width)} × ${fmtU(w.bbox.height)}，高度約為整體的 ${Math.round((w.bbox.height / b.height) * 100)}%，在垂直方向${centred ? '與圖形置中對齊' : '未與圖形置中'}。兩者間距 ${gap}。</p><p>${mono}</p>`;
    }
    return `<p class="lead">${esc(cfg.meta.brandName)} 的標誌可見範圍為 ${fmtU(b.width)} × ${fmtU(b.height)}，長寬比 ${C.round(l.aspect, 2)} : 1。</p><p>${mono}</p>`;
  }

  function bracket(x0, y0, x1, y1, label, side) {
    // Simple bracket with end ticks; side = 'top' | 'left'.
    const st = 'stroke="var(--anno)" stroke-width="0.25"';
    if (side === 'left') {
      return `<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x0)}" y2="${r1(y1)}" ${st}/><line x1="${r1(x0 - 1.2)}" y1="${r1(y0)}" x2="${r1(x0 + 1.2)}" y2="${r1(y0)}" ${st}/><line x1="${r1(x0 - 1.2)}" y1="${r1(y1)}" x2="${r1(x0 + 1.2)}" y2="${r1(y1)}" ${st}/>` +
        `<text x="${r1(x0 - 2)}" y="${r1((y0 + y1) / 2 + 1)}" font-size="2.8" text-anchor="end" fill="var(--anno)">${esc(label)}</text>`;
    }
    return `<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x1)}" y2="${r1(y0)}" ${st}/><line x1="${r1(x0)}" y1="${r1(y0 - 1.2)}" x2="${r1(x0)}" y2="${r1(y0 + 1.2)}" ${st}/><line x1="${r1(x1)}" y1="${r1(y0 - 1.2)}" x2="${r1(x1)}" y2="${r1(y0 + 1.2)}" ${st}/>` +
      `<text x="${r1((x0 + x1) / 2)}" y="${r1(y0 - 2.5)}" font-size="2.8" text-anchor="middle" fill="var(--anno)">${esc(label)}</text>`;
  }

  function conceptFigure(l) {
    const stacked = l.axis === 'y';
    const W = 150, fb = fitBox(l.aspect, stacked ? 110 : W, stacked ? 90 : 70);
    const s = fb.w / l.box.width;
    const ox = stacked ? 26 : 6, oy = 14;
    let marks = '';
    if (l.clusters.length === 2) {
      l.clusters.forEach((c, i) => {
        const x0 = ox + (c.bbox.x - l.box.x) * s, x1 = ox + (c.bbox.x1 - l.box.x) * s;
        const y0 = oy + (c.bbox.y - l.box.y) * s, y1 = oy + (c.bbox.y1 - l.box.y) * s;
        marks += `<rect x="${r1(x0)}" y="${r1(y0)}" width="${r1(x1 - x0)}" height="${r1(y1 - y0)}" fill="none" stroke="var(--anno)" stroke-width="0.2" stroke-dasharray="0.8 0.6"/>`;
        const label = i === 0 ? '① 圖形' : '② 字標';
        marks += stacked ? bracket(ox - 4, y0, ox - 4, y1, label, 'left') : bracket(x0, oy - 4, x1, oy - 4, label, 'top');
      });
    }
    const h = oy + fb.h + 12, w = ox + fb.w + 6;
    return `<svg class="fig" viewBox="0 0 ${r1(w)} ${r1(h)}" style="width:${r1(w)}mm;height:${r1(h)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${arrowDefs()}${useLogo(l.sym, ox, oy, fb.w, fb.h, `data-logo-use="${l.id}"`)}${marks}` +
      dim(ox, oy + fb.h + 6, ox + fb.w, oy + fb.h + 6, `W ${fmtU(l.box.width)}`, { labelSide: 'below' }) + '</svg>';
  }

  function proportionFigure(l) {
    const stacked = l.axis === 'y';
    const fb = fitBox(l.aspect, stacked ? 150 : 215, stacked ? 86 : 92);
    const s = fb.w / l.box.width;
    const ox = stacked ? 56 : 18, oy = 16;
    const H = l.box.height;
    const X = (v) => r1(ox + (v - l.box.x) * s), Y = (v) => r1(oy + (v - l.box.y) * s);
    const rel = (v) => `${fmtU(v)}（${C.round(v / H, 2)}H）`;
    let g = '';
    // Guide lines at cluster edges
    const guides = new Set([l.box.x, l.box.x1]);
    l.clusters.forEach((c) => { guides.add(c.bbox.x); guides.add(c.bbox.x1); });
    for (const gx of guides) g += `<line x1="${X(gx)}" y1="${r1(oy - 9)}" x2="${X(gx)}" y2="${r1(oy + fb.h + 4)}" stroke="var(--anno)" stroke-width="0.12" stroke-dasharray="0.6 0.6" opacity=".8"/>`;
    const hGuides = new Set([l.box.y, l.box.y1]);
    l.clusters.forEach((c) => { hGuides.add(c.bbox.y); hGuides.add(c.bbox.y1); });
    for (const gy of hGuides) g += `<line x1="${r1(ox - (stacked ? 24 : 4))}" y1="${Y(gy)}" x2="${r1(ox + fb.w + 10)}" y2="${Y(gy)}" stroke="var(--anno)" stroke-width="0.12" stroke-dasharray="0.6 0.6" opacity=".8"/>`;
    g += `<rect x="${ox}" y="${oy}" width="${r1(fb.w)}" height="${r1(fb.h)}" fill="none" stroke="var(--anno)" stroke-width="0.2"/>`;
    if (l.clusters.length === 2) {
      const [a, b] = l.clusters;
      if (stacked) {
        // Left chain: symbol height, gap, wordmark height. Top: symbol width.
        const cx = r1(ox - 18);
        g += dim(cx, Y(a.bbox.y), cx, Y(a.bbox.y1), `① ${rel(a.bbox.height)}`);
        g += dim(cx, Y(a.bbox.y1), cx, Y(b.bbox.y), `間距 ${rel(b.bbox.y - a.bbox.y1)}`);
        g += dim(cx, Y(b.bbox.y), cx, Y(b.bbox.y1), `② ${rel(b.bbox.height)}`);
        g += dim(X(a.bbox.x), r1(oy - 6), X(a.bbox.x1), r1(oy - 6), `① 寬 ${rel(a.bbox.width)}`);
      } else {
        g += dim(X(a.bbox.x), r1(oy - 6), X(a.bbox.x1), r1(oy - 6), `① ${rel(a.bbox.width)}`);
        g += dim(X(a.bbox.x1), r1(oy - 6), X(b.bbox.x), r1(oy - 6), '', {});
        g += `<text x="${r1((X(a.bbox.x1) + X(b.bbox.x)) / 2)}" y="${r1(oy - 10.5)}" font-size="2.4" text-anchor="middle" fill="var(--anno)">間距 ${rel(b.bbox.x - a.bbox.x1)}</text>`;
        g += dim(X(b.bbox.x), r1(oy - 6), X(b.bbox.x1), r1(oy - 6), `② ${rel(b.bbox.width)}`);
        g += dim(r1(ox + fb.w + 7), Y(b.bbox.y), r1(ox + fb.w + 7), Y(b.bbox.y1), `② 高 ${rel(b.bbox.height)}`, { labelSide: 'right' });
      }
    }
    g += stacked
      ? dim(r1(ox + fb.w + 7), r1(oy), r1(ox + fb.w + 7), r1(oy + fb.h), `H ${fmtU(H)}`, { labelSide: 'right' })
      : dim(r1(ox - 6), r1(oy), r1(ox - 6), r1(oy + fb.h), `H ${fmtU(H)}`, {});
    g += dim(r1(ox), r1(oy + fb.h + 8), r1(ox + fb.w), r1(oy + fb.h + 8), `W ${fmtU(l.box.width)}（${C.round(l.aspect, 2)}H）　比例 ${C.round(l.aspect, 2)} : 1`, { labelSide: 'below' });
    const vbW = ox + fb.w + 52, vbH = oy + fb.h + 16;
    return `<svg class="fig" viewBox="0 0 ${r1(vbW)} ${r1(vbH)}" style="width:${r1(vbW)}mm;height:${r1(vbH)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${arrowDefs()}${useLogo(l.sym, ox, oy, fb.w, fb.h, `data-logo-use="${l.id}"`)}${g}</svg>`;
  }

  function clearSpaceFigure(l, Xu, cs) {
    const totalW = l.box.width + 2 * Xu, totalH = l.box.height + 2 * Xu;
    const fb = fitBox(totalW / totalH, 200, 94);
    const s = fb.w / totalW;
    const ox = 20, oy = 6;
    const x = s * Xu;
    const lw = l.box.width * s, lh = l.box.height * s;
    let g = '';
    g += `<rect x="${ox}" y="${oy}" width="${r1(fb.w)}" height="${r1(fb.h)}" fill="var(--anno)" fill-opacity=".06" stroke="var(--anno)" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`;
    g += `<rect x="${r1(ox + x)}" y="${r1(oy + x)}" width="${r1(lw)}" height="${r1(lh)}" fill="#fff" stroke="var(--anno)" stroke-width="0.15"/>`;
    // X squares on each side
    const sq = (sx, sy) => `<rect x="${r1(sx)}" y="${r1(sy)}" width="${r1(x)}" height="${r1(x)}" fill="var(--anno)" fill-opacity=".16" stroke="var(--anno)" stroke-width="0.15"/><text x="${r1(sx + x / 2)}" y="${r1(sy + x / 2 + 1)}" font-size="${r1(Math.min(3, x * 0.45))}" text-anchor="middle" fill="var(--anno)">X</text>`;
    g += sq(ox, oy + x + lh / 2 - x / 2);
    g += sq(ox + x + lw, oy + x + lh / 2 - x / 2);
    g += sq(ox + x + lw / 2 - x / 2, oy);
    g += sq(ox + x + lw / 2 - x / 2, oy + x + lh);
    g += sq(ox, oy); g += sq(ox + x + lw, oy); g += sq(ox, oy + x + lh); g += sq(ox + x + lw, oy + x + lh);
    // H reference and X derivation
    g += dim(r1(ox + fb.w + 6), r1(oy + x), r1(ox + fb.w + 6), r1(oy + x + lh), `H ${fmtU(l.box.height)}`, { labelSide: 'right' });
    g += dim(r1(ox - 5), r1(oy), r1(ox - 5), r1(oy + x), 'X', {});
    g += dim(r1(ox), r1(oy + fb.h + 6), r1(ox + x), r1(oy + fb.h + 6), `X = ${fmtU(Xu)}`, { labelSide: 'below' });
    const vbW = ox + fb.w + 26, vbH = oy + fb.h + 12;
    return `<svg class="fig" viewBox="0 0 ${r1(vbW)} ${r1(vbH)}" style="width:${r1(vbW)}mm;height:${r1(vbH)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${arrowDefs()}${g}${useLogo(l.sym, ox + x, oy + x, lw, lh, `data-logo-use="${l.id}"`)}</svg>`;
  }

  function minSizeFigure(items) {
    // One row per approved logo: print (true size) | digital (CSS px) | measurement guide.
    const many = items.length > 1;
    const rows = items.map((m) => {
      const l = m.logo;
      const dimName = m.dimension === 'height' ? '高度' : '寬度';
      const toBox = (mm) => (m.dimension === 'height' ? { w: mm * l.aspect, h: mm } : { w: mm, h: mm / l.aspect });
      const sized = (box, label) => {
        const vbW = Math.max(box.w + (m.dimension === 'height' ? 30 : 6), 36), vbH = box.h + (m.dimension === 'height' ? 4 : 11);
        const br = m.dimension === 'height'
          ? dim(r1(box.w + 3), 2, r1(box.w + 3), r1(2 + box.h), label, { labelSide: 'right', size: 2.4 })
          : dim(0, r1(box.h + 6), r1(box.w), r1(box.h + 6), label, { labelSide: 'below', size: 2.4 });
        return `<svg class="fig" viewBox="0 0 ${r1(vbW)} ${r1(vbH)}" style="width:${r1(vbW)}mm;height:${r1(vbH)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${arrowDefs()}${useLogo(l.sym, 0, 2, box.w, box.h, `data-logo-use="${l.id}"`)}${br}</svg>`;
      };
      const g = fitBox(l.aspect, many ? 46 : 78, many ? 17 : 30);
      const guide = `<svg class="fig" viewBox="0 0 ${r1(g.w + 24)} ${r1(g.h + (m.dimension === 'height' ? 4 : 12))}" style="width:${r1(g.w + 24)}mm;height:${r1(g.h + (m.dimension === 'height' ? 4 : 12))}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${arrowDefs()}` +
        `<rect x="0" y="2" width="${r1(g.w)}" height="${r1(g.h)}" fill="none" stroke="var(--anno)" stroke-width="0.15" stroke-dasharray="0.6 0.6"/>${useLogo(l.sym, 0, 2, g.w, g.h, `data-logo-use="${l.id}"`)}` +
        (m.dimension === 'height' ? dim(r1(g.w + 3), 2, r1(g.w + 3), r1(g.h + 2), `量測${dimName}`, { labelSide: 'right', size: 2.4 }) : dim(0, r1(g.h + 7), r1(g.w), r1(g.h + 7), `量測${dimName}：可見圖形左右邊界`, { labelSide: 'below', size: 2.4 })) + '</svg>';
      return `<div class="ms-row"><div class="ms-name">${esc(l.name)}<span class="label">量測${dimName}</span></div>` +
        `<div>${sized(toBox(m.printMm), `≥ ${m.printMm} mm`)}</div><div>${sized(toBox((m.digitalPx * 25.4) / 96), `≥ ${m.digitalPx} px`)}</div><div>${guide}</div></div>`;
    }).join('');
    return `<div class="ms-table"><div class="ms-row ms-head"><div>版本</div><div>印刷<span class="label">100% 列印時為實際尺寸</span></div><div>數位螢幕<span class="label">以 1 CSS px 呈現</span></div><div>量測方式<span class="label">放大示意，非實際尺寸</span></div></div>${rows}</div>` +
      `<p class="callout" style="margin-top:4mm">量測以可見圖形邊界為準，不含安全留白與檔案留白；另一邊依原始比例等比縮放。</p>`;
  }

  function swatchHtml(c, big) {
    const light = C.relLuminance(c.hex) > 0.8;
    const fg = C.contrastRatio('#FFFFFF', c.hex) >= C.contrastRatio('#1F2937', c.hex) ? '#FFFFFF' : '#1F2937';
    const [r, g, b] = C.hexToRgb(c.hex);
    const rows = [['HEX', c.hex], ['RGB', `${r} ${g} ${b}`]];
    if (c.cmyk) rows.push(['CMYK', c.cmyk.join(' ') + (cfg.print && cfg.print.mode === 'approx' ? '（近似）' : '')]);
    if (c.pantone) rows.push(['Pantone', c.pantone]);
    if (c.token) rows.push(['Token', c.token.split(' / ').pop().split('/').pop()]);
    if (c.aliases && c.aliases.length) rows.push(['別名', c.aliases.join('、')]);
    return `<div class="swatch${light ? ' light' : ''}" style="background:${c.hex};color:${fg}"><div><div class="sw-name" style="font-size:${big ? 14 : 10.5}pt">${esc(c.name)}</div><div class="sw-role">${esc(c.role || '')}</div></div><table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>`;
  }

  function colorPage(cfg) {
    const sec = cfg.colors.secondary || [];
    const top = `<div class="swatch-row" style="grid-template-columns:${sec.length ? `1.5fr ${sec.map(() => '1fr').join(' ')}` : '1fr'}">${swatchHtml(cfg.colors.primary, true)}${sec.map((c) => swatchHtml(c, false)).join('')}</div>`;
    let ramp = '';
    if (cfg.colors.sourceRamp) {
      const rr = cfg.colors.sourceRamp;
      const approved = new Set([cfg.colors.primary.hex, ...sec.map((c) => c.hex)]);
      ramp = `<div><div class="label" style="margin-bottom:1.5mm">來源色階：${esc(rr.title)}（Design System 原始色票，僅供對照）</div><div class="ramp">${rr.colors.map((c) => {
        const fg = C.contrastRatio('#FFFFFF', c.hex) >= 4.5 ? '#FFFFFF' : '#1F2937';
        return `<div class="${approved.has(c.hex) ? 'is-brand' : ''}" style="background:${c.hex};color:${fg}"><span>${esc(c.name)}</span><span>${c.hex}</span></div>`;
      }).join('')}</div></div>`;
    }
    return `<div class="swatches" style="${ramp ? '' : 'grid-template-rows:1fr'}">${top}${ramp}</div>`;
  }

  function matrixPage(cfg, l) {
    const versions = [{ key: 'full', name: '原色版', sym: l.sym, colours: l.colours }];
    if (cfg.versions.reverse) versions.push({ key: 'reverse', name: cfg.versions.reverse.name || '反白版', sym: l.symMono, color: cfg.versions.reverse.hex || '#FFFFFF', colours: [cfg.versions.reverse.hex || '#FFFFFF'] });
    if (cfg.versions.monoDark) versions.push({ key: 'mono', name: cfg.versions.monoDark.name || '單色版', sym: l.symMono, color: cfg.versions.monoDark.hex, colours: [cfg.versions.monoDark.hex] });
    const cellW = Math.min(88, (222 - versions.length * 3) / versions.length), cellH = cfg.backgrounds.length > 4 ? 18 : 21;
    const fb = fitBox(l.aspect, cellW * 0.6, cellH * 0.5);
    const head = `<tr><th></th>${versions.map((v) => `<th>${esc(v.name)}<small>${v.color ? `標誌色 ${v.color}` : `標誌色 ${l.colours.join('、')}`}</small></th>`).join('')}</tr>`;
    const rows = cfg.backgrounds.map((bg) => {
      const cells = versions.map((v) => {
        const ratio = Math.min(...v.colours.map((c) => C.contrastRatio(c, bg.hex)));
        const ok = ratio >= 3;
        const light = C.relLuminance(bg.hex) > 0.85;
        const fg = C.contrastRatio('#FFFFFF', bg.hex) >= C.contrastRatio('#1F2937', bg.hex) ? '#FFFFFF' : '#1F2937';
        return `<td><div class="cell ${ok ? 'yes' : 'no'}${light ? ' light' : ''}" style="background:${bg.hex};width:${cellW}mm;height:${cellH}mm;color:${fg}" data-contrast="${C.round(ratio, 2)}">` +
          `<svg class="fig" viewBox="0 0 ${r1(fb.w)} ${r1(fb.h)}" style="width:${r1(fb.w)}mm;height:${r1(fb.h)}mm${v.color ? `;color:${v.color}` : ''}" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}">${useLogo(v.sym, 0, 0, fb.w, fb.h, `data-logo-use="${l.id}"`)}</svg>` +
          `<span class="verdict" style="color:${ok ? fg : 'var(--ng)'}">${ok ? ICON.ok + ' 可用' : ICON.ng + ' 不建議'}</span><span class="ratio">${C.round(ratio, 2)} : 1</span></div></td>`;
      }).join('');
      return `<tr><th>${esc(bg.name)}<small>${bg.hex}${bg.token ? `　${esc(bg.token)}` : ''}</small></th>${cells}</tr>`;
    }).join('');
    return `<table class="matrix">${head}${rows}</table>`;
  }

  function specimenPage(cfg) {
    const t = cfg.typography;
    const weights = [...new Set((t.scale || []).map((s) => s.weight))].sort();
    const wName = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };
    const block = (f) => {
      const isCjk = /中|cjk|zh/i.test(f.role);
      const sample = isCjk ? `${cfg.meta.brandName} 品牌識別系統` : `${cfg.meta.brandNameEn || cfg.meta.brandName} Brand Identity`;
      const glyphs = isCjk ? '永東國酬愛鬱靈鷹袋南　品牌識別規範字體示意　０１２３４５６７８９' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 &amp;@#%?!';
      return `<div class="specimen" style="font-family:'${esc(f.family)}'${isCjk ? '' : `, '${esc(cjk.family)}'`}"><div class="label">${esc(f.role)}字體</div><div class="family">${esc(f.family)}</div>` +
        `<div class="weights">${(weights.length ? weights : [400]).map((w) => `<div><span class="w">${w} ${wName[w] || ''}</span><span class="s" style="font-weight:${w}">${esc(sample)}</span></div>`).join('')}</div>` +
        `<div class="glyphs">${glyphs}</div></div>`;
    };
    return `<div class="cols cols-2">${t.fonts.map(block).join('')}</div>`;
  }

  function scalePage(cfg) {
    const t = cfg.typography;
    const ls = (v) => (v ? `${v}${t.letterSpacingUnit === 'em' ? 'em' : 'px'}` : '0');
    const rows = t.scale.map((s) => `<tr><td class="token">${esc(s.name)}</td><td class="num">${s.size} / ${s.lineHeight}</td><td class="num">${s.weight}</td><td class="num">${ls(s.letterSpacing)}</td><td class="sample" style="font-size:${s.size}px;line-height:${s.lineHeight}px;font-weight:${s.weight};letter-spacing:${ls(s.letterSpacing)}">${esc(s.sample || (/title|head|display|標題/i.test(s.name) ? `${cfg.meta.brandName} 標題文字 Title` : /label|caption|標籤/i.test(s.name) ? '標籤與說明 Label' : '內文段落文字 Body text'))}</td></tr>`).join('');
    const byName = (n) => t.scale.find((s) => s.name === n);
    const pick = (re) => t.scale.find((s) => re.test(s.name));
    const head = byName('Title / XL') || t.scale[0];
    const sub = pick(/Title \/ M/) || t.scale[1];
    const body = pick(/Body \/ M/) || pick(/Body/) || t.scale[t.scale.length - 2];
    const cap = pick(/Label \/ S/) || t.scale[t.scale.length - 1];
    const st = (s) => s ? `font-size:${s.size}px;line-height:${s.lineHeight}px;font-weight:${s.weight};letter-spacing:${ls(s.letterSpacing)};margin:0` : '';
    const tag = (s) => s ? `<span style="font-size:6pt;color:var(--anno);font-weight:400;letter-spacing:0;margin-left:2mm">${esc(s.name)}</span>` : '';
    const demo = `<div style="border:0.25mm solid var(--hair);padding:6mm 7mm"><div class="label" style="margin-bottom:3mm">排版層級示意</div>` +
      `<p style="${st(head)}">標題文字示意${tag(head)}</p><p style="${st(sub)};margin-top:2.5mm;color:var(--muted)">副標題文字示意${tag(sub)}</p>` +
      `<p style="${st(body)};margin-top:3mm">內文段落示意：此處為示範文字，用於呈現字級、行高與段落之間的關係。實際內容請依各應用撰寫。${tag(body)}</p>` +
      `<p style="${st(cap)};margin-top:3mm;color:var(--muted)">說明文字與標籤示意${tag(cap)}</p></div>`;
    return `<div class="cols" style="grid-template-columns:1.45fr 1fr"><table class="scale-table" style="align-self:start"><tr><th>層級（Token）</th><th>字級／行高</th><th>字重</th><th>字距</th><th>示範</th></tr>${rows}</table>${demo}</div>`;
  }

  function misusePage(cfg, l) {
    const tileW = 38, tileH = 26;
    const fb = fitBox(l.aspect, tileW * 0.66, tileH * 0.42);
    const cx = (tileW - fb.w) / 2, cy = (tileH - fb.h) / 2;
    const offColour = ['#E8590C', '#2F9E44', '#AE3EC9', '#F59F00'].find((c) => C.deltaE(c, cfg.colors.primary.hex) > 40);
    const lowBg = C.mix(cfg.colors.primary.hex, '#FFFFFF', 0.25);
    const svgTile = (inner, extraStyle = '', misuse = '') => `<svg class="fig" viewBox="0 0 ${tileW} ${tileH}" style="width:100%;height:100%${extraStyle}" preserveAspectRatio="xMidYMid meet" ${misuse ? `data-misuse="${misuse}"` : `data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}"`}>${inner}</svg>`;
    const normal = useLogo(l.sym, cx, cy, fb.w, fb.h, misuseAttr());
    function misuseAttr(m) { return m ? `data-misuse="${m}"` : `data-logo-use="${l.id}"`; }
    const items = [];
    const add = (key, cap, bad, goodInner = normal, goodStyle = '', badStyle = '', badBg = '') => {
      if ((cfg.misuse || []).includes(key)) items.push({ cap, badBg, good: svgTile(goodInner, goodStyle), bad: svgTile(bad, badStyle, key) });
    };
    add('stretch', '請勿任意拉伸或壓扁', `<use href="#${l.sym}" x="${r1(cx - fb.w * 0.12)}" y="${r1(cy - fb.h * 0.35)}" width="${r1(fb.w * 1.24)}" height="${r1(fb.h * 1.7)}" preserveAspectRatio="none" data-misuse="stretch"/>`);
    add('recolor', '請勿任意改變標誌顏色', `<g style="color:${offColour}">${useLogo(l.symMono, cx, cy, fb.w, fb.h, 'data-misuse="recolor"')}</g>`);
    add('rotate', '請勿旋轉或傾斜', `<g transform="rotate(-16 ${tileW / 2} ${tileH / 2})">${useLogo(l.sym, cx, cy, fb.w, fb.h, 'data-misuse="rotate"')}</g>`);
    {
      const X = (cfg.clearSpace ? cfg.clearSpace.ratioOfHeight : 0.25) * fb.h;
      const zone = `<rect x="${r1(cx - X)}" y="${r1(cy - X)}" width="${r1(fb.w + 2 * X)}" height="${r1(fb.h + 2 * X)}" fill="none" stroke="var(--anno)" stroke-width="0.2" stroke-dasharray="0.8 0.6"/>`;
      const textBar = (y) => `<rect x="${r1(cx + fb.w * 0.15)}" y="${r1(y)}" width="${r1(fb.w * 0.7)}" height="1.4" fill="#9CA3AF"/><rect x="${r1(cx + fb.w * 0.15)}" y="${r1(y + 2.2)}" width="${r1(fb.w * 0.45)}" height="1.4" fill="#9CA3AF"/>`;
      add('clearspace', '請勿侵入安全留白', zone + useLogo(l.sym, cx, cy - 2, fb.w, fb.h, 'data-misuse="clearspace"') + textBar(cy + fb.h - 1), zone + useLogo(l.sym, cx, cy - 3, fb.w, fb.h, misuseAttr()) + textBar(cy + fb.h + X + 1.5));
    }
    // Vector "shadow" (offset translucent copy) instead of an SVG filter, which Chromium would rasterise.
    add('effects', '請勿加上陰影或特效', `<g style="color:#000" opacity=".28">${useLogo(l.symMono, cx + 0.9, cy + 1.1, fb.w, fb.h, 'data-misuse="effects"')}</g><g style="color:#000" opacity=".14">${useLogo(l.symMono, cx + 1.6, cy + 1.9, fb.w, fb.h, 'data-misuse="effects"')}</g>` + useLogo(l.sym, cx, cy, fb.w, fb.h, 'data-misuse="effects"'));
    add('contrast', `請勿置於對比不足的底色（${C.round(C.contrastRatio(l.colours[0], lowBg), 2)} : 1）`, useLogo(l.sym, cx, cy, fb.w, fb.h, 'data-misuse="contrast"'), normal, '', '', lowBg);
    if (l.clusters.length === 2) {
      const [a, b] = l.clusters;
      const s = fb.w / l.box.width;
      // Stack symbol above wordmark: a recomposition the brand did not approve.
      const aw = a.bbox.width * s * 0.55, ah = a.bbox.height * s * 0.55;
      const bw = b.bbox.width * s * 0.8, bh = b.bbox.height * s * 0.8;
      const sub = (c, x, y, w, h) => `<svg x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" viewBox="${c.bbox.x} ${c.bbox.y} ${c.bbox.width} ${c.bbox.height}" overflow="hidden" data-misuse="rearrange"><use href="#${l.sym}" x="${l.box.x}" y="${l.box.y}" width="${l.box.width}" height="${l.box.height}"/></svg>`;
      if (l.axis === 'y') {
        // Stacked lockup shown side by side: a recomposition the brand did not approve.
        const k = Math.min((tileW * 0.8) / (a.bbox.width + b.bbox.width), (tileH * 0.4) / Math.max(a.bbox.height, b.bbox.height));
        const w1 = a.bbox.width * k, h1 = a.bbox.height * k, w2 = b.bbox.width * k, h2 = b.bbox.height * k;
        const left = (tileW - w1 - w2 - 1.5) / 2;
        add('rearrange', '請勿更改圖形與字標的組合', sub(a, left, (tileH - h1) / 2, w1, h1) + sub(b, left + w1 + 1.5, (tileH - h2) / 2, w2, h2));
      } else {
        const top = (tileH - ah - bh - 1.5) / 2;
        add('rearrange', '請勿更改圖形與字標的組合', sub(a, (tileW - aw) / 2, top, aw, ah) + sub(b, (tileW - bw) / 2, top + ah + 1.5, bw, bh));
      }
    }
    add('frame', '請勿加上外框或底板', `<rect x="${r1(cx - 3)}" y="${r1(cy - 3)}" width="${r1(fb.w + 6)}" height="${r1(fb.h + 6)}" rx="1.5" fill="none" stroke="${cfg.colors.primary.hex}" stroke-width="0.6"/>` + useLogo(l.sym, cx, cy, fb.w, fb.h, 'data-misuse="frame"'));
    add('crop', '請勿裁切或只使用局部', `<svg x="${r1(cx)}" y="${r1(cy)}" width="${r1(fb.w * 0.6)}" height="${r1(fb.h)}" viewBox="${l.box.x} ${l.box.y} ${C.round(l.box.width * 0.6, 2)} ${l.box.height}" overflow="hidden" data-misuse="crop"><use href="#${l.sym}" x="${l.box.x}" y="${l.box.y}" width="${l.box.width}" height="${l.box.height}"/></svg>`);
    const rowsN = Math.ceil(items.length / 3);
    return `<div class="misuse-grid" style="grid-template-rows:repeat(${rowsN},1fr)">${items.map((it, i) => `<div class="misuse"><div class="cap"><span class="marker">${i + 1}</span>${esc(it.cap)}</div><div class="pair"><div class="tile good"><span class="tag">${ICON.ok} 正確</span>${it.good}</div><div class="tile bad"${it.badBg ? ` style="background:${it.badBg}"` : ''}><span class="tag">${ICON.ng} 錯誤</span>${it.bad}</div></div></div>`).join('')}</div>`;
  }

  function coverPage(cfg, l) {
    const fb = fitBox(l.aspect, 120, 44);
    return `<section class="page cover" data-section="cover">
  <div class="main">
    <svg class="fig logo" viewBox="0 0 ${r1(fb.w)} ${r1(fb.h)}" style="width:${r1(fb.w)}mm;height:${r1(fb.h)}mm" data-logo="${l.id}" data-aspect="${C.round(l.aspect, 4)}" role="img" aria-label="${esc(cfg.meta.brandName)} 標誌">${useLogo(l.sym, 0, 0, fb.w, fb.h, `data-logo-use="${l.id}"`)}</svg>
    <div class="titles">
      <h1>${esc(cfg.meta.manualTitle)}</h1>
      <div class="en">${esc(cfg.meta.manualTitleEn || '')}</div>
      <div class="meta"><span>版本 v${esc(cfg.meta.version)}</span><span>${esc(cfg.meta.date)}</span>${cfg.meta.org ? `<span>${esc(cfg.meta.org)}</span>` : ''}</div>
    </div>
  </div>
  <div class="band"><div class="big">Brand<br>Identity<br>Guidelines</div><div class="scope">1.0　基本系統</div></div>
  <div class="folio" style="display:none">{{FOLIO}}</div>
</section>`;
  }

  function tocPage(cfg, sections, page) {
    const items = sections.map((s) => `<li><span class="no">${esc(s.appendix ? '附錄' : s.no)}</span><span>${esc(s.zh)}<small>${esc(s.en)}</small></span><span class="pg">${String(s.start).padStart(2, '0')}</span></li>`).join('');
    return page({
      no: '', body: `<div class="toc-wrap" style="padding-top:8mm"><div class="stack"><div class="toc-chapter"><span class="big">1.0</span><div><div class="zh">基本系統</div><div class="en">Basic System</div></div></div>` +
        `<p class="lead" style="margin-top:8mm">本手冊定義 ${esc(cfg.meta.brandName)} 品牌識別的基本系統，包含標誌、色彩、字體與錯誤使用範例，作為內部與合作夥伴製作各類應用時的依據。</p>` +
        `<p class="callout">所有規範以本手冊與隨附的原始檔案為準。如遇手冊未涵蓋的情況，請先與品牌負責單位確認。</p></div>` +
        `<div><div class="label" style="margin-bottom:2mm">目錄　Contents</div><ul class="toc">${items}</ul></div></div>`,
      foot: '',
    });
  }
}

async function main() {
  const args = C.parseArgs(process.argv.slice(2));
  if (!args.config || !args.out) { console.error('用法：node build-manual.cjs --config brand.config.json --out <dir>'); process.exit(1); }
  const res = await build(args.config, args.out);
  for (const r of res.fontReport) if (!r.ok) console.warn(`⚠ 字型 ${r.family}：${r.note}`);
  console.log(`已產生 ${res.pages} 頁：${path.join(res.outDir, 'index.html')}`);
}

if (require.main === module) main().catch((e) => { console.error(e.message || e); process.exit(1); });
module.exports = { build };
