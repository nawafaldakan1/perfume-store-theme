// Renders the theme's real partials into one small connected shop:
//   home.html, summer.html, winter.html (Arabic) and *-en.html, with an in-memory stand-in for Salla's API.
// Products, prices, phone numbers and accounts here are placeholders; the real ones come from the Salla store.
// Usage: node preview/render-shop.js <path to the "twig" npm package>
const fs = require('fs');
const path = require('path');
const Twig = require(path.resolve(process.argv[2] || 'node_modules/twig'));

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, 'src/views', p), 'utf8');
let n = 0;

['bottle', 'social-links'].forEach((p) => Twig.twig({ id: `pages.partials.${p}`, allowInlineIncludes: true, data: read(`pages/partials/${p}.twig`) }));

for (const lang of ['ar', 'en']) {
  const ar = lang === 'ar';
  const t = (a, e) => (ar ? a : e);
  const file = (name) => `${name}${ar ? '' : '-en'}.html`;
  const dict = JSON.parse(fs.readFileSync(path.join(root, `src/locales/${lang}.json`), 'utf8'));
  let page = 'index';
  Twig.extendFilter('asset', (f) => `/public/${f}`);
  Twig.extendFunction('trans', (k) => k.split('.').reduce((o, p) => o?.[p], dict) ?? k);
  Twig.extendFunction('link', (p) => (p === '/' ? file('home') : '#cart-page'));
  Twig.extendFunction('is_page', (p) => p === page);

  const settings = {
    bottle_label: 'LOGO',
    contact_hours: t('السبت إلى الخميس\n10 صباحًا – 10 مساءً', 'Saturday to Thursday\n10 am – 10 pm'),
    contact_address: t('اكتب عنوان متجرك هنا', 'Your store address'),
    contact_map: '#',
    menu_faq: t(
      'كيف أعرف رسوم الشحن؟\nتظهر الرسوم عند إتمام الطلب بعد اختيار عنوانك وشركة الشحن.\n\nما طرق الدفع المتاحة؟\nتظهر كل الطرق المتاحة في صفحة إتمام الطلب قبل الدفع.\n\nكيف أتابع طلبي؟\nسجّل دخولك وافتح «طلباتي» لتعرف حالة الطلب.',
      'How much is shipping?\nYou see the cost at checkout, after choosing your address and carrier.\n\nHow can I pay?\nEvery available method is listed at checkout before you pay.\n\nWhere is my order?\nSign in and open “My orders” to see its status.'),
  };
  const store = {
    contacts: { whatsapp: '+966500000000', email: 'care@example.com' },
    social: { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/', snapchat: 'https://www.snapchat.com/' },
  };
  const theme = { settings: { get: (k, d) => settings[k] ?? d } };
  const render = (p, data = {}) => Twig.twig({ id: `${p}#${n++}`, allowInlineIncludes: true, data: read(p).replace(/component\.products\|map\([^}]*\)\|join\(','\)/, "'1,2'") })
    .render({ store, theme, componentId: 'preview', position: 0, ...data });

  const cur = t('ر.س', 'SAR');
  const perfumes = {
    summer: {
      id: 1, price: 389, colors: ['#FBF4DC', '#F3D98A'], name: t('العطر الصيفي', 'Summer Perfume'),
      short: t('حمضي ومنعش للنهار الحار', 'Citrus and clean, for hot days'),
      desc: t('برغموت وليمون في البداية، ثم زهر البرتقال، ويبقى منه مسك خفيف.', 'Bergamot and lemon first, then orange blossom, leaving a light musk.'),
      fields: ar
        ? [['النفحات العليا', 'برغموت، ليمون'], ['نفحات القلب', 'زهر البرتقال، نعناع'], ['النفحات الأساسية', 'مسك أبيض، أرز'], ['الثبات', '5 - 7'], ['الفوحان', 'متوسط'], ['الموسم', 'الصيف / النهار']]
        : [['Top notes', 'Bergamot, Lemon'], ['Heart notes', 'Orange blossom, Mint'], ['Base notes', 'White musk, Cedar'], ['Longevity', '5 - 7'], ['Sillage', 'Moderate'], ['Season', 'Summer / Day']],
    },
    winter: {
      id: 2, price: 449, colors: ['#EFE4D4', '#A55C28'], name: t('العطر الشتوي', 'Winter Perfume'),
      short: t('دافئ وعميق لليالي الباردة', 'Warm and deep, for cold nights'),
      desc: t('زعفران وهيل في البداية، ثم ورد دمشقي، ويبقى منه عود وعنبر.', 'Saffron and cardamom first, then Damask rose, leaving oud and amber.'),
      fields: ar
        ? [['النفحات العليا', 'زعفران، هيل'], ['نفحات القلب', 'ورد دمشقي'], ['النفحات الأساسية', 'عود، عنبر'], ['الثبات', '10 - 12'], ['الفوحان', 'قوي'], ['الموسم', 'الشتاء / الليل']]
        : [['Top notes', 'Saffron, Cardamom'], ['Heart notes', 'Damask rose'], ['Base notes', 'Oud, Amber'], ['Longevity', '10 - 12'], ['Sillage', 'Strong'], ['Season', 'Winter / Night']],
    },
  };
  const photo = ({ colors: [bg, juice] }) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 440'><rect width='400' height='440' fill='${bg}'/><rect x='165' y='66' width='70' height='62' rx='3' fill='#2B2826'/><rect x='172' y='128' width='56' height='18' fill='#C5A059'/><rect x='110' y='146' width='180' height='224' rx='14' fill='#FFFDF9'/><rect x='122' y='178' width='156' height='180' rx='8' fill='${juice}'/><text x='200' y='278' font-family='Georgia,serif' font-size='28' letter-spacing='2' text-anchor='middle' fill='#2B2826'>LOGO</text></svg>`);
  const u = t('مل', 'ml');
  const sizes = [[1, 100], [3, 50], [2, 5]];
  const optionsOf = (p) => [{ id: 7, name: t('حجم الزجاجة', 'Bottle size'), type: 'single-option', required: true, details: sizes.map(([k, ml], i) => ({ id: p.id * 10 + k, name: `${ml} ${u}`, is_selected: !i })) }];
  const catalog = Object.entries(perfumes).map(([key, p]) => ({ key, id: p.id, name: p.name, image: photo(p), url: file(key), fields: p.fields.map(([name, value]) => ({ name, value })), sizes: Object.fromEntries(optionsOf(p)[0].details.map((d, i) => [d.id, { name: d.name, price: [p.price, Math.round(p.price * 0.66), 35][i] }])) }));

  const mock = `<script>
if(/force3d/.test(location.search)){const m=matchMedia.bind(window);window.matchMedia=q=>/reduced-motion/.test(q)?m('(max-width:0px)'):m(q)}
(() => {
  const FREE = 499, shop = ${JSON.stringify(catalog)}, KEY = 'preview-cart', on = { added: [], updated: [] };
  let items = []; try { items = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (e) {}
  const productOf = (o) => shop.find((p) => p.sizes[o]);
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 250));
  const row = ({ o, quantity }) => { const p = productOf(o); return { id: o, quantity, max_quantity: 5, total: quantity * p.sizes[o].price, product_name: p.name, product_image: p.image, url: p.url, options: [{ name: '', details: [{ name: p.sizes[o].name, is_selected: true }] }] }; };
  const cart = () => { const rows = items.map(row), total = rows.reduce((s, i) => s + i.total, 0); return { items: rows, count: rows.reduce((s, i) => s + i.quantity, 0), total, free_shipping_bar: { minimum_amount: FREE, has_free_shipping: total >= FREE, percent: Math.min(100, total / FREE * 100), remaining: Math.max(0, FREE - total) } }; };
  const badge = () => document.querySelectorAll('[data-cart-count]').forEach((e) => { e.textContent = cart().count; });
  const changed = () => { sessionStorage.setItem(KEY, JSON.stringify(items)); badge(); on.updated.forEach((f) => f(cart())); };
  document.addEventListener('DOMContentLoaded', badge);
  const any = () => new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : any(), apply: () => undefined });
  const words = { has_free_shipping: ${JSON.stringify(t('حصلت على الشحن المجاني', 'You get free shipping'))}, free_shipping_alert: ${JSON.stringify(t('باقي :a على الشحن المجاني', 'Spend :a more for free shipping'))} };
  const real = {
    onReady: (f) => f && setTimeout(f), log() {}, money: (v) => v + ' ${cur}',
    helpers: { number: (x) => String(x) }, storage: { get: (k, d) => d ?? null, set() {} },
    config: { get: (k) => k === 'page.slug' ? document.body.dataset.slug : k === 'theme.is_rtl' ? ${ar} : null },
    lang: { onLoaded: (f) => f(), get: (k, p) => (words[k.split('.').pop()] || k).replace(':a', p?.amount), addBulk() {} },
    api: {
      withoutNotifier: (f) => f(),
      component: { getMenus: () => wait({ data: shop.map((p) => ({ title: p.name, url: p.url })) }) },
      metadata: { fetchValues: (_, id) => wait({ data: [{ sections: [{ fields: shop.find((p) => p.id === +id).fields }] }] }) },
      product: { request: (e, p) => wait({ data: { price: productOf(p.options[7]).sizes[p.options[7]].price } }) },
    },
    product: { event: any(), api: { fetch: () => wait({ data: shop.map((p) => ({ id: p.id, name: p.name, url: p.url, status: 'sale', type: 'product', has_options: true, price: Object.values(p.sizes)[0].price })) }) } },
    cart: {
      api: { details: () => wait({ data: { cart: cart() } }) }, submit() { window.__submitted = true; },
      event: { onItemAdded: (f) => on.added.push(f), onUpdated: (f) => on.updated.push(f) },
      async addItem(p) { await wait(); const o = p.options[7], hit = items.find((i) => i.o === o); if (hit) hit.quantity++; else items.push({ o, quantity: 1 }); changed(); on.added.forEach((f) => f({}, p.id)); },
      async updateItem({ id, quantity }) { await wait(); items.find((x) => x.o === id).quantity = quantity; changed(); },
      async deleteItem(id) { await wait(); items = items.filter((x) => x.o !== id); changed(); },
    },
  };
  window.imageZoom = ''; window.header_is_sticky = ''; window.enable_more_menu = ''; window.can_access_wallet = false;
  window.salla = new Proxy(real, { get: (t, k) => k in t ? t[k] : any() });
})();
</script>`;

  const layout = (name, title, body, script) => {
    page = name === 'home' ? 'index' : 'product.single';
    return `<!DOCTYPE html>
<html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${title}</title>
<link rel="stylesheet" href="/public/app.css">
${render('pages/partials/night-head.twig')}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Playfair+Display:wght@400;500&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<style>:root{--font-main:'IBM Plex Sans Arabic';--color-primary:#2B2826;--color-primary-reverse:#fff}body{font-family:var(--font-main),sans-serif;background:#fff}body[data-slug=index]{background:#F9F6F0}html.mp-night body{background:#1B1816}html.mp-night body[data-slug=index]{background:#171412}
.pv{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;max-width:1280px;margin:0 auto;padding:12px 16px;color:#2B2826}html.mp-night .pv{color:#F3EDE3}.pv>div{display:flex;align-items:center;gap:4px;flex:1}.pv>div:last-child{justify-content:flex-end}.pv-logo{font:500 22px 'Playfair Display',serif;letter-spacing:.08em}.pv-link{display:flex;align-items:center;justify-content:center;min-width:44px;height:44px;padding:0 8px;white-space:nowrap}salla-cart-summary{width:auto!important;height:auto!important;flex:none}
.pv-size{display:flex;gap:8px;margin-top:10px}.pv-size label{flex:1;border:1px solid #E4DCCD;border-radius:2px;padding:14px;text-align:center;cursor:pointer}.pv-size label:has(:checked){border-color:#2B2826;box-shadow:inset 0 0 0 1px #2B2826}.pv-size input{position:absolute;opacity:0}html.mp-night .pv-size label{border-color:#3F3832}html.mp-night .pv-size label:has(:checked){border-color:#F3EDE3;box-shadow:inset 0 0 0 1px #F3EDE3}</style>
${mock}</head>
<body id="app" class="theme-raed overflow-x-hidden" data-slug="${page}"><div class="app-inner flex flex-col min-h-full">
<header class="pv store-header"><div>${render('pages/partials/menu-button.twig')}</div><a class="pv-logo" href="${file('home')}">LOGO</a><div>
<a class="pv-link" href="${name}${ar ? '-en' : ''}.html" lang="${ar ? 'en' : 'ar'}">${ar ? 'EN' : 'ع'}</a>${render('pages/partials/night-toggle.twig')}<salla-cart-summary><a class="pv-link" href="#cart-page">${dict.blocks.header.cart} (<span data-cart-count>0</span>)</a></salla-cart-summary></div></header>
<main id="main-content">${body}</main></div>
${render('pages/partials/cart-drawer.twig')}
${render('pages/partials/side-menu.twig')}
${render('pages/partials/whatsapp-button.twig')}
<script defer src="/public/app.js"></script><script defer src="/public/${script}.js"></script></body></html>`;
  };

  const hero = ar ? {
    title_start: 'يبدأ بالبرغموت،', title_end: 'وينتهي بالعود.', subtitle: 'عطر واحد يتغيّر على بشرتك من الصباح إلى المساء.', cta_text: 'اكتشف العطر',
    top_name: 'البرغموت', top_desc: 'حمضيّ مشرق، أول ما تشمّه بعد الرشّ.', heart_name: 'الورد الدمشقي', heart_desc: 'يتفتّح حين تهدأ الحمضيات، ويبقى معك ساعات.', base_name: 'العود', base_desc: 'دافئ وخشبيّ، الأثر الذي يبقى على ملابسك.',
  } : {
    title_start: 'Bergamot first,', title_end: 'oud by nightfall.', subtitle: 'One perfume that keeps changing on your skin from morning to evening.', cta_text: 'Explore the Scent',
    top_name: 'Bergamot', top_desc: 'Bright and citrusy. The first thing you smell after spraying.', heart_name: 'Damask Rose', heart_desc: 'Opens as the citrus settles, and stays for hours.', base_name: 'Agarwood', base_desc: 'Warm and woody. The trace left on your clothes.',
  };
  const home = render('components/home/hero-scent.twig', { component: { ...hero, cta_url: '#perfumes' } })
    + render('components/home/two-perfumes.twig', { component: {
      summer_name: perfumes.summer.name, summer_desc: perfumes.summer.short, summer_url: file('summer'),
      winter_name: perfumes.winter.name, winter_desc: perfumes.winter.short, winter_url: file('winter') } })
    + render('components/home/price-list.twig', { component: { title: t('قائمة الأسعار', 'Price list'), products: [1, 2], categories: [] } });
  fs.writeFileSync(path.join(__dirname, file('home')), layout('home', t('معاينة المتجر', 'Shop preview'), home, 'home'));

  for (const [key, p] of Object.entries(perfumes)) {
    page = 'product.single';
    const product = { id: p.id, has_metadata: true, tags: [] };
    const part = (f) => render(`pages/partials/product/${f}.twig`, { product });
    const options = optionsOf(p);
    const body = `<div class="container container--product-details" style="padding-block:12px 96px"><div class="flex flex-col items-start md:flex-row" id="product-${p.id}">
<div class="sidebar md:sticky top-24 w-full md:!w-2/4 rtl:ml-8 ltr:mr-8 mb-5 md:mb-0 shrink-0"><img src="${photo(p)}" alt="" style="width:100%;border-radius:4px"></div>
<div class="main-content w-full md:w-2/4"><h1 data-testid="store-product-title" class="text-xl md:text-2xl leading-10 font-bold mb-2">${p.name}</h1><p class="font-bold text-xl mb-4">${p.price} ${cur}</p><p class="leading-7 mb-6">${p.desc}</p>
${part('scent-notes')}${part('scent-profile')}
<form class="form product-form" onsubmit="event.preventDefault();salla.cart.addItem({id:${p.id},quantity:1,options:{7:+this.elements['options[7]'].value}})">
<section class="bg-white mb-5"><salla-product-options options='${JSON.stringify(options)}'><b>${options[0].name}</b><div class="pv-size">${options[0].details.map((d) => `<label><input type="radio" name="options[7]" value="${d.id}" ${d.is_selected ? 'checked' : ''}>${d.name}</label>`).join('')}</div></salla-product-options></section>
${part('sample-card')}
<button class="btn btn--primary w-full" style="padding:16px;border-radius:2px">${t('أضف للسلة', 'Add to cart')}</button></form></div></div></div>`;
    fs.writeFileSync(path.join(__dirname, file(key)), layout(key, p.name, body, 'product'));
  }
}
