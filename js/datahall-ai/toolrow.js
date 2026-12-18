/* toolrow.js — the AI Data Hall tool row, built while the page is still parsing (PRD-DCAI-HALL-DEPTH Amendment 23).
 *
 * Loaded synchronously right after js/conv/shell.js, which has just built the cockpit bar (.cv-bar). Until v3.135.1
 * this row was built by hmi-v2.js at the end of a 1.4 MB document: the legacy two-row header (.hdr-main + .hdr-r)
 * painted first, then collapsed to this 44 px row ~3 s later at 4x CPU and moved everything under it, the public
 * brief included (CLS 0.218 at 390 px, 0.056 at 1440 px, measured 2026-12-18). Built here, the header has its final
 * shape at first paint.
 *
 * The row keeps only the page's own tools: provenance banner, Ask, Replay and the Docs menu (BoD, FAQ). The bar
 * already holds back, portfolio, title, PRD, manual, the Generate Design CTA, login, theme and clock. Nodes are moved,
 * never cloned, so the handlers bound later by id still reach them.
 */
(function (win, doc) {
  'use strict';
  var hdr = doc.querySelector('header.hdr');
  if (!hdr || hdr.getAttribute('data-dh2') || !doc.querySelector('.cv-bar')) return;
  hdr.setAttribute('data-dh2', '1');
  var $ = function (s) { return doc.querySelector(s); };
  function el(tag, attrs, text) {
    var e = doc.createElement(tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  var row = el('nav', { class: 'dh2-nav dh2-toolrow', 'data-rz-shell-nav': '', 'aria-label': 'AI Data Hall tools' });
  var menu = el('div', { class: 'dh2-menu', role: 'menu' });
  var docs = el('details', { class: 'dh2-docs' });
  docs.appendChild(el('summary', { 'aria-label': 'Documents', title: 'Basis of design, FAQ' }, 'Docs'));
  ['#bodTrig', '#faqTrig'].forEach(function (s) {
    var b = $(s);
    if (b) { b.className = 'dh2-mi'; b.setAttribute('role', 'menuitem'); menu.appendChild(b); }
  });
  docs.appendChild(menu);
  [$('[data-rz-telemetry-banner-slot]'), el('span', { class: 'dh2-sp' }), $('[data-rz-ask-slot]'), $('#rzReplayTrig'), docs]
    .forEach(function (n) { if (n) row.appendChild(n); });
  hdr.insertBefore(row, hdr.firstChild);
  Array.prototype.forEach.call(hdr.querySelectorAll('.hdr-main, .hdr-r'), function (n) { n.hidden = true; });
  doc.addEventListener('click', function (e) { if (!docs.contains(e.target)) docs.removeAttribute('open'); });
})(window, document);
