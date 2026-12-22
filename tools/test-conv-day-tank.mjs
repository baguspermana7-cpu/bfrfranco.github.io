#!/usr/bin/env node
/**
 * PRD-CONV-DAY-TANK: one day-tank basis for every page. Row E-L4.
 * The fuel cockpit sized each set's day tank as DT_CAP_HR = 4 h of that set's rated burn (4,277 L). The Tech Spec typed
 * "2,000 L (typical day tank)" and divided it by the CAMPUS burn (15,503 L/h), and it labelled the bulk-tank level
 * "Fuel level (day-tank)". Engine 2.15.0 carries fuel.day_tank_hr (ASSUMED) and fuel.day_tank_l_per_set (DERIVED).
 *
 *   DT1 static: fuel-system.html types no day-tank hours; dc-conventional.html types no day-tank litres and never
 *       calls fuel.level_pct a day-tank level
 *   DT2 day_tank_l_per_set = day_tank_hr x genset_unit_kw x specific_consumption_l_per_kwh
 *   DT3 (--browser) the fuel cockpit basis line and the Tech Spec worked example print the same litres = engine; 0 errors
 *
 * Run: node tools/test-conv-day-tank.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const S = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC.snapshot;
const fuelSrc = readFileSync('fuel-system.html', 'utf8'), dcSrc = readFileSync('dc-conventional.html', 'utf8');
ok(!/DT_CAP_HR\s*=\s*\d/.test(fuelSrc), 'DT1 fuel-system.html types the day-tank hours (DT_CAP_HR = <number>)');
ok(!/typical day tank/i.test(dcSrc) && !/\(2000\s*\/\s*fuelLph\)/.test(dcSrc), 'DT1 dc-conventional.html types a 2,000 L day tank divided by the campus burn');
ok(!/Fuel level \(day-tank\)/.test(dcSrc), 'DT1 dc-conventional.html labels the bulk-tank level fuel.level_pct as the day-tank level');
const want = S.fuel.day_tank_hr * S.electrical.genset_unit_kw * S.fuel.specific_consumption_l_per_kwh;
ok(Number.isFinite(S.fuel.day_tank_l_per_set) && Math.abs(S.fuel.day_tank_l_per_set - want) <= 0.1, `DT2 day_tank_l_per_set ${S.fuel.day_tank_l_per_set}, want ${want}`);
const L = Math.round(S.fuel.day_tank_l_per_set).toLocaleString('en-US');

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
    const open = async (page) => {
      const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(page + ': ' + String(e.message || e)));
      await t.setRequestInterception(true);
      t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
      await t.setViewport({ width: 1440, height: 900 });
      await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
      await t.goto(ORIGIN + page, { waitUntil: 'networkidle2', timeout: 90000 });
      await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
      await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, page.replace('.html', '')); await new Promise((a) => setTimeout(a, 1500));
      return { t, errs };
    };
    const f = await open('fuel-system.html');
    const line = await f.t.evaluate(() => { const e = document.querySelector('#fuel-dt-basis [data-basis-line]'); return e ? e.textContent : ''; });
    ok(line.includes(L + ' L') && line.includes(S.fuel.day_tank_hr.toFixed(1) + ' h'), `DT3 fuel cockpit basis line "${line}", want ${L} L and ${S.fuel.day_tank_hr.toFixed(1)} h`);
    const d = await open('dc-conventional.html');
    const wk = await d.t.evaluate(() => { const h = window.__convTechSpecHtml ? window.__convTechSpecHtml({}) : ''; const doc = new DOMParser().parseFromString(h, 'text/html'); const w = [...doc.querySelectorAll('.wk')].find((x) => /Day tank per generator set/.test(x.textContent)); return w ? ((w.querySelector('.wr') || {}).textContent || '') : ''; });
    ok(wk.includes(L + ' L'), `DT3 Tech Spec day-tank worked example "${wk}", want ${L} L`);
    const errs = f.errs.concat(d.errs);
    ok(errs.length === 0, `DT3 page errors: ${errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv day tank — ${fails.length} finding(s)`); fails.forEach((x) => console.log('  ' + x)); process.exit(1); }
console.log(`PASS conv day tank — DT1-DT2${process.argv.includes('--browser') ? ' + DT3 browser' : ''}: ${S.fuel.day_tank_hr} h x ${S.electrical.genset_unit_kw} kW x ${S.fuel.specific_consumption_l_per_kwh} L/kWh = ${L} L per set on every page`);
