#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 14 — labels stay apart; every drawing on a tab is measured
   LA2  at 1440 px, on every tab, every visible drawing (svg with an id and 10 or more visible labels) is named in the
        drawing register (tools/lib/cockpit-tabs.mjs TAB_SETS['datahallAI.html'].diagrams), so the collision, clip
        and legibility gates measure it
   LA1  the drawings this gate finds have 0 label collisions at 1440 px (same rule as test-conv-geometry G1:
        overlap > 1.5 px both ways, labels of one node exempt from each other)
   RL   at 1440 and 1280 px, every visible rail row (.sb .rw): the value's text starts >= 6 px right of the label's text,
        and the label is one line
   PE   0 page errors
   Red on 5ad1cab63: hmiCoolOverSvg, hmiCoolPlantSvg, hmiCoolRowsSvg and hmiFloorPlanSvg unnamed; PRESSURISATION x
   DEGASSER twice on DH-M-101; "GenSet171 x 4 MW" (label and value 0 px apart) on the left rail. */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';
import { TAB_SETS } from './lib/cockpit-tabs.mjs';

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
      localStorage.setItem('theme', 'light'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="dash"]'); if (b) b.click(); });
  await wait(2500);
  return pg;
}

const REG = new Set(TAB_SETS['datahallAI.html'].diagrams.map((d) => d.selector));
const tab = async (pg, t) => { await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); window.scrollTo(0, 0); }, t); await wait(2500); };

const pg = await open(1440);
const tabs = await pg.evaluate(() => [...document.querySelectorAll('#tabs [data-t]')].map((b) => b.getAttribute('data-t')));
ok('LA2', tabs.length >= 10, `${tabs.length} tabs, want >= 10`);
let seen = 0;
for (const t of tabs) {
  await tab(pg, t);
  const svgs = await pg.evaluate(() => {
    const out = [];
    document.querySelectorAll('svg[id]').forEach((svg) => {
      if (!svg.checkVisibility() || svg.getBoundingClientRect().width < 200) return;
      const tx = [...svg.querySelectorAll('text')].filter((e) => e.checkVisibility() && e.textContent.trim())
        .map((e) => ({ t: e.textContent.trim().slice(0, 24), g: e.closest('g[data-node],g[id]'), b: e.getBoundingClientRect() })).filter((x) => x.b.width > 0.5);
      if (tx.length < 10) return;
      const col = [];
      for (let i = 0; i < tx.length; i++) for (let j = i + 1; j < tx.length; j++) {
        if (tx[i].g && tx[i].g === tx[j].g) continue;
        const a = tx[i].b, b = tx[j].b, x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1.5 && y > 1.5) col.push(tx[i].t + ' x ' + tx[j].t);
      }
      out.push({ id: svg.id, n: tx.length, col });
    });
    return out;
  });
  for (const s of svgs) {
    seen++;
    ok('LA2', REG.has('#' + s.id), `tab ${t}: drawing #${s.id} (${s.n} labels) is not in the drawing register`);
    ok('LA1', s.col.length === 0, `tab ${t}: #${s.id} ${s.col.length} label collisions: ${s.col.slice(0, 3).join('; ')}`);
  }
}
ok('LA2', seen >= 8, `${seen} drawings found across the tabs, want >= 8`);
if (SHOTS) { await tab(pg, 'cool'); await pg.evaluate(() => { const e = document.getElementById('hmiCoolOverSvg'); if (e) e.scrollIntoView({ block: 'center' }); }); await wait(600); await pg.screenshot({ path: SHOTS + '/la1-cool-overview-1440.png' }); }
ok('PE', pg.errors.length === 0, `page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
await pg.close();

for (const W of [1440, 1280]) {
  const p = await open(W);
  const r = await p.evaluate(() => {
    const bad = []; let n = 0;
    document.querySelectorAll('.sb .rw').forEach((row) => {
      const l = row.querySelector('.l'), v = row.querySelector('.v');
      if (!l || !v || !row.checkVisibility()) return;
      const a = l.getBoundingClientRect(), b = v.getBoundingClientRect();
      if (a.width < 1 || b.width < 1) return;
      n++;
      /* the label's text lines (a flex item stretches to the row, so its box height says nothing) */
      const rg = document.createRange(); rg.selectNodeContents(l);
      const lines = new Set([...rg.getClientRects()].map((q) => Math.round(q.top))).size;
      const rv = document.createRange(); rv.selectNodeContents(v);
      const vl = Math.min(...[...rv.getClientRects()].map((q) => q.left));
      const lr = Math.max(...[...rg.getClientRects()].map((q) => q.right));
      const gap = vl - lr;
      if (gap < 6 || lines > 1) bad.push(`"${l.textContent.trim()}" gap ${gap.toFixed(1)} px, label ${lines} lines`);
    });
    return { n, bad };
  });
  ok('RL', r.n >= 30, `${W}: ${r.n} rail rows measured, want >= 30`);
  ok('RL', r.bad.length === 0, `${W}: ${r.bad.length} rail rows run label into value: ${r.bad.slice(0, 4).join('; ')}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/rl-rail-${W}.png`, clip: { x: 0, y: 130, width: 200, height: 770 } });
  ok('PE', p.errors.length === 0, `${W}: page errors: ${p.errors.slice(0, 2).join(' | ')}`);
  await p.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI drawing coverage and labels apart — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI drawing coverage and labels apart — ${checks} checks`);
