#!/usr/bin/env node
/* test-conv-sequence-palette.mjs — STRICT. The sequence-of-operations diagram (js/conv/sequence-view.js, drawn by
   js/rz-diagram.js) resolves every colour it asks for on every Conventional page that shows it.
   Why: rz-diagram.js paints with var(--bg1) … var(--o) / var(--g) / var(--r) / var(--c). sequence-view.js maps seven of
   them on .rz-cvm-seq, but not the accent and state channels. On fuel-system and EPMS_Telemetry nothing defines --o,
   --g, --r or --c, so the lit step lost its amber and the state colours fell back to the browser default.
   test-rz-diagram-engine.mjs T3 saw it only as "never defines" (it reads html + css, not the runtime style).
   SP1 for every sequence the page has (RZSequences.get), in the modal panel scope (.rz-cvm-panel), at the last step:
       every custom property named in a fill / stroke / color of the rendered figure resolves (non-empty) at that element
   SP2 the lit step is painted in the modal accent (--cvm-acc), not black or none
   SP3 0 page errors
   Pages: chiller-plant, fuel-system, EPMS_Telemetry; dark and light.
   Usage: node tools/test-conv-sequence-palette.mjs */
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primeCockpitAuditDocument } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const KEYS = fs.readdirSync(path.join(ROOT, 'data/sequences')).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
const PAGES = ['chiller-plant.html', 'fuel-system.html', 'EPMS_Telemetry.html'];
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
const counts = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  for (const page of PAGES) for (const theme of ['dark', 'light']) {
    const pg = await browser.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
    await primeCockpitAuditDocument(pg, theme);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/${page}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await sleep(1500);
    const res = await pg.evaluate(async (keys) => {
      const out = { seqs: [], bad: [], lit: [] };
      if (!window.RZConvSequence || !window.RZSequences) return { missing: true };
      /* the block only ever shows inside the equipment modal, whose stylesheet (the --cvm-* tokens) is injected on open */
      if (!document.getElementById('rz-cvm-css') && window.RZConvModal) { try { window.RZConvModal.open({ tabs: [] }); } catch (e) { /* css() runs first; an empty payload throws after it */ } try { window.RZConvModal.close(); } catch (e) { /* not open */ } }
      if (!document.getElementById('rz-cvm-css')) out.bad.push('the equipment modal stylesheet is not on the page');
      for (const k of keys) {
        const html = window.RZConvSequence.block(k); if (!html) continue;
        const host = document.createElement('div'); host.className = 'rz-cvm-panel'; host.innerHTML = html;
        document.body.appendChild(host); window.RZConvSequence.bind(host);
        const sim = host.querySelector('[data-seq-sim]'); if (sim) sim.click();
        await new Promise((r) => setTimeout(r, 50));
        out.seqs.push(k);
        const fig = host.querySelector('svg'); if (!fig) { out.bad.push(k + ': no figure'); host.remove(); continue; }
        const acc = getComputedStyle(host).getPropertyValue('--cvm-acc').trim();
        for (const el of [fig, ...fig.querySelectorAll('*')]) {
          const src = ['fill', 'stroke', 'color', 'style'].map((a) => el.getAttribute(a) || '').join(' ');
          for (const m of src.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
            if (!getComputedStyle(el).getPropertyValue(m[1]).trim()) out.bad.push(`${k}: ${el.tagName} ${m[1]} undefined`);
          }
        }
        const b = fig.querySelector('rect[data-rzd-state="on"]');
        const probe = document.createElement('span'); probe.style.color = acc; host.appendChild(probe);
        out.lit.push({ k, stroke: b ? getComputedStyle(b).stroke : null, acc: getComputedStyle(probe).color });
        host.remove();
      }
      return out;
    }, KEYS);
    if (res.missing) { fails.push(`${page} ${theme}: RZConvSequence / RZSequences not loaded`); await pg.close(); continue; }
    if (!res.seqs.length) fails.push(`${page} ${theme}: no sequence rendered`);
    const uniq = [...new Set(res.bad)];
    if (uniq.length) fails.push(`SP1 ${page} ${theme}: ${uniq.length} unresolved: ${uniq.slice(0, 6).join(' ; ')}`);
    for (const l of res.lit) {
      if (l.stroke !== l.acc) fails.push(`SP2 ${page} ${theme} ${l.k}: the lit step is stroked ${l.stroke}, the modal accent is ${l.acc}`);
    }
    if (errs.length) fails.push(`SP3 ${page} ${theme}: ${errs.slice(0, 2).join(' | ')}`);
    counts.push(`${page.replace('.html', '')} ${theme} ${res.seqs.join('+')}`);
    await pg.close();
  }
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL conv sequence palette — ${fails.length} finding(s)`); fails.slice(0, 30).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv sequence palette — SP1-SP3: every colour the sequence figure asks for resolves, the lit step is painted (${counts.join(', ')})`);
