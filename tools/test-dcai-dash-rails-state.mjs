#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 13 — the dashboard rails: a state is bound and coloured, a number is neutral
   RS1  at rest, 1440: the right rail's Fire/VESDA, EPO and Leak Detect rows read the same words as the left rail
        (both from the fire workstation summary) and carry data-state "ok"
   RS2  a suppression release is started: both rails' Fire rows read the workstation's fire word, carry data-state
        "crit" and are drawn in a red hue; stopped, they return to "ok"
   RS3  dark and light: every rail value without data-state is neutral (channel spread <= 40), and so is every rail
        heading dot
   RS4  0 page errors
   Red on 465d7e0e8: the right rail's three safety words were typed (Normal, Armed, Clear) and stayed during a
   release; the left rail drew an alarm in the text colour; 40+ numbers carried green, amber and cyan. */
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



const tab = async (pg, t) => { await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); }, t); await wait(1500); };
const rails = () => {
  const g = (id) => { const e = document.getElementById(id); if (!e) return null; const c = getComputedStyle(e).color.match(/\d+/g).map(Number); return { t: e.textContent.trim(), s: e.getAttribute('data-state'), rgb: c }; };
  const W = window.RZDatahallAIFireWorkstation, sm = W && W.summary ? W.summary() : null;
  return { sm: sm ? { fire: sm.fire, epo: sm.epo, leak: sm.leak } : null, L: { fire: g('sbFire'), epo: g('sbEpo'), leak: g('sbLeak') }, R: { fire: g('dkFire'), epo: g('dkEpo'), leak: g('dkLeak') } };
};
const spread = () => {
  const sp = (c) => { const m = (c.match(/[\d.]+/g) || []).map(Number); return m.length < 3 ? -1 : Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]); };
  const out = [];
  document.querySelectorAll('.sb .rw > .v, #p-dash .cd table td:nth-child(2)').forEach((v) => { if (!v.hasAttribute('data-state')) out.push({ k: (v.id || v.previousElementSibling.textContent.trim()) + '="' + v.textContent.trim().slice(0, 14) + '"', s: sp(getComputedStyle(v).color) }); });
  document.querySelectorAll('.sb > h4 > i, #p-dash .cd > h4 > b').forEach((d) => out.push({ k: 'dot ' + d.parentNode.textContent.trim(), s: sp(getComputedStyle(d).backgroundColor) }));
  return out;
};
const red = (c) => c && c.rgb.length >= 3 && c.rgb[0] > c.rgb[1] + 60 && c.rgb[0] > c.rgb[2] + 60;
{
  const pg = await open(1440);
  await tab(pg, 'dash');
  let r = await pg.evaluate(rails);
  ok('RS1', !!r.sm && !!r.R.fire && !!r.R.epo && !!r.R.leak, `the right rail's safety rows are not addressable or no summary: ${JSON.stringify(r).slice(0, 300)}`);
  for (const k of ['fire', 'epo', 'leak']) {
    ok('RS1', !!r.R[k] && !!r.L[k] && r.R[k].t === r.L[k].t, `at rest ${k}: right rail "${r.R[k] && r.R[k].t}", left rail "${r.L[k] && r.L[k].t}"`);
    ok('RS1', !!r.R[k] && r.R[k].s === 'ok' && !!r.L[k] && r.L[k].s === 'ok', `at rest ${k}: data-state right "${r.R[k] && r.R[k].s}", left "${r.L[k] && r.L[k].s}", want ok`);
  }
  await tab(pg, 'fire');
  const bar = () => { const b = document.querySelector('#p-fire .dh-alarmbar .ab-crit b'); return b ? +b.textContent : NaN; };
  const crit0 = await pg.evaluate(bar);
  const started = await pg.evaluate(() => { const W = window.RZDatahallAIFireWorkstation; W.showView('cause-effect'); const s = document.getElementById('fireScenario'), z = document.getElementById('fireZone'), b = document.getElementById('fireStart'); if (!s || !z || !b) return false;
    window.__rzSimTick = 4242; s.value = 'suppression_release'; z.value = 'DH-01-Z05'; b.click(); return true; });
  ok('RS2', started, 'the fire run controls were not found');
  /* walk the run tick by tick: every stage of the release (ARMED, then DISCHARGED) must be critical on both
     rails and in the status bar (the armed stage dropped out of the bar's count and was green on the rail) */
  const seen = {};
  for (let i = 0; i < 80; i++) {
    const q = await pg.evaluate(() => { window.__rzSimTick = (window.__rzSimTick || 4242) + 1; const W = window.RZDatahallAIFireWorkstation; W.render(); document.dispatchEvent(new CustomEvent('rz-hall-alarms')); return W.summary().fire.split(' ')[0]; });
    if (seen[q]) continue;
    const x = await pg.evaluate(rails), cb = await pg.evaluate(bar);
    seen[q] = { L: x.L.fire, R: x.R.fire, word: x.sm.fire, bar: cb };
    if (q === 'DISCHARGED') break;
  }
  for (const w of ['ARMED', 'DISCHARGED']) {
    const e = seen[w];
    ok('RS2', !!e, `the release never reached the ${w} stage (saw ${Object.keys(seen).join(', ')})`);
    if (!e) continue;
    ok('RS2', e.bar === crit0 + 1, `${w}: the status bar reads Critical ${e.bar}, want ${crit0 + 1}`);
    for (const side of ['L', 'R']) { const c = e[side];
      ok('RS2', !!c && c.t === e.word, `${w}, ${side} rail Fire reads "${c && c.t}", the workstation "${e.word}"`);
      ok('RS2', !!c && c.s === 'crit' && red(c), `${w}, ${side} rail Fire: data-state "${c && c.s}", colour rgb(${c && c.rgb.join(',')}), want crit in a red hue`); }
  }
  r = await pg.evaluate(rails);
  if (SHOTS) { await tab(pg, 'dash'); await pg.screenshot({ path: `${SHOTS}/rails-release-1440.png` }); }
  await pg.evaluate(() => { const b = document.getElementById('fireStop'); if (b) b.click(); window.RZDatahallAIFireWorkstation.render(); }); await wait(500);
  r = await pg.evaluate(rails);
  ok('RS2', !!r.R.fire && r.R.fire.s === 'ok' && r.L.fire.s === 'ok' && r.R.fire.t === r.L.fire.t, `stopped: right "${r.R.fire && r.R.fire.t}" (${r.R.fire && r.R.fire.s}), left "${r.L.fire.t}" (${r.L.fire.s})`);
  await tab(pg, 'dash');
  for (const theme of ['dark', 'light']) {
    await pg.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); }, theme); await wait(500);
    const s = await pg.evaluate(spread);
    ok('RS3', s.length >= 50, `${theme}: measured ${s.length} rail values and dots (want 50 or more)`);
    const bad = s.filter((x) => x.s < 0 || x.s > 40);
    ok('RS3', bad.length === 0, `${theme}: ${bad.length} of ${s.length} carry a colour that is not a state: ${bad.slice(0, 8).map((x) => x.k + ' (' + x.s + ')').join(', ')}`);
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/rails-1440-${theme}.png` });
  }
  ok('RS4', pg.errors.length === 0, `page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI DASHBOARD RAILS — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS DC AI dashboard rails — ${checks} checks (RS1-RS4)`);
