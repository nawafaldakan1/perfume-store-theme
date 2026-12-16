/** Three-line side menu and the back button. The store's own sections are read from Salla's menu. */
const CLOSE_MS = 320;

const path = (url) => {
  try {
    const u = new URL(url, window.location.href);
    return u.origin + u.pathname.replace(/\/$/, '') + u.hash;
  } catch (e) { return url; }
};

function menuLink(item) {
  const a = document.createElement('a');
  a.className = 'mp-menu__link';
  a.href = item.url || '#';
  a.textContent = item.title || '';
  return a;
}

function menuItem(item) {
  if (!item.children?.length) return menuLink(item);
  const group = document.createElement('details');
  group.className = 'mp-menu__group';
  group.setAttribute('name', 'mp-menu');
  const summary = document.createElement('summary');
  summary.className = 'mp-menu__link';
  summary.textContent = item.title || '';
  const sign = document.createElement('i');
  sign.className = 'mp-menu__sign';
  sign.setAttribute('aria-hidden', 'true');
  summary.append(sign);
  const body = document.createElement('div');
  body.className = 'mp-menu__body mp-menu__body--links';
  const all = item.url ? [{ title: window.salla.lang.get('blocks.home.display_all'), url: item.url }] : [];
  body.append(...[...all, ...item.children].map(menuItem));
  group.append(summary, body);
  return group;
}

async function fillSections(menu) {
  const slot = menu.querySelector('[data-mp-menu-items]');
  try {
    const { data } = await window.salla.api.component.getMenus();
    const known = new Set([...menu.querySelectorAll('.mp-menu__nav > a')].map((a) => path(a.href)));
    slot.append(...(data || []).filter((i) => i.children?.length || !known.has(path(i.url))).map(menuItem));
  } catch (e) {
    console.warn('[theme] side menu', e); // home, questions and contact still work
  }
}

export function initSideMenu() {
  document.querySelectorAll('[data-mp-back]').forEach((a) => a.addEventListener('click', (event) => {
    // Go back only to a page of this store; otherwise the link leads home.
    const inside = document.referrer && new URL(document.referrer).origin === window.location.origin;
    if (!inside || window.history.length < 2) return;
    event.preventDefault();
    window.history.back();
  }));

  const menu = document.querySelector('[data-mp-menu]');
  if (!menu) return;
  let timer = 0;

  const show = () => {
    clearTimeout(timer);
    if (!menu.open) menu.showModal(); // the browser keeps focus inside and returns it on close
    document.body.classList.add('mp-menu-open');
    void menu.offsetWidth;
    menu.classList.add('is-open');
  };
  const hide = () => {
    menu.classList.remove('is-open');
    document.body.classList.remove('mp-menu-open');
    clearTimeout(timer);
    timer = setTimeout(() => menu.close(), CLOSE_MS);
  };

  document.querySelectorAll('[data-mp-menu-open]').forEach((b) => b.addEventListener('click', show));
  menu.addEventListener('cancel', (event) => { event.preventDefault(); hide(); });
  menu.addEventListener('close', () => { menu.classList.remove('is-open'); document.body.classList.remove('mp-menu-open'); });
  menu.addEventListener('click', (event) => {
    if (event.target === menu || event.target.closest('[data-mp-menu-close], a[href]')) hide();
  });
  // Older browsers ignore <details name>: keep one group open.
  menu.addEventListener('toggle', (event) => {
    if (!event.target.open || !event.target.matches('.mp-menu__nav > .mp-menu__group, [data-mp-menu-items] > .mp-menu__group')) return;
    menu.querySelectorAll('.mp-menu__nav > .mp-menu__group[open], [data-mp-menu-items] > .mp-menu__group[open]')
      .forEach((d) => { if (d !== event.target) d.open = false; });
  }, true);

  fillSections(menu);
}
