#!/usr/bin/env node
// Second Brain gate (Apps/second brain/, v3.132.0). Laws:
//   SB1  every inline handler (onclick=, oninput=, ...) on the three pages names a function the page defines
//        globally: index.html wrapped its code in an IIFE and the sidebar close button threw
//        "closeSB is not defined" on every click (audit 2026-12-14).
//   SB2  every visible button / tab clicked at 390 and 1440 with a root test session: 0 page errors,
//        no sideways scroll, non-GET requests blocked.
//   SB3  every third-party script names an exact version and carries an integrity hash
//        (vector-index loaded d3@7, a moving target, with no hash).
//   SB4  sync-graph.py --strict passes, reads labels with escaped quotes whole ("Art-22: NVIDIA\" was cut at
//        the apostrophe) and finds a vault note for every node.
//   SB5  a FORGED root session ({role:'root'} typed into localStorage) never unlocks a page, not for one frame:
//        the old inline gates read localStorage directly and opened the page until auth.js re-locked it (live,
//        1 of 12 loads stayed open, 2026-12-14). One gate file (sb-gate.js) decides from the role auth.js has
//        PROVEN; the codebase-graph generator emits that gate too, and no page or generator reads the session
//        record itself.
//   SB6  the lock is not a trap: a proven root (auth.js stubbed to report it) opens the page on rz-auth-change,
//        and losing the proof closes it again.
// The page code is served from this checkout; third-party CDNs are reached as the page asks.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'Apps', 'second brain');
const PAGES = ['index.html', 'codebase-graph.html', 'vector-index.html'];
const fails = [];
let checks = 0;
const law = (ok, msg) => { checks++; if (!ok) fails.push(msg); };

// SB3 + SB1 (static part): the handler names
const handlerNames = {};
for (const pg of PAGES) {
  const src = fs.readFileSync(path.join(DIR, pg), 'utf8');
  for (const m of src.matchAll(/<script[^>]*\ssrc="(https?:[^"]+)"[^>]*>/g)) {
    const tag = m[0], url = m[1];
    law(/@\d+\.\d+\.\d+/.test(url), `SB3 ${pg}: ${url} names no exact version`);
    law(/\sintegrity="sha(256|384|512)-/.test(tag), `SB3 ${pg}: ${url} carries no integrity hash`);
  }
  law(!/rz_premium_session/.test(src), `SB5 ${pg}: reads the session record itself (the gate must ask auth.js)`);
  law(/<script[^>]*\ssrc="sb-gate\.js\?v=[^"]+"[^>]*>/.test(src), `SB5 ${pg}: does not load sb-gate.js`);
  law(/<body[^>]*class="[^"]*\blocked\b/.test(src), `SB5 ${pg}: <body> does not start locked (content shows before the gate runs)`);
  handlerNames[pg] = [...new Set([...src.matchAll(/\son[a-z]+="\s*([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]))];
}

{
  const gen = fs.readFileSync(path.join(DIR, 'rebuild-codebase-graph.py'), 'utf8');
  law(!/rz_premium_session/.test(gen), 'SB5 rebuild-codebase-graph.py writes a gate that reads the session record itself');
  law(/sb-gate\.js/.test(gen), 'SB5 rebuild-codebase-graph.py does not emit sb-gate.js');
}

// SB4
let sg = '', sgCode = 0;
try { sg = execFileSync('python3', [path.join(DIR, 'sync-graph.py'), '--strict'], { cwd: ROOT, encoding: 'utf8' }); }
catch (e) { sg = String(e.stdout || ''); sgCode = e.status; }
law(sgCode === 0, `SB4 sync-graph.py --strict exit ${sgCode}`);
law(!/\\\s+\(/.test(sg), 'SB4 sync-graph reads a label cut at an escaped quote (ends in a backslash)');
const missing = (sg.match(/Missing notes:\s*(\d+)/) || [])[1];
law(missing === '0', `SB4 ${missing} graph nodes have no vault note`);

// SB1 + SB2 in a browser
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/Apps/second%20brain/`;
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
try {
  for (const W of [1440, 390]) for (const pg of PAGES) {
    const p = await browser.newPage();
    const errs = [];
    await p.setViewport({ width: W, height: W < 500 ? 844 : 900, isMobile: W < 500, hasTouch: W < 500 });
    p.on('dialog', (d) => d.dismiss().catch(() => {}));
    p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
    await p.setRequestInterception(true);
    p.on('request', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.method()) ? r.continue() : r.abort()));
    await p.evaluateOnNewDocument(() => {
      try { localStorage.setItem('rz_premium_session', JSON.stringify({ email: 'gate@test.localhost', tier: 'root', role: 'root', expires: new Date(Date.now() + 864e5).toISOString() })); } catch (e) { /* storage off */ }
      // SB5 probe: record every moment <body> exists without the locked class
      window.__sbOpen = 0;
      const look = () => { if (document.body && !document.body.classList.contains('locked')) window.__sbOpen++; };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      const t = setInterval(look, 20); setTimeout(() => clearInterval(t), 6000);
    });
    await p.goto(BASE + pg, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 4000));
    const open = await p.evaluate(() => window.__sbOpen);
    law(open === 0, `SB5 ${pg} ${W}: a forged root session left the page unlocked in ${open} sample(s)`);
    // SB6: the lock is not a trap. When auth.js reports a PROVEN root (stubbed here: no real account is used)
    // and announces it, the page opens; when the proof goes away, it closes again.
    const sb6 = await p.evaluate(async () => {
      const A = window._rzAuth; if (!A) return 'no _rzAuth';
      const real = A.getRoleFromSession;
      const wait = () => new Promise((r) => setTimeout(r, 200));
      A.getRoleFromSession = () => 'root'; window.dispatchEvent(new Event('rz-auth-change')); await wait();
      const opened = !document.body.classList.contains('locked');
      A.getRoleFromSession = real; window.dispatchEvent(new Event('rz-auth-change')); await wait();
      const closed = document.body.classList.contains('locked');
      return opened && closed ? 'ok' : `opened ${opened} closed ${closed}`;
    });
    law(sb6 === 'ok', `SB6 ${pg} ${W}: proven root ${sb6}`);
    const undef = await p.evaluate((names) => names.filter((n) => typeof window[n] !== 'function'), handlerNames[pg]);
    law(undef.length === 0, `SB1 ${pg}: inline handler names no global function: ${undef.join(', ')}`);
    const n = await p.evaluate(() => {
      const v = [...document.querySelectorAll('button,[role=tab],[data-tab],[data-filter],[data-group]')]
        .filter((e) => e.getClientRects().length && !e.disabled && !/login|sign/i.test(e.textContent));
      v.forEach((e, i) => e.setAttribute('data-sb-gate', i));
      return v.length;
    });
    for (let i = 0; i < Math.min(n, 60); i++) {
      const before = errs.length;
      const label = await p.$eval(`[data-sb-gate="${i}"]`, (e) => { e.click(); return (e.textContent || e.getAttribute('aria-label') || e.title || e.className || '').trim().replace(/\s+/g, ' ').slice(0, 30); }).catch(() => null);
      await new Promise((r) => setTimeout(r, 250));
      if (label != null && errs.length > before) fails.push(`SB2 ${pg} ${W}: clicking "${label}" threw ${errs[errs.length - 1]}`);
      await p.keyboard.press('Escape').catch(() => {});
    }
    // a page error with no click to blame (load, timers)
    checks++;
    const sx = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    law(sx <= 1, `SB2 ${pg} ${W}: page scrolls ${sx} px sideways`);
    law(errs.length === 0 || fails.some((f) => f.startsWith(`SB2 ${pg} ${W}`)), `SB2 ${pg} ${W}: page errors ${[...new Set(errs)].join(' | ')}`);
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (fails.length) {
  console.log(`SECOND BRAIN: ${fails.length} FAIL of ${checks}`);
  for (const f of fails) console.log('  ' + f);
  process.exit(1);
}
console.log(`SECOND BRAIN: OK (${checks} checks: inline handlers, every button at 390/1440, pinned CDN scripts, graph sync + vault notes)`);
