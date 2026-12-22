#!/usr/bin/env node
/**
 * PRD-CONV-FUEL-BASIS: the bulk tank is back-solved, and nothing calls 48 h a sourced target. Row E-L5.
 *
 *   FB1 no tracked file (except changelog / llms / search artefacts) pairs 48 h with "sourced", "target" or
 *       "preserve" for fuel autonomy: review doc 09 gives 48 h only as a worked example, no requirement
 *   FB2 registry fuel.tank_capacity_l says "back-solved" and "worked example"; fuel.autonomy_hr says its value
 *       "reproduces the tank sizing"
 *   FB3 the sizing identity: tank x usable x level / burn = 48.0 h; a full tank gives more, so the 48 h is tied
 *       to the simulated level
 *   FB4 (--browser) Tech Spec 7.1 basis of the bulk tank says "back-solved"; 0 page errors
 *   FB5 (E-M4) engine publishes the autonomy at the design load: usable / (IT design x dPUE x specific consumption);
 *       below design it is shorter than the current autonomy; at design IT the two are equal
 *   FB6 registry rows for fuel.generator_consumption_design_lph and fuel.autonomy_design_hr are DERIVED with a formulaExpr
 *   FB7 (--browser) the fuel KPI sub-line and the dc-conventional autonomy row name the load and print the design
 *       autonomy = engine; the Tech Spec 7.1 has an "Autonomy at design load" row = engine
 *
 * Run: node tools/test-conv-fuel-basis.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const C = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC;
const S = C.snapshot;

/* FB1 */
const SKIP = /^(CHANGELOG\.md|changelog\.html|llms[^/]*\.txt|llms\/|search-index|search-sections|data\/search|documentation\/|standarization\/Audit result\/|tools\/test-conv-fuel-basis\.mjs)/;
const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => /\.(html|js|mjs|md|json)$/.test(f) && !SKIP.test(f));
const BAD = /(sourced|preserve|retain)[^\n]{0,40}48[\s-]?(hr|h\b|hour)|48[\s-]?(hr|h\b|hour)[^\n]{0,30}(autonomy )?target|48[\s-]?(hr|h\b|hour) canonical/i;
for (const f of files) {
  let s; try { s = readFileSync(f, 'utf8'); } catch { continue; }
  if (!/48/.test(s) || !/autonom|tank/i.test(s)) continue;
  s.split('\n').forEach((l, i) => { if (BAD.test(l) && /autonom|tank|fuel/i.test(l)) fails.push(`FB1 ${f}:${i + 1} calls 48 h a sourced/preserved target: ${l.trim().slice(0, 110)}`); });
}

/* FB2 */
const reg = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
const meth = (id) => ((reg.find((x) => x.id === id) || {}).source || {}).method || '';
ok(/back-solved/i.test(meth('fuel.tank_capacity_l')) && /worked example/i.test(meth('fuel.tank_capacity_l')), `FB2 registry fuel.tank_capacity_l method does not say back-solved from a worked example: "${meth('fuel.tank_capacity_l')}"`);
ok(/reproduces the tank sizing/i.test(meth('fuel.autonomy_hr')), `FB2 registry fuel.autonomy_hr method does not say the value reproduces the tank sizing: "${meth('fuel.autonomy_hr')}"`);

/* FB3 */
const F = S.fuel;
ok(Math.abs(F.autonomy_hr - 48) < 0.05, `FB3 autonomy at the simulated level ${F.autonomy_hr} h, sizing identity says 48.0`);
const full = F.tank_capacity_l * F.usable_fraction / F.generator_consumption_lph;
ok(full > 48.5, `FB3 a full tank gives ${full.toFixed(1)} h; the 48 h is not tied to the simulated level`);

/* FB5 */
const designKw = S.site.it_design_kw * S.site.pue;
const wantD = F.usable_l / (designKw * F.specific_consumption_l_per_kwh);
ok(F.autonomy_design_hr != null && Math.abs(F.autonomy_design_hr - wantD) < 0.05, `FB5 fuel.autonomy_design_hr ${F.autonomy_design_hr}, want ${wantD.toFixed(1)} h at ${designKw} kW`);
ok(F.generator_consumption_design_lph != null && Math.abs(F.generator_consumption_design_lph - designKw * F.specific_consumption_l_per_kwh) < 1, `FB5 fuel.generator_consumption_design_lph ${F.generator_consumption_design_lph}`);
ok(F.autonomy_design_hr < F.autonomy_hr, `FB5 design autonomy ${F.autonomy_design_hr} not below current ${F.autonomy_hr}`);
{ const m = JSON.parse(JSON.stringify(C.model)); m.campus.halls.forEach((h) => { h.it_load_kw = m.site.it_design_kw / m.campus.halls.length; }); const f = C.recompute(m).fuel;
  ok(Math.abs(f.autonomy_hr - f.autonomy_design_hr) < 0.05, `FB5 at design IT the current ${f.autonomy_hr} != design ${f.autonomy_design_hr}`); }

/* FB6 */
for (const id of ['fuel.generator_consumption_design_lph', 'fuel.autonomy_design_hr']) {
  const r = reg.find((x) => x.id === id) || {};
  ok(r.evidenceClass === 'DERIVED' && r.formulaExpr, `FB6 registry ${id} ${r.evidenceClass || 'missing'} / formulaExpr ${r.formulaExpr || 'none'}`);
}

/* FB4 + FB7 */
if (process.argv.includes('--browser')) {
  const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
  const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full2 = resolve(ROOT, '.' + pp); if (!full2.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full2)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full2)); } catch { r.writeHead(404).end(); } });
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
    const basis = await t.evaluate(() => {
      if (typeof window.__convTechSpecHtml !== 'function') return null;
      const d = new DOMParser().parseFromString(window.__convTechSpecHtml({}), 'text/html');
      const tr = [...d.querySelectorAll('table.t tr')].find((x) => /^Bulk tank capacity/.test((x.cells[0] || {}).textContent || ''));
      const row = (re) => { const x = [...d.querySelectorAll('table.t tr')].find((y) => re.test((y.cells[0] || {}).textContent || '')); return x ? x.cells[1].textContent.trim() : ''; };
      return { b: tr ? tr.cells[tr.cells.length - 1].textContent.trim() : '', ad: row(/^Autonomy at design load/), side: (document.getElementById('sAutonomy') || {}).textContent || '' };
    });
    const dd = F.autonomy_design_hr.toFixed(1);
    ok(basis && basis.ad === dd + ' hr', `FB7 Tech Spec "Autonomy at design load" "${basis && basis.ad}", want "${dd} hr"`);
    const kw = (v) => Math.round(v).toLocaleString('en-US');
    ok(basis && basis.side.includes(kw(S.site.facility_load_kw) + ' kW') && basis.side.includes(F.autonomy_design_hr.toFixed(0) + ' at design'), `FB7 dc-conventional autonomy row "${basis && basis.side}" does not name its load and the design autonomy`);
    const f2 = await browser.newPage(); const e2 = []; f2.on('pageerror', (e) => e2.push(String(e.message || e)));
    await f2.setRequestInterception(true);
    f2.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await f2.setViewport({ width: 1440, height: 900 });
    await f2.goto(ORIGIN + 'fuel-system.html', { waitUntil: 'networkidle2', timeout: 90000 });
    await f2.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(f2, 'fuel-system'); await new Promise((a) => setTimeout(a, 1500));
    const sub = await f2.evaluate(() => (document.getElementById('kpi-autonomy-sub') || {}).textContent || '');
    ok(sub.includes(dd + ' h at design load'), `FB7 fuel KPI sub-line "${sub}" does not print ${dd} h at design load`);
    ok(e2.length === 0, `FB7 fuel page errors: ${e2.join(' | ')}`);
    ok(basis && /back-solved/i.test(basis.b), `FB4 Tech Spec bulk-tank basis "${basis && basis.b}" does not say back-solved`);
    ok(errs.length === 0, `FB4 page errors: ${errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv fuel basis — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv fuel basis — FB1-FB3, FB5-FB6${process.argv.includes('--browser') ? ' + FB4, FB7 browser' : ''}: tank back-solved to ${F.autonomy_hr} h at ${F.level_pct} %, ${full.toFixed(1)} h full, ${F.autonomy_design_hr} h at design load; no sourced-target claim`);
