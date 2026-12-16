/**
 * Emits public/night.css: the night-mode colours for this theme (app.css) and for Salla's own
 * components, derived from their light colours. app.css itself is not changed. Every rule is scoped
 * to html.mp-night and only neutral surfaces, text and borders are remapped, so a colour added to
 * the theme later gets a night version on the next build.
 * Hand-tuned parts live in src/assets/styles/04-components/night.scss.
 */
const fs = require('fs');
const path = require('path');
const postcss = require('postcss');

const SURFACE = '#25211e';
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^()]*(?:\([^()]*\)[^()]*)*\)|\bwhite\b|\bblack\b/gi;
// Styled by hand, or white on purpose (switch knobs, QR codes, text over photos).
const SKIP_SELECTOR = /\.mp-(scent|cart|profile|sample|hero|bundles|night|wa|store|prices|menu|notes|pair|bottle|back|burger)(?![a-z])|footer-is-dark|topnav-is-dark|qr|toggle-switcher|switcher|swal2-(success|x-mark)|lite-youtube|fslightbox|^\.dark |mm-spn--dark/i;

function parse(token) {
  let s = token.toLowerCase();
  if (s === 'white') s = '#fff';
  if (s === 'black') s = '#000';
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length < 5) h = [...h].map((c) => c + c).join('');
    const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return { rgb: n, alpha: h.length === 8 ? String(+(parseInt(h.slice(6), 16) / 255).toFixed(3)) : null };
  }
  const m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*(.+?))?\s*\)$/);
  return m ? { rgb: [m[1], m[2], m[3]].map(Number), alpha: m[4] || null } : null;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const light = (c) => (Math.max(...c) + Math.min(...c)) / 510;
const chroma = (c) => (Math.max(...c) - Math.min(...c)) / 255;
const luminance = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

function background(c) {
  const l = light(c);
  if (chroma(c) > 0.05 && l > 0.85) { // pale status tint: keep the hue, on a dark base
    const top = Math.max(...c);
    return mix(hex(SURFACE), c.map((v) => Math.max(0, v - (top - v) * 4)), 0.16);
  }
  if (l >= 0.995) return hex(SURFACE);
  if (l >= 0.97) return hex('#1b1816');
  if (l >= 0.93) return hex('#2f2a26');
  if (l >= 0.86) return hex('#3a342f');
  if (l >= 0.72) return hex('#4a433d');
  return c;
}

function text(c) {
  const l = light(c);
  if (chroma(c) < 0.17) {
    if (l < 0.22) return hex('#f3ede3');
    if (l < 0.3) return hex('#e0d9cd');
    if (l < 0.4) return hex('#cdc5b9');
    if (l < 0.72) return hex('#aba398');
    return c;
  }
  let out = c;
  for (let t = 0.1; contrast(out, hex(SURFACE)) < 4.6 && t < 1; t += 0.1) out = mix(c, [255, 255, 255], t);
  return out;
}

const border = (c) => (light(c) >= 0.72 && chroma(c) < 0.1 ? hex(light(c) > 0.85 ? '#3a342f' : '#4a433d') : c);

function roleOf(prop) {
  if (/^background(-color|-image)?$/.test(prop)) return background;
  if (/^(color|fill|stroke|caret-color)$/.test(prop)) return text;
  if (/^(border|outline|column-rule|text-decoration)/.test(prop) && !/radius|width|style/.test(prop)) return border;
  return null;
}

function remap(value, role) {
  return value.replace(COLOR, (token) => {
    const c = parse(token);
    if (!c) return token;
    if (role === background && c.alpha && Number(c.alpha) < 0.4) return token; // veils and hovers work on both
    const out = role(c.rgb);
    if (out === c.rgb) return token;
    return c.alpha ? `rgba(${out.join(',')},${c.alpha})` : `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  });
}

function scope(selector) {
  if (/^(:root|\*|::backdrop|html)/.test(selector)) return null;
  if (/^\[dir/.test(selector)) return `html.mp-night${selector}`;
  return `html.mp-night ${selector}`;
}

function nightRules(css, seen) {
  const out = postcss.root();
  postcss.parse(css).walkRules((rule) => {
    const parents = [];
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) {
      if (p.type !== 'atrule' || /keyframes/.test(p.name)) return;
      parents.push(p);
    }
    // The last declaration of a property wins; earlier ones are fallbacks for old browsers.
    const last = new Map();
    rule.each((d) => { if (d.type === 'decl') last.set(d.prop, d); });
    const bg = last.get('background-color') || last.get('background');
    const onPrimary = bg && /var\(--color-primary[,)]/.test(bg.value);
    const bgStays = bg && !/var\(--color|transparent|none|inherit/.test(bg.value)
      && remap(bg.value, background) === bg.value && COLOR.test(bg.value);
    COLOR.lastIndex = 0;

    const decls = [];
    last.forEach((d) => {
      const role = roleOf(d.prop);
      if (!role) return;
      let value = null;
      if (role === text && onPrimary && /#fff\b|255\D+255\D+255/.test(d.value)) value = 'var(--color-primary-reverse)';
      else if (/var\(--(?!tw)/.test(d.value)) return; // variables are set for night in night.scss
      else if (role === text && bgStays) return;
      else value = remap(d.value, role).replace(/var\(--tw-[a-z]+-opacity(?:,\s*1)?\)/g, '1');
      if (value !== d.value.replace(/var\(--tw-[a-z]+-opacity(?:,\s*1)?\)/g, '1')) decls.push({ prop: d.prop, value, important: d.important });
    });
    if (!decls.length) return;

    const selector = rule.selectors.filter((s) => !SKIP_SELECTOR.test(s)).map(scope).filter(Boolean).join(',');
    if (!selector) return;
    const key = JSON.stringify([parents.map((p) => p.name + p.params), selector, decls]);
    if (seen.has(key)) return;
    seen.add(key);
    let node = postcss.rule({ selector });
    decls.forEach((d) => node.append(postcss.decl(d)));
    parents.forEach((p) => { const at = postcss.atRule({ name: p.name, params: p.params }); at.append(node); node = at; });
    out.append(node);
  });
  return out;
}

function componentCss() {
  const root = path.join(path.dirname(require.resolve('@salla.sa/twilight-components/package.json')), 'dist/collection/components');
  const files = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.css')).sort();
  return files.map((f) => fs.readFileSync(path.join(root, f), 'utf8'));
}

const minify = (css) => css.replace(/\s*\n\s*/g, '').replace(/;?\}/g, '}').replace(/\s*([{;,])\s*/g, '$1').replace(/:\s+/g, ':');

/** Salla's components first, so the theme's own rules keep winning over them. */
function buildNightCss(appCss) {
  const seen = new Set();
  return minify([...componentCss(), appCss].map((css) => nightRules(css, seen).toString()).join('\n'));
}

class NightCssPlugin {
  apply(compiler) {
    const { Compilation, sources } = compiler.webpack;
    compiler.hooks.thisCompilation.tap('NightCssPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: 'NightCssPlugin', stage: Compilation.PROCESS_ASSETS_STAGE_REPORT },
        () => {
          const app = compilation.getAsset('app.css');
          if (app) compilation.emitAsset('night.css', new sources.RawSource(buildNightCss(app.source.source().toString())));
        },
      );
    });
  }
}

module.exports = { NightCssPlugin, buildNightCss, remapBackground: (v) => remap(v, background), remapText: (v) => remap(v, text) };
