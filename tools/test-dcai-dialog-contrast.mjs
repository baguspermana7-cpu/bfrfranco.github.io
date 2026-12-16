#!/usr/bin/env node
/* DC AI inspector and dialog contrast (v3.117.32, UIUX ledger DCAI-L21).
   The tab gate (test-dcai-light-contrast.mjs) measures the tabs at rest. This gate opens what a click opens.
   DX1  the right-side inspector, opened for one unit of every equipment class on every tab, on each of its six
        tabs: no HTML text under 4.5:1 (3:1 for large text) against the surface behind it
   DX2  the panel (dialog) that the inspector offers for that class: the same limit
   DX3  the run is not empty: at least 20 classes, 15 panels and 2000 texts measured, 0 page errors
   DX4  a dialog that opens on one item of a drawing wider than its box shows that item in the middle half of
        the box, or the drawing is at its scroll limit on that side (v3.117.34)
   DX5  the dialog opened for a rack names that rack in its title, not one of its parts (v3.117.35)
   DX6  that dialog's drawing carries the rack's own tags (LD-<rack>, equipment ids <rack>-…), never the typical
        rack R07's (UIUX ledger DCAI-L23)
   DX1 to DX5 run at 1440 px and at 390 px.
   A see-through surface is composited over what lies behind it. Not measured: text over a picture or a
   gradient, and text inside drawings (svg, canvas).
   Run: node tools/test-dcai-dialog-contrast.mjs [--theme=dark|light] [--shots=<dir>]                      */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* --theme=dark measures the default (dark) theme with the same law (v3.117.28, DCAI-L19) */
const THEME = (process.argv.find((a) => a.startsWith('--theme=')) || '=dark').split('=')[1];
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const fails = []; let checks = 0;
const ok = (id, c, m) => { checks++; if (!c) fails.push(id + ' ' + m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(width) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  const phone = width < 500;
  await pg.setViewport({ width, height: phone ? 844 : 900, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  await pg.evaluateOnNewDocument((theme, entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', theme); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, THEME, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="dash"]'); if (b) b.click(); window.scrollTo(0, 0); });
  await wait(2500);
  return pg;
}

const measure = (pg, sel) => pg.evaluate((sel) => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] === undefined ? 1 : m[3] }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  /* the surface behind e: the nearest opaque background, with every see-through layer above it composited on */
  const bgOf = (e) => {
    const st = [];
    for (let a = e; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.backgroundImage !== 'none' || +cs.opacity < 1) return null;
      const c = rgb(cs.backgroundColor);
      if (c.a > 0) { st.push(c); if (c.a >= 0.99) { let b = st.pop(); while (st.length) b = over(st.pop(), b); return b; } }
    }
    return null;
  };
  const root = document.querySelector(sel);
  if (!root) return { n: 0, skipped: 0, bad: ['no element ' + sel] };
  const bad = {}; let n = 0, skipped = 0;
  root.querySelectorAll('*').forEach((e) => {
    if (!e.checkVisibility() || e.closest('svg,canvas')) return;
    if (![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim().length > 1)) return;
    const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    const cs = getComputedStyle(e), bg = bgOf(e);
    if (!bg) { skipped++; return; }
    n++;
    const fg = over(rgb(cs.color), bg), A = lum(fg), B = lum(bg), cr = (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
    const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 700);
    if (cr < (big ? 3 : 4.5)) { const k = cr.toFixed(2) + ':1 ' + cs.color + ' on rgb(' + Math.round(bg.r) + ', ' + Math.round(bg.g) + ', ' + Math.round(bg.b) + ')'; (bad[k] = bad[k] || []).push((e.id || String(e.className).slice(0, 24) || e.tagName) + ' "' + e.textContent.trim().slice(0, 18) + '"'); }
  });
  return { n, skipped, bad: Object.entries(bad).map(([k, v]) => k + ' x' + v.length + ' e.g. ' + v[0]) };
}, sel);

let CLASSES = 0, PANELS = 0, TEXTS = 0;
for (const W of [1440, 390]) {
const pg = await open(W);
const tabs = await pg.evaluate(() => [...document.querySelectorAll('#tabs [data-t]')].map((b) => b.getAttribute('data-t')));
const seen = new Set(), panels = new Set(); let texts = 0;
for (const t of tabs) {
  await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); window.scrollTo(0, 0); }, t); await wait(1500);
  const refs = await pg.evaluate(() => { const out = {}; document.querySelectorAll('[data-rz-equipment]').forEach((el) => { if (!el.checkVisibility()) return; const ref = el.getAttribute('data-rz-equipment'), cls = ref.split(':')[0]; if (!out[cls]) out[cls] = ref; }); return out; });
  for (const [cls, ref] of Object.entries(refs)) {
    if (seen.has(cls)) continue;
    const opened = await pg.evaluate((r) => { const el = document.querySelector('[data-rz-equipment="' + r + '"]'); if (!el) return false; el.scrollIntoView({ block: 'center', inline: 'center' }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, shiftKey: true })); return !!document.querySelector('aside.rz-inspector.open'); }, ref);
    if (!opened) continue;                                   /* a class with no inspector is not this gate's subject */
    seen.add(cls); await wait(350);
    const bad = [];
    for (const k of ['live', 'capacity', 'deps', 'alarms', 'trend', 'maint']) {
      await pg.evaluate((k) => { const b = document.querySelector('.rz-inspector-tab[data-tab="' + k + '"]'); if (b) b.click(); }, k); await wait(150);
      const r = await measure(pg, 'aside.rz-inspector'); texts += r.n; r.bad.forEach((x) => bad.push(k + ': ' + x));
    }
    ok('DX1', bad.length === 0, `${W}px inspector of ${ref} (tab ${t}): ${bad.slice(0, 3).join(' | ')}`);
    await pg.evaluate(() => { const b = document.querySelector('.rz-inspector-tab[data-tab="live"]'); if (b) b.click(); });
    const btn = await pg.$('.rz-inspector [data-rz-open-hmi]');
    if (btn) {
      await btn.click(); await wait(1600);
      const top = await pg.evaluate(() => { const d = window.DHModal && window.DHModal.top ? window.DHModal.top() : null; return d ? '#' + d.id : (document.querySelector('.hmi-modal-back:not([hidden]) .hmi-modal') ? '.hmi-modal-back:not([hidden]) .hmi-modal' : ''); });
      if (top) {
        panels.add(cls);
        const r = await measure(pg, top); texts += r.n;
        ok('DX2', r.bad.length === 0, `${W}px panel ${top} of ${ref}: ${r.bad.slice(0, 3).join(' | ')}`);
        const f = await pg.evaluate((sel) => { const top = document.querySelector(sel), g = top && top.querySelector('svg [data-selected]'); if (!g) return null;
          let p = g.parentElement; while (p && p !== top && !(p.scrollWidth > p.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(p).overflowX))) p = p.parentElement;
          if (!p || p === top) return null;
          const b = p.getBoundingClientRect(), q = g.getBoundingClientRect(), c = (q.left + q.right) / 2 - b.left, max = p.scrollWidth - p.clientWidth;
          return { c: Math.round(c), w: Math.round(b.width), sl: Math.round(p.scrollLeft), max, good: Math.abs(c - b.width / 2) <= b.width * 0.25 || (p.scrollLeft <= 1 && c < b.width / 2) || (p.scrollLeft >= max - 1 && c > b.width / 2) }; }, top);
        if (cls === 'rack-unit') { const title = await pg.evaluate((sel) => { const h = document.querySelector(sel + ' #rackModalTitle'); return h ? h.textContent.trim() : ''; }, top); ok('DX5', title.indexOf(ref.split(':')[1]) >= 0, `${W}px the dialog of ${ref} is titled "${title}"`);
          const rk = ref.split(':')[1], d6 = await pg.evaluate((sel, rk) => { const svg = document.querySelector(sel + ' .hmi-host[data-hmi-sheet="rack-l3"] svg'); if (!svg) return { none: 1 };
            const txt = [...svg.querySelectorAll('text')].map((t) => t.textContent).join(' '), eq = [...svg.querySelectorAll('[data-rz-equipment]')].map((g) => g.getAttribute('data-rz-equipment'));
            return { r07: (txt.match(/R07/g) || []).length + eq.filter((e) => /:R07/.test(e)).length, own: eq.filter((e) => e.indexOf(':' + rk) > 0).length, ld: txt.indexOf('LD-' + rk) >= 0 }; }, top, rk);
          ok('DX6', !d6.none && (rk === 'R07' || d6.r07 === 0) && d6.own >= 5 && d6.ld, `${W}px the drawing of ${ref}: ${JSON.stringify(d6)}`); }
        if (f) ok('DX4', f.good, `${W}px panel ${top} of ${ref}: the opened item sits at ${f.c} px of a ${f.w} px box (scroll ${f.sl} of ${f.max})`);
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/dx-${THEME}-${W}-${cls}.png` });
        await pg.keyboard.press('Escape'); await wait(250);
      }
    }
    await pg.keyboard.press('Escape'); await wait(150);
  }
}
ok('DX3', seen.size >= 20 && panels.size >= 15 && texts >= 2000, `${W}px: only ${seen.size} classes, ${panels.size} panels and ${texts} texts measured (want >= 20, 15, 2000)`);
ok('DX3', pg.errors.length === 0, `${W}px page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
await pg.close();
CLASSES += seen.size; PANELS += panels.size; TEXTS += texts;
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI ${THEME.toUpperCase()} DIALOG CONTRAST — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  FAIL ' + f)); process.exit(1); }
console.log(`PASS DC AI ${THEME} theme inspector and dialog contrast — ${checks} checks (DX1-DX6 at 1440 and 390 px; ${CLASSES} classes, ${PANELS} panels, ${TEXTS} texts)`);
