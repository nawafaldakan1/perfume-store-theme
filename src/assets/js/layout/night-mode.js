/**
 * Night mode switch. The saved choice is applied before first paint by
 * pages/partials/night-head.twig; this only handles the button.
 * Canvas scenes listen to the `mp:night` event (detail: boolean).
 */
const KEY = 'mp-night';

export const isNight = () => document.documentElement.classList.contains('mp-night');

export function initNightMode() {
  const buttons = [...document.querySelectorAll('[data-mp-night-toggle]')];
  const sheet = document.getElementById('mp-night-css');
  if (!buttons.length || !sheet) return;

  const sync = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(isNight())));
  const set = (on) => {
    document.documentElement.classList.toggle('mp-night', on);
    sheet.media = on ? 'all' : 'not all';
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* private mode: lasts for this page */ }
    sync();
    document.dispatchEvent(new CustomEvent('mp:night', { detail: on }));
  };

  buttons.forEach((b) => b.addEventListener('click', () => set(!isNight())));
  sync();
}
