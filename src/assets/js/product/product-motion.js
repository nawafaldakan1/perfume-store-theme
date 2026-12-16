/**
 * Single product page motion (presentational only).
 *
 * a. Image depth: gentle 3D tilt of the active gallery image on pointer devices.
 * b. Price-change feedback: `.mp-price-changed` for 700ms when a price text changes.
 * c. One quiet entrance for the info column header (brand, title, price) above the fold.
 *
 * Never touches the product form, options, Salla components, swiper transforms,
 * the zoom magnifier or <model-viewer>. Every part is isolated in try/catch.
 */
import { prefersReducedMotion } from '../motion/capability';

const MAX_TILT = 4; // degrees
const PRICE_CLASS = 'mp-price-changed';
const PRICE_MS = 700;

const mq = (q) => !!window.matchMedia && window.matchMedia(q).matches;
const isRtl = () => document.documentElement.dir === 'rtl';

/* ------------------------------------------------------------------ a. tilt */
function initImageTilt(reduced) {
  if (reduced || !mq('(hover: hover) and (pointer: fine)')) return null;
  // The zoom magnifier positions its glass over the image; a tilt would misalign it.
  if (window.imageZoom) return null;

  const slider = document.querySelector('salla-slider.details-slider');
  if (!slider) return null;

  let img = null;        // image currently tilted
  let rect = null;
  let frame = 0;
  let target = { x: 0, y: 0 };
  let current = { x: 0, y: 0 };
  let hovering = false;

  // Main slides are a.magnify-wrapper; <model-viewer> slides and thumbnails never match.
  const activeImage = (from) => {
    const slide = from ? from.closest?.('.magnify-wrapper.swiper-slide-active') : null;
    if (!slide || !slider.contains(slide) || slide.matches('.model-entry, .video-entry, model-viewer') || slide.querySelector('video, iframe, lite-youtube, model-viewer')) return null;
    if (slide.dataset.type && slide.dataset.type !== 'image') return null;
    return slide.querySelector(':scope > img');
  };

  const apply = () => {
    if (!img) return;
    img.style.transform = `perspective(1200px) rotateX(${current.x.toFixed(3)}deg) rotateY(${current.y.toFixed(3)}deg)`;
  };

  const reset = (el) => {
    if (!el) return;
    el.style.transform = '';
    el.classList.remove('mp-tilt-active');
  };

  const tick = () => {
    frame = 0;
    // damped follow (and damped return to 0 on leave)
    current.x += (target.x - current.x) * 0.12;
    current.y += (target.y - current.y) * 0.12;
    const settled = Math.abs(target.x - current.x) < 0.01 && Math.abs(target.y - current.y) < 0.01;
    if (settled) {
      current = { ...target };
    }
    apply();
    if (!settled) {
      frame = requestAnimationFrame(tick);
    } else if (!hovering) {
      reset(img);
      img = null;
    }
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const onEnter = (e) => {
    const next = activeImage(e && e.target);
    if (next !== img) {
      reset(img);
      current = { x: 0, y: 0 };
    }
    img = next;
    if (!img) return;
    hovering = true;
    rect = img.getBoundingClientRect();
    img.classList.add('mp-tilt-active');
  };

  const onMove = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const next = activeImage(e.target);
    if (!next) {
      if (hovering) onLeave();
      return;
    }
    if (next !== img || !hovering) onEnter(e);
    if (!img || !rect || !rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;  // -0.5..0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const dir = isRtl() ? -1 : 1;
    target = {
      x: Math.max(-1, Math.min(1, -py * 2)) * MAX_TILT,
      y: Math.max(-1, Math.min(1, px * 2)) * MAX_TILT * dir,
    };
    schedule();
  };

  const onLeave = () => {
    hovering = false;
    target = { x: 0, y: 0 };
    schedule();
  };

  // Slide changed: drop the tilt on the old image immediately.
  const onSlideChange = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    reset(img);
    img = null;
    hovering = false;
    current = { x: 0, y: 0 };
    target = { x: 0, y: 0 };
  };

  const onResize = () => { rect = img ? img.getBoundingClientRect() : null; };

  slider.addEventListener('pointermove', onMove, { passive: true });
  slider.addEventListener('pointerleave', onLeave);
  slider.addEventListener('slideChange', onSlideChange);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('scroll', onResize, { passive: true });

  return () => {
    slider.removeEventListener('pointermove', onMove);
    slider.removeEventListener('pointerleave', onLeave);
    slider.removeEventListener('slideChange', onSlideChange);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onResize);
    cancelAnimationFrame(frame);
    reset(img);
    img = null;
  };
}

/* ------------------------------------------------------- b. price feedback */
function initPriceFeedback() {
  if (typeof MutationObserver === 'undefined') return null;
  const nodes = Array.from(document.querySelectorAll('.container--product-details .total-price, .container--product-details .before-price'));
  if (!nodes.length) return null;

  const last = new WeakMap();
  const timers = new Map();
  nodes.forEach((el) => last.set(el, (el.textContent || '').trim()));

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

  const observers = nodes.map((el) => {
    const mo = new MutationObserver(() => {
      const text = (el.textContent || '').trim();
      if (text === last.get(el)) return;
      last.set(el, text);
      flag(el);
    });
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    return mo;
  });

  return () => {
    observers.forEach((mo) => mo.disconnect());
    timers.forEach((t, el) => { clearTimeout(t); el.classList.remove(PRICE_CLASS); });
    timers.clear();
  };
}

/* ------------------------------------------------------------- c. entrance */
function initEntrance(gsap, reduced) {
  if (!gsap || reduced) return null;
  const column = document.querySelector('.container--product-details .main-content');
  if (!column) return null;

  const vh = window.innerHeight || document.documentElement.clientHeight;
  const candidates = column.querySelectorAll(
    ':scope > .product-brand, :scope > h1, :scope > .product-entry__sub-title, :scope > [data-testid="store-product-price"]'
  );
  const targets = Array.from(candidates).filter((el) => {
    if (el.closest('form') || el.querySelector('form, salla-add-product-button')) return false;
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top < vh && r.bottom > 0;
  });
  if (!targets.length) return null;

  const tween = gsap.from(targets, {
    opacity: 0,
    y: 16,
    duration: 0.8,
    ease: 'power3.out',
    stagger: 0.06,
    clearProps: 'opacity,transform',
  });

  return () => {
    try { tween.progress(1).kill(); } catch (e) { /* noop */ }
    gsap.set(targets, { clearProps: 'opacity,transform' });
  };
}

/* ------------------------------------------------------------------ public */
export function initProductMotion(motion = {}) {
  const destroyers = [];
  let reduced = false;
  try {
    reduced = typeof motion.reduced === 'boolean' ? motion.reduced : prefersReducedMotion();
  } catch (e) { /* default false */ }

  const run = (name, fn) => {
    try {
      const d = fn();
      if (typeof d === 'function') destroyers.push(d);
    } catch (e) {
      console.warn(`[theme] product motion: ${name}`, e);
    }
  };

  run('tilt', () => initImageTilt(reduced));
  run('price', () => initPriceFeedback());
  run('entrance', () => initEntrance(motion.gsap, reduced));

  return function destroy() {
    destroyers.splice(0).forEach((d) => { try { d(); } catch (e) { /* noop */ } });
  };
}

export default initProductMotion;
