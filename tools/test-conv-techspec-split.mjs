#!/usr/bin/env node
/**
 * PRD-CONV-TECHSPEC-SPLIT: the Tech Spec document builder is a short list of section builders. Row C-A14.
 *
 *   TS1 static: buildTechSpecHtml in dc-conventional.html is at most 40 lines, every convTs* section builder is at
 *       most 200 lines, and every section heading of the document (1-10, References, Appendix A-C) has its own builder
 *   TS2 (browser) each document type (technical-specification, basis-of-design, operator-handover) renders: ten
 *       numbered sections, References, Appendix A-C, a table index equal to the number of table captions, no
 *       "undefined" / "NaN" / "[object" in the text, 0 page errors
 *   TS3 (browser, --ref <git-ref>) the three documents are byte-identical to the ones the page at <git-ref> builds
 *       (the same snapshot, the same day): a split that changes one character of output fails
 *
 * Run: node tools/test-conv-techspec-split.mjs [--ref <git-ref>]
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const PAGE = 'dc-conventional.html';
const src = readFileSync(PAGE, 'utf8');

/* string- and comment-aware brace matcher: CSS inside the builder holds '{' in string literals */
function bodyLines(text, name) {
  const at = text.search(new RegExp('function ' + name + '\\s*\\('));
  if (at < 0) return null;
  let i = text.indexOf('{', at), depth = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') { const q = c; i++; while (i < text.length && text[i] !== q) { if (text[i] === '\\') i++; i++; } continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(at, i + 1).split('\n').length;
  }
  return null;
}

/* TS1 */
const mainLen = bodyLines(src, 'buildTechSpecHtml');
ok(mainLen != null && mainLen <= 40, `TS1 buildTechSpecHtml is ${mainLen} lines (max 40)`);
const sections = [...src.matchAll(/function (convTs[A-Za-z0-9]+)\s*\(/g)].map((m) => m[1]);
ok(sections.length >= 14, `TS1 ${sections.length} convTs* section builders (expected one per section, >= 14)`);
for (const n of sections) { const l = bodyLines(src, n); ok(l != null && l <= 200, `TS1 ${n} is ${l} lines (max 200)`); }

const TYPES = ['technical-specification', 'basis-of-design', 'operator-handover'];
const { isSupabaseModule, signedInStorage, signedInSupabaseBody } = await import('./lib/signed-in-supabase.mjs');
const { enterAuthorizedAuditState } = await import('./lib/cockpit-audit-state.mjs');
const puppeteer = require('puppeteer');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const refArg = process.argv.indexOf('--ref');
const REF = refArg > 0 ? process.argv[refArg + 1] : null;
const refPage = REF ? execFileSync('git', ['show', `${REF}:${PAGE}`], { encoding: 'utf8', maxBuffer: 64 << 20 }) : null;
function serve(override) {
  const srv = createServer((q, r) => {
    const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp);
    if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; }
    if (override && pp === '/' + PAGE) { r.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(override); return; }
    try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); }
  });
  return new Promise((a) => srv.listen(0, '127.0.0.1', () => a(srv)));
}

async function documents(browser, origin) {
  const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
  await t.setRequestInterception(true);
  t.on('request', (r) => isSupabaseModule(r.url()) ? r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) }) : (r.url().startsWith(origin) || r.url().startsWith('data:') ? r.continue() : r.abort()));
  await t.setViewport({ width: 1440, height: 900 });
  await t.evaluateOnNewDocument((entries) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', 'dark'); localStorage.setItem('rz_cookie_consent', 'declined'); entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (x) {} }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await t.goto(origin + PAGE, { waitUntil: 'networkidle2', timeout: 90000 });
  await t.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await new Promise((a) => setTimeout(a, 800)); await enterAuthorizedAuditState(t, 'dc-conventional'); await new Promise((a) => setTimeout(a, 1500));
  const out = await t.evaluate((types) => types.map((k) => (typeof window.__convTechSpecHtml === 'function' ? window.__convTechSpecHtml({ documentType: k }) : null)), TYPES);
  await t.close();
  return { out, errs };
}

const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const servers = [];
try {
  const cur = await serve(null); servers.push(cur);
  const now = await documents(browser, `http://127.0.0.1:${cur.address().port}/`);
  /* TS2 */
  now.out.forEach((html, i) => {
    const k = TYPES[i];
    ok(typeof html === 'string' && html.length > 10000, `TS2 ${k}: no document (${html && html.length})`);
    if (typeof html !== 'string') return;
    const text = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');
    for (let n = 1; n <= 10; n++) ok(new RegExp('<h3>' + n + '\\. ').test(html), `TS2 ${k}: section ${n} missing`);
    for (const h of ['References', 'Appendix A', 'Appendix B', 'Appendix C']) ok(html.includes('<h3>' + h) || html.includes('. ' + h + '</h3>'), `TS2 ${k}: ${h} missing`);
    const caps = (html.match(/<p class="cap">Table \d+\./g) || []).length;
    const idx = (html.match(/Tables run T1\.\.T(\d+)\./) || [])[1];
    ok(caps > 0 && String(caps) === idx, `TS2 ${k}: ${caps} table captions, index says T${idx}`);
    ok(!/\bundefined\b|\bNaN\b|\[object /.test(text), `TS2 ${k}: undefined / NaN / [object in the text`);
  });
  ok(now.errs.length === 0, `TS2 page errors: ${now.errs.join(' | ')}`);
  /* TS3 */
  if (REF) {
    const old = await serve(refPage); servers.push(old);
    const was = await documents(browser, `http://127.0.0.1:${old.address().port}/`);
    now.out.forEach((html, i) => {
      const a = was.out[i];
      if (html === a) return;
      let d = 0; while (d < Math.min(html.length, a.length) && html[d] === a[d]) d++;
      fails.push(`TS3 ${TYPES[i]}: differs from ${REF} at char ${d}: now "${html.slice(d, d + 80)}" was "${(a || '').slice(d, d + 80)}"`);
    });
  }
} finally { await browser.close(); servers.forEach((s) => s.close()); }

if (fails.length) { console.log(`FAIL conv techspec split — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv techspec split — TS1-TS2${REF ? ' + TS3 byte-identical to ' + REF : ''}: buildTechSpecHtml ${mainLen} lines, ${sections.length} section builders, 3 document types`);
