/* REALM Glass: progressive-enhancement effects.
   CSP-safe (external file, no inline handlers). Purely visual: the app works
   identically if this file fails to load. */
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;

  var SPOT = '.stat-card,.content-card,.action-card,.form-card,.section-block,.quick-actions,' +
    '.activity-feed,.profile-card,.profile-stats,.events-filters,.auth-form,.modal-content';

  /* ---- 1. Pointer spotlight + ambient glow ---- */
  var glow = null;
  if (fine && !reduce) {
    glow = document.createElement('div');
    glow.className = 'g-cursor';
    glow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glow);
  }

  function eachSurface(start, fn) {
    var n = start && start.closest ? start.closest(SPOT) : null;
    while (n) {
      fn(n);
      n = n.parentElement ? n.parentElement.closest(SPOT) : null;
    }
  }

  var raf = 0;
  var last = null;
  document.addEventListener('pointermove', function (e) {
    last = e;
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var ev = last;
      if (!ev) return;
      if (glow) glow.style.transform = 'translate3d(' + (ev.clientX - 280) + 'px,' + (ev.clientY - 280) + 'px,0)';
      eachSurface(ev.target, function (el) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (ev.clientX - r.left) + 'px');
        el.style.setProperty('--my', (ev.clientY - r.top) + 'px');
      });
    });
  }, { passive: true });

  document.addEventListener('pointerout', function (e) {
    eachSurface(e.target, function (el) {
      if (!el.contains(e.relatedTarget)) {
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
      }
    });
  }, { passive: true });

  /* ---- 2. Count-up for dashboard stat numbers ---- */
  function countUp(el) {
    var text = el.textContent.trim();
    if (el.dataset.gBusy === '1' || el.dataset.gDone === text) return;
    var m = /^(\D*)(\d[\d,]*)(\D*)$/.exec(text);
    if (!m) { el.dataset.gDone = text; return; }
    var target = parseInt(m[2].replace(/,/g, ''), 10);
    if (!isFinite(target) || target < 2 || reduce) { el.dataset.gDone = text; return; }
    var dur = 900;
    var t0 = performance.now();
    el.dataset.gBusy = '1';
    (function tick(now) {
      var p = Math.min(1, (now - t0) / dur);
      var v = Math.round(target * (1 - Math.pow(1 - p, 3)));
      el.textContent = m[1] + v.toLocaleString() + m[3];
      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        el.textContent = text;
        el.dataset.gDone = text;
        el.dataset.gBusy = '0';
      }
    })(t0);
  }

  var pending = 0;
  function scan() {
    pending = 0;
    var nodes = document.querySelectorAll('.stat-number');
    for (var i = 0; i < nodes.length; i++) countUp(nodes[i]);
  }
  try {
    new MutationObserver(function () {
      if (!pending) pending = requestAnimationFrame(scan);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    scan();
  } catch (err) { /* cosmetic only */ }
})();
