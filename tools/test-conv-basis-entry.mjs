#!/usr/bin/env node
/**
 * PRD-CONV-BASIS-ENTRY: one basis drawer shell. Row C-A8.
 *
 *   BE1 static: dc-conventional.html and datahall.html build no drawer of their own (no #kpiBasisDrawer, no
 *       per-open keydown listener); page-local records go through RZBasisDrawer.openEntry
 *   BE2 (--browser) opening and closing a page-local record five times (Close button, backdrop, Escape) leaves the
 *       document's keydown listener count where it started
 *   BE3 (--browser) the record opens in #rz-basis-drawer with Formula / Output / Evidence / Source; focus moves to
 *       Close and returns to the card; Escape closes; the output is not painted healthy green; field text is not
 *       parsed as HTML; 0 page errors
 *
 * Run: node tools/test-conv-basis-entry.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

/* BE1 */
for (const f of ['dc-conventional.html', 'datahall.html']) {
  const s = readFileSync(f, 'utf8');
  ok(!/id\s*=\s*['"]kpiBasisDrawer|ov\.id\s*=\s*'kpiBasisDrawer'/.test(s), `BE1 ${f} still builds its own #kpiBasisDrawer`);
  ok(!/addEventListener\('keydown',function esc/.test(s), `BE1 ${f} adds a keydown listener per open`);
  ok(/RZBasisDrawer\.openEntry\(/.test(s), `BE1 ${f} does not route its page records through RZBasisDrawer.openEntry`);
}

const CASES = [
  { page: 'dc-conventional.html', key: 'dc-conventional', card: '.kpi-card[data-basis="uptime"]' },
  { page: 'datahall.html', key: 'datahall', card: '[data-basis="margin"]' },
];

if (process.argv.includes('--browser')) {
  const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
  const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp); if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); } });
  await new Promise((a) => srv.listen(0, '127.0.0.1', a));
  const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  try {
    for (const c of CASES) {
      const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
      await t.setRequestInterception(true);
      t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
      await t.setViewport({ width: 1440, height: 900 });
      await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
      await t.goto(ORIGIN + c.page, { waitUntil: 'networkidle2', timeout: 90000 });
      await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
      await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, c.key); await new Promise((a) => setTimeout(a, 1500));
      const cdp = await t.target().createCDPSession();
      const keydowns = async () => { const { result } = await cdp.send('Runtime.evaluate', { expression: 'document' }); const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId }); return listeners.filter((l) => l.type === 'keydown').length; };
      const isOpen = () => t.evaluate(() => { const h = document.getElementById('rz-basis-drawer') || document.getElementById('kpiBasisDrawer'); return !!h && h.getAttribute('aria-hidden') !== 'true' && getComputedStyle(h).display !== 'none'; });
      const openIt = () => t.evaluate((sel) => { const x = document.querySelector(sel); x.scrollIntoView({ block: 'center' }); x.focus(); x.click(); }, c.card);
      /* warm up once so the shared host exists, then count */
      await openIt(); await new Promise((a) => setTimeout(a, 300)); await t.keyboard.press('Escape'); await new Promise((a) => setTimeout(a, 200));
      const k0 = await keydowns();
      for (let i = 0; i < 5; i++) {
        await openIt(); await new Promise((a) => setTimeout(a, 250));
        const how = i % 3;
        if (how === 0) await t.evaluate(() => { const b = document.querySelector('#rz-basis-drawer [data-basis-close], #kbdCloseConv, #kbdClose'); if (b) b.click(); });
        else if (how === 1) await t.evaluate(() => { const h = document.getElementById('rz-basis-drawer') || document.getElementById('kpiBasisDrawer'); if (h) h.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
        else await t.keyboard.press('Escape');
        await new Promise((a) => setTimeout(a, 200));
      }
      const k1 = await keydowns();
      ok(k1 === k0, `BE2 ${c.page}: document keydown listeners ${k0} -> ${k1} after five open/close cycles`);
      await openIt(); await new Promise((a) => setTimeout(a, 300));
      const rec = await t.evaluate(() => {
        const h = document.getElementById('rz-basis-drawer'); if (!h || h.getAttribute('aria-hidden') !== 'false') return null;
        const out = h.querySelector('[data-output-state]'); const txt = h.textContent;
        return { formula: /Formula/.test(txt), output: /Output/.test(txt), evidence: /Evidence/.test(txt), source: /Source/.test(txt), green: out ? getComputedStyle(out).backgroundColor === 'rgb(10, 125, 40)' : null, focus: document.activeElement && document.activeElement.hasAttribute('data-basis-close') };
      });
      ok(rec && rec.formula && rec.output && rec.evidence && rec.source, `BE3 ${c.page}: record in #rz-basis-drawer ${JSON.stringify(rec)}`);
      ok(rec && rec.green === false, `BE3 ${c.page}: output state missing or painted healthy green`);
      ok(rec && rec.focus, `BE3 ${c.page}: focus did not move to Close`);
      await t.keyboard.press('Escape'); await new Promise((a) => setTimeout(a, 200));
      ok(!(await isOpen()), `BE3 ${c.page}: Escape did not close the drawer`);
      const back = await t.evaluate((sel) => document.activeElement === document.querySelector(sel), c.card);
      ok(back, `BE3 ${c.page}: focus did not return to the card`);
      /* text, never markup */
      const inj = await t.evaluate(() => { if (!window.RZBasisDrawer || !window.RZBasisDrawer.openEntry) return null; window.RZBasisDrawer.openEntry({ title: '<img src=x onerror="window.__be=1">T', formula: 'f', output: 'o', mode: 'UNAVAILABLE', source: 's' }); const h = document.getElementById('rz-basis-drawer'); const r = { img: !!h.querySelector('img'), fired: window.__be === 1 }; window.RZBasisDrawer.close(); return r; });
      ok(inj && !inj.img && !inj.fired, `BE3 ${c.page}: entry text parsed as HTML ${JSON.stringify(inj)}`);
      ok(errs.length === 0, `BE3 ${c.page}: page errors ${errs.join(' | ')}`);
      await t.close();
    }
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv basis entry — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv basis entry — BE1${process.argv.includes('--browser') ? ' + BE2-BE3 browser' : ''}: one drawer shell, no listener leak, focus in and back`);
