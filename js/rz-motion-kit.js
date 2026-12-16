/* rz-motion-kit.js — ten interaction transitions for resistancezero.com (owner 2026-12-17).
 * standarization/MOTION_STANDARD.md §Motion kit. Vanilla ES5, zero-build, guard window.__rzMotionKit.
 *
 * Springs: Apple-style (duration, bounce) converted to stiffness/damping for mass 1:
 *   k = (2π / duration)²   c = (1 − bounce) · 4π / duration
 * One shared requestAnimationFrame loop runs only while a spring is moving and stops when every spring rests.
 * Only transform, opacity and clip-path move per frame (no layout). Curves are the --rz-ease-* tokens.
 * Reduced motion: no spring travel, no stretch, no tilt, no slosh — state changes stay visible (colour, fill, opacity).
 * Keyboard-initiated changes are instant (MOTION_STANDARD §1).
 *
 * Markup hooks (each initialised once by RZMotionKit.init(root)):
 *   [data-rz-toggle]      button role=switch with .rzm-knob           squash-and-stretch knob
 *   [data-rz-hold]        button with .rzm-hold-fill                 hold to confirm (fill, drain on release)
 *   [data-rz-magnetic]    button                                     leans toward a fine pointer
 *   [data-rz-seg]         role=radiogroup of role=radio buttons      leading edge first
 *   [data-rz-skeleton]    container: .rzm-skel blocks + .rzm-real    RZMotionKit.reveal(el) morphs skeleton → card
 *   [data-rz-progress]    button with .rzm-bar                       RZMotionKit.progress(btn, 0..1 | 'done' | null)
 *   [data-rz-menu-trigger aria-controls=id]                          menu grows from the click point
 *   [data-rz-search]      wrapper with button + input                icon expands into the input
 *   [data-rz-slider]      role=slider with .rzm-thumb, .rzm-fill     thumb tilts with drag velocity
 *   [data-rz-heart]       button with the heart svg                  fills with sloshing liquid
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RZMotionKit = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- spring core (Node-testable) -------------------------------------------------------------------- */
  var TAU = Math.PI * 2;
  function cfg(duration, bounce) {
    return { k: Math.pow(TAU / duration, 2), c: (1 - bounce) * 2 * TAU / duration };
  }
  /* presets: (duration s, bounce) — bounce stays 0.1–0.3 for playful parts, 0 where overshoot would lie */
  var SPRING = {
    knob: cfg(0.45, 0.25),    /* toggle: playful, the stretch reads on the way */
    lean: cfg(0.5, 0.2),      /* magnetic: Apple default */
    lead: cfg(0.3, 0.15),     /* segmented: leading edge */
    trail: cfg(0.5, 0.1),     /* segmented: trailing edge catches up */
    bar: cfg(0.5, 0),         /* progress: never shows more than done */
    tilt: cfg(0.4, 0.25),     /* slider thumb tilt */
    level: cfg(0.6, 0.2),     /* heart liquid level */
    slosh: cfg(0.9, 0.3)      /* heart wave amplitude decay */
  };
  function Spring(x, c) { this.x = x; this.v = 0; this.to = x; this.k = c.k; this.c = c.c; this.rest = true; }
  Spring.prototype.step = function (dt) {
    var a = -this.k * (this.x - this.to) - this.c * this.v;
    this.v += a * dt; this.x += this.v * dt;
    if (Math.abs(this.x - this.to) < 0.01 && Math.abs(this.v) < 0.05) { this.x = this.to; this.v = 0; this.rest = true; }
    return this.rest;
  };
  /* integrate a spring for `t` seconds with a fixed 1/120 s step (used by the Node gate) */
  function simulate(c, from, to, t) {
    var s = new Spring(from, c), n = Math.round(t * 120), path = [];
    s.to = to; s.rest = false;
    for (var i = 0; i < n; i++) { s.step(1 / 120); path.push(s.x); }
    return path;
  }
  var core = { cfg: cfg, SPRING: SPRING, Spring: Spring, simulate: simulate };
  if (typeof document === 'undefined') return core;

  /* ---- browser ------------------------------------------------------------------------------------------ */
  if (window.__rzMotionKit) return window.__rzMotionKit;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var finePtr = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };
  var active = [], raf = 0, last = 0, stats = { frames: 0, maxStepMs: 0 };

  function tick(now) {
    var dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60, t0 = performance.now();
    last = now;
    for (var i = active.length - 1; i >= 0; i--) {
      var a = active[i], done = true;
      for (var j = 0; j < a.springs.length; j++) if (!a.springs[j].rest) done = a.springs[j].step(dt) && done;
      a.draw();
      if (done) { active.splice(i, 1); if (a.onRest) a.onRest(); }
    }
    stats.frames++; stats.maxStepMs = Math.max(stats.maxStepMs, performance.now() - t0);
    if (active.length) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
  }
  function run(anim) {
    for (var j = 0; j < anim.springs.length; j++) if (anim.springs[j].x !== anim.springs[j].to) anim.springs[j].rest = false;
    if (active.indexOf(anim) < 0) active.push(anim);
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function jump(anim) {
    for (var j = 0; j < anim.springs.length; j++) { var s = anim.springs[j]; s.x = s.to; s.v = 0; s.rest = true; }
    var i = active.indexOf(anim); if (i >= 0) active.splice(i, 1);
    anim.draw();
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function once(el, key) { if (el['__rzm' + key]) return false; el['__rzm' + key] = 1; return true; }
  function emit(el, name, detail) {
    var ev; try { ev = new CustomEvent(name, { bubbles: true, detail: detail }); } catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent(name, true, false, detail); }
    el.dispatchEvent(ev);
  }

  /* 1 · toggle — the knob stretches along its travel with speed and squashes against the end it hits */
  function toggle(el) {
    if (!once(el, 'toggle')) return;
    var knob = el.querySelector('.rzm-knob'), travel = 0, kw = 1;
    function measure() { var tr = el.clientWidth, cs = getComputedStyle(el); kw = knob.offsetWidth || 1; travel = tr - kw - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); }
    var s = new Spring(0, SPRING.knob);
    var anim = { springs: [s], draw: function () {
      var stretch = reduce.matches ? 1 : 1 + Math.min(Math.abs(s.v) / (travel * 9 || 1), 0.32);
      var over = s.to ? s.x - travel : -s.x, squash = over > 0 ? Math.min(over / kw * 1.6, 0.18) : 0;
      var sx = stretch * (1 - squash), sy = 1 / Math.sqrt(stretch) * (1 + squash * 0.6);
      knob.style.transform = 'translateX(' + s.x.toFixed(2) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
    } };
    function set(on, instant) {
      measure();
      el.setAttribute('aria-checked', String(on));
      s.to = on ? travel : 0;
      if (instant || reduce.matches) jump(anim); else run(anim);
      emit(el, 'rz-toggle', { on: on });
    }
    el.addEventListener('click', function (e) { set(el.getAttribute('aria-checked') !== 'true', e.detail === 0); });
    measure(); s.x = s.to = el.getAttribute('aria-checked') === 'true' ? travel : 0; anim.draw();
    window.addEventListener('resize', function () { measure(); s.to = el.getAttribute('aria-checked') === 'true' ? travel : 0; jump(anim); });
  }

  /* 2 · hold to confirm — fills linearly while held (the deliberate phase), drains fast on release */
  function hold(el) {
    if (!once(el, 'hold')) return;
    var fill = el.querySelector('.rzm-hold-fill'), ms = +el.getAttribute('data-rz-hold-ms') || 1500, held = false, done = false, timer = 0;
    var label = el.querySelector('.rzm-hold-label'), idle = label ? label.textContent : '';
    function start(e) {
      if (done || held) return;
      if (e && e.type === 'pointerdown') { if (e.button !== 0) return; try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
      held = true; el.setAttribute('data-holding', '');
      fill.style.transition = 'clip-path ' + ms + 'ms linear';
      fill.style.clipPath = 'inset(0 0 0 0)';
      timer = setTimeout(confirm, ms);
    }
    function release() {
      if (!held || done) return;
      held = false; clearTimeout(timer); el.removeAttribute('data-holding');
      fill.style.transition = 'clip-path 200ms var(--rz-ease-out, cubic-bezier(.23,1,.32,1))';
      fill.style.clipPath = 'inset(0 100% 0 0)';
    }
    function confirm() {
      held = false; done = true; el.removeAttribute('data-holding'); el.setAttribute('data-confirmed', '');
      if (label) label.textContent = el.getAttribute('data-rz-hold-done') || 'Confirmed';
      emit(el, 'rz-hold-confirm', {});
      setTimeout(function () {
        done = false; el.removeAttribute('data-confirmed'); if (label) label.textContent = idle;
        fill.style.transition = 'clip-path 200ms var(--rz-ease-out, cubic-bezier(.23,1,.32,1))';
        fill.style.clipPath = 'inset(0 100% 0 0)';
      }, 1600);
    }
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
    el.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
    el.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') release(); });
    el.addEventListener('blur', release);
    el.addEventListener('contextmenu', function (e) { if (held) e.preventDefault(); });
  }

  /* 3 · magnetic — a fine pointer near the button pulls it up to 6 px toward the cursor, on a spring */
  function magnetic(el) {
    if (!once(el, 'mag')) return;
    var sx = new Spring(0, SPRING.lean), sy = new Spring(0, SPRING.lean), MAX = 6, REACH = 28;
    var anim = { springs: [sx, sy], draw: function () { el.style.transform = sx.x || sy.x ? 'translate(' + sx.x.toFixed(2) + 'px,' + sy.x.toFixed(2) + 'px)' : ''; } };
    document.addEventListener('pointermove', function (e) {
      if (!finePtr.matches || reduce.matches || e.pointerType !== 'mouse') return;
      var r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var near = e.clientX > r.left - REACH && e.clientX < r.right + REACH && e.clientY > r.top - REACH && e.clientY < r.bottom + REACH;
      var tx = near ? clamp((e.clientX - cx) * 0.18, -MAX, MAX) : 0, ty = near ? clamp((e.clientY - cy) * 0.18, -MAX, MAX) : 0;
      if (tx === sx.to && ty === sy.to) return;
      sx.to = tx; sy.to = ty; run(anim);
    }, { passive: true });
    document.addEventListener('pointerleave', function () { sx.to = 0; sy.to = 0; run(anim); });
  }

  /* 4 · segmented pill — the edge in the direction of travel moves first, the other catches up */
  function seg(el) {
    if (!once(el, 'seg')) return;
    var ind = el.querySelector('.rzm-seg-ind'), opts = [].slice.call(el.querySelectorAll('[role=radio]'));
    var L = new Spring(0, SPRING.lead), R = new Spring(0, SPRING.lead), W = 1;
    var anim = { springs: [L, R], draw: function () {
      ind.style.clipPath = 'inset(0 ' + Math.max(0, W - R.x).toFixed(2) + 'px 0 ' + Math.max(0, L.x).toFixed(2) + 'px round 999px)';
    } };
    function edges(b) { var r = b.getBoundingClientRect(), p = el.getBoundingClientRect(); return [r.left - p.left, r.right - p.left]; }
    function select(b, instant) {
      opts.forEach(function (o) { var on = o === b; o.setAttribute('aria-checked', String(on)); o.tabIndex = on ? 0 : -1; });
      W = el.clientWidth; ind.style.width = W + 'px';
      var e = edges(b), right = e[0] > L.x;
      /* travelling right: the right edge leads; travelling left: the left edge leads */
      R.k = (right ? SPRING.lead : SPRING.trail).k; R.c = (right ? SPRING.lead : SPRING.trail).c;
      L.k = (right ? SPRING.trail : SPRING.lead).k; L.c = (right ? SPRING.trail : SPRING.lead).c;
      L.to = e[0]; R.to = e[1];
      if (instant || reduce.matches) jump(anim); else run(anim);
      emit(el, 'rz-seg', { value: b.getAttribute('data-value') || b.textContent });
    }
    opts.forEach(function (o) {
      o.addEventListener('click', function (e) { select(o, e.detail === 0); });
      o.addEventListener('keydown', function (e) {
        var i = opts.indexOf(o), n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!n) return;
        e.preventDefault(); var t = opts[(i + n + opts.length) % opts.length]; t.focus(); select(t, true);
      });
    });
    var cur = el.querySelector('[role=radio][aria-checked=true]') || opts[0];
    select(cur, true);
    window.addEventListener('resize', function () { select(el.querySelector('[role=radio][aria-checked=true]') || opts[0], true); });
  }

  /* 5 · skeleton → card: every real part starts at the box of its skeleton block and moves into place */
  function reveal(el) {
    var real = el.querySelector('.rzm-real'), skels = [].slice.call(el.querySelectorAll('[data-rz-skel-for]'));
    var pairs = skels.map(function (s) { return [s, real.querySelector('[data-rz-skel-id="' + s.getAttribute('data-rz-skel-for') + '"]')]; });
    var from = pairs.map(function (p) { return p[0].getBoundingClientRect(); });
    el.setAttribute('data-loaded', '');
    if (reduce.matches || !real.animate) { emit(el, 'rz-revealed', {}); return; }
    var EASE = 'cubic-bezier(.77,0,.175,1)'; /* --rz-ease-in-out: morphing on screen */
    pairs.forEach(function (p, i) {
      var to = p[1] && p[1].getBoundingClientRect(), a = from[i];
      if (!to || !to.width || !to.height) return;
      var dx = a.left - to.left, dy = a.top - to.top, sx = a.width / to.width, sy = a.height / to.height;
      p[1].style.transformOrigin = '0 0';
      p[1].animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')', opacity: 0.35 },
        { transform: 'none', opacity: 1 }], { duration: 280, delay: i * 40, easing: EASE, fill: 'backwards' });
    });
    skels.forEach(function (s) { s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' }); });
    setTimeout(function () { emit(el, 'rz-revealed', {}); }, 280 + pairs.length * 40);
  }

  /* 6 · button → progress bar: the label steps aside, the button's own surface becomes the bar */
  var bars = [];
  function progress(btn, p) {
    var b = btn.__rzmBar;
    if (!b) {
      var s = new Spring(0, SPRING.bar), bar = btn.querySelector('.rzm-bar'), pct = btn.querySelector('.rzm-pct');
      b = btn.__rzmBar = { s: s, anim: { springs: [s], draw: function () {
        bar.style.transform = 'scaleX(' + clamp(s.x, 0, 1).toFixed(4) + ')';
        if (pct) pct.textContent = Math.round(clamp(s.x, 0, 1) * 100) + ' %';
      } } };
      bars.push(b);
    }
    if (p === null) { btn.removeAttribute('data-state'); btn.removeAttribute('aria-busy'); b.s.to = 0; jump(b.anim); return; }
    if (p === 'done') {
      b.s.to = 1; btn.setAttribute('data-state', 'done'); btn.removeAttribute('aria-busy');
      if (reduce.matches) jump(b.anim); else run(b.anim);
      return;
    }
    btn.setAttribute('data-state', 'busy'); btn.setAttribute('aria-busy', 'true');
    b.s.to = clamp(+p || 0, 0, 1);
    if (reduce.matches) jump(b.anim); else run(b.anim);
  }

  /* 7 · menu from the click point — transform-origin is where the pointer pressed, not the trigger's centre */
  function menu(trigger) {
    if (!once(trigger, 'menu')) return;
    var m = document.getElementById(trigger.getAttribute('aria-controls')); if (!m) return;
    var items = [].slice.call(m.querySelectorAll('[role=menuitem]'));
    function open(e) {
      var kb = !e || e.detail === 0, host = m.offsetParent || document.body;
      m.hidden = false; m.removeAttribute('data-open');
      /* the closed menu is scaled, so its box is measured without the transform */
      var keep = m.style.transform; m.style.transform = 'none';
      var r = m.getBoundingClientRect(); m.style.transform = keep;
      var ox = kb ? r.width / 2 : clamp(e.clientX - r.left, 0, r.width), oy = kb ? 0 : clamp(e.clientY - r.top, 0, r.height);
      m.style.transformOrigin = ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px';
      m.toggleAttribute ? m.toggleAttribute('data-instant', kb || reduce.matches) : null;
      m.offsetWidth; /* commit the closed state before opening, so the transition runs */
      m.setAttribute('data-open', '');
      trigger.setAttribute('aria-expanded', 'true');
      if (kb && items[0]) items[0].focus();
      void host;
    }
    function close(focusBack) {
      if (!m.hasAttribute('data-open')) return;
      m.removeAttribute('data-open'); trigger.setAttribute('aria-expanded', 'false');
      var hide = function () { if (!m.hasAttribute('data-open')) m.hidden = true; };
      if (m.hasAttribute('data-instant') || reduce.matches) hide(); else setTimeout(hide, 150);
      if (focusBack) trigger.focus();
    }
    trigger.addEventListener('click', function (e) { if (m.hasAttribute('data-open')) close(false); else open(e); });
    document.addEventListener('pointerdown', function (e) { if (!m.contains(e.target) && !trigger.contains(e.target)) close(false); });
    m.addEventListener('keydown', function (e) {
      var i = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
      else if (e.key === 'Tab') close(false);
    });
    items.forEach(function (it) { it.addEventListener('click', function () { emit(trigger, 'rz-menu-pick', { value: it.textContent }); close(true); }); });
  }

  /* 8 · search icon → input: the field is revealed from the icon outward (clip-path), focus follows */
  function search(el) {
    if (!once(el, 'search')) return;
    var btn = el.querySelector('.rzm-search-btn'), input = el.querySelector('input');
    function open(e) {
      el.toggleAttribute('data-instant', !e || e.detail === 0 || reduce.matches);
      el.setAttribute('data-open', ''); btn.setAttribute('aria-expanded', 'true');
      input.tabIndex = 0; input.focus();
    }
    function close() {
      if (!el.hasAttribute('data-open')) return;
      el.removeAttribute('data-open'); btn.setAttribute('aria-expanded', 'false'); input.tabIndex = -1;
    }
    btn.addEventListener('click', function (e) { if (el.hasAttribute('data-open')) { if (!input.value) close(); else input.focus(); } else open(e); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; close(); btn.focus(); emit(el, 'rz-search', { q: '' }); } });
    input.addEventListener('input', function () { emit(el, 'rz-search', { q: input.value }); });
    input.addEventListener('blur', function () { setTimeout(function () { if (!input.value && !el.contains(document.activeElement)) close(); }, 0); });
  }

  /* 9 · slider — the thumb leans into fast drags and rights itself on a spring when the hand slows */
  function slider(el) {
    if (!once(el, 'slider')) return;
    var thumb = el.querySelector('.rzm-thumb'), fillEl = el.querySelector('.rzm-fill'), out = el.querySelector('.rzm-value');
    var min = +el.getAttribute('aria-valuemin') || 0, max = +el.getAttribute('aria-valuemax') || 100, step = +el.getAttribute('data-step') || 1;
    var val = +el.getAttribute('aria-valuenow') || min, track = 1, tw = 1, drag = null;
    var tilt = new Spring(0, SPRING.tilt);
    var anim = { springs: [tilt], draw: draw };
    function measure() { track = el.clientWidth; tw = thumb.offsetWidth || 1; }
    function x() { return (val - min) / (max - min) * (track - tw); }
    function draw() {
      thumb.style.transform = 'translateX(' + x().toFixed(2) + 'px) rotate(' + tilt.x.toFixed(2) + 'deg)';
      fillEl.style.transform = 'scaleX(' + ((x() + tw / 2) / track).toFixed(4) + ')';
    }
    function set(v) {
      v = clamp(Math.round(v / step) * step, min, max);
      if (v === val) return; val = v;
      el.setAttribute('aria-valuenow', String(v)); if (out) out.textContent = String(v);
      emit(el, 'rz-slider', { value: v });
    }
    function at(clientX) { var r = el.getBoundingClientRect(); return min + clamp((clientX - r.left - tw / 2) / (track - tw), 0, 1) * (max - min); }
    el.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return; measure();
      drag = { x: e.clientX, t: e.timeStamp, v: 0 }; try { el.setPointerCapture(e.pointerId); } catch (x2) { /* ignore */ }
      set(at(e.clientX)); draw(); el.setAttribute('data-dragging', '');
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dt = Math.max(1, e.timeStamp - drag.t), v = (e.clientX - drag.x) / dt; /* px per ms */
      drag.v = drag.v * 0.6 + v * 0.4; drag.x = e.clientX; drag.t = e.timeStamp;
      set(at(e.clientX));
      if (!reduce.matches) { tilt.to = clamp(drag.v * 14, -18, 18); run(anim); } else draw();
      clearTimeout(drag.idle); drag.idle = setTimeout(function () { tilt.to = 0; run(anim); }, 60);
    });
    function end() { if (!drag) return; clearTimeout(drag.idle); drag = null; el.removeAttribute('data-dragging'); tilt.to = 0; run(anim); }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    el.addEventListener('keydown', function (e) {
      var d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 10, PageDown: -step * 10 }[e.key];
      if (e.key === 'Home') { e.preventDefault(); set(min); } else if (e.key === 'End') { e.preventDefault(); set(max); }
      else if (d) { e.preventDefault(); set(val + d); } else return;
      measure(); tilt.to = 0; jump(anim);
    });
    measure(); draw();
    window.addEventListener('resize', function () { measure(); draw(); });
  }

  /* 10 · heart — liquid rises on a spring; the surface sloshes, and the slosh dies away */
  function heart(el) {
    if (!once(el, 'heart')) return;
    var liquid = el.querySelector('.rzm-liquid'), wave = el.querySelector('.rzm-wave');
    var lv = new Spring(0, SPRING.level), amp = new Spring(0, SPRING.slosh);
    var anim = { springs: [lv, amp], draw: function () {
      liquid.style.transform = 'translateY(' + ((1 - clamp(lv.x, 0, 1.05)) * 100).toFixed(2) + '%)';
      wave.style.transform = 'scaleY(' + Math.abs(amp.x).toFixed(3) + ')';
    }, onRest: function () { el.removeAttribute('data-sloshing'); } };
    el.addEventListener('click', function (e) {
      var on = el.getAttribute('aria-pressed') !== 'true';
      el.setAttribute('aria-pressed', String(on));
      lv.to = on ? 1 : 0;
      if (reduce.matches || e.detail === 0) { amp.to = 0; jump(anim); el.removeAttribute('data-sloshing'); }
      else { amp.x = 1; amp.v = 0; amp.to = 0; amp.rest = false; el.setAttribute('data-sloshing', ''); run(anim); }
      emit(el, 'rz-heart', { on: on });
    });
    lv.x = lv.to = el.getAttribute('aria-pressed') === 'true' ? 1 : 0; anim.draw();
  }

  /* ---- CSS (tokens with literal fallbacks, so a page without rz-article-dark.css still works) ---------- */
  var CSS = [
    '.rzm-toggle{position:relative;display:inline-flex;align-items:center;width:52px;height:30px;padding:3px;border-radius:999px;border:1px solid var(--rzm-line,rgba(127,127,127,.35));background:var(--rzm-off,rgba(127,127,127,.22));cursor:pointer;transition:background-color var(--rz-dur-menu,200ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1)),border-color var(--rz-dur-menu,200ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1))}',
    '.rzm-toggle[aria-checked=true]{background:var(--rzm-on,#E8B563);border-color:transparent}',
    '.rzm-knob{display:block;width:22px;height:22px;border-radius:999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.35);will-change:transform}',
    '.rzm-hold{position:relative;overflow:hidden;isolation:isolate;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
    '.rzm-hold-fill{position:absolute;inset:0;z-index:-1;background:var(--rzm-hold,rgba(229,83,75,.28));clip-path:inset(0 100% 0 0)}',
    '.rzm-seg{position:relative;display:inline-flex;padding:3px;border-radius:999px;border:1px solid var(--rzm-line,rgba(127,127,127,.35))}',
    '.rzm-seg-ind{position:absolute;top:3px;bottom:3px;left:0;background:var(--rzm-seg,rgba(232,181,99,.22));border-radius:999px;pointer-events:none;will-change:clip-path}',
    '.rzm-seg [role=radio]{position:relative;z-index:1;background:none;border:0;border-radius:999px;padding:8px 14px;min-height:36px;font:inherit;color:inherit;cursor:pointer;transition:color var(--rz-dur-menu,200ms) ease}',
    '.rzm-seg [role=radio][aria-checked=true]{color:var(--rzm-strong,inherit);font-weight:600}',
    '[data-rz-skeleton]{position:relative}',
    '[data-rz-skeleton] .rzm-real{visibility:hidden}',
    '[data-rz-skeleton][data-loaded] .rzm-real{visibility:visible}',
    '[data-rz-skeleton] .rzm-skels{position:absolute;inset:0;pointer-events:none}',
    '[data-rz-skeleton][data-loaded] .rzm-skels{visibility:hidden;transition:visibility 0s 200ms}',
    '.rzm-skel{position:absolute;border-radius:4px;background:var(--rzm-skel,rgba(127,127,127,.16));overflow:hidden}',
    '.rzm-skel::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.10),transparent);transform:translateX(-100%);animation:rzm-shimmer 1.4s linear infinite}',
    '@keyframes rzm-shimmer{to{transform:translateX(100%)}}',
    '.rzm-progress{position:relative;overflow:hidden;isolation:isolate;transition:border-radius var(--rz-dur-menu,200ms) var(--rz-ease-in-out,cubic-bezier(.77,0,.175,1))}',
    '.rzm-progress .rzm-bar{position:absolute;inset:0;z-index:-1;background:var(--rzm-bar,rgba(232,181,99,.35));transform:scaleX(0);transform-origin:0 50%}',
    '.rzm-progress .rzm-label,.rzm-progress .rzm-pct,.rzm-progress .rzm-done{transition:opacity var(--rz-dur-tip,160ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1)),transform var(--rz-dur-tip,160ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1))}',
    '.rzm-progress .rzm-pct,.rzm-progress .rzm-done{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;transform:translateY(4px);font-variant-numeric:tabular-nums}',
    '.rzm-progress[data-state=busy]{border-radius:4px}',
    '.rzm-progress[data-state=busy] .rzm-label,.rzm-progress[data-state=done] .rzm-label{opacity:0;transform:translateY(-4px)}',
    '.rzm-progress[data-state=busy] .rzm-pct{opacity:1;transform:none}',
    '.rzm-progress[data-state=done] .rzm-done{opacity:1;transform:none}',
    '.rzm-menu{position:absolute;z-index:30;min-width:180px;padding:4px;border-radius:4px;border:1px solid var(--rzm-line,rgba(127,127,127,.35));background:var(--rzm-panel,#16181D);box-shadow:0 8px 24px rgba(0,0,0,.28);opacity:0;transform:scale(.96);transition:opacity 150ms var(--rz-ease-out,cubic-bezier(.23,1,.32,1)),transform 150ms var(--rz-ease-out,cubic-bezier(.23,1,.32,1))}',
    '.rzm-menu[data-open]{opacity:1;transform:none;transition-duration:var(--rz-dur-menu,200ms)}',
    '.rzm-menu[data-instant]{transition:none}',
    '.rzm-menu [role=menuitem]{display:block;width:100%;text-align:left;background:none;border:0;border-radius:3px;padding:9px 10px;min-height:36px;font:inherit;color:inherit;cursor:pointer}',
    '.rzm-menu [role=menuitem]:focus-visible{outline:2px solid var(--rzm-on,#E8B563);outline-offset:-2px}',
    '.rzm-search{position:relative;display:inline-block;width:var(--rzm-search-w,260px);max-width:100%;height:40px}',
    '.rzm-search-btn{position:absolute;right:0;top:0;z-index:2;width:40px;height:40px;border-radius:999px;border:1px solid var(--rzm-line,rgba(127,127,127,.35));background:none;color:inherit;cursor:pointer;display:grid;place-items:center}',
    '.rzm-search input{position:absolute;inset:0;width:100%;height:40px;box-sizing:border-box;padding:0 44px 0 14px;border-radius:999px;border:1px solid var(--rzm-line,rgba(127,127,127,.35));background:var(--rzm-panel,#16181D);color:inherit;font:inherit;font-size:16px;clip-path:inset(0 0 0 calc(100% - 40px) round 999px);opacity:0;transition:clip-path var(--rz-dur-menu,200ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1)),opacity var(--rz-dur-tip,160ms) var(--rz-ease-out,cubic-bezier(.23,1,.32,1))}',
    '.rzm-search[data-open] input{clip-path:inset(0 0 0 0 round 999px);opacity:1}',
    '.rzm-search[data-instant] input{transition:none}',
    '.rzm-slider{position:relative;height:36px;touch-action:none;cursor:pointer;outline:none}',
    '.rzm-slider::before{content:"";position:absolute;left:0;right:0;top:50%;height:4px;margin-top:-2px;border-radius:2px;background:var(--rzm-off,rgba(127,127,127,.22))}',
    '.rzm-slider .rzm-fill{position:absolute;left:0;right:0;top:50%;height:4px;margin-top:-2px;border-radius:2px;background:var(--rzm-on,#E8B563);transform-origin:0 50%}',
    '.rzm-slider .rzm-thumb{position:absolute;left:0;top:50%;width:22px;height:28px;margin-top:-14px;border-radius:6px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transform-origin:50% 100%;will-change:transform}',
    '.rzm-slider:focus-visible .rzm-thumb{outline:2px solid var(--rzm-on,#E8B563);outline-offset:2px}',
    '.rzm-heart{background:none;border:0;padding:6px;cursor:pointer;line-height:0;border-radius:999px}',
    '.rzm-heart svg{width:56px;height:56px;overflow:visible}',
    '.rzm-heart .rzm-liquid{transform:translateY(100%);will-change:transform}',
    '.rzm-heart .rzm-wave-run{animation:rzm-wave 1.1s linear infinite;animation-play-state:paused}',
    '.rzm-heart[data-sloshing] .rzm-wave-run{animation-play-state:running}',
    '.rzm-heart .rzm-wave{transform-box:fill-box;transform-origin:50% 100%}',
    '@keyframes rzm-wave{to{transform:translateX(-50%)}}',
    '@media (prefers-reduced-motion: reduce){.rzm-skel::after{animation:none}.rzm-heart .rzm-wave-run{animation:none}.rzm-menu,.rzm-search input{transition-property:opacity}.rzm-progress .rzm-label,.rzm-progress .rzm-pct,.rzm-progress .rzm-done{transform:none}}',
    '@media (hover: hover) and (pointer: fine){.rzm-menu [role=menuitem]:hover{background:var(--rzm-seg,rgba(232,181,99,.16))}}'
  ].join('\n');
  function injectCss() {
    if (document.getElementById('rz-motion-kit-css')) return;
    var st = document.createElement('style'); st.id = 'rz-motion-kit-css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function init(rootEl) {
    var r = rootEl || document;
    injectCss();
    [].forEach.call(r.querySelectorAll('[data-rz-toggle]'), toggle);
    [].forEach.call(r.querySelectorAll('[data-rz-hold]'), hold);
    [].forEach.call(r.querySelectorAll('[data-rz-magnetic]'), magnetic);
    [].forEach.call(r.querySelectorAll('[data-rz-seg]'), seg);
    [].forEach.call(r.querySelectorAll('[data-rz-menu-trigger]'), menu);
    [].forEach.call(r.querySelectorAll('[data-rz-search]'), search);
    [].forEach.call(r.querySelectorAll('[data-rz-slider]'), slider);
    [].forEach.call(r.querySelectorAll('[data-rz-heart]'), heart);
  }

  var api = { cfg: cfg, SPRING: SPRING, Spring: Spring, simulate: simulate, init: init, reveal: reveal, progress: progress,
    css: CSS, stats: stats, activeCount: function () { return active.length; } };
  window.__rzMotionKit = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
  return api;
}));
