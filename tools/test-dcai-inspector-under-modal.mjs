#!/usr/bin/env node
// DC AI: an equipment dialog opened from the inspector is on top of the inspector. The inspector is a z-index 9999
// side sheet; the dialogs sit at 200 (DHModal) or 8000 (sheet modal). On a 390 px phone the inspector is full-screen,
// so "Open equipment HMI" opened a dialog nobody could see; at 1440 the inspector covered the dialog's right edge.
//   IM1  every equipment class that offers Open equipment HMI, 1440 and 390: five points of the dialog box
//        (four inset corners and the centre) hit the dialog, never the inspector
//   IM2  after Escape the dialog is gone; an inspector that is still open is hit-testable again, and it stays open
//        under at least 15 dialog kinds (three kinds close it with the same Escape: fire zone, main transformer, genset yard)
//   IM3  at least 20 classes were exercised per width; 0 page errors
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
      localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  await pg.evaluate(() => { const b = document.querySelector('#tabs [data-t="hall"]'); if (b) b.click(); });
  await wait(2500);
  return pg;
}
const lensTo = async (pg, l) => { await pg.evaluate((l) => { const b = document.querySelector('#p-hall [data-lens="' + l + '"]'); if (b) b.click(); }, l); await wait(900); };
const TABS = ['dash', 'hall', 'over', 'rack', 'cool', 'elec', 'net', 'fire', 'alarms', 'bms'];
for (const width of [1440, 390]) {
  const pg = await open(width);
  const seen = new Set(); let done = 0, kept = 0;
  for (const t of TABS) {
    await pg.evaluate((t) => { const b = document.querySelector('#tabs [data-t="' + t + '"]'); if (b) b.click(); }, t);
    await wait(1600);
    const refs = await pg.evaluate((t) => { const out = {}; document.querySelectorAll('#p-' + t + ' [data-rz-equipment]').forEach((el) => { const ref = el.getAttribute('data-rz-equipment'); const c = ref.split(':')[0]; if (!out[c] && el.getBoundingClientRect().width > 0) out[c] = ref; }); return out; }, t);
    for (const [cls, ref] of Object.entries(refs)) {
      if (seen.has(cls)) continue; seen.add(cls);
      const opened = await pg.evaluate((r) => { const el = document.querySelector('[data-rz-equipment="' + r + '"]'); if (!el) return false; el.scrollIntoView({ block: 'center', inline: 'center' }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, shiftKey: true })); return !!document.querySelector('aside.rz-inspector.open'); }, ref);
      if (!opened) continue;
      await wait(300);
      const has = await pg.evaluate(() => { const b = document.querySelector('.rz-inspector [data-rz-open-hmi]'); if (!b) return false; b.click(); return true; });
      if (!has) { await pg.keyboard.press('Escape'); await wait(150); continue; }
      await wait(1300);
      const r = await pg.evaluate(() => {
        const t = window.DHModal && window.DHModal.top ? window.DHModal.top() : null;
        const m = t || document.querySelector('.hmi-modal-back:not([hidden]) .hmi-modal');
        if (!m) return { none: true };
        const b = m.getBoundingClientRect(), x0 = Math.max(b.left, 0) + 12, x1 = Math.min(b.right, innerWidth) - 12, y0 = Math.max(b.top, 0) + 12, y1 = Math.min(b.bottom, innerHeight) - 12;
        const pts = { tl: [x0, y0], tr: [x1, y0], bl: [x0, y1], br: [x1, y1], c: [(x0 + x1) / 2, (y0 + y1) / 2] }, bad = [];
        for (const [k, [x, y]] of Object.entries(pts)) { const e = document.elementFromPoint(x, y); if (!e || !m.contains(e)) bad.push(k + ':' + (e ? (e.closest('aside.rz-inspector') ? 'inspector' : e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).split(' ')[0]) : 'nothing')); }
        return { id: m.id || m.className, bad };
      });
      if (r.none) { ok('IM1', false, `${width} ${ref}: Open equipment HMI opened no dialog`); await pg.keyboard.press('Escape'); await wait(200); continue; }
      done++;
      ok('IM1', r.bad.length === 0, `${width} ${ref} (${r.id}): dialog covered at ${r.bad.join(', ')}`);
      if (SHOTS && cls === 'cdu') await pg.screenshot({ path: `${SHOTS}/cdu-${width}.png` });
      await pg.keyboard.press('Escape'); await wait(350);
      const a = await pg.evaluate(() => { const t = window.DHModal && window.DHModal.top ? window.DHModal.top() : null; const gone = !t && !document.querySelector('.hmi-modal-back:not([hidden]) .hmi-modal'); const i = document.querySelector('aside.rz-inspector.open'); if (!i) return { gone, insp: false, hit: false }; const b = i.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, Math.min(b.bottom, innerHeight) - 30); return { gone, insp: true, hit: !!(e && i.contains(e)) }; });
      ok('IM2', a.gone && (!a.insp || a.hit), `${width} ${ref}: after Escape dialog gone=${a.gone}, inspector open=${a.insp}, inspector on top=${a.hit}`);
      if (a.insp) kept++;
      await pg.keyboard.press('Escape'); await wait(200);
    }
  }
  ok('IM2', kept >= 15, `${width}: the inspector stayed open under only ${kept} dialogs`);
  ok('IM3', done >= 20, `${width}: only ${done} dialogs opened from the inspector`);
  ok('IM3', pg.errors.length === 0, `${width}: page errors: ${pg.errors.slice(0, 2).join(' / ')}`);
  await pg.close();
}
await browser.close(); srv.close();
if (fails.length) { console.log(`DC AI INSPECTOR UNDER DIALOG: FAIL (${fails.length} of ${checks})`); fails.slice(0, 40).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`DC AI inspector under dialog: OK (${checks} checks, 2 widths)`);
