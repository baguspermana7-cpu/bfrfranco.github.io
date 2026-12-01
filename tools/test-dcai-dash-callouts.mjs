#!/usr/bin/env node
/* DC Dashboard photo chips (v3.117.24, UIUX ledger DCAI-L17).
   DK1  at 1440, 768, 390 and 360 px: 12 chips, no two chips overlap, every chip lies inside the photo box
   DK2  every chip shows its whole value (the value's box is inside its chip)
   DK3  red is a state colour: a chip that carries no state (Seismic, a site fact) has no red border and no red value
   DK4  0 page errors
   Red on c4a66a9b6: at 390 px Floor ran 8 px under Uptime ("3.5t/m" then a box), and Seismic was drawn alarm red. */
import fs from 'fs';
import http from 'http';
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
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="dash"]'); if (b) b.click(); window.scrollTo(0, 0); });
  await wait(2500);
  return pg;
}

for (const W of [1440, 768, 390, 360]) {
  const pg = await open(W);
  const r = await pg.evaluate(() => {
    const host = document.getElementById('dcCallouts'); if (!host) return { err: 'no #dcCallouts' };
    const box = host.parentElement.getBoundingClientRect();
    const red = (() => { const p = document.createElement('i'); p.style.color = 'var(--r)'; host.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; })();
    const chips = [...host.querySelectorAll('[data-chip]')].map((e) => {
      const a = e.getBoundingClientRect(), v = e.lastElementChild, b = v.getBoundingClientRect(), cs = getComputedStyle(e);
      return { k: e.getAttribute('data-chip'), l: a.left, t: a.top, r: a.right, b: a.bottom, out: a.left < box.left - 1 || a.right > box.right + 1 || a.top < box.top - 1 || a.bottom > box.bottom + 1,
        cut: b.left < a.left - 1 || b.right > a.right + 1 || v.scrollWidth > v.clientWidth + 1, border: cs.borderTopColor, ink: getComputedStyle(v).color, text: v.innerText.trim() };
    });
    const ov = [];
    for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) { const a = chips[i], b = chips[j]; const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (x > 1 && y > 1) ov.push(`${a.k}/${b.k} ${Math.round(x)}x${Math.round(y)}`); }
    return { n: chips.length, ov, out: chips.filter((c) => c.out).map((c) => c.k), cut: chips.filter((c) => c.cut).map((c) => c.k), red, seismic: chips.find((c) => c.k === 'Seismic') };
  });
  ok('DK1', !r.err && r.n === 12, `${W}: ${r.n} chips, want 12 ${r.err || ''}`);
  if (!r.err) {
    ok('DK1', r.ov.length === 0, `${W}: chips overlap: ${r.ov.join(', ')}`);
    ok('DK1', r.out.length === 0, `${W}: chips outside the photo: ${r.out.join(', ')}`);
    ok('DK2', r.cut.length === 0, `${W}: value cut in: ${r.cut.join(', ')}`);
    ok('DK3', !!r.seismic && r.seismic.border !== r.red && r.seismic.ink !== r.red, `${W}: Seismic chip is red (border ${r.seismic && r.seismic.border}, value ${r.seismic && r.seismic.ink}, red ${r.red})`);
  }
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/dash-${W}.png` });
  ok('DK4', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI DASH CHIPS — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS DC AI dashboard chips — ${checks} checks (DK1-DK4)`);
