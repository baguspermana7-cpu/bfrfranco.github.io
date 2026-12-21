#!/usr/bin/env node
/**
 * PRD-CONV-FUEL-WATER-TRUTH: fuel alarms and trends read the engine; the water trend rolls no dice.
 * Audit rows C-A1 (fuel alarm literals), C-A2 (UST trend pinned to 80-90 %), C-A3 (water Math.random ripple).
 *
 *   FW1 static: water-system.html code (comments excluded) has no Math.random
 *   FW2 static: no fuel alarm compares state.ustPct with a number literal; the UST alarms read FUEL.level_*_pct
 *   FW3 (--browser) engine level_low_pct 90 -> LIT-101 LO with "90"; level_low_low_pct 88 -> LIT-101 LO-LO
 *   FW4 engine fuel level_pct 40 -> every UST trend point at y 34 (+-0.2); range row "0–100 %"; 3 threshold lines
 *   FW5 water Simulation Mode, 3 ticks, two fresh loads -> identical series; make-up values on the daily shape
 *   FW6 (C-A12) one writer of the fuel render cell: render() writes its clock time; no second 1 s ticker
 *   0 page errors on every load
 *
 * Run: node tools/test-conv-fuel-water-truth.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, extname } from 'node:path';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = process.cwd();
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const codeOf = (s) => s.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$/, '')).join('\n');

/* FW1 / FW2 static */
const water = readFileSync('water-system.html', 'utf8');
ok(!/Math\.random\s*\(/.test(codeOf(water)), 'FW1 water-system.html code still calls Math.random');
const fuel = readFileSync('fuel-system.html', 'utf8');
fuel.split('\n').forEach((l, i) => { if (/state\.ustPct\s*[<>]=?\s*\d/.test(l) && /alarms\.push/.test(l)) fails.push(`FW2 fuel-system.html:${i + 1} compares state.ustPct with a literal in an alarm`); });
const alarmLines = fuel.split('\n').filter((l) => /alarms\.push/.test(l)).join('\n');
for (const k of ['level_low_low_pct', 'level_low_pct', 'level_overfill_pct']) ok(new RegExp('ustPct\\s*[<>]=?\\s*FUEL\\.' + k).test(alarmLines), `FW2 no UST alarm reads FUEL.${k}`);

/* FW6 static (C-A12): one writer of the fuel strip's render cell — render() — and no second 1 s ticker fighting it */
const updWriters = fuel.split('\n').filter((l) => /\$\('as-upd'\)|getElementById\('as-upd'\)/.test(l) && /textContent\s*=/.test(l));
ok(updWriters.length === 1, `FW6 fuel-system.html has ${updWriters.length} writers of #as-upd, want 1 (render)`);
ok(!/state\.lastUpdate\s*\+=/.test(fuel), 'FW6 a ticker still counts state.lastUpdate between renders');

if (process.argv.includes('--browser')) {
  const { default: puppeteer } = await import('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  let plant = null; // [[regex, replacement], ...] applied to js/conv-engine.js
  const srv = createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; }
    try {
      let body = readFileSync(full);
      /* water-system.html loads Chart.js 4.4.1 from a CDN with SRI; the test serves the vendored 4.4.1 build (other bytes,
         so the integrity attribute goes) instead of reaching the network */
      if (p === '/water-system.html') body = Buffer.from(body.toString('utf8').replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js@4\.4\.1\/dist\/chart\.umd\.min\.js"[^>]*>/, '<script src="js/vendor/chart.umd.min.js">'));
      if (plant && p === '/js/conv-engine.js') { let t = body.toString('utf8'); for (const [re, rep] of plant) { if (!re.test(t)) throw new Error('plant did not match ' + re); t = t.replace(re, rep); } body = Buffer.from(t); }
      r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch (e) { if (String(e.message).startsWith('plant')) { fails.push('FW ' + e.message); } r.writeHead(404).end(); }
  });
  await new Promise((a) => srv.listen(0, '127.0.0.1', a));
  const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const wait = (ms) => new Promise((a) => setTimeout(a, ms));
  const pages = [];
  const open = async (page, root) => {
    const t = await browser.newPage(); t.errs = []; t.on('pageerror', (e) => t.errs.push(String(e.message || e))); pages.push([page, t]);
    await t.setRequestInterception(true);
    t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await t.setViewport({ width: 1440, height: 900 });
    await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
    await t.goto(ORIGIN + page, { waitUntil: 'networkidle2', timeout: 90000 });
    await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await wait(800); await enterAuthorizedAuditState(t, root); await wait(2500);
    return t;
  };
  const alarmText = (t) => t.evaluate(() => (document.getElementById('alarm-list') || {}).textContent || '');
  try {
    /* FW3 */
    plant = [[/level_low_pct:\s*60\b/, 'level_low_pct: 90']];
    const f1 = await open('fuel-system.html', 'fuel-system'); const a1 = await alarmText(f1);
    ok(/LIT-101 LO(?!-)/.test(a1) && /90\s*%/.test(a1), `FW3 engine low 90 %, UST 85 %: alarm list lacks "LIT-101 LO" with 90 % (${a1.replace(/\s+/g, ' ').slice(0, 160)})`);
    plant = [[/level_low_low_pct:\s*30\b/, 'level_low_low_pct: 88']];
    const f2 = await open('fuel-system.html', 'fuel-system'); const a2 = await alarmText(f2);
    ok(/LIT-101 LO-LO/.test(a2) && /88\s*%/.test(a2), `FW3 engine low-low 88 %, UST 85 %: alarm list lacks "LIT-101 LO-LO" with 88 % (${a2.replace(/\s+/g, ' ').slice(0, 160)})`);
    /* FW6 browser: the cell is the last render's clock time and moves forward */
    const upd = [];
    for (let k = 0; k < 4; k++) { upd.push(await f2.evaluate(() => (document.getElementById('as-upd') || {}).textContent || '')); await wait(1100); }
    ok(upd.every((u) => /^\d{2}:\d{2}:\d{2}$/.test(u)) && new Set(upd).size >= 3, `FW6 fuel render cell read ${JSON.stringify(upd)}, want the advancing HH:MM:SS of each render`);
    /* FW4 */
    plant = [[/(fuel:\s*\{[\s\S]*?)level_pct:\s*85\b/, '$1level_pct: 40']];
    const f3 = await open('fuel-system.html', 'fuel-system');
    const tr = await f3.evaluate(() => {
      const pl = document.getElementById('ust-trend'); const svg = pl && pl.ownerSVGElement;
      const ys = ((pl && pl.getAttribute('points')) || '').trim().split(/\s+/).filter(Boolean).map((p) => +p.split(',')[1]);
      const rangeRow = svg && svg.parentElement.querySelector('.data-val');
      return { ys, lines: svg ? svg.querySelectorAll('line[data-ust-threshold]').length : 0, range: rangeRow ? rangeRow.textContent.trim() : '', lvl: window.CONV_CALC && window.CONV_CALC.snapshot.fuel.level_pct };
    });
    ok(tr.lvl === 40, `FW4 plant did not take (engine fuel level ${tr.lvl})`);
    ok(tr.ys.length > 0 && tr.ys.every((y) => Math.abs(y - 34) <= 0.2), `FW4 UST trend at 40 % sits at y ${[...new Set(tr.ys)].slice(0, 4).join('/')}, want 34`);
    ok(/0\s*(–|-|&ndash;)\s*100\s*%/.test(tr.range), `FW4 range row "${tr.range}", want 0–100 %`);
    ok(tr.lines === 3, `FW4 ${tr.lines} threshold line(s) on the UST trend, want 3`);
    plant = null;
    /* FW5 */
    const series = async () => {
      const w = await open('water-system.html', 'water-system');
      const seed = await w.evaluate(() => { const c = window.Chart && window.Chart.getChart(document.getElementById('pressureTrend')); return c ? c.data.datasets[1].data.slice(0, 3) : null; });
      await w.evaluate(() => { if (typeof window.toggleSimulation === 'function') window.toggleSimulation(); });
      await wait(2500 * 3 + 600);
      const s = await w.evaluate(() => { const c = window.Chart && window.Chart.getChart(document.getElementById('pressureTrend')); return c ? { dp: c.data.datasets[0].data.slice(-3), mk: c.data.datasets[1].data.slice(-3) } : null; });
      await w.evaluate(() => { if (typeof window.toggleSimulation === 'function') window.toggleSimulation(); });
      return s && { ...s, seedMk: seed };
    };
    const s1 = await series(), s2 = await series();
    ok(s1 && s2, 'FW5 water trend chart not found');
    if (s1 && s2) {
      ok(JSON.stringify(s1) === JSON.stringify(s2), `FW5 two loads gave different Simulation Mode series: ${JSON.stringify(s1.mk)} vs ${JSON.stringify(s2.mk)}`);
      ok(s1.mk.every((v, i) => Math.abs(v - s1.seedMk[i]) <= 0.01), `FW5 sim make-up ${JSON.stringify(s1.mk)} is not hours 00-02 of the daily shape ${JSON.stringify(s1.seedMk)} rolled forward`);
    }
    for (const [k, t] of pages) ok(t.errs.length === 0, `FW ${k} page errors: ${t.errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv fuel/water truth — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv fuel/water truth — FW1-FW2${process.argv.includes('--browser') ? ' + FW3-FW5 browser' : ''}: alarms and trends read the engine, no die roll`);
