#!/usr/bin/env node
/**
 * PRD-CONV-CHILLER-FLOW-COP: each chiller's loop flow carries its own duty; a COP says what it divides.
 * Audit rows E-M2, E-M3 (standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md).
 *
 *   CF1 loop design flow x cp x CHW dT = one chiller's duty (the page loops on the duty flow, not the IT-only share)
 *   CF2 page loop design flow = chiller_unit_chw_flow_lps = chw_primary_pump_flow_lps (one machine, one flow)
 *   CF3 engine: chiller_cop x chiller input = duty; plant_cop x mech_plant_input_kw = duty; kW/RT pair the same
 *       inputs; plant_cop < chiller_cop (the plant also runs pumps and tower fans)
 *   CF4 page (--browser): the efficiency card prints "Chiller COP" = chiller_cop and "Plant COP" = plant_cop, the
 *       two input rows = chiller_input_kw_e and mech_plant_input_kw; no row labelled "Plant" prints a chiller-only
 *       figure. The unit control panel's COP binds to chiller_cop.
 *   CF5 perturbation: more pump head lowers plant_cop and leaves chiller_cop
 *
 * Run: node tools/test-conv-chiller-flow-cop.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const C = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC;
const K = C.snapshot.cooling;
const CP = K.water_cp_kj_per_kg_k || 4.186;

/* CF1 / CF2 static: the page's loop design flow is the duty flow */
const page = readFileSync('chiller-plant.html', 'utf8');
const loopDecl = (page.match(/const LOOP_FLOW_DESIGN\s*=[^;]+;/) || [''])[0];
ok(/chiller_unit_chw_flow_lps|CHW\.unitFlow\b/.test(loopDecl) && /unitFlow:\s*s\.cooling\.chiller_unit_chw_flow_lps/.test(page), `CF2 chiller-plant.html LOOP_FLOW_DESIGN does not read the unit duty flow: ${loopDecl.replace(/\s+/g, ' ').slice(0, 160)}`);
ok(!/flowPerMachine|flow_per_machine_lps/.test(loopDecl), 'CF2 chiller-plant.html LOOP_FLOW_DESIGN still reads the IT-only per-machine share');
ok(near(K.chiller_unit_chw_flow_lps * CP * K.chw_delta_t, K.chiller_unit_duty_kw_th, K.chiller_unit_duty_kw_th * 0.005),
  `CF1 engine unit flow ${K.chiller_unit_chw_flow_lps} L/s x ${CP} x ${K.chw_delta_t} K != unit duty ${K.chiller_unit_duty_kw_th} kW`);
ok(K.chw_primary_pump_flow_lps === K.chiller_unit_chw_flow_lps, `CF2 primary pump ${K.chw_primary_pump_flow_lps} != unit flow ${K.chiller_unit_chw_flow_lps}`);

/* CF3 engine identities */
const duty = K.heat_rejection_kw, RT = duty / 3.517;
ok(Number.isFinite(K.chiller_cop), 'CF3 engine cooling.chiller_cop missing');
ok(near(K.chiller_cop * K.chiller_input_kw_e, duty, duty * 0.005), `CF3 chiller_cop ${K.chiller_cop} x chiller input ${K.chiller_input_kw_e} != duty ${duty}`);
ok(near(K.plant_cop * K.mech_plant_input_kw, duty, duty * 0.005), `CF3 plant_cop ${K.plant_cop} x plant input ${K.mech_plant_input_kw} != duty ${duty} (plant_cop divides the compressors only)`);
ok(near(K.chiller_kw_per_rt, K.chiller_input_kw_e / RT, 0.006), `CF3 chiller_kw_per_rt ${K.chiller_kw_per_rt} != chiller input / RT ${(K.chiller_input_kw_e / RT).toFixed(3)}`);
ok(near(K.plant_kw_per_rt, K.mech_plant_input_kw / RT, 0.006), `CF3 plant_kw_per_rt ${K.plant_kw_per_rt} != plant input / RT ${(K.mech_plant_input_kw / RT).toFixed(3)}`);
ok(K.plant_cop < K.chiller_cop, `CF3 plant COP ${K.plant_cop} is not below chiller COP ${K.chiller_cop}`);
const reg = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
const pc = reg.find((p) => p.id === 'cooling.plant_cop') || {};
ok((pc.deps || []).includes('cooling.mech_plant_input_kw'), `CF3 registry cooling.plant_cop deps ${JSON.stringify(pc.deps)} do not include mech_plant_input_kw`);
ok(reg.some((p) => p.id === 'cooling.chiller_cop'), 'CF3 registry has no cooling.chiller_cop');
const cf = reg.find((p) => p.id === 'cooling.chiller_carnot_fraction') || {};
ok(!(cf.deps || []).includes('cooling.plant_cop'), 'CF3 registry Carnot fraction still divides the PLANT COP (it is a cycle figure: chiller_cop)');

/* CF4 static: the unit control panel binds the chiller COP */
const internals = readFileSync('js/conv/internals/chiller.js', 'utf8');
ok(!/basis:\s*B\s*\+\s*'plant_cop'/.test(internals), 'CF4 js/conv/internals/chiller.js binds the unit COP to plant_cop');

/* CF5 perturbation */
{
  const m = JSON.parse(JSON.stringify(C.model)); m.cooling.cdw_head_m = m.cooling.cdw_head_m * 1.5;
  const a = C.recompute(m).cooling, b = C.recompute(C.model).cooling;
  ok(a.plant_cop < b.plant_cop, `CF5 more pump head did not lower plant_cop (${b.plant_cop} -> ${a.plant_cop})`);
  ok(a.chiller_cop === b.chiller_cop, `CF5 more pump head moved chiller_cop (${b.chiller_cop} -> ${a.chiller_cop})`);
}

/* CF1/CF2/CF4 browser */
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
  try {
    const tab = await browser.newPage(); const errs = [];
    tab.on('pageerror', (e) => errs.push(String(e.message || e)));
    await tab.setViewport({ width: 1440, height: 900 });
    await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) {} });
    await tab.goto(`http://127.0.0.1:${server.address().port}/chiller-plant.html`, { waitUntil: 'load', timeout: 120000 });
    await new Promise((a) => setTimeout(a, 3000));
    const r = await tab.evaluate(() => {
      const rows = {};
      document.querySelectorAll('[data-point^="chiller-plant.CHW."]').forEach((el) => {
        const row = el.closest('.sp-row, .row, tr, div');
        const label = row && row.firstElementChild ? row.firstElementChild.textContent.trim() : '';
        rows[el.getAttribute('data-point')] = { text: el.textContent.trim(), label };
      });
      // eslint-disable-next-line no-undef
      return { loop: typeof LOOP_FLOW_DESIGN === 'undefined' ? null : LOOP_FLOW_DESIGN, rows };
    });
    ok(near(r.loop, K.chiller_unit_chw_flow_lps, 0.051), `CF2 page LOOP_FLOW_DESIGN ${r.loop} L/s != unit duty flow ${K.chiller_unit_chw_flow_lps}`);
    ok(near(r.loop * CP * K.chw_delta_t, K.chiller_unit_duty_kw_th, K.chiller_unit_duty_kw_th * 0.005),
      `CF1 page loop ${r.loop} L/s at ${K.chw_delta_t} K carries ${(r.loop * CP * K.chw_delta_t).toFixed(1)} kW; one chiller's duty is ${K.chiller_unit_duty_kw_th} kW`);
    const num = (id) => { const t = (r.rows[id] || {}).text || ''; return Number(t.replace(/,/g, '').match(/-?[\d.]+/)?.[0]); };
    const lab = (id) => (r.rows[id] || {}).label || '';
    ok(near(num('chiller-plant.CHW.chiller_cop'), K.chiller_cop, 0.006), `CF4 Chiller COP row reads ${num('chiller-plant.CHW.chiller_cop')}, engine ${K.chiller_cop}`);
    ok(near(num('chiller-plant.CHW.plant_cop'), K.plant_cop, 0.006), `CF4 Plant COP row reads ${num('chiller-plant.CHW.plant_cop')}, engine ${K.plant_cop}`);
    ok(near(num('chiller-plant.CHW.plant_kw_per_rt'), K.plant_kw_per_rt, 0.006), `CF4 Plant kW/RT row reads ${num('chiller-plant.CHW.plant_kw_per_rt')}, engine ${K.plant_kw_per_rt}`);
    ok(near(num('chiller-plant.CHW.plant_input_kw'), Math.round(K.mech_plant_input_kw), 1), `CF4 Plant input row reads ${num('chiller-plant.CHW.plant_input_kw')}, engine ${K.mech_plant_input_kw}`);
    ok(near(num('chiller-plant.CHW.input_kw'), Math.round(K.chiller_input_kw_e), 1), `CF4 Chiller input row reads ${num('chiller-plant.CHW.input_kw')}, engine ${K.chiller_input_kw_e}`);
    for (const [id, v] of Object.entries(r.rows)) {
      const n = Number((v.text || '').replace(/,/g, '').match(/-?[\d.]+/)?.[0]);
      if (/plant/i.test(v.label) && (near(n, K.chiller_cop, 0.006) || near(n, Math.round(K.chiller_input_kw_e), 1) || near(n, K.chiller_kw_per_rt, 0.004)))
        fails.push(`CF4 row "${v.label}" (${id}) prints the chiller-only figure ${v.text}`);
    }
    ok(errs.length === 0, `CF4 chiller-plant.html page errors: ${errs.join(' | ')}`);
    await tab.close();
  } finally { await browser.close(); server.close(); }
}

if (fails.length) { console.log(`FAIL conv chiller flow + COP — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv chiller flow + COP — CF1-CF5${process.argv.includes('--browser') ? ' + browser' : ''}: loop ${K.chiller_unit_chw_flow_lps} L/s x ${CP} x ${K.chw_delta_t} K = ${K.chiller_unit_duty_kw_th} kW; chiller COP ${K.chiller_cop} (${K.chiller_kw_per_rt} kW/RT), plant COP ${K.plant_cop} (${K.plant_kw_per_rt} kW/RT)`);
