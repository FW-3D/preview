// F.W.D. "Inspiration & how it works" section.
// 1) How 3D printing works: 4 steps (idea → slicing → printing → finished). Tap the tabs or Next, swipe the picture,
//    or use the arrow keys; it plays through once by itself when opened (not with reduced motion).
//    Capable devices (data-scenes="3d") get a real 3D model, loaded only when the explainer is first opened;
//    everyone else sees the light SVG version.
// 2) Inspiration gallery: filter chips, and "Get a quote for something like this" fills in the quote form.
// Plain script.
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // =================== Explainer ===================
  var fold = document.getElementById('explainer');
  if (fold) (function () {
    var stage = fold.querySelector('.ex-stage');
    var panel = fold.querySelector('.explainer');
    var tabs = Array.prototype.slice.call(fold.querySelectorAll('.ex-tabs button'));
    var copies = Array.prototype.slice.call(fold.querySelectorAll('.ex-copy'));
    var prev = fold.querySelector('[data-ex="prev"]'), next = fold.querySelector('[data-ex="next"]');
    var count = fold.querySelector('.ex-count');
    var step = 1, auto = 0, view3d = null;

    function setStep(n, byUser) {
      step = clamp(n, 1, 4);
      if (byUser) stopAuto();
      stage.setAttribute('data-step', step);
      // restart this step's SVG animation
      stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play');
      tabs.forEach(function (t, i) { var on = i + 1 === step; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      copies.forEach(function (c, i) { c.hidden = i + 1 !== step; });
      panel.setAttribute('aria-labelledby', 'ex-tab-' + step);
      count.textContent = step + ' / 4';
      prev.disabled = step === 1;
      next.innerHTML = step === 4 ? 'Start again <span class="arrow" aria-hidden="true">↺</span>' : 'Next step <span class="arrow" aria-hidden="true">→</span>';
      if (view3d) view3d.setStep(step);
    }
    function stopAuto() { clearInterval(auto); auto = 0; }
    function startAuto() {
      if (reduce || auto) return;
      auto = setInterval(function () { if (step >= 4) stopAuto(); else setStep(step + 1); }, 4200);
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { setStep(+t.getAttribute('data-step'), true); }); });
    fold.querySelector('.ex-tabs').addEventListener('keydown', function (e) {
      var k = e.key, n = step;
      if (k === 'ArrowRight' || k === 'ArrowDown') n = step % 4 + 1;
      else if (k === 'ArrowLeft' || k === 'ArrowUp') n = (step + 2) % 4 + 1;
      else if (k === 'Home') n = 1; else if (k === 'End') n = 4; else return;
      e.preventDefault(); setStep(n, true); tabs[n - 1].focus();
    });
    prev.addEventListener('click', function () { setStep(step - 1, true); });
    next.addEventListener('click', function () { setStep(step === 4 ? 1 : step + 1, true); });
    // Swipe the picture sideways to change step (vertical swipes still scroll the page).
    var sx = null, sy = 0;
    stage.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
    stage.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) setStep(step + (dx < 0 ? 1 : -1), true);
    });
    stage.addEventListener('pointercancel', function () { sx = null; });

    fold.addEventListener('toggle', function () {
      if (fold.open) {
        setStep(1);
        startAuto();
        if (!view3d && root.getAttribute('data-scenes') === '3d' && !reduce) {
          view3d = { setStep: function () {}, pending: true };
          import('three').then(function (THREE) { view3d = build3D(THREE, stage, step); })
            .catch(function (err) { view3d = null; console.warn('Explainer 3D not loaded, showing the illustration.', err); });
        }
      } else stopAuto();
      if (view3d && view3d.setOpen) view3d.setOpen(fold.open);
    });
    setStep(1);
  })();

  // The 3D version of the explainer: the same twisted vase as the services scene, built from real slices.
  function build3D(THREE, stage, startStep) {
    var host = stage.querySelector('.ex-canvas');
    var touch = window.matchMedia('(pointer: coarse)').matches;
    var renderer = new THREE.WebGLRenderer({ antialias: !touch, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    host.appendChild(renderer.domElement);
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
    var hemi = new THREE.HemisphereLight(0xffffff, 0x555555, 1.3); scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-300, 600, 700); scene.add(key);
    var rimA = new THREE.DirectionalLight(0xffffff, 2.8); rimA.position.set(-700, 200, -500); scene.add(rimA);
    var rimB = new THREE.DirectionalLight(0xffffff, 2.8); rimB.position.set(700, -100, -400); scene.add(rimB);

    var model = new THREE.Group(); scene.add(model);
    var plateMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    var plate = new THREE.Mesh(new THREE.BoxGeometry(230, 8, 230), plateMat); plate.position.y = -4; scene.add(plate);
    var gp = []; for (var v = -110; v <= 110; v += 22) gp.push(v, 0.3, -115, v, 0.3, 115, -115, 0.3, v, 115, 0.3, v);
    var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    var grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 })); scene.add(grid);

    var H = 150, L = touch ? 16 : 24, LH = H / L;
    var profile = function (t) { return { s: 1 + 0.28 * Math.sin(t * Math.PI) - 0.1 * t, tw: t * 1.3 }; };
    var starShape = function (t) {
      var p = profile(t), sh = new THREE.Shape();
      for (var i = 0; i <= 10; i++) {
        var a = i / 10 * Math.PI * 2 + p.tw, r = (i % 2 ? 30 : 50) * p.s;
        sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      return sh;
    };
    // the slices (what the printer actually makes)
    var slices = [];
    for (var i = 0; i < L; i++) {
      var g = new THREE.ExtrudeGeometry(starShape((i + 0.5) / L), { depth: LH * 0.84, bevelEnabled: false, curveSegments: 1 });
      g.rotateX(-Math.PI / 2);
      var m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05, transparent: true }));
      model.add(m); slices.push(m);
    }
    // the "3D file": a continuous wireframe of the same model
    var cont = new THREE.ExtrudeGeometry(starShape(0), { depth: H, steps: 30, bevelEnabled: false, curveSegments: 1 });
    cont.rotateX(-Math.PI / 2);
    var pos = cont.getAttribute('position');
    for (var k = 0; k < pos.count; k++) {
      var y = pos.getY(k), t = y / H, p = profile(t), x = pos.getX(k), z = pos.getZ(k);
      var s0 = profile(0).s, tw = p.tw, sc = p.s / s0;
      pos.setXYZ(k, (x * Math.cos(tw) - z * Math.sin(tw)) * sc, y, (x * Math.sin(tw) + z * Math.cos(tw)) * sc);
    }
    var wireMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 1 });
    var wire = new THREE.LineSegments(new THREE.EdgesGeometry(cont, 20), wireMat); model.add(wire);
    // print head with a glowing tip
    var head = new THREE.Group(), headMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 });
    var hb = new THREE.Mesh(new THREE.BoxGeometry(30, 22, 30), headMat); hb.position.y = 24;
    var tip = new THREE.Mesh(new THREE.ConeGeometry(6, 12, 16), headMat); tip.rotation.x = Math.PI; tip.position.y = 7;
    var glowMat = new THREE.MeshBasicMaterial(), glow = new THREE.Mesh(new THREE.SphereGeometry(3, 14, 10), glowMat);
    var hLight = new THREE.PointLight(0xffffff, 0, 140, 1.6); hLight.position.y = 2;
    head.add(hb, tip, glow, hLight); scene.add(head);

    var stops = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    var along = function (t, out) { return t < .5 ? out.lerpColors(stops[0], stops[1], t * 2) : out.lerpColors(stops[1], stops[2], (t - .5) * 2); };
    function applyTheme() {
      var css = getComputedStyle(root), dark = root.classList.contains('is-dark');
      ['--a1', '--a2', '--a3'].forEach(function (v, j) { stops[j].set(css.getPropertyValue(v).trim() || ['#FF7A1A', '#FF3D6E', '#FFB020'][j]); });
      slices.forEach(function (m, j) { along(j / (L - 1), m.material.color); m.material.emissive.copy(stops[1]); m.material.emissiveIntensity = dark ? 0.1 : 0.04; });
      wireMat.color.set(css.getPropertyValue('--text').trim() || '#222120');
      plateMat.color.set(dark ? '#2C2A28' : '#E6E2DC'); grid.material.color.copy(stops[0]);
      headMat.color.set(dark ? '#D8D3CC' : '#2B2A28'); glowMat.color.copy(stops[2]); hLight.color.copy(stops[2]);
      rimA.color.copy(stops[0]); rimB.color.copy(stops[2]);
    }
    applyTheme();
    document.addEventListener('fwd:themechange', applyTheme);

    function resize() {
      var r = stage.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
      renderer.setSize(w, h, false); camera.aspect = w / h;
      var dist = 580 * Math.max(1, 1.1 / camera.aspect);
      camera.position.set(0, 260, dist); camera.lookAt(0, 82, 0); camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(stage); resize();

    var cur = { gap: 0, wire: 1, op: 0 }, target = { gap: 0, wire: 1, op: 0 }, step = startStep, stepT0 = performance.now();
    function setStep(n) {
      step = n; stepT0 = performance.now();
      target.gap = n === 2 ? 3.2 : 0; // spread the slices apart a little to show them
      target.wire = n === 1 ? 1 : n === 2 ? 0.3 : n === 3 ? 0.15 : 0;
      target.op = n === 1 ? 0 : 1;
    }
    setStep(startStep);
    var t0 = performance.now();
    function frame(now) {
      var time = (now - t0) / 1000, since = (now - stepT0) / 1000;
      cur.gap += (target.gap - cur.gap) * 0.12; cur.wire += (target.wire - cur.wire) * 0.12; cur.op += (target.op - cur.op) * 0.12;
      var shown = step === 3 ? Math.floor(clamp(since / 3.2, 0, 1) * L) : L;
      for (var j = 0; j < L; j++) {
        var m = slices[j];
        m.visible = cur.op > 0.02 && j < shown;
        m.position.y = j * (LH + cur.gap);
        m.material.opacity = step === 2 ? 0.88 * cur.op : cur.op;
      }
      wire.visible = cur.wire > 0.02; wireMat.opacity = cur.wire;
      var printing = step === 3 && shown < L;
      head.visible = printing;
      if (printing) {
        var a = time * 4.5, p = profile(shown / L), r = 34 * p.s;
        head.position.set(Math.cos(a) * r, shown * LH + 2, Math.sin(a) * r);
        hLight.intensity = 7000;
      } else hLight.intensity = 0;
      slices.forEach(function (m) { m.material.emissiveIntensity = step === 4 ? 0.12 + 0.08 * Math.sin(time * 3) : (root.classList.contains('is-dark') ? 0.1 : 0.04); });
      model.rotation.y = time * 0.35;
      head.rotation.y = 0;
      renderer.render(scene, camera);
      if (!stage.classList.contains('ex-3d-ready')) stage.classList.add('ex-3d-ready');
    }
    var open = true, visible = false, running = false;
    function update() {
      var on = open && visible && !document.hidden;
      if (on === running) return;
      running = on; renderer.setAnimationLoop(on ? frame : null);
    }
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; update(); }).observe(stage);
    document.addEventListener('visibilitychange', update);
    return { setStep: setStep, setOpen: function (o) { open = o; update(); } };
  }

  // =================== Gallery ===================
  var gallery = document.getElementById('gallery');
  if (gallery) (function () {
    var chips = Array.prototype.slice.call(gallery.querySelectorAll('.chip'));
    var cards = Array.prototype.slice.call(gallery.querySelectorAll('.idea-card'));
    var grid = gallery.querySelector('.idea-grid');
    chips.forEach(function (c) {
      c.addEventListener('click', function () {
        var f = c.getAttribute('data-filter');
        chips.forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
        cards.forEach(function (card) { card.hidden = f !== 'all' && card.getAttribute('data-cat') !== f; });
        grid.scrollLeft = 0;
      });
    });
    // "Get a quote for something like this": choose "Help me create" and note the idea; the link then jumps to the form.
    gallery.addEventListener('click', function (e) {
      var a = e.target.closest('.idea-quote');
      if (!a) return;
      var idea = a.getAttribute('data-idea'), cat = a.getAttribute('data-idea-cat');
      var radio = document.querySelector('input[name="service"][value="Help me create"]');
      if (radio) radio.checked = true;
      var notes = document.getElementById('q-notes');
      var line = 'Idea from your gallery: ' + idea + ' (' + cat + '). ';
      if (notes && notes.value.indexOf(line) === -1) notes.value = line + (notes.value ? '\n' + notes.value : '');
      var note = document.getElementById('q-prefill');
      if (note) { note.hidden = false; note.textContent = 'Filled in from the idea gallery: ' + idea + '. Tell us what you have in mind, and attach photos or sketches to the email.'; }
    });
  })();
})();
