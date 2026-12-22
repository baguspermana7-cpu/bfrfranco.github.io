/* rz-paths.js — PRD-Q17 learning paths: step states, the exercise check and device progress (ES5, window.RZPaths).
 * Reads the generator-owned data block #rz-paths-data (tools/build-learning-paths.py). Progress lives in
 * localStorage['rz_paths_v1'] only: account sync waits for PRD-Q12 (D-Q12-1 PROPOSED), so the page says
 * "Progress is saved on this device only." No events are sent (D-Q17-4 A). States are words; nothing animates.
 * The incident step counts only for root (window._rzAuth.isRootSession(), read only); the module re-renders on
 * the rz-auth-change event that auth.js dispatches. */
(function () {
  'use strict';
  if (window.__rzPaths) return;
  window.__rzPaths = true;
  var KEY = 'rz_paths_v1';
  var data = null, rec = { v: 1, updatedAt: null, paths: {} }, canStore = true;

  function now() { return new Date().toISOString(); }
  function isRoot() { try { return !!(window._rzAuth && window._rzAuth.isRootSession && window._rzAuth.isRootSession()); } catch (e) { return false; } }
  function load() {
    try { var s = localStorage.getItem(KEY); if (s) { var r = JSON.parse(s); if (r && r.v === 1 && r.paths) rec = r; } }
    catch (e) { canStore = false; }
  }
  function save() {
    rec.updatedAt = now();
    try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch (e) { canStore = false; note(); }
  }
  function pathRec(p) {
    var r = rec.paths[p.id];
    if (!r || r.version !== p.version) {
      var keep = {};
      if (r && r.steps) for (var i = 0; i < p.steps.length; i++) if (r.steps[p.steps[i]]) keep[p.steps[i]] = r.steps[p.steps[i]];
      r = rec.paths[p.id] = { version: p.version, steps: keep };
    }
    return r;
  }
  function byId(id) { for (var i = 0; i < data.paths.length; i++) if (data.paths[i].id === id) return data.paths[i]; return null; }
  function note() {
    var n = document.querySelector('[data-lp-note]');
    if (n) n.textContent = canStore ? 'Progress is saved on this device only.' : 'Progress cannot be saved in this browser.';
  }

  function render(p) {
    var el = document.getElementById(p.id);
    if (!el) return;
    var r = pathRec(p), root = isRoot(), done = 0, total = 0;
    for (var i = 0; i < p.steps.length; i++) {
      var sid = p.steps[i], li = el.querySelector('[data-step="' + sid + '"]'), st = r.steps[sid], d = !!(st && st.done);
      var locked = sid === 'incident' && !root;
      if (!locked) { total++; if (d) done++; }
      if (!li) continue;
      li.setAttribute('data-done', d && !locked ? '1' : '0');
      var w = li.querySelector('[data-state]');
      if (w) w.textContent = locked ? '' : (d ? 'Done' : 'Not done');
      var box = li.querySelector('input[data-done]');
      if (box) { box.checked = d; box.closest('label').hidden = locked; }
      if (sid === 'exercise' && d && st.answer != null) {
        var ex = li.querySelector('.lp-explain'); if (ex) ex.hidden = false;
      }
    }
    var line = el.querySelector('[data-line]');
    if (line) line.textContent = done + ' of ' + total + ' steps done' + (root ? '' : ' · the incident needs root access');
  }
  function renderAll() { for (var i = 0; i < data.paths.length; i++) render(data.paths[i]); }

  function setStep(pathId, stepId, done, extra) {
    var p = byId(pathId); if (!p || p.steps.indexOf(stepId) < 0) return false;
    var st = { done: !!done, at: now() };
    if (extra && extra.answer != null) st.answer = String(extra.answer);
    pathRec(p).steps[stepId] = st;
    save(); render(p);
    try { document.dispatchEvent(new CustomEvent('rz-path-step', { detail: { path: pathId, step: stepId, done: !!done } })); } catch (e) { /* old browser */ }
    return true;
  }
  /* FR-5: trim, one comma -> point, strip a trailing %; compare numerically at the stated decimals */
  function check(pathId, value) {
    var p = byId(pathId); if (!p) return { ok: false, reason: 'nan' };
    var s = String(value == null ? '' : value).replace(/^\s+|\s+$/g, '').replace(',', '.').replace(/%$/, '');
    var n = /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
    var want = parseFloat(p.answer.accept), k = Math.pow(10, p.answer.decimals || 0);
    if (isNaN(n)) return { ok: false, answer: p.answer.accept, reason: 'nan' };
    var ok = Math.round(n * k) === Math.round(want * k);
    return { ok: ok, answer: p.answer.accept, reason: ok ? 'match' : 'mismatch' };
  }
  function reset(pathId) {
    var p = byId(pathId); if (!p) return;
    rec.paths[pathId] = { version: p.version, steps: {} };
    save();
    var el = document.getElementById(pathId);
    if (el) {
      var f = el.querySelector('.lp-ex'); if (f) { f.ans.value = ''; f.querySelector('.lp-result').textContent = ''; f.querySelector('.lp-explain').hidden = true; }
    }
    render(p);
  }

  function bind(p) {
    var el = document.getElementById(p.id); if (!el) return;
    var boxes = el.querySelectorAll('input[data-done]');
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].disabled = false;
      boxes[i].addEventListener('change', function (e) { setStep(p.id, e.target.getAttribute('data-done'), e.target.checked); });
    }
    var f = el.querySelector('.lp-ex');
    if (f) {
      var out = f.querySelector('.lp-result'), ex = f.querySelector('.lp-explain');
      f.ans.disabled = false; f.querySelector('.lp-check').disabled = false;
      var rv = f.querySelector('[data-reveal]'); rv.disabled = false;
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var r = check(p.id, f.ans.value);
        if (r.reason === 'nan') { out.textContent = 'Enter a number.'; return; }
        if (r.ok) { out.textContent = 'Matches the calculator: ' + r.answer + '.'; ex.hidden = false; setStep(p.id, 'exercise', true, { answer: f.ans.value.replace(/^\s+|\s+$/g, '') }); }
        else out.textContent = 'The calculator gives ' + r.answer + ' for this change. Check that only ' + p.inputLabel + ' changed and every other input is at its default.';
      });
      rv.addEventListener('click', function () { out.textContent = 'The calculator gives ' + p.answer.accept + ' for this change.'; ex.hidden = false; });
    }
    var rs = el.querySelector('.lp-reset'), cf = el.querySelector('.lp-confirm');
    if (rs && cf) {
      rs.disabled = false;
      rs.addEventListener('click', function () { cf.hidden = false; cf.querySelector('[data-clear]').focus(); });
      cf.querySelector('[data-clear]').addEventListener('click', function () { cf.hidden = true; reset(p.id); rs.focus(); });
      cf.querySelector('[data-keep]').addEventListener('click', function () { cf.hidden = true; rs.focus(); });
    }
  }

  function openFromHash() {
    var id = (location.hash || '').slice(1); if (!id || !byId(id)) return;
    var el = document.getElementById(id); el.open = true;
    var h = el.querySelector('summary'); if (h) h.focus();
  }

  function init() {
    var node = document.getElementById('rz-paths-data');
    if (!node) { if (window.console) console.warn('E_DATA rz-paths: no data block'); return; }
    try { data = JSON.parse(node.textContent); } catch (e) { if (window.console) console.warn('E_DATA rz-paths: ' + e.message); return; }
    load(); note();
    for (var i = 0; i < data.paths.length; i++) { pathRec(data.paths[i]); bind(data.paths[i]); }
    renderAll(); openFromHash();
    window.addEventListener('hashchange', openFromHash);
    document.addEventListener('rz-auth-change', renderAll);
  }

  window.RZPaths = {
    version: '1.0.0', init: init, check: check, setStep: setStep, reset: reset, refresh: function () { if (data) renderAll(); },
    state: function () { return JSON.parse(JSON.stringify(rec)); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
