#!/usr/bin/env node
'use strict';
// 下載開源字型（Fontsource，經 npm registry）並複製到手冊資料夾，讓 HTML 離線也能正確顯示。
// 用法：node fetch-fonts.cjs --families "Noto Sans TC,Inter" --out <manual>/fonts
// 快取位置：$CIS_FONT_CACHE 或 ~/.cache/cis-manual/fonts
// 找不到的字型（例如商用字型）會列出警告；手冊改用 local() 與後備字型，驗證報告會顯示實際嵌入的字型。
// 優先使用「靜態字重」版本：Chromium 會把靜態 TrueType 字型以 CID 字型嵌入 PDF；
// 可變字型（variable）則會被轉成 Type 3，相容性較差，只在沒有靜態版本時使用。

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const C = require('./lib/common.cjs');

const CACHE = process.env.CIS_FONT_CACHE || path.join(os.homedir(), '.cache', 'cis-manual', 'fonts');

function slugOf(family) { return family.toLowerCase().trim().replace(/\s+/g, '-'); }

function npmPack(pkg, dir) {
  C.ensureDir(dir);
  try {
    const out = execFileSync('npm', ['pack', pkg, '--silent', '--loglevel=error'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').pop();
    const tgz = path.join(dir, out);
    execFileSync('tar', ['xzf', tgz, '-C', dir]);
    fs.unlinkSync(tgz);
    return path.join(dir, 'package');
  } catch (e) {
    return null;
  }
}

function ensurePackage(family) {
  const slug = slugOf(family);
  for (const [kind, pkg] of [['static', `@fontsource/${slug}`], ['variable', `@fontsource-variable/${slug}`]]) {
    const dir = path.join(CACHE, `${kind}-${slug}`);
    if (fs.existsSync(path.join(dir, 'package', 'index.css'))) return { kind, root: path.join(dir, 'package') };
    const root = npmPack(pkg, dir);
    if (root && fs.existsSync(path.join(root, 'index.css'))) return { kind, root };
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return null;
}

function collectCss(pkg, weights) {
  if (pkg.kind === 'variable') return fs.readFileSync(path.join(pkg.root, 'index.css'), 'utf8');
  // Static package: only the weights the manual uses.
  return weights.map(String).map((w) => {
    const f = path.join(pkg.root, `${w}.css`);
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  }).join('\n');
}

function fetchFonts(families, outDir, weights = [400, 500, 600]) {
  C.ensureDir(outDir);
  const cssParts = [];
  const report = [];
  for (const family of families) {
    const pkg = ensurePackage(family);
    if (!pkg) {
      report.push({ family, ok: false, note: 'Fontsource 沒有此字型（可能是商用字型）。請提供字型檔，或在設定中指定替代字型。' });
      cssParts.push(`/* ${family}: not bundled, relies on a locally installed copy */\n@font-face { font-family: '${family}'; src: local('${family}'); }`);
      continue;
    }
    const slug = slugOf(family);
    const dest = C.ensureDir(path.join(outDir, slug));
    let css = collectCss(pkg, weights);
    // Keep only normal (upright) faces; rename the family to the canonical name.
    const blocks = css.split('@font-face').slice(1).map((b) => '@font-face' + b).filter((b) => /font-style:\s*normal/.test(b));
    const files = new Set();
    const rewritten = blocks.map((b) => b
      .replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '') // woff2 only
      .replace(/font-family:\s*'[^']+'/, `font-family: '${family}'`)
      .replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) => { files.add(f); return `url(./${slug}/${f})`; })
      .replace(/font-display:\s*swap/, 'font-display: block'));
    for (const f of files) {
      const src = path.join(pkg.root, 'files', f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
    }
    for (const lic of ['LICENSE', 'LICENSE.md', 'OFL.txt']) {
      if (fs.existsSync(path.join(pkg.root, lic))) fs.copyFileSync(path.join(pkg.root, lic), path.join(dest, 'LICENSE.txt'));
    }
    cssParts.push(`/* ${family} — Fontsource (${pkg.kind}), see ${slug}/LICENSE.txt */\n` + rewritten.join('\n'));
    report.push({ family, ok: true, kind: pkg.kind, files: files.size });
  }
  fs.writeFileSync(path.join(outDir, 'fonts.css'), cssParts.join('\n\n') + '\n');
  return report;
}

function main() {
  const args = C.parseArgs(process.argv.slice(2));
  if (!args.families || !args.out) { console.error('用法：node fetch-fonts.cjs --families "Noto Sans TC,Inter" --out <dir> [--weights 400,500,600]'); process.exit(1); }
  const fams = String(args.families).split(',').map((s) => s.trim()).filter(Boolean);
  const weights = args.weights ? String(args.weights).split(',').map(Number) : undefined;
  const rep = fetchFonts(fams, args.out, weights);
  for (const r of rep) console.log(r.ok ? `✓ ${r.family}（${r.kind}，${r.files} 個檔案）` : `⚠ ${r.family}：${r.note}`);
}

if (require.main === module) main();
module.exports = { fetchFonts };
