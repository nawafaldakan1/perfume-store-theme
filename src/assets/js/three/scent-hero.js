/**
 * Scent hero: a centred glass bottle that turns with scroll and pointer, and
 * reveals the Top / Heart / Base callouts.
 *
 * Performance model
 * - One render callback on gsap.ticker (the same clock that drives Lenis).
 * - Renders on demand: nothing is drawn while the bottle is at rest, off-screen,
 *   or the tab is hidden.
 * - No layout reads per frame. Geometry is measured on resize only; callouts are
 *   positioned from CSS variables and animate with transform/opacity.
 * - Resolution steps down if the device cannot hold the frame budget.
 */
import { canRun3D, dprCap, isTouch } from '../motion/capability';
import { isNight } from '../layout/night-mode';

const ALABASTER = '#F9F6F0';
const CHARCOAL = '#2B2826';
// Same bottle at night: the page colour behind the glass changes, so the cap lifts and the shadow goes.
const NIGHT = { page: '#171412', cap: '#403832', shadow: 0, light: 0.8 };
const DAY = { page: ALABASTER, cap: CHARCOAL, shadow: 1, light: 1 };
const GOLD = '#C5A059';

// Bottle, in world units. Body is centred on the origin.
const BODY = { w: 1.5, h: 1.8, d: 0.66, r: 0.13 };
const WALL = 0.09;
const BASE = 0.2;
const CAP_TOP = BODY.h / 2 + 0.74;

// Scroll progress at which each note takes over (before the first: the title).
const STEPS = [0.14, 0.42, 0.7];
// Where each callout points on the body.
const ANCHORS = [BODY.h / 2 - 0.22, -0.08, -BODY.h / 2 + 0.3];
// The juice deepens as the scent dries down: citrus gold, rose amber, oud.
const JUICE = [
  { light: '#F3DFA6', deep: '#D9B25F' },
  { light: '#EDC199', deep: '#C07F4E' },
  { light: '#C88A4E', deep: '#6E3A18' },
];

const REST_YAW = -0.32;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function labelTexture(THREE, text) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 150;
  const font = () => `500 ${size}px "Playfair Display", Amiri, serif`;
  g.font = font();
  while (g.measureText(text).width > 900 && size > 40) { size -= 6; g.font = font(); }
  g.fillText(text, 512, 220);
  g.fillRect(452, 350, 120, 4);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/** Product-photography light tent: bright softboxes, dark cards to draw the glass edges. */
function studio(THREE) {
  const s = new THREE.Scene();
  const card = (color, k, w, h, x, y, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  s.background = new THREE.Color('#cfc8bb');
  card('#ffffff', 7, 3, 7, -6, 2, 4);
  card('#fff4e0', 4, 2, 6, 6.5, 1, 2);
  card('#ffffff', 5, 7, 4, 0, 8, 1);
  card('#1d1a18', 1, 1.2, 9, -3.6, 0, -6);
  card('#1d1a18', 1, 1.2, 9, 3.6, 0, -6);
  card('#1d1a18', 1, 1, 8, 4.6, 0, 6);
  return s;
}

function shadowTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  r.addColorStop(0, 'rgba(70,52,34,0.42)');
  r.addColorStop(0.45, 'rgba(70,52,34,0.14)');
  r.addColorStop(1, 'rgba(70,52,34,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function mountScentHero(root, motion = {}) {
  const { gsap, ScrollTrigger } = motion;
  const fallback = (e) => {
    root.classList.add('is-fallback');
    root.classList.remove('is-live', 'is-3d-ready');
    if (e) console.warn('[theme] scent hero: static version', e);
  };
  if (!gsap || !ScrollTrigger || motion.reduced || !canRun3D()) { fallback(); return null; }
  root.classList.add('is-live');

  let THREE; let RoundedBoxGeometry;
  try {
    [THREE, { RoundedBoxGeometry }] = await Promise.all([
      import(/* webpackChunkName: "three" */ 'three'),
      import(/* webpackChunkName: "three" */ 'three/examples/jsm/geometries/RoundedBoxGeometry.js'),
      // The label is drawn to a canvas, so its font has to be ready first.
      Promise.race([
        document.fonts?.load('500 80px "Playfair Display"'),
        new Promise((r) => setTimeout(r, 1500)),
      ]).catch(() => {}),
    ]);
    return build(THREE, RoundedBoxGeometry, root, { gsap, ScrollTrigger }, fallback);
  } catch (e) {
    fallback(e);
    return null;
  }
}

function build(THREE, RoundedBoxGeometry, root, { gsap, ScrollTrigger }, fallback) {
  const stage = root.querySelector('.mp-scent__stage');
  const canvas = root.querySelector('.mp-scent__canvas');
  const callouts = [...root.querySelectorAll('.mp-scent__note')];
  const hairs = [...root.querySelectorAll('.mp-scent__hair')];
  const dots = [...root.querySelectorAll('.mp-scent__dot')];
  const touch = isTouch();

  // Opaque clear colour: lets real transmission sample the page colour.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(ALABASTER, 1);
  renderer.toneMapping = THREE.NeutralToneMapping;
  let dpr = dprCap();
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 30);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tent = studio(THREE);
  const envRT = pmrem.fromScene(tent, 0.015);
  scene.environment = envRT.texture;
  tent.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();

  // ---- Bottle ---------------------------------------------------------------
  const bottle = new THREE.Group();
  scene.add(bottle);
  const add = (geo, mat, y = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    bottle.add(m);
    return m;
  };

  const glass = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', transmission: 1, thickness: 0.35, ior: 1.42, roughness: 0.015,
    attenuationColor: new THREE.Color('#e6dcc8'), attenuationDistance: 2.5,
    envMapIntensity: 0.9,
  });
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.24 });
  const lacquer = new THREE.MeshPhysicalMaterial({
    color: CHARCOAL, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06,
  });

  const uLight = { value: new THREE.Color(JUICE[0].light) };
  const uDeep = { value: new THREE.Color(JUICE[0].deep) };
  // Opaque on purpose: three only samples opaque objects through transmissive glass.
  const juice = new THREE.ShaderMaterial({
    uniforms: { uLight, uDeep },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying float vH; varying float vUp;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        vH = position.y; vUp = normal.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uLight; uniform vec3 uDeep;
      varying vec3 vN; varying vec3 vV; varying float vH; varying float vUp;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float h = smoothstep(-0.7, 0.6, vH);
        vec3 c = mix(uDeep, uLight, h * 0.6 + 0.12);
        c = mix(c, uDeep * 0.7, rim * 0.55);
        c = mix(c, uLight * 1.1, smoothstep(0.6, 0.95, vUp));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  add(new RoundedBoxGeometry(BODY.w, BODY.h, BODY.d, 5, BODY.r), glass);
  const juiceH = BODY.h - BASE - 0.36;
  add(new RoundedBoxGeometry(BODY.w - WALL * 2, juiceH, BODY.d - WALL * 2, 4, 0.08), juice,
    -BODY.h / 2 + BASE + juiceH / 2);
  add(new THREE.CylinderGeometry(0.018, 0.018, BODY.h - BASE, 12), gold, BASE / 2);

  const top = BODY.h / 2;
  add(new THREE.CylinderGeometry(0.25, 0.27, 0.07, 64), gold, top + 0.03);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 64), gold, top + 0.11);
  const capProfile = [
    [0, 0], [0.318, 0], [0.326, 0.008], [0.326, 0.012], [0.326, 0.538], [0.326, 0.542], [0.308, 0.56], [0.304, 0.56], [0, 0.56],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(capProfile, 96), lacquer, top + 0.18);
  add(new THREE.CylinderGeometry(0.331, 0.331, 0.022, 72), gold, top + 0.25);

  const labelMap = labelTexture(THREE, root.dataset.brand || '');
  const label = add(new THREE.PlaneGeometry(1.1, 0.55),
    new THREE.MeshStandardMaterial({
      color: '#8F6B2B', metalness: 0.4, roughness: 0.4, alphaMap: labelMap, transparent: true, depthWrite: false,
    }), -0.1);
  label.position.z = BODY.d / 2 + 0.004;
  label.visible = !!root.dataset.brand;
  // The half turn ends on the back face, so it carries the engraving too.
  const backLabel = label.clone();
  backLabel.position.z *= -1;
  backLabel.rotation.y = Math.PI;
  label.parent.add(backLabel);

  const shadowMap = shadowTexture(THREE);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 1.7),
    new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -BODY.h / 2 - 0.01;
  scene.add(shadow);

  const light = new THREE.DirectionalLight('#fff6e6', 1.4);
  light.position.set(-3, 4, 5);
  scene.add(light);

  // ---- State ----------------------------------------------------------------
  const cur = { yaw: REST_YAW - 1.5, pitch: 0, tone: 0 }; // the first damp doubles as the entrance
  const pointer = { x: 0, y: 0 };
  const box = { left: 0, top: 0, cx: 0, w: 1, h: 1, half: 1, capY: 0, baseY: 1 };
  let progress = 0;
  let hover = -1;
  let shown = '';
  let dirty = true;
  let visible = true;
  let ready = false;
  let dead = false;

  const applyNight = () => {
    const look = isNight() ? NIGHT : DAY;
    renderer.setClearColor(look.page, 1);
    lacquer.color.set(look.cap);
    shadow.material.opacity = look.shadow;
    scene.environmentIntensity = look.light;
    dirty = true;
  };
  document.addEventListener('mp:night', applyNight);

  const ink = { pale: new THREE.Color('#6E4F18'), deep: new THREE.Color('#F0D9A4') };
  const palette = JUICE.map((j) => ({ light: new THREE.Color(j.light), deep: new THREE.Color(j.deep) }));

  const scrollNote = () => STEPS.reduce((n, s, i) => (progress >= s ? i : n), -1);

  /** Classes change only when the note changes, never per frame. */
  const syncNotes = () => {
    const reached = scrollNote();
    const active = hover >= 0 ? hover : reached;
    const key = `${active}|${reached}`;
    if (key === shown) return;
    shown = key;
    root.classList.toggle('has-note', active >= 0);
    callouts.forEach((el) => {
      const i = Number(el.dataset.noteIndex);
      el.classList.toggle('is-active', i === active);
      el.classList.toggle('is-seen', i !== active && i <= reached);
    });
  };

  // ---- Measure (resize only) --------------------------------------------------
  const v = new THREE.Vector3();
  const project = (x, y) => {
    v.set(x, y, BODY.d / 2).project(camera);
    return [(v.x * 0.5 + 0.5) * box.cw + (box.w - box.cw) / 2, (-v.y * 0.5 + 0.5) * box.h];
  };
  const measure = () => {
    // Keep the stage, and so the button, inside the first screen under the store header.
    const offset = clamp(root.getBoundingClientRect().top + window.scrollY, 0, 180);
    root.style.setProperty('--mp-scent-offset', `${Math.round(offset)}px`);
    box.w = stage.clientWidth;
    box.h = stage.clientHeight;
    if (!box.w || !box.h) return;
    // The background is the page colour, so the canvas only needs to cover the bottle.
    box.cw = Math.round(Math.min(box.w, box.h * 0.95));
    canvas.style.width = `${box.cw}px`;
    renderer.setSize(box.cw, box.h, false);

    const narrow = box.w < 768;
    const share = narrow ? 0.46 : 0.62; // bottle height / stage height
    const span = CAP_TOP + BODY.h / 2;
    const view = Math.max(span / share, (BODY.w * 1.25) / (box.cw / box.h));
    camera.aspect = box.cw / box.h;
    camera.position.set(0, 0.5, view / 2 / Math.tan((camera.fov * Math.PI) / 360));
    const centre = (CAP_TOP - BODY.h / 2) / 2;
    camera.lookAt(0, centre - view * (narrow ? 0.015 : 0.045), 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const [edge] = project(BODY.w / 2, 0);
    box.half = edge - box.w / 2;
    box.line = root.querySelector('.mp-scent__line')?.offsetWidth || 0;
    [, box.capY] = project(0, CAP_TOP);
    [, box.baseY] = project(0, -BODY.h / 2);
    root.style.setProperty('--bottle-half', `${Math.round(box.half)}px`);
    ANCHORS.forEach((y, i) => root.style.setProperty(`--note-y-${i}`, `${Math.round(project(0, y)[1])}px`));
    dirty = true;
  };

  // ---- Input ------------------------------------------------------------------
  const onPointer = (e) => {
    const r = stage.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    pointer.x = clamp((x / r.width) * 2 - 1, -1, 1);
    pointer.y = clamp((y / r.height) * 2 - 1, -1, 1);
    const on = Math.abs(x - box.w / 2) < box.half * 1.15 && y > box.capY && y < box.baseY;
    hover = on ? clamp(Math.floor(((y - box.capY) / (box.baseY - box.capY)) * 3), 0, 2) : -1;
    syncNotes();
  };
  const onLeave = () => { pointer.x = 0; pointer.y = 0; hover = -1; syncNotes(); };
  let tapTimer = 0;
  const onTap = (e) => { // touch: tap a part of the bottle, the page keeps its scroll
    onPointer(e);
    pointer.y = 0;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(onLeave, 2600);
  };
  if (touch) stage.addEventListener('click', onTap);
  else {
    stage.addEventListener('pointermove', onPointer, { passive: true });
    stage.addEventListener('pointerleave', onLeave);
  }

  const trigger = ScrollTrigger.create({
    trigger: root,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => { progress = self.progress; syncNotes(); },
    onRefresh: (self) => { progress = self.progress; syncNotes(); },
  });

  /** Leader lines reach the glass edge as it turns (transform only). */
  const followEdge = () => {
    if (!box.line) return; // hidden on phones
    const half = Math.abs(Math.cos(cur.yaw)) + (Math.abs(Math.sin(cur.yaw)) * BODY.d) / BODY.w;
    const gap = Math.round((1 - Math.min(1, half)) * box.half);
    const scale = `scaleX(${(1 + gap / box.line).toFixed(3)})`;
    hairs.forEach((el) => { el.style.transform = scale; });
    dots.forEach((el) => { el.style.transform = `translateX(${el.dataset.side === 'left' ? gap : -gap}px)`; });
  };

  // ---- Frame --------------------------------------------------------------------
  let slow = 0;
  let last = performance.now();
  let drew = false;
  const frame = () => {
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (dead || !visible || document.hidden) { drew = false; return; }

    const dt = Math.min(gap, 50) / 1000;
    const k = 1 - Math.exp(-dt * 6.5);
    const yaw = REST_YAW + progress * Math.PI + pointer.x * 0.55;
    const pitch = pointer.y * 0.09;
    // A hovered note also tints the juice, so hover and scroll tell the same story.
    const tone = hover >= 0 ? hover : clamp((progress - STEPS[0]) / (STEPS[2] - STEPS[0]), 0, 1) * 2;
    const moving = Math.abs(yaw - cur.yaw) > 0.0004
      || Math.abs(pitch - cur.pitch) > 0.0004
      || Math.abs(tone - cur.tone) > 0.002;
    if (!moving && !dirty) { drew = false; return; }

    cur.yaw += (yaw - cur.yaw) * k;
    cur.pitch += (pitch - cur.pitch) * k;
    cur.tone += (tone - cur.tone) * k;
    bottle.rotation.set(cur.pitch, cur.yaw, 0);
    followEdge();
    // Turning a flat bottle narrows its footprint; the shadow follows.
    shadow.scale.x = 0.72 + 0.28 * Math.abs(Math.cos(cur.yaw));
    const a = Math.min(1, Math.floor(cur.tone));
    uLight.value.lerpColors(palette[a].light, palette[a + 1].light, cur.tone - a);
    uDeep.value.lerpColors(palette[a].deep, palette[a + 1].deep, cur.tone - a);

    // Dark engraving on pale gold, gold engraving on deep oud.
    label.material.color.lerpColors(ink.pale, ink.deep, cur.tone / 2);

    renderer.render(scene, camera);
    dirty = false;

    if (!ready) { ready = true; root.classList.add('is-3d-ready'); }

    // Only consecutive drawn frames say anything about speed.
    if (drew && gap < 200) {
      slow = gap > 21 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 24 && dpr > 0.8) {
        dpr = Math.max(0.8, dpr * 0.8);
        renderer.setPixelRatio(dpr);
        renderer.setSize(box.cw, box.h, false);
        dirty = true;
        slow = 0;
      }
    }
    drew = true;
  };

  const ro = new ResizeObserver(measure);
  ro.observe(stage);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; });
  io.observe(stage);

  const destroy = () => {
    if (dead) return;
    dead = true;
    gsap.ticker.remove(frame);
    trigger.kill();
    ro.disconnect();
    io.disconnect();
    clearTimeout(tapTimer);
    document.removeEventListener('mp:night', applyNight);
    stage.removeEventListener('click', onTap);
    stage.removeEventListener('pointermove', onPointer);
    stage.removeEventListener('pointerleave', onLeave);
    scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    labelMap.dispose();
    shadowMap.dispose();
    envRT.dispose();
    renderer.dispose();
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (!dead) { destroy(); fallback(new Error('WebGL context lost')); ScrollTrigger.refresh(); }
  });

  applyNight();
  measure();
  syncNotes();
  gsap.ticker.add(frame);
  ScrollTrigger.refresh();
  return { destroy };
}
