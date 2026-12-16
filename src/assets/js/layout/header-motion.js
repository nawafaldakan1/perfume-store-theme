// Header motion: cart feedback only. Presentational — never touches
// salla-cart-summary internals, only toggles a class on its host.
// Events (node_modules/@salla.sa/twilight/types/event/cart.d.ts):
//   salla.cart.event.onItemAdded(cb), salla.cart.event.onUpdated(cb)

const BUMP_CLASS = 'mp-cart-bump';
const BUMP_MS = 600;

export function initHeaderMotion() {
  let timer = null;
  let lastCount = null;
  let alive = true;
  let lastBump = 0;

  const bump = () => {
    if (!alive) return;
    const now = Date.now();
    // onItemAdded and onUpdated both fire for one add: bump once
    if (now - lastBump < BUMP_MS) return;
    lastBump = now;
    try {
      const host = document.querySelector('salla-cart-summary');
      if (!host) return;
      host.classList.remove(BUMP_CLASS);
      // force reflow so a repeated add restarts the animation
      void host.offsetWidth;
      host.classList.add(BUMP_CLASS);
      clearTimeout(timer);
      timer = setTimeout(() => host.classList.remove(BUMP_CLASS), BUMP_MS);
    } catch (e) {
      console.warn('[theme] header motion bump', e);
    }
  };

  try {
    const cartEvents = window.salla?.cart?.event;
    if (!cartEvents) return { destroy() {} };

    // item added -> bump
    cartEvents.onItemAdded?.(() => bump());

    // count increased by other means (quick add, bundles) -> bump once
    cartEvents.onUpdated?.((summary) => {
      const count = Number(summary?.count);
      if (!Number.isFinite(count)) return;
      if (lastCount !== null && count > lastCount) bump();
      lastCount = count;
    });
  } catch (e) {
    console.warn('[theme] header motion init', e);
  }

  return {
    destroy() {
      // Twilight event API exposes no unsubscribe; guard the handlers instead.
      alive = false;
      clearTimeout(timer);
      document.querySelector('salla-cart-summary')?.classList.remove(BUMP_CLASS);
    },
  };
}

export default initHeaderMotion;
