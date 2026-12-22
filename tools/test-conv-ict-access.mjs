#!/usr/bin/env node
/**
 * PRD-CONV-ICT-ACCESS: the access layer states what the basis knows. Row E-H7.
 * The page claimed 20 installed access switches (five "ToR" per hall, "5 / 5 UP") for 2,000 racks. The governed study
 * fixes logical access groups of up to 12 racks; the physical switch count waits for an approved network brief
 * (manual/ict.html). So the page shows the groups and names the switch count as pending; it never invents one.
 *
 *   IA1 static: ict.html authors no access-switch count and no 'ToR nn-nn' ranges
 *   IA2 (--browser) one access node per hall (A-D), each reads "<g> groups", g = ceil(racks / 12); no page
 *       text claims installed access switches or "ToR UP"
 *   IA3 the Bases line prints the PUE from the engine (it typed 1.45); 0 page errors
 *   IA4 (E-L1) no page prints a rack count above the installed positions: ict.html and the dc-conventional Tech Spec
 *       show the positions and IT per position, never a 6 / 8 / 10 kW rack-equivalent count
 *
 * Run: node tools/test-conv-ict-access.mjs [--browser]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const src = readFileSync('ict.html', 'utf8');
ok(!/(installed|usable|survivable)Switches\s*:/.test(src), 'IA1 ict.html authors an access-switch count');
ok(!/<b>1\.45<\/b>/.test(src), 'IA3 ict.html types the PUE in the Bases line');
ok(!/'ToR \d\d-\d\d · Hall/.test(src), "IA1 ict.html still types access-node labels like 'ToR 01-05 · Hall A'");
const B = require(resolve(ROOT, 'js/conv-design-basis.js'));
const S = require(resolve(ROOT, 'js/conv-engine.js')).CONV_CALC.snapshot;
const STUDY = (B.STUDY || (B.RZConvDesignBasis && B.RZConvDesignBasis.STUDY));
const g = Math.ceil(STUDY.racksPerHall / 12);

const dcSrc = readFileSync('dc-conventional.html', 'utf8');
ok(!/rack-equivalent/i.test(src), 'IA4 ict.html prints a rack-equivalent count (3,750 at 8 kW > the installed positions)');
ok(!/racks\.at_(6|8|10)kw\s*\+\s*' racks'/.test(dcSrc), 'IA4 dc-conventional Tech Spec prints racks at 6/8/10 kW (5,000/3,750/3,000 > the installed positions)');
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
    const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
    await t.setRequestInterception(true);
    t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await t.setViewport({ width: 1440, height: 900 });
    await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
    await t.goto(ORIGIN + 'ict.html', { waitUntil: 'networkidle2', timeout: 90000 });
    await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
    await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, 'ict'); await new Promise((a) => setTimeout(a, 1500));
    const r = await t.evaluate(() => {
      const txt = document.body.textContent;
      const ranges = [...txt.matchAll(/Access · Hall ([A-D])/g)].map((m) => m[1]);
      const grp = [...txt.matchAll(/(\d+) groups/g)].map((m) => +m[1]);
      const note = (document.getElementById('calc-note') || {}).textContent || '';
      const nums = [...note.matchAll(/([\d,]+) rack/g)].map((m) => +m[1].replace(/,/g, ''));
      return { nums, ranges, grp, old: /ToR \d\d-\d\d|ToR UP|Access Switches/i.test(txt), note };
    });
    ok(new Set(r.ranges).size === 4, `IA2 access nodes for halls ${[...new Set(r.ranges)].join(',')}, want A-D`);
    ok(r.grp.filter((x) => x === g).length >= 4, `IA2 hall access nodes do not read "${g} groups" (found ${JSON.stringify(r.grp)})`);
    ok(!r.old, 'IA2 the page still claims access switches (ToR ranges, ToR UP or an Access Switches card)');
    ok(r.note.includes(`PUE ${S.site.pue.toFixed(2)}`), `IA3 Bases line "${r.note.slice(0, 160)}" lacks the engine PUE ${S.site.pue.toFixed(2)}`);
    ok(r.nums.length > 0 && r.nums.every((n) => n === S.campus.racks_total), `IA4 Bases line rack numbers ${JSON.stringify(r.nums)}, want only ${S.campus.racks_total} positions`);
    ok(errs.length === 0, `IA2 page errors: ${errs.join(' | ')}`);
  } finally { await browser.close(); srv.close(); }
}

if (fails.length) { console.log(`FAIL conv ICT access — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv ICT access — IA1, IA3, IA4${process.argv.includes('--browser') ? ' + IA2-IA4 browser' : ''}: ${4 * g} logical access groups (${g} per hall), physical switch count pending, PUE from the engine`);
