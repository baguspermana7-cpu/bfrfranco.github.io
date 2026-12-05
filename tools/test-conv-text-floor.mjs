#!/usr/bin/env node
// Conventional text floor: no visible HTML text on a Conventional cockpit page renders under 8.5 px, the same
// floor the drawings and the DC AI page hold. SVG labels have their own gates; this covers the HTML around them.
//   CF1  each page at rest, 1440: 0 visible HTML text elements with computed font-size < 8.5 px
//   CF4  each page at rest, 390: 0 visible HTML text elements under 10 px (a phone is held further from a 9 px label
//        than a desk monitor shows it; 10 px is the smallest label of the cockpit design language)
//   CF2  each page, 390 and 820 (upright tablet): the document does not scroll sideways
//   CF8  each page, 820: a value in the bottom status bar (.status-value) stays on one line (the EPMS bar had 500 px
//        for nine items: "43,500 kW" broke in two and the clock left the screen)
//   CF6  each page, 1440 and 390, scrolled down: the cockpit bar (.cv-bar) is still at the top of the screen
//        (a body as tall as the screen ends the bar's sticky range: it scrolled away on ict and on the phone landing)
//   CF5  each page, 390, scrolled 1,500 px down: sticky and fixed bars cover at most 25 % of the screen height
//        (a control block that stays pinned left 59 % of a phone screen for the readings it controls)
//   CF7  each page, 1440: in a label and value row of the side rail (.stat-row) the value starts at least 6 px after
//        the label, and a value that wraps to a second line is set flush right (a wrapped study id ran into its label)
//   CF9  each page on a landscape phone (844 x 390), scrolled 1,500 px down: sticky and fixed bars cover at most 25 % of
//        the screen height (the CDU control block stayed pinned over 57 % and the water status bar over 29 %: both
//        only went static under 768 px of width, and a turned phone is 844 px wide)
//   CF3  the scan saw text on every page (a scan of nothing proves nothing); 0 page errors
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

let PAGE, ROOTID;
async function open(width) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  const land = width === 844, phone = width < 500 || land;   // 844 = a phone turned on its side: 844 x 390
  await pg.setViewport({ width, height: land ? 390 : phone ? 844 : 900, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  await pg.evaluateOnNewDocument((entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + PAGE, { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, ROOTID);
  await wait(1500);
  return pg;
}
const FLOOR = 8.5, PHONE_FLOOR = 10;
const PAGES = [['dc-conventional.html', 'dc-conventional'], ['datahall.html', 'datahall'], ['chiller-plant.html', 'chiller-plant'],
  ['water-system.html', 'water-system'], ['fire-system.html', 'fire-system'], ['fuel-system.html', 'fuel-system'],
  ['ict.html', 'ict'], ['EPMS_Telemetry.html', 'epms'], ['cdu-mini-bms.html', 'cdu-mini-bms']];
for (const [page, root] of PAGES) {
  PAGE = page; ROOTID = root;
  for (const width of [1440, 390, 820, 844]) {
    const pg = await open(width);
    const r = await pg.evaluate((floor) => {
      const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; };
      const small = {}; let seen = 0;
      for (const e of document.body.querySelectorAll('*')) {
        if (e.closest('svg') || !vis(e)) continue;
        if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        seen++;
        const px = parseFloat(getComputedStyle(e).fontSize);
        if (px < floor) { const k = (e.tagName.toLowerCase() + '.' + String(e.className || '').trim().split(/\s+/).join('.')) + ' ' + px + 'px'; small[k] = (small[k] || 0) + 1; }
      }
      const wrapped = [...document.querySelectorAll('.status-bar .status-value')].filter((e) => vis(e) && e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).fontSize) * 1.9).map((e) => e.id + ' "' + e.textContent.trim() + '"');
      return { seen, small, wrapped, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    }, width === 390 ? PHONE_FLOOR : FLOOR);
    const list = Object.entries(r.small).map(([k, n]) => k + ' x' + n);
    if (width === 390) ok('CF4', list.length === 0, `${page} 390: text under ${PHONE_FLOOR} px: ${list.join(' | ')}`);
    else ok('CF1', list.length === 0, `${page} ${width}: text under ${FLOOR} px: ${list.join(' | ')}`);
    if (width !== 1440) ok('CF2', r.scroll <= 1, `${page} ${width}: document scrolls sideways by ${r.scroll} px`);
    if (width === 820) ok('CF8', r.wrapped.length === 0, `${page} 820: status values broken over two lines: ${r.wrapped.join(' | ')}`);
    if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${page}-${width}.png` });
    { const b6 = await pg.evaluate(async () => { const bar = document.querySelector('.cv-bar'); if (!bar) return null;
        const max = document.documentElement.scrollHeight - innerHeight; if (max < 120) return { skip: 1 };
        window.scrollTo(0, Math.min(900, max)); await new Promise((r) => setTimeout(r, 300));
        const o = { top: Math.round(bar.getBoundingClientRect().top), y: Math.round(scrollY) }; window.scrollTo(0, 0); return o; });
      if (b6 && !b6.skip) ok('CF6', Math.abs(b6.top) <= 1, `${page} ${width}: the cockpit bar is at y ${b6.top} after scrolling ${b6.y} px`); }
    if (width === 1440) {
      const rows = await pg.evaluate(() => { const bad = []; let n = 0;
        for (const row of document.querySelectorAll('.stat-row')) { const l = row.querySelector('.stat-label'), v = row.querySelector('.stat-value'); if (!l || !v) continue;
          const lr = l.getBoundingClientRect(), vr = v.getBoundingClientRect(); if (lr.width < 2 || vr.width < 2) continue; n++;
          const gap = Math.round(vr.left - lr.right), cs = getComputedStyle(v), wrapped = vr.height > parseFloat(cs.fontSize) * 1.9;
          if (gap < 6) bad.push(l.textContent.trim() + ': gap ' + gap + ' px'); else if (wrapped && cs.textAlign !== 'right' && cs.textAlign !== 'end') bad.push(l.textContent.trim() + ': wrapped value is set ' + cs.textAlign); }
        return { n, bad }; });
      if (rows.n) ok('CF7', rows.bad.length === 0, `${page} 1440: side rail rows (${rows.n}): ${rows.bad.join(' | ')}`);
    }
    if (width === 390 || width === 844) {
      await pg.evaluate(() => window.scrollTo(0, Math.min(1500, document.documentElement.scrollHeight - innerHeight))); await wait(500);
      const c = await pg.evaluate(() => { let top = 0, bot = 0; const who = [];
        for (const e of document.body.querySelectorAll('*')) { const cs = getComputedStyle(e); if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
          if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || cs.pointerEvents === 'none') continue;
          const r = e.getBoundingClientRect(); if (r.width < 200 || r.height < 20 || r.bottom <= 0 || r.top >= innerHeight) continue;
          if (cs.position === 'sticky' && Math.abs(r.top - (parseFloat(cs.top) || 0)) > 2 && Math.abs(innerHeight - r.bottom - (parseFloat(cs.bottom) || 0)) > 2) continue;   // not pinned right now
          who.push((e.id ? '#' + e.id : '.' + String(e.className).split(' ')[0]) + ' ' + Math.round(r.top) + '..' + Math.round(r.bottom));
          if (r.top < innerHeight / 2) top = Math.max(top, Math.min(r.bottom, innerHeight)); else bot = Math.max(bot, innerHeight - Math.max(r.top, 0)); }
        return { pct: Math.round((top + bot) / innerHeight * 100), who, y: Math.round(scrollY) }; });
      ok(width === 844 ? 'CF9' : 'CF5', c.pct <= 25, `${page} ${width === 844 ? '844 x 390' : '390'}: pinned bars cover ${c.pct} % of the screen at scroll ${c.y}: ${c.who.join(' | ')}`);
      if (process.argv.includes('--cover')) console.log(`  cover ${page}: ${c.pct} % · ${c.who.join(' | ')}`);
    }
    ok('CF3', r.seen > 20, `${page} ${width}: only ${r.seen} text elements seen`);
    ok('CF3', pg.errors.length === 0, `${page} ${width}: page errors: ${pg.errors.slice(0, 2).join(' / ')}`);
    await pg.close();
  }
}
await browser.close(); srv.close();
if (fails.length) { console.log(`CONV TEXT FLOOR: FAIL (${fails.length} of ${checks})`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`Conventional text floor: OK (${checks} checks, ${PAGES.length} pages x 4 screens, floor ${FLOOR} px, ${PHONE_FLOOR} px at 390)`);
