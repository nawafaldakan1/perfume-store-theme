/**
 * Capability checks shared by the motion core and the 3D hero.
 * Every check is defensive: if an API is missing we assume the safest answer.
 */

const mq = (query) => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches;

/** User asked the OS for less motion. */
export const prefersReducedMotion = () => mq('(prefers-reduced-motion: reduce)');

/** No hover / coarse pointer: phones, tablets, most touch laptops in tablet mode. */
export const isTouch = () => mq('(hover: none), (pointer: coarse)');

/**
 * Can a WebGL2 context be created? Tested on a throwaway canvas, and the
 * context is released immediately so we do not hold a GPU slot.
 */
function hasWebGL2() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * True only when the device should get the WebGL experience:
 * WebGL2, no reduced motion, no Save-Data, >= 4GB memory and >= 4 cores
 * (unknown values count as "ok", since Safari/Firefox do not expose them).
 */
export function canRun3D() {
  if (prefersReducedMotion()) return false;

  const nav = typeof navigator !== 'undefined' ? navigator : {};
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency < 4) return false;

  return hasWebGL2();
}

/** Device pixel ratio cap for renderers: 1.25 on touch, 1.75 elsewhere. */
export function dprCap() {
  const cap = isTouch() ? 1.25 : 1.75;
  return Math.min(window.devicePixelRatio || 1, cap);
}
