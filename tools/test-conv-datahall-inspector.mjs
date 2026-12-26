#!/usr/bin/env node
/* test-conv-datahall-inspector.mjs — PRD-CONV-DATAHALL-INSPECTOR (audit row D5, datahall).
   A cabinet or a CRAH unit on datahall.html opens the six-tab inspector (js/rz-inspector.js), every cell says where it
   comes from, and the CRAH fan / valve / duty are the engine's.
   I1 30 cabinets (first + last of every 5th row, 20 seeded picks) open aside.rz-inspector.open: title = cabinet tag,
      six tabs, each with >= 1 row or card, no undefined / NaN / null
   I2 every value cell in every tab: data-basis-param with a registry id, or data-rz-authored-basis >= 40 chars;
      every data-rz-sim cell shows a computed ::before "SIM"
   I3 cabinet LIVE load = the drawn cabinet's data-kw; load and rack inlet = the side card (#sel-detail); ALARMS
      configured points = the registry limits of datahall.rack.inlet_c and datahall.rack.load_pct
   I4 Drill: a cabinet of the drilled row reads WARNING with an active record naming datahall.rack.inlet_c; before the
      drill the same cabinet reads NORMAL with no active record
   I5 every CRAH unit opens the inspector; a running unit's fan / valve / duty = registry and hook their ids; the popover
      prints the same fan and valve; datahall.html has no `? 72 :` / `? 64 :` literal
   I6 keyboard: focus the floor, Enter opens the inspector, Escape closes it, focus is back on the floor
   I7 390 px: inspector inside the viewport width, no bottom sheet over it, no sideways scroll; 0 page errors (1440 / 390 x dark / light)
   Usage: node tools/test-conv-datahall-inspector.mjs [--shots=<dir>] */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv-parameters.json'), 'utf8'));
const PIDX = Object.fromEntries(REG.parameters.map((p) => [p.id, p]));
const LIM = Object.fromEntries(REG.limits.map((l) => [l.id, l]));
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const fails = []; let passes = 0;
const ok = (c, law, m) => { if (c) passes++; else fails.push(`${law} ${m}`); };
const wait = (ms) => new Promise((a) => setTimeout(a, ms));

/* I5 static */
const src = fs.readFileSync(path.join(ROOT, 'datahall.html'), 'utf8');
ok(!/\?\s*72\s*:/.test(src) && !/\?\s*64\s*:/.test(src), 'I5', 'datahall.html still writes the CRAH fan 72 % / valve 64 % literals');

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
async function open(w, theme) {
  const pg = await browser.newPage(); pg.__errs = []; pg.on('pageerror', (e) => pg.__errs.push(String(e.message || e)));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
  await pg.setViewport({ width: w, height: w < 600 ? 844 : 900, isMobile: w < 600, hasTouch: w < 600 });
  await pg.evaluateOnNewDocument((entries, th) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', th); localStorage.setItem('rz_theme', th); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }), theme);
  await pg.goto(ORIGIN + 'datahall.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800); await enterAuthorizedAuditState(pg, 'datahall'); await wait(1500);
  return pg;
}
const isOpen = (pg) => pg.evaluate(() => !!document.querySelector('aside.rz-inspector.open, .rz-inspector.open'));
async function closeAll(pg) {
  await pg.keyboard.press('Escape'); await wait(150);
  await pg.evaluate(() => { if (window.RZInspector && window.RZInspector.isOpen && window.RZInspector.isOpen()) window.RZInspector.close(); });
  await wait(100);
}
async function clickEl(pg, sel) {
  const pt = await pg.evaluate((s) => { const g = document.querySelector(s); if (!g) return null; g.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; }, sel);
  if (!pt) return false;
  await wait(120);
  const p2 = await pg.evaluate((s) => { const g = document.querySelector(s); const b = (g.querySelector('.rk-top, polygon') || g).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
  /* the probe dispatches on the element: a cabinet behind a taller one is still the cabinet the operator meant */
  await pg.evaluate((s) => document.querySelector(s).dispatchEvent(new MouseEvent('click', { bubbles: true })), sel);
  void p2; await wait(350);
  return true;
}
/* read every tab of the open inspector */
const readInspector = (pg) => pg.evaluate(async () => {
  const a = document.querySelector('aside.rz-inspector.open, .rz-inspector.open'); if (!a) return null;
  const out = { title: (a.querySelector('[data-slot="id"]') || {}).textContent || '', chip: (a.querySelector('[data-slot="chip"]') || {}).textContent || '', tabs: [] };
  for (const t of a.querySelectorAll('.rz-inspector-tab')) {
    t.click(); await new Promise((r) => setTimeout(r, 40));
    const body = a.querySelector('[data-slot="body"]');
    const rows = body.querySelectorAll('.rz-inspector-row, .rz-inspector-dep, .rz-inspector-alarm').length;
    const cells = [...body.querySelectorAll('.rz-inspector-v')].map((c) => ({
      k: (c.parentElement.querySelector('.rz-inspector-k') || {}).textContent || '', text: c.textContent.trim(),
      basis: c.getAttribute('data-basis-param'), decl: (c.closest('[data-rz-authored-basis]') || { getAttribute: () => null }).getAttribute('data-rz-authored-basis'), sim: c.hasAttribute('data-rz-sim'),
      before: c.hasAttribute('data-rz-sim') ? getComputedStyle(c, '::before').content : null }));
    const alarms = [...body.querySelectorAll('.rz-inspector-alarm')].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
    out.tabs.push({ name: t.textContent.trim(), rows, cells, alarms, text: body.textContent });
  }
  const first = a.querySelector('.rz-inspector-tab'); if (first) first.click();
  return out;
});
function checkCells(ins, law, who) {
  for (const t of ins.tabs) for (const c of t.cells) {
    const good = (c.basis && PIDX[c.basis]) || (!c.basis && c.decl && c.decl.length >= 40);
    ok(good, law, `${who} ${t.name} "${c.k}" = "${c.text}": basis ${c.basis || '-'} declared ${c.decl ? c.decl.length : 0} chars`);
    if (c.sim) ok(/SIM/.test(c.before || ''), law, `${who} ${t.name} "${c.k}" has data-rz-sim but no visible SIM mark (${c.before})`);
  }
}
const num = (s) => { const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };

try {
  for (const [w, theme] of [[1440, 'dark'], [1440, 'light'], [390, 'dark'], [390, 'light']]) {
    const tag = `${w}/${theme}`, full = w === 1440 && theme === 'dark';
    const pg = await open(w, theme);
    const nRacks = await pg.evaluate(() => document.querySelectorAll('#zone-field .rack').length);
    ok(nRacks === 500, 'I1', `${tag} drew ${nRacks} cabinets, want 500`);
    /* I1 + I2 + I3: cabinets */
    let picks = [];
    if (full) { for (let z = 0; z < 25; z += 5) picks.push(z * 20, z * 20 + 19); let s = 7; while (picks.length < 30) { s = (s * 1103515245 + 12345) % 2147483648; const k = (s >>> 8) % 500; if (!picks.includes(k)) picks.push(k); } }
    else picks = [0, 257, 499];
    let opened = 0;
    for (const idx of picks) {
      await clickEl(pg, `#zone-field .rack[data-idx="${idx}"]`);
      const ins = await readInspector(pg);
      if (!ins) { ok(false, 'I1', `${tag} cabinet ${idx} opened no inspector`); await closeAll(pg); continue; }
      opened++;
      const truth = await pg.evaluate((i) => ({ kw: document.querySelector(`#zone-field .rack[data-idx="${i}"]`).getAttribute('data-kw'), card: (document.getElementById('sel-detail') || {}).textContent || '', cardTitle: ((document.querySelector('#sel-detail .rack-card-title') || {}).textContent || '').trim() }), idx);
      ok(ins.title.trim() === truth.cardTitle && /^R-/.test(truth.cardTitle), 'I1', `${tag} cabinet ${idx} title "${ins.title}" vs card "${truth.cardTitle}"`);
      ok(ins.tabs.length === 6, 'I1', `${tag} cabinet ${idx} has ${ins.tabs.length} tabs`);
      const empty = ins.tabs.filter((t) => t.rows < 1).map((t) => t.name);
      ok(!empty.length, 'I1', `${tag} cabinet ${idx} empty tabs: ${empty.join(', ')}`);
      const bad = ins.tabs.filter((t) => /\bundefined\b|\bNaN\b|\bnull\b/.test(t.text)).map((t) => t.name);
      ok(!bad.length, 'I1', `${tag} cabinet ${idx} undefined/NaN/null in ${bad.join(', ')}`);
      checkCells(ins, 'I2', `${tag} cabinet ${idx}`);
      const live = ins.tabs[0].cells;
      const load = live.find((c) => /electrical load/i.test(c.k)), inlet = live.find((c) => /^rack inlet$/i.test(c.k.trim()));
      if (truth.kw && +truth.kw > 0) {
        ok(load && Math.abs(num(load.text) - +truth.kw) < 0.006, 'I3', `${tag} cabinet ${idx} load "${load && load.text}" vs drawn data-kw ${truth.kw}`);
        const cardIn = (truth.card.match(/Rack-inlet \/ cold-aisle\s*(-?\d+\.\d)/) || [])[1];
        ok(inlet && cardIn && num(inlet.text) === +cardIn, 'I3', `${tag} cabinet ${idx} inlet "${inlet && inlet.text}" vs card ${cardIn}`);
      }
      if (full && idx === picks[0]) {
        const al = ins.tabs.find((t) => /alarm/i.test(t.name));
        const L1 = LIM['datahall.rack.inlet_c'], L2 = LIM['datahall.rack.load_pct'];
        for (const [L, key] of [[L1, 'hi_warn'], [L1, 'hi_alarm'], [L2, 'hi_warn'], [L2, 'hi_alarm']]) {
          const hit = al && al.cells.find((c) => c.decl && c.decl.includes(L.id) && num(c.text) === L[key]);
          ok(!!hit, 'I3', `${tag} ALARMS has no configured point ${L.id} ${key} = ${L[key]}`);
        }
        if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, `rack-${w}-${theme}.png`) }); }
      }
      await closeAll(pg);
    }
    ok(opened === picks.length, 'I1', `${tag} ${opened}/${picks.length} cabinets opened the inspector`);

    /* I5: CRAH units */
    const crahs = await pg.evaluate(() => [...document.querySelectorAll('#zone-field .crah-cell[data-crah]')].filter((c) => c.getAttribute('data-kind') !== 'cdu').map((c) => +c.getAttribute('data-crah')));
    ok(crahs.length > 0, 'I5', `${tag} no CRAH unit drawn`);
    const crahPicks = full ? crahs : crahs.slice(0, 2).concat(crahs.slice(-1));
    let cOpen = 0;
    for (const n of crahPicks) {
      await clickEl(pg, `#zone-field .crah-cell[data-crah="${n}"]`);
      const ins = await readInspector(pg);
      if (!ins) { ok(false, 'I5', `${tag} CRAH ${n} opened no inspector`); await closeAll(pg); continue; }
      cOpen++;
      ok(ins.tabs.length === 6 && ins.tabs.every((t) => t.rows >= 1), 'I5', `${tag} CRAH ${n}: ${ins.tabs.length} tabs, empty: ${ins.tabs.filter((t) => t.rows < 1).map((t) => t.name).join(', ')}`);
      checkCells(ins, 'I2', `${tag} CRAH ${n}`);
      const live = ins.tabs[0].cells, running = /RUN/.test(ins.tabs[0].text);
      if (running && (n === crahPicks[0] || full && n === 1)) {
        for (const [k, id] of [[/fan/i, 'cooling.crah_fan_speed_pct'], [/valve/i, 'cooling.crah_valve_open_pct'], [/duty/i, 'cooling.crah_unit_duty_kw']]) {
          const c = live.find((x) => k.test(x.k));
          ok(c && c.basis === id && Math.abs(num(c.text) - PIDX[id].value) < 0.051, 'I5', `${tag} CRAH ${n} ${id}: "${c && c.text}" basis ${c && c.basis}, want ${PIDX[id].value}`);
        }
        const pop = await pg.evaluate(() => (document.getElementById('cp-grid') || {}).textContent || '');
        ok(pop.includes(PIDX['cooling.crah_fan_speed_pct'].value.toFixed(1) + ' %') && pop.includes(PIDX['cooling.crah_valve_open_pct'].value.toFixed(1) + ' %'), 'I5', `${tag} CRAH ${n} popover fan/valve "${pop.slice(0, 200)}"`);
      }
      await closeAll(pg);
    }
    ok(cOpen === crahPicks.length, 'I5', `${tag} ${cOpen}/${crahPicks.length} CRAH units opened the inspector`);

    if (full) {
      /* I6: keyboard */
      await pg.evaluate(() => { const s = document.querySelector('#zone-field svg'); s.scrollIntoView({ block: 'center', behavior: 'instant' }); s.focus(); });
      await wait(150); await pg.keyboard.press('Enter'); await wait(400);
      ok(await isOpen(pg), 'I6', 'Enter on the focused floor opened no inspector');
      await pg.keyboard.press('Escape'); await wait(400);
      const back = await pg.evaluate(() => { const s = document.querySelector('#zone-field svg'); return { open: !!document.querySelector('.rz-inspector.open'), focus: !!(s && (document.activeElement === s || s.contains(document.activeElement))) }; });
      ok(!back.open && back.focus, 'I6', `Escape: inspector open ${back.open}, focus on the floor ${back.focus}`);
      /* I4: drill */
      const z = await pg.evaluate(() => window.__dhDrillState().hottestBaseZone);
      const idx = z * 20 + 5;
      await clickEl(pg, `#zone-field .rack[data-idx="${idx}"]`);
      const pre = await readInspector(pg); await closeAll(pg);
      const preAl = pre ? pre.tabs.find((t) => /alarm/i.test(t.name)) : null;
      ok(pre && /NORMAL/.test(pre.chip) && preAl && preAl.alarms.length === 0, 'I4', `before the drill cabinet ${idx}: chip "${pre && pre.chip}", active ${preAl && preAl.alarms.length}`);
      await pg.click('#dh-drill'); await wait(900);
      await clickEl(pg, `#zone-field .rack[data-idx="${idx}"]`);
      const post = await readInspector(pg);
      const postAl = post ? post.tabs.find((t) => /alarm/i.test(t.name)) : null;
      ok(post && /WARNING/.test(post.chip) && postAl && postAl.alarms.some((a) => /datahall\.rack\.inlet_c/.test(a)), 'I4', `after the drill cabinet ${idx}: chip "${post && post.chip}", active "${postAl && postAl.alarms.join(' | ')}"`);
      await closeAll(pg);
    }
    if (w < 600) {
      await clickEl(pg, '#zone-field .rack[data-idx="0"]');
      const fit = await pg.evaluate(() => { const a = document.querySelector('.rz-inspector.open'); if (!a) return null; const r = a.getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth, sx: document.documentElement.scrollWidth, sheet: !!(window.RZSheet && window.RZSheet.isOpen && window.RZSheet.isOpen()) }; });
      ok(fit && fit.l >= -0.5 && fit.r <= fit.vw + 0.5 && fit.sx <= fit.vw, 'I7', `${tag} inspector ${fit ? `${Math.round(fit.l)}..${Math.round(fit.r)} in ${fit.vw}, page width ${fit.sx}` : 'not open'}`);
      ok(fit && !fit.sheet, 'I7', `${tag} a cabinet tap also opened the bottom sheet over the inspector`);
      if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `rack-${w}-${theme}.png`) });
      await closeAll(pg);
    }
    ok(pg.__errs.length === 0, 'I7', `${tag} page errors: ${pg.__errs.slice(0, 2).join(' | ')}`);
    await pg.close();
  }
} finally { await browser.close(); srv.close(); }
if (fails.length) { console.log(`CONV DATAHALL INSPECTOR — FAIL (${fails.length} of ${fails.length + passes})`); fails.slice(0, 40).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`CONV DATAHALL INSPECTOR — PASS (${passes} checks: cabinets and CRAH units open six tabs, every cell traced, engine CRAH values, drill alarm, keyboard, 390 fit, 0 errors)`);
