/**
 * 3D bottle hero.
 *
 * Contract (docs/redesign-spec.md):
 *   export async function mountBottleHero(rootEl, motion) -> { destroy() }
 *   motion = { gsap, ScrollTrigger, reduced, lenis } (any of them may be missing)
 *
 * Purely decorative: the canvas is aria-hidden and pointer-events:none, the
 * fallback <img> stays in the DOM, and every failure falls back to it.
 */
import { canRun3D, dprCap } from '../motion/capability';

const DEFAULT_LIQUID = '#B07A2E';
const ROT_END = Math.PI * 0.9;
const LEVEL_FROM = 0.35;
const LEVEL_TO = 0.9;
const STILL_ANGLE = 0.55; // three-quarter view: shows a side facet + front
const MAX_TILT = 0.15;

let warned = false;
function warnOnce(err) {
  if (warned) return;
  warned = true;
  console.warn('[theme] 3D hero fell back to image', err);
}

const noop = { destroy() {} };

export async function mountBottleHero(rootEl, motion = {}) {
  if (!rootEl || rootEl.__mpHero) return rootEl?.__mpHero || noop;

  const fallback = (err) => {
    rootEl.classList.add('is-fallback');
    rootEl.classList.remove('is-3d-ready');
    if (err) warnOnce(err);
  };

  if (!canRun3D()) {
    fallback();
    return noop;
  }

  const stage = rootEl.querySelector('.mp-hero__stage');
  const canvas = stage && stage.querySelector('canvas');
  if (!canvas) {
    fallback();
    return noop;
  }

  let cleanup = null;
  try {
    const [THREE, { RoomEnvironment }] = await Promise.all([
      import(/* webpackChunkName: "three" */ 'three'),
      import(/* webpackChunkName: "three" */ 'three/examples/jsm/environments/RoomEnvironment.js'),
    ]);
    cleanup = build(THREE, RoomEnvironment, rootEl, stage, canvas, motion, fallback);
  } catch (err) {
    fallback(err);
    return noop;
  }

  const api = {
    destroy() {
      try { cleanup && cleanup(); } catch (e) { /* ignore */ }
      cleanup = null;
      delete rootEl.__mpHero;
    },
  };
  rootEl.__mpHero = api;
  return api;
}

/* ------------------------------------------------------------------------ */

function roundedRect(THREE, w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function shadowTexture(THREE) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(34,29,38,0.55)');
  g.addColorStop(0.45, 'rgba(34,29,38,0.22)');
  g.addColorStop(1, 'rgba(34,29,38,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function build(THREE, RoomEnvironment, rootEl, stage, canvas, motion, fallback) {
  const { gsap, ScrollTrigger } = motion;
  const reduced = !!motion.reduced;
  const touch = window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
  const notes = Array.from(rootEl.querySelectorAll('[data-note-index]'))
    .sort((a, b) => a.dataset.noteIndex - b.dataset.noteIndex);

  // ---- Renderer -----------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !touch,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(typeof dprCap === 'function' ? dprCap() : Math.min(window.devicePixelRatio || 1, 1.5));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.15, 6.2);
  camera.lookAt(0, 0, 0);

  // ---- Environment (reflections) -----------------------------------------
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTex = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envTex;
  room.traverse?.((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  if (typeof room.dispose === 'function') room.dispose();

  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(2.5 * dir, 3, 4);
  scene.add(key);

  // ---- Materials ----------------------------------------------------------
  const liquidHex = (rootEl.dataset.liquidColor || DEFAULT_LIQUID).trim();
  let liquidColor;
  try { liquidColor = new THREE.Color(liquidHex); } catch (e) { liquidColor = new THREE.Color(DEFAULT_LIQUID); }

  // Glass: translucent + reflective rather than `transmission`. The canvas is transparent
  // (page background shows through), and three's transmission pass cannot see the page,
  // so transmission renders as a milky white block. Alpha blending reads as real glass here.
  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dfe7ea'),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    specularIntensity: 1,
    ior: 1.5,
    envMapIntensity: 1.8,
  });
  // Inner wall (back faces) gives the glass visible thickness at the edges.
  const glassBack = glass.clone();
  glassBack.side = THREE.BackSide;
  glassBack.opacity = 0.12;

  const liquid = new THREE.MeshPhysicalMaterial({
    color: liquidColor,
    // Must stay opaque (transmission 0): three only samples OPAQUE objects into the
    // transmission buffer, so a transmissive liquid would be invisible behind the glass.
    transmission: 0,
    thickness: 0.8,
    roughness: 0.12,
    ior: 1.36,
    attenuationColor: liquidColor,
    attenuationDistance: 0.9,
    envMapIntensity: 0.8,
  });

  const metal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c9c2b4'),
    metalness: 1,
    roughness: 0.25,
    envMapIntensity: 1.1,
  });
  const capMetal = metal.clone();
  capMetal.flatShading = true;

  // ---- Geometry: faceted flacon ------------------------------------------
  // Body: extruded rounded rectangle; low bevel segments give crisp facets.
  const BODY_W = 1.1;
  const BODY_H = 1.4;
  const bodyGeo = new THREE.ExtrudeGeometry(roundedRect(THREE, BODY_W, BODY_H, 0.16), {
    depth: 0.5,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.07,
    bevelSegments: 2,
    curveSegments: 5,
  });
  bodyGeo.center();
  bodyGeo.computeVertexNormals();
  const BOTTOM = -1.0;
  const bodyHalfH = BODY_H / 2 + 0.07;

  // Liquid: smaller copy, pivot at its base so scale.y == fill level.
  const LIQ_H = BODY_H - 0.14;
  const liquidGeo = new THREE.ExtrudeGeometry(roundedRect(THREE, BODY_W - 0.14, LIQ_H, 0.12), {
    depth: 0.38,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 5,
  });
  liquidGeo.center();
  liquidGeo.translate(0, LIQ_H / 2 + 0.03, 0);
  liquidGeo.computeVertexNormals();

  const neckGeo = new THREE.CylinderGeometry(0.13, 0.15, 0.12, 32);
  const collarGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.09, 48);
  const capGeo = new THREE.CylinderGeometry(0.25, 0.28, 0.44, 8, 1);

  const bottle = new THREE.Group(); // scroll + pointer rotation
  const rig = new THREE.Group();    // float + tilt
  rig.add(bottle);
  scene.add(rig);

  const body = new THREE.Mesh(bodyGeo, glass);
  body.position.y = BOTTOM + bodyHalfH;
  body.renderOrder = 2;

  const liquidMesh = new THREE.Mesh(liquidGeo, liquid);
  liquidMesh.position.y = BOTTOM + 0.11;
  liquidMesh.renderOrder = 1;

  const top = BOTTOM + bodyHalfH * 2;
  const neck = new THREE.Mesh(neckGeo, glass);
  neck.position.y = top + 0.04;
  const collar = new THREE.Mesh(collarGeo, metal);
  collar.position.y = top + 0.13;
  const cap = new THREE.Mesh(capGeo, capMetal);
  cap.position.y = top + 0.175 + 0.22;
  cap.rotation.y = Math.PI / 8;

  const bodyBack = new THREE.Mesh(bodyGeo, glassBack);
  bodyBack.position.y = body.position.y;
  bodyBack.renderOrder = 1.5;

  bottle.add(liquidMesh, bodyBack, body, neck, collar, cap);

  // Contact shadow: radial gradient on a plane, does not float.
  const shadowTex = shadowTexture(THREE);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(2.4, 1.3);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = BOTTOM - 0.12;
  scene.add(shadow);

  // ---- State --------------------------------------------------------------
  const state = { rot: 0, level: LEVEL_FROM };
  const uniforms = { uLevel: { value: LEVEL_FROM } }; // 0..1 fill level
  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  const hasScroll = !!(gsap && ScrollTrigger) && !reduced;

  if (!hasScroll) {
    state.rot = STILL_ANGLE * dir;
    state.level = reduced ? 0.7 : 0.6;
    notes.forEach((n) => n.classList.add('is-active'));
  }

  const applyLevel = (v) => {
    uniforms.uLevel.value = Math.min(1, Math.max(0, v));
    liquidMesh.scale.y = Math.max(0.001, uniforms.uLevel.value);
  };
  applyLevel(state.level);

  // ---- Notes (class toggles only, no layout reads) ------------------------
  // Thresholds are spread over the first 60% of the scrub so the base note
  // lights up while the hero is still on screen (end is 'bottom top').
  const span = 0.6;
  const thresholds = notes.map((_, i) => ((i + 1) / notes.length) * span);
  const activeFlags = notes.map(() => false);
  const syncNotes = (progress) => {
    for (let i = 0; i < notes.length; i++) {
      const on = progress >= thresholds[i] - 0.001;
      if (on !== activeFlags[i]) {
        activeFlags[i] = on;
        notes[i].classList.toggle('is-active', on);
      }
    }
  };

  // ---- Render -------------------------------------------------------------
  let ready = false;
  let raf = 0;
  let running = false;
  let visible = false;
  let lost = false;
  const t0 = performance.now();

  const renderFrame = (now) => {
    const t = ((now || performance.now()) - t0) / 1000;

    if (!reduced) {
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      rig.position.y = Math.sin(t * 0.9) * 0.03;
      shadow.material.opacity = 0.9 - rig.position.y * 3;
    }
    rig.rotation.x = pointer.y;
    bottle.rotation.y = state.rot + pointer.x;
    applyLevel(state.level);

    renderer.render(scene, camera);

    if (!ready) {
      ready = true;
      rootEl.classList.add('is-3d-ready');
    }
  };

  const loop = (now) => {
    if (!running) return;
    try {
      renderFrame(now);
    } catch (err) {
      lost = true;
      running = false;
      fallback(err);
      return;
    }
    raf = requestAnimationFrame(loop);
  };

  const updateRunning = () => {
    const should = !reduced && !lost && visible && !document.hidden;
    if (should && !running) {
      running = true;
      raf = requestAnimationFrame(loop);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };

  // ---- Size ---------------------------------------------------------------
  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole bottle in frame on narrow (portrait) stages.
    camera.position.z = camera.aspect < 0.75 ? 6.2 / Math.max(camera.aspect / 0.75, 0.7) : 6.2;
    camera.updateProjectionMatrix();
    if (!running) renderFrame();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();

  // ---- Visibility ---------------------------------------------------------
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    updateRunning();
  }, { rootMargin: '100px 0px' });
  io.observe(rootEl);

  const onVisibility = () => updateRunning();
  document.addEventListener('visibilitychange', onVisibility);

  // ---- Pointer parallax (pointer devices only) ---------------------------
  const onPointer = (e) => {
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    pointer.tx = nx * MAX_TILT * dir;
    pointer.ty = ny * MAX_TILT * 0.6;
  };
  const usePointer = !touch && !reduced;
  if (usePointer) window.addEventListener('pointermove', onPointer, { passive: true });

  // ---- Scroll scrub -------------------------------------------------------
  let tween = null;
  if (hasScroll) {
    tween = gsap.fromTo(state,
      { rot: 0, level: LEVEL_FROM },
      {
        rot: ROT_END * dir,
        level: LEVEL_TO,
        ease: 'none',
        immediateRender: true,
        scrollTrigger: {
          trigger: rootEl,
          start: 'top top',
          end: 'bottom top',
          scrub: 0.6,
          onUpdate: (self) => syncNotes(self.progress),
          onRefresh: (self) => syncNotes(self.progress),
        },
      });
  }

  // ---- Context loss -------------------------------------------------------
  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    updateRunning();
    fallback(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', onLost, false);

  // Reduced motion: one still frame, no loop.
  renderFrame();

  // ---- Teardown -----------------------------------------------------------
  return function destroy() {
    running = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    if (usePointer) window.removeEventListener('pointermove', onPointer);
    canvas.removeEventListener('webglcontextlost', onLost);
    if (tween) {
      tween.scrollTrigger && tween.scrollTrigger.kill();
      tween.kill();
    }
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
    shadowTex.dispose();
    envTex.dispose();
    pmrem.dispose();
    scene.environment = null;
    renderer.dispose();
    renderer.forceContextLoss && renderer.forceContextLoss();
    rootEl.classList.remove('is-3d-ready');
  };
}

export default mountBottleHero;
