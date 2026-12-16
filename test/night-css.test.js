const test = require('node:test');
const assert = require('node:assert');
const { buildNightCss, remapBackground, remapText } = require('../webpack/night-css');

test('surfaces go dark, text goes light, transparent veils stay', () => {
  assert.strictEqual(remapBackground('#fff'), '#25211e');
  assert.strictEqual(remapText('#1f2937'), '#f3ede3');
  assert.strictEqual(remapBackground('rgba(0,0,0,.6)'), 'rgba(0,0,0,.6)');
  assert.strictEqual(remapBackground('rgba(255,255,255,0.1)'), 'rgba(255,255,255,0.1)');
  assert.strictEqual(remapText('#fff'), '#fff');
});

test('every rule is scoped to night mode and covers Salla components and RTL', () => {
  const css = buildNightCss('.x{background:#fff}[dir=rtl] .y{color:#111}');
  assert.match(css, /html\.mp-night \.x\{background:#25211e\}/);
  assert.match(css, /html\.mp-night\[dir=rtl\] \.y\{color:#f3ede3\}/);
  assert.match(css, /\.s-modal/);
  require('postcss').parse(css).walkRules((r) => r.selectors.forEach((s) => assert.ok(s.startsWith('html.mp-night'), s)));
});
