#!/usr/bin/env node
// ICT architecture drawing: every word on the layered network drawing is clear of the lines and of the other words.
// The drawing is built in ict.html (renderArchitecture); label positions came from a formula that never asked
// where the other lines run, so link labels and the zone title sat on links.
//   IT1  no link line runs through a link label, a zone title or a layer title (line sampled every 2 px, all 6 segments)
//   IT2  no two words overlap, and no word sits under or over a device box
//   IT3  every word is inside the drawing
//   IT4  the scan saw at least one link label on 5 of the 6 segments and every layer title; 0 page errors
//   IT5  a drawing wider than its frame says so: the frame shades the edge that hides more of the drawing (right at
//        rest on a phone, both in the middle, left at the end) and shades nothing when the whole drawing fits
//   --scenarios also runs every failure scenario of each segment (the same laws)
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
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

let PAGE, ROOTID;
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
  await pg.evaluateOnNewDocument((entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + PAGE, { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, ROOTID);
  await wait(1500);
  return pg;
}
const SEGS = ['it', 'bms', 'sec', 'mgmt', 'wan', 'mon'];
PAGE = 'ict.html'; ROOTID = 'ict';
const pg = await open(1440);
const measure = () => pg.evaluate(() => {
  const svg = document.querySelector('svg.ict-arch'); if (!svg) return null;
  const box = (e) => { const b = e.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height, t: e.textContent.trim().slice(0, 26), c: e.getAttribute('class') }; };
  const words = [...svg.querySelectorAll('text.edge-lbl, text.zone-lbl, text.band-lbl')].map(box);
  const nodes = [...svg.querySelectorAll('g.node > rect')].map(box);
  const vb = svg.viewBox.baseVal, out = { cut: [], over: [], outside: [], links: words.filter((w) => w.c.includes('edge-lbl')).length, bands: words.filter((w) => w.c === 'band-lbl').length };
  const hit = (a, b, pad) => a.x + pad < b.x + b.w && b.x < a.x + a.w - pad && a.y + pad < b.y + b.h && b.y < a.y + a.h - pad;
  for (const p of svg.querySelectorAll('path.edge')) { const len = p.getTotalLength(), seen = new Set();
    for (let d = 0; d <= len; d += 2) { const q = p.getPointAtLength(d);
      words.forEach((w, k) => { if (!seen.has(k) && q.x > w.x + 1 && q.x < w.x + w.w - 1 && q.y > w.y + 2 && q.y < w.y + w.h - 2) { seen.add(k); out.cut.push('"' + w.t + '" by link ' + p.getAttribute('data-from') + ' > ' + p.getAttribute('data-to')); } }); } }
  for (let a = 0; a < words.length; a++) { for (let b = a + 1; b < words.length; b++) if (hit(words[a], words[b], 1)) out.over.push('"' + words[a].t + '" on "' + words[b].t + '"');
    for (const n of nodes) if (hit(words[a], n, 1)) out.over.push('"' + words[a].t + '" on a device box');
    const w = words[a]; if (w.x < vb.x || w.y < vb.y || w.x + w.w > vb.x + vb.width || w.y + w.h > vb.y + vb.height) out.outside.push('"' + w.t + '"'); }
  return out;
});
let linkSegs = 0, drawings = 0;
for (const seg of SEGS) {
  await pg.evaluate((k) => window.selectSegment(k, document.getElementById('nav-' + k)), seg); await wait(500);
  const scns = await pg.evaluate(() => { const s = document.querySelector('.arch-toolbar select'); return s ? [...s.options].map((o) => o.value) : []; });
  for (const scn of (process.argv.includes('--scenarios') ? scns : scns.slice(0, 1)).concat(scns.length ? [] : [''])) {
    if (scn) { await pg.evaluate((v) => { const s = document.querySelector('.arch-toolbar select'); if (s.value !== v) { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); } }, scn); await wait(300); }
    const r = await measure(); const at = `ict ${seg}${scn && scn !== 'normal' ? ' / ' + scn : ''}`;
    if (!r) { ok('IT4', false, `${at}: no architecture drawing`); continue; }
    drawings++; if (r.links && (!scn || scn === scns[0])) linkSegs++;
    ok('IT1', r.cut.length === 0, `${at}: ${r.cut.length} word(s) cut by a link: ${r.cut.slice(0, 6).join(' | ')}`);
    ok('IT2', r.over.length === 0, `${at}: ${r.over.length} overlap(s): ${r.over.slice(0, 6).join(' | ')}`);
    ok('IT3', r.outside.length === 0, `${at}: outside the drawing: ${r.outside.slice(0, 6).join(' | ')}`);
    ok('IT4', r.bands === 4, `${at}: ${r.bands} layer titles seen, 4 expected`);
    if (SHOTS) { const el = await pg.$('svg.ict-arch'); await el.screenshot({ path: `${SHOTS}/ict-${seg}${scn && scn !== 'normal' ? '-' + scn : ''}.png` }); }
  }
}
{ const edge = async (p, x) => p.evaluate(async (x) => { const w = document.querySelector('.arch-wrap'), f = w && w.closest('.arch-frame'); if (!w) return null;
    w.scrollLeft = x === 'end' ? w.scrollWidth : x === 'mid' ? (w.scrollWidth - w.clientWidth) / 2 : 0; await new Promise((r) => setTimeout(r, 250));
    const op = (ps) => f ? +getComputedStyle(f, ps).opacity : 0, wd = (ps) => f ? parseFloat(getComputedStyle(f, ps).width) || 0 : 0;
    return { over: w.scrollWidth - w.clientWidth, l: op('::before') === 1 && wd('::before') >= 16, r: op('::after') === 1 && wd('::after') >= 16 }; }, x);
  const ph = await open(390);
  const a = await edge(ph, 0), m = await edge(ph, 'mid'), e = await edge(ph, 'end');
  ok('IT5', !!a && a.over > 100, `390: the drawing does not overflow its frame (${a && a.over} px), nothing to test`);
  ok('IT5', !!a && a.r && !a.l, `390 at rest: right edge shaded ${a && a.r}, left edge shaded ${a && a.l}; expected right only`);
  ok('IT5', !!m && m.r && m.l, `390 in the middle: right ${m && m.r}, left ${m && m.l}; expected both`);
  ok('IT5', !!e && !e.r && e.l, `390 at the end: right ${e && e.r}, left ${e && e.l}; expected left only`);
  if (SHOTS) { await edge(ph, 0); await ph.evaluate(() => document.querySelector('.arch-wrap').scrollIntoView({ block: 'center' })); await wait(300); await ph.screenshot({ path: `${SHOTS}/ict-390-rest.png` }); await edge(ph, 'mid'); await ph.screenshot({ path: `${SHOTS}/ict-390-mid.png` }); }
  ok('IT5', ph.errors.length === 0, `390: page errors: ${ph.errors.slice(0, 2).join(' / ')}`);
  await ph.close();
  const d = await edge(pg, 0);
  ok('IT5', !!d && (d.over > 1 || (!d.l && !d.r)), `1440: the drawing fits (${d && d.over} px over) but an edge is shaded (left ${d && d.l}, right ${d && d.r})`); }
ok('IT4', linkSegs >= 5, `only ${linkSegs} segments showed a link label`);
ok('IT4', pg.errors.length === 0, `page errors: ${pg.errors.slice(0, 2).join(' / ')}`);
await pg.close(); await browser.close(); srv.close();
if (fails.length) { console.log(`ICT DRAWING TEXT CLEAR: FAIL (${fails.length} of ${checks})`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`ICT drawing text clear: OK (${checks} checks, ${drawings} drawings)`);
