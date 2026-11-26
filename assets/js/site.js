// F.W.D. site behaviour (no libraries): menu, header, scroll effects, quote-by-email form.
// The 3D parts live in hero3d.js and stl-viewer.js and only load on the home page.
(function () {
  'use strict';
  var EMAIL = 'genesis@goldengoalglobal.us';
  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) root.classList.add('anim');

  // ---------- Light/dark state ----------
  // html.is-dark mirrors the device's light/dark setting.
  // Anything drawn in JS (3D hero, STL viewer) listens for 'fwd:themechange' to recolour itself.
  var mqDark = window.matchMedia('(prefers-color-scheme: dark)');
  function syncTheme() {
    root.classList.toggle('is-dark', mqDark.matches);
    document.dispatchEvent(new CustomEvent('fwd:themechange'));
  }
  mqDark.addEventListener('change', syncTheme);
  window.FWDTheme = { sync: syncTheme };
  syncTheme();

  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  // ---------- Mobile menu ----------
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  function setMenu(open) {
    document.body.classList.toggle('nav-open', open);
    if (toggle) { toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
  }
  if (toggle && nav) {
    toggle.addEventListener('click', function () { setMenu(!document.body.classList.contains('nav-open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) { setMenu(false); toggle.focus(); } });
    window.matchMedia('(min-width: 900px)').addEventListener('change', function (m) { if (m.matches) setMenu(false); });
  }

  // ---------- Scroll-driven effects (one rAF-throttled handler) ----------
  var header = document.querySelector('.site-header');
  var progress = document.querySelector('.scroll-progress');
  var hero = document.querySelector('.hero');
  var marquee = document.querySelector('.marquee-track');
  var steps = document.querySelector('.steps-progress');
  var lastY = window.scrollY, ticking = false;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function onScroll() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    var max = document.documentElement.scrollHeight - vh;
    if (progress) progress.style.setProperty('--progress', max > 0 ? (y / max).toFixed(4) : 0);
    if (header) {
      header.classList.toggle('is-scrolled', y > 12);
      var goingDown = y > lastY + 4, goingUp = y < lastY - 4;
      if (goingDown && y > 500 && !document.body.classList.contains('nav-open')) header.classList.add('is-hidden');
      else if (goingUp || y < 200) header.classList.remove('is-hidden');
    }
    lastY = y;
    if (reduceMotion) return;
    if (hero) {
      var range = hero.offsetHeight - vh;
      var p = range > 0 ? clamp01((y - hero.offsetTop) / range) : 0;
      hero.style.setProperty('--hero-p', p.toFixed(4));
    }
    if (marquee) {
      var r = marquee.parentElement.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) marquee.style.setProperty('--marquee-x', (-(vh - r.top) * 0.35).toFixed(1) + 'px');
    }
    if (steps) {
      var s = steps.parentElement.getBoundingClientRect();
      steps.style.setProperty('--steps-p', clamp01((vh * 0.85 - s.top) / (s.height)).toFixed(3));
    }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  // ---------- Reveal on scroll ----------
  var revealEls = document.querySelectorAll('[data-reveal]');
  if (!reduceMotion && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  }

  // ---------- Gentle 3D tilt on cards (mouse only) ----------
  if (!reduceMotion && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('[data-tilt]').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = 'perspective(900px) rotateX(' + (-y * 5).toFixed(2) + 'deg) rotateY(' + (x * 6).toFixed(2) + 'deg) translateY(-4px)';
      });
      card.addEventListener('pointerleave', function () { card.style.transform = ''; });
    });
  }

  // ---------- Service links pre-select the quote form ----------
  var serviceMap = { print: 'Print my file', create: 'Help me create', rent: 'Rent printer time (waitlist)' };
  document.querySelectorAll('[data-service]').forEach(function (link) {
    link.addEventListener('click', function () {
      var value = serviceMap[link.getAttribute('data-service')];
      var radio = value && document.querySelector('input[name="service"][value="' + value + '"]');
      if (radio) radio.checked = true;
    });
  });

  // ---------- Quote form -> email ----------
  var form = document.getElementById('quote-form');
  if (!form) return;
  var result = document.getElementById('quote-result');
  var textBox = document.getElementById('quote-text');
  var copyBtn = document.getElementById('copy-quote');

  function val(name) { var el = form.elements[name]; return el ? String(el.value || '').trim() : ''; }
  function check(id, ok) {
    var input = document.getElementById(id), err = document.getElementById(id + '-err');
    input.setAttribute('aria-invalid', ok ? 'false' : 'true');
    if (err) err.hidden = ok;
    return ok;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var okName = check('q-name', val('name') !== '');
    var okContact = check('q-contact', val('contact') !== '');
    if (!okName) { document.getElementById('q-name').focus(); return; }
    if (!okContact) { document.getElementById('q-contact').focus(); return; }

    var service = (form.querySelector('input[name="service"]:checked') || {}).value || 'Print my file';
    var lines = [
      'Hi F.W.D.,', '', 'I would like a quote.', '',
      'Service: ' + service,
      'Name: ' + val('name'),
      'Contact: ' + val('contact'),
      'Copies: ' + (val('quantity') || '1'),
      'Color: ' + val('color'),
      'Size: ' + (val('size') || 'Use the file size / discuss'),
      'Delivery area: ' + (val('area') || 'Not given'),
      '', 'About the project:', val('notes') || '(no notes)', '',
      service === 'Print my file' ? '[Attach your 3D file(s) to this email before sending]' : '[Attach any reference photos or sketches before sending]'
    ];
    var body = lines.join('\n');
    var subject = 'F.W.D. quote request: ' + service + ' (' + val('name') + ')';
    textBox.textContent = 'To: ' + EMAIL + '\nSubject: ' + subject + '\n\n' + body;
    result.hidden = false;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  });

  ['q-name', 'q-contact'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', function () { if (this.value.trim()) check(id, true); });
  });

  copyBtn.addEventListener('click', function () {
    var text = textBox.textContent;
    function done() { copyBtn.textContent = 'Copied ✓'; setTimeout(function () { copyBtn.textContent = 'Copy text'; }, 2000); }
    function fallback() {
      var range = document.createRange(); range.selectNodeContents(textBox);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      try { document.execCommand('copy'); done(); } catch (err) { /* text stays selected for manual copy */ }
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  });
})();
