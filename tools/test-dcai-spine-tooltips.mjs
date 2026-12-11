#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 17 — the telemetry spine shows one figure per row; the rest is in the tooltip
   TS1  at 1440 and 1280 px on the DC Dashboard: no value cell of the left rail (aside.side .rw .v) or the right rail
        (.ai-dashboard-rail table td:last-child; not the basis index) wraps to a second line
   TS2  each of the 11 composite cells prints its short figure, equal to the engine (window.DHE)
   TS3  each cell's tooltip holds the figures dropped from the cell, equal to the engine
   TS4  each cell is still a basis button (role="button", data-basis-param)
   TS5  visible words in the two rails (printed: words now, and the cap the branch must stay under)
   TS6  0 page errors
   Red on 791c1d367: 8 cells wrap at 1440, 10 cells have no tooltip, the cells print the composite strings. */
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
const WORD_CAP = 110; /* the two rails print 106 words on the branch, 158 on 791c1d367 */

async function open(width) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  await pg.setViewport({ width, height: 900, deviceScaleFactor: 1 });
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
  await wait(4500); /* one page tick (3 s) and one KPI tick (4 s) have run */
  return pg;
}

const read = () => {
  const D = window.DHE;
  const g = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const c = (id) => { const e = document.getElementById(id); return e ? { t: e.textContent.trim(), tip: e.getAttribute('title') || '', btn: e.getAttribute('role') === 'button' && e.hasAttribute('data-basis-param') } : null; };
  /* A18: rail rows may be taller than one line (the rail fills the picture's height), so count the text's own line boxes, not the cell height */
  const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => Math.round(r.top))).size; };
  const cells = [...document.querySelectorAll('aside.side .rw .v'), ...document.querySelectorAll('.ai-dashboard-rail table td:last-child')]
    .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const wrapped = cells.filter((e) => lines(e) > 1).map((e) => '#' + (e.id || e.className) + ' "' + e.textContent.trim() + '"');
  const words = cells.reduce((a, e) => a + e.textContent.trim().split(/\s+/).filter(Boolean).length, 0);
  const nrm = (D.upsLoadPct / 2).toFixed(0), fail = D.upsLoadPct.toFixed(0);
  return {
    D: { g1: g(D.gensetFacNplus1), gmw: D.gensetMW, gN: D.gensetFacN, gR: D.gensetRedundancy, cR: D.cduRunning, cI: D.cduInstalled, model: D.cduModel,
      chR: D.chillersRunning, chI: D.chillersInstalled, chW: D.chillersWorst, amb: D.pueWorstAmbientC, tx: g(D.txTotal), txM: D.txRatingMVA, txF: D.txPerFeedHall,
      upsF: g(D.upsFramesTotal / 2), upsM: D.upsRatingMW, topo: D.upsTopology, upsPct: (Math.round(D.upsLoadPct * 10) / 10) + '%', upsHall: D.upsFramesPerFeedHall,
      cduF: g(D.cduInstalledFacility), dryR: D.dryCoolersRunning, dryI: D.dryCoolersInstalled, dryK: g(D.dryCoolerRating), crahF: g(window.RZDatahallCurrentAuthority().snapshot.equipment.crah_installed_facility),
      crahA: D.crahActive, crahI: D.crahInstalled, nrm, fail },
    c: Object.fromEntries(['sUA', 'sUB', 'sGen', 'sCDU', 'sCH', 'dkTx', 'dkUps', 'dkGen', 'dkCdu', 'dkChl', 'dkDry', 'dkCrah'].map((id) => [id, c(id)])),
    wrapped, words, n: cells.length,
  };
};
const has = (s, ...parts) => parts.every((p) => String(s).includes(String(p)));

for (const W of [1440, 1280]) {
  const pg = await open(W);
  if (process.env.TS1_MUTATE) await pg.evaluate(() => { const e = document.getElementById('dkTx'); e.style.whiteSpace = 'normal'; e.style.fontSize = '60px'; });
  const r = await pg.evaluate(read);
  const D = r.D, C = r.c;
  ok('TS1', r.wrapped.length === 0, `${W}: ${r.wrapped.length} of ${r.n} rail value cells wrap: ${r.wrapped.slice(0, 7).join(' | ')}`);
  ok('TS5', r.words <= WORD_CAP, `${W}: ${r.words} words in the two rails (cap ${WORD_CAP})`);
  console.log(`  · TS5 ${W}: ${r.words} words in ${r.n} rail value cells`);
  if (W === 1440) {
    const want = {
      sUA: [`${D.nrm}% / ${D.fail}%`, [D.nrm + '%', D.fail + '%', D.upsHall + ' × ' + D.upsM + ' MW', D.topo]],
      sUB: [`${D.nrm}% / ${D.fail}%`, [D.nrm + '%', D.fail + '%', D.upsHall + ' × ' + D.upsM + ' MW', D.topo]],
      sGen: [`${D.g1} × ${D.gmw} MW`, [D.gN + ' duty', D.gR, 'facility']],
      sCDU: [`${D.cR} / ${D.cI}`, [D.cR + ' duty', D.cI + ' installed', D.model]],
      sCH: [`${D.chR} / ${D.chI}`, [D.chR + ' running', D.chI + ' installed', 'facility']],
      dkTx: [`${D.tx} × ${D.txM} MVA`, [D.txF + ' per feed per hall']],
      dkUps: [`${D.upsF} × ${D.upsM} MW`, ['per feed', D.topo, D.upsPct]],
      dkGen: [`${D.g1} × ${D.gmw} MW`, [D.gN + ' duty', D.gR, 'facility']],
      dkCdu: [`${D.cduF}`, [D.cduF + ' installed', D.cR + ' duty', '= ' + D.cI, D.model]],
      dkChl: [`${D.chR} / ${D.chI}`, [D.chR + ' running', D.chW + ' at the ' + D.amb + ' °C', D.chI + ' installed']],
      dkDry: [`${D.dryR} / ${D.dryI}`, [D.dryR + ' running', D.dryI + ' installed', D.dryK + ' kW']],
      dkCrah: [`${D.crahF}`, [D.crahF + ' installed', D.crahA + ' / ' + D.crahI + ' per hall']],
    };
    for (const [id, [txt, tipParts]] of Object.entries(want)) {
      const c = C[id];
      ok('TS2', c && c.t === txt, `#${id} prints "${c && c.t}", want "${txt}"`);
      ok('TS3', c && has(c.tip, ...tipParts), `#${id} tooltip "${c && c.tip.replace(/\n/g, ' / ')}" lacks one of ${JSON.stringify(tipParts)}`);
      ok('TS4', c && c.btn, `#${id} is no longer a basis button`);
    }
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/ts-dash-${W}.png` });
  }
  ok('TS6', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI telemetry spine tooltips — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI telemetry spine tooltips — ${checks} checks`);
