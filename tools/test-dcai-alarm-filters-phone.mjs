#!/usr/bin/env node
// DC AI — the alarm history is on the first phone screen; its filters fold away (v3.117.20)
//   AF1  390, fresh load, Alarms tab: the filter fold is closed and the result summary starts inside the first screen
//        (14 stacked filters put it 1,000 px down)
//   AF2  the fold opens on its summary and shows all 14 filters; it closes again
//   AF3  the summary carries the number of filters in use: a severity filter applied gives 1 and changes the result
//        count; Reset gives 0 and the first count back
//   AF4  1440: the fold is open, its summary is not shown, all 14 filters are visible (desktop unchanged)
//   AF5  390, Fire tab: the four point-list filters have one width
//   AF6  no page error
//   AF7  390: the first alarm record is on the first screen above any fixed bottom bar; no summary count is cut off
//   AF8  390, Alarms and Fire: a table caption stays whole inside its scroll box, at rest and with the table scrolled
//        sideways (a caption as wide as its 920 px table showed 356 px of its sentence)
//   AF9  600 and 768 (tablet upright): the fold is closed on a fresh load, its summary is a 44 px target, the first
//        alarm record is on the first screen, and the opened fold shows all 14 filters (v3.117.37: two columns of
//        filters put the first record at y 1,019 on a 900 px screen)
//   AF10 390 and 768: a tab opened by a link or a script (not by a tap on a tab the user scrolled to) shows its
//        own tab whole in the tab strip (v3.117.37: Alarms was active and off the strip)
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const fails = []; let checks = 0;
const ok = (id, c, m) => { checks++; if (!c) fails.push(id + ' ' + m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(width) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  const phone = width < 500;
  await pg.setViewport({ width, height: phone ? 844 : 900, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  await pg.evaluateOnNewDocument((entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="hall"]'); if (b) b.click(); });
  await wait(2500);
  return pg;
}
const lensTo = async (pg, l) => { await pg.evaluate((l) => { const b = document.querySelector('#p-hall [data-lens="' + l + '"]'); if (b) b.click(); }, l); await wait(900); };
const N = 14;
/* a closed <details> hides its content with content-visibility: a rect can stay non-zero, so ask checkVisibility */
const vis = () => [...document.querySelectorAll('#alarmFilterForm .rz-ops-field')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0).length;
/* every visible caption against its scroll box, at rest and scrolled 300 px sideways */
const caps = () => [...document.querySelectorAll('.rz-ops-table-wrap caption')].filter((c) => c.checkVisibility()).map((c) => {
  const w = c.closest('.rz-ops-table-wrap'); const m = () => { const a = c.getBoundingClientRect(), b = w.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1 && a.width > 100; };
  w.scrollLeft = 0; const rest = m(); w.scrollLeft = 300; const moved = w.scrollLeft > 0; const scrolled = m(); w.scrollLeft = 0;
  return { t: c.textContent.trim().slice(0, 32), rest, scrolled, moved };
});
const TABIN = () => { const b = document.querySelector('#tabs button.on'), n = document.getElementById('tabs'); if (!b || !n) return false; const q = b.getBoundingClientRect(), r = n.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= Math.min(r.right, innerWidth) + 1; };
const goto = async (pg, t) => { await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); window.scrollTo(0, 0); }, t); await wait(2200); };
{
  const pg = await open(390);
  await goto(pg, 'alarms');
  const r = await pg.evaluate(() => { const f = document.getElementById('alarmFilterFold'), s = document.getElementById('alarmSummary'); return { fold: !!f, open: f ? f.open : null, top: s ? Math.round(s.getBoundingClientRect().top) : null, sum: f ? f.querySelector('summary').textContent.replace(/\s+/g, ' ').trim() : '', sumH: f ? Math.round(f.querySelector('summary').getBoundingClientRect().height) : 0 }; });
  ok('AF1', r.fold && r.open === false, `390: the filter fold is ${r.fold ? (r.open ? 'open' : 'closed') : 'missing'} on a fresh load`);
  ok('AF1', r.top !== null && r.top < 600, `390: the result summary starts at y ${r.top} (first screen is 844 px)`);
  ok('AF1', r.sumH >= 44, `390: the fold summary is ${r.sumH} px tall (touch target 44)`);
  ok('AF3', /\b0\b/.test(r.sum), `390: fold summary with no filter in use reads "${r.sum}"`);
  ok('AF10', await pg.evaluate(TABIN), `390: the active tab is not whole inside the tab strip`);
  /* AF7: the first record is on the first screen, clear of whatever is fixed at the bottom */
  /* "on screen" is a hit test: the panel scrolls inside itself above the hall rail, so a row can sit inside the
     window and still be clipped */
  const row = await pg.evaluate(() => { const tr = document.querySelector('#alarmResultsBody tr'); if (!tr) return null; const r = tr.getBoundingClientRect();
    const hit = document.elementFromPoint(Math.min(r.left + 40, innerWidth - 10), r.top + Math.min(r.height, 40) - 4);
    const cuts = [...document.querySelectorAll('#alarmSummary .rz-ops-metric > *')].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
    return { top: Math.round(r.top), hit: !!hit && tr.contains(hit), cuts }; });
  ok('AF7', !!row && row.hit, `390: the first alarm record (y ${row && row.top}) is not on the first screen`);
  ok('AF7', !!row && row.cuts === 0, `390: ${row && row.cuts} summary counts are cut off in two columns`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/alarms-folded-390.png` });
  if (r.fold) {
    await pg.click('#alarmFilterFold > summary'); await wait(300);
    const o = await pg.evaluate(vis); ok('AF2', o === N, `390: opened fold shows ${o} of ${N} filters`);
    const c0 = await pg.evaluate(() => document.getElementById('alarmResultCount').textContent.trim());
    await pg.select('#alarmSeverity', await pg.evaluate(() => [...document.getElementById('alarmSeverity').options].map((x) => x.value).filter(Boolean)[0]));
    await pg.evaluate(() => document.getElementById('alarmFilterForm').requestSubmit()); await wait(500);
    const a = await pg.evaluate(() => ({ sum: document.querySelector('#alarmFilterFold > summary').textContent.replace(/\s+/g, ' ').trim(), c: document.getElementById('alarmResultCount').textContent.trim() }));
    ok('AF3', /\b1\b/.test(a.sum), `390: one filter applied, summary reads "${a.sum}"`);
    ok('AF3', a.c !== c0, `390: the severity filter did not change the result count (${c0} -> ${a.c})`);
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/alarms-open-390.png` });
    await pg.evaluate(() => document.getElementById('alarmReset').click()); await wait(500);
    const z = await pg.evaluate(() => ({ sum: document.querySelector('#alarmFilterFold > summary').textContent.replace(/\s+/g, ' ').trim(), c: document.getElementById('alarmResultCount').textContent.trim() }));
    ok('AF3', /\b0\b/.test(z.sum) && z.c === c0, `390: after Reset the summary reads "${z.sum}", count ${z.c} (was ${c0})`);
    /* a real tap at the summary's centre, with the summary brought clear of the sticky bars first */
    const pt = await pg.evaluate(() => { const e = document.querySelector('#alarmFilterFold > summary'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && e.contains(hit) }; });
    ok('AF2', pt.hit, '390: the fold summary is covered at its centre');
    await pg.touchscreen.tap(pt.x, pt.y); await wait(300);
    const h = await pg.evaluate(vis); ok('AF2', h === 0, `390: closed fold still shows ${h} filters`);
  }
  const ca = await pg.evaluate(caps);
  ok('AF8', ca.length >= 1 && ca.every((c) => c.moved), `390 Alarms: ${ca.length} captions measured, table scrolls sideways: ${ca.map((c) => c.moved).join(', ')}`);
  ca.forEach((c) => ok('AF8', c.rest && c.scrolled, `390 Alarms: caption "${c.t}" leaves its scroll box (at rest ${c.rest}, scrolled ${c.scrolled})`));
  await goto(pg, 'fire');
  const cf = await pg.evaluate(caps);
  ok('AF8', cf.length >= 1, `390 Fire: ${cf.length} captions measured`);
  cf.forEach((c) => ok('AF8', c.rest && c.scrolled, `390 Fire: caption "${c.t}" leaves its scroll box (at rest ${c.rest}, scrolled ${c.scrolled})`));
  const w = await pg.evaluate(() => ['firePointsHall', 'firePointsZone', 'firePointsType', 'firePointsState'].map((i) => Math.round(document.getElementById(i).getBoundingClientRect().width)));
  ok('AF5', w.every((x) => x > 0 && Math.abs(x - w[0]) <= 1), `390 Fire: point-list filter widths ${w.join(', ')} px`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/fire-390.png` });
  ok('AF6', pg.errors.length === 0, `390: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
for (const W of [600, 768]) {
  const pg = await open(W);
  await goto(pg, 'alarms');
  const r = await pg.evaluate(() => { const f = document.getElementById('alarmFilterFold'), tr = document.querySelector('#alarmResultsBody tr'), q = tr ? tr.getBoundingClientRect() : null;
    const hit = q ? document.elementFromPoint(Math.min(q.left + 40, innerWidth - 10), q.top + Math.min(q.height, 40) - 4) : null;
    return { open: f ? f.open : null, sumH: f ? Math.round(f.querySelector('summary').getBoundingClientRect().height) : -1, top: q ? Math.round(q.top) : null, hit: !!hit && tr.contains(hit), h: innerHeight }; });
  ok('AF9', r.open === false && r.sumH >= 44, `${W}: fold open=${r.open}, summary ${r.sumH} px tall on a fresh load`);
  ok('AF9', r.hit, `${W}: the first alarm record is at y ${r.top} of a ${r.h} px screen`);
  ok('AF10', await pg.evaluate(TABIN), `${W}: the active tab is not whole inside the tab strip`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/alarms-folded-${W}.png` });
  await pg.click('#alarmFilterFold > summary').catch(() => {}); await wait(300);
  const o = await pg.evaluate(vis); ok('AF9', o === N, `${W}: opened fold shows ${o} of ${N} filters`);
  ok('AF6', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
{
  const pg = await open(1440);
  await goto(pg, 'alarms');
  const r = await pg.evaluate(() => { const f = document.getElementById('alarmFilterFold'); return { open: f ? f.open : null, sumH: f ? Math.round(f.querySelector('summary').getBoundingClientRect().height) : -1 }; });
  const o = await pg.evaluate(vis);
  ok('AF4', r.open === true && r.sumH === 0 && o === N, `1440: fold open=${r.open}, summary ${r.sumH} px tall, ${o} of ${N} filters visible`);
  ok('AF6', pg.errors.length === 0, `1440: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI ALARM FILTERS ON A PHONE: FAIL (${fails.length} of ${checks})`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`DC AI alarm filters on a phone: OK (${checks} checks)`);
