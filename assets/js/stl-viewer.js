// F.W.D. STL viewer. The file is read in the browser only; nothing is uploaded.
// Three.js is loaded from the CDN the first time someone picks a file.
// Plain script (not a module) so it also works when index.html is opened straight from the folder.
// Needs stl-core.js first (it provides globalThis.FWDSTL).
(function () {
'use strict';
const { inspectSTL, measureMesh, checkFit, toMillimetres, unitHint, UNITS, BUILD_VOLUMES, PRINTER_NAME, STLError } = globalThis.FWDSTL;

const $ = id => document.getElementById(id);
const section = $('viewer');
if (section) init();

function init() {
  const stage = $('viewer-stage'), canvasHost = $('viewer-canvas'), input = $('viewer-file');
  const panelEmpty = $('v-empty'), panelInfo = $('v-info'), errorBox = $('viewer-error');
  const loadingText = $('viewer-loading-text');
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const MAX_MB = coarse ? 80 : 200;
  const MAX_TRIANGLES = coarse ? 2_000_000 : 6_000_000;
  if (coarse) {
    section.querySelector('.viewer-hint').textContent = 'One finger to rotate · pinch to zoom · two fingers to move';
    // Phones can't really drag files in, so lead with the button.
    section.querySelector('.viewer-drop h3').textContent = 'Choose your STL file';
    const or = section.querySelector('.viewer-drop h3 + p'); if (or) or.hidden = true;
  }

  let T = null;          // three.js modules, once loaded
  let view = null;       // renderer, scene, camera, controls ...
  let model = null;      // { mesh, measured, name }
  let unit = 'mm';
  let showVolume = true;

  // ---------- File picking ----------
  // "Choose a file" and "Open another file" are <label for="viewer-file">: the browser opens the picker
  // by itself, so nothing here has to call input.click() (which some phones ignore).
  // Desktop only: filter the picker to .stl. On phones the filter can grey out STL files, so it's left off.
  if (!coarse) input.accept = '.stl';
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    input.value = ''; // so picking the same file again still triggers a change
    if (file) openFile(file);
  });

  // Drag and drop onto the viewer (3D area or the side panel).
  const dropZone = section.querySelector('.viewer');
  const hasFiles = e => Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files');
  let depth = 0;
  dropZone.addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); depth++; stage.classList.add('is-dragging'); } });
  dropZone.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  dropZone.addEventListener('dragleave', e => { if (hasFiles(e)) { depth = Math.max(0, depth - 1); if (!depth) stage.classList.remove('is-dragging'); } });
  dropZone.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; stage.classList.remove('is-dragging');
    const files = e.dataTransfer.files;
    if (files.length > 1) showError('One file at a time, please', 'Drop a single STL file to preview it.');
    else if (files[0]) openFile(files[0]);
  });
  // A file dropped anywhere else on the page would make the browser leave the site to open it. Stop that.
  window.addEventListener('dragover', e => { if (hasFiles(e) && !dropZone.contains(e.target)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
  window.addEventListener('drop', e => { if (hasFiles(e) && !dropZone.contains(e.target)) e.preventDefault(); });

  // ---------- Controls ----------
  section.querySelectorAll('input[name="v-unit"]').forEach(r => r.addEventListener('change', () => { unit = r.value; applyUnit(true); }));
  $('v-reset').addEventListener('click', () => fitCamera());
  $('v-volume').addEventListener('click', e => {
    showVolume = !showVolume; e.currentTarget.setAttribute('aria-pressed', String(showVolume));
    if (view) { view.volumeBox.visible = showVolume; requestRender(); }
  });
  const fsBtn = $('v-fullscreen');
  if (!stage.requestFullscreen) fsBtn.hidden = true;
  fsBtn.addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen().catch(() => {}); });
  document.addEventListener('fullscreenchange', () => fsBtn.setAttribute('aria-pressed', String(document.fullscreenElement === stage)));
  $('v-quote').addEventListener('click', useInQuote);

  // ---------- Loading a file ----------
  async function openFile(file) {
    hideError();
    if (!/\.stl$/i.test(file.name) && file.type !== 'model/stl') {
      // Still try: inspectSTL gives a clear message for other formats.
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      return showError('This file is too big to preview here', `Files up to ${MAX_MB} MB can be previewed on this device. You can still send it to us with your quote.`);
    }
    setLoading(true, 'Reading your file…');
    try {
      const buffer = await file.arrayBuffer();
      const info = inspectSTL(buffer, file.name);
      if (info.triangles > MAX_TRIANGLES) {
        throw new STLError('too-detailed', `This model has ${info.triangles.toLocaleString()} triangles, which is too detailed to preview on this device. You can still send it with your quote.`);
      }
      setLoading(true, 'Loading the 3D viewer…');
      await ensureThree();
      setLoading(true, 'Building your model…');
      await nextFrame();
      const geometry = new T.STLLoader().parse(info.format === 'binary' ? buffer.slice(0, info.byteLength) : buffer);
      const measured = measureMesh(geometry.getAttribute('position').array);
      showModel(geometry, measured, file.name, info);
    } catch (err) {
      if (err instanceof STLError) showError(err.code === 'too-detailed' ? 'Too detailed to preview' : "We couldn't open this file", err.message);
      else if (err && err.isThreeLoadError) showError("The 3D viewer couldn't load", 'It needs an internet connection the first time. Check your connection and try again.');
      else { console.error(err); showError("We couldn't open this file", "Something went wrong while reading it. Make sure it's a valid STL file, or send it to us with your quote."); }
    } finally {
      setLoading(false);
    }
  }

  async function ensureThree() {
    if (T) return;
    try {
      const [THREE, { STLLoader }, { OrbitControls }] = await Promise.all([
        import('three'), import('three/addons/loaders/STLLoader.js'), import('three/addons/controls/OrbitControls.js'),
      ]);
      T = { THREE, STLLoader, OrbitControls };
    } catch (e) { const err = new Error('three'); err.isThreeLoadError = true; throw err; }
    buildScene();
  }

  // ---------- Scene ----------
  function buildScene() {
    const { THREE, OrbitControls } = T;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasHost.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', '3D view of your model. Drag to rotate, scroll or pinch to zoom.');
    renderer.domElement.setAttribute('role', 'img');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8580, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.8); key.position.set(1, 2, 1.4); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6); fill.position.set(-1.5, 0.5, -1); scene.add(fill);
    // Lights follow the camera so the model is always lit from the viewer's side.
    scene.add(camera); camera.add(key); camera.add(fill);
    // Coloured rim light: kept behind the model (opposite the camera), so only the model's edges glow
    // in the palette colour while its front stays neutral. Repositioned whenever the camera moves.
    const rim = new THREE.DirectionalLight(0xffffff, 1.6);
    scene.add(rim, rim.target);

    // Build plate (right-nozzle footprint) with a 10 mm grid, plus the build volume as a wire box.
    const [bw, bd, bh] = BUILD_VOLUMES[0].size;
    const plateGroup = new THREE.Group(); scene.add(plateGroup);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(bw, 2, bd), new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, opacity: 0.85 }));
    plate.position.y = -1.01; plateGroup.add(plate);
    const minor = [], major = [];
    for (let x = -bw / 2; x <= bw / 2 + 0.01; x += 10) { const arr = Math.abs((x + bw / 2) % 50) < 0.01 ? major : minor; arr.push(x, 0.05, -bd / 2, x, 0.05, bd / 2); }
    for (let z = -bd / 2; z <= bd / 2 + 0.01; z += 10) { const arr = Math.abs((z + bd / 2) % 50) < 0.01 ? major : minor; arr.push(-bw / 2, 0.05, z, bw / 2, 0.05, z); }
    const lines = (pts, opacity) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ transparent: true, opacity })); };
    const gridMinor = lines(minor, 0.18), gridMajor = lines(major, 0.4);
    plateGroup.add(gridMinor, gridMajor);
    const volumeBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(bw, bh, bd)), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45 }));
    volumeBox.position.y = bh / 2; scene.add(volumeBox);
    // Axis hints on the plate's front-left corner: X red, Y (depth) green, Z (up) blue.
    const axes = new THREE.Group();
    const axis = (dir, color) => new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0, 0), 40, color, 9, 6);
    axes.add(axis(new THREE.Vector3(1, 0, 0), 0xC8553D), axis(new THREE.Vector3(0, 0, -1), 0x4E8F5B), axis(new THREE.Vector3(0, 1, 0), 0x3F6FB5));
    axes.position.set(-bw / 2, 0.2, bd / 2); scene.add(axes);

    const material = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.screenSpacePanning = true;
    const placeRim = () => {
      const target = controls.target, away = target.clone().sub(camera.position).normalize();
      rim.position.copy(target).addScaledVector(away, 1000).add(new THREE.Vector3(0, 120, 0)); // low, so it grazes the model, not the plate
      rim.target.position.copy(target); rim.target.updateMatrixWorld();
    };
    controls.addEventListener('change', () => { placeRim(); requestRender(); });

    view = { renderer, scene, camera, controls, plate, gridMinor, gridMajor, volumeBox, material, axes, rim, placeRim };
    applyTheme();
    // Light/dark or palette changed (device setting or the palette switcher).
    document.addEventListener('fwd:themechange', () => { applyTheme(); requestRender(); });
    new ResizeObserver(resize).observe(canvasHost);
    resize();
    // Only animate while the viewer is on screen.
    new IntersectionObserver(([e]) => { view.onScreen = e.isIntersecting; loop(); }).observe(stage);
    document.addEventListener('visibilitychange', loop);
  }

  function applyTheme() {
    const css = getComputedStyle(document.documentElement);
    const dark = document.documentElement.classList.contains('is-dark');
    const text = css.getPropertyValue('--text').trim();
    const a1 = css.getPropertyValue('--a1').trim(), a2 = css.getPropertyValue('--a2').trim();
    view.plate.material.color.set(dark ? '#2C2A28' : '#E4E0DA');
    view.gridMinor.material.color.set(text);
    view.gridMajor.material.color.set(a1); view.gridMajor.material.opacity = dark ? 0.7 : 0.85;
    view.material.color.set(dark ? '#ECE8E2' : '#8C8781'); // the customer's model stays neutral
    view.rim.color.set(a2); view.rim.intensity = dark ? 2.2 : 1.4;
    setVolumeColor();
  }
  function setVolumeColor() {
    if (!view) return;
    const css = getComputedStyle(document.documentElement);
    const tooBig = model && checkFit(toMillimetres(model.measured.size, unit)).status !== 'fits';
    view.volumeBox.material.color.set(css.getPropertyValue(tooBig ? '--warn' : '--a2').trim());
    view.volumeBox.material.opacity = tooBig ? 0.95 : 0.75;
  }

  function resize() {
    if (!view) return;
    const r = canvasHost.getBoundingClientRect();
    view.renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    view.camera.aspect = Math.max(1, r.width) / Math.max(1, r.height);
    view.camera.updateProjectionMatrix();
    requestRender();
  }

  let needsRender = false, looping = false;
  function requestRender() { needsRender = true; if (!looping && view) view.renderer.render(view.scene, view.camera); }
  function loop() {
    if (!view) return;
    const on = view.onScreen !== false && !document.hidden && !!model;
    if (on === looping) return;
    looping = on;
    view.renderer.setAnimationLoop(on ? () => {
      const moved = view.controls.update();
      if (moved || needsRender) { view.renderer.render(view.scene, view.camera); needsRender = false; }
    } : null);
  }

  // ---------- Showing a model ----------
  function showModel(geometry, measured, name, info) {
    const { THREE } = T;
    if (model) { view.scene.remove(model.mesh); model.mesh.geometry.dispose(); }
    geometry.deleteAttribute('normal');
    if (geometry.getAttribute('color')) geometry.deleteAttribute('color');
    const { min, max } = measured;
    // Centre on the plate and stand it on it. STL is Z-up; three.js is Y-up.
    geometry.translate(-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]);
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, view.material);
    view.scene.add(mesh);
    model = { mesh, measured, name, format: info.format };
    stage.classList.add('has-model');
    panelEmpty.hidden = true; panelInfo.hidden = false;
    $('v-name').textContent = name;
    $('v-meta').textContent = `${info.format === 'binary' ? 'Binary' : 'Text (ASCII)'} STL · ${measured.triangles.toLocaleString()} triangles`;
    // Suggest inches/cm when the size looks off in mm, but keep the visitor's choice otherwise.
    applyUnit(false);
    fitCamera();
    loop();
  }

  function applyUnit(refit) {
    if (!model) return;
    model.mesh.scale.setScalar(UNITS[unit]);
    updatePanel();
    setVolumeColor();
    if (refit) fitCamera(); else requestRender();
  }

  function fitCamera() {
    if (!model || !view) return;
    const { THREE } = T;
    const f = UNITS[unit];
    const sphere = model.mesh.geometry.boundingSphere.clone();
    sphere.center.multiplyScalar(f); sphere.radius *= f;
    const sizeMm = toMillimetres(model.measured.size, unit);
    // Show the whole plate when the model is reasonably big; otherwise frame the model itself.
    const big = Math.max(...sizeMm) > 120;
    const radius = big ? Math.max(sphere.radius, 230) : Math.max(sphere.radius, 5);
    const target = big ? new THREE.Vector3(0, Math.min(sizeMm[2], 325) / 2, 0) : sphere.center;
    const fov = THREE.MathUtils.degToRad(view.camera.fov);
    const fitH = radius / Math.sin(fov / 2), fitW = fitH / Math.min(1, view.camera.aspect);
    const dist = Math.max(fitH, fitW) * 1.05;
    const dir = new THREE.Vector3(0.9, 0.75, 1.25).normalize();
    view.camera.position.copy(target).addScaledVector(dir, dist);
    view.camera.near = Math.max(0.05, dist / 200); view.camera.far = dist * 50 + 2000;
    view.camera.updateProjectionMatrix();
    view.controls.target.copy(target);
    view.controls.minDistance = radius * 0.2; view.controls.maxDistance = dist * 6;
    view.controls.update();
    view.placeRim();
    requestRender();
  }

  // ---------- Panel ----------
  const fmtMm = v => v >= 100 ? v.toFixed(1) : v >= 10 ? v.toFixed(2) : v.toFixed(3);
  const fmtIn = v => v.toFixed(v >= 10 ? 2 : 3);
  const fmtNum = (v, d) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

  function updatePanel() {
    const sizeMm = toMillimetres(model.measured.size, unit);
    ['x', 'y', 'z'].forEach((a, i) => {
      $('v-' + a).textContent = fmtMm(sizeMm[i]) + ' mm';
      $('v-' + a + 'i').textContent = fmtIn(sizeMm[i] / 25.4) + ' in';
    });
    const f = UNITS[unit], mm3 = model.measured.volume * f * f * f;
    const cm3 = mm3 / 1000;
    $('v-vol').textContent = fmtNum(cm3, cm3 < 10 ? 2 : 1) + ' cm³';
    $('v-voli').textContent = fmtNum(mm3 / 16387.064, 2) + ' in³';
    const closedNote = $('v-closed');
    closedNote.hidden = model.measured.closed === true;
    closedNote.textContent = model.measured.closed === false
      ? 'This model has gaps or open edges, so the volume is approximate and it may need a quick repair before printing. We check this for you.'
      : 'Very detailed model: the volume assumes it has no gaps.';
    const hint = unitHint(model.measured.size, unit);
    $('v-unit-hint').textContent = hint; $('v-unit-hint').hidden = !hint;
    renderFit(checkFit(sizeMm), sizeMm);
  }

  function renderFit(fit, sizeMm) {
    const box = $('v-fit');
    const dims = v => v.size.join(' × ') + ' mm';
    const icons = {
      ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/></svg>',
      warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>',
      bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/></svg>',
    };
    if (fit.status === 'fits') {
      box.className = 'fit fit-ok';
      const which = fit.volume.id === 'right' ? '' : ` using the ${fit.volume.label} (${dims(fit.volume)})`;
      box.innerHTML = `${icons.ok}<strong>Fits our build plate</strong><p>Fits on our ${PRINTER_NAME}${which}${which ? '' : ` (${dims(fit.volume)})`}.</p>`;
    } else if (fit.status === 'rotate') {
      box.className = 'fit fit-warn';
      box.innerHTML = `${icons.warn}<strong>Fits if it's turned</strong><p>Too big the way it sits now, but it fits on our ${PRINTER_NAME} when rotated. We'll orient it for printing.</p>`;
    } else {
      box.className = 'fit fit-bad';
      const names = ['wide', 'deep', 'tall'];
      const over = fit.over.map((o, i) => o > 0 ? `${o.toFixed(o >= 10 ? 0 : 1)} mm too ${names[i]}` : '').filter(Boolean).join(', ');
      box.innerHTML = `${icons.bad}<strong>Bigger than our build plate</strong><p>${over ? over.charAt(0).toUpperCase() + over.slice(1) : 'Too big'} for our ${PRINTER_NAME} (${dims(fit.volume)}). Ask us about printing it in parts or at a smaller scale.</p>`;
    }
  }

  function useInQuote() {
    if (!model) return;
    const s = toMillimetres(model.measured.size, unit).map(v => v.toFixed(1));
    const size = $('q-size'), notes = $('q-notes');
    const radio = document.querySelector('input[name="service"][value="Print my file"]');
    if (radio) radio.checked = true;
    if (size) size.value = `${s[0]} × ${s[1]} × ${s[2]} mm (from ${model.name})`;
    if (notes && !notes.value.includes(model.name)) {
      const f = UNITS[unit], cm3 = model.measured.volume * f * f * f / 1000;
      notes.value = (notes.value ? notes.value.trim() + '\n' : '') + `File: ${model.name} (checked on your website: ${s.join(' × ')} mm, about ${cm3.toFixed(1)} cm³).`;
    }
    const note = $('q-prefill');
    if (note) { note.hidden = false; note.textContent = `Filled in from ${model.name}. Remember to attach the file to the email.`; }
    document.getElementById('quote').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => $('q-name')?.focus({ preventScroll: true }), 600);
  }

  // ---------- Status ----------
  function setLoading(on, text) { stage.classList.toggle('is-loading', on); if (text) loadingText.textContent = text; }
  function showError(title, message) {
    errorBox.hidden = false;
    errorBox.innerHTML = '';
    const strong = document.createElement('strong'); strong.textContent = title;
    const p = document.createElement('span'); p.textContent = message;
    errorBox.append(strong, p);
  }
  function hideError() { errorBox.hidden = true; }
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
}
})();
