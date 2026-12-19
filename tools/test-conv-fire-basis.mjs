#!/usr/bin/env node
/**
 * PRD-CONV-FIRE-BASIS — the conventional fire pumps, pressures and agent hold together.
 * Audit rows E-H5, E-M6, E-M7, E-M8, C-A6 (standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md).
 *
 *   FB1 pressure: churn + suction and the header at rest stay within the 12.1 bar (175 psi) component rating;
 *       the registry jockey stop = churn + suction (NFPA 20 A.14.2.6); limits hi_warn = the rating
 *   FB2 motor: each motor >= the shaft power it must carry (rated AND the 150 % overload point), an IEC size;
 *       shaft power recomputed here from rho g Q H / eta, not trusted from the engine
 *   FB3 jockey: flow below one K80 sprinkler at its 0.5 bar minimum (a larger jockey masks an open head)
 *   FB4 reserve: sized on demand x duration; demand <= rated pump flow; time at rated pump flow reported
 *   FB5 page source: no pump-spec literals, no authored controller state, one agent (pre-action + N2 supervision)
 *   FB6 browser (--browser): the cards and the gauge show the engine values at 390 and 1440, 0 page errors
 *
 * Run: node tools/test-conv-fire-basis.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

delete require.cache[resolve(ROOT, 'js/conv-engine.js')];
const { CONV_CALC } = require(resolve(ROOT, 'js/conv-engine.js'));
const F = CONV_CALC.snapshot.fire || {};
const RHO = 1000, G = 9.81, BAR = 1e5;
const IEC = [0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250];

/* FB1 pressure */
const cp = JSON.parse(readFileSync('data/control-points.curated.json', 'utf8')).convPageSetpoints;
const sp = (id) => (cp.find((r) => r.id === id) || {}).value;
const lim = JSON.parse(readFileSync('data/conv-limits.curated.json', 'utf8'));
const limRow = (lim.limits || lim.points || lim.rows || Object.values(lim).find(Array.isArray) || []).find((r) => r.id === 'fire.static_pressure_bar') || {};
ok(Number.isFinite(F.component_rating_bar), 'FB1 engine fire.component_rating_bar missing');
ok(F.max_system_pressure_bar <= F.component_rating_bar, `FB1 churn + suction ${F.max_system_pressure_bar} bar > component rating ${F.component_rating_bar} bar`);
ok(F.static_pressure_bar <= F.component_rating_bar, `FB1 header at rest ${F.static_pressure_bar} bar > component rating ${F.component_rating_bar}`);
ok(near(F.max_system_pressure_bar, F.pump_churn_bar + F.suction_static_bar, 0.051), `FB1 max system pressure ${F.max_system_pressure_bar} != churn ${F.pump_churn_bar} + suction ${F.suction_static_bar}`);
ok(near(sp('conv.fire-system.jockey_off'), F.max_system_pressure_bar, 0.051), `FB1 registry jockey stop ${sp('conv.fire-system.jockey_off')} != churn + suction ${F.max_system_pressure_bar} (NFPA 20 A.14.2.6)`);
ok(limRow.hi_warn === F.component_rating_bar, `FB1 limits fire.static_pressure_bar hi_warn ${limRow.hi_warn} != component rating ${F.component_rating_bar}`);
ok(limRow.nominal && near(limRow.nominal.value, F.static_pressure_bar, 0.001), `FB1 limits nominal ${limRow.nominal && limRow.nominal.value} != engine static ${F.static_pressure_bar}`);

/* FB2 motor: recompute */
const qr = F.pump_rated_flow_m3h / 3600, hr = F.pump_rated_pressure_bar * BAR / (RHO * G);
const shaftRated = RHO * G * qr * hr / F.pump_efficiency_rated / 1000;
const shaftOver = RHO * G * qr * F.pump_overload_flow_ratio * hr * F.pump_overload_head_ratio / F.pump_efficiency_overload / 1000;
ok(near(F.pump_rated_head_m, hr, 0.06), `FB2 rated head ${F.pump_rated_head_m} m != ${hr.toFixed(2)} m`);
ok(near(F.pump_shaft_kw_rated, shaftRated, shaftRated * 0.005), `FB2 rated shaft ${F.pump_shaft_kw_rated} kW != ${shaftRated.toFixed(2)} kW`);
ok(near(F.pump_shaft_kw_overload, shaftOver, shaftOver * 0.005), `FB2 overload shaft ${F.pump_shaft_kw_overload} kW != ${shaftOver.toFixed(2)} kW`);
ok(F.pump_motor_kw >= Math.max(shaftRated, shaftOver), `FB2 motor ${F.pump_motor_kw} kW < shaft ${Math.max(shaftRated, shaftOver).toFixed(1)} kW`);
ok(IEC.includes(F.pump_motor_kw), `FB2 motor ${F.pump_motor_kw} kW is not an IEC size`);
ok(IEC.indexOf(F.pump_motor_kw) === IEC.findIndex((s) => s >= Math.max(shaftRated, shaftOver)), `FB2 motor ${F.pump_motor_kw} kW is not the smallest IEC size that carries the shaft`);
const jq = F.jockey_rated_flow_m3h / 3600, jh = (F.max_system_pressure_bar - F.suction_static_bar) * BAR / (RHO * G);
const jShaft = RHO * G * jq * jh / F.jockey_efficiency / 1000;
ok(near(F.jockey_head_m, jh, 0.06), `FB2 jockey head ${F.jockey_head_m} m != ${jh.toFixed(2)} m`);
ok(near(F.jockey_shaft_kw, jShaft, jShaft * 0.005 + 0.01), `FB2 jockey shaft ${F.jockey_shaft_kw} kW != ${jShaft.toFixed(2)} kW`);
ok(F.jockey_motor_kw >= jShaft && IEC.includes(F.jockey_motor_kw), `FB2 jockey motor ${F.jockey_motor_kw} kW < shaft ${jShaft.toFixed(2)} kW or not IEC`);

/* FB3 jockey below one sprinkler */
const oneHeadLpm = 80 * Math.sqrt(0.5);
ok(F.jockey_rated_flow_m3h * 1000 / 60 < oneHeadLpm, `FB3 jockey ${F.jockey_rated_flow_m3h} m³/h = ${(F.jockey_rated_flow_m3h * 1000 / 60).toFixed(0)} L/min >= one K80 head ${oneHeadLpm.toFixed(1)} L/min`);

/* FB4 reserve */
ok(F.pump_demand_lpm <= F.pump_rated_flow_m3h * 1000 / 60, `FB4 demand ${F.pump_demand_lpm} L/min > rated pump flow`);
ok(near(F.required_capacity_m3, F.pump_demand_lpm * F.required_duration_min / 1000, 0.06), 'FB4 required capacity is not demand x duration');
ok(near(F.duration_at_pump_rated_min, F.stored_m3 * 1000 / (F.pump_rated_flow_m3h * 1000 / 60), 0.06), `FB4 duration at rated pump flow ${F.duration_at_pump_rated_min} min != stored / rated`);

/* FB5 page source */
const html = readFileSync('fire-system.html', 'utf8');
const banned = ['227 m³/h', '75 kW', '5.5 kW', '18 m³/h', '@ 120 m', '@ 140 m', '227.0', '18.0 :', 'fuel 88', 'Fuel level', "authorityState('88%')", "['Battery charger', authorityState('OK')]", 'battery charger OK', 'Last test', 'FM-200', 'Inert Gas Generator', 'Release circuit', 'Hold time', 'Inert gas /'];
for (const b of banned) ok(!html.includes(b), `FB5 fire-system.html still contains "${b}"`);

/* FB6 browser */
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
    for (const w of [390, 1440]) {
      const tab = await browser.newPage();
      const errs = [];
      tab.on('pageerror', (e) => errs.push(String(e.message || e)));
      await tab.setViewport({ width: w, height: 900, isMobile: w < 800, hasTouch: w < 800 });
      await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) {} });
      await tab.goto(`http://127.0.0.1:${server.address().port}/fire-system.html`, { waitUntil: 'load', timeout: 120000 });
      await new Promise((a) => setTimeout(a, 1500));
      const r = await tab.evaluate(() => ({ cards: (document.getElementById('pump-cards') || {}).textContent || '', press: (document.getElementById('as-press') || {}).textContent || '' }));
      ok(r.cards.includes(`${F.pump_motor_kw} kW`) && r.cards.includes(`${F.pump_rated_flow_m3h.toFixed(0)} m³/h`), `FB6 ${w}: FP-01 card lacks ${F.pump_motor_kw} kW / ${F.pump_rated_flow_m3h.toFixed(0)} m³/h: "${r.cards.slice(0, 200)}"`);
      ok(r.cards.includes(`${F.jockey_motor_kw} kW`) && r.cards.includes(`${F.jockey_rated_flow_m3h} m³/h`), `FB6 ${w}: JP-01 card lacks ${F.jockey_motor_kw} kW / ${F.jockey_rated_flow_m3h} m³/h`);
      ok(!/88\s*%/.test(r.cards), `FB6 ${w}: a card still shows 88 %`);
      ok(r.press.trim() === `${F.static_pressure_bar.toFixed(1)} bar`, `FB6 ${w}: header gauge reads "${r.press}", expected ${F.static_pressure_bar.toFixed(1)} bar`);
      ok(errs.length === 0, `FB6 ${w}: page errors: ${errs.join(' | ')}`);
      await tab.close();
    }
  } finally { await browser.close(); server.close(); }
}

if (fails.length) { console.log(`FAIL conv fire basis — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv fire basis — FB1-FB5${process.argv.includes('--browser') ? ' + FB6' : ''}: header ${F.static_pressure_bar} bar <= ${F.component_rating_bar}; FP ${F.pump_rated_flow_m3h} m³/h @ ${F.pump_rated_head_m} m on ${F.pump_motor_kw} kW (shaft ${F.pump_shaft_kw_overload} kW at 150 %); JP ${F.jockey_rated_flow_m3h} m³/h on ${F.jockey_motor_kw} kW`);
