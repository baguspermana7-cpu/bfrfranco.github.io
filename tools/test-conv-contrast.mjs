#!/usr/bin/env node
// Conventional text contrast: the nine Conventional cockpit pages at rest, signed in, 1440 px and 390 px, dark and light.
//   CC1  0 text elements under WCAG AA (4.5:1, 3:1 large) by the axe-core colour-contrast rule
//   CC2  the rule judged text on every page (passes + violations > 20), 0 page errors
//   CC4  landing photo callouts (axe cannot judge text over an image): label and value against the chip's own
//        background, composited over a white and over a black photo pixel, worst case >= 4.5:1, both themes
//   CC3  the theme asked for is the theme shown; a page with no light theme is judged once, in dark, and is named in the result
// --list prints every finding grouped by selector kind.
import http from 'http';
import fs from 'fs';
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

let PAGE, ROOTID, THEME = 'dark';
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
  await pg.evaluateOnNewDocument((entries, theme) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', theme); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }), THEME);
  await pg.goto(ORIGIN + PAGE, { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, ROOTID);
  await wait(1500);
  return pg;
}
const AXE = fs.readFileSync(path.join(ROOT, 'tools/vendor/axe.min.js'), 'utf8');
const LIST = process.argv.includes('--list');
const PAGES = [['dc-conventional.html', 'dc-conventional'], ['datahall.html', 'datahall'], ['chiller-plant.html', 'chiller-plant'],
  ['water-system.html', 'water-system'], ['fire-system.html', 'fire-system'], ['fuel-system.html', 'fuel-system'],
  ['ict.html', 'ict'], ['EPMS_Telemetry.html', 'epms'], ['cdu-mini-bms.html', 'cdu-mini-bms']];
let judged = 0; const darkOnly = [];
for (const [page, root] of PAGES) {
  PAGE = page; ROOTID = root;
  for (const width of [1440, 390]) for (const tm of ['dark', 'light']) {
    THEME = tm; const theme = tm + ' ' + width;
    const pg = await open(width);
    if (tm === 'light' && await pg.evaluate(() => document.documentElement.getAttribute('data-theme') !== 'light')) { if (width === 1440) darkOnly.push(page); await pg.close(); continue; }   // no light theme: the dark run judged it
    await pg.evaluate(AXE);
    const r = await pg.evaluate(async () => {
      const res = await axe.run(document, { runOnly: ['color-contrast'], resultTypes: ['violations', 'passes'] });
      const g = {}; let bad = 0, pass = 0;
      for (const v of res.passes) pass += v.nodes.length;
      for (const v of res.violations) for (const nd of v.nodes) {
        bad++; const d = (nd.any[0] && nd.any[0].data) || {}; let el = null; try { el = document.querySelector(nd.target[0]); } catch (x) { /* shadow target */ }
        const c = el ? String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).trim().split(/\s+/)[0] : '';
        const k = (el ? el.tagName.toLowerCase() + (c ? '.' + c : '') : String(nd.target[0])) + ' ' + d.fgColor + ' on ' + d.bgColor + ' ' + d.contrastRatio;
        g[k] = (g[k] || 0) + 1;
      }
      return { bad, pass, shown: document.documentElement.getAttribute('data-theme') || '', list: Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' x' + n) };
    });
    judged += r.pass + r.bad;
    ok('CC1', r.bad === 0, `${page} ${theme}: ${r.bad} text element(s) under AA: ${r.list.slice(0, LIST ? 40 : 4).join(' | ')}`);
    ok('CC2', r.pass + r.bad > 20, `${page} ${theme}: the rule judged only ${r.pass + r.bad} elements`);
    ok('CC2', pg.errors.length === 0, `${page} ${theme}: page errors: ${pg.errors.slice(0, 2).join(' / ')}`);
    ok('CC3', r.shown === tm || r.shown === '', `${page}: asked for ${theme}, shown ${r.shown}`);
    if (page === 'dc-conventional.html') {
      const c4 = await pg.evaluate(() => {
        const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
        const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
        const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
        const out = []; let seen = 0;
        for (const e of document.querySelectorAll('.callout .callout-label, .callout .callout-value')) {
          if (e.getBoundingClientRect().width < 2 || !e.textContent.trim()) continue; seen++;
          const chip = rgba(getComputedStyle(e.closest('.callout')).backgroundColor), ink = rgba(getComputedStyle(e).color);
          let worst = 99;
          for (const photo of [[255, 255, 255, 1], [0, 0, 0, 1]]) { const bg = over(chip, photo), a = lum(over(ink, bg.concat(1))), b = lum(bg); worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)); }
          if (worst < 4.5) out.push(e.textContent.trim().slice(0, 14) + ' ' + worst.toFixed(2));
        }
        return { seen, out };
      });
      ok('CC4', c4.seen >= 6, `${page} ${theme}: only ${c4.seen} callout texts seen`);
      ok('CC4', c4.out.length === 0, `${page} ${theme}: callout text under 4.5:1 on its chip: ${c4.out.join(' | ')}`);
    }
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${page}-${tm}-${width}.png` });
    await pg.close();
  }
}
await browser.close(); srv.close();
if (fails.length) { console.log(`CONV TEXT CONTRAST: FAIL (${fails.length} of ${checks})`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`Conventional text contrast: OK (${checks} checks, ${PAGES.length} pages x 2 widths, ${judged} text elements judged; dark only: ${darkOnly.length ? darkOnly.join(', ') : 'none'})`);
