#!/usr/bin/env node
'use strict';
// 解析 Logo SVG：viewBox、可見圖形邊界、檔案留白、長寬比、用色、圖形群組。
// 用法：node analyze-svg.cjs <logo.svg> [more.svg ...] [--out analysis.json]
//
// 可見邊界以兩種方式量測並交叉比對：
//   1. 幾何邊界：每個可繪製元素的 getBBox()，換算到根座標，並加上描邊寬度的一半。
//   2. 點陣邊界：以高解析度繪製到 canvas，掃描不透明像素（含 clip-path、濾鏡等效果）。
// 手冊的量測標註使用幾何邊界（精確），點陣邊界只用於驗證。

const fs = require('fs');
const path = require('path');
const { launchBrowser, normHex, alphaOf, round, writeJson, parseArgs } = require('./lib/common.cjs');

const RASTER_LONG_SIDE = 2400;

async function analyzeSvg(file, browser) {
  const raw = fs.readFileSync(file, 'utf8');
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html><body style="margin:0">${raw}</body></html>`);
  const result = await page.evaluate(async ({ raw, RASTER_LONG_SIDE }) => {
    const svg = document.querySelector('svg');
    const vbAttr = svg.getAttribute('viewBox');
    const widthAttr = svg.getAttribute('width');
    const heightAttr = svg.getAttribute('height');
    let vb;
    if (vbAttr) {
      const n = vbAttr.trim().split(/[\s,]+/).map(Number);
      vb = { x: n[0], y: n[1], width: n[2], height: n[3] };
    } else {
      vb = { x: 0, y: 0, width: parseFloat(widthAttr) || 0, height: parseFloat(heightAttr) || 0 };
    }

    const DRAW = 'path,rect,circle,ellipse,polygon,polyline,line,text,image,use';
    const rootInv = svg.getScreenCTM().inverse();
    const elements = [];
    const colours = new Map();
    const addColour = (value, kind, opacity) => {
      if (!value || value === 'none' || value.startsWith('url(')) return;
      const key = value + '|' + kind;
      const c = colours.get(key) || { value, kind, count: 0, opacity };
      c.count++;
      colours.set(key, c);
    };

    // Gradient stops count as colours too.
    svg.querySelectorAll('stop').forEach((s) => addColour(getComputedStyle(s).stopColor, 'gradient-stop', 1));

    svg.querySelectorAll(DRAW).forEach((el, index) => {
      if (el.closest('defs,clipPath,mask,symbol,pattern,marker')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      const fillNone = cs.fill === 'none' || +cs.fillOpacity === 0;
      const strokeNone = cs.stroke === 'none' || +cs.strokeOpacity === 0 || parseFloat(cs.strokeWidth) === 0;
      if (fillNone && strokeNone && el.tagName !== 'image' && el.tagName !== 'use') return;
      let bb;
      try { bb = el.getBBox(); } catch (e) { return; }
      const m = rootInv.multiply(el.getScreenCTM());
      const pts = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
        .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
      // getScreenCTM includes the viewBox->viewport mapping; convert back into viewBox units.
      const sx = svg.viewBox.baseVal && svg.viewBox.baseVal.width ? svg.viewBox.baseVal.width / svg.getBoundingClientRect().width : 1;
      const sy = svg.viewBox.baseVal && svg.viewBox.baseVal.height ? svg.viewBox.baseVal.height / svg.getBoundingClientRect().height : 1;
      let x0 = Math.min(...pts.map((p) => p.x)) * sx + vb.x;
      let x1 = Math.max(...pts.map((p) => p.x)) * sx + vb.x;
      let y0 = Math.min(...pts.map((p) => p.y)) * sy + vb.y;
      let y1 = Math.max(...pts.map((p) => p.y)) * sy + vb.y;
      if (!strokeNone) {
        const hw = (parseFloat(cs.strokeWidth) || 0) / 2;
        x0 -= hw; y0 -= hw; x1 += hw; y1 += hw;
      }
      if (!fillNone) addColour(cs.fill, 'fill', +cs.fillOpacity * +cs.opacity);
      if (!strokeNone) addColour(cs.stroke, 'stroke', +cs.strokeOpacity * +cs.opacity);
      elements.push({ index, tag: el.tagName, id: el.id || null, bbox: { x0, y0, x1, y1 }, fill: fillNone ? null : cs.fill, stroke: strokeNone ? null : cs.stroke });
    });

    // Raster cross-check.
    const scale = RASTER_LONG_SIDE / Math.max(vb.width, vb.height);
    const W = Math.ceil(vb.width * scale), H = Math.ceil(vb.height * scale);
    const blob = new Blob([raw], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    let rx0 = W, ry0 = H, rx1 = -1, ry1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] > 8) {
        if (x < rx0) rx0 = x; if (x > rx1) rx1 = x;
        if (y < ry0) ry0 = y; if (y > ry1) ry1 = y;
      }
    }
    const raster = rx1 < 0 ? null : { x0: rx0 / scale + vb.x, y0: ry0 / scale + vb.y, x1: (rx1 + 1) / scale + vb.x, y1: (ry1 + 1) / scale + vb.y };

    return { vb, widthAttr, heightAttr, elements, colours: [...colours.values()], raster, rasterScale: scale };
  }, { raw, RASTER_LONG_SIDE });
  await page.close();

  const { vb, elements } = result;
  if (!elements.length) throw new Error(`${file}: 找不到可見圖形`);
  const geo = elements.reduce((a, e) => ({
    x0: Math.min(a.x0, e.bbox.x0), y0: Math.min(a.y0, e.bbox.y0),
    x1: Math.max(a.x1, e.bbox.x1), y1: Math.max(a.y1, e.bbox.y1),
  }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

  // A curve's control points can poke outside the canvas while the drawn
  // curve stays inside; getBBox already uses the drawn geometry. Clamp to the
  // viewBox only for reporting what the file actually shows.
  const visible = {
    x: round(Math.max(geo.x0, vb.x), 3),
    y: round(Math.max(geo.y0, vb.y), 3),
    x1: round(Math.min(geo.x1, vb.x + vb.width), 3),
    y1: round(Math.min(geo.y1, vb.y + vb.height), 3),
  };
  visible.width = round(visible.x1 - visible.x, 3);
  visible.height = round(visible.y1 - visible.y, 3);
  const overflow = {
    left: round(Math.max(0, vb.x - geo.x0), 3), top: round(Math.max(0, vb.y - geo.y0), 3),
    right: round(Math.max(0, geo.x1 - (vb.x + vb.width)), 3), bottom: round(Math.max(0, geo.y1 - (vb.y + vb.height)), 3),
  };
  const filePadding = {
    left: round(visible.x - vb.x, 3),
    top: round(visible.y - vb.y, 3),
    right: round(vb.x + vb.width - visible.x1, 3),
    bottom: round(vb.y + vb.height - visible.y1, 3),
  };
  const padTol = Math.max(vb.width, vb.height) * 0.005;
  const hasFilePadding = Object.values(filePadding).some((v) => v > padTol);

  // Group elements into clusters (symbol vs wordmark). Try both axes: a
  // horizontal lockup splits along x, a stacked (vertical) lockup along y.
  const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  function clusterAlong(horizontal) {
    const axis = horizontal ? ['x0', 'x1'] : ['y0', 'y1'];
    // Step 1: merge overlapping elements into segments (e.g. single letters).
    const touch = (horizontal ? visible.width : visible.height) * 0.005;
    const sorted = [...elements].sort((a, b) => a.bbox[axis[0]] - b.bbox[axis[0]]);
    const segments = [];
    for (const el of sorted) {
      const last = segments[segments.length - 1];
      if (last && el.bbox[axis[0]] - last.bbox[axis[1]] < touch) {
        last.members.push(el.index);
        last.bbox = union(last.bbox, el.bbox);
      } else segments.push({ members: [el.index], bbox: { ...el.bbox } });
    }
    if (segments.length < 2) return { split: false, clusters: segments };
    // Step 2: split at the largest gap only when it clearly stands out from
    // the letter spacing (>= 1.2x the next largest gap).
    const segGaps = segments.slice(1).map((s, i) => s.bbox[axis[0]] - segments[i].bbox[axis[1]]);
    const maxGap = Math.max(...segGaps);
    const iMax = segGaps.indexOf(maxGap);
    const rest = segGaps.filter((_, i) => i !== iMax);
    const nextGap = rest.length ? Math.max(...rest) : 0;
    const merge = (list) => list.reduce((a, s) => ({ members: [...a.members, ...s.members], bbox: union(a.bbox, s.bbox) }));
    if (segments.length === 2 || maxGap >= nextGap * 1.2) {
      return { split: true, gap: maxGap, clusters: [merge(segments.slice(0, iMax + 1)), merge(segments.slice(iMax + 1))] };
    }
    return { split: false, clusters: [merge(segments)] };
  }
  const byX = clusterAlong(true), byY = clusterAlong(false);
  let horizontal, clusters;
  if (byX.split && (!byY.split || byX.gap / visible.width >= byY.gap / visible.height)) { horizontal = true; clusters = byX.clusters; }
  else if (byY.split) { horizontal = false; clusters = byY.clusters; }
  else { horizontal = visible.width >= visible.height; clusters = [{ members: elements.map((e) => e.index), bbox: elements.reduce((a, e) => union(a, e.bbox), { ...elements[0].bbox }) }]; }
  const layout = clusters.length === 2 ? (horizontal ? 'horizontal-lockup' : 'stacked-lockup') : 'single-group';
  const clusterOut = clusters.map((c, i) => {
    const b = {
      x: round(Math.max(c.bbox.x0, vb.x), 3), y: round(Math.max(c.bbox.y0, vb.y), 3),
      x1: round(Math.min(c.bbox.x1, vb.x + vb.width), 3), y1: round(Math.min(c.bbox.y1, vb.y + vb.height), 3),
    };
    b.width = round(b.x1 - b.x, 3); b.height = round(b.y1 - b.y, 3);
    return { id: `cluster-${i}`, elementCount: c.members.length, members: c.members, bbox: b };
  });
  const gaps = clusterOut.slice(1).map((c, i) => round(horizontal ? c.bbox.x - clusterOut[i].bbox.x1 : c.bbox.y - clusterOut[i].bbox.y1, 3));

  const colours = [];
  for (const c of result.colours) {
    const hex = normHex(c.value);
    if (!hex) continue;
    const found = colours.find((x) => x.hex === hex);
    if (found) { found.count += c.count; found.kinds = [...new Set([...found.kinds, c.kind])]; }
    else colours.push({ hex, alpha: round(c.opacity * alphaOf(c.value), 3), kinds: [c.kind], count: c.count });
  }
  colours.sort((a, b) => b.count - a.count);

  const r = result.raster;
  const rasterCheck = r ? {
    bbox: { x: round(r.x0, 2), y: round(r.y0, 2), x1: round(r.x1, 2), y1: round(r.y1, 2) },
    toleranceUnits: round(1.5 / result.rasterScale, 3),
    maxDeviation: round(Math.max(Math.abs(r.x0 - visible.x), Math.abs(r.y0 - visible.y), Math.abs(r.x1 - visible.x1), Math.abs(r.y1 - visible.y1)), 3),
  } : null;
  if (rasterCheck) rasterCheck.agrees = rasterCheck.maxDeviation <= Math.max(rasterCheck.toleranceUnits * 2, 0.5);

  return {
    file: path.resolve(file),
    fileName: path.basename(file),
    viewBox: vb,
    widthAttr: result.widthAttr, heightAttr: result.heightAttr,
    visibleBounds: visible,
    aspectRatio: round(visible.width / visible.height, 4),
    aspectLabel: `${round(visible.width / visible.height, 2)} : 1`,
    // orientation describes the lockup: a stacked lockup is "vertical" even when it is wider than tall.
    orientation: layout === 'horizontal-lockup' ? 'horizontal' : layout === 'stacked-lockup' ? 'vertical'
      : Math.abs(visible.width / visible.height - 1) < 0.2 ? 'square' : visible.width > visible.height ? 'horizontal' : 'vertical',
    layout,
    filePadding, hasFilePadding,
    geometryOverflow: overflow,
    colours,
    isSingleColour: colours.length === 1,
    elements: elements.map((e) => ({ index: e.index, tag: e.tag, id: e.id, fill: e.fill ? normHex(e.fill) : null, stroke: e.stroke ? normHex(e.stroke) : null })),
    clusters: clusterOut,
    clusterAxis: horizontal ? 'x' : 'y',
    clusterGaps: gaps,
    rasterCheck,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args._.length) {
    console.error('用法：node analyze-svg.cjs <logo.svg> [...] [--out analysis.json]');
    process.exit(1);
  }
  const browser = await launchBrowser();
  const out = [];
  for (const f of args._) out.push(await analyzeSvg(f, browser));
  await browser.close();
  if (args.out) writeJson(args.out, out);
  else console.log(JSON.stringify(out, null, 2));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { analyzeSvg };
