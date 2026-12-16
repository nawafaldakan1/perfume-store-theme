/**
 * Motion core: GSAP + ScrollTrigger + Lenis smooth scroll, plus an opt-in
 * [data-reveal] helper. Call initMotion() once after `theme::ready`; repeated
 * calls return the same object.
 *
 * Contract (docs/redesign-spec.md): { lenis|null, gsap, ScrollTrigger, reduced }
 * also attached to window.mpMotion.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { prefersReducedMotion, isTouch } from './capability';

let cached = null;

// Overlays that own their own scrolling. Wheel/touch events inside these are
// left to the browser so Lenis never hijacks a modal, drawer or filter panel.
const LENIS_PREVENT = [
  'salla-modal',
  'salla-search',
  'salla-login-modal',
  'salla-offer-modal',
  'salla-localization-modal',
  '.s-modal-wrapper',
  '.mm-ocd',
  '.swal2-container',
  '[data-lenis-prevent]',
  '.filters-wrapper',
  'salla-filters',
].join(', ');

// Classes that indicate a scroll lock is active on <html>/<body>.
const LOCK_CLASS = /modal|overflow-hidden|mm-ocd-opened|swal2-shown|filters-opened/;

const debounce = (fn, wait) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
};

const headerOffset = () => {
  const header = document.querySelector('.store-header') || document.querySelector('header');
  return header ? header.getBoundingClientRect().height : 0;
};

/**
 * Stop Lenis whenever something locks page scroll (Salla modals, mmenu,
 * SweetAlert), and resume when the lock is released.
 */
function watchScrollLocks(lenis) {
  const html = document.documentElement;
  const body = document.body;

  const isLocked = (el) => {
    if (!el) return false;
    // Ignore Lenis' own state classes (lenis-stopped etc.) when testing.
    const cls = (el.className && typeof el.className === 'string' ? el.className : '')
      .split(/\s+/)
      .filter((c) => !c.startsWith('lenis'))
      .join(' ');
    if (LOCK_CLASS.test(cls)) return true;
    // Inline style only: html.lenis-stopped sets overflow:hidden itself, so
    // checking computed style on <html> would latch Lenis in the stopped state.
    if (el === html) return el.style.overflow === 'hidden' || el.style.overflowY === 'hidden';
    const cs = getComputedStyle(el);
    return cs.overflow === 'hidden' || cs.overflowY === 'hidden';
  };

  const sync = () => {
    if (isLocked(html) || isLocked(body)) lenis.stop();
    else lenis.start();
  };

  const observer = new MutationObserver(sync);
  const opts = { attributes: true, attributeFilter: ['class', 'style'] };
  observer.observe(html, opts);
  if (body) observer.observe(body, opts);
  sync();
  return observer;
}

/**
 * Same-page anchors: scroll with Lenis and offset by the header height.
 * Links without a matching target keep native behaviour (e.g. "#mobile-menu"
 * is handled by mmenu, which we must not intercept).
 */
function bindAnchors(lenis) {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    if (!hash || hash === '#') return;

    let target = null;
    try {
      target = document.getElementById(decodeURIComponent(hash.slice(1))) || document.querySelector(hash);
    } catch (e) {
      return; // invalid selector: leave to the browser
    }
    if (!target) return;
    // Do not take over links meant for menus / modals / tabs.
    if (link.closest('.mm-ocd, salla-modal, .s-modal-wrapper') || link.hasAttribute('data-no-lenis')) return;

    event.preventDefault();
    lenis.scrollTo(target, { offset: -headerOffset() });
    if (history.pushState) history.pushState(null, '', hash);
  });
}

/** Keep ScrollTrigger positions correct as async content changes page height. */
function bindRefresh() {
  const refresh = debounce(() => ScrollTrigger.refresh(), 200);
  const main = document.getElementById('main-content');
  if (main && 'ResizeObserver' in window) {
    new ResizeObserver(refresh).observe(main);
  }
  if (document.readyState === 'complete') refresh();
  else window.addEventListener('load', refresh, { once: true });
}

/**
 * Opt-in reveals. Only elements carrying [data-reveal] animate:
 *  - data-reveal="lines": children with [data-reveal-line] slide up + fade, staggered
 *  - data-reveal="fade":  the element itself fades in
 * The hidden state is added by JS (.mp-reveal-pending), so content stays
 * visible if this script never runs.
 */
function initReveals(reduced) {
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    if (el.dataset.revealBound) return;
    el.dataset.revealBound = '1';

    const type = el.getAttribute('data-reveal');
    const lines = type === 'lines' ? el.querySelectorAll('[data-reveal-line]') : null;
    const targets = type === 'lines' ? lines : [el];
    if (!targets || !targets.length) return;

    if (reduced) {
      gsap.set(targets, { opacity: 1, y: 0, clearProps: 'transform' });
      return;
    }

    el.classList.add('mp-reveal-pending');
    gsap.set(targets, { opacity: 0, y: type === 'lines' ? 24 : 0 });

    ScrollTrigger.create({
      trigger: el,
      start: 'top 85%',
      once: true,
      onEnter: () => {
        el.classList.remove('mp-reveal-pending');
        gsap.to(targets, {
          opacity: 1,
          y: 0,
          duration: type === 'lines' ? 0.9 : 0.8,
          ease: 'power3.out',
          stagger: type === 'lines' ? 0.08 : 0,
          clearProps: 'transform',
        });
      },
    });
  });
}

export function initMotion() {
  if (cached) return cached;

  gsap.registerPlugin(ScrollTrigger);

  const reduced = prefersReducedMotion();
  let lenis = null;

  if (reduced) {
    // Timelines still run, but consumers read `reduced` and jump to end states.
    gsap.globalTimeline.timeScale(1);
  } else if (!isTouch()) {
    lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      prevent: (node) => !!node.closest?.(LENIS_PREVENT),
    });

    // Single RAF loop: GSAP's ticker drives Lenis, Lenis feeds ScrollTrigger.
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    lenis.on('scroll', ScrollTrigger.update);

    watchScrollLocks(lenis);
    bindAnchors(lenis);
  }

  bindRefresh();
  initReveals(reduced);

  cached = { lenis, gsap, ScrollTrigger, reduced };
  window.mpMotion = cached;
  return cached;
}

export default initMotion;
