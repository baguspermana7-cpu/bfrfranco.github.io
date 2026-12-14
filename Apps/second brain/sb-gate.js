/* Second Brain root gate (v3.133.0) — ONE copy for index.html, codebase-graph.html and vector-index.html,
   and the codebase-graph generator emits this tag too.

   The page opens ONLY for root as auth.js has PROVEN it: _rzAuth.getRoleFromSession() is worth 'root' only
   for the account Supabase proves is signed in on this page load; a localStorage record that merely claims
   root is worth 'pro' (auth.js §PRIVILEGED ROLES NEED PROOF, v3.64.0). The three inline gates this file
   replaces read that record themselves, so a forged {role:'root'} opened the page until auth.js re-locked it
   (live 2026-12-14: one load in twelve stayed open; gate test-second-brain SB5).

   No auth.js, or auth.js throws = locked (fail closed). <body class="locked"> in the markup keeps the page
   closed until this runs. Load it with `defer` AFTER auth.js so it runs after auth.js has initialised.
   Usage: <script src="sb-gate.js?v=…" data-page-key="second-brain" defer></script> */
(function () {
  'use strict';
  var me = document.currentScript;
  var KEY = (me && me.getAttribute('data-page-key')) || 'second-brain';

  function provenRoot() {
    var A = window._rzAuth;
    try {
      return !!(A && typeof A.getRoleFromSession === 'function' && typeof A.getSession === 'function' &&
        A.getRoleFromSession(A.getSession()) === 'root');
    } catch (e) { return false; }
  }

  function check() {
    if (!document.body) return;
    var A = window._rzAuth;
    /* enforce() keeps its job: the matrix check and the sign-in prompt for a visitor who is not root */
    if (A && typeof A.enforceTierFeatureAccess === 'function') {
      try { A.enforceTierFeatureAccess(KEY); } catch (e) { /* the decision below still holds */ }
    }
    var ok = provenRoot();
    document.body.classList.toggle('locked', !ok);
    try { document.dispatchEvent(new CustomEvent('sb-gate', { detail: { open: ok } })); } catch (e) { /* old browser */ }
  }

  function wire() {
    var b = document.getElementById('rootLoginBtn');
    if (b && !b.__sbGate) {
      b.__sbGate = true;
      b.addEventListener('click', function () {
        if (window._rzAuth && typeof window._rzAuth.showModal === 'function') window._rzAuth.showModal();
      });
    }
    check();
  }

  /* auth.js announces sign-in, sign-out and the end of the Supabase proof with rz-auth-change */
  window.addEventListener('rz-auth-change', function () { setTimeout(check, 50); });
  window.addEventListener('storage', function (e) { if (!e.key || e.key === 'rz_premium_session') check(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  /* auth.js may finish its own init a moment later: look again, a lock is never lifted without proof */
  setTimeout(check, 60); setTimeout(check, 550); setTimeout(check, 1600);

  window.RZSecondBrainGate = { check: check, provenRoot: provenRoot };
}());
