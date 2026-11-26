// F.W.D. hero: the logo as a 3D-printed piece, built from stacked layers.
// It "prints" in on load, leans toward the mouse, and turns / spreads its layers as you scroll.
// Tiers (set in <head>): fx-full (desktop), fx-lite (phones / low power: fewer layers, no extras),
// fx-off (no WebGL, reduced motion, data saver): this file does nothing and the flat SVG logo stays.
// Plain script (not a module): Three.js is loaded with import() from the CDN, so this also works
// when index.html is opened straight from the folder. If the CDN can't be reached, the flat logo stays.
(function () {
const LOGO = globalThis.FWD_LOGO;
const tier = document.documentElement.dataset.fx || 'off';
const hero = document.querySelector('.hero');
const host = document.querySelector('.hero-visual');
if (tier !== 'off' && hero && host && LOGO) {
  Promise.all([import('three'), import('three/addons/environments/RoomEnvironment.js')])
    .then(([THREE, env]) => start(THREE, env.RoomEnvironment))
    .catch(err => console.warn('3D logo not loaded, showing the flat logo instead.', err));
}

function start(THREE, RoomEnvironment) {
  const lite = tier === 'lite';
  const LAYERS = lite ? 8 : 14;
  const DEPTH = 70;                       // total thickness in logo units (logo is 716 wide)
  const T = DEPTH / LAYERS;               // one printed layer
  const cx = LOGO.width / 2, cy = LOGO.height / 2;

  const renderer = new THREE.WebGLRenderer({ antialias: !lite, alpha: true, powerPreference: lite ? 'low-power' : 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the logo's off-white close to its true colour
  renderer.domElement.className = 'hero-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 20000);

  // Lighting: soft room reflections on desktop, simple lights everywhere.
  if (!lite) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, lite ? 2.0 : 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-400, 500, 1100); scene.add(key);
  // Coloured rim lights from behind: they make the layer edges glow in the palette's colours.
  const rimA = new THREE.DirectionalLight(0xffffff, 3.4); rimA.position.set(-950, 350, -520); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(0xffffff, 3.4); rimB.position.set(950, -280, -420); scene.add(rimB);

  // ---------- Geometry from the traced logo ----------
  const toV = ([x, y]) => new THREE.Vector2(x - cx, cy - y);
  const shapes = LOGO.shapes.map(s => {
    const shape = new THREE.Shape(s.outer.map(toV));
    (s.holes || []).forEach(h => shape.holes.push(new THREE.Path(h.map(toV))));
    return shape;
  });
  const bevel = Math.min(1.4, T * 0.16);
  const layerGeo = new THREE.ExtrudeGeometry(shapes, {
    depth: T - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: 1.2, bevelOffset: -1.2, bevelSegments: lite ? 1 : 2, curveSegments: 1,
  });
  layerGeo.translate(0, 0, -T / 2 + bevel);

  // Face texture: the words on the logo, drawn to a canvas and mapped onto the top layer.
  const faceCanvas = document.createElement('canvas');
  const TEX_W = lite ? 1024 : 2048;
  faceCanvas.width = TEX_W; faceCanvas.height = Math.round(TEX_W * LOGO.height / LOGO.width);
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = lite ? 1 : renderer.capabilities.getMaxAnisotropy();
  // ExtrudeGeometry gives cap UVs in shape units; map the logo box onto 0..1.
  faceTex.repeat.set(1 / LOGO.width, 1 / LOGO.height);
  faceTex.offset.set(cx / LOGO.width, (LOGO.height - cy) / LOGO.height);

  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.5, metalness: 0 });
  const sideMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  // Printed layers under the face: coloured per layer along the palette gradient (like multi-colour filament),
  // with a soft glow. The top layer keeps the logo's own colours.
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05, emissive: 0x000000 });

  const logo = new THREE.Group();
  scene.add(logo);
  const body = new THREE.InstancedMesh(layerGeo, bodyMat, LAYERS - 1);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  logo.add(body);
  const top = new THREE.Mesh(layerGeo, [faceMat, sideMat]);
  logo.add(top);

  // Floating dust for depth (desktop only).
  let dust = null;
  if (!lite) {
    const N = 420, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 2600; pos[i * 3 + 1] = (Math.random() - .5) * 1400; pos[i * 3 + 2] = (Math.random() - .5) * 1600 - 200; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    dust = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.4, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    dust.userData.pick = Array.from({ length: N }, () => Math.random());
    scene.add(dust);
  }

  // ---------- Theme (follows the page's light/dark colours) ----------
  function applyTheme() {
    const css = getComputedStyle(document.documentElement);
    const mark = css.getPropertyValue('--logo-mark').trim() || LOGO.colors.mark;
    const ink = css.getPropertyValue('--logo-ink').trim() || LOGO.colors.background;
    const dark = new THREE.Color(mark).getHSL({}).l > 0.5; // light logo on dark page
    const c = faceCanvas.getContext('2d'), s = faceCanvas.width / LOGO.width;
    c.fillStyle = mark; c.fillRect(0, 0, faceCanvas.width, faceCanvas.height);
    c.fillStyle = ink; c.textBaseline = 'alphabetic';
    const font = getComputedStyle(document.body).fontFamily;
    for (const w of LOGO.words) {
      c.save();
      c.font = `600 ${w.size * s}px ${font}`;
      const natural = c.measureText(w.text).width, k = (w.length * s) / natural;
      if (w.rotate) { c.translate(w.cx * s, w.cy * s); c.rotate(w.rotate * Math.PI / 180); c.scale(k, 1); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(w.text, 0, 0); }
      else { c.translate(w.x * s, w.y * s); c.scale(k, 1); c.fillText(w.text, 0, 0); }
      c.restore();
    }
    faceTex.needsUpdate = true;
    const side = new THREE.Color(mark).multiplyScalar(dark ? 0.86 : 1).offsetHSL(0, 0, dark ? 0 : 0.06);
    sideMat.color.copy(side);

    // Palette accents.
    const stops = ['--a1', '--a2', '--a3'].map((v, i) => new THREE.Color(css.getPropertyValue(v).trim() || ['#FF7A1A', '#FF3D6E', '#FFB020'][i]));
    const along = t => t < 0.5 ? new THREE.Color().lerpColors(stops[0], stops[1], t * 2) : new THREE.Color().lerpColors(stops[1], stops[2], (t - 0.5) * 2);
    for (let i = 0; i < LAYERS - 1; i++) body.setColorAt(i, along(i / Math.max(1, LAYERS - 2)));
    body.instanceColor.needsUpdate = true;
    bodyMat.emissive.copy(stops[1]);
    bodyMat.emissiveIntensity = dark ? 0.28 : 0.12;
    rimA.color.copy(stops[0]); rimB.color.copy(stops[2]);
    rimA.intensity = rimB.intensity = dark ? 3.6 : 2.4;
    if (dust) {
      const col = dust.geometry.getAttribute('color');
      dust.userData.pick.forEach((t, i) => { const c = along(t); col.setXYZ(i, c.r, c.g, c.b); });
      col.needsUpdate = true;
      dust.visible = dark; // glowing specks on dark; on the light background they just look like dirt

    }
    key.intensity = dark ? 2.6 : 1.8;
    renderer.toneMappingExposure = dark ? 1.15 : 1.1;
  }
  applyTheme();
  // Light/dark or palette changed (device setting or the palette switcher).
  document.addEventListener('fwd:themechange', () => { applyTheme(); renderOnce(); });

  // ---------- Layout ----------
  let width = 1, height = 1, mobile = false;
  function resize() {
    const r = host.getBoundingClientRect();
    width = Math.max(1, r.width); height = Math.max(1, r.height);
    mobile = width < 760;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Fit the logo: share of the screen width, but never taller than about half the screen.
    const fov = THREE.MathUtils.degToRad(camera.fov), t = Math.tan(fov / 2);
    const fillW = mobile ? 0.84 : 0.6, fillH = mobile ? 0.3 : 0.42;
    const dW = LOGO.width / (fillW * 2 * t * camera.aspect), dH = LOGO.height / (fillH * 2 * t);
    camera.position.set(0, 0, Math.max(dW, dH) + DEPTH);
    camera.lookAt(0, 0, 0);
    // Shift the picture up so the logo sits above the headline.
    camera.setViewOffset(width, height, 0, height * (mobile ? 0.16 : 0.1), width, height);
    camera.updateProjectionMatrix();
    renderOnce();
  }
  new ResizeObserver(resize).observe(host);

  // ---------- Interaction ----------
  const pointer = { x: 0, y: 0 }, smooth = { x: 0, y: 0, p: 0 };
  if (!lite) window.addEventListener('pointermove', e => { pointer.x = e.clientX / window.innerWidth * 2 - 1; pointer.y = e.clientY / window.innerHeight * 2 - 1; }, { passive: true });
  const heroP = () => {
    const range = hero.offsetHeight - window.innerHeight;
    return range > 0 ? Math.min(1, Math.max(0, (window.scrollY - hero.offsetTop) / range)) : 0;
  };

  // ---------- Animation ----------
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  const ease = x => 1 - Math.pow(1 - x, 3);
  const PRINT_MS = lite ? 1300 : 1900;
  let t0 = null, running = false, visible = true;

  function frame(now) {
    if (t0 === null) t0 = now;
    const time = (now - t0) / 1000;
    const printed = Math.min(1, (now - t0) / PRINT_MS); // 0..1 intro
    smooth.x += (pointer.x - smooth.x) * 0.05;
    smooth.y += (pointer.y - smooth.y) * 0.05;
    smooth.p += (heroP() - smooth.p) * (lite ? 0.25 : 0.12);
    const p = smooth.p;

    // Layers: print from the back to the front, then spread apart with scroll.
    const gap = ease(p) * (mobile ? 9 : 14);
    const span = (LAYERS - 1) * (T + gap);
    for (let i = 0; i < LAYERS; i++) {
      const start = i / LAYERS, local = Math.min(1, Math.max(0, (printed - start) * LAYERS * 0.9));
      const e = ease(local);
      ps.set(0, 0, -span / 2 + i * (T + gap) + (1 - e) * 60);
      sc.set(1, 1, Math.max(0.001, e));
      m.compose(ps, q.identity(), sc);
      if (i < LAYERS - 1) body.setMatrixAt(i, m);
      else { top.position.copy(ps); top.scale.copy(sc); }
    }
    body.instanceMatrix.needsUpdate = true;

    const idle = lite ? 0 : Math.sin(time * 0.6) * 0.04;
    logo.rotation.y = -0.32 + p * 1.15 + smooth.x * 0.28 + idle;
    logo.rotation.x = 0.1 + p * 0.38 + smooth.y * 0.16;
    logo.rotation.z = -p * 0.08;
    logo.position.y = p * (mobile ? 40 : 70) + Math.sin(time * 0.8) * (lite ? 0 : 4);
    logo.scale.setScalar(1 - p * 0.12);
    if (dust) { dust.rotation.y = time * 0.01 + smooth.x * 0.05; dust.position.y = -p * 160; }

    renderer.render(scene, camera);
    if (!hero.classList.contains('hero-3d-ready')) hero.classList.add('hero-3d-ready');
  }
  function renderOnce() { if (!running) frame(performance.now()); }
  function setRunning(on) {
    if (on === running) return;
    running = on;
    renderer.setAnimationLoop(on ? frame : null);
  }
  const update = () => setRunning(visible && !document.hidden);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(hero);
  document.addEventListener('visibilitychange', update);
  resize();
  update();
}
})();
