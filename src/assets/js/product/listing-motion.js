/**
 * Product listing motion (category / brand / search / offers / tag pages).
 *
 * Cards entering as a response to the user's action: whenever
 * salla-products-list renders new cards (first load, filter, sort, load-more)
 * only the cards not seen before fade + rise in, staggered, max 12 per batch.
 *
 * salla-products-list renders in light DOM (no shadow root) and creates
 * `custom-salla-product-card` (the theme's card, partials/product-card.js)
 * or `salla-product-card` as a fallback, so a MutationObserver on the list
 * sees every card. The hidden state is set by JS right before animating,
 * never by CSS: if this script fails, cards stay visible.
 *
 * Presentational only: no filter / sort / pagination logic is touched.
 */

const CARD_SELECTOR = 'custom-salla-product-card, salla-product-card';
const MAX_ANIMATED = 12;

const debounce = (fn, wait) => {
  let t;
  const d = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
  d.cancel = () => clearTimeout(t);
  return d;
};

const headerHeight = () => {
  const header = document.querySelector('.store-header') || document.querySelector('header');
  return header ? header.getBoundingClientRect().height : 0;
};

export function initListingMotion(motion = {}) {
  const noop = () => {};
  try {
    const { gsap, ScrollTrigger, lenis, reduced } = motion || {};
    if (!gsap || reduced) return noop;

    const list = document.querySelector('salla-products-list');
    if (!list) return noop;

    const seen = new WeakSet();
    const cleanups = [];
    let rafId = 0;

    const refresh = debounce(() => {
      try {
        ScrollTrigger?.refresh();
      } catch (e) {
        /* ignore */
      }
    }, 250);

    const animateNew = () => {
      rafId = 0;
      const fresh = [];
      list.querySelectorAll(CARD_SELECTOR).forEach((card) => {
        // Skip nested matches (a salla-product-card inside a custom card).
        if (seen.has(card) || card.parentElement?.closest(CARD_SELECTOR)) return;
        seen.add(card);
        fresh.push(card);
      });
      if (!fresh.length) return;

      const animated = fresh.slice(0, MAX_ANIMATED);
      // Beyond the cap: appear instantly (nothing to do, they were never hidden).
      gsap.killTweensOf(animated);
      gsap.set(animated, { opacity: 0, y: 14 });
      gsap.to(animated, {
        opacity: 1,
        y: 0,
        duration: 0.5,
        ease: 'power3.out',
        stagger: 0.04,
        clearProps: 'opacity,transform',
        onInterrupt() {
          gsap.set(this.targets(), { clearProps: 'opacity,transform' });
        },
      });
      refresh();
    };

    // Coalesce bursts of mutations / events into one check per frame.
    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(animateNew);
    };

    // Cards render after `products.fetched` and fill their own markup later,
    // so watch the whole subtree; the WeakSet keeps each card to one entrance.
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes && m.addedNodes.length) {
          schedule();
          return;
        }
      }
    });
    observer.observe(list, { childList: true, subtree: true });
    cleanups.push(() => observer.disconnect());

    // Animate whatever already rendered before we attached (initial load).
    schedule();

    const onFetched = () => schedule();

    const onFiltersChanged = () => {
      schedule();
      // Bring results into view only if the list top has scrolled above the viewport.
      try {
        const top = list.getBoundingClientRect().top;
        if (top < 0 && lenis?.scrollTo) {
          lenis.scrollTo(list, { offset: -headerHeight() });
        }
      } catch (e) {
        /* ignore */
      }
      refresh();
    };

    const ev = window.salla?.event;
    if (ev?.on) {
      ev.on('salla-products-list::products.fetched', onFetched);
      ev.on('salla-filters::changed', onFiltersChanged);
      cleanups.push(() => {
        try {
          ev.off?.('salla-products-list::products.fetched', onFetched);
          ev.off?.('salla-filters::changed', onFiltersChanged);
        } catch (e) {
          /* ignore */
        }
      });
    }

    return function destroy() {
      try {
        if (rafId) cancelAnimationFrame(rafId);
        refresh.cancel();
        cleanups.forEach((fn) => fn());
        const cards = list.querySelectorAll(CARD_SELECTOR);
        gsap.killTweensOf(cards);
        gsap.set(cards, { clearProps: 'opacity,transform' });
      } catch (e) {
        /* ignore */
      }
    };
  } catch (e) {
    console.warn('[theme] listing motion', e);
    return noop;
  }
}

export default initListingMotion;
