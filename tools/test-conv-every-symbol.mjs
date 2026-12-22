#!/usr/bin/env node
/* test-conv-every-symbol.mjs — STRICT. Every tagged symbol on every sheet of the five wired Conventional pages
   answers a click: the default sheets, CH-M-102 (condenser water) and E-S-102 (LV distribution, audit row D3). Re-proof of audit rows D1/D2 (CONV_TOTAL_AUDIT_2026-11-16): on chiller-plant 25 of 29 tagged
   items showed a pointer and did nothing; only items that belonged to a loop opened. test-conv-equipment-modal.mjs
   clicks ONE item per symbol class, which cannot see an item of an opening class that is not wired.
   E1 each `.hmi-node[data-node]` with a printed tag, clicked at the centre of its body at 1440, opens either the
       inspector (aside.rz-inspector.open, its title naming the tag) or the equipment modal directly (R186)
   E2 0 page errors over all clicks
   E3 (D10) with the inspector open at 1440, no visible control outside it is covered by it: the cockpit bar (Login,
      theme, clock) and the sheet toolbar (zoom, Fit, Shade) stay reachable. The page docks the inspector
      (body data-rz-inspector-dock="1", js/rz-inspector.js) instead of laying it over the page
   The payload content of every class (six tabs, LIVE >= 4 rows, no "—" engine version) is P2/P7 of
   test-conv-payloads.mjs; this gate proves the wiring reaches every item.
   Usage: node tools/test-conv-every-symbol.mjs [--page=chiller-plant.html] */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primeCockpitAuditDocument, enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const only = (process.argv.find((a) => a.startsWith('--page=')) || '').split('=')[1];
/* [page, sheet host, sheet name, control that shows that sheet (null = the default)] */
const PAGES = [['chiller-plant.html', '#chw-sheet-host', 'CH-M-101', null],
  ['chiller-plant.html', '#chw-sheet-host', 'CH-M-102', '[data-chw-sheet-btn="ch-m-102"]'],
  ['fire-system.html', '#fire-sheet-host', 'FS-M-101', null], ['fuel-system.html', '#fuel-sheet-host', 'FU-M-101', null],
  ['water-system.html', '#water-sheet-host', 'WT-M-101', null], ['EPMS_Telemetry.html', '#epms-sheet-host', 'E-S-101', null],
  ['EPMS_Telemetry.html', '#epms-lv-host', 'E-S-102', '[data-epms-view="lv"]']].filter(([p]) => !only || p === only);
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
const fails = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const counts = [];

try {
  for (const [page, host, sheet, show] of PAGES) {
    const pg = await browser.newPage();
    const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
    await primeCockpitAuditDocument(pg, 'dark');
    await pg.goto(ORIGIN + page, { waitUntil: 'networkidle0', timeout: 90000 });
    await enterAuthorizedAuditState(pg, page === 'EPMS_Telemetry.html' ? 'epms' : page.replace('.html', ''));
    await sleep(2000);
    if (show) { await pg.evaluate((sel) => document.querySelector(sel).click(), show); await sleep(1500); }
    const items = await pg.evaluate((h) => [...document.querySelectorAll(h + ' .hmi-node[data-node]')].map((g) => {
      const id = g.getAttribute('data-node'), tag = document.querySelector(h + ' text[data-tag-of="' + id + '"]');
      return tag ? { id, tag: tag.textContent.trim() } : null;
    }).filter(Boolean), host);
    if (!items.length) { fails.push(`${page} ${sheet}: no tagged symbol on the sheet`); await pg.close(); continue; }
    let opened = 0; const covered = { done: false };
    for (const it of items) {
      const pt = await pg.evaluate((h, id) => {
        const g = document.querySelector(h + ' .hmi-node[data-node="' + id + '"]'); if (!g) return null;
        g.scrollIntoView({ block: 'center', inline: 'center' });
        const b = g.querySelector('.b') || g.querySelector('rect,circle,path,polygon') || g; const r = b.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, host, it.id);
      if (!pt) { fails.push(`${page} ${it.tag}: symbol vanished before its click`); continue; }
      await pg.mouse.click(pt.x, pt.y);
      let st = null;
      for (let k = 0; k < 8 && !st; k++) {
        await sleep(120);
        st = await pg.evaluate((tag) => {
          if (document.querySelector('.rz-cvm:not([hidden])')) return 'modal';
          const a = document.querySelector('aside.rz-inspector.open');
          return a && a.textContent.indexOf(tag) >= 0 ? 'inspector' : null;
        }, it.tag);
      }
      if (st === 'inspector' && !covered.done) {
        covered.done = true;
        const hid = await pg.evaluate(() => {
          const a = document.querySelector('aside.rz-inspector.open'); if (!a) return [];
          const ar = a.getBoundingClientRect();
          return [...document.querySelectorAll('button, a[href], [role="button"], select, input')].filter((e) => {
            if (a.contains(e)) return false;
            const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return false;
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            if (cx < ar.left || cx > ar.right || cy < ar.top || cy > ar.bottom || cy > innerHeight || cy < 0) return false;
            /* clipped by a scrolling / clipping ancestor (a sheet frame panned past it) = not on screen, not covered */
            for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
              const cs = getComputedStyle(p); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
              const pr = p.getBoundingClientRect(); if (cx < pr.left || cx > pr.right || cy < pr.top || cy > pr.bottom) return false;
            }
            const top = document.elementFromPoint(cx, cy); return !!top && a.contains(top);
          }).map((e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 24));
        });
        if (hid.length) fails.push(`${page} ${sheet} E3: the open inspector covers ${hid.length} control(s): ${hid.join(' | ')}`);
      }
      if (st) opened++;
      else fails.push(`${page} ${sheet} ${it.tag} (${it.id}): click opened neither the inspector nor the equipment modal`);
      await pg.keyboard.press('Escape'); await sleep(120);
      if (await pg.evaluate(() => !!document.querySelector('.rz-cvm:not([hidden])'))) { await pg.keyboard.press('Escape'); await sleep(120); }
    }
    counts.push(`${sheet} ${opened}/${items.length}`);
    if (errs.length) fails.push(`${page}: page errors ${errs.slice(0, 3).join(' | ')}`);
    await pg.close();
  }
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL conv every symbol — ${fails.length} finding(s)`); fails.slice(0, 40).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv every symbol — E1-E3: ${counts.join(', ')} tagged symbols open on click, the docked inspector covers no control`);
