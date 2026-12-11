#!/usr/bin/env node
'use strict';
// 解析 Design System（Markdown 或 JSON），輸出正規化的 tokens.json。
// 用法：node parse-design-system.cjs <design-system.md|json> [--logo-colours #HEX,#HEX] [--out tokens.json]
//
// 支援：
//  - Figma 匯出的 Markdown：`## Variables` 底下以 `###` 為集合、`####` 為群組的表格，
//    值可為 HEX、HEX（NN% 不透明度）、數字、字串，或「別名 → 集合 / 路徑」。
//  - 其他 Markdown 表格：任何含 HEX 值的表格列皆收為色票。
//  - JSON：W3C Design Tokens（$value/$type）、Tokens Studio（value/type）與巢狀物件，
//    別名格式 {group.token}。
//
// 品牌主色不由此腳本決定。腳本只列出候選色與理由，交由使用者確認。

const fs = require('fs');
const path = require('path');
const C = require('./lib/common.cjs');

const SCOPE_HEADERS = ['範圍', 'scope', 'scopes'];
const NAME_HEADERS = ['變數', 'variable', 'name', 'token', '名稱'];
const TYPO_KEYS = {
  'font size': 'size', fontsize: 'size', 'font-size': 'size',
  'font weight': 'weight', fontweight: 'weight', 'font-weight': 'weight',
  'line height': 'lineHeight', lineheight: 'lineHeight', 'line-height': 'lineHeight',
  'letter spacing': 'letterSpacing', letterspacing: 'letterSpacing', 'letter-spacing': 'letterSpacing',
  'font family': 'family', fontfamily: 'family', 'font-family': 'family',
};

const normPath = (s) => String(s).split('/').map((p) => p.trim()).filter(Boolean).join('/');

function parseValue(raw) {
  const s = String(raw).trim();
  const alias = s.match(/^(?:別名|alias)\s*(?:→|->|=>)\s*(.+)$/i);
  if (alias) {
    const t = alias[1].trim();
    // "Collection / Color/Neutral/Neutral-50": the first " / " (spaced) separates the collection.
    const m = t.match(/^(.+?)\s+\/\s+(.+)$/);
    return m ? { kind: 'alias', collection: m[1].trim(), path: normPath(m[2]) } : { kind: 'alias', collection: null, path: normPath(t) };
  }
  const curly = s.match(/^\{([^}]+)\}$/);
  if (curly) return { kind: 'alias', collection: null, path: normPath(curly[1].replace(/\./g, '/')) };
  const hex = s.match(/^(#[0-9a-fA-F]{3,8})\b(.*)$/);
  if (hex) {
    let alpha = C.alphaOf(hex[1]);
    const op = hex[2].match(/([\d.]+)\s*%/);
    if (op) alpha = +op[1] / 100;
    return { kind: 'color', hex: C.normHex(hex[1]), alpha: C.round(alpha, 3), raw: s };
  }
  if (/^rgba?\(/i.test(s)) return { kind: 'color', hex: C.normHex(s), alpha: C.alphaOf(s), raw: s };
  if (/^-?\d+(\.\d+)?(px|%|em|rem)?$/.test(s)) return { kind: 'number', value: parseFloat(s), unit: (s.match(/[a-z%]+$/) || [null])[0], raw: s };
  return { kind: 'string', value: s, raw: s };
}

// ---------- Markdown ----------
function parseMarkdown(text) {
  const lines = text.split(/\r?\n/);
  const tokens = [];
  const head = { 1: null, 2: null, 3: null, 4: null };
  let title = null;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      head[lvl] = h[2].trim();
      for (let k = lvl + 1; k <= 4; k++) head[k] = null;
      if (lvl === 1 && !title) title = head[1];
      continue;
    }
    if (!lines[i].trim().startsWith('|') || !lines[i + 1] || !C.isSeparator(lines[i + 1])) continue;
    const headers = C.splitRow(lines[i]);
    const rows = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith('|')) { rows.push(C.splitRow(lines[j])); j++; }
    i = j - 1;

    const lower = headers.map((x) => x.toLowerCase());
    const nameCol = lower.findIndex((x) => NAME_HEADERS.includes(x));
    const scopeCol = lower.findIndex((x) => SCOPE_HEADERS.includes(x));
    const inVariables = /variables|tokens|變數/i.test(head[2] || '');
    if (nameCol < 0 && !inVariables) {
      // Generic table: capture any HEX cell as a colour token.
      for (const r of rows) r.forEach((cell, ci) => {
        const v = parseValue(cell);
        if (v.kind === 'color' && ci !== 0) tokens.push({ collection: head[2] || 'Table', group: normPath(head[3] || head[2] || ''), name: r[0], modes: { [headers[ci]]: v }, scopes: [], source: { line: j } });
      });
      continue;
    }
    const nCol = nameCol < 0 ? 0 : nameCol;
    const modeCols = headers.map((hname, ci) => ({ hname, ci })).filter(({ ci }) => ci !== nCol && ci !== scopeCol);
    const collection = head[3] || head[2] || 'Tokens';
    const group = head[4] ? normPath(head[4]) : '';
    rows.forEach((r, ri) => {
      const modes = {};
      modeCols.forEach(({ hname, ci }) => { if (r[ci] !== undefined && r[ci] !== '') modes[hname] = parseValue(r[ci]); });
      tokens.push({
        collection, group, name: r[nCol],
        modes,
        scopes: scopeCol >= 0 && r[scopeCol] ? r[scopeCol].split(/\s*,\s*/) : [],
        source: { line: i - rows.length + ri + 2 },
      });
    });
  }
  // Default mode for multi-mode collections, e.g. "預設模式為 **中文**".
  const defaultModes = {};
  let cur = null;
  for (const l of lines) {
    const h = l.match(/^###\s+(.*)$/);
    if (h) cur = h[1].trim();
    const d = l.match(/預設模式為\s*\*{0,2}([^*。\s]+)|default mode(?: is)?:?\s*\*{0,2}([^*.\s]+)/i);
    if (d && cur) defaultModes[cur] = (d[1] || d[2]).trim();
  }
  return { title, tokens, defaultModes };
}

// ---------- JSON ----------
function parseJson(text) {
  const data = JSON.parse(text);
  const tokens = [];
  const walk = (node, trail, inheritedType) => {
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      const type = node.$type || node.type || inheritedType;
      const hasValue = Object.prototype.hasOwnProperty.call(node, '$value') || (Object.prototype.hasOwnProperty.call(node, 'value') && typeof node.value !== 'object');
      const compositeValue = (node.$value && typeof node.$value === 'object') ? node.$value : (node.value && typeof node.value === 'object' && (node.type || node.$type) ? node.value : null);
      if (compositeValue && !Array.isArray(compositeValue)) {
        const name = trail[trail.length - 1];
        const group = trail.slice(0, -1).join('/');
        const modes = {};
        for (const [k, v] of Object.entries(compositeValue)) modes[k] = parseValue(typeof v === 'object' ? JSON.stringify(v) : v);
        tokens.push({ collection: trail[0] || 'Tokens', group, name, modes, scopes: [], type: type || 'composite', composite: true });
        return;
      }
      if (hasValue) {
        const v = node.$value !== undefined ? node.$value : node.value;
        const name = trail[trail.length - 1];
        const group = trail.slice(0, -1).join('/');
        tokens.push({ collection: trail[0] || 'Tokens', group, name, modes: { Default: parseValue(v) }, scopes: [], type: type || null, description: node.$description || node.description || null });
        return;
      }
      for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...trail, k], type);
    }
  };
  walk(data, [], null);
  return { title: data.$name || data.name || null, tokens, defaultModes: {} };
}

// ---------- Resolution ----------
function buildIndex(tokens) {
  const byFull = new Map(), byPath = new Map();
  for (const t of tokens) {
    t.path = normPath([t.group, t.name].filter(Boolean).join('/'));
    byFull.set(`${t.collection}::${t.path}`, t);
    if (!byPath.has(t.path)) byPath.set(t.path, []);
    byPath.get(t.path).push(t);
  }
  return { byFull, byPath };
}

function findToken(index, ref, collection) {
  if (collection && index.byFull.has(`${collection}::${ref}`)) return index.byFull.get(`${collection}::${ref}`);
  if (index.byPath.has(ref)) return index.byPath.get(ref)[0];
  // JSON aliases often skip the collection-level key or use dots; try suffix match.
  for (const [p, list] of index.byPath) if (p.endsWith('/' + ref) || ref.endsWith('/' + p)) return list[0];
  return null;
}

function resolveValue(index, token, modeName, seen = new Set()) {
  const v = token.modes[modeName] || Object.values(token.modes)[0];
  if (!v) return { value: null, chain: [] };
  if (v.kind !== 'alias') return { value: v, chain: [] };
  const key = `${v.collection}::${v.path}`;
  if (seen.has(key)) return { value: null, chain: [], error: `循環別名：${[...seen, key].join(' → ')}` };
  seen.add(key);
  const target = findToken(index, v.path, v.collection);
  if (!target) return { value: null, chain: [`${v.collection ? v.collection + ' / ' : ''}${v.path}`], error: `找不到別名目標：${v.path}` };
  const next = resolveValue(index, target, modeName, seen);
  const label = target.path.startsWith(target.collection + '/') ? target.path : `${target.collection} / ${target.path}`;
  return { value: next.value, chain: [label, ...next.chain], error: next.error };
}

// ---------- Brand colour candidates ----------
function brandCandidates(colors, aliases, logoColours) {
  const byHex = new Map();
  const add = (hex, path, pts, reason) => {
    if (!hex) return;
    const c = byHex.get(hex) || { hex, tokens: new Set(), score: 0, reasons: [] };
    if (path) c.tokens.add(path);
    c.score += pts;
    c.reasons.push(reason);
    byHex.set(hex, c);
  };
  for (const a of aliases) {
    const n = a.path.toLowerCase();
    const leaf = n.split('/').pop();
    const grp = n.split('/').slice(-2, -1)[0] || '';
    if (!a.resolved || !a.resolved.hex) continue;
    // "on-primary" is the colour drawn ON the primary; "*-subtle" is a tint. Neither names the brand colour.
    if (/^on-|subtle|muted|disabled/.test(leaf)) continue;
    const src = a.chain[a.chain.length - 1];
    if (/brand/.test(leaf)) add(a.resolved.hex, src, 3, `語意別名 \`${a.path}\` 指向此色（名稱含 brand）`);
    else if (/^primary$/.test(leaf) && /^(bg|background|fill|surface|action|button)$/.test(grp)) add(a.resolved.hex, src, 2, `語意別名 \`${a.path}\` 指向此色（主要底色／主要動作色）`);
    else if (/primary/.test(leaf)) add(a.resolved.hex, src, 1, `語意別名 \`${a.path}\` 指向此色（在 ${grp || '此群組'} 中通常指主要層級，未必是品牌色）`);
    else if (/focus|accent|highlight/.test(leaf)) add(a.resolved.hex, src, 1, `語意別名 \`${a.path}\` 指向此色（焦點／強調）`);
  }
  for (const c of colors) {
    const g = c.group.toLowerCase();
    if (/(^|\/)(brand|primary)($|\/)/.test(g) && /500|base|default|main$/.test(c.name.toLowerCase())) add(c.hex, `${c.collection} / ${c.path}`, 1, `位於 \`${c.group}\` 群組的基準階（群組名稱只作線索）`);
    else if (/(^|\/)secondary($|\/)/.test(g) && /500|base|default|main$/.test(c.name.toLowerCase())) add(c.hex, `${c.collection} / ${c.path}`, 0.5, `位於 \`${c.group}\` 群組的基準階（群組名稱只作線索）`);
  }
  for (const lc of logoColours || []) {
    let best = null;
    for (const c of colors) {
      const d = C.deltaE(lc, c.hex);
      if (!best || d < best.d) best = { d, c };
    }
    if (best && best.d < 5) add(best.c.hex, `${best.c.collection} / ${best.c.path}`, 4, best.d < 0.01 ? `與 Logo 用色 ${lc} 完全相同` : `與 Logo 用色 ${lc} 幾乎相同（ΔE ${C.round(best.d, 2)}，肉眼難辨）`);
  }
  return [...byHex.values()]
    .map((c) => ({ ...c, tokens: [...c.tokens] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

function parseDesignSystem(file, opts = {}) {
  const text = fs.readFileSync(file, 'utf8');
  const isJson = /\.json$/i.test(file) || /^\s*[{[]/.test(text);
  const parsed = isJson ? parseJson(text) : parseMarkdown(text);
  const index = buildIndex(parsed.tokens);
  const notes = [];

  const colors = [], aliases = [], numbers = [], strings = [];
  for (const t of parsed.tokens) {
    const modeNames = Object.keys(t.modes);
    const first = t.modes[modeNames[0]];
    if (!first) continue;
    if (first.kind === 'alias') {
      const r = resolveValue(index, t, modeNames[0]);
      if (r.error) notes.push(`⚠ ${t.path}：${r.error}`);
      aliases.push({
        path: t.path, collection: t.collection, scopes: t.scopes,
        target: `${first.collection ? first.collection + ' / ' : ''}${first.path}`,
        chain: r.chain,
        resolved: r.value ? (r.value.kind === 'color' ? { hex: r.value.hex, alpha: r.value.alpha } : { value: r.value.value ?? r.value.raw }) : null,
      });
    } else if (first.kind === 'color') {
      colors.push({ path: t.path, collection: t.collection, group: t.group, name: t.name, hex: first.hex, alpha: first.alpha, raw: first.raw, scopes: t.scopes });
    } else if (first.kind === 'number') {
      numbers.push({ path: t.path, collection: t.collection, group: t.group, name: t.name, value: first.value, unit: first.unit, scopes: t.scopes, modes: t.modes });
    } else {
      strings.push({ path: t.path, collection: t.collection, group: t.group, name: t.name, modes: Object.fromEntries(Object.entries(t.modes).map(([k, v]) => [k, v.raw])), scopes: t.scopes });
    }
  }

  // Fonts: FONT_FAMILY scope or names that look like a family token.
  const fonts = strings.filter((s) => s.scopes.includes('FONT_FAMILY') || /font|family|typeface/i.test(s.path)).map((s) => ({
    path: s.path, collection: s.collection, modes: s.modes, defaultMode: parsed.defaultModes[s.collection] || Object.keys(s.modes)[0],
  }));
  // Flatten to {role, family, source}: the role comes from the mode name (Figma
  // modes such as 中文／英文) or from the token name (zh / en / cjk / latin / mono).
  const roleOf = (s) => /中文|zh|cjk|chinese|tc\b|hant/i.test(s) ? '中文' : /英文|en\b|latin|english/i.test(s) ? '英文' : /mono|code|程式/i.test(s) ? '等寬' : s;
  const fontFamilies = [];
  for (const f of fonts) {
    const modes = Object.entries(f.modes);
    if (modes.length > 1) for (const [m, fam] of modes) fontFamilies.push({ role: roleOf(m), family: fam, source: `${f.collection} / ${f.path}（${m}）` });
    else fontFamilies.push({ role: roleOf(f.path.split('/').pop()), family: modes[0][1], source: `${f.collection} / ${f.path}` });
  }

  // Type scale: groups whose members are size/weight/lineHeight/letterSpacing.
  const scaleMap = new Map();
  for (const n of numbers) {
    const key = TYPO_KEYS[n.name.toLowerCase()];
    if (!key) continue;
    const id = `${n.collection}::${n.group}`;
    const s = scaleMap.get(id) || { name: n.group.replace(/\//g, ' / '), collection: n.collection, source: n.group };
    s[key] = n.value;
    scaleMap.set(id, s);
  }
  // JSON composite typography tokens.
  for (const t of parsed.tokens.filter((x) => x.composite)) {
    const s = { name: t.path.replace(/\//g, ' / '), collection: t.collection, source: t.path };
    for (const [k, v] of Object.entries(t.modes)) {
      const key = TYPO_KEYS[k.toLowerCase()];
      if (key) s[key] = v.kind === 'number' ? v.value : v.raw;
    }
    scaleMap.set(t.path, s);
  }
  const typeScale = [...scaleMap.values()].filter((s) => s.size !== undefined).sort((a, b) => b.size - a.size || (b.weight || 0) - (a.weight || 0));
  const lsValues = typeScale.map((s) => s.letterSpacing).filter((v) => typeof v === 'number' && v !== 0);
  if (lsValues.length && lsValues.every((v) => Math.abs(v) < 0.2)) {
    notes.push(`字距數值（${[...new Set(lsValues)].join('、')}）未標單位，數值很小，推測為 em（例如 -0.02 = -2%）。需確認。`);
  }

  const radius = numbers.filter((n) => n.scopes.includes('CORNER_RADIUS') || /radius/i.test(n.group));
  const spacing = numbers.filter((n) => n.scopes.includes('GAP') || /spacing|space|gap|padding/i.test(n.group));

  // Colour groups (ramps) for display.
  const groups = {};
  for (const c of colors) (groups[c.group || 'Ungrouped'] = groups[c.group || 'Ungrouped'] || []).push(c);

  const logoColours = opts.logoColours || [];
  const candidates = brandCandidates(colors, aliases, logoColours);
  const logoMatches = logoColours.map((lc) => {
    let best = null;
    for (const c of colors) { const d = C.deltaE(lc, c.hex); if (!best || d < best.deltaE) best = { logoHex: lc, token: c.path, hex: c.hex, deltaE: C.round(d, 2) }; }
    return best;
  });

  return {
    source: { file: path.resolve(file), format: isJson ? 'json' : 'markdown', title: parsed.title },
    counts: { tokens: parsed.tokens.length, colors: colors.length, aliases: aliases.length, typeStyles: typeScale.length },
    colors, colorGroups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.map((c) => c.path)])),
    aliases, fonts, fontFamilies, typeScale, radius, spacing,
    defaultModes: parsed.defaultModes,
    brandCandidates: candidates,
    brandPrimary: { decided: false, note: '來源未明確定義「品牌主色」。候選色僅供確認，須由使用者核准。' },
    logoColourMatches: logoMatches,
    notes,
  };
}

function lookup(tokens, shortPath) {
  const p = normPath(shortPath);
  return tokens.aliases.find((a) => a.path === p || a.path.endsWith('/' + p)) || tokens.colors.find((c) => c.path === p || c.path.endsWith('/' + p)) || null;
}

function main() {
  const args = C.parseArgs(process.argv.slice(2));
  if (!args._.length) { console.error('用法：node parse-design-system.cjs <ds.md|ds.json> [--logo-colours #HEX,...] [--out tokens.json]'); process.exit(1); }
  const logoColours = args['logo-colours'] ? String(args['logo-colours']).split(',').map(C.normHex).filter(Boolean) : [];
  const out = parseDesignSystem(args._[0], { logoColours });
  if (args.out) C.writeJson(args.out, out);
  if (args.lookup) for (const q of [].concat(args.lookup)) {
    const r = lookup(out, q);
    console.log(`${q} → ${r ? (r.chain ? r.chain.join(' → ') + ' = ' + (r.resolved && r.resolved.hex) : r.path + ' = ' + r.hex) : '（找不到）'}`);
  }
  if (!args.out && !args.lookup) console.log(JSON.stringify(out, null, 2));
}

if (require.main === module) main();
module.exports = { parseDesignSystem, lookup };
