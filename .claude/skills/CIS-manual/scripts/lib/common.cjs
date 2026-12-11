'use strict';
// Shared helpers for the CIS-manual skill: colour maths, Markdown tables,
// Playwright loading and small file utilities. No external dependencies
// except Playwright (loaded lazily).

const fs = require('fs');
const path = require('path');

// ---------- Playwright ----------
function loadPlaywright() {
  try {
    return require('playwright');
  } catch (e) {
    try {
      // Skill-local install: `npm install` inside the skill folder.
      return require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));
    } catch (e2) {
      console.error('找不到 Playwright。請在 Skill 資料夾執行 `npm install`，或全域安裝 playwright。');
      process.exit(2);
    }
  }
}

async function launchBrowser() {
  const { chromium } = loadPlaywright();
  try {
    return await chromium.launch();
  } catch (e) {
    // Fallback for environments that ship a pinned Chromium.
    const alt = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
    if (fs.existsSync(alt)) return chromium.launch({ executablePath: alt });
    throw e;
  }
}

// ---------- Colour ----------
function normHex(input) {
  if (!input) return null;
  let s = String(input).trim().toLowerCase();
  const rgb = s.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)$/);
  if (rgb) {
    const h = [rgb[1], rgb[2], rgb[3]].map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('');
    return '#' + h.toUpperCase();
  }
  if (!s.startsWith('#')) return null;
  s = s.slice(1);
  if (s.length === 3 || s.length === 4) s = s.split('').map((c) => c + c).join('');
  if (s.length === 8) s = s.slice(0, 6);
  if (!/^[0-9a-f]{6}$/.test(s)) return null;
  return '#' + s.toUpperCase();
}

function alphaOf(input) {
  const s = String(input || '').trim().toLowerCase();
  const rgba = s.match(/^rgba\([^)]*[ ,/]+([\d.]+)(%?)\s*\)$/);
  if (rgba) return rgba[2] ? +rgba[1] / 100 : +rgba[1];
  const h = s.replace('#', '');
  if (h.length === 8) return parseInt(h.slice(6), 16) / 255;
  return 1;
}

function hexToRgb(hex) {
  const h = normHex(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = relLuminance(a), lb = relLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function hexToLab(hex) {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// CIE76 colour difference. < 1 is not perceptible, < 2.3 is a "just noticeable" difference.
function deltaE(a, b) {
  const [l1, a1, b1] = hexToLab(a), [l2, a2, b2] = hexToLab(b);
  return Math.sqrt((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
}

// Naive device-independent RGB -> CMYK. Only ever offered as an "approximate
// suggestion" that the user must confirm; never written as a spec by itself.
function naiveCmyk(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return [0, 0, 0, 100];
  const c = (1 - r - k) / (1 - k), m = (1 - g - k) / (1 - k), y = (1 - b - k) / (1 - k);
  return [c, m, y, k].map((v) => Math.round(v * 100));
}

function mix(hex, withHex, t) {
  const a = hexToRgb(hex), b = hexToRgb(withHex);
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * t));
}

// ---------- Markdown tables ----------
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim().replace(/^`|`$/g, ''));
}

function isSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
}

// ---------- Files ----------
function ensureDir(d) { fs.mkdirSync(d, { recursive: true }); return d; }
function writeJson(file, data) { ensureDir(path.dirname(file)); fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n'); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function round(n, d = 2) { const f = 10 ** d; return Math.round(n * f) / f; }

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      const val = next === undefined || next.startsWith('--') ? true : (i++, next);
      if (out[key] === undefined) out[key] = val;
      else out[key] = [].concat(out[key], val);
    } else out._.push(a);
  }
  return out;
}

module.exports = {
  loadPlaywright, launchBrowser,
  normHex, alphaOf, hexToRgb, rgbToHex, relLuminance, contrastRatio, hexToLab, deltaE, naiveCmyk, mix,
  splitRow, isSeparator,
  ensureDir, writeJson, readJson, esc, round, parseArgs,
};
