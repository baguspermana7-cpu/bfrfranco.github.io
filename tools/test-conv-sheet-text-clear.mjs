#!/usr/bin/env node
/**
 * test-conv-sheet-text-clear.mjs — text on the Conventional HMI sheets is never struck by a line or hidden by a body.
 *
 * The geometry gate (test-conv-geometry) checks text against text only. W3 (v3.62.0) found three defects it could not
 * see, each on a screenshot: TK-402 values across a zone divider, PT-101's value cut by a divider, UST-01's tag struck
 * by its own fill pipe, and the domestic tank body covering the DOMESTIC tag. This gate measures them in the browser
 * at 1440 px on each sheet (fire FS-M-101, chiller CH-M-101, water WT-M-101, fuel FU-M-101, EPMS E-S-101):
 *
 *   C1  no visible sheet text has a pipe/cable (path.hmi-edge, not the flow overlay) running through its box
 *   C2  no visible sheet text is crossed by a zone or box border (rect.hmi-zone / rect.hmi-box)
 *   C3  no visible sheet text is covered by the body (.b) of an equipment symbol it does not belong to
 *   C5  no visible sheet text is struck by the drawn outline of an equipment symbol it does not belong to: every
 *       stroked shape inside a foreign .hmi-node (tank shells, pump casings, valve bodies, instrument bubbles) is sampled
 *       every 1 user unit along its outline. C3 measures the filled body box only, so a tank outline over a tag escaped it.
 *   C6  at 390 px the sheet's own toolbar lies inside the screen (it may scroll inside itself)
 *   C7  at 390 px one box pans the drawing sideways (no nested scrollers) and the drawing frame lies inside the screen
 *   C8  at 1440 / 1280 / 1024 px no box around the drawing frame cuts it or scrolls sideways (the drawing pans in its own viewport)
 *   C9  at 390 px a drawing that pans shows one pan rail: thumb share = view / drawing, thumb at the rail ends at the pan ends;
 *       no rail at 1440 / 1280 / 1024 px (the desktop scrollbar is the cue there)
 *   C10 every tag / value / name halo is stroked in the frame's own ground colour (U5); RZ_TEXT_CLEAR_HALO=1 plants
 *       a white halo and must fail
 *   C4  the page itself never scrolls sideways at 1280 or 1440 px: the sheet's own floor width scrolls inside its panel
 *       (v3.62: the water P&ID panel, a grid item without min-width 0, widened the page by 368 px at 1280)
 *
 * Text = every <text> in the sheet's text layer plus area labels; the title block is excluded (it is its own frame).
 * A text box is its screen rectangle inset by 0.75 px; a line "runs through" it when a point sampled every 1 user
 * unit along the line lies inside. Proven red on b1b885089 (the W3 tree before the fixes): C1 UST-01 tag, C2 TK-402 and
 * PT-101 values, C3 DOMESTIC tag. C5 proven red by RZ_TEXT_CLEAR_PLANT=1 (moves one tag onto a foreign symbol outline). Usage: node tools/test-conv-sheet-text-clear.mjs [--page=water-system.html]
 */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primeCockpitAuditDocument, enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const only = (process.argv.find((a) => a.startsWith('--page=')) || '').split('=')[1];
const PAGES = [['fire-system.html', '#fire-sheet-host'], ['chiller-plant.html', '#chw-sheet-host'],
  ['water-system.html', '#water-sheet-host'], ['fuel-system.html', '#fuel-sheet-host'], ['EPMS_Telemetry.html', '#epms-sheet-host']].filter(([p]) => !only || p === only);
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });

function probe(hostSel) {
  const host = document.querySelector(hostSel); if (!host) return { missing: true };
  host.scrollIntoView({ block: 'start' });
  const svg = host.querySelector('svg.hmi-svg') || host.querySelector('svg'); if (!svg) return { missing: true };
  /* a straight pipe has a zero-width (or zero-height) box: rejecting either dimension under 1 px hid every straight edge
     from C1 and C5 (G11, PRD-SETPOINT-SIM §C: PDT-01's value sat on the CHW riser e-hrDec and C1 passed) */
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 1 && r.height < 1) return false;
    for (let x = e; x && x !== svg; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; } return true; };
  const label = (t) => (t.getAttribute('data-tag-of') || t.getAttribute('data-val') || t.getAttribute('data-role') || 'text') + ' "' + t.textContent.trim().slice(0, 24) + '"';
  const texts = [...svg.querySelectorAll('g.hmi-text text, text.hmi-area-label')].filter((t) => !t.closest('[data-role="titleblock"]') && t.textContent.trim() && vis(t))
    .map((t) => { const r = t.getBoundingClientRect(); return { t, x0: r.left + 0.75, y0: r.top + 0.75, x1: r.right - 0.75, y1: r.bottom - 0.75,
      owner: t.getAttribute('data-tag-of') || (t.getAttribute('data-val') || '').split(':')[0] || null }; });
  const inside = (b, x, y) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
  const c1 = [], c2 = [], c3 = [];
  // C1 pipes / cables
  const edges = [...svg.querySelectorAll('g.hmi-edges > path.hmi-edge:not(.hmi-flow)')].filter(vis);
  for (const e of edges) {
    const m = e.getScreenCTM(); if (!m) continue; const L = e.getTotalLength(); const pts = [];
    for (let s = 0; s <= L; s += 1) { const p = e.getPointAtLength(s); pts.push([m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f]); }
    for (const b of texts) if (pts.some(([x, y]) => inside(b, x, y))) c1.push(label(b.t) + ' × edge ' + (e.getAttribute('data-edge') || '?'));
  }
  // C2 zone / box borders
  for (const z of [...svg.querySelectorAll('g.hmi-areas rect.hmi-zone, g.hmi-areas rect.hmi-box')].filter(vis)) {
    const r = z.getBoundingClientRect();
    const segs = [[r.left, r.top, r.right, r.top], [r.right, r.top, r.right, r.bottom], [r.left, r.bottom, r.right, r.bottom], [r.left, r.top, r.left, r.bottom]];
    for (const b of texts) for (const [ax, ay, bx, by] of segs) {
      const horiz = ay === by, hit = horiz ? (ay > b.y0 && ay < b.y1 && Math.max(ax, bx) > b.x0 && Math.min(ax, bx) < b.x1)
        : (ax > b.x0 && ax < b.x1 && Math.max(ay, by) > b.y0 && Math.min(ay, by) < b.y1);
      if (hit) { c2.push(label(b.t) + ' × ' + z.getAttribute('class') + ' border'); break; }
    }
  }
  // C3 foreign equipment bodies
  for (const n of [...svg.querySelectorAll('g.hmi-nodes .hmi-node')]) {
    const id = n.getAttribute('data-node'); const body = n.querySelector('.b'); if (!body || !vis(body)) continue;
    const r = body.getBoundingClientRect();
    for (const b of texts) { if (b.owner && b.owner === id) continue; if (n.contains(b.t)) continue;
      const w = Math.min(r.right, b.x1) - Math.max(r.left, b.x0), h = Math.min(r.bottom, b.y1) - Math.max(r.top, b.y0);
      if (w > 1.5 && h > 1.5) c3.push(label(b.t) + ' under body of ' + id); }
  }
  // C5 foreign symbol outlines
  const c5 = [];
  for (const n of [...svg.querySelectorAll('g.hmi-nodes .hmi-node')]) {
    const id = n.getAttribute('data-node');
    const foreign = texts.filter((b) => !(b.owner && b.owner === id) && !n.contains(b.t));
    if (!foreign.length) continue;
    const nr = n.getBoundingClientRect();
    const near = foreign.filter((b) => b.x1 > nr.left && b.x0 < nr.right && b.y1 > nr.top && b.y0 < nr.bottom);
    if (!near.length) continue;
    for (const g of n.querySelectorAll('path, line, circle, ellipse, rect, polygon, polyline')) {
      if (g.closest('text') || !vis(g) || typeof g.getTotalLength !== 'function') continue;
      const cs = getComputedStyle(g); if (cs.stroke === 'none' || !(parseFloat(cs.strokeWidth) > 0) || +cs.strokeOpacity === 0) continue;
      const m = g.getScreenCTM(); if (!m) continue; let L; try { L = g.getTotalLength(); } catch (e) { continue; }
      const hitBy = new Set();
      for (let s = 0; s <= L; s += 1) { const p = g.getPointAtLength(s); const x = m.a * p.x + m.c * p.y + m.e, y = m.b * p.x + m.d * p.y + m.f;
        for (const b of near) if (!hitBy.has(b) && inside(b, x, y)) hitBy.add(b); }
      for (const b of hitBy) c5.push(label(b.t) + ' struck by ' + g.tagName + (g.getAttribute('class') ? '.' + g.getAttribute('class').split(' ')[0] : '') + ' of ' + id);
    }
  }
  return { texts: texts.length, edges: edges.length, c1, c2, c3, c5 };
}

let fail = 0;
for (const [page, hostSel] of PAGES) {
  const pg = await browser.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.setViewport({ width: 1440, height: 1000 });
  await primeCockpitAuditDocument(pg, 'dark');
  await pg.goto(ORIGIN + page, { waitUntil: 'networkidle0', timeout: 90000 });
  await enterAuthorizedAuditState(pg, page === 'EPMS_Telemetry.html' ? 'epms' : page.replace('.html', ''));
  await pg.waitForFunction((h) => { const s = document.querySelector(h + ' svg'); return s && s.getBoundingClientRect().width > 0; }, { timeout: 20000 }, hostSel).catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  if (process.env.RZ_TEXT_CLEAR_PLANT === '1') await pg.evaluate((h) => {
    /* self-test: move one tag onto the outline of a symbol it does not belong to (C5 must go red) */
    const svg = document.querySelector(h + ' svg'); const t = svg.querySelector('g.hmi-text text[data-tag-of]');
    const owner = t.getAttribute('data-tag-of');
    const n = [...svg.querySelectorAll('g.hmi-nodes .hmi-node')].find((g) => g.getAttribute('data-node') !== owner && g.querySelector('path:not(.b), circle:not(.b), line'));
    const g = n.querySelector('path:not(.b), circle:not(.b), line'); const p = g.getPointAtLength(g.getTotalLength() / 2);
    const q = new DOMPoint(p.x, p.y).matrixTransform(g.getScreenCTM()).matrixTransform(t.parentNode.getScreenCTM().inverse());
    t.setAttribute('x', q.x); t.setAttribute('y', q.y + 3); t.setAttribute('text-anchor', 'middle'); t.removeAttribute('transform');
  }, hostSel);
  const r = await pg.evaluate(probe, hostSel);
  if (r.missing) { console.log(`FAIL ${page}: sheet ${hostSel} not drawn`); fail++; await pg.close(); continue; }
  if (r.texts < 5 || r.edges < 3) { console.log(`FAIL ${page}: measured ${r.texts} texts / ${r.edges} edges — the probe saw no sheet`); fail++; }
  for (const [k, list] of [['C1', r.c1], ['C2', r.c2], ['C3', r.c3], ['C5', [...new Set(r.c5)]]]) {
    const ok = list.length === 0; if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${page}: ${list.length}${list.length ? ' — ' + list.slice(0, 6).join('; ') : ''}`);
  }
  console.log(`     ${page}: ${r.texts} texts, ${r.edges} edges measured, page errors ${errs.length}`);
  const over = [];
  for (const w of [1440, 1280]) {
    await pg.setViewport({ width: w, height: 900 });
    await new Promise((res) => setTimeout(res, 400));
    const o = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 1) over.push(w + ' px: +' + o + ' px');
  }
  if (over.length) fail++;
  console.log(`${over.length ? 'FAIL' : 'PASS'} C4 ${page}: page horizontal overflow ${over.length ? over.join(', ') : 'none at 1440 / 1280'}`);
  /* C10 (U5, v3.144.1): the text halo is the sheet's own ground. A halo stroke in another colour than the frame
     background (U5: a dark halo on the light "Shade" sheet) smears every tag. RZ_TEXT_CLEAR_HALO=1 plants a white
     halo to prove the check fails. */
  const c10 = await pg.evaluate((h, plant) => {
    const svg = document.querySelector(h + ' svg'); const fr = svg && svg.closest('.hmi-frame'); if (!fr) return ['no .hmi-frame'];
    if (plant) svg.style.setProperty('--hmi-bg', '#ffffff');
    const ground = getComputedStyle(fr).backgroundColor; const bad = {};
    for (const t of svg.querySelectorAll('[data-role="tag"], [data-role="value"], [data-role="name"]')) {
      const st = getComputedStyle(t); if (st.display === 'none' || st.visibility === 'hidden' || st.stroke === 'none') continue;
      if (st.stroke !== ground) bad[st.stroke] = (bad[st.stroke] || 0) + 1;
    }
    return Object.entries(bad).map(([c, n]) => `${n} text(s) haloed ${c} on ground ${ground}`);
  }, hostSel, process.env.RZ_TEXT_CLEAR_HALO === '1');
  if (c10.length) fail++;
  console.log(`${c10.length ? 'FAIL' : 'PASS'} C10 ${page}: text halo ${c10.length ? c10.join('; ') : 'matches the sheet ground'}`);
  /* C6 (v3.117.13): on a phone the sheet's own toolbar is reachable at rest. The sheet keeps a floor width and scrolls
     sideways; a toolbar as wide as that floor put Find / Fit / Whole about 1,000 px off screen (fire, water, chiller). */
  await pg.setViewport({ width: 390, height: 844 }); await pg.reload({ waitUntil: 'networkidle0', timeout: 90000 });
  await pg.waitForFunction((h) => { const b = document.querySelector(h + ' .hmi-bar'); return b && b.getBoundingClientRect().width > 0; }, { timeout: 20000 }, hostSel).catch(() => {});
  await new Promise((res) => setTimeout(res, 1500));
  const c6 = await pg.evaluate((h) => { const bar = document.querySelector(h + ' .hmi-bar'); if (!bar) return ['no toolbar'];
    const W = document.documentElement.clientWidth, br = bar.getBoundingClientRect(), out = [];
    const ctl = [...bar.querySelectorAll('button, select, input')].filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (ctl.length < 3) out.push('only ' + ctl.length + ' controls seen');
    if (br.left < -1 || br.right > W + 1) out.push('toolbar spans x ' + Math.round(br.left) + '..' + Math.round(br.right) + ' on a ' + W + ' px screen');
    else for (const c of ctl) { const r = c.getBoundingClientRect(); if ((r.left < -1 || r.right > W + 1) && !(bar.scrollWidth > bar.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(bar).overflowX))) out.push('"' + (c.textContent.trim().slice(0, 12) || c.tagName) + '" at x ' + Math.round(r.left) + ' with no scrolling toolbar'); }
    return out; }, hostSel);
  if (c6.length) fail++;
  console.log(`${c6.length ? 'FAIL' : 'PASS'} C6 ${page}: sheet toolbar at 390 px ${c6.length ? c6.slice(0, 4).join('; ') : 'inside the screen'}`);
  /* C7: on a phone ONE box pans the drawing sideways. A page floor width around a drawing that already pans inside its
     own viewport made two nested scrollers: the first swipe moved one, the next the other. */
  const c7 = await pg.evaluate((h) => { const svg = document.querySelector(h + ' svg.hmi-svg'); if (!svg) return ['no drawing'];
    const sc = []; for (let p = svg.parentElement; p && p !== document.documentElement; p = p.parentElement) { if (p.scrollWidth - p.clientWidth > 1 && /auto|scroll/.test(getComputedStyle(p).overflowX)) sc.push((p.id ? '#' + p.id : '.' + String(p.className).split(' ')[0]) + ' ' + p.clientWidth + '/' + p.scrollWidth); }
    const out = []; if (sc.length > 1) out.push(sc.length + ' nested sideways scrollers: ' + sc.join(', '));
    const fr = svg.closest('.hmi-frame').getBoundingClientRect(), W = document.documentElement.clientWidth; if (fr.left < -1 || fr.right > W + 1) out.push('drawing frame spans x ' + Math.round(fr.left) + '..' + Math.round(fr.right) + ' on a ' + W + ' px screen');
    return out; }, hostSel);
  if (c7.length) fail++;
  console.log(`${c7.length ? 'FAIL' : 'PASS'} C7 ${page}: drawing pan at 390 px ${c7.length ? c7.join('; ') : 'one scroller, frame inside the screen'}`);
  /* C9: a phone hides its scrollbars, so a drawing cut at the right edge gave no sign that it pans. The frame carries a
     thin rail above the viewport: the thumb is the share of the drawing on screen and moves with the pan. */
  const c9 = await pg.evaluate(async (h) => { const fr = document.querySelector(h + ' .hmi-frame'), vp = fr && fr.querySelector('.hmi-vp'); if (!vp) return ['no drawing'];
    const pan = vp.scrollWidth - vp.clientWidth; if (pan <= 2) return ['the drawing does not pan at 390 px, the check is void'];
    const rail = fr.querySelector('.hmi-pan'), th = rail && rail.firstElementChild; if (!rail || !th || !rail.getBoundingClientRect().height) return ['no pan rail under a drawing that pans ' + pan + ' px'];
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), out = [];
    const f = fr.getBoundingClientRect(), share = vp.clientWidth / vp.scrollWidth;
    vp.scrollLeft = 0; await frames(); let a = rail.getBoundingClientRect(), b = th.getBoundingClientRect();
    if (a.left < f.left - 1 || a.right > f.right + 1) out.push('rail x ' + Math.round(a.left) + '..' + Math.round(a.right) + ' leaves the frame ' + Math.round(f.left) + '..' + Math.round(f.right));
    if (Math.abs(b.width / a.width - share) > 0.01) out.push('thumb is ' + (b.width / a.width * 100).toFixed(1) + ' % of the rail, the view is ' + (share * 100).toFixed(1) + ' % of the drawing');
    if (Math.abs(b.left - a.left) > 1) out.push('at the pan start the thumb starts ' + (b.left - a.left).toFixed(1) + ' px into the rail');
    vp.scrollLeft = pan; await frames(); a = rail.getBoundingClientRect(); b = th.getBoundingClientRect();
    if (Math.abs(b.right - a.right) > 1) out.push('at the pan end the thumb ends ' + (a.right - b.right).toFixed(1) + ' px short of the rail end');
    const v0 = vp.getBoundingClientRect(); if (a.bottom > v0.top + 1) out.push('the rail is not above the drawing (rail bottom ' + Math.round(a.bottom) + ', drawing top ' + Math.round(v0.top) + ')');
    if (getComputedStyle(rail).pointerEvents !== 'none') out.push('the rail takes pointer events');
    if (rail.getAttribute('aria-hidden') !== 'true') out.push('the rail is not aria-hidden');
    vp.scrollLeft = 0; await frames(); return out; }, hostSel);
  if (c9.length) fail++;
  console.log(`${c9.length ? 'FAIL' : 'PASS'} C9 ${page}: pan rail at 390 px ${c9.length ? c9.join('; ') : 'thumb share and both ends match the pan'}`);
  /* C8: at desktop and tablet widths the drawing frame is never cut by a box around it. A floor width on the page
     host pushed the frame (and its Fit / Whole / zoom buttons) past a scrolling page panel: water lost 226 px at 1440. */
  const c8 = [];
  for (const w of [1440, 1280, 1024]) {
    await pg.setViewport({ width: w, height: 900 }); await pg.reload({ waitUntil: 'networkidle0', timeout: 90000 });
    await pg.waitForFunction((h) => { const f = document.querySelector(h + ' .hmi-frame'); return f && f.getBoundingClientRect().width > 0; }, { timeout: 20000 }, hostSel).catch(() => {});
    await new Promise((res) => setTimeout(res, 1200));
    const o = await pg.evaluate((h) => { const f = document.querySelector(h + ' .hmi-frame'); if (!f) return 'no drawing frame';
      const r = f.getBoundingClientRect(); let clip = document.documentElement.clientWidth, who = 'screen'; const sc = [];
      for (let p = f.parentElement; p && p !== document.documentElement; p = p.parentElement) { const st = getComputedStyle(p); if (st.overflowX === 'visible') continue;
        const nm = p.id ? '#' + p.id : '.' + String(p.className).split(' ')[0];
        if (p.scrollWidth - p.clientWidth > 1 && /auto|scroll/.test(st.overflowX)) sc.push(nm + ' ' + p.clientWidth + '/' + p.scrollWidth);
        const x = p.getBoundingClientRect().right; if (x < clip) { clip = x; who = nm; } }
      const out = []; if (r.right > clip + 1) out.push('frame x ' + Math.round(r.left) + '..' + Math.round(r.right) + ' cut at ' + Math.round(clip) + ' by ' + who);
      if (sc.length) out.push('page box scrolls sideways: ' + sc.join(', '));
      const rail = f.querySelector('.hmi-pan'); if (rail && rail.getBoundingClientRect().height > 0) out.push('C9 pan rail shown beside a desktop scrollbar');
      return out.join(', '); }, hostSel);
    if (o) c8.push(w + ' px: ' + o);
  }
  if (c8.length) fail++;
  console.log(`${c8.length ? 'FAIL' : 'PASS'} C8 ${page}: drawing frame at 1440 / 1280 / 1024 ${c8.length ? c8.join(' | ') : 'inside every box around it'}`);
  if (errs.length) { fail++; console.log(`FAIL ${page}: page error ${errs[0].slice(0, 160)}`); }
  await pg.close();
}
await browser.close(); srv.close();
console.log(fail ? `\nCONV SHEET TEXT CLEAR — ${fail} failing check(s)` : '\nCONV SHEET TEXT CLEAR — PASS');
process.exit(fail ? 1 : 0);
