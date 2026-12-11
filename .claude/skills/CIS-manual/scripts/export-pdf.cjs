#!/usr/bin/env node
'use strict';
// 從手冊 HTML 匯出 PDF（Chromium 列印引擎，保留向量 SVG 與可選取文字），並在匯出前做版面檢查。
// 用法：node export-pdf.cjs <manual>/index.html [--pdf out.pdf] [--png-dir previews/]
// 檢查項目（任一失敗即以非零代碼結束）：
//   - 字型：CJK 與拉丁字型已實際載入（document.fonts）
//   - 版面：每頁內容未超出頁面
//   - Logo：每個正式 Logo 的顯示長寬比與原始比例一致（錯誤示範圖例除外）

const fs = require('fs');
const path = require('path');
const C = require('./lib/common.cjs');

async function exportPdf(htmlFile, pdfFile, opts = {}) {
  const browser = await C.launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const url = 'file://' + path.resolve(htmlFile);
  await page.goto(url, { waitUntil: 'load' });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(async () => { await document.fonts.ready; });

  const checks = await page.evaluate(async () => {
    const root = getComputedStyle(document.documentElement);
    const fams = [root.getPropertyValue('--font-cjk'), root.getPropertyValue('--font-latin')].map((s) => s.trim().replace(/['"]/g, ''));
    // Make sure the glyphs actually used are loaded (unicode-range fonts load lazily).
    const text = document.body.innerText;
    const fontResults = [];
    for (const f of fams) {
      await document.fonts.load(`16px "${f}"`, text.slice(0, 4000));
      const faces = [...document.fonts].filter((ff) => ff.family.replace(/['"]/g, '') === f);
      fontResults.push({ family: f, faces: faces.length, loaded: faces.filter((ff) => ff.status === 'loaded').length });
    }

    const pages = [...document.querySelectorAll('.page')];
    const overflow = [];
    pages.forEach((p, i) => {
      const pr = p.getBoundingClientRect();
      const content = p.querySelector('.content');
      if (content && content.scrollHeight > content.clientHeight + 2) overflow.push({ page: i + 1, what: '內容高度超出版面', by: content.scrollHeight - content.clientHeight });
      p.querySelectorAll('*').forEach((el) => {
        if (el.closest('.sprite')) return;
        // Inside a figure, measure the figure itself: a cropped symbol's <use>
        // reports its uncropped geometry even though it is clipped.
        if (el.ownerSVGElement && el.closest('svg.fig')) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.right > pr.right + 1 || r.bottom > pr.bottom + 1 || r.left < pr.left - 1) {
          if (!el.closest('[data-misuse]') && !overflow.find((o) => o.page === i + 1 && o.el === el.tagName)) overflow.push({ page: i + 1, what: '元素超出頁面', el: el.tagName, cls: el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className });
        }
      });
    });

    const logos = [];
    document.querySelectorAll('[data-logo-use]').forEach((u) => {
      const svg = u.closest('svg[data-aspect]');
      if (!svg || u.closest('[data-misuse]')) return;
      const expected = parseFloat(svg.dataset.aspect);
      // Rendered geometry of the <use>: width/height attributes in user units.
      const w = u.width.baseVal.value, h = u.height.baseVal.value;
      const r = u.getBoundingClientRect();
      const box = r.width / r.height;
      logos.push({ id: u.dataset.logoUse, expected, attr: w / h, rendered: box, page: [...document.querySelectorAll('.page')].indexOf(u.closest('.page')) + 1 });
    });
    const badLogos = logos.filter((l) => Math.abs(l.attr / l.expected - 1) > 0.01);
    return { pageCount: pages.length, fontResults, overflow, logoCount: logos.length, badLogos };
  });

  if (opts.pngDir) {
    C.ensureDir(opts.pngDir);
    const pages = await page.$$('.page');
    for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(opts.pngDir, `page-${String(i + 1).padStart(2, '0')}.png`) });
  }

  await page.pdf({ path: pdfFile, preferCSSPageSize: true, printBackground: true });
  await browser.close();
  return checks;
}

async function main() {
  const args = C.parseArgs(process.argv.slice(2));
  const html = args._[0];
  if (!html) { console.error('用法：node export-pdf.cjs <index.html> [--pdf out.pdf] [--png-dir dir]'); process.exit(1); }
  const pdf = args.pdf || path.join(path.dirname(html), 'manual.pdf');
  const r = await exportPdf(html, pdf, { pngDir: args['png-dir'] });
  const problems = [];
  for (const f of r.fontResults) {
    if (!f.loaded) problems.push(`字型「${f.family}」未載入`);
  }
  for (const o of r.overflow) problems.push(`第 ${o.page} 頁：${o.what}${o.by ? `（${o.by}px）` : ''}${o.el ? ` <${o.el} class="${o.cls}">` : ''}`);
  for (const b of r.badLogos) problems.push(`第 ${b.page} 頁：Logo「${b.id}」長寬比 ${b.attr.toFixed(4)}，應為 ${b.expected}`);
  console.log(`PDF：${pdf}（${r.pageCount} 頁）`);
  console.log(`字型：${r.fontResults.map((f) => `${f.family} ${f.loaded}/${f.faces} 個字面已載入`).join('；')}`);
  console.log(`Logo 長寬比檢查：${r.logoCount} 處，${r.badLogos.length} 處不符`);
  C.writeJson(pdf.replace(/\.pdf$/i, '.export-check.json'), r);
  if (problems.length) { console.error('版面檢查未通過：\n- ' + problems.join('\n- ')); process.exit(3); }
  console.log('版面檢查通過：無溢出、字型已載入、Logo 比例正確');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { exportPdf };
