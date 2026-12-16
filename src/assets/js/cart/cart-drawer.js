/**
 * Slide-out cart. A view over Salla's cart API: every change goes through
 * salla.cart.*, and the drawer redraws from what the server answers.
 */
const CLOSE_MS = 420;

const optionText = (options) => (options || []).flatMap((o) => {
  if (o.type === 'splitter' || ['image', 'file', 'map'].includes(o.type)) return [];
  if (o.details?.length) return o.details.filter((d) => d.is_selected).map((d) => d.name);
  return o.value ? [String(o.value)] : [];
}).join('، ');

const lineTotal = (item) => (item.detailed_offers?.length ? item.total_special_price : item.total);

export function initCartDrawer() {
  const root = document.querySelector('[data-mp-cart]');
  const cart = window.salla?.cart;
  if (!root || !cart) return null;

  const $ = (s, el = root) => el.querySelector(s);
  const panel = $('.mp-cart__panel');
  const list = $('[data-items]');
  const template = $('[data-row]');
  const page = document.querySelector('.app-inner');
  const money = (v) => window.salla.money(v);

  let opener = null;
  let open = false;
  let hideTimer = 0;
  let request = 0; // only the newest answer is drawn
  let state = null;

  /* ---------------------------------------------------------------- drawing */
  const drawShipping = (bar) => {
    const box = $('[data-shipping]');
    box.hidden = !bar; // the store has no free-shipping rule
    if (!bar) return;
    const percent = bar.has_free_shipping ? 100 : Math.min(100, Math.max(0, Number(bar.percent) || 0));
    box.classList.toggle('is-free', !!bar.has_free_shipping);
    $('[data-shipping-text]').innerHTML = bar.has_free_shipping
      ? window.salla.lang.get('pages.cart.has_free_shipping')
      : window.salla.lang.get('pages.cart.free_shipping_alert', { amount: money(bar.remaining) });
    const track = $('.mp-cart__track');
    track.setAttribute('aria-valuenow', Math.round(percent));
    track.style.setProperty('--fill', percent / 100);
  };

  const drawRow = (item) => {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.id = item.id;
    row.querySelectorAll('[data-url]').forEach((a) => { if (item.url) a.href = item.url; });
    const img = $('img', row);
    if (item.product_image) img.src = item.product_image; else img.remove();
    $('[data-name]', row).textContent = item.product_name || '';
    const options = optionText(item.options);
    $('[data-options]', row).textContent = options;
    $('[data-options]', row).hidden = !options;
    $('[data-quantity]', row).textContent = window.salla.helpers.number(item.quantity);
    $('[data-price]', row).innerHTML = money(lineTotal(item));
    $('[data-qty]', row).hidden = !!item.is_hidden_quantity;
    $('[data-step="-1"]', row).disabled = item.quantity <= 1;
    $('[data-step="1"]', row).disabled = !!item.max_quantity && item.quantity >= item.max_quantity;
    const name = item.product_name || '';
    const remove = $('[data-remove]', row);
    remove.setAttribute('aria-label', `${remove.textContent} ${name}`);
    return row;
  };

  const draw = (data) => {
    state = data;
    const items = data.items || [];
    // Keep keyboard users where they were after the list is rebuilt.
    const active = list.contains(document.activeElement) ? document.activeElement : null;
    const key = active && {
      id: active.closest('[data-id]')?.dataset.id,
      sel: active.dataset.step ? `[data-step="${active.dataset.step}"]` : '[data-remove]',
    };
    list.replaceChildren(...items.map(drawRow));
    if (key) {
      const again = $(`[data-id="${key.id}"] ${key.sel}:not(:disabled)`, list)
        || $(`[data-id="${key.id}"] [data-remove]`, list);
      (again || panel).focus({ preventScroll: true });
    }
    const count = data.count ?? items.length;
    $('[data-count]').textContent = count ? `(${window.salla.helpers.number(count)})` : '';
    $('[data-empty]').hidden = items.length > 0;
    $('[data-foot]').hidden = items.length === 0;
    $('[data-total]').innerHTML = money(data.total);
    drawShipping(items.length ? data.free_shipping_bar : null);
  };

  const load = async () => {
    const id = ++request;
    root.classList.add('is-loading');
    try {
      const res = await cart.api.details(null, ['options']);
      if (id !== request) return;
      draw(res.data.cart);
      $('[data-error]').hidden = true;
    } catch (e) {
      if (id !== request) return;
      // A visitor who never added anything has no cart yet: that is "empty", not an error.
      if (!state && !Number(window.salla.storage?.get('cart.summary.count'))) draw({ items: [], count: 0, total: 0 });
      else {
        $('[data-error]').hidden = false;
        $('[data-foot]').hidden = false; // the cart page link stays reachable
      }
    } finally {
      if (id === request) root.classList.remove('is-loading');
    }
  };

  /* ------------------------------------------------------------- open/close */
  const show = () => {
    load();
    if (open) return;
    open = true;
    opener = document.activeElement;
    clearTimeout(hideTimer);
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.setProperty('--mp-scrollbar', `${bar}px`);
    document.body.classList.add('mp-cart-open'); // overflow hidden also pauses Lenis
    root.hidden = false;
    void root.offsetWidth; // start the slide from the closed position
    root.classList.add('is-open');
    if (page) page.inert = true;
    panel.focus({ preventScroll: true });
  };

  const hide = () => {
    if (!open) return;
    open = false;
    root.classList.remove('is-open');
    document.body.classList.remove('mp-cart-open');
    if (page) page.inert = false;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    hideTimer = setTimeout(() => { root.hidden = true; }, CLOSE_MS);
  };

  /* ---------------------------------------------------------------- actions */
  const change = async (row, action) => {
    if (row.classList.contains('is-busy')) return;
    row.classList.add('is-busy');
    try { await action(); } catch (e) { /* Salla shows the reason; load() restores the true numbers */ }
    await load();
    row.classList.remove('is-busy');
  };

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) { hide(); return; }
    if (event.target.closest('[data-checkout]')) {
      hide(); // guests get Salla's login window, which must not sit behind the drawer
      cart.submit();
      return;
    }
    const row = event.target.closest('[data-id]');
    const item = row && (state?.items || []).find((i) => String(i.id) === row.dataset.id);
    if (!item) return;
    const step = Number(event.target.closest('[data-step]')?.dataset.step);
    if (step) change(row, () => cart.updateItem({ id: item.id, quantity: item.quantity + step }));
    else if (event.target.closest('[data-remove]')) change(row, () => cart.deleteItem(item.id));
  });

  document.addEventListener('keydown', (event) => {
    if (!open) return;
    if (event.key === 'Escape') { hide(); return; }
    if (event.key !== 'Tab') return;
    const stops = [...panel.querySelectorAll('a[href]:not([tabindex="-1"]), button:not(:disabled)')].filter((el) => el.offsetParent);
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    const at = document.activeElement;
    if (event.shiftKey && (at === first || at === panel)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && at === last) { event.preventDefault(); first.focus(); }
  });

  // The header icon is a normal link to the cart page: only a plain click is taken over.
  document.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('salla-cart-summary a');
    if (!link || window.salla.mobile?.isSpaWebview?.()) return;
    event.preventDefault();
    $('[data-cart-link]').href = link.href; // carries the branch parameters Salla adds
    show();
  });

  cart.event.onItemAdded(() => show());

  return { show, hide };
}
