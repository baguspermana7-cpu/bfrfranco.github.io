#!/usr/bin/env node
/* DC AI light theme text contrast (v3.117.26, UIUX ledger DCAI-L18).
   LC1  light theme, 1440 and 390 px, all rendered text of each of the 10 tabs: no HTML text on a solid surface is under
        4.5:1 (3:1 for large text, >= 18.66 px or >= 14 px bold). Text over a picture, a gradient or a see-through
        surface, and text inside svg/canvas, is not measured here.
   LC2  0 page errors
   LC3  the same law over the whole tab: scrolled to its end (lazy builders run) with every closed fold open (DCAI-L18/L19).
   --theme=dark runs the same law on the dark theme. Red on 607837230: --p #64748b on #15171a = 3.77 (20 of 22).
   Red on f8e1a4938: --p #64748b on #f1f5f9 = 4.34 (Maintenance count on every tab, battery kWh, a KPI) and
   --c #0e7490 on #e2e8f0 = 4.35 (Electrical scenario line, Apply filters). */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* --theme=dark measures the default (dark) theme with the same law (v3.117.28, DCAI-L19) */
const THEME = (process.argv.find((a) => a.startsWith('--theme=')) || '=light').split('=')[1];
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

const MEASURE = () => {
      const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] === undefined ? 1 : m[3] }; };
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const bgOf = (e) => { let acc = null; for (let a = e; a; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.backgroundImage !== 'none') return null; const c = rgb(cs.backgroundColor); if (c.a > 0) { if (c.a >= 0.99) return c; return null; } } return { r: 255, g: 255, b: 255, a: 1 }; };
      const out = {};
      document.querySelectorAll('main *, .mn *, #app *').forEach((e) => {
        if (!e.checkVisibility() || e.closest('svg,canvas,#dcCallouts')) return;
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1); if (!own) return;
        const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
        const cs = getComputedStyle(e); if (+cs.opacity < 1) return;
        const fg = rgb(cs.color), bg = bgOf(e); if (!bg || fg.a < 0.99) return;
        const a = lum(fg), b = lum(bg), cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 700);
        if (cr < (big ? 3 : 4.5)) { const k = cs.color + ' on ' + `rgb(${bg.r}, ${bg.g}, ${bg.b})` + ' ' + cr.toFixed(2); (out[k] = out[k] || []).push((e.id || String(e.className).slice(0, 20) || e.tagName) + ':' + e.textContent.trim().slice(0, 18)); }
      });
      return Object.entries(out).map(([k, v]) => k + ' x' + v.length + ' e.g. ' + v.slice(0, 2).join(' | ')).slice(0, 12);
    };

for (const W of [1440, 390]) {
  const pg = await open(W);
  const tabs = await pg.evaluate(() => [...document.querySelectorAll('#tabs [data-t]')].map((b) => b.getAttribute('data-t')));
  for (const t of tabs) {
    await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); window.scrollTo(0, 0); }, t); await wait(2000);
    const r = await pg.evaluate(MEASURE);
    ok('LC1', r.length === 0, `${THEME} ${W} ${t}: text under 4.5:1 (3:1 large) on a solid surface: ${r.join(' ; ')}`);
    /* LC3: the whole tab, not the first screen — scroll to the end (lazy builders run), open every closed fold */
    await pg.evaluate(async () => {
      const step = innerHeight * 0.8;
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
      document.querySelectorAll('details:not([open])').forEach((d) => { if (d.checkVisibility() || d.closest('[data-t], main, .mn, #app')) d.open = true; });
    }); await wait(800);
    const r3 = await pg.evaluate(MEASURE);
    ok('LC3', r3.length === 0, `${THEME} ${W} ${t} whole tab, folds open: text under 4.5:1 (3:1 large): ${r3.join(' ; ')}`);
  }
  ok('LC2', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI ${THEME.toUpperCase()} CONTRAST — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS DC AI ${THEME} theme contrast — ${checks} checks (LC1-LC3)`);
