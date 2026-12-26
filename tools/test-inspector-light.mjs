#!/usr/bin/env node
/**
 * PRD-INSPECTOR-LIGHT: the shared six-tab inspector (js/rz-inspector.js) follows the page theme.
 *
 *   L1 the panel follows the theme the page painted (<html data-theme="light"> = light): light = background
 *      luminance > 0.85 and title luminance < 0.10; otherwise background luminance < 0.05; setting the attribute with the
 *      panel open repaints it without a reopen. A page asked for light that paints dark is counted, never failed.
 *   L2 axe color-contrast 0 nodes inside aside.rz-inspector on each of the 6 tabs and in basis mode,
 *      light + dark, 1440 + 390, on the 8 cockpits that load the component
 *   L3 light: state text keeps its hue (run green, standby amber, fault red, maintenance cyan) at contrast >= 4.5;
 *      SIM mark >= 4.5; sparkline stroke >= 3 (non-text)
 *   L4 dark unchanged: computed colours pinned to 1.46.0; static: every themed rule in the three files is scoped
 *      [data-theme="light"]
 *   L5 datahallAI light: the setpoint block attaches inside the panel and is light (luminance > 0.85)
 *   L6 0 page errors; at 390 the panel fits the viewport width
 *
 * The fixture payload below exists to paint every class the component knows; it is opened through the page's own
 * RZInspector.openPayload. datahall.html also opens a real cabinet.
 *
 * Run: node tools/test-inspector-light.mjs [--only=page,page] [--shots=dir]
 */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const fails = []; let passes = 0;
const ok = (c, law, m) => { if (c) passes++; else fails.push(`${law} ${m}`); };
const wait = (ms) => new Promise((a) => setTimeout(a, ms));

/* L4 static: a themed rule is scoped [data-theme="light"], the attribute a cockpit with a light theme sets on <html>
   (datahallAI.html). The Conventional cockpits have no light theme today: they stay dark whatever is stored, so the
   panel must stay dark there too. L1 therefore compares the panel with the theme the PAGE actually painted. */
const FILES = ['js/rz-inspector.js', 'js/datahall-ai/sp-inspector.js', 'css/datahall-ai-operator.css'];
for (const f of FILES) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of s.matchAll(/([^{}'"]*\.rz-inspector[^{}'"]*)\{/g)) {
    for (const sel of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
      if (/data-theme/.test(sel)) ok(/^\[data-theme="light"\] /.test(sel), 'L4', `${f}: themed rule not scoped [data-theme="light"]: ${sel.slice(0, 90)}`);
    }
  }
}

const PAGES = [
  ['water-system', 'water-system'], ['fuel-system', 'fuel-system'], ['fire-system', 'fire-system'],
  ['chiller-plant', 'chiller-plant'], ['datahall', 'datahall'], ['ict', 'ict'], ['EPMS_Telemetry', 'epms'],
  ['datahallAI', 'dc-ai'],
].filter(([p]) => !ONLY || ONLY.split(',').includes(p));
const DCAI_CLASSES = [...new Set((fs.readFileSync(path.join(ROOT, 'js/rz-control-points.js'), 'utf8').match(/dcai:[a-z0-9_-]+/g) || []).map((x) => x.slice(5)))];

/* 1.46.0 dark computed colours (pinned from 886a3d1e0) */
const DARK_PIN = {
  title: 'rgb(241, 245, 249)', key: 'rgb(148, 163, 184)', value: 'rgb(226, 232, 240)', tabActive: 'rgb(125, 211, 252)',
  run: 'rgb(134, 239, 172)', standby: 'rgb(251, 191, 36)', fault: 'rgb(252, 165, 165)', maint: 'rgb(103, 232, 249)',
  sim: 'rgb(227, 166, 198)', panel: 'rgba(15, 23, 42, 0.97)',
};

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const AXE = fs.readFileSync(path.join(ROOT, 'tools/vendor/axe.min.js'), 'utf8');

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
async function open(page, ident, w, theme) {
  const pg = await browser.newPage(); pg.__errs = []; pg.on('pageerror', (e) => pg.__errs.push(String(e.message || e)));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
  await pg.setViewport({ width: w, height: w < 600 ? 844 : 900, isMobile: w < 600, hasTouch: w < 600 });
  await pg.evaluateOnNewDocument((entries, th) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', th); localStorage.setItem('rz_theme', th); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }), theme);
  await pg.goto(ORIGIN + page + '.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800); await enterAuthorizedAuditState(pg, ident); await wait(1500);
  await pg.addScriptTag({ content: AXE });
  return pg;
}

/* opens the fixture; returns the class id used (DC AI picks one holding setpoints) */
async function openFixture(pg, page) {
  return pg.evaluate((page, dcaiClasses) => {
    const decl = 'gate fixture for PRD-INSPECTOR-LIGHT: paints every inspector class, never shown to a visitor';
    let classId = 'gate-fixture';
    if (page === 'datahallAI' && window.RZControlPoints) classId = dcaiClasses.find((c) => window.RZControlPoints.forClass('dcai:' + c).some((r) => r.role === 'setpoint')) || classId;
    const basis = page === 'datahallAI' ? 'compute.compute_trays_facility' : 'hall.it_load_kw';
    const d = (label, text, extra) => Object.assign({ label, text, quality: 'declared', declared: decl }, extra || {});
    const series = Array.from({ length: 30 }, (_, i) => 24 + Math.sin(i / 4));
    const p = {
      classId, id: 'FIX-01', title: 'FIX-01 gate fixture', kind: 'fixture', label: 'gate',
      statusChip: { label: 'NORMAL', state: 'normal' },
      tabs: {
        live: [d('Run', 'RUN', { state: 'run' }), d('Standby', 'STBY', { state: 'standby' }), d('Fault', 'TRIP', { state: 'fault' }),
          d('Maint', 'LOTO', { state: 'maintenance' }), { label: 'Basis', text: '1', unit: 'kW', basis },
          d('Sim', '24.1', { quality: 'simulated', sim: true, unit: '°C' })],
        capacity: [d('Rating', '10', { unit: 'kW' })],
        deps: { upstream: [{ id: 'UP-1', label: 'Upstream one' }], downstream: [{ id: 'DN-1', label: 'Downstream one' }], edges: [] },
        alarms: [{ severity: 'HIGH', lifecycle: 'ACTIVE', tag: 'FIX-01', point: 'inlet', message: 'Inlet above limit' }],
        alarmPoints: [d('Inlet hi warn', '27', { unit: '°C' })],
        trend: { label: 'Inlet', unit: '°C', series, ref: 24, declared: decl },
        maint: [d('Survey', 'quarterly')],
      },
      actions: { openHmi: true, custom: [{ id: 'a1', label: 'Acknowledge', handler: 'none' }, { id: 'a2', label: 'Isolate', handler: 'none', tone: 'warn' }, { id: 'a3', label: 'Reset', handler: 'none', disabled: true }] },
      provenance: { engineVersion: 'fixture', scenarioId: 'gate', coolingScenarioId: 'gate', tick: 0, counts: { derived: 1, published: 0, simulated: 1, state: 4 } },
    };
    if (window.RZInspector.isOpen()) window.RZInspector.close();
    window.RZInspector.openPayload(p, { onNavigate: function () {} });
    return classId;
  }, page, DCAI_CLASSES);
}

const panelProbe = () => {
  const el = document.querySelector('aside.rz-inspector.open, .rz-inspector.open');
  if (!el) return null;
  const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = (c) => { const [r, g, b] = parse(c); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const cs = (s) => { const n = el.querySelector(s); return n ? getComputedStyle(n) : null; };
  const bg = getComputedStyle(el).backgroundColor;
  const title = cs('.rz-inspector-id');
  return { bg, bgLum: lum(bg), titleLum: title ? lum(title.color) : null, width: el.getBoundingClientRect().width, vw: innerWidth, docW: document.documentElement.scrollWidth };
};

async function tabs(pg) { return pg.evaluate(() => [...document.querySelectorAll('aside.rz-inspector .rz-inspector-tab')].map((b) => b.dataset.tab)); }
async function axeInPanel(pg) {
  return pg.evaluate(async () => {
    const r = await window.axe.run({ include: [['aside.rz-inspector']] }, { runOnly: ['color-contrast'] });
    return r.violations.flatMap((v) => v.nodes.map((n) => (n.target || []).join(' ') + ' :: ' + (n.any[0] && n.any[0].message || '').slice(0, 90)));
  });
}

let runs = 0; const darkOnly = new Set();
try {
  for (const [page, ident] of PAGES) for (const theme of ['light', 'dark']) for (const w of [1440, 390]) {
    const tag = `${page} ${theme} ${w}`;
    const pg = await open(page, ident, w, theme); runs++;
    const has = await pg.evaluate(() => !!(window.RZInspector && window.RZInspector.openPayload));
    ok(has, 'L2', `${tag}: RZInspector not loaded`);
    if (!has) { await pg.close(); continue; }
    const pageLight = await pg.evaluate(() => document.documentElement.getAttribute('data-theme') === 'light');
    if (theme === 'light' && !pageLight) darkOnly.add(page);
    const classId = await openFixture(pg, page); await wait(400);
    const pr = await pg.evaluate(panelProbe);
    ok(!!pr, 'L1', `${tag}: inspector did not open`);
    if (!pr) { await pg.close(); continue; }
    if (pageLight) {
      ok(pr.bgLum > 0.85, 'L1', `${tag}: panel background ${pr.bg} (luminance ${pr.bgLum.toFixed(3)}) is not light`);
      ok(pr.titleLum !== null && pr.titleLum < 0.10, 'L1', `${tag}: title luminance ${pr.titleLum && pr.titleLum.toFixed(3)} is not dark text`);
    } else {
      ok(pr.bgLum < 0.05, 'L1', `${tag}: dark panel background luminance ${pr.bgLum.toFixed(3)}`);
    }
    if (w === 390) ok(pr.width <= pr.vw + 0.5 && pr.docW <= pr.vw + 1, 'L6', `${tag}: panel ${pr.width} / document ${pr.docW} wider than ${pr.vw}`);

    /* L3 / L4 on the live tab */
    const col = await pg.evaluate(() => {
      const el = document.querySelector('aside.rz-inspector');
      const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const L = (c) => { const [r, g, b] = parse(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
      const bgc = parse(getComputedStyle(el).backgroundColor);
      const bgRgb = bgc.length === 4 ? bgc.slice(0, 3).map((v) => v * bgc[3] + 255 * (1 - bgc[3])) : bgc.slice(0, 3);
      const bgL = L(`rgb(${bgRgb.join(',')})`);
      const cr = (c) => { const l = L(c); return (Math.max(l, bgL) + 0.05) / (Math.min(l, bgL) + 0.05); };
      const hue = (c) => { const [r, g, b] = parse(c).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn; if (!dd) return -1; let h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; return h < 0 ? h + 360 : h; };
      const c = (s, pseudo) => { const n = el.querySelector(s); return n ? getComputedStyle(n, pseudo || null).color : ''; };
      const out = {
        title: c('.rz-inspector-id'), key: c('.rz-inspector-k'), value: c('.rz-inspector-v[data-basis-param]'), tabActive: c('.rz-inspector-tab.active'),
        run: c('.rz-inspector-v.state-run'), standby: c('.rz-inspector-v.state-standby'), fault: c('.rz-inspector-v.state-fault'),
        maint: c('.rz-inspector-v.state-maintenance'), sim: c('.rz-inspector-v[data-rz-sim]', '::before'), panel: getComputedStyle(el).backgroundColor,
      };
      const meta = {}; for (const k of ['run', 'standby', 'fault', 'maint', 'sim']) meta[k] = { cr: cr(out[k]), hue: hue(out[k]) };
      return { out, meta };
    });
    if (pageLight) {
      const band = { run: [90, 160], standby: [20, 50], fault: [345, 15], maint: [175, 200] };
      for (const [k, [a, b]] of Object.entries(band)) {
        const h = col.meta[k].hue; const inBand = a < b ? h >= a && h <= b : h >= a || (h >= 0 && h <= b);
        ok(inBand, 'L3', `${tag}: state ${k} ${col.out[k]} hue ${h.toFixed(0)}° outside ${a}–${b}°`);
        ok(col.meta[k].cr >= 4.5, 'L3', `${tag}: state ${k} ${col.out[k]} contrast ${col.meta[k].cr.toFixed(2)} < 4.5`);
      }
      ok(col.meta.sim.cr >= 4.5, 'L3', `${tag}: SIM mark ${col.out.sim} contrast ${col.meta.sim.cr.toFixed(2)} < 4.5`);
    } else {
      for (const [k, v] of Object.entries(DARK_PIN)) ok(col.out[k] === v, 'L4', `${tag}: dark ${k} = ${col.out[k]}, pinned ${v}`);
    }

    /* L2 every tab, then basis mode */
    for (const t of await tabs(pg)) {
      await pg.evaluate((t) => document.querySelector(`aside.rz-inspector .rz-inspector-tab[data-tab="${t}"]`).click(), t); await wait(150);
      if (t === 'trend' && pageLight) {
        const sp = await pg.evaluate(() => {
          const pl = document.querySelector('aside.rz-inspector .rz-inspector-spark polyline'); if (!pl) return null;
          const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
          const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          const L = (c) => { const [r, g, b] = parse(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
          const s = getComputedStyle(pl).stroke, b = getComputedStyle(document.querySelector('aside.rz-inspector')).backgroundColor;
          const a = L(s), c = L(b); return { s, cr: (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05) };
        });
        ok(sp && sp.cr >= 3, 'L3', `${tag}: sparkline stroke ${sp && sp.s} contrast ${sp && sp.cr.toFixed(2)} < 3`);
      }
      if (t === 'live' && page === 'datahallAI') {
        const spb = await pg.evaluate(() => { const s = document.querySelector('aside.rz-inspector .rz-inspector-sp'); if (!s) return null; const c = (getComputedStyle(s).backgroundColor.match(/[\d.]+/g) || []).map(Number); const a = c.length === 4 ? c[3] : 1; const host = (getComputedStyle(document.querySelector('aside.rz-inspector')).backgroundColor.match(/[\d.]+/g) || []).map(Number); const mix = [0, 1, 2].map((i) => (c[i] || 0) * a + (host[i] || 0) * (1 - a)); const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * lin(mix[0]) + 0.7152 * lin(mix[1]) + 0.0722 * lin(mix[2]); });
        ok(spb !== null, 'L5', `${tag}: setpoint block (class ${classId}) did not attach`);
        if (pageLight && spb !== null) ok(spb > 0.85, 'L5', `${tag}: setpoint block luminance ${spb.toFixed(3)} is not light`);
      }
      const bad = await axeInPanel(pg);
      ok(bad.length === 0, 'L2', `${tag} tab ${t}: ${bad.length} contrast nodes: ${bad.slice(0, 3).join(' | ')}`);
      if (SHOTS && w === 1440 && t === 'live') await pg.screenshot({ path: path.join(SHOTS, `insp-${page}-${theme}.png`) });
    }
    await pg.evaluate(() => { document.querySelector('aside.rz-inspector .rz-inspector-tab[data-tab="live"]').click(); }); await wait(100);
    await pg.evaluate(() => { const c = document.querySelector('aside.rz-inspector .rz-inspector-v[data-basis-param]'); if (c) c.click(); }); await wait(300);
    const inBasis = await pg.evaluate(() => !!document.querySelector('aside.rz-inspector.rz-inspector-basis'));
    ok(inBasis, 'L2', `${tag}: basis mode did not open from a hooked cell`);
    if (inBasis) { const bad = await axeInPanel(pg); ok(bad.length === 0, 'L2', `${tag} basis mode: ${bad.length} contrast nodes: ${bad.slice(0, 3).join(' | ')}`); }

    /* real cabinet on datahall */
    if (page === 'datahall') {
      await pg.evaluate(() => { window.RZInspector.close(); const el = document.querySelector('[data-rz-equipment]') || null; window.__dhInspectRack(0, el); }); await wait(400);
      const pr2 = await pg.evaluate(panelProbe);
      ok(!!pr2 && (pageLight ? pr2.bgLum > 0.85 : pr2.bgLum < 0.05), 'L1', `${tag}: real cabinet panel background ${pr2 && pr2.bg}`);
      for (const t of await tabs(pg)) {
        await pg.evaluate((t) => document.querySelector(`aside.rz-inspector .rz-inspector-tab[data-tab="${t}"]`).click(), t); await wait(150);
        const bad = await axeInPanel(pg); ok(bad.length === 0, 'L2', `${tag} real cabinet tab ${t}: ${bad.length} contrast nodes: ${bad.slice(0, 3).join(' | ')}`);
      }
      if (SHOTS && w === 390) await pg.screenshot({ path: path.join(SHOTS, `insp-datahall-cab-${theme}-390.png`) });
    }

    /* L1 theme switch while open */
    if (w === 1440) {
      const other = pageLight ? 'dark' : 'light';
      await pg.evaluate((o) => document.documentElement.setAttribute('data-theme', o), other); await wait(350);
      const pr3 = await pg.evaluate(panelProbe);
      ok(!!pr3 && (other === 'light' ? pr3.bgLum > 0.85 : pr3.bgLum < 0.05), 'L1', `${tag}: switching to ${other} with the panel open left background ${pr3 && pr3.bg}`);
    }
    ok(pg.__errs.length === 0, 'L6', `${tag}: page errors: ${pg.__errs.slice(0, 2).join(' | ')}`);
    await pg.close();
  }
} finally {
  await browser.close(); srv.close();
}
for (const f of fails.slice(0, 60)) console.log('FAIL ' + f);
if (fails.length > 60) console.log(`… ${fails.length - 60} more`);
if (darkOnly.size) console.log(`note: dark-only cockpits (asked for light, painted dark; panel checked dark): ${[...darkOnly].join(', ')}`);
console.log(`${fails.length ? 'FAIL' : 'PASS'} test-inspector-light: ${passes} checks passed, ${fails.length} failed, ${runs} page runs`);
process.exit(fails.length ? 1 : 0);
