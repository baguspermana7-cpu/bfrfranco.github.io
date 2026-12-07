#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 15 — the Data Hall tiles are filled the moment the tab opens
   HT1  at 1440 and 390 px, 300 ms after the Data Hall tab is clicked on a fresh load: GPU% (#kG) and W/GPU (#kW) are
        numbers; ΔT (#kD) equals the engine's TCS return minus supply plane to 1 decimal
   HT2  a second entry (Data Hall, Dashboard, Data Hall) reads numbers at 300 ms too
   HT3  0 page errors
   Red on 64f47bfe1: the page tick runs every 3 s and skipped the hidden hall, so all three read "—" on entry. */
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
      localStorage.setItem('theme', 'light'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="dash"]'); if (b) b.click(); });
  await wait(2500);
  return pg;
}

const tiles = () => {
  const t = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim() : null; };
  const P = window.DCAI_CALC && window.DCAI_CALC.snapshot && window.DCAI_CALC.snapshot.design && window.DCAI_CALC.snapshot.design.planes;
  return { g: t('kG'), d: t('kD'), w: t('kW'), dt: P ? P.p08_tcs_return_c - P.p07_tcs_supply_c : null };
};
const num = (s) => /^\d+(\.\d+)?$/.test(s || '');
const enter = async (pg, t) => { await pg.evaluate((t) => document.querySelector('#tabs [data-t="' + t + '"]').click(), t); await wait(300); };

for (const W of [1440, 390]) {
  const pg = await open(W);
  await enter(pg, 'hall');
  let r = await pg.evaluate(tiles);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/ht1-hall-entry-${W}.png`, clip: { x: 0, y: 0, width: W, height: 420 } });
  ok('HT1', num(r.g), `${W}: GPU% reads "${r.g}" 300 ms after entry`);
  ok('HT1', num(r.w), `${W}: W/GPU reads "${r.w}" 300 ms after entry`);
  ok('HT1', r.dt != null && r.d === r.dt.toFixed(1), `${W}: ΔT reads "${r.d}", engine ${r.dt}`);
  await enter(pg, 'dash'); await wait(4000);
  await enter(pg, 'hall');
  r = await pg.evaluate(tiles);
  ok('HT2', num(r.g) && num(r.w) && num(r.d), `${W}: second entry reads GPU% "${r.g}", ΔT "${r.d}", W/GPU "${r.w}"`);
  ok('HT3', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI hall tiles on entry — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI hall tiles on entry — ${checks} checks`);
