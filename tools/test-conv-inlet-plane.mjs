#!/usr/bin/env node
/**
 * PRD-CONV-INLET-PLANE: the white-space temperature is the rack inlet the thermal chain already derives. Row E-H4.
 *
 *   IP1 engine environment.avg_temp_c = cooling.rack_inlet_target_c = CRAH supply + supply-path mixing; a model
 *       rack inlet of 24.0 moves it to 24.0; the registry marks it DERIVED with dep cooling.rack_inlet_target_c
 *   IP2 static: no conv page or manual calls avg_temp_c a site annual average or an ambient; the limits nominal
 *       equals the engine value
 *   IP3 (--browser) dc-conventional kpiTemp / cTemp / sTempAvg show the engine value; datahall's design rack inlet
 *       is the same number; the dew point row prints Magnus(t, RH) to one decimal; 0 page errors
 *
 * Run: node tools/test-conv-inlet-plane.mjs [--browser]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const C = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC;
const S = C.snapshot;
const magnus = (t, rh) => { const a = 17.625, b = 243.04, g = Math.log(rh / 100) + a * t / (b + t); return b * g / (a - g); };

/* IP1 */
const t = S.environment.avg_temp_c, inlet = S.cooling.rack_inlet_target_c;
ok(t === inlet, `IP1 environment.avg_temp_c ${t} != cooling.rack_inlet_target_c ${inlet}`);
ok(Math.abs(S.cooling.crah_supply_air_c + S.cooling.supply_path_mixing_k - t) <= 0.05, `IP1 CRAH supply ${S.cooling.crah_supply_air_c} + mixing ${S.cooling.supply_path_mixing_k} != ${t}`);
const m = JSON.parse(JSON.stringify(C.model)); m.cooling.rack_inlet_target_c = 24.0;
const t24 = C.recompute(m).environment.avg_temp_c;
ok(t24 === 24.0, `IP1 a 24.0 C rack inlet target gives avg_temp_c ${t24}`);
const reg = JSON.parse(readFileSync('data/conv-parameters.json', 'utf8')).parameters;
const p = reg.find((x) => x.id === 'environment.avg_temp_c') || {};
ok(p.kind === 'derived' && (p.deps || []).includes('cooling.rack_inlet_target_c'), `IP1 registry environment.avg_temp_c kind ${p.kind}, deps ${JSON.stringify(p.deps)}; want derived from cooling.rack_inlet_target_c`);

/* IP2 */
const CONV = ['dc-conventional', 'fuel-system', 'fire-system', 'datahall', 'EPMS_Telemetry', 'water-system', 'chiller-plant', 'ict'];
for (const f of [...CONV.map((x) => x + '.html'), ...CONV.map((x) => 'manual/' + x + '.html')]) {
  let src = ''; try { src = readFileSync(f, 'utf8'); } catch { continue; }
  src.split('\n').forEach((l, i) => { if (/avg_temp_c/.test(l) && /annual average|ambient/i.test(l) && !/not an? (ambient|annual)/i.test(l)) fails.push(`IP2 ${f}:${i + 1} calls avg_temp_c an annual average or an ambient`); });
}
const lim = JSON.parse(readFileSync('data/conv-limits.curated.json', 'utf8'));
const L = (lim.rows || []).find((x) => x.id === 'environment.avg_temp_c');
ok(L && L.nominal && L.nominal.value === t, `IP2 limits nominal ${L && L.nominal && L.nominal.value}, engine ${t}`);

/* IP3 */
if (process.argv.includes('--browser')) {
  const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
  const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp); if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); } });
  await new Promise((a) => srv.listen(0, '127.0.0.1', a));
  const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const wait = (ms) => new Promise((a) => setTimeout(a, ms));
  const open = async (page) => {
    const tab = await browser.newPage(); tab.errs = []; tab.on('pageerror', (e) => tab.errs.push(String(e.message || e)));
    await tab.setRequestInterception(true);
    tab.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await tab.setViewport({ width: 1440, height: 900 });
    await tab.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
    await tab.goto(ORIGIN + page, { waitUntil: 'networkidle2', timeout: 90000 });
    await tab.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await wait(800); await enterAuthorizedAuditState(tab, page.replace('.html', '')); await wait(1500);
    return tab;
  };
  try {
    const d = await open('dc-conventional.html');
    const r = await d.evaluate(() => { const g = (id) => ((document.getElementById(id) || {}).textContent || '').trim(); return { kpi: g('kpiTemp'), c: g('cTemp'), s: g('sTempAvg'), dew: g('sDewPt') }; });
    const want = t.toFixed(1);
    ok(r.kpi === want && r.c === want + '°C' && r.s === want + '°C', `IP3 dc-conventional temperature reads ${r.kpi} / ${r.c} / ${r.s}, engine ${want}`);
    const dewWant = (Math.round(magnus(t, S.environment.avg_rh_pct) * 10) / 10).toFixed(1) + '°C';
    ok(r.dew === dewWant, `IP3 dew point row "${r.dew}", want "${dewWant}" at ${want} C / ${S.environment.avg_rh_pct} %`);
    const h = await open('datahall.html');
    const di = await h.evaluate(() => { const st = window.CONV_CALC && window.CONV_CALC.snapshot; return st ? st.cooling.rack_inlet_target_c : null; });
    ok(di === t, `IP3 datahall design rack inlet ${di}, dc-conventional temperature ${t}`);
    for (const [k, tab] of [['dc-conventional', d], ['datahall', h]]) ok(tab.errs.length === 0, `IP3 ${k} page errors: ${tab.errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv inlet plane — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv inlet plane — IP1-IP2${process.argv.includes('--browser') ? ' + IP3 browser' : ''}: white-space temperature ${t} C = rack inlet target`);
