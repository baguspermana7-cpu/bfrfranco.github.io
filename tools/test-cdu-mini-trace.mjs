#!/usr/bin/env node
/* test-cdu-mini-trace.mjs — STRICT. PRD-CONV-CDU-MINI-TRACE (audit row D4): every number on cdu-mini-bms.html says
   where it comes from, and every tagged item opens.
   The page has no engine: its values are a scenario simulation (TYPES design values, setpoints from the control
   registry, a scenario offset, bounded noise). So a value is DECLARED (data-rz-authored-basis naming its formula)
   and marked SIM; the normal bands name their registry limit.
   C1 numerals (same rule as tools/test-conv-depth.mjs, identifiers and controls excluded): bare 0
   C2 every tile value: data-rz-sim, a visible SIM mark (computed ::before), a basis naming its formula
   C3 every normal-band text: a basis; a tile with a registry limit names that id, and the id is in the registry
   C4 every tagged SVG item opens the drawer on its own tag; a device card prints no number outside a linked SIM value
   C5 keyboard: Enter on a focused device opens it, Escape closes it and focus returns
   C6 0 page errors at 1440 and 390, dark and light
   C8 the open card's title and close button are not covered; a linked value carries the visible SIM mark
   C7 at 390 a 40 px drag still pans the layout drawing (the pan captures the pointer only after it moves)
   Usage: node tools/test-cdu-mini-trace.mjs */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primeCockpitAuditDocument, enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';
import { isIdentifierText } from './lib/numeral-rules.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LIMITS = (JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv-parameters.json'), 'utf8')).limits || []).map((r) => r.id);
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) fails.push(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ID_SRC = isIdentifierText.toString();

try {
  for (const theme of ['dark', 'light']) for (const W of [1440, 390]) {
    const tag = `${theme} ${W}`;
    const pg = await browser.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.setViewport({ width: W, height: W > 800 ? 1000 : 844, deviceScaleFactor: 1 });
    await primeCockpitAuditDocument(pg, theme);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/cdu-mini-bms.html`, { waitUntil: 'networkidle0', timeout: 90000 });
    await enterAuthorizedAuditState(pg, 'cdu-mini-bms'); await sleep(2500);

    if (W === 1440) {
      const t = await pg.evaluate((idSrc) => {
        const isId = (0, eval)('(' + idSrc + ')');
        const vis = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; };
        const bare = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), seen = new Set();
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const s = n.nodeValue.trim(); const el = n.parentElement; if (!s || !el || seen.has(el)) continue;
          if (el.closest('script,style,noscript,nav,footer,header .brand,[aria-hidden="true"],.rz-command-palette,#rz-cookie,button,[data-rz-control]')) continue;
          if (!vis(el)) continue; seen.add(el);
          if (!(/\d/.test(s) && /\d[\d.,]*\s*(%|°|kW|MW|kVA|L|m|A|V|bar|kPa|Pa|h|s|K|C|Gb|ms|RT|ppm|µS|NTU|Hz|\b)/.test(s) && !/^\d{1,2}:\d{2}/.test(s) && s.length < 40)) continue;
          if (isId(s)) continue;
          if (el.closest('[data-basis-param],[data-rz-authored-basis],[data-rz-distribution]')) continue;
          bare.push(s.slice(0, 24) + ' <' + (el.id || el.getAttribute('class') || el.tagName) + '>');
        }
        const tiles = [...document.querySelectorAll('#tiles .tile .v')].map((v) => ({ id: v.id, sim: v.hasAttribute('data-rz-sim'),
          mark: getComputedStyle(v, '::before').content, basis: v.getAttribute('data-rz-authored-basis') || '' }));
        const bands = [...document.querySelectorAll('#tiles [id^="rng-"]')].map((r) => ({ id: r.id, basis: r.getAttribute('data-rz-authored-basis') || '',
          pt: (document.getElementById('val-' + r.id.slice(4)) || { getAttribute: () => null }).getAttribute('data-point') }));
        return { bare, tiles, bands };
      }, ID_SRC);
      ok(t.bare.length === 0, `C1 ${tag}: ${t.bare.length} bare numeral(s): ${t.bare.slice(0, 8).join(' ; ')}`);
      ok(t.tiles.length >= 10, `C2 ${tag}: only ${t.tiles.length} tile values found`);
      for (const v of t.tiles) {
        ok(v.sim, `C2 ${tag} ${v.id}: no data-rz-sim`);
        ok(/SIM/.test(v.mark), `C2 ${tag} ${v.id}: no visible SIM mark (::before ${v.mark})`);
        ok(/^Simulated/.test(v.basis), `C2 ${tag} ${v.id}: basis "${v.basis.slice(0, 40)}" does not name the simulation formula`);
      }
      for (const b of t.bands) {
        ok(b.basis.length > 8, `C3 ${tag} ${b.id}: normal band without a basis`);
        if (b.pt && LIMITS.includes(b.pt)) ok(b.basis.includes(b.pt), `C3 ${tag} ${b.id}: has registry limit ${b.pt} but its basis does not name it`);
        const named = (b.basis.match(/cdu-mini-bms\.[A-Za-z0-9Σ._-]+/) || [])[0];
        if (named) ok(LIMITS.includes(named), `C3 ${tag} ${b.id}: names ${named}, not in data/conv-parameters.json limits`);
      }
    }

    /* C4: every tagged SVG text that is not an instrument label belongs to a device that opens */
    const devs = await pg.evaluate(() => {
      const re = /^[A-Z]{1,4}-?\d{1,3}[A-Z]?$/; const out = [], orphan = [];
      for (const t of document.querySelectorAll('svg text')) {
        const s = t.textContent.trim(); if (!re.test(s) || !t.getClientRects().length) continue;
        if (t.closest('.pid-inst')) continue;
        const g = t.closest('[data-rz-equipment]'); if (!g) { orphan.push(s); continue; }
        if (!out.includes(g.getAttribute('data-rz-equipment'))) out.push(g.getAttribute('data-rz-equipment'));
      }
      return { out, orphan };
    });
    ok(devs.orphan.length === 0, `C4 ${tag}: tagged SVG text outside any device: ${devs.orphan.join(' ')}`);
    ok(devs.out.length >= 10, `C4 ${tag}: only ${devs.out.length} devices`);
    for (const d of devs.out) {
      const pt = await pg.evaluate((d) => { const g = document.querySelector('[data-rz-equipment="' + d + '"]'); g.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const r = (g.querySelector('rect,path,circle') || g).getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y);
        return { x, y, hit: h ? (h.tagName + '.' + (h.getAttribute('class') || '') + (h.closest('[data-rz-equipment]') ? ' in ' + h.closest('[data-rz-equipment]').getAttribute('data-rz-equipment') : ' in ' + ((h.closest('[class]') || {}).className || '').toString().slice(0, 30))) : 'none ' + Math.round(x) + ',' + Math.round(y) }; }, d);
      await pg.mouse.click(pt.x, pt.y); await sleep(200);
      const s = await pg.evaluate((d) => { const dr = document.getElementById('trendDrawer'); if (!dr || dr.hidden) return null;
        const title = document.getElementById('tdTitle').textContent;
        const body = dr.cloneNode(true); body.querySelectorAll('#tdVal, [data-rz-sim], #tdTitle, .td-hd, #tdChart, button, a').forEach((e) => e.remove());
        const txt = body.textContent.split(d).join(' ').replace(/\b[A-Z]{1,4}-?\d{1,3}[A-Z]?\b/g, ' ').replace(/\b(TIC|PDIC)-\d+\b/g, ' ');
        return { title, digits: (txt.match(/\d[\d.,]*/g) || []).slice(0, 4), txt: txt.replace(/\s+/g, ' ').slice(0, 160) }; }, d);
      ok(!!s, `C4 ${tag} ${d}: click opened nothing (hit ${pt.hit})`);
      if (s) {
        ok(s.title.includes(d), `C4 ${tag} ${d}: drawer titled "${s.title}"`);
        ok(s.digits.length === 0, `C4 ${tag} ${d}: device card prints numbers outside a SIM value: ${s.digits.join(' ')} in "${s.txt}"`);
      }
      await pg.keyboard.press('Escape'); await sleep(120);
    }

    /* C5: keyboard */
    if (devs.out.length) {
      const d = devs.out[0];
      await pg.evaluate((d) => document.querySelector('[data-rz-equipment="' + d + '"]').focus(), d);
      await pg.keyboard.press('Enter'); await sleep(200);
      const open = await pg.evaluate(() => !document.getElementById('trendDrawer').hidden);
      await pg.keyboard.press('Escape'); await sleep(150);
      const back = await pg.evaluate((d) => ({ closed: document.getElementById('trendDrawer').hidden, focus: document.activeElement && document.activeElement.getAttribute('data-rz-equipment') }), d);
      ok(open, `C5 ${tag} ${d}: Enter did not open the card`);
      ok(back.closed && back.focus === d, `C5 ${tag} ${d}: Escape closed=${back.closed}, focus on ${back.focus}`);
    }
    /* C8: the open card is readable: its title and close button are the topmost element at their centre (not under
       the site bar), and a linked value shows the visible SIM mark */
    {
      await pg.evaluate(() => { const g = document.querySelector('[data-rz-equipment="TCV-01"]'); g.focus(); });
      await pg.keyboard.press('Enter'); await sleep(250);
      const c8 = await pg.evaluate(() => {
        const top = (id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)); };
        const sv = document.querySelector('#tdVal [data-rz-sim]');
        return { title: top('tdTitle'), close: top('tdClose'), sim: !!sv && /SIM/.test(getComputedStyle(sv, '::before').content) };
      });
      ok(c8.title, `C8 ${tag}: the card title is covered (not topmost at its centre)`);
      ok(c8.close, `C8 ${tag}: the close button is covered (not topmost at its centre)`);
      ok(c8.sim, `C8 ${tag}: the linked value in the device card has no visible SIM mark`);
      await pg.keyboard.press('Escape'); await sleep(120);
    }
    /* C7: the deferred capture keeps the pan: a 40 px drag moves the drawing on a phone, a tap does not */
    if (W < 800) {
      const box = await pg.evaluate(() => { const b = document.getElementById('layoutBox'); window.__c7 = []; ['pointerdown','pointermove','pointerup','pointerleave'].forEach((t) => b.addEventListener(t, (e) => window.__c7.push(t[7] + Math.round(e.clientX)), true)); b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 20, t0: b.style.transform }; });
      await sleep(300);
      Object.assign(box, await pg.evaluate(() => { const r = document.getElementById('layoutBox').getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 }; }));
      await pg.mouse.move(box.x, box.y); await pg.mouse.down(); await pg.mouse.move(box.x - 40, box.y, { steps: 6 }); await pg.mouse.up(); await sleep(150);
      const t1 = await pg.evaluate(() => document.getElementById('layoutBox').style.transform + ' log ' + window.__c7.join(',') + ' at ' + JSON.stringify(document.getElementById('layoutBox').getBoundingClientRect()));
      ok(/^translate\(-/.test(t1), `C7 ${tag}: a 40 px drag did not pan the layout (${box.t0} -> ${t1}; down at ${Math.round(box.x)},${Math.round(box.y)})`);
      await pg.keyboard.press('Escape'); await sleep(100);
    }
    ok(errs.length === 0, `C6 ${tag}: page errors: ${errs.slice(0, 2).join(' | ')}`);
    await pg.close();
  }
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL cdu-mini trace — ${fails.length} of ${checks} checks`); fails.slice(0, 40).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS cdu-mini trace — C1-C8: ${checks} checks; every number declared, every tile SIM-marked, every band sourced, every tag opens (1440/390, dark/light)`);
