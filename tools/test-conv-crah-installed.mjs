#!/usr/bin/env node
/**
 * PRD-CONV-CRAH-INSTALLED: installed air handlers are fixed by design, not by load. Row E-H2.
 *
 *   CI1 the installed count does not change with the operating IT (5,000 / 7,500 / 10,000 kW per hall)
 *   CI2 installed = ceil(design IT per hall / unit sensible) + 1; required = running = ceil(operating / unit);
 *       N+1 available = (installed - 1) x unit >= the design hall load
 *   CI3 (--browser) datahall draws the installed fleet: units = engine installed, RUN = engine running; 0 page errors
 *   CI4 the datahall Maint cell counts units in maintenance (0), not the standby units
 *
 * Run: node tools/test-conv-crah-installed.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const C = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC;
const S = C.snapshot;
const halls = C.model.campus.halls.length, unit = C.model.cooling.crah_unit_sensible_kw;
const designHall = C.model.site.it_design_kw / halls;
const want = Math.ceil(designHall / unit) + 1;

/* CI1 + CI2 */
const seen = [];
for (const perHall of [5000, 7500, 10000]) {
  const m = JSON.parse(JSON.stringify(C.model)); m.campus.halls.forEach((h) => { h.it_load_kw = perHall; });
  const c = C.recompute(m).cooling; seen.push(c.crah_installed);
  const req = Math.ceil(perHall / unit);
  ok(c.crah_required === req && c.crah_running === req, `CI2 at ${perHall} kW/hall required ${c.crah_required} / running ${c.crah_running}, want ${req}`);
  ok(c.crah_installed === want, `CI2 at ${perHall} kW/hall installed ${c.crah_installed}, want ceil(${designHall} / ${unit}) + 1 = ${want}`);
  ok(c.crah_n1_available_kw === (want - 1) * unit, `CI2 at ${perHall} kW/hall N+1 available ${c.crah_n1_available_kw}, want ${(want - 1) * unit}`);
}
ok(C.getFleet('crah', 'A').length === S.cooling.crah_installed, `CI2 getFleet('crah') has ${C.getFleet('crah', 'A').length} units, snapshot installed ${S.cooling.crah_installed}`);
ok(new Set(seen).size === 1, `CI1 installed count follows the load: ${seen.join(' / ')}`);
ok((want - 1) * unit >= designHall, `CI2 N+1 capacity ${(want - 1) * unit} kW < design hall ${designHall} kW`);

/* CI3 */
if (process.argv.includes('--browser')) {
  const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
  const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp); if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); } });
  await new Promise((a) => srv.listen(0, '127.0.0.1', a));
  const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  try {
    const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
    await t.setRequestInterception(true);
    t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await t.setViewport({ width: 1440, height: 900 });
    await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
    await t.goto(ORIGIN + 'datahall.html', { waitUntil: 'networkidle2', timeout: 90000 });
    await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, 'datahall'); await new Promise((a) => setTimeout(a, 1500));
    const g = await t.evaluate(() => { const u = [...document.querySelectorAll('.crah-cell:not([data-kind="cdu"])')]; return u.length ? { n: u.length, run: u.filter((x) => !x.classList.contains('stby')).length } : null; });
    ok(g && g.n === S.cooling.crah_installed && g.run === S.cooling.crah_running, `CI3 datahall fleet ${JSON.stringify(g)}, engine installed ${S.cooling.crah_installed} running ${S.cooling.crah_running}`);
    const maint = await t.evaluate(() => (document.getElementById('as-maint') || {}).textContent || '');
    ok(maint.trim() === '0', `CI4 the Maint cell reads "${maint}": it must count units in maintenance (none), not the ${S.cooling.crah_installed - S.cooling.crah_running} standby units`);
    ok(errs.length === 0, `CI3 page errors: ${errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv CRAH installed — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv CRAH installed — CI1-CI2${process.argv.includes('--browser') ? ' + CI3-CI4 browser' : ''}: ${want} installed per hall at every load, ${S.cooling.crah_running} running at the adopted load`);
