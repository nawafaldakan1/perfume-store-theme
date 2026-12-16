/**
 * Cart page motion (presentational only).
 *
 * Price-change feedback only: `.mp-price-changed` for 700ms when a price/total text
 * changes (quantity change, coupon, offers). No entrance animations on the cart page.
 *
 * Never touches cart forms, inputs, Salla components' state or cart.js classes.
 * Observes childList/characterData only, so toggling our own class never re-triggers.
 */

const PRICE_CLASS = 'mp-price-changed';
const PRICE_MS = 700;

// Item-level nodes updated by cart.js (updateItemInfo).
const ITEM_SELECTOR = [
  'form[id^="item-"] .item-total',
  'form[id^="item-"] .item-price',
  'form[id^="item-"] .item-regular-price',
  'form[id^="item-"] .item-original-price',
].join(', ');

// Totals rendered by <salla-cart-summary-card> (light DOM, re-rendered by Stencil).
const SUMMARY_HOST = 'salla-cart-summary-card';
const SUMMARY_SELECTORS = ['.s-cart-summary-card-bar-total', '.s-cart-summary-card-line b'];

const textOf = (el) => (el.textContent || '').trim();

export function initCartMotion() {
  const observers = [];
  const timers = new Map();

  const flag = (el) => {
    clearTimeout(timers.get(el));
    el.classList.remove(PRICE_CLASS);
    void el.offsetWidth; // restart the animation
    el.classList.add(PRICE_CLASS);
    timers.set(el, setTimeout(() => {
      el.classList.remove(PRICE_CLASS);
      timers.delete(el);
    }, PRICE_MS));
  };

  try {
    if (typeof MutationObserver === 'undefined') return () => {};

    // ---- Items: stable nodes, observe each directly ----
    document.querySelectorAll(ITEM_SELECTOR).forEach((el) => {
      let last = textOf(el);
      const mo = new MutationObserver(() => {
        const text = textOf(el);
        if (text === last) return;
        last = text;
        flag(el);
      });
      mo.observe(el, { childList: true, characterData: true, subtree: true });
      observers.push(mo);
    });

    // ---- Summary card: nodes may be (re)created, so watch the host and compare by slot ----
    const host = document.querySelector(SUMMARY_HOST);
    if (host) {
      const lastBySlot = new Map(); // "selectorIndex:i" -> text
      const scan = (allowFlag) => {
        SUMMARY_SELECTORS.forEach((sel, s) => {
          host.querySelectorAll(sel).forEach((el, i) => {
            const key = `${s}:${i}`;
            const text = textOf(el);
            const prev = lastBySlot.get(key);
            lastBySlot.set(key, text);
            // First sighting (skeleton -> loaded, new row) is not a "change".
            if (allowFlag && prev !== undefined && prev !== text && text) flag(el);
          });
        });
      };
      scan(false);
      let frame = 0;
      const mo = new MutationObserver(() => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          try { scan(true); } catch (e) { /* noop */ }
        });
      });
      mo.observe(host, { childList: true, characterData: true, subtree: true });
      observers.push(mo);
      observers.push({ disconnect: () => cancelAnimationFrame(frame) });
    }
  } catch (e) {
    console.warn('[theme] cart motion', e);
  }

  return function destroy() {
    observers.splice(0).forEach((mo) => { try { mo.disconnect(); } catch (e) { /* noop */ } });
    timers.forEach((t, el) => { clearTimeout(t); el.classList.remove(PRICE_CLASS); });
    timers.clear();
  };
}

export default initCartMotion;
