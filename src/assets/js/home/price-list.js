/**
 * Live price list: names, prices, discounts and stock come from Salla's product API.
 * Adding to cart stays in <salla-add-product-button>; products with options open their page.
 */
const LIMIT = 32;

/** What one row shows. Pure, so it can be tested. */
export function priceRow(product) {
  const out = !!product.is_out_of_stock || (product.status && product.status !== 'sale');
  const onSale = !!product.is_on_sale && product.sale_price > 0;
  const from = !onSale && product.starting_price > 0;
  return {
    price: onSale ? product.sale_price : from ? product.starting_price : product.price,
    was: onSale ? product.regular_price : null,
    from,
    action: out ? 'out' : product.has_options || product.starting_price > 0 ? 'choose' : 'add',
  };
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

function money(value) {
  if (!value) return salla.config.get('store.settings.product.show_price_as_dash') ? '-' : '';
  return salla.money(value); // may contain the riyal symbol as markup
}

function buildRow(product, label) {
  const row = priceRow(product);
  const li = el('li', 'mp-prices__row');

  const name = el('a', 'mp-prices__product', product.name);
  name.href = product.url;
  if (product.subtitle) name.append(el('small', '', product.subtitle));

  const price = el('span', 'mp-prices__price');
  if (row.from) price.append(el('small', '', label.from), ' ');
  if (row.was) {
    const was = el('del');
    was.innerHTML = money(row.was);
    price.append(el('span', 'mp-sr', label.was), was, ' ');
  }
  const now = el('b');
  now.innerHTML = money(row.price);
  price.append(now);

  let action;
  if (row.action === 'out') action = el('span', 'mp-prices__out', label.out);
  else if (row.action === 'choose') {
    action = el('a', 'mp-prices__choose', label.choose);
    action.href = product.url;
  } else {
    action = el('salla-add-product-button', 'mp-prices__add', label.add);
    Object.entries({ 'product-id': product.id, 'product-status': product.status, 'product-type': product.type, fill: 'outline' })
      .forEach(([k, v]) => v != null && action.setAttribute(k, v));
  }
  if (row.action !== 'out') action.setAttribute('aria-label', `${action.textContent}: ${product.name}`);

  li.append(name, el('span', 'mp-prices__leader'), price, action);
  return li;
}

async function loadGroup(group, label) {
  const list = group.querySelector('.mp-prices__list');
  const all = group.querySelector('[data-mp-price-all]');
  const ids = group.dataset.ids.split(',').filter(Boolean);
  const message = (text, retry) => {
    const li = el('li', 'mp-prices__message', text);
    if (retry) {
      const button = el('button', 'mp-prices__choose', label.retry);
      button.type = 'button';
      button.addEventListener('click', () => loadGroup(group, label));
      li.append(' ', button);
    }
    list.replaceChildren(li);
  };

  list.setAttribute('aria-busy', 'true');
  list.replaceChildren();
  try {
    const { data = [], cursor } = await salla.api.withoutNotifier(() =>
      salla.product.api.fetch({ source: group.dataset.source, source_value: ids, limit: LIMIT }));
    if (data.length) list.replaceChildren(...data.map((p) => buildRow(p, label)));
    else message(label.empty);
    if (all) all.hidden = !cursor?.next;
  } catch (e) {
    console.warn('[theme] price list', e);
    message(label.error, true);
    if (all) all.hidden = false;
  }
  list.setAttribute('aria-busy', 'false');
}

export function initPriceList(root) {
  const d = root.dataset;
  const label = { from: d.lFrom, add: d.lAdd, choose: d.lChoose, out: d.lOut, empty: d.lEmpty, error: d.lError, retry: d.lRetry, was: d.lWas };
  const groups = [...root.querySelectorAll('[data-mp-price-group]')];
  const start = () => groups.forEach((g) => loadGroup(g, label));
  if (!('IntersectionObserver' in window)) return start();

  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    start();
  }, { rootMargin: '600px' });
  seen.observe(root);
}
