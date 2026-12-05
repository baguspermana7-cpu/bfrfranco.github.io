#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 12 — the dashboard's alarm count is the real count; colour means state
   DS1  DC Dashboard, Details open: the "Alarms" tile reads Critical + Warning of the status bar, at rest and after a
        cold aisle point is forced to 28.4 °C (one more)
   DS2  the tile's data-state follows the count (crit while Critical > 0) and its colour is a red hue then
   DS3  dark and light, 1440: every callout value and border on the site picture and every KPI value (Details strip
        and Data Hall strip) is neutral: no typed identity colour on a number (channel spread <= 40)
   DS4  0 page errors
   Red on 5c132219d: the tile read a typed 0 in green while the bar read Critical 1; 20+ numbers carried cyan, amber,
   green, slate, pink and blue that were not a state. */
import fs from 'fs';
import http from 'http';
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


const pin = (pg, v) => pg.evaluate((v) => {
  clearInterval(window.__saPin);
  const put = () => { const e = document.getElementById('C12t'); if (e) e.textContent = v; document.dispatchEvent(new CustomEvent('rz-hall-readings')); };
  put(); window.__saPin = v == null ? 0 : setInterval(put, 200);
}, v);
const tab = async (pg, t) => { await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); }, t); await wait(1500); };
const counts = () => {
  const bar = document.querySelector('#p-hall .dh-alarmbar'), n = (c) => { const b = bar && bar.querySelector(c + ' b'); return b ? +b.textContent : NaN; };
  const t = document.getElementById('dkAlm'), cs = t ? getComputedStyle(t).color.match(/\d+/g).map(Number) : [];
  return { crit: n('.ab-crit'), warn: n('.ab-warn'), tile: t ? t.textContent.trim() : '<missing>', state: t ? t.getAttribute('data-state') : null, rgb: cs };
};
const spread = () => {
  const sp = (c) => { const m = (c.match(/[\d.]+/g) || []).map(Number); return m.length < 3 ? -1 : Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]); };
  const out = [];
  document.querySelectorAll('#dcCallouts .dc-chip').forEach((c) => {
    const v = c.children[1]; out.push({ k: 'callout ' + c.dataset.chip, s: sp(getComputedStyle(v).color) }, { k: 'callout border ' + c.dataset.chip, s: sp(getComputedStyle(c).borderTopColor) });
  });
  document.querySelectorAll('.k > .kv').forEach((v) => { if (v.id !== 'dkAlm') out.push({ k: 'kpi ' + (v.id || v.textContent.trim()), s: sp(getComputedStyle(v).color) }); });
  return out;
};
{
  const pg = await open(1440);
  await lensTo(pg, 'thermal');
  await pg.evaluate(() => document.querySelectorAll('details.ai-kpi-details').forEach((x) => { x.open = true; }));
  let r = await pg.evaluate(counts);
  ok('DS1', Number.isFinite(r.crit) && Number.isFinite(r.warn), `status bar counts not readable: ${JSON.stringify(r)}`);
  ok('DS1', r.tile === String(r.crit + r.warn), `at rest the Alarms tile reads "${r.tile}", the bar Critical ${r.crit} + Warning ${r.warn}`);
  const want = r.crit > 0 ? 'crit' : r.warn > 0 ? 'warn' : 'ok';
  ok('DS2', r.state === want, `at rest the tile state is "${r.state}", want "${want}"`);
  if (r.crit > 0) ok('DS2', r.rgb.length >= 3 && r.rgb[0] > r.rgb[1] + 60 && r.rgb[0] > r.rgb[2] + 60, `Critical ${r.crit}: the tile colour rgb(${r.rgb.join(',')}) is not a red hue`);
  const before = r.crit + r.warn;
  await pin(pg, '28.4');
  for (let i = 0; i < 40; i++) { await wait(200); r = await pg.evaluate(counts); if (r.crit + r.warn === before + 1 && r.tile === String(before + 1)) break; }
  ok('DS1', r.crit + r.warn === before + 1, `planted 28.4: the bar reads ${r.crit + r.warn}, want ${before + 1}`);
  ok('DS1', r.tile === String(r.crit + r.warn), `planted 28.4: the Alarms tile reads "${r.tile}", the bar ${r.crit + r.warn}`);
  await pin(pg, null);
  await tab(pg, 'dash');
  for (const theme of ['dark', 'light']) {
    await pg.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); }, theme); await wait(500);
    const s = await pg.evaluate(spread);
    ok('DS3', s.filter((x) => x.k.startsWith('callout ') && !x.k.includes('border')).length === 12 && s.filter((x) => x.k.startsWith('kpi ')).length >= 13, `${theme}: measured ${s.length} numbers (want 12 callouts and 13 or more KPI values)`);
    const bad = s.filter((x) => x.s < 0 || x.s > 40);
    ok('DS3', bad.length === 0, `${theme}: ${bad.length} of ${s.length} carry a colour that is not a state: ${bad.slice(0, 8).map((x) => x.k + ' (' + x.s + ')').join(', ')}`);
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/dash-1440-${theme}.png` });
  }
  ok('DS4', pg.errors.length === 0, `page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
if (SHOTS) for (const theme of ['dark', 'light']) {
  const pg = await open(390); await tab(pg, 'dash');
  await pg.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); document.querySelectorAll('details.ai-kpi-details').forEach((x) => { x.open = true; }); }, theme); await wait(500);
  await pg.screenshot({ path: `${SHOTS}/dash-390-${theme}.png` });
  ok('DS4', pg.errors.length === 0, `390 ${theme}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI DASHBOARD STATE COLOUR — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS DC AI dashboard state colour — ${checks} checks (DS1-DS4)`);
