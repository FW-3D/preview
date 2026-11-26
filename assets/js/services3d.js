// F.W.D. services: three full-screen, scroll-driven scenes.
//   3D mode (html data-scenes="3d": desktop and capable phones): the stage pins; scroll moves through the scenes, crossfades the text,
//   lights the progress dots, and drives one Three.js canvas whose camera glides from scene to scene:
//     1 Print my file    – an STL drops onto the build plate and prints layer by layer
//     2 Help me create   – a rough pencil sketch morphs into a finished 3D model
//     3 Rent printer time – a printer with a ticking clock and the week filling up
//   Everything else (older / low-power devices, reduced motion): scenes stack, each animates its SVG once.
//   In 3D mode you can drag sideways to spin the model and pinch to zoom; vertical swipes still scroll the page.
// Plain script; Three.js is pulled in with import() only in 3D mode. If that fails, the SVGs stay as the visuals.
(function () {
  'use strict';
  var root = document.documentElement;
  var sec = document.getElementById('scenes');
  if (!sec) return;
  var scenes = Array.prototype.slice.call(sec.querySelectorAll('.scene'));
  var dots = Array.prototype.slice.call(sec.querySelectorAll('.scene-dots button'));
  var N = scenes.length;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 3D mode is decided in index.html's <head> (data-scenes): desktop and capable phones; older/low-power devices stack.
  var pinned = root.getAttribute('data-scenes') === '3d' && !reduce;

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var smoothstep = function (a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  // ---------- Booking widget (scene 3): clock counts up to 8 h, days light up ----------
  var tH = sec.querySelector('.t-h'), tM = sec.querySelector('.t-m');
  var days = Array.prototype.slice.call(sec.querySelectorAll('.booking-days li'));
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  function setBooking(t) {
    t = clamp(t, 0, 1);
    var mins = Math.round(t * 8 * 4) * 15; // quarter-hour ticks
    if (tH) { tH.textContent = pad(Math.floor(mins / 60)); tM.textContent = pad(mins % 60); }
    days.forEach(function (d, i) { d.classList.toggle('on', t >= (i + 1) / (days.length + 1)); });
  }

  // ---------- Stacked mode ----------
  if (!pinned) {
    var playBooking = function () {
      if (reduce) return setBooking(1);
      var t0 = null;
      (function step(now) { if (t0 === null) t0 = now; var t = (now - t0) / 2600; setBooking(ease(clamp(t, 0, 1))); if (t < 1) requestAnimationFrame(step); })(performance.now());
    };
    if (!('IntersectionObserver' in window) || reduce) { scenes.forEach(function (s) { s.classList.add('is-visible'); }); setBooking(1); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-visible');
        if (e.target.querySelector('.booking')) playBooking();
        io.unobserve(e.target);
      });
    }, { threshold: 0.35 });
    scenes.forEach(function (s) { io.observe(s); });
    return;
  }

  // ---------- Pinned mode: scroll → scene position s in [0, N) ----------
  function scrollS() {
    var range = sec.offsetHeight - window.innerHeight;
    var p = range > 0 ? clamp(-sec.getBoundingClientRect().top / range, 0, 1) : 0;
    return Math.min(p * N, N - 0.0001);
  }
  var active = -1;
  function layout(s) {
    sec.style.setProperty('--s', s.toFixed(3));
    var best = 0, bestO = -1;
    scenes.forEach(function (el, i) {
      // Old text leaves (0.78–0.88) before the new text arrives (0.92–1.02): no overlapping words mid-glide.
      var fin = i === 0 ? 1 : smoothstep(i - 0.08, i + 0.02, s);
      var fout = i === N - 1 ? 1 : 1 - smoothstep(i + 0.78, i + 0.88, s);
      var o = fin * fout;
      el.style.opacity = o.toFixed(3);
      var copy = el.firstElementChild;
      copy.style.transform = 'translateY(' + ((1 - fin) * 60 - (1 - fout) * 60).toFixed(1) + 'px)';
      el.inert = o < 0.5;
      if (o > bestO) { bestO = o; best = i; }
    });
    if (best !== active) {
      active = best;
      scenes.forEach(function (el, i) { el.classList.toggle('is-active', i === best); if (i === best) el.classList.add('is-visible'); });
      dots.forEach(function (d, i) { d.setAttribute('aria-current', String(i === best)); });
    }
    setBooking((s - 2) / 0.62);
  }
  dots.forEach(function (d) {
    d.addEventListener('click', function () {
      var i = +d.getAttribute('data-go');
      var range = sec.offsetHeight - window.innerHeight;
      var top = sec.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + ((i + 0.55) / N) * range, behavior: 'smooth' });
    });
  });
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; layout(scrollS()); }); } }, { passive: true });
  window.addEventListener('resize', function () { layout(scrollS()); });
  layout(scrollS());

  // ---------- 3D ----------
  Promise.all([import('three')]).then(function (m) { start3D(m[0]); })
    .catch(function (err) { console.warn('Services 3D not loaded, showing illustrations instead.', err); });

  function start3D(THREE) {
    var host = sec.querySelector('.scenes-canvas');
    var stage = sec.querySelector('.scenes-stage');
    var touch = window.matchMedia('(pointer: coarse)').matches;
    // Phones: no MSAA and at most 1.5x pixels (sharp enough, much lighter on battery); desktop up to 2x.
    var MAX_PR = touch ? 1.5 : 2;
    var pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PR);
    var renderer = new THREE.WebGLRenderer({ antialias: !touch, alpha: true, powerPreference: touch ? 'default' : 'high-performance' });
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.localClippingEnabled = true;
    host.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(30, 1, 1, 12000);
    var hemi = new THREE.HemisphereLight(0xffffff, 0x555555, 1.3); scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-400, 700, 900); scene.add(key);
    var rimA = new THREE.DirectionalLight(0xffffff, 3); rimA.position.set(-900, 300, -700); scene.add(rimA);
    var rimB = new THREE.DirectionalLight(0xffffff, 3); rimB.position.set(900, -100, -600); scene.add(rimB);

    var GAP = 1000;
    var groups = [0, 1, 2].map(function (i) { var g = new THREE.Group(); g.position.x = i * GAP; scene.add(g); return g; });
    var stops = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    var along = function (t, out) {
      out = out || new THREE.Color();
      return t < .5 ? out.lerpColors(stops[0], stops[1], t * 2) : out.lerpColors(stops[1], stops[2], (t - .5) * 2);
    };
    function paintByHeight(geo, minY, maxY, band) {
      var pos = geo.getAttribute('position'), col = geo.getAttribute('color') || new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      var c = new THREE.Color();
      for (var i = 0; i < pos.count; i++) {
        var y = pos.getY(i), t = clamp((y - minY) / (maxY - minY), 0, 1);
        along(t, c);
        if (band) c.multiplyScalar(Math.floor(y / band) % 2 ? 0.9 : 1); // visible print layer lines
        col.setXYZ(i, c.r, c.g, c.b);
      }
      geo.setAttribute('color', col); col.needsUpdate = true;
    }
    var lineMat = function (opacity) { return new THREE.LineBasicMaterial({ transparent: true, opacity: opacity }); };

    // ===== Scene 1: STL drops onto the plate, then prints layer by layer =====
    var S1 = {};
    (function () {
      var g = groups[0];
      S1.plateMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
      var plate = new THREE.Mesh(new THREE.BoxGeometry(280, 10, 280), S1.plateMat); plate.position.y = -5; g.add(plate);
      var gp = [];
      for (var v = -140; v <= 140; v += 20) { gp.push(v, 0.4, -140, v, 0.4, 140, -140, 0.4, v, 140, 0.4, v); }
      var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
      S1.grid = new THREE.LineSegments(gg, lineMat(0.35)); g.add(S1.grid);

      // The model: a twisted star vase (a classic 3D print).
      var star = new THREE.Shape(), P = 10;
      for (var i = 0; i <= P; i++) { var a = i / P * Math.PI * 2, r = i % 2 ? 30 : 50; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      var H = 160; S1.H = H;
      var geo = new THREE.ExtrudeGeometry(star, { depth: H, steps: 60, bevelEnabled: false, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      var pos = geo.getAttribute('position');
      for (var k = 0; k < pos.count; k++) {
        var y = pos.getY(k), x = pos.getX(k), z = pos.getZ(k), t = y / H;
        var tw = t * 1.3, s = 1 + 0.28 * Math.sin(t * Math.PI) - 0.1 * t;
        pos.setXYZ(k, (x * Math.cos(tw) - z * Math.sin(tw)) * s, y, (x * Math.sin(tw) + z * Math.cos(tw)) * s);
      }
      geo.computeVertexNormals();
      paintByHeight(geo, 0, H, 3.2);
      S1.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
      S1.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, clippingPlanes: [S1.clip], emissive: 0x000000 });
      S1.inner = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: 0.9, clippingPlanes: [S1.clip] });
      g.add(new THREE.Mesh(geo, S1.mat), new THREE.Mesh(geo, S1.inner));
      // The "file": a wireframe ghost of the same model that drops in.
      S1.ghostMat = lineMat(0.7);
      S1.ghost = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), S1.ghostMat); g.add(S1.ghost);
      // Print head with a glowing tip.
      S1.head = new THREE.Group();
      S1.headMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 });
      var body = new THREE.Mesh(new THREE.BoxGeometry(34, 24, 34), S1.headMat); body.position.y = 26;
      var tip = new THREE.Mesh(new THREE.ConeGeometry(7, 14, 16), S1.headMat); tip.rotation.x = Math.PI; tip.position.y = 8;
      S1.glowMat = new THREE.MeshBasicMaterial();
      var glow = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), S1.glowMat);
      S1.light = new THREE.PointLight(0xffffff, 0, 160, 1.6); S1.light.position.y = 2;
      S1.head.add(body, tip, glow, S1.light); g.add(S1.head);
    })();
    function scene1(t, time) {
      var drop = ease(clamp(t / 0.18, 0, 1));
      S1.ghost.position.y = (1 - drop) * 360;
      var printT = clamp((t - 0.18) / 0.42, 0, 1), h = printT * S1.H;
      S1.clip.constant = t < 0.18 ? -1 : h + 0.01;
      S1.ghostMat.opacity = t < 0.18 ? 0.75 : 0.75 - 0.6 * clamp((t - 0.18) / 0.47, 0, 1);
      var headOn = smoothstep(0.13, 0.2, t) * (1 - smoothstep(0.6, 0.68, t));
      S1.head.visible = headOn > 0.01;
      S1.head.scale.setScalar(Math.max(0.01, headOn));
      var ang = time * 4.2, r = 34 * (1 + 0.28 * Math.sin(printT * Math.PI) - 0.1 * printT);
      S1.head.position.set(Math.cos(ang) * r, h + 2, Math.sin(ang) * r);
      S1.light.intensity = headOn * 9000;
      S1.grid.material.opacity = 0.25 + 0.35 * headOn;
      groups[0].rotation.y = -0.55 + t * 0.9;
    }

    // ===== Scene 2: pencil sketch → finished model (a phone stand) =====
    var S2 = {};
    (function () {
      var g = groups[1];
      var rect = function (x0, y0, x1, y1) { var s = new THREE.Shape(); s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.lineTo(x0, y0); return s; };
      var back = new THREE.Shape(); back.moveTo(34, 12); back.lineTo(58, 12); back.lineTo(118, 132); back.lineTo(98, 140); back.lineTo(34, 12);
      var shapes = [rect(0, 0, 170, 12), back, rect(140, 0, 154, 38)];
      var geo = new THREE.ExtrudeGeometry(shapes, { depth: 100, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.6, bevelSegments: 1, curveSegments: 1 });
      geo.translate(-85, 0, -50);
      paintByHeight(geo, 0, 140, 0);
      S2.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05, transparent: true, opacity: 0, emissive: 0x000000 });
      S2.mesh = new THREE.Mesh(geo, S2.mat); g.add(S2.mesh);
      // Pencil strokes: every edge drawn twice, with wobble and overshoot that settle as the design is refined.
      var edges = new THREE.EdgesGeometry(geo, 30).getAttribute('position');
      var base = [], jit = [];
      var rnd = function (m) { return (Math.random() * 2 - 1) * m; };
      for (var pass = 0; pass < 2; pass++) {
        for (var i = 0; i < edges.count; i += 2) {
          var a = new THREE.Vector3().fromBufferAttribute(edges, i), b = new THREE.Vector3().fromBufferAttribute(edges, i + 1);
          var dir = b.clone().sub(a).normalize();
          base.push(a.x, a.y, a.z, b.x, b.y, b.z);
          var o1 = dir.clone().multiplyScalar(-Math.random() * 12), o2 = dir.clone().multiplyScalar(Math.random() * 12);
          jit.push(o1.x + rnd(7), o1.y + rnd(7), o1.z + rnd(4), o2.x + rnd(7), o2.y + rnd(7), o2.z + rnd(4));
        }
      }
      S2.base = new Float32Array(base); S2.jit = new Float32Array(jit);
      var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(base.length), 3));
      S2.lineMat = lineMat(1);
      S2.lines = new THREE.LineSegments(lg, S2.lineMat); g.add(S2.lines);
      S2.count = base.length / 3;
      // Sketch paper grid behind.
      var pp = [];
      for (var x = -180; x <= 180; x += 30) pp.push(x, -40, -90, x, 200, -90);
      for (var y = -40; y <= 200; y += 30) pp.push(-180, y, -90, 180, y, -90);
      var pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      S2.paper = new THREE.LineSegments(pg, lineMat(0.25)); g.add(S2.paper);
      S2.pencil = new THREE.Color(); S2.ink = new THREE.Color();
    })();
    function scene2(t) {
      var draw = clamp(t / 0.16, 0, 1);
      var m = ease(clamp((t - 0.14) / 0.31, 0, 1));
      var solid = smoothstep(0.36, 0.6, t);
      var arr = S2.lines.geometry.getAttribute('position');
      for (var i = 0; i < S2.base.length; i++) arr.array[i] = S2.base[i] + S2.jit[i] * (1 - m);
      arr.needsUpdate = true;
      S2.lines.geometry.setDrawRange(0, Math.floor(S2.count * draw / 2) * 2);
      S2.lineMat.color.copy(S2.pencil).lerp(S2.ink, m);
      S2.lineMat.opacity = 1 - 0.7 * solid;
      S2.mat.opacity = solid; S2.mat.depthWrite = solid > 0.6;
      S2.mesh.visible = solid > 0.01;
      S2.paper.material.opacity = 0.25 * (1 - solid);
      var turn = ease(clamp((t - 0.18) / 0.44, 0, 1));
      groups[1].rotation.set(0.32 * turn, -0.8 * turn, 0);
    }

    // ===== Scene 3: printer with a ticking clock behind it =====
    var S3 = {};
    (function () {
      var g = groups[2];
      var W = 200, H = 230, D = 200;
      S3.bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.55, metalness: 0.2 });
      var panel = function (w, h, d, x, y, z) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), S3.bodyMat); m.position.set(x, y, z); g.add(m); };
      panel(W, H, 6, 0, H / 2, -D / 2);               // back
      panel(6, H, D, -W / 2, H / 2, 0); panel(6, H, D, W / 2, H / 2, 0); // sides
      panel(W, 8, D, 0, H - 4, 0);                    // top
      panel(W, 26, D, 0, 13, 0);                      // base
      S3.glassMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.1, depthWrite: false });
      var glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 8, H - 34), S3.glassMat); glass.position.set(0, H / 2 + 9, D / 2); g.add(glass);
      S3.frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), lineMat(0.9)); S3.frame.position.y = H / 2; g.add(S3.frame);
      S3.stripMat = new THREE.MeshBasicMaterial();
      var strip = new THREE.Mesh(new THREE.BoxGeometry(W - 30, 4, 2), S3.stripMat); strip.position.set(0, 13, D / 2 + 1); g.add(strip);
      S3.bedMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
      var bed = new THREE.Mesh(new THREE.BoxGeometry(150, 5, 150), S3.bedMat); bed.position.y = 52; g.add(bed);
      var rail = new THREE.Mesh(new THREE.BoxGeometry(W - 12, 6, 8), S3.bodyMat); rail.position.set(0, 186, -20); g.add(rail);
      S3.headMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 });
      S3.head = new THREE.Mesh(new THREE.BoxGeometry(32, 28, 32), S3.headMat); S3.head.position.y = 170; g.add(S3.head);
      var pgeo = new THREE.CylinderGeometry(26, 30, 60, 24, 12); pgeo.translate(0, 30, 0);
      paintByHeight(pgeo, 0, 60, 3);
      S3.print = new THREE.Mesh(pgeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 })); S3.print.position.y = 54.5; g.add(S3.print);
      S3.inLight = new THREE.PointLight(0xffffff, 0, 260, 1.4); S3.inLight.position.set(0, 160, 40); g.add(S3.inLight);
      // Clock: 60 ticks on a ring behind the printer, plus two hands.
      var clock = new THREE.Group(); clock.position.set(0, 130, -230); g.add(clock);
      S3.tickMat = new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
      S3.ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 1, 4), S3.tickMat, 60);
      S3.tickOff = new THREE.Color(); S3.tmp = new THREE.Color();
      S3.place = function (i, lit) {
        var a = i / 60 * Math.PI * 2, major = i % 5 === 0, len = (major ? 28 : 15) * (lit ? 1.35 : 1), r = 205;
        var mtx = new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * r, Math.cos(a) * r, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -a), new THREE.Vector3(major ? 1.6 : 1, len, 1));
        S3.ticks.setMatrixAt(i, mtx);
      };
      for (var i = 0; i < 60; i++) { S3.place(i, false); S3.ticks.setColorAt(i, new THREE.Color(0x888888)); }
      clock.add(S3.ticks);
      S3.handMat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
      var hand = function (len, w) { var gh = new THREE.BoxGeometry(w, len, 4); gh.translate(0, len / 2 - 10, 0); var mh = new THREE.Mesh(gh, S3.handMat); clock.add(mh); return mh; };
      S3.minute = hand(190, 6); S3.hour = hand(130, 9);
      S3.lit = -1;
    })();
    function scene3(t, time) {
      var b = clamp(t / 0.62, 0, 1);
      var ticksLit = Math.floor(b * 60);
      if (ticksLit !== S3.lit) {
        for (var i = 0; i < 60; i++) { var on = i < ticksLit; S3.place(i, on); S3.ticks.setColorAt(i, on ? along(i / 59, S3.tmp) : S3.tickOff); }
        S3.ticks.instanceMatrix.needsUpdate = true; S3.ticks.instanceColor.needsUpdate = true; S3.lit = ticksLit;
      }
      S3.tickMat.emissiveIntensity = 0.25;
      // Ticking: the minute hand jumps a step at a time, with a tiny overshoot.
      var steps = b * 96, whole = Math.floor(steps), frac = steps - whole;
      var tick = whole + (frac < 0.25 ? ease(frac / 0.25) : 1);
      S3.minute.rotation.z = -tick / 12 * Math.PI * 2;
      S3.hour.rotation.z = -b * 8 / 12 * Math.PI * 2;
      S3.head.position.x = Math.sin(time * 2.1) * 55; S3.head.position.z = Math.cos(time * 1.4) * 40;
      S3.print.scale.y = Math.max(0.02, b);
      S3.inLight.intensity = 6000 + Math.sin(time * 6) * 800;
      groups[2].rotation.y = 0.42 - t * 0.6;
    }

    // ---------- Colours (palette + light/dark) ----------
    function applyTheme() {
      var css = getComputedStyle(root), dark = root.classList.contains('is-dark');
      ['--a1', '--a2', '--a3'].forEach(function (v, i) { stops[i].set(css.getPropertyValue(v).trim() || ['#FF7A1A', '#FF3D6E', '#FFB020'][i]); });
      var text = new THREE.Color(css.getPropertyValue('--text').trim() || '#222120');
      var lineStrong = new THREE.Color(css.getPropertyValue('--line-strong').trim() || '#888888');
      rimA.color.copy(stops[0]); rimB.color.copy(stops[2]); rimA.intensity = rimB.intensity = dark ? 3.4 : 2.2;
      hemi.intensity = dark ? 1.2 : 1.5;
      // scene 1
      S1.plateMat.color.set(dark ? '#2C2A28' : '#E6E2DC');
      S1.grid.material.color.copy(stops[0]);
      S1.ghostMat.color.copy(text);
      S1.inner.color.set(dark ? '#3A2420' : '#5A2A22');
      S1.mat.emissive.copy(stops[1]); S1.mat.emissiveIntensity = dark ? 0.12 : 0.04;
      S1.headMat.color.set(dark ? '#D8D3CC' : '#2B2A28');
      S1.glowMat.color.copy(stops[2]); S1.light.color.copy(stops[2]);
      // scene 2
      S2.pencil.copy(text).lerp(new THREE.Color(dark ? '#1B1A19' : '#F6F4F1'), 0.35);
      S2.ink.copy(stops[1]);
      S2.paper.material.color.copy(lineStrong);
      S2.mat.emissive.copy(stops[1]); S2.mat.emissiveIntensity = dark ? 0.1 : 0.03;
      // scene 3
      S3.bodyMat.color.set(dark ? '#34322F' : '#2B2A28');
      S3.frame.material.color.copy(stops[1]);
      S3.glassMat.color.copy(stops[1]);
      S3.stripMat.color.copy(stops[0]);
      S3.bedMat.color.set('#6B6762');
      S3.headMat.color.set('#D8D3CC');
      S3.inLight.color.copy(stops[2]);
      S3.tickOff.copy(lineStrong);
      S3.tickMat.emissive.copy(stops[1]);
      S3.handMat.color.copy(text);
      S3.lit = -1; // repaint ticks
      // re-colour the gradient-painted models
      groups[0].children.forEach(function (o) { if (o.isMesh && o.material === S1.mat) paintByHeight(o.geometry, 0, S1.H, 3.2); });
      paintByHeight(S2.mesh.geometry, 0, 140, 0);
      paintByHeight(S3.print.geometry, 0, 60, 3);
    }
    applyTheme();
    document.addEventListener('fwd:themechange', applyTheme);

    // ---------- Camera path: one viewpoint per scene, gliding between them ----------
    var views = [
      { pos: new THREE.Vector3(0, 330, 640), look: new THREE.Vector3(0, 70, 0) },
      { pos: new THREE.Vector3(GAP, 75, 640), look: new THREE.Vector3(GAP, 62, 0) },
      { pos: new THREE.Vector3(2 * GAP, 250, 1060), look: new THREE.Vector3(2 * GAP, 125, 0) },
    ];
    var camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), pointer = { x: 0, y: 0 }, sp = { x: 0, y: 0 };
    if (!touch) window.addEventListener('pointermove', function (e) { pointer.x = e.clientX / window.innerWidth * 2 - 1; pointer.y = e.clientY / window.innerHeight * 2 - 1; }, { passive: true });

    var width = 1, height = 1, portrait = false;
    function resize() {
      var r = stage.getBoundingClientRect();
      width = Math.max(1, r.width); height = Math.max(1, r.height);
      portrait = width < 760;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Desktop: 3D in the right half, next to the text. Phones: 3D in the top part, text below.
      if (portrait) camera.setViewOffset(width, height, 0, height * 0.17, width, height);
      else camera.setViewOffset(width, height, -width * (width > 1100 ? 0.2 : 0.17), 0, width, height);
      camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(stage);
    resize();

    // ---------- Touch / mouse: drag sideways to spin the model, pinch to zoom ----------
    // The canvas has touch-action: pan-y, so vertical swipes still scroll the page natively;
    // only sideways drags and two-finger pinches reach this code.
    var yaw = [0, 0, 0], yawVel = 0, zoom = 1, zoomTarget = 1, activeScene = 0, pts = new Map(), pinch = null;
    var spread = function () { var a = Array.from(pts.values()); return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
    function interacted() { if (!sec.classList.contains('interacted')) sec.classList.add('interacted'); }
    host.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { host.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
      if (pts.size === 2) pinch = { d: spread(), z: zoomTarget };
      yawVel = 0; host.classList.add('is-dragging');
    });
    host.addEventListener('pointermove', function (e) {
      var p = pts.get(e.pointerId); if (!p) return;
      var dx = e.clientX - p.x;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) {
        var d = dx * (touch ? 0.0075 : 0.006);
        yaw[activeScene] += d; yawVel = clamp(d, -0.04, 0.04); interacted();
      } else if (pts.size === 2 && pinch) {
        zoomTarget = clamp(pinch.z * spread() / pinch.d, 0.6, 1.7); interacted();
      }
      sec.dataset.yaw = yaw[activeScene].toFixed(2); sec.dataset.zoom = zoomTarget.toFixed(2);
    });
    var release = function (e) {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) host.classList.remove('is-dragging');
    };
    host.addEventListener('pointerup', release);
    host.addEventListener('pointercancel', release); // the browser took over (page scroll): stop spinning

    // ---------- Smoothness: adaptive pixel ratio ----------
    // If frames are slow on this device, step the pixel ratio down instead of stuttering.
    var slow = 0, frames = 0, lastNow = 0;
    function watchSpeed(now) {
      var dt = lastNow ? now - lastNow : 16; lastNow = now;
      if (dt > 200) return;              // just came back from a pause
      frames++;
      slow = slow * 0.95 + (dt > 34 ? 0.05 : 0);
      if (frames > 90 && slow > 0.5 && pixelRatio > (touch ? 0.85 : 1)) {
        pixelRatio = Math.max(touch ? 0.85 : 1, pixelRatio - 0.35);
        resize(); frames = 0; slow = 0;
        sec.dataset.pr = pixelRatio.toFixed(2);
      }
    }

    var smoothS = scrollS(), t0 = null;
    function frame(now) {
      if (t0 === null) t0 = now;
      var time = (now - t0) / 1000;
      watchSpeed(now);
      var target = scrollS();
      smoothS += (target - smoothS) * 0.14;
      var s = smoothS, i = Math.min(N - 1, Math.floor(s)), local = s - i;
      layout(target);

      // The scene on screen takes the drags; the others ease back to their own motion.
      var nowScene = Math.min(N - 1, Math.max(0, Math.round(s - 0.38)));
      if (nowScene !== activeScene) { activeScene = nowScene; zoomTarget = 1; yawVel = 0; }
      if (!pts.size) { yaw[activeScene] += yawVel; yawVel *= 0.86; } // short, soft momentum
      for (var j = 0; j < N; j++) if (j !== activeScene) yaw[j] *= 0.94;
      zoom += (zoomTarget - zoom) * 0.15;

      // camera: hold on scene i, then glide to i+1 in the last part of the segment (with a little arc)
      var k = i < N - 1 ? ease(smoothstep(0.8, 0.995, local)) : 0;
      var a = views[i], b = views[Math.min(N - 1, i + 1)];
      camPos.lerpVectors(a.pos, b.pos, k); camLook.lerpVectors(a.look, b.look, k);
      camPos.y += Math.sin(k * Math.PI) * 140; camPos.z += Math.sin(k * Math.PI) * 160;
      // Tall phone screens show less width: step back so the model still fits, then apply the pinch zoom.
      var fit = portrait ? Math.max(1, 0.95 / camera.aspect) : 1;
      camPos.sub(camLook).multiplyScalar(fit / zoom).add(camLook);
      sp.x += (pointer.x - sp.x) * 0.05; sp.y += (pointer.y - sp.y) * 0.05;
      camera.position.set(camPos.x + sp.x * 30, camPos.y - sp.y * 18, camPos.z);
      camera.lookAt(camLook);

      // each scene's own animation runs on its local progress (scenes stay at their end state once passed)
      scene1(i === 0 ? local : 1, time);
      scene2(i === 1 ? local : i > 1 ? 1 : 0);
      scene3(i === 2 ? local : 0, time);
      for (var g = 0; g < N; g++) groups[g].rotation.y += yaw[g];
      renderer.render(scene, camera);
      if (!sec.classList.contains('scenes-3d-ready')) sec.classList.add('scenes-3d-ready');
    }
    // Only render while the section is on screen and the tab is visible (battery-friendly).
    var visible = false, running = false;
    function update() {
      var on = visible && !document.hidden;
      if (on === running) return;
      running = on; lastNow = 0;
      renderer.setAnimationLoop(on ? frame : null);
      sec.dataset.running = String(on);
    }
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; update(); }).observe(sec);
    document.addEventListener('visibilitychange', update);
    frame(performance.now());
  }
})();
