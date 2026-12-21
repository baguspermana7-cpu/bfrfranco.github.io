#!/usr/bin/env node
/**
 * PRD-CONV-DH-DRILL: a data hall excursion happens when the operator runs a drill, not on a die roll.
 * Audit rows C-A4 (random self-started excursions) and C-A5 (stale banner after a hall switch).
 *
 *   DR1 static: datahall.html has no Math.random; no setTimeout / setInterval calls fireExcursion; no eb-flash
 *   DR2 (--browser) 33 s after load, no input: banner hidden, no row excursing (the old page fired at 30 s)
 *   DR3 a click on Drill: banner on for the row with the hottest base inlet; that row reads 28.5 C; warnings
 *       = baseline + 1, criticals unchanged; a second fresh load drills the same row with the same text
 *   DR4 (C-A5) drill running, selectHall('B'): banner hidden, no row excursing, warnings = the hall B baseline
 *   DR5 banner animation-name is none; 0 page errors
 *   DR6 at 1440 and 390 px the drill banner covers no button, link, point or strip reading
 *
 * Run: node tools/test-conv-dh-drill.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, extname } from 'node:path';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = process.cwd();
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const src = readFileSync('datahall.html', 'utf8');

/* DR1 static */
const code = src.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
ok(!/Math\.random\s*\(/.test(code), 'DR1 datahall.html still calls Math.random');
ok(!/set(Timeout|Interval)\s*\(\s*(function\s*\(\s*\)\s*\{\s*)?fireExcursion/.test(code), 'DR1 a timer still calls fireExcursion');
ok(!/eb-flash/.test(src), 'DR1 the excursion banner still flashes (eb-flash)');

if (process.argv.includes('--browser')) {
  const { default: puppeteer } = await import('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; }
    try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); }
  });
  await new Promise((a) => srv.listen(0, '127.0.0.1', a));
  const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const wait = (ms) => new Promise((a) => setTimeout(a, ms));
  const open = async () => {
    const t = await browser.newPage(); t.errs = []; t.on('pageerror', (e) => t.errs.push(String(e.message || e)));
    await t.setRequestInterception(true);
    t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await t.setViewport({ width: 1440, height: 900 });
    await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
    /* count every time the banner turns on, from the first paint (an excursion can fire and clear between two reads) */
    await t.evaluateOnNewDocument(() => { window.__bannerOn = 0; document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('excursionBanner'); if (!b) return; new MutationObserver(() => { if (b.classList.contains('on')) window.__bannerOn++; }).observe(b, { attributes: true, attributeFilter: ['class'] }); }); });
    t.t0 = Date.now();
    await t.goto(ORIGIN + 'datahall.html', { waitUntil: 'networkidle2', timeout: 90000 });
    await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await wait(800); await enterAuthorizedAuditState(t, 'datahall'); await wait(1500);
    return t;
  };
  const read = (t) => t.evaluate(() => {
    const b = document.getElementById('excursionBanner'); const n = (id) => Number((document.getElementById(id) || {}).textContent);
    const st = typeof window.__dhDrillState === 'function' ? window.__dhDrillState() : null;
    return { onCount: window.__bannerOn || 0, on: !!b && getComputedStyle(b).display !== 'none', text: b ? b.textContent.trim() : '', anim: b ? getComputedStyle(b).animationName : '', warn: n('as-warn'), crit: n('as-crit'), st, hasBtn: !!document.getElementById('dh-drill') };
  });
  const drill = async (t) => { const has = await t.$('#dh-drill'); if (has) await t.click('#dh-drill'); await wait(900); return read(t); };
  try {
    /* DR2 */
    const p1 = await open(); const base = await read(p1);
    await wait(Math.max(0, 33000 - (Date.now() - p1.t0)));
    const idle = await read(p1);
    ok(idle.onCount === 0 && !idle.on, `DR2 within 33 s of load, with no input, the excursion banner turned on ${idle.onCount} time(s): "${idle.text.slice(0, 90)}"`);
    ok(idle.warn === base.warn && idle.crit === base.crit, `DR2 alarms moved with no input: warn ${base.warn} -> ${idle.warn}, crit ${base.crit} -> ${idle.crit}`);
    ok(!idle.st || idle.st.excursing.length === 0, `DR2 rows excursing with no input: ${idle.st && idle.st.excursing}`);
    /* DR3 */
    ok(base.hasBtn, 'DR3 no Drill button (#dh-drill)');
    const d1 = await drill(p1);
    ok(d1.on, 'DR3 Drill did not show the banner');
    ok(d1.st && d1.st.excursing.length === 1 && d1.st.excursing[0] === d1.st.hottestBaseZone, `DR3 drilled rows ${d1.st && d1.st.excursing}, want the hottest base row ${d1.st && d1.st.hottestBaseZone}`);
    ok(d1.st && d1.st.inletC === 28.5, `DR3 drilled row inlet ${d1.st && d1.st.inletC}, want 28.5`);
    ok(/DRILL/.test(d1.text) && /28\.5/.test(d1.text) && !/CRAH/.test(d1.text), `DR3 banner "${d1.text}" must say DRILL and 28.5 and name no CRAH`);
    ok(d1.warn === base.warn + 1 && d1.crit === base.crit, `DR3 drill alarms warn ${base.warn} -> ${d1.warn}, crit ${base.crit} -> ${d1.crit}; want warn +1`);
    ok(d1.anim === 'none', `DR5 banner animation ${d1.anim}, want none`);
    /* DR4 */
    await p1.evaluate(() => window.selectHall('B')); await wait(1200);
    const sw = await read(p1);
    ok(!sw.on, `DR4 banner still on after a hall switch: "${sw.text.slice(0, 90)}"`);
    ok(!sw.st || sw.st.excursing.length === 0, `DR4 rows excursing after a hall switch: ${sw.st && sw.st.excursing}`);
    const pB = await open(); await pB.evaluate(() => window.selectHall('B')); await wait(1200); const baseB = await read(pB);
    ok(sw.warn === baseB.warn && sw.crit === baseB.crit, `DR4 hall B after a drill on A: warn ${sw.warn} crit ${sw.crit}; fresh hall B warn ${baseB.warn} crit ${baseB.crit}`);
    await wait(15500); const late = await read(p1);
    ok(late.warn === baseB.warn && !late.on, `DR4 the old drill's clear timer changed hall B: warn ${late.warn}, banner ${late.on}`);
    /* DR3 determinism */
    const p2 = await open(); const d2 = await drill(p2);
    ok(d2.text === d1.text && JSON.stringify(d2.st) === JSON.stringify(d1.st), `DR3 two loads drilled differently: "${d1.text}" vs "${d2.text}"`);
    /* DR6: the drill banner covers no control and no reading, desktop and phone */
    const covers = (t) => t.evaluate(() => {
      const b = document.getElementById('excursionBanner'); if (!b || getComputedStyle(b).display === 'none') return ['banner hidden'];
      const r = b.getBoundingClientRect(), hit = [];
      document.querySelectorAll('button, a, [role="button"], [data-point], .as-val, .as-lbl, .kpi-value').forEach((el) => {
        if (b.contains(el) || el.contains(b)) return; const q = el.getBoundingClientRect(); if (q.width < 1 || q.height < 1) return;
        if (getComputedStyle(el).visibility === 'hidden') return;
        const ix = Math.min(r.right, q.right) - Math.max(r.left, q.left), iy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
        if (ix > 1 && iy > 1) hit.push((el.id || el.className || el.tagName).toString().slice(0, 30) + ' "' + (el.textContent || '').trim().slice(0, 12) + '"');
      });
      return hit;
    });
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      await p2.setViewport({ width: w, height: h }); await wait(700);
      const st = await p2.evaluate(() => window.__dhDrillState && window.__dhDrillState());
      if (!st || !st.excursing.length) { await drill(p2); }
      const hit = await covers(p2);
      ok(hit.length === 0, `DR6 at ${w} px the drill banner covers ${hit.length}: ${hit.slice(0, 5).join(', ')}`);
    }
    for (const [k, t] of [['load 1', p1], ['hall B', pB], ['load 2', p2]]) ok(t.errs.length === 0, `DR5 ${k} page errors: ${t.errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv datahall drill — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv datahall drill — DR1${process.argv.includes('--browser') ? '-DR6 browser' : ''}: no die roll, no timer; a drill is an operator action`);
