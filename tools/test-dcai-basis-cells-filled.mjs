#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 16 — every basis cell shows its engine value
   BF1  at 1440 px, after every tab has been opened: every [data-basis-param] cell whose engine value is not null
        reads a value, not "—"
   BF2  the Rack summary equals the rails: #rdItHall = #sPit, #rdDensity = the Room Layout rail's IT density cell
   BF3  at 1440 and 390 px, on every tab: no visible leaf cell reads "—" 300 ms after entry and a value 4.5 s later
   BF4  0 page errors
   EP1  at 1440 and 390 px, on every tab: no painted box (background or border, at least 40 x 24 px) inside the page
        body shows nothing: no visible text, no drawing, no control
   EP3  at 1440 and 390 px, on every tab: no detail box (.rz-ops-detail) that holds text or a shown element is hidden
        by the empty-box rule (its own text, e.g. "Evaluating the locked 2N topology…", counts)
   EP2  at 1440 px, an alarm record opened from the history is shown in #alarmDetail (the box is drawn again)
   Red on a3f000239: #rdItHall and #rdDensity carried data-basis-param without data-dcai-fill and read "—" forever;
   #platformStudyDetail (Rack) and #alarmDetail (Alarms) were empty 72 px panels once the declutter pass hid their
   caption and eyebrow. BF3 red on 64f47bfe1 (Data Hall tiles, fixed in Amendment 15). */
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

/* visible leaf cells reading a dash, keyed by a stable path */
const blanks = () => {
  const out = [];
  document.querySelectorAll('body *').forEach((e) => {
    if (e.children.length) return;
    const t = (e.textContent || '').trim();
    if (!/^(—|–|-|--)$/.test(t)) return;
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const path = []; let p = e;
    for (let i = 0; i < 4 && p; i++) { path.push(p.id ? '#' + p.id : p.tagName.toLowerCase()); p = p.parentElement; }
    out.push(path.reverse().join('>') + '@' + Math.round(r.x) + ',' + Math.round(r.y + scrollY));
  });
  return out;
};
/* painted boxes with nothing visible inside */
const empties = () => {
  const out = [];
  document.querySelectorAll('.mn *').forEach((e) => {
    const r = e.getBoundingClientRect(); if (r.width < 40 || r.height < 24) return;
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !(parseFloat(cs.borderTopWidth) > 0) && !(parseFloat(cs.borderLeftWidth) > 0)) return;
    if (/^(svg|canvas|img|input|select|textarea|button|iframe|video|td|th|tr|table|tbody|thead)$/i.test(e.tagName) || e.closest('svg')) return;
    if ([...e.querySelectorAll('svg,canvas,img,input,select,textarea,button,iframe')].some((m) => { const q = m.getBoundingClientRect(); return q.width > 2 && q.height > 2; })) return;
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const p = n.parentElement; if (!p.getClientRects().length) continue;
      const pc = getComputedStyle(p); if (pc.visibility !== 'hidden' && pc.opacity !== '0') return;
    }
    out.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || '').split(' ')[0]) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  });
  return out;
};
/* detail boxes that hold something but are not drawn */
const swallowed = () => [...document.querySelectorAll('.pn.on .rz-ops-detail, .pn.active .rz-ops-detail, .mn .rz-ops-detail')].filter((d) => {
  if (!d.closest('.pn') || getComputedStyle(d.closest('.pn')).display === 'none') return false;
  if (getComputedStyle(d).display !== 'none') return false;
  const own = [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const shown = [...d.children].some((c) => !c.hidden);
  return own || shown;
}).map((d) => '#' + (d.id || d.className));
const tabsOf = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tabs [data-t]')].map((b) => b.dataset.t));
const enter = (pg, t) => pg.evaluate((t) => document.querySelector('#tabs [data-t="' + t + '"]').click(), t);

/* BF3 on both widths */
for (const W of [1440, 390]) {
  const pg = await open(W);
  for (const t of await tabsOf(pg)) {
    await enter(pg, t); await wait(300);
    const a = await pg.evaluate(blanks);
    await wait(4200);
    const b = await pg.evaluate(blanks);
    const late = a.filter((x) => !b.includes(x));
    const sw = await pg.evaluate(swallowed);
    ok('EP3', sw.length === 0, `${W} ${t}: ${sw.length} detail boxes with content are hidden: ${[...new Set(sw)].join(' ')}`);
    const em = await pg.evaluate(empties);
    ok('EP1', em.length === 0, `${W} ${t}: ${em.length} painted boxes show nothing: ${em.slice(0, 4).join(' | ')}`);
    ok('BF3', late.length === 0, `${W} ${t}: ${late.length} cells read "—" on entry and a value later: ${late.slice(0, 4).join(' ')}`);
  }
  ok('BF4', pg.errors.length === 0, `${W}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  if (W === 390) { await pg.close(); continue; }

  /* BF1 + BF2 after every tab has been opened at 1440 */
  const r = await pg.evaluate(() => {
    const A = window.RZDatahallCurrentAuthority && window.RZDatahallCurrentAuthority();
    const S = A && A.snapshot;
    const at = (id) => id.split('.').reduce((o, k) => (o == null ? undefined : o[k]), S);
    const bad = [], nulls = [];
    let n = 0;
    document.querySelectorAll('[data-basis-param]').forEach((e) => {
      n++;
      if (!/^(—|–|-|--)$/.test(e.textContent.trim())) return;
      const v = at(e.dataset.basisParam);
      (v === null ? nulls : bad).push((e.id || e.tagName.toLowerCase()) + ' ' + e.dataset.basisParam + ' = ' + v);
    });
    const txt = (sel) => { const e = document.querySelector(sel); return e ? e.textContent.trim() : null; };
    return {
      snap: !!S, n, bad, nulls,
      itHall: txt('#rdItHall'), sPit: txt('#sPit'),
      dens: txt('#rdDensity'), densRail: txt('.rw [data-basis-param="geometry.it_density_kw_per_m2"]'),
    };
  });
  ok('BF1', r.snap && r.n > 500, `engine snapshot ${r.snap}, ${r.n} basis cells`);
  ok('BF1', r.bad.length === 0, `${r.bad.length} basis cells read "—" with an engine value: ${r.bad.slice(0, 4).join(' | ')}`);
  ok('BF2', r.itHall && r.itHall === r.sPit, `Rack IT / hall "${r.itHall}", rail "${r.sPit}"`);
  ok('BF2', r.dens && r.dens === r.densRail, `Gross IT density "${r.dens}", rail "${r.densRail}"`);
  await enter(pg, 'alarms'); await wait(1200);
  const ad = await pg.evaluate(async () => {
    const b = document.querySelector('#alarmResultsBody button'); if (!b) return { btn: false };
    b.click(); await new Promise((r) => setTimeout(r, 300));
    const d = document.getElementById('alarmDetail'), q = d.getBoundingClientRect();
    return { btn: true, h: Math.round(q.height), dd: d.querySelectorAll('dd').length, disp: getComputedStyle(d).display };
  });
  ok('EP2', ad.btn && ad.disp !== 'none' && ad.h > 40 && ad.dd >= 8, `alarm record detail: ${JSON.stringify(ad)}`);
  if (SHOTS) {
    await enter(pg, 'rack'); await wait(1200);
    await pg.evaluate(() => document.getElementById('rackDensitySummary').scrollIntoView({ block: 'center' }));
    await wait(300);
    await pg.screenshot({ path: `${SHOTS}/bf2-rack-summary-${W}.png` });
  }
  await pg.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI basis cells filled — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI basis cells filled — ${checks} checks`);
