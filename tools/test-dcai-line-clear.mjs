#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 20 — a drawn line never runs through a word
   Every DC AI HMI sheet, every tab and sub-tab, 1440 x 900 (the drawing geometry does not change with the width):
   LC1 no text of a sheet (tag, name, rating, note, label, and since Amendment 22 the letters inside a symbol: HMI, TT,
       TIC, an ANSI 51; not edge line labels, legend, title block, rotated text) has
       its ink box (cap height over the baseline) crossed or touched by a drawn edge (path.hmi-edge): clearance = half the
       tube with its shadow + 1.5 units (bus 4.5, main 4, branch 3.5, signal/inst 2)
   LC2 a label the renderer moved (data-dodged) overlaps no other text and no symbol body, and lies inside the viewBox
   LC3 a moved tag stays beside its own symbol: its box edge <= 40 units from the symbol body
   LC4 every node with a tag still prints it once (data-tag-of), with its name and rating lines when it has them
   LC5 the shared renderer moves nothing on a sheet that does not ask for it (no data-dodged outside DC AI sheets);
       the Conventional cockpits are proven by their own release gates
   LC6 0 page errors
   LC7 (Amendment 22) the letters of an ISA bubble (instField, instPanel) stay inside its circle, a panel's above its
       control-room line; a bubble too small for its letters at 8.5 px is drawn larger
   Red on 93c5c422f: 143 crossed texts on 11 of 23 sheets (N-101 14, F-102 25, F-103 15, E-101..108 6 each, M-101 12,
   M-102 7, B-101 8, M-103 4, E-001 4, A-101 4, N-102 2).
   Amendment 22 red on aa2ff49ac: 9 symbol letters crossed (B-101 HMI x5, E-001 51 x2, M-103 TT + TIC). */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.html': 'text/html' };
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
// (A18 constants not used here)
const _unusedA = ['MV Customer Substation', 'MV & HV chain', 'Transformers', 'Generator Pool', 'UPS System', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];
const _unusedB = ['MV & HV chain', 'Generator Pool', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];

async function open(W, H) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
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
  return pg;
}
const tab = (pg, t) => pg.evaluate(async (t) => { const b = document.querySelector(`#tabs [data-t="${t}"]`); if (b) b.click(); await new Promise((r) => setTimeout(r, 1800)); document.getElementById('main-content').scrollTop = 0; }, t);


const sleep = wait;
const probe = () => {
  const segs = (d) => { const out = []; let p = null; const re = /([ML])\s*([-\d.]+)[ ,]([-\d.]+)/g; let m; while ((m = re.exec(d))) { const q = { x: +m[2], y: +m[3] }; if (m[1] === 'L' && p) out.push([p, q]); p = q; } return out; };
  const hit = (s, b) => { const [a, c] = s; const x0 = Math.min(a.x, c.x), x1 = Math.max(a.x, c.x), y0 = Math.min(a.y, c.y), y1 = Math.max(a.y, c.y);
    const p = s.c || 0;   // half the drawn tube (with its shadow) + 1.5 units: a word may not touch the line either
    if (Math.abs(a.x - c.x) < 0.5) return a.x > b.x - p && a.x < b.x + b.w + p && y1 > b.y && y0 < b.y + b.h;
    if (Math.abs(a.y - c.y) < 0.5) return a.y > b.y - p && a.y < b.y + b.h + p && x1 > b.x && x0 < b.x + b.w; return false; };
  const ov = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
  const out = {};
  for (const f of document.querySelectorAll('[data-sheet-frame]')) {
    if (!f.getClientRects().length) continue;
    const svg = f.querySelector('svg'); const id = f.getAttribute('data-sheet-frame');
    const vb = svg.viewBox.baseVal;
    const S = [...svg.querySelectorAll('path.hmi-edge:not(.hmi-flow)')].filter((p) => !p.closest('.hmi-legend')).flatMap((p) => { const w = (p.getAttribute('class').match(/\bw-(\w+)/) || [])[1]; const c = { bus: 4.5, main: 4, signal: 2, inst: 2 }[w] || 3.5; return segs(p.getAttribute('d') || '').map((s) => (s.c = c, s)); });
    const T = [...svg.querySelectorAll('text')].filter((t) => !t.closest('.hmi-legend,[data-role="titleblock"]') && !/^(line|legend)$/.test(t.getAttribute('data-role') || '') && !t.getAttribute('transform') && t.getAttribute('y') && t.textContent.trim() && t.textContent.trim() !== '—');
    const crossed = [], bad = [], far = [];
    const boxOf = (t) => { const b = t.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    for (const t of T) {
      const b = t.getBBox(); if (!b.width) continue;
      const fs = parseFloat(getComputedStyle(t).fontSize) || 10, by = +t.getAttribute('y');
      const ink = { x: b.x + 1, y: by - 0.7 * fs, w: b.width - 2, h: 0.7 * fs };
      if (S.some((s) => hit(s, ink))) crossed.push(t.textContent.trim().slice(0, 24));
    }
    const moved = [...svg.querySelectorAll('text[data-dodged]')];
    const bodies = [...svg.querySelectorAll('.hmi-node:not([data-box]) .hmi-hit')].map((r) => { const b = r.getBBox(); return { x: b.x + 2, y: b.y + 2, w: b.width - 4, h: b.height - 4, node: r.closest('.hmi-node').getAttribute('data-node') }; });
    for (const t of moved) {
      const a = boxOf(t); const txt = t.textContent.trim().slice(0, 20);
      const others = T.filter((u) => u !== t && u.getAttribute('data-dodge-grp') !== t.getAttribute('data-dodge-grp'));
      const o = others.find((u) => { const b = u.getBBox(); return b.width && ov({ x: a.x + 0.5, y: a.y + 0.5, w: a.w - 1, h: a.h - 1 }, { x: b.x + 0.5, y: b.y + 0.5, w: b.width - 1, h: b.height - 1 }); });
      const sb = bodies.find((q) => ov(a, q));
      const inside = a.x >= vb.x - 0.5 && a.y >= vb.y - 0.5 && a.x + a.w <= vb.x + vb.width + 0.5 && a.y + a.h <= vb.y + vb.height + 0.5;
      if (o || sb || !inside) bad.push(txt + (o ? ' on text "' + o.textContent.trim().slice(0, 14) + '"' : '') + (sb ? ' on symbol ' + sb.node : '') + (inside ? '' : ' outside'));
      const own = t.getAttribute('data-dodge-grp') && bodies.find((q) => q.node === t.getAttribute('data-dodge-grp'));
      if (own) { const dx = Math.max(own.x - (a.x + a.w), a.x - (own.x + own.w), 0), dy = Math.max(own.y - (a.y + a.h), a.y - (own.y + own.h), 0); if (Math.max(dx, dy) > 40) far.push(txt + ' ' + Math.round(Math.max(dx, dy))); }
    }
    const tags = [...svg.querySelectorAll('.hmi-node[data-node]')].map((g) => g.getAttribute('data-node'));
    const dup = tags.filter((n) => svg.querySelectorAll('text[data-tag-of="' + CSS.escape(n) + '"]').length > 1);
    // LC7: an ISA bubble's letters stay inside its circle (panel letters above its control-room line)
    const spill = [];
    for (const t of svg.querySelectorAll('.hmi-node[data-sym="instField"] > text[data-role="inst"], .hmi-node[data-sym="instPanel"] > text[data-role="inst"]')) {
      const c = t.parentNode.querySelector('circle'); if (!c || !t.textContent.trim()) continue;
      const m = c.getCTM(), tm = t.getCTM(), ip = m.inverse().multiply(tm);
      const cx = c.cx.baseVal.value, cy = c.cy.baseVal.value, r = c.r.baseVal.value - 0.6;
      const fs = parseFloat(getComputedStyle(t).fontSize) || 10, by = +t.getAttribute('y'), b = t.getBBox();
      const pts = [[b.x + 0.5, by - 0.72 * fs], [b.x + b.width - 0.5, by - 0.72 * fs], [b.x + 0.5, by], [b.x + b.width - 0.5, by]]
        .map(([x, y]) => { const q = svg.createSVGPoint(); q.x = x; q.y = y; return q.matrixTransform(ip); });
      const out1 = pts.some((q) => Math.hypot(q.x - cx, q.y - cy) > r);
      const below = t.parentNode.getAttribute('data-sym') === 'instPanel' && pts.some((q) => q.y > cy + 0.5);
      if (out1 || below) spill.push(t.textContent.trim() + '@' + t.parentNode.getAttribute('data-node') + (out1 ? ' outside' : '') + (below ? ' under line' : '') + ' ' + fs + 'px');
    }
    out[id] = { crossed, bad, far, moved: moved.length, dup, spill };
  }
  return out;
};

const pg = await open(1440, 900);
const seen = {};
const take = async () => { const r = await pg.evaluate(probe); for (const k in r) if (!seen[k]) seen[k] = r[k]; };
for (const t of ['over', 'elec', 'cool', 'rack', 'net', 'bms', 'fire']) {
  await pg.evaluate(async (t) => { document.querySelector(`#tabs [data-t="${t}"]`).click(); await new Promise((r) => setTimeout(r, 1600)); }, t);
  await take();
  const n = await pg.evaluate((t) => document.querySelectorAll(`#p-${t} [role="tab"], #p-${t} [data-ep]`).length, t);
  for (let i = 0; i < n; i++) { await pg.evaluate(async (t, i) => { const b = document.querySelectorAll(`#p-${t} [role="tab"], #p-${t} [data-ep]`)[i]; if (b) b.click(); await new Promise((r) => setTimeout(r, 700)); }, t, i); await take(); }
}
const ids = Object.keys(seen);
ok('LC0', ids.length >= 23, `sheets measured: ${ids.length} (${ids.join(' ')})`);
let total = 0;
for (const id of ids) {
  const r = seen[id]; total += r.crossed.length;
  ok('LC1', r.crossed.length === 0, `${id}: ${r.crossed.length} texts crossed by a line: ${r.crossed.slice(0, 6).join(' | ')}`);
  ok('LC2', r.bad.length === 0, `${id}: moved labels on something: ${r.bad.slice(0, 4).join(' | ')}`);
  ok('LC3', r.far.length === 0, `${id}: moved tags away from their symbol: ${r.far.slice(0, 4).join(' | ')}`);
  ok('LC7', r.spill.length === 0, `${id}: ISA letters spill out of their bubble: ${r.spill.slice(0, 6).join(' | ')}`);
  ok('LC4', r.dup.length === 0, `${id}: a tag printed twice: ${r.dup.slice(0, 4).join(' ')}`);
}
ok('LC6', pg.errors.length === 0, `page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
await pg.close();

/* LC5: the renderer moves nothing on a sheet that does not ask (a Conventional cockpit) */
{
  const p2 = await browser.newPage(); p2.errors = []; p2.on('pageerror', (e) => p2.errors.push(e.message));
  await p2.setRequestInterception(true);
  p2.on('request', (r) => { if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }); return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort(); });
  await p2.setViewport({ width: 1440, height: 900 });
  await p2.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('__s')) return; sessionStorage.setItem('__s', '1'); localStorage.clear(); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await p2.goto(ORIGIN + 'chiller-plant.html', { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => {});
  await wait(2500);
  const c = await p2.evaluate(() => ({ frames: document.querySelectorAll('[data-sheet-frame]').length, dodged: document.querySelectorAll('[data-sheet-frame] text[data-dodged]').length }));
  ok('LC5', c.dodged === 0, `chiller-plant: ${c.dodged} labels moved on a sheet that did not ask (${c.frames} sheets)`);
  await p2.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI line clear — ${fails.length} of ${checks} checks (${total} crossed texts)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI line clear — ${checks} checks, ${ids.length} sheets`);
