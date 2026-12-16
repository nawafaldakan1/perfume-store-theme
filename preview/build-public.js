// Static copy of the preview for GitHub Pages: node preview/build-public.js <output folder>
// Relative paths, a "demo" notice, no search indexing, and no working phone links.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || 'preview-site');
fs.mkdirSync(path.join(out, 'public'), { recursive: true });

const used = /^(app|home|product)\.(js|css)(\.LICENSE\.txt)?$|^night\.css$|^(cart-drawer|header-motion|product-motion|scent-hero|scent-profile|three|motion|\d+)\./;
fs.readdirSync(path.join(root, 'public')).filter((f) => used.test(f))
  .forEach((f) => fs.copyFileSync(path.join(root, 'public', f), path.join(out, 'public', f)));

for (const name of ['home', 'summer', 'winter']) {
  for (const lang of ['', '-en']) {
    const notice = lang ? 'Demo only: products, prices and contact details are samples. Orders do not work.' : 'معاينة تجريبية: المنتجات والأسعار وبيانات التواصل أمثلة، والشراء لا يعمل.';
    const html = fs.readFileSync(path.join(__dirname, `${name}${lang}.html`), 'utf8')
      .replace(/(href|src)="\/public\//g, '$1="public/')
      .replace('<meta charset="UTF-8">', '<meta charset="UTF-8"><meta name="robots" content="noindex">')
      .replace(/href="https:\/\/wa\.me\/\d+"\s*target="_blank" rel="noopener"/g, 'href="#"')
      .replace(/\+966500000000/g, '+966 5X XXX XXXX')
      .replace(/(<header class="pv)/, `<p style="margin:0;padding:8px 16px;background:#2B2826;color:#F9F6F0;font-size:14px;line-height:1.6;text-align:center">${notice}</p>$1`);
    if (/966500000000|"\/public\//.test(html)) throw new Error(`${name}${lang}: leftover phone or absolute path`);
    fs.writeFileSync(path.join(out, `${name}${lang}.html`), html);
    if (name === 'home' && !lang) fs.writeFileSync(path.join(out, 'index.html'), html);
  }
}
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.copyFileSync(path.join(root, 'licenses', 'raed-MIT.txt'), path.join(out, 'raed-MIT.txt'));
fs.writeFileSync(path.join(out, 'README.md'), '# Perfume store preview\n\nDemo pages only: products, prices and contact details are samples, and orders do not work.\n\nBased on Salla\'s [Raed](https://github.com/SallaApp/theme-raed) theme ([MIT](raed-MIT.txt)).\n');
console.log(out);
