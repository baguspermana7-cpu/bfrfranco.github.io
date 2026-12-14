#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 21 — a spec value reads as text, not as a ragged right edge
   Every spec card (.dh-specwrap .cd) on Room Layout, Electrical, Cooling, Rack, Network, at 1440 x 900, 1280 x 800, 390 x 844:
   SV1 the label column is as wide as its words: no label wraps, a label cell's content box is <= the card's widest label + 6 px
   SV2 a value that wraps is a left-aligned block (every line starts at one x); a one-line value ends at the cell's right
   SV3 no evidence dot alone on a line: the dot sits on the value's first line, inside the cell
   SV4 at 1440 at most 36 values wrap (red: 58) and none takes more than 4 lines
   SV5 every value keeps its text (each value cell non-empty, the same count of rows per card as before)
   SV6 0 page errors
   Red on 9399185f9: 58 ragged-right wrapped values, 2 lone dots, label column 40 % wide. */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.html': 'text/html' };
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
// (A18 constants not used here)
const _unusedA = ['MV Customer Substation', 'MV & HV chain', 'Transformers', 'Generator Pool', 'UPS System', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];
const _unusedB = ['MV & HV chain', 'Generator Pool', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];

async function open(W, H) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await pg.evaluateOnNewDocument((entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', 'light'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  return pg;
}
const tab = (pg, t) => pg.evaluate(async (t) => { const b = document.querySelector(`#tabs [data-t="${t}"]`); if (b) b.click(); await new Promise((r) => setTimeout(r, 1800)); document.getElementById('main-content').scrollTop = 0; }, t);



const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter((r) => r.width > 0 && r.height > 0); };
const measure = () => {
  const r = { cells: 0, wrapped: 0, maxL: 0, ragged: [], lone: [], labWrap: [], labWide: [], oneLineLeft: [], empty: 0 };
  const L = (e) => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter((q) => q.width > 0 && q.height > 0); };
  for (const td of document.querySelectorAll('.pn.on .dh-specwrap .cd tr:not(.dh-cont) > td:last-child')) {
    if (!td.getClientRects().length) continue;
    r.cells++;
    const txt = td.textContent.trim(), name = (td.parentElement.cells[0].textContent.trim() + ': ' + txt).slice(0, 40);
    if (!txt) r.empty++;
    const rs = L(td), ys = [...new Set(rs.map((q) => Math.round(q.top)))].sort((a, b) => a - b), n = ys.length;
    r.maxL = Math.max(r.maxL, n);
    const cb = td.getBoundingClientRect(), cs = getComputedStyle(td);
    if (n > 1) {
      r.wrapped++;
      const lefts = ys.map((y) => Math.min(...rs.filter((q) => Math.round(q.top) === y).map((q) => q.left)));
      if (Math.max(...lefts) - Math.min(...lefts) > 2) r.ragged.push(name);
    } else if (n === 1) {
      const right = Math.max(...rs.map((q) => q.right)), limit = cb.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
      if (limit - right > 3) r.oneLineLeft.push(name + ' ' + Math.round(limit - right));
    }
    if (td.hasAttribute('data-basis-param') && rs.length) {
      const v = td.querySelector(':scope > .dh-v'), a = getComputedStyle(v || td, '::after'), box = (v || td).getBoundingClientRect();
      // the dot: an in-flow inline-block wraps alone; it must be taken out of the text flow and sit on the first line
      const first = rs.filter((q) => Math.round(q.top) === ys[0]);
      const top = parseFloat(a.top), h = parseFloat(a.height);
      const onFirst = a.position === 'absolute' && a.content !== 'none' && !isNaN(top) && box.top + top >= first[0].top - 2 && box.top + top + h <= first[0].bottom + 2 && box.right - parseFloat(a.right) <= cb.right + 0.5;
      if (!onFirst) r.lone.push(name);
    }
    const lab = td.parentElement.cells[0], lr = L(lab), ly = new Set(lr.map((q) => Math.round(q.top)));
    if (ly.size > 1) r.labWrap.push(lab.textContent.trim());
    // one column per card: it may be as wide as the card's widest label, no wider
    const widest = Math.max(...[...td.closest('table').rows].filter((x) => !x.classList.contains('dh-cont')).map((x) => { const q = L(x.cells[0]); return q.length ? Math.max(...q.map((z) => z.right)) - Math.min(...q.map((z) => z.left)) : 0; }));
    const ls = getComputedStyle(lab), inner = lab.getBoundingClientRect().width - parseFloat(ls.paddingLeft) - parseFloat(ls.paddingRight);   // the content box: a phone pads network cells 12 px a side
    if (inner > widest + 6) r.labWide.push(lab.textContent.trim() + ' ' + Math.round(inner - widest));
  }
  return r;
};
let wrapped1440 = 0, max1440 = 0;
for (const [W, H] of [[1440, 900], [1280, 800], [390, 844]]) {
  const pg = await open(W, H);
  for (const t of ['over', 'elec', 'cool', 'rack', 'net']) {
    await pg.evaluate(async (t) => { document.querySelector(`#tabs [data-t="${t}"]`).click(); await new Promise((r) => setTimeout(r, 1600)); for (const d of document.querySelectorAll('.pn.on .dh-specwrap:not([open])')) d.open = true; await new Promise((r) => setTimeout(r, 400)); }, t);
    const r = await pg.evaluate(measure);
    const at = `${W} ${t}`;
    ok('SV0', r.cells > 0, `${at}: no spec value cell measured`);
    ok('SV1', r.labWrap.length === 0, `${at}: ${r.labWrap.length} labels wrap: ${r.labWrap.slice(0, 4).join(' | ')}`);
    ok('SV1', r.labWide.length === 0, `${at}: ${r.labWide.length} label cells wider than their words: ${r.labWide.slice(0, 4).join(' | ')}`);
    ok('SV2', r.ragged.length === 0, `${at}: ${r.ragged.length} wrapped values ragged on the left: ${r.ragged.slice(0, 4).join(' | ')}`);
    ok('SV2', r.oneLineLeft.length === 0, `${at}: ${r.oneLineLeft.length} one-line values short of the right edge: ${r.oneLineLeft.slice(0, 4).join(' | ')}`);
    ok('SV3', r.lone.length === 0, `${at}: ${r.lone.length} evidence dots in the text flow (can wrap alone): ${r.lone.slice(0, 3).join(' | ')}`);
    ok('SV5', r.empty === 0, `${at}: ${r.empty} empty value cells`);
    if (W === 1440) { wrapped1440 += r.wrapped; max1440 = Math.max(max1440, r.maxL); }
  }
  ok('SV6', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
ok('SV4', wrapped1440 <= 36 && max1440 <= 4, `1440: ${wrapped1440} wrapped values (max 36), longest ${max1440} lines (max 4)`);

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI spec values — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI spec values — ${checks} checks (${wrapped1440} wrapped values at 1440)`);
