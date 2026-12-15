#!/usr/bin/env node
/**
 * Gate copy (v3.133.2): the sign-in prompt names the account the page really needs.
 *
 * auth.js said "Pro or Educator access required" on every locked page, but the flags matrix makes some pages
 * root only (Second Brain, Vector Index, DC incidents, DCMOC) and two pages root + educator (DC AI, DC
 * Conventional: a plain pro account is locked out). The copy promised access a Pro account cannot get.
 *
 *   GC1 for every page key with a page-access row, _rzAuth.gateMessage(key, signedIn) names the lowest account
 *       that passes: root-only row -> "Root access required" / "sign in with a root account"; the root +
 *       educator pages -> "Educator or root"; a row a pro account passes -> the Pro or Educator copy (unchanged).
 *   GC2 rz-feature-flags requiredFor(key) agrees with the shipped matrix for every row.
 *   GC3 a real page, signed in as a PROVEN plain pro account (Supabase stubbed in-browser, no real account):
 *       Second Brain and a DC incident dossier show the root copy, DC AI shows the educator-or-root copy, and
 *       no locked page says "Pro or Educator" where a pro account cannot pass.
 *   GC4 signed out (stubbed Supabase, nobody signed in): Second Brain asks for a root account.
 *   GC5 dc-conventional.html's own Sign-in button copy is not the Pro copy.
 *   GC6 a gate prompt does not show the demo-account box where a demo account cannot pass (v3.133.3);
 *   GC7 once that prompt closes, the ordinary Sign In shows it again; GC8 an ungated page's Sign In shows it.
 *
 * Red on 5d1a73cd8 (v3.133.1): GC1/GC2 (no gateMessage, no requiredFor), GC3, GC4, GC5. GC6 red on v3.133.2.
 */
import fs from 'fs';
import http from 'http';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInSupabaseBody, signedInStorage, signedOutSupabaseBody } from './lib/signed-in-supabase.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, checks = 0;
const law = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL ' + msg); } };

const ROOT_COPY = { in: 'Root access required for this module.', out: 'Please sign in with a root account to access this module.' };
const EDU_COPY = { in: 'Educator or root access required for this module.', out: 'Please sign in with an Educator or root account to access this module.' };
const PRO_COPY = { in: 'Pro or Educator access required for this module.', out: 'Please sign in with a Pro or Educator account to access this module.' };

// the shipped matrix, read in node: the expected need of every page-access row
const store = { getItem: () => null, setItem() {}, removeItem() {} };
const ctx = { console, setTimeout, clearTimeout, localStorage: store, sessionStorage: store, addEventListener() {}, removeEventListener() {},
  dispatchEvent() {}, CustomEvent: function () {}, document: { addEventListener() {}, readyState: 'complete' } };
ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
try { vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/rz-feature-flags.js'), 'utf8'), ctx); } catch (e) { law(false, 'rz-feature-flags.js does not load in node: ' + e.message); }
const FF = ctx.window.RZ_FEATURE_FLAGS || {};
const EDU = new Set(['datahall-ai', 'dc-conventional']);
const expectNeed = (k) => { const d = FF[k]['page-access']; for (const t of ['free', 'demo', 'pro']) if (d[t]) return t; return EDU.has(k) ? 'educator' : 'root'; };
const keys = Object.keys(FF).filter((k) => FF[k] && FF[k]['page-access']);
law(keys.length >= 10, `page-access rows found: ${keys.length}`);
const rf = ctx.window._rzFeatures && ctx.window._rzFeatures.requiredFor;
law(typeof rf === 'function', 'GC2 _rzFeatures.requiredFor is not a function');
if (typeof rf === 'function') for (const k of keys) law(rf(k, 'page-access') === expectNeed(k), `GC2 ${k}: requiredFor ${rf(k, 'page-access')} vs matrix ${expectNeed(k)}`);
const copyFor = (need) => (need === 'root' ? ROOT_COPY : need === 'educator' ? EDU_COPY : PRO_COPY);

// browser
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function openAs(page, who) {
  const p = await (await browser.createBrowserContext()).newPage();   // own storage: a signed-out visitor never inherits a session
  await p.setViewport({ width: 1440, height: 900 });
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: who === 'out' ? signedOutSupabaseBody() : signedInSupabaseBody({ email: 'gate.pro@test.localhost', tier: 'pro' }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  if (who !== 'out') await p.evaluateOnNewDocument((e) => { try { e.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) { /* storage off */ } }, signedInStorage({ email: 'gate.pro@test.localhost', tier: 'pro', role: 'pro' }));
  await p.goto(ORIGIN + page, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await new Promise((r) => setTimeout(r, 4500));
  return p;
}
const demoShown = (p) => p.evaluate(() => { const d = document.querySelector('#rzModalOverlay .rz-demo-hint'); return !!d && d.getClientRects().length > 0 && getComputedStyle(d).display !== 'none'; });
const modalText = (p) => p.evaluate(() => { const e = document.getElementById('rzModalError'); return e && e.classList.contains('show') ? e.textContent.trim() : ''; });

try {
  // GC1: the function itself, on a page that loads both scripts
  const p0 = await openAs('Apps/second%20brain/index.html', 'pro');
  const got = await p0.evaluate((keys) => { const A = window._rzAuth; if (!A || typeof A.gateMessage !== 'function') return null; return keys.map((k) => [k, A.gateMessage(k, true), A.gateMessage(k, false)]); }, keys);
  law(got !== null, 'GC1 _rzAuth.gateMessage is not a function');
  for (const [k, i, o] of got || []) { const c = copyFor(expectNeed(k)); law(i === c.in && o === c.out, `GC1 ${k} (${expectNeed(k)}): "${i}" / "${o}"`); }
  // GC3 signed-in plain pro on real pages
  const sb = await modalText(p0);
  law(sb === ROOT_COPY.in, `GC3 Second Brain as pro: "${sb}" (want "${ROOT_COPY.in}")`);
  // GC6 the gate prompt does not offer the demo account where a demo account cannot pass; GC7 once closed, the
  // ordinary Sign In (no page gate) offers it again
  law(await demoShown(p0) === false, 'GC6 Second Brain gate prompt shows the demo-account box (a demo account cannot open it)');
  const g7 = await p0.evaluate(async () => { const A = window._rzAuth; A.hideModal(); A.showModal(); await new Promise((r) => setTimeout(r, 150)); return true; });
  law(g7 && await demoShown(p0) === true, 'GC7 after the gate prompt closes, the ordinary Sign In hides the demo-account box');
  await p0.close();
  for (const [page, want] of [['incident-ovhcloud-sbg2-fire-2021.html', ROOT_COPY.in], ['datahallAI.html', EDU_COPY.in]]) {
    const p = await openAs(page, 'pro'); const t = await modalText(p); const d = await demoShown(p); await p.close();
    law(t === want, `GC3 ${page} as pro: "${t}" (want "${want}")`);
    law(d === false, `GC6 ${page} gate prompt shows the demo-account box`);
  }
  // GC4 signed out
  const p4 = await openAs('Apps/second%20brain/index.html', 'out'); const t4 = await modalText(p4); const d4 = await demoShown(p4); await p4.close();
  law(!t4 || d4 === false, 'GC6 Second Brain signed-out prompt shows the demo-account box');
  // GC8 a page with no gate: the nav Sign In still offers the demo account
  const p8 = await openAs('pue-calculator.html', 'out');
  const s8 = await p8.evaluate(async () => { const A = window._rzAuth; if (!A) return 'no _rzAuth'; A.showModal(); await new Promise((r) => setTimeout(r, 150)); return 'ok'; });
  law(s8 === 'ok' && await demoShown(p8) === true, `GC8 pue-calculator Sign In does not show the demo-account box (${s8})`); await p8.close();
  law(t4 === ROOT_COPY.out || t4 === '', `GC4 Second Brain signed out: "${t4}" (want "${ROOT_COPY.out}" or no prompt)`);
  law(t4 !== PRO_COPY.out, 'GC4 Second Brain signed out asks for a Pro or Educator account');
} finally { await browser.close(); server.close(); }

// GC5 the DC Conventional sign-in button
const conv = fs.readFileSync(path.join(ROOT, 'dc-conventional.html'), 'utf8');
law(!/Pro or Educator access required for DC Conventional/.test(conv), 'GC5 dc-conventional.html Sign-in button still says "Pro or Educator access required" (a pro account cannot pass)');

console.log(fails ? `GATE COPY — ${fails} failing of ${checks}` : `PASS gate copy — ${checks} checks (${keys.length} page-access rows)`);
process.exit(fails ? 1 : 0);
