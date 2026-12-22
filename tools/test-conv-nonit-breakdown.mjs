#!/usr/bin/env node
/**
 * PRD-CONV-NONIT-BREAKDOWN: the Tech Spec itemises non-IT power from the engine and names the remainder. Row E-M1.
 *
 *   NB1 static: dc-conventional.html never labels facility - IT or (PUE - 1) x IT as cooling
 *   NB2 (--browser) the Tech Spec (window.__convTechSpecHtml) prints Non-IT load / UPS losses / Mechanical plant / Not itemised, each = its
 *       engine key; UPS + mechanical + not itemised = the residual within 1 kW
 *   NB3 (--browser) the mechanical-plant worked example = cooling.mech_plant_input_kw and names its three terms;
 *       0 page errors; no HTML entity printed as literal text
 *   NB4 (E-H3) the PUE caption reads "dPUE · NN % load" (no target); the registry says part-load PUE is not modelled
 *
 * Run: node tools/test-conv-nonit-breakdown.mjs [--browser]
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

/* NB1 */
readFileSync('dc-conventional.html', 'utf8').split('\n').forEach((l, i) => {
  if (/[Cc]ooling overhead/.test(l)) fails.push(`NB1 dc-conventional.html:${i + 1} labels the PUE residual "cooling overhead"`);
});

/* NB4 (E-H3) static: the PUE is the design point applied off-design, and every surface says so */
const dcSrc = readFileSync('dc-conventional.html', 'utf8');
ok(!/Target\s*(≤|&le;)\s*1\.5/.test(dcSrc), 'NB4 dc-conventional.html captions the PUE with a target, not its basis');
const regP = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
for (const id of ['site.pue', 'site.facility_load_kw']) {
  const m = ((regP.find((x) => x.id === id) || {}).source || {}).method || '';
  ok(/part-load PUE is not modelled/i.test(m), `NB4 registry ${id} does not say part-load PUE is not modelled`);
}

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
    await t.goto(ORIGIN + 'dc-conventional.html', { waitUntil: 'networkidle2', timeout: 90000 });
    await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, 'dc-conventional'); await new Promise((a) => setTimeout(a, 1500));
    const got = await t.evaluate(() => {
      if (typeof window.__convTechSpecHtml !== 'function') return null;
      const html = window.__convTechSpecHtml({}); if (!html) return null;
      const d = new DOMParser().parseFromString(html, 'text/html');
      const rows = {}; d.querySelectorAll('table.t tr').forEach((tr) => { const td = tr.querySelectorAll('td'); if (td.length >= 2) rows[td[0].textContent.trim()] = td[1].textContent.trim(); });
      const wk = [...d.querySelectorAll('.wk')].map((w) => ({ t: (w.querySelector('.wt') || {}).textContent || '', s: w.textContent, r: ((w.querySelector('.wr') || {}).textContent || '').replace(/^=\s*/, '') }));
      const raw = (d.body.textContent.match(/&(minus|divide|times|deg|le|ge|gt|lt|micro|mdash|ndash|amp);/g) || []).length;
      return { rows, wk, raw };
    });
    ok(got, 'NB2 window.__convTechSpecHtml() not callable or returned nothing');
    if (got) {
      const num = (v) => (v == null ? NaN : parseFloat(String(v).replace(/,/g, '')));
      const find = (re) => { const k = Object.keys(got.rows).find((x) => re.test(x)); return k ? num(got.rows[k]) : NaN; };
      const resid = find(/^Non-IT load/), ups = find(/^UPS losses/), mech = find(/^Mechanical plant/), rest = find(/^Not itemised/);
      const nonIt = S.site.non_it_load_kw, upsE = S.electrical.ups_loss_kw, mechE = S.cooling.mech_plant_input_kw, restE = S.cooling.mech_plant_headroom_kw;
      ok(Math.abs(resid - nonIt) <= 1, `NB2 Non-IT load row ${resid}, engine ${nonIt}`);
      ok(Math.abs(ups - upsE) <= 1, `NB2 UPS losses row ${ups}, engine ${upsE}`);
      ok(Math.abs(mech - mechE) <= 0.1, `NB2 Mechanical plant row ${mech}, engine ${mechE}`);
      ok(Math.abs(rest - restE) <= 0.1, `NB2 Not itemised row ${rest}, engine ${restE}`);
      ok(Math.abs(ups + mech + rest - resid) <= 1, `NB2 ${ups} + ${mech} + ${rest} != residual ${resid}`);
      const w = got.wk.find((x) => /Mechanical plant input/.test(x.t));
      ok(w && Math.abs(num(w.r) - mechE) <= 0.1 && /chiller/i.test(w.s) && /pump/i.test(w.s) && /tower fan/i.test(w.s), `NB3 mechanical worked example ${w ? w.r : 'missing'}, engine ${mechE}`);
    }
    /* the document is paper: with a dark OS preference its canvas must still be white */
    const pb = await t.evaluate(() => (document.getElementById('kpiPueBasis') || {}).textContent || '');
    const pct = Math.round(S.site.it_load_kw / S.site.it_design_kw * 100);
    ok(pb === `dPUE · ${pct} % load`, `NB4 PUE caption "${pb}", want "dPUE · ${pct} % load"`);
    const p2 = await browser.newPage(); await p2.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await p2.setContent(await t.evaluate(() => window.__convTechSpecHtml({})), { waitUntil: 'load' });
    const canvas = await p2.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    ok(/^rgb\(255, 255, 255\)$/.test(canvas), `NB3 Tech Spec canvas under a dark preference is ${canvas}, want white paper`);
    ok(got && got.raw === 0, `NB3 the Tech Spec prints ${got && got.raw} HTML entities as literal text (an escaped &)`);
    ok(errs.length === 0, `NB page errors: ${errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv non-IT breakdown — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv non-IT breakdown — NB1, NB4${process.argv.includes('--browser') ? ' + NB2-NB4 browser' : ''}: UPS ${S.electrical.ups_loss_kw} + mechanical ${S.cooling.mech_plant_input_kw} + not itemised ${S.cooling.mech_plant_headroom_kw} = ${S.site.non_it_load_kw} kW`);
