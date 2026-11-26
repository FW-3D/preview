// F.W.D. section navigator: the rail on the right of the home page.
// - Highlights the section you are in (Home, the three services scenes, STL viewer, quote, contact).
// - Clicking/tapping an item jumps straight there. Far jumps fade out and in instead of scrolling
//   through every animation in between; short ones scroll smoothly. Other in-page links get the same quick jump.
// - Desktop: the current label stays visible when there is room beside the content, otherwise it shows
//   briefly on arrival; other labels show on hover/focus. Phones: icon pills + a "You are here" pill.
// Plain script. Works with the services scenes in both modes (pinned 3D or stacked).
(function () {
  'use strict';
  var nav = document.getElementById('section-nav');
  if (!nav) return;
  var root = document.documentElement;
  var items = Array.prototype.slice.call(nav.querySelectorAll('a'));
  var yah = document.getElementById('you-are-here');
  var yahName = yah && yah.querySelector('strong');
  var veil = document.querySelector('.jump-veil');
  var scenes = document.getElementById('scenes');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var phone = window.matchMedia('(max-width: 760px)');
  document.body.classList.add('has-section-nav');

  var pinned = function () { return root.getAttribute('data-scenes') === '3d' && !reduce && scenes; };
  var pageY = function (el) { return el.getBoundingClientRect().top + window.scrollY; };
  var scenesRange = function () { return scenes.offsetHeight - window.innerHeight; };
  var nameOf = function (a) { return a.querySelector('.sn-text').textContent.replace(/\s+/g, ' ').trim(); };
  var targetOf = function (a) { var h = a.getAttribute('href'); return h.length > 1 ? document.getElementById(h.slice(1)) : null; };

  // Where each item "starts" (for highlighting) and where a jump should land.
  function startY(a) {
    var kind = a.getAttribute('data-kind');
    if (kind === 'home') return 0;
    if (kind === 'scene') {
      var i = +a.getAttribute('data-scene');
      if (pinned()) return pageY(scenes) + Math.max(0, (i - 0.08) / 3) * scenesRange() - (i === 0 ? window.innerHeight * 0.45 : 0);
      return pageY(targetOf(a)) - window.innerHeight * 0.45;
    }
    return pageY(targetOf(a)) - window.innerHeight * 0.45;
  }
  function landY(a) {
    var kind = a.getAttribute('data-kind');
    if (kind === 'home') return 0;
    if (kind === 'scene' && pinned()) {
      // land when that scene's animation has played out, so it shows its finished state
      return pageY(scenes) + ((+a.getAttribute('data-scene') + 0.62) / 3) * scenesRange();
    }
    return Math.max(0, pageY(targetOf(a)) - (kind === 'scene' ? 88 : 8));
  }

  // ---------- Current section ----------
  var current = null, peekTimer = 0;
  function setCurrent(a) {
    if (a === current) return;
    if (current) { current.removeAttribute('aria-current'); current.classList.remove('peek'); }
    current = a;
    a.setAttribute('aria-current', 'location');
    // Briefly show the label on arrival when it isn't shown all the time.
    clearTimeout(peekTimer);
    if (!nav.classList.contains('roomy') && !phone.matches) {
      a.classList.add('peek');
      peekTimer = setTimeout(function () { a.classList.remove('peek'); }, 2400);
    }
    if (yah) {
      yahName.textContent = nameOf(a);
      yah.classList.toggle('show', a.getAttribute('data-kind') !== 'home');
    }
  }
  function update() {
    var y = window.scrollY, pick = items[0];
    // at the very bottom, the last section counts as current even if it is short
    var atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
    for (var k = 0; k < items.length; k++) if (startY(items[k]) <= y) pick = items[k];
    setCurrent(atEnd ? items[items.length - 1] : pick);
  }
  function roomy() {
    // Room for the current label beside the content? (content is max 1180px wide, centred)
    var gutter = (window.innerWidth - Math.min(window.innerWidth - 40, 1180)) / 2;
    nav.classList.toggle('roomy', gutter >= 250);
  }
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; update(); }); } }, { passive: true });
  window.addEventListener('resize', function () { roomy(); update(); });
  roomy(); update();

  // Phones: show every name for a moment so the icons are easy to learn.
  if (phone.matches && !reduce) {
    setTimeout(function () { nav.classList.add('peek-all'); setTimeout(function () { nav.classList.remove('peek-all'); }, 2600); }, 900);
  }

  // ---------- Quick jumps ----------
  var jumping = false;
  function jumpTo(y, after) {
    var far = Math.abs(y - window.scrollY) > window.innerHeight * 1.2;
    var land = function () {
      window.scrollTo({ top: y, behavior: 'instant' });
      document.dispatchEvent(new CustomEvent('fwd:jump')); // the 3D scenes snap instead of flying through
      update();
      if (after) after();
    };
    if (reduce) return land();
    if (!far || !veil) { window.scrollTo({ top: y, behavior: 'smooth' }); if (after) setTimeout(after, 500); return; }
    if (jumping) return;
    jumping = true;
    veil.classList.add('on');
    setTimeout(function () {
      land();
      requestAnimationFrame(function () { requestAnimationFrame(function () { veil.classList.remove('on'); jumping = false; }); });
    }, 170);
  }
  function focusQuietly(el) {
    if (!el) return;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }

  nav.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    var target = targetOf(a);
    jumpTo(landY(a), function () {
      var h = a.getAttribute('href');
      history.replaceState(null, '', h === '#' ? location.pathname + location.search : h);
      if (a.getAttribute('data-kind') === 'scene') focusQuietly(target.querySelector('.scene-title'));
      else if (target) focusQuietly(target);
    });
  });

  // Other in-page links (hero buttons, scene buttons, FAQ links...) get the same quick jump when far.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a || nav.contains(a) || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var id = a.getAttribute('href').slice(1);
    var el = id && document.getElementById(id);
    if (!el || a.classList.contains('skip-link')) return;
    if (Math.abs(pageY(el) - window.scrollY) <= window.innerHeight * 1.2) return; // short: normal smooth scroll
    e.preventDefault();
    var navItem = items.filter(function (x) { return x.getAttribute('href') === '#' + id; })[0];
    jumpTo(navItem ? landY(navItem) : Math.max(0, pageY(el) - 8), function () {
      history.replaceState(null, '', '#' + id);
      focusQuietly(el);
    });
  });
})();
