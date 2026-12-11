#!/usr/bin/env node
'use strict';
// CIS-manual Skill 驗收測試。
// 用法：node tests/run-tests.cjs [--aile-dir <含 Aile_logo_icon.svg 與 AilePro Library(1).md 的資料夾>] [--out <輸出資料夾>]
//
// T1  AilePro Markdown：bg/primary、text/brand 皆解析到 Secondary-500，且仍要求確認品牌主色
// T2  只有一款 Logo（Aile）：intake → 建置 → 匯出 PDF → 驗證
// T3  多款核准 Logo（測試用 SVG＋JSON Design System）：intake → 建置 → 匯出 PDF → 驗證
// T4  單一 Logo＋核准的衍生圖形標誌：衍生檔只改 viewBox，原始檔逐位元組不變
// 測試答案（*.TEST.config.json）模擬使用者回覆，不代表品牌方核准。

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const C = require('../scripts/lib/common.cjs');
const { parseDesignSystem, lookup } = require('../scripts/parse-design-system.cjs');

const SKILL = path.resolve(__dirname, '..');
const SCRIPTS = path.join(SKILL, 'scripts');
const FIX = path.join(__dirname, 'fixtures');
const args = C.parseArgs(process.argv.slice(2));

function findAileDir() {
  if (args['aile-dir']) return path.resolve(args['aile-dir']);
  let d = SKILL;
  for (let i = 0; i < 6; i++) {
    const c = path.join(d, 'brands', 'aile', 'input');
    if (fs.existsSync(c)) return c;
    d = path.dirname(d);
  }
  return null;
}

const OUT = path.resolve(args.out || path.join(os.tmpdir(), 'cis-manual-tests'));
fs.rmSync(OUT, { recursive: true, force: true });
C.ensureDir(OUT);
const results = [];
function check(test, name, ok, detail = '') {
  results.push({ test, name, ok: !!ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `：${detail}` : ''}`);
}
function run(script, argv, opts = {}) {
  try {
    const out = execFileSync(process.execPath.endsWith('node') ? process.execPath : 'node', [path.join(SCRIPTS, script), ...argv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    return { ok: true, out };
  } catch (e) {
    return { ok: false, out: (e.stdout || '') + (e.stderr || '') };
  }
}
function runPy(argv) {
  try {
    return { ok: true, out: execFileSync('python3', [path.join(SCRIPTS, 'verify_pdf.py'), ...argv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { ok: false, out: (e.stdout || '') + (e.stderr || '') };
  }
}

function pipeline(test, workDir, configFixture, files, expectText) {
  C.ensureDir(workDir);
  for (const f of files) fs.copyFileSync(f, path.join(workDir, path.basename(f)));
  fs.copyFileSync(path.join(FIX, configFixture), path.join(workDir, 'brand.config.json'));
  const manual = path.join(workDir, 'manual');
  const b = run('build-manual.cjs', ['--config', path.join(workDir, 'brand.config.json'), '--out', manual]);
  check(test, '建置 HTML', b.ok, b.out.trim().split('\n').pop());
  if (!b.ok) return null;
  const pdf = path.join(manual, 'manual.pdf');
  const e = run('export-pdf.cjs', [path.join(manual, 'index.html'), '--pdf', pdf, '--png-dir', path.join(workDir, 'previews')]);
  check(test, '匯出 PDF 與版面檢查（無溢出、字型載入、Logo 長寬比）', e.ok, e.out.trim().split('\n').slice(-2).join(' / '));
  const v = runPy([pdf, '--json', path.join(workDir, 'verify.json'), ...expectText.flatMap((t) => ['--expect-text', t])]);
  check(test, 'PDF 驗證（A4 橫式、字型嵌入、可選取繁中、向量圖形）', v.ok, v.out.trim().split('\n').filter((l) => /字型|點陣|中文字數|未通過|- /.test(l)).join(' / '));
  return { manual, pdf, verify: fs.existsSync(path.join(workDir, 'verify.json')) ? C.readJson(path.join(workDir, 'verify.json')) : null };
}

(async () => {
  const aile = findAileDir();
  const aileSvg = aile && path.join(aile, 'Aile_logo_icon.svg');
  const aileMd = aile && fs.readdirSync(aile).find((f) => /^AilePro.*\.md$/i.test(f));

  // ---------------- T1
  console.log('\nT1 AilePro Markdown 語意別名解析');
  if (!aile || !aileMd) {
    check('T1', '找到 AilePro Markdown', false, '找不到；請以 --aile-dir 指定');
  } else {
    const ds = parseDesignSystem(path.join(aile, aileMd), { logoColours: ['#3F8EFC'] });
    for (const q of ['bg/primary', 'text/brand']) {
      const r = lookup(ds, q);
      const ok = r && r.resolved && r.resolved.hex === '#408EFB' && /Secondary-500$/.test(r.chain[r.chain.length - 1]);
      check('T1', `${q} → Secondary-500`, ok, r ? `${r.chain.join(' → ')} = ${r.resolved && r.resolved.hex}` : '找不到');
    }
    check('T1', '品牌主色未自動決定（需使用者確認）', ds.brandPrimary.decided === false);
    check('T1', '候選色第一名為 #408EFB 並附理由', ds.brandCandidates[0] && ds.brandCandidates[0].hex === '#408EFB' && ds.brandCandidates[0].reasons.length >= 3, ds.brandCandidates.map((c) => c.hex).join('、'));
    check('T1', '保留來源名稱（Component Tokens / Color/Secondary/Secondary-500）', ds.brandCandidates[0].tokens.includes('Component Tokens / Color/Secondary/Secondary-500'));
    check('T1', '字型模式（中文／英文／程式碼）皆解析', (ds.fontFamilies || []).length === 3, (ds.fontFamilies || []).map((f) => `${f.role}=${f.family}`).join('、'));
    check('T1', '字級階層 9 組', ds.typeScale.length === 9);
    check('T1', '透明度解析（Blue Gray-30%）', ds.colors.some((c) => c.name === 'Blue Gray-30%' && c.alpha === 0.3));
  }

  // ---------------- T2
  console.log('\nT2 只有一款 Logo（Aile）');
  if (aileSvg && fs.existsSync(aileSvg) && aileMd) {
    const intakeDir = path.join(OUT, 'T2-single', 'intake');
    const r = run('intake.cjs', ['--logo', aileSvg, '--ds', path.join(aile, aileMd), '--out', intakeDir]);
    check('T2', 'intake 產出報告與問題', r.ok, r.out.trim());
    if (r.ok) {
      const Q = C.readJson(path.join(intakeDir, 'questions.json'));
      const ids = Q.map((q) => q.id);
      check('T2', '問題含品牌主色確認', ids.includes('primary'));
      check('T2', '問題含 Logo 色與色票差異（#3F8EFC vs #408EFB）', ids.includes('logoColour'));
      const lq = Q.find((q) => q.id === 'logos');
      check('T2', '單一 Logo 問題：以唯一檔為正式標誌，衍生版本需核准', lq && lq.options.length === 2 && /唯一正式標誌/.test(lq.options[0].label) && /核准/.test(lq.options[1].label));
      check('T2', '每題附建議值或省略選項', Q.every((q) => q.options.length >= 2 && q.recommended && q.options.some((o) => o.key === q.recommended)));
      const draft = C.readJson(path.join(intakeDir, 'brand.config.draft.json'));
      check('T2', '草稿設定未確認前不可建置（status=draft）', draft.status === 'draft' && draft.colors.primary === null);
      const blocked = run('build-manual.cjs', ['--config', path.join(intakeDir, 'brand.config.draft.json'), '--out', path.join(OUT, 'T2-single', 'should-not-build')]);
      check('T2', '以草稿建置會被拒絕', !blocked.ok, blocked.out.trim().split('\n')[0]);
    }
    const res = pipeline('T2', path.join(OUT, 'T2-single'), 'aile-single.TEST.config.json', [aileSvg], ['安全留白', '最小使用尺寸', '錯誤使用', '#408EFB', 'Secondary-500']);
    if (res) {
      const html = fs.readFileSync(path.join(res.manual, 'index.html'), 'utf8');
      check('T2', '只收錄 1 款標誌', (html.match(/class="version-card"/g) || []).length === 1);
      check('T2', '原始 SVG 原樣保留', fs.readFileSync(path.join(res.manual, 'assets/logos/Aile_logo_icon.svg')).equals(fs.readFileSync(aileSvg)));
    }
  } else check('T2', '找到 Aile 素材', false, '略過');

  // ---------------- T3
  console.log('\nT3 多款核准 Logo（測試用 SVG＋JSON Design System）');
  {
    const logos = ['TEST-logo-horizontal.svg', 'TEST-logo-vertical.svg', 'TEST-logo-mark.svg'].map((f) => path.join(FIX, f));
    const intakeDir = path.join(OUT, 'T3-multi', 'intake');
    const r = run('intake.cjs', [...logos.flatMap((l) => ['--logo', l]), '--ds', path.join(FIX, 'TEST-design-system.tokens.json'), '--out', intakeDir]);
    check('T3', 'intake 產出報告與問題', r.ok, r.out.trim());
    if (r.ok) {
      const Q = C.readJson(path.join(intakeDir, 'questions.json'));
      const lq = Q.find((q) => q.id === 'logos');
      check('T3', '多款 Logo：逐一列出並詢問用途', lq && lq.perItem && lq.perItem.length === 3, lq && lq.perItem.map((p) => `${p.file}=${p.measured}`).join('；'));
      const A = C.readJson(path.join(intakeDir, 'analysis.json'));
      const byName = Object.fromEntries(A.logos.map((l) => [l.fileName, l]));
      check('T3', '辨識橫式組合', byName['TEST-logo-horizontal.svg'].layout === 'horizontal-lockup');
      check('T3', '辨識直式組合（寬大於高仍判為直式）', byName['TEST-logo-vertical.svg'].layout === 'stacked-lockup');
      check('T3', '區分檔案留白（橫式含 20 單位留白）', byName['TEST-logo-horizontal.svg'].hasFilePadding && byName['TEST-logo-horizontal.svg'].filePadding.left === 20);
      const ds = A.designSystem;
      const tb = lookup(ds, 'text/brand');
      check('T3', 'JSON 兩層別名解析（text/brand → bg/primary → teal/700）', tb && tb.resolved.hex === '#0F766E' && tb.chain.length === 2, tb && tb.chain.join(' → '));
    }
    const res = pipeline('T3', path.join(OUT, 'T3-multi'), 'multi.TEST.config.json', logos, ['橫式組合', '直式組合', '圖形標誌', '錯誤使用', '近似']);
    if (res) {
      const html = fs.readFileSync(path.join(res.manual, 'index.html'), 'utf8');
      check('T3', '收錄 3 款標誌', (html.match(/class="version-card"/g) || []).length === 3);
      check('T3', '每款各有比例與安全留白頁', (html.match(/data-section="1\.03"/g) || []).length === 3 && (html.match(/data-section="1\.04"/g) || []).length === 3);
    }
  }

  // ---------------- T4
  console.log('\nT4 單一 Logo＋核准的衍生圖形標誌');
  if (aileSvg && fs.existsSync(aileSvg)) {
    const res = pipeline('T4', path.join(OUT, 'T4-derived'), 'aile-derived.TEST.config.json', [aileSvg], ['圖形標誌（衍生）', '衍生版本']);
    if (res) {
      const d = path.join(res.manual, 'assets/logos/Aile_logo_icon-symbol.svg');
      check('T4', '產生衍生檔（僅裁切 viewBox）', fs.existsSync(d) && /viewBox="0 0 360\.9\d* 300"/.test(fs.readFileSync(d, 'utf8')), fs.existsSync(d) ? fs.readFileSync(d, 'utf8').match(/viewBox="[^"]+"/)[0] : '');
      check('T4', '原始 SVG 原樣保留', fs.readFileSync(path.join(res.manual, 'assets/logos/Aile_logo_icon.svg')).equals(fs.readFileSync(aileSvg)));
    }
  } else check('T4', '找到 Aile 素材', false, '略過');

  const failed = results.filter((r) => !r.ok);
  const md = ['# CIS-manual 測試結果', '', `輸出：${OUT}`, '', '| 測試 | 項目 | 結果 | 說明 |', '| --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.test} | ${r.name} | ${r.ok ? '通過' : '失敗'} | ${String(r.detail).replace(/\|/g, '/').replace(/\n/g, ' ')} |`), '',
    `共 ${results.length} 項，通過 ${results.length - failed.length} 項，失敗 ${failed.length} 項。`, ''].join('\n');
  fs.writeFileSync(path.join(OUT, 'test-report.md'), md);
  console.log(`\n共 ${results.length} 項，通過 ${results.length - failed.length}，失敗 ${failed.length}。報告：${path.join(OUT, 'test-report.md')}`);
  process.exit(failed.length ? 1 : 0);
})();
