#!/usr/bin/env node
/**
 * PRD-CONV-ENV-ENVELOPE: the hall air is classed against the ASHRAE A1 envelope it names. Audit row C-A13.
 *
 *   EV1 engine environment.avg_dew_point_c = Magnus(avg_temp_c, avg_rh_pct) within 0.05 K; registry deps
 *   EV2 environment.envelope_class: nominal 'recommended'; RH 70 'allowable'; RH 85 'outside'; T 30 / RH 40 'allowable' (T 30 / RH 48 is dew point 17.8 C: 'outside');
 *       T 14 'outside'; T 27 / RH 60 (dew point 18.6 C) 'outside'
 *   EV3 static: the dc-conventional alarm summary reads envelope_class; no 20-80 % RH band, no "20-80" RH called
 *       recommended on a conv page
 *   EV4 static: no conv page labels environment.avg_rh_pct "outdoor"; neither the engine nor a conv manual calls
 *       40-60 % RH the ASHRAE recommended band
 *   EV5 (--browser) the engine served with RH 57 (allowable at 25.4 C) -> alarm summary warnings = nominal + 1; RH 85 -> critical = nominal
 *       + 1; the right panel prints the engine dew point; the RH callout reads "RH (hall)"; 0 page errors
 *
 * Source: ASHRAE TC 9.9, Thermal Guidelines for Data Processing Environments, 5th ed. (2021), Class A1.
 * Run: node tools/test-conv-env-envelope.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const C = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC;
const E = C.snapshot.environment;
const magnus = (t, rh) => { const a = 17.625, b = 243.04, g = Math.log(rh / 100) + a * t / (b + t); return b * g / (a - g); };

/* EV1 */
ok(Number.isFinite(E.avg_dew_point_c), 'EV1 engine environment.avg_dew_point_c missing');
const td = magnus(E.avg_temp_c, E.avg_rh_pct);
ok(Math.abs(E.avg_dew_point_c - td) <= 0.05, `EV1 dew point ${E.avg_dew_point_c} != Magnus(${E.avg_temp_c}, ${E.avg_rh_pct}) ${td.toFixed(2)}`);
const reg = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
const dp = reg.find((p) => p.id === 'environment.avg_dew_point_c') || {};
ok(['environment.avg_temp_c', 'environment.avg_rh_pct'].every((d) => (dp.deps || []).includes(d)), `EV1 registry environment.avg_dew_point_c deps ${JSON.stringify(dp.deps)}`);
ok(reg.some((p) => p.id === 'environment.envelope_class'), 'EV1 registry has no environment.envelope_class');

/* EV2 */
ok(E.envelope_class === 'recommended', `EV2 nominal envelope_class ${E.envelope_class} (${E.avg_temp_c} C, ${E.avg_rh_pct} %, dew point ${td.toFixed(1)} C is recommended)`);
for (const [t, rh, want] of [[22.4, 70, 'allowable'], [22.4, 85, 'outside'], [30, 40, 'allowable'], [30, 48, 'outside'], [14, 48, 'outside'], [27, 60, 'outside'], [22.4, 7, 'outside']]) {
  /* engine 2.15.0: the hall air temperature is the cold aisle = the rack inlet target (PRD-CONV-INLET-PLANE) */
  const m = JSON.parse(JSON.stringify(C.model)); m.cooling.rack_inlet_target_c = t; m.environment.avg_rh_pct = rh;
  const got = C.recompute(m).environment.envelope_class;
  ok(got === want, `EV2 ${t} C / ${rh} % (dew point ${magnus(t, rh).toFixed(1)} C) classed ${got}, want ${want}`);
}

/* EV3 / EV4 static */
const CONV = ['dc-conventional', 'fuel-system', 'fire-system', 'datahall', 'EPMS_Telemetry', 'water-system', 'chiller-plant', 'ict'];
const dcc = readFileSync('dc-conventional.html', 'utf8');
const strip = (dcc.match(/function paintAlarmStrip[\s\S]*?\n}\n/) || [''])[0];
ok(/envelope_class/.test(strip), 'EV3 dc-conventional paintAlarmStrip does not read environment.envelope_class');
ok(!/rh\s*>\s*80\s*\|\|\s*rh\s*<\s*20/.test(strip), 'EV3 dc-conventional paintAlarmStrip still warns on its own 20-80 % RH band');
for (const p of CONV) {
  const src = readFileSync(p + '.html', 'utf8');
  src.split('\n').forEach((l, i) => {
    if (/recommended/i.test(l) && /20\s*(?:-|–|to)\s*80\s*%/.test(l)) fails.push(`EV3 ${p}.html:${i + 1} calls a 20-80 % RH band "recommended"`);
    if (/avg_rh_pct/.test(l) && /outdoor/i.test(l)) fails.push(`EV4 ${p}.html:${i + 1} labels the hall RH (environment.avg_rh_pct) "outdoor"`);
  });
  // a callout label sits on the line before its value
  const lines = src.split('\n');
  lines.forEach((l, i) => { if (/avg_rh_pct/.test(l) && i > 0 && /RH \(outdoor\)/i.test(lines[i - 1])) fails.push(`EV4 ${p}.html:${i} RH callout labelled "outdoor"`); });
}
const eng = readFileSync('js/conv-engine.js', 'utf8');
for (const [f, src] of [['js/conv-engine.js', eng], ...CONV.map((p) => { try { return ['manual/' + p + '.html', readFileSync('manual/' + p + '.html', 'utf8')]; } catch { return [p, '']; } })]) {
  src.split('\n').forEach((l, i) => { if (/40\s*(?:-|–|to)\s*60\s*%?\s*(?:RH\s*)?band/i.test(l) && /recommended|midpoint/i.test(l) && !/replaced|not presented/i.test(l)) fails.push(`EV4 ${f}:${i + 1} calls 40-60 % RH the ASHRAE recommended band`); });
}

/* EV5 browser */
if (process.argv.includes('--browser')) {
  const { createServer } = await import('node:http');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  let plantRh = null;
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const full = resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      let body = readFileSync(full);
      if (plantRh !== null && p === '/js/conv-engine.js') body = Buffer.from(body.toString('utf8').replace(/avg_rh_pct:\s*48\b/, 'avg_rh_pct: ' + plantRh));
      res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((a) => server.listen(0, '127.0.0.1', a));
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const read = async (rh) => {
    plantRh = rh;
    const ctx = await browser.createBrowserContext();
    const tab = await ctx.newPage(); const errs = [];
    tab.on('pageerror', (e) => errs.push(String(e.message || e)));
    await tab.setViewport({ width: 1440, height: 900 });
    await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) {} });
    await tab.goto(`http://127.0.0.1:${server.address().port}/dc-conventional.html`, { waitUntil: 'load', timeout: 120000 });
    await new Promise((a) => setTimeout(a, 2500));
    const r = await tab.evaluate(() => {
      const n = (id) => Number((document.getElementById(id) || {}).textContent);
      const cr = document.getElementById('cRh');
      const lab = cr && cr.parentElement.querySelector('.callout-label');
      return { dew: parseFloat((document.getElementById('sDewPt') || {}).textContent), dewText: ((document.getElementById('sDewPt') || {}).textContent || '').trim(), crit: n('as-crit'), warn: n('as-warn'), rh: window.CONV_CALC && window.CONV_CALC.snapshot.environment.avg_rh_pct, label: lab ? lab.textContent.trim() : null };
    });
    await ctx.close();
    return { ...r, errs };
  };
  try {
    const n0 = await read(null), n70 = await read(57), n85 = await read(85);
    ok(n70.rh === 57 && n85.rh === 85, `EV5 plant did not take (RH ${n70.rh} / ${n85.rh})`);
    ok(n70.warn === n0.warn + 1 && n70.crit === n0.crit, `EV5 RH 57 (allowable at the 25.4 C cold aisle, dew point 16.3 C): warn ${n0.warn} -> ${n70.warn}, crit ${n0.crit} -> ${n70.crit}; want warn +1`);
    ok(n85.crit === n0.crit + 1, `EV5 RH 85 (outside A1): crit ${n0.crit} -> ${n85.crit}; want +1`);
    ok(Math.abs(n0.dew - E.avg_dew_point_c) <= 0.051, `EV5 dew point row reads ${n0.dew}, engine ${E.avg_dew_point_c}`);
    // the printed one-decimal value is the correctly rounded Magnus value (10.8525 -> "10.9"), not a double rounding
    const want = (Math.round(td * 10) / 10).toFixed(1) + '°C';
    ok(n0.dewText === want, `EV5 dew point row prints "${n0.dewText}", want "${want}" (Magnus ${td.toFixed(4)} C)`);
    ok(n0.label === 'RH (hall)', `EV5 RH callout label "${n0.label}", want "RH (hall)"`);
    for (const [k, v] of [['nominal', n0], ['RH 57', n70], ['RH 85', n85]]) ok(v.errs.length === 0, `EV5 ${k} page errors: ${v.errs.join(' | ')}`);
  } finally { await browser.close(); server.close(); }
}

if (fails.length) { console.log(`FAIL conv env envelope — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv env envelope — EV1-EV4${process.argv.includes('--browser') ? ' + EV5 browser' : ''}: ${E.avg_temp_c} C / ${E.avg_rh_pct} % -> dew point ${E.avg_dew_point_c} C, ${E.envelope_class}`);
