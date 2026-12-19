#!/usr/bin/env node
/**
 * PRD-CONV-WATER-BALANCE — the tower's water follows its heat; the Tech Spec prints the engine's UPS modules.
 * Audit rows E-H1, E-H6 (standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md).
 *
 *   WB1 heat: evaporation x h_fg = tower rejection x latent fraction (recomputed here, not trusted)
 *   WB2 balance: make-up = evaporation + blowdown + drift; blowdown = E / (C - 1); drift = circulating flow x fraction,
 *       circulating flow recomputed from the rejection and the CDW range
 *   WB3 WUE = make-up x 60 / IT; WUE is DERIVED in the parameter registry (not an authored constant)
 *   WB4 perturbation: more rejection -> more WUE; more cycles -> less blowdown; WUE ignores an authored WUE input
 *   WB5 pages (--browser): dc-conventional and water-system print the engine WUE, all the same number
 *   WB6 Tech Spec: the UPS module count row reads the engine (no literal "2 (A + B feed)")
 *
 * Run: node tools/test-conv-water-balance.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const load = () => { delete require.cache[resolve(ROOT, 'js/conv-engine.js')]; return require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC; };

const C = load();
const s = C.snapshot, W = s.water || {}, K = s.cooling || {};
const CP = 4.186;   // kJ/kg K, water

/* WB1 heat */
ok(Number.isFinite(W.latent_fraction) && Number.isFinite(W.h_fg_kj_per_kg), 'WB1 engine water.latent_fraction / h_fg_kj_per_kg missing');
const evap = K.tower_rejection_kw_th * W.latent_fraction / W.h_fg_kj_per_kg * 60;   // kg/s -> L/min (1 kg = 1 L)
ok(near(W.evaporation_lpm, evap, evap * 0.005), `WB1 evaporation ${W.evaporation_lpm} L/min carries ${(W.evaporation_lpm / 60 * (W.h_fg_kj_per_kg || 2430) / 1000).toFixed(1)} MW; the towers reject ${(K.tower_rejection_kw_th / 1000).toFixed(1)} MW x ${W.latent_fraction} latent = ${evap.toFixed(1)} L/min`);

/* WB2 balance */
const circ = K.tower_rejection_kw_th / (CP * K.cdw_range_k) * 60;   // L/min
ok(near(W.circulating_lpm, circ, circ * 0.005), `WB2 circulating flow ${W.circulating_lpm} L/min != rejection / (cp x range) = ${circ.toFixed(0)}`);
ok(near(W.drift_lpm, circ * W.tower_drift_fraction, 0.05), `WB2 drift ${W.drift_lpm} L/min != circulating x ${W.tower_drift_fraction}`);
ok(W.tower_drift_fraction <= 0.0005, `WB2 drift fraction ${W.tower_drift_fraction} is not a fraction of circulating flow (CTI: 0.0005-0.005 %)`);
ok(near(W.blowdown_lpm, W.evaporation_lpm / (W.tower_cycles_of_concentration - 1), 0.15), `WB2 blowdown ${W.blowdown_lpm} != E / (C - 1)`);
ok(near(W.flow_lpm_for_wue, W.evaporation_lpm + W.blowdown_lpm + W.drift_lpm, 0.2), `WB2 make-up ${W.flow_lpm_for_wue} != E + B + D`);

/* WB3 WUE */
ok(near(s.environment.wue_l_per_kwh, W.flow_lpm_for_wue * 60 / s.site.it_load_kw, 0.006), `WB3 WUE ${s.environment.wue_l_per_kwh} != make-up x 60 / IT = ${(W.flow_lpm_for_wue * 60 / s.site.it_load_kw).toFixed(3)}`);
ok(W.wue_l_per_kwh === s.environment.wue_l_per_kwh, 'WB3 water.wue_l_per_kwh differs from environment.wue_l_per_kwh');
const reg = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
const wueReg = reg.find((p) => p.id === 'environment.wue_l_per_kwh') || {};
ok(/DERIVED/i.test(wueReg.evidenceClass || ''), `WB3 registry environment.wue_l_per_kwh is ${wueReg.evidenceClass}, not DERIVED`);

/* WB4 perturbation: recompute on a copy of the model */
{
  const base = C.recompute(C.model);
  const m1 = JSON.parse(JSON.stringify(C.model)); m1.environment.wue_l_per_kwh = 9.99;
  ok(C.recompute(m1).environment.wue_l_per_kwh === base.environment.wue_l_per_kwh, `WB4 an authored WUE input still moves the result (${base.environment.wue_l_per_kwh} -> ${C.recompute(m1).environment.wue_l_per_kwh})`);
  const m2 = JSON.parse(JSON.stringify(C.model)); m2.water.tower_cycles_of_concentration = 6;
  ok(C.recompute(m2).water.blowdown_lpm < base.water.blowdown_lpm, `WB4 more cycles did not lower the blowdown (${base.water.blowdown_lpm} -> ${C.recompute(m2).water.blowdown_lpm})`);
  const m3 = JSON.parse(JSON.stringify(C.model)); m3.cooling.cdw_range_k = m3.cooling.cdw_range_k * 1.2;
  const r3 = C.recompute(m3);
  ok(near(r3.water.evaporation_lpm, base.water.evaporation_lpm * r3.cooling.tower_rejection_kw_th / base.cooling.tower_rejection_kw_th, 0.2), 'WB4 evaporation does not follow the tower rejection');
}

/* WB6 Tech Spec */
const dc = readFileSync('dc-conventional.html', 'utf8');
ok(!dc.includes("'2 (A + B feed)'"), 'WB6 dc-conventional.html Tech Spec still prints the literal "2 (A + B feed)" for the UPS module count');
/* a Tech Spec row that cites an engine key prints the engine's number, never a typed one */
const typed = dc.match(/\['[^']+','[0-9][^']*','(MODEL|snapshot)\.[\w.]+'\]/g) || [];
ok(typed.length === 0, `WB6 Tech Spec rows type a literal beside an engine key: ${typed.join(' | ')}`);
ok(!/waterFlowLpm\s*\*\s*0\./.test(dc), 'WB6 Tech Spec still splits the make-up by its own factors (waterFlowLpm*0.xx)');
ok(!/wue\s*\+\s*0\.034/.test(dc), 'WB6 Tech Spec still adds a typed 0.034 to WUE');
ok(near(W.wue_all_treated_l_per_kwh, W.total_treated_lpm * 60 / s.site.it_load_kw, 0.006), 'WB3 all-treated WUE != total treated x 60 / IT');

/* WB5 browser */
if (process.argv.includes('--browser')) {
  const { createServer } = await import('node:http');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const full = resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream' }).end(readFileSync(full)); } catch { res.writeHead(404).end(); }
  });
  await new Promise((a) => server.listen(0, '127.0.0.1', a));
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const want = s.environment.wue_l_per_kwh.toFixed(2);
  try {
    for (const [page, ids] of [['dc-conventional.html', ['kpiWue', 'sWue']], ['water-system.html', ['kWue', 'status-wue']]]) {
      const tab = await browser.newPage(); const errs = [];
      tab.on('pageerror', (e) => errs.push(String(e.message || e)));
      await tab.setViewport({ width: 1440, height: 900 });
      await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) {} });
      await tab.goto(`http://127.0.0.1:${server.address().port}/${page}`, { waitUntil: 'load', timeout: 120000 });
      await new Promise((a) => setTimeout(a, 2500));
      const r = await tab.evaluate((list) => list.map((id) => [id, (document.getElementById(id) || {}).textContent || '']), ids);
      for (const [id, t] of r) ok(t.trim().startsWith(want), `WB5 ${page} #${id} reads "${t.trim()}", engine WUE ${want}`);
      ok(errs.length === 0, `WB5 ${page}: page errors ${errs.join(' | ')}`);
      await tab.close();
    }
  } finally { await browser.close(); server.close(); }
}

if (fails.length) { console.log(`FAIL conv water balance — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv water balance — WB1-WB4, WB6${process.argv.includes('--browser') ? ' + WB5' : ''}: rejection ${K.tower_rejection_kw_th} kW -> evaporation ${W.evaporation_lpm}, blowdown ${W.blowdown_lpm}, drift ${W.drift_lpm}, make-up ${W.flow_lpm_for_wue} L/min; WUE ${s.environment.wue_l_per_kwh} L/kWh`);
