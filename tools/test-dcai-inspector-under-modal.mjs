#!/usr/bin/env node
// DC AI: an equipment dialog opened from the inspector is on top of the inspector. The inspector is a z-index 9999
// side sheet; the dialogs sit at 200 (DHModal) or 8000 (sheet modal). On a 390 px phone the inspector is full-screen,
// so "Open equipment HMI" opened a dialog nobody could see; at 1440 the inspector covered the dialog's right edge.
//   IM1  every equipment class that offers Open equipment HMI, 1440 and 390: six points of the dialog box (four inset
//        corners, top centre, centre) and its close button hit the dialog, never the inspector or the cockpit bar.
//        Measured with inert lifted: elementFromPoint skips the inert page behind a dialog, so it could not see the
//        cockpit bar painted over the MV single-line dialog's header on a phone.
//   IM2  after Escape the dialog is gone; an inspector that is still open is hit-testable again, and it stays open
//        under at least 15 dialog kinds (three kinds close it with the same Escape: fire zone, main transformer, genset yard)
//   IM3  at least 20 classes were exercised per width; 0 page errors
//   IM4  no control in a dialog is cut off by an ancestor that does not scroll (the sheet toolbar lost Shade on a phone)
//   IM5  at 390 a dialog's drawing is at least 300 px wide (the MV single-line drawing was 140 px beside its results)
//   IM7  at 390 a sheet toolbar (in a dialog or on a tab) needs no sideways scroll and its Find list is at least 96 px wide (it was a
//        10 px sliver, and Shade sat off screen)
//   IM6  the MV single-line results panel folds and unfolds: its toggle stays reachable in both states (folded, the
//        panel was 0 px wide with the toggle inside it: no way back)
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
    if (width === 390) {
      /* IM7 on the tab's own sheets (not in a dialog) */
      const bars = await pg.evaluate(() => [...document.querySelectorAll('.hmi-bar')].filter((b) => b.getBoundingClientRect().width > 50).map((b) => { const f = b.querySelector('.hmi-find'); return { no: (b.querySelector('.hmi-sheet-no') || {}).textContent, over: b.scrollWidth - b.clientWidth, find: f ? Math.round(f.getBoundingClientRect().width) : null }; }));
      for (const x of bars) { ok('IM7', x.over <= 1, `390 tab ${t} sheet ${x.no}: the toolbar is ${x.over} px wider than its box`); if (x.find !== null) ok('IM7', x.find >= 96, `390 tab ${t} sheet ${x.no}: the Find list is ${x.find} px wide`); }
    }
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
        /* the page behind a dialog is inert, and elementFromPoint skips inert content: the hit test would not see
           the cockpit bar painted over a dialog. Lift inert for the measurement, then put it back. */
        const inert = [...document.querySelectorAll('[inert]')]; inert.forEach((e) => e.removeAttribute('inert'));
        const who = (e) => (e ? (m.contains(e) ? '' : e.closest('aside.rz-inspector') ? 'inspector' : e.closest('.cv-bar') ? 'cockpit bar' : e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).split(' ')[0]) : 'nothing');
        const box = m.querySelector('.sld-mimic-panel') || m;   /* #sldMimic is a full-screen backdrop: its panel is the dialog box */
        const b = box.getBoundingClientRect(), x0 = Math.max(b.left, 0) + 12, x1 = Math.min(b.right, innerWidth) - 12, y0 = Math.max(b.top, 0) + 12, y1 = Math.min(b.bottom, innerHeight) - 12;
        const pts = { tl: [x0, y0], tc: [(x0 + x1) / 2, y0], tr: [x1, y0], bl: [x0, y1], br: [x1, y1], c: [(x0 + x1) / 2, (y0 + y1) / 2] }, bad = [];
        for (const [k, [x, y]] of Object.entries(pts)) { const w = who(document.elementFromPoint(x, y)); if (w) bad.push(k + ':' + w); }
        const cl = m.querySelector('[class*="close"]');
        if (cl) { const c = cl.getBoundingClientRect(); const w = who(document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2)); if (w) bad.push('close button:' + w); }
        inert.forEach((e) => e.setAttribute('inert', ''));
        /* IM4: a control cut by an ancestor that does not scroll cannot be reached */
        const cut = [];
        m.querySelectorAll('button, select, input, a[href]').forEach((el) => {
          if (el.closest('svg')) return; const e = el.getBoundingClientRect(); if (e.width < 2 || e.height < 2 || getComputedStyle(el).visibility === 'hidden') return;
          for (let p = el.parentElement; p && m.contains(p); p = p.parentElement) {
            const c = getComputedStyle(p), pb = p.getBoundingClientRect();
            if (c.overflowX === 'visible' || (e.right <= pb.right + 1 && e.left >= pb.left - 1)) continue;
            if (!/(auto|scroll)/.test(c.overflowX)) cut.push((el.textContent.trim().slice(0, 12) || el.tagName.toLowerCase()) + ' ends ' + Math.round(e.right) + ', .' + String(p.className).split(' ')[0] + ' ends ' + Math.round(pb.right));
            break;
          }
        });
        const fr = m.querySelector('.hmi-frame');
        /* IM7: the sheet toolbar needs no sideways scroll, and its Find list is wide enough to read */
        const bar = m.querySelector('.hmi-bar'), fd = bar && bar.querySelector('.hmi-find');
        const tb = bar ? { over: bar.scrollWidth - bar.clientWidth, find: fd ? Math.round(fd.getBoundingClientRect().width) : null } : null;
        return { id: m.id || m.className, bad, cut, tb, frame: fr ? Math.round(fr.getBoundingClientRect().width) : null };
      });
      if (r.none) { ok('IM1', false, `${width} ${ref}: Open equipment HMI opened no dialog`); await pg.keyboard.press('Escape'); await wait(200); continue; }
      done++;
      ok('IM1', r.bad.length === 0, `${width} ${ref} (${r.id}): dialog covered at ${r.bad.join(', ')}`);
      ok('IM4', r.cut.length === 0, `${width} ${ref} (${r.id}): control cut off and not scrollable: ${r.cut.join('; ')}`);
      if (r.frame !== null && width === 390) ok('IM5', r.frame >= 300, `${width} ${ref} (${r.id}): the drawing is ${r.frame} px wide`);
      if (r.tb && width === 390) {
        ok('IM7', r.tb.over <= 1, `${width} ${ref} (${r.id}): the sheet toolbar is ${r.tb.over} px wider than its box (a button sits off screen)`);
        if (r.tb.find !== null) ok('IM7', r.tb.find >= 96, `${width} ${ref} (${r.id}): the Find list is ${r.tb.find} px wide`);
      }
      if (cls === 'sld-mv-sub') {
        /* IM6: the results panel folds and unfolds; its toggle stays reachable in both states */
        const fold = async () => pg.evaluate(() => { const b = document.getElementById('sldResultsToggle'), body = document.getElementById('sldResultsBody'); if (!b) return null; b.click(); const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { w: Math.round(r.width), hit: e === b || b.contains(e), body: Math.round(body.getBoundingClientRect().height), exp: b.getAttribute('aria-expanded') }; });
        const f1 = await fold(); await wait(150); if (SHOTS) await pg.screenshot({ path: `${SHOTS}/sld-folded-${width}.png` }); const f2 = await fold(); await wait(150);
        ok('IM6', !!f1 && f1.w >= 18 && f1.hit && f1.body === 0 && f1.exp === 'false', `${width} results panel folded: toggle ${f1 && f1.w} px wide, reachable=${f1 && f1.hit}, body ${f1 && f1.body} px, aria-expanded=${f1 && f1.exp}`);
        ok('IM6', !!f2 && f2.hit && f2.body > 40 && f2.exp === 'true', `${width} results panel unfolded again: reachable=${f2 && f2.hit}, body ${f2 && f2.body} px, aria-expanded=${f2 && f2.exp}`);
      }
      if (SHOTS && (cls === 'cdu' || cls === 'sld-mv-sub')) await pg.screenshot({ path: `${SHOTS}/${cls}-${width}.png` });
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
