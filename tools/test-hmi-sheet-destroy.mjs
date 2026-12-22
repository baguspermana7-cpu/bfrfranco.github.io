#!/usr/bin/env node
/**
 * PRD-CONV-SHEET-DESTROY: RZHmiSheet.destroy() lets go of the drawing. Row C-A10.
 *
 *   HS1 (browser) fuel-system: twelve hall switches (each destroys the sheet and mounts a new one), then a forced
 *       garbage collection: at most one detached svg.hmi-svg remains reachable (0 expected; 1 tolerated for a
 *       pending frame). Before the fix every destroyed sheet stayed alive through its observers and media-query
 *       listener.
 *   HS2 (browser) the mounted sheet still works after the switches: one connected svg.hmi-svg, 0 page errors
 *
 * Run: node tools/test-hmi-sheet-destroy.mjs
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
const puppeteer = require('puppeteer');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp); if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); } });
await new Promise((a) => srv.listen(0, '127.0.0.1', a));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ args: ['--no-sandbox', '--js-flags=--expose-gc'] });
let detached = null, live = null;
try {
  const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
  await t.setRequestInterception(true);
  t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
  await t.setViewport({ width: 1440, height: 900 });
  await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await t.goto(ORIGIN + 'fuel-system.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, 'fuel-system'); await new Promise((a) => setTimeout(a, 1500));
  const halls = await t.evaluate(() => [...new Set([...document.querySelectorAll('[data-fuel-hall]')].map((x) => x.getAttribute('data-fuel-hall')))]);
  ok(halls.length >= 2, `HS1 fuel-system shows ${halls.length} hall selectors`);
  for (let i = 0; i < 12 && halls.length >= 2; i++) {
    const h = halls[(i + 1) % halls.length];
    await t.evaluate((h) => document.querySelector('[data-fuel-hall="' + h + '"]').click(), h);
    await new Promise((a) => setTimeout(a, 350));
  }
  await new Promise((a) => setTimeout(a, 800));
  const cdp = await t.target().createCDPSession();
  await cdp.send('HeapProfiler.enable');
  for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await new Promise((a) => setTimeout(a, 300)); }
  const proto = await t.evaluateHandle(() => SVGSVGElement.prototype);
  const objs = await t.queryObjects(proto);
  const counts = await t.evaluate((list) => ({ detached: list.filter((s) => s.classList && s.classList.contains('hmi-svg') && !s.isConnected).length, live: list.filter((s) => s.classList && s.classList.contains('hmi-svg') && s.isConnected).length }), objs);
  detached = counts.detached; live = counts.live;
  ok(detached <= 1, `HS1 ${detached} destroyed hmi sheets stay reachable after 12 hall switches and a forced GC`);
  ok(live >= 1, `HS2 ${live} connected hmi sheet after the switches`);
  ok(errs.length === 0, `HS2 page errors: ${errs.join(' | ')}`);
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL hmi sheet destroy — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS hmi sheet destroy — HS1-HS2: ${detached} detached sheet(s) reachable after 12 mounts, ${live} live`);
