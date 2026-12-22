#!/usr/bin/env node
/* test-conv-chiller-units.mjs — STRICT. Temperatures on chiller-plant carry their degree sign, differences are K, the
   loop diagnostics say which values are simulated. Audit row D9 (CONV_TOTAL_AUDIT_2026-11-16), PRD-CONV-CHILLER-UNITS.
   CU1 SI and IP: no visible text on the page, and none in the open loop dialog, prints a temperature as a number
       followed by a bare C or F ("19.4C", "27 C")
   CU2 a temperature DIFFERENCE (the dT KPI, the dialog dT, superheat / subcool) reads K in SI and °F in IP, never °C
   CU3 IP: every temperature in the dialog is °F; nothing in it stays in °C (the oil temperature did)
   CU4 every value cell of the dialog is traced: data-basis-param that resolves in data/conv-parameters.json, or
       data-rz-sim (printed with a visible SIM mark), or data-rz-authored-basis; the primary CHWS / CHWR row is the
       engine (cooling.chws_c)
   CU5 for loops 1-4 the secondary supply is not below the primary CHWS (a decoupler only mixes warmer water in)
   CU6 0 page errors
   Usage: node tools/test-conv-chiller-units.mjs */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primeCockpitAuditDocument, enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REG = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv-parameters.json'), 'utf8')).parameters.map((p) => p.id));
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BARE = /-?\d[\d.,]*\s?[CF]\b/;

try {
  const pg = await browser.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await primeCockpitAuditDocument(pg, 'dark');
  await pg.goto(`http://127.0.0.1:${srv.address().port}/chiller-plant.html`, { waitUntil: 'networkidle0', timeout: 90000 });
  await enterAuthorizedAuditState(pg, 'chiller-plant'); await sleep(1500);
  const bareOnPage = () => pg.evaluate((src) => {
    const re = new RegExp(src), out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      const el = n.parentElement; if (!el || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      /* a degree sign or K in the same element is the unit of that number (e.g. "19.4 °C"); "°F" also ends in F */
      const t = n.textContent.replace(/°\s?[CF]\b/g, '');
      if (re.test(t)) out.push((el.id || el.tagName) + ': ' + n.textContent.trim().slice(0, 40));
    }
    return out;
  }, BARE.source);
  const dialog = (id) => pg.evaluate((i) => {
    openModal(i); const m = document.getElementById('loopModal');
    const rows = [...m.querySelectorAll('#mKv .mkvs')].map((r) => {
      const v = r.querySelector('.v');
      return { k: r.querySelector('.k').textContent.trim(), v: v.textContent.trim(), param: v.getAttribute('data-basis-param'),
        sim: v.hasAttribute('data-rz-sim'), simMark: getComputedStyle(v, '::before').content, authored: v.getAttribute('data-rz-authored-basis') };
    });
    const stats = [...m.querySelectorAll('#mStats .mstat')].map((s) => ({ k: s.querySelector('.k').textContent.trim(), v: s.querySelector('.v').textContent.trim() }));
    return { rows, stats, text: m.innerText };
  }, id);

  for (const u of ['si', 'ip']) {
    await pg.select('#unitSel', u); await sleep(400);
    await pg.evaluate(() => closeModal());
    const bare = await bareOnPage();
    ok(bare.length === 0, `CU1 ${u}: ${bare.length} temperature(s) without a degree sign on the page: ${bare.slice(0, 8).join(' ; ')}`);
    const kdt = await pg.evaluate(() => document.getElementById('kDt').textContent.trim());
    ok(u === 'si' ? / K$/.test(kdt) : / °F$/.test(kdt), `CU2 ${u}: dT KPI reads "${kdt}"`);
    const d = await dialog(1); await sleep(200);
    const bareD = d.text.replace(/°\s?[CF]\b/g, '').match(new RegExp(BARE.source, 'g')) || [];
    ok(bareD.length === 0, `CU1 ${u}: loop dialog prints ${bareD.join(' , ')} without a degree sign`);
    const dtStat = (d.stats.find((s) => /dT|ΔT/.test(s.k)) || {}).v || '';
    const shsc = (d.rows.find((r) => /Superheat/.test(r.k)) || {}).v || '';
    for (const [what, txt] of [['dialog dT', dtStat], ['superheat / subcool', shsc]]) ok(u === 'si' ? /K$/.test(txt) : /°F$/.test(txt), `CU2 ${u}: ${what} reads "${txt}"`);
    if (u === 'ip') ok(!/°C|\bC\b/.test(d.text.replace(/CH-\d+|\bC\d:/g, '')), `CU3 ip: the dialog still prints Celsius: ${(d.text.match(/[\d.]+\s?°?C\b/g) || []).join(' , ')}`);
    for (const r of d.rows) {
      const traced = (r.param && REG.has(r.param)) || r.sim || !!r.authored;
      ok(traced, `CU4 ${u}: dialog row "${r.k}" (${r.v}) is not traced`);
      if (r.param) ok(REG.has(r.param), `CU4 ${u}: row "${r.k}" names ${r.param}, not in the registry`);
      if (r.sim) ok(/SIM/.test(r.simMark || ''), `CU4 ${u}: row "${r.k}" is simulated but shows no SIM mark`);
    }
    const prim = d.rows.find((r) => /Primary CHWS/.test(r.k));
    ok(prim && prim.param === 'cooling.chws_c', `CU4 ${u}: the primary CHWS / CHWR row is not traced to cooling.chws_c (${prim && prim.param})`);
  }
  await pg.select('#unitSel', 'si'); await sleep(300);
  for (let i = 1; i <= 4; i++) {
    const v = await pg.evaluate((id) => { const lp = st.loops.find((x) => x.id === id); return lp ? { t1: lp.t1, chws: st.header.chws } : null; }, i);
    ok(v && v.t1 >= v.chws - 1e-9, `CU5 loop ${i}: secondary supply ${v && v.t1} below primary CHWS ${v && v.chws}`);
  }
  ok(errs.length === 0, `CU6 page errors: ${errs.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL conv chiller units — ${fails.length} finding(s)`); fails.slice(0, 40).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log('PASS conv chiller units — CU1-CU6: degree signs in SI and IP, differences in K / °F, every dialog value traced or marked SIM, secondary >= primary');
