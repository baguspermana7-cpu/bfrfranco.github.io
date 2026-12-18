#!/usr/bin/env node
/**
 * test-dcai-page-weight.mjs — no-growth ratchet for datahallAI.html (SEO ledger row 8).
 *
 * Budget proposed by the DC AI session (ledger row 8, 2026-12-18) and agreed for gating:
 *   P1  datahallAI.html            <= 1,400,000 B raw
 *   P2  first-party <script src>   <=   700,000 B gzip (zlib level 9, summed per file)
 *   P3  every first-party script the page loads exists on disk
 * A budget may only fall (never raise it to make a push pass; shrink the page instead).
 *
 * Usage: node tools/test-dcai-page-weight.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'datahallAI.html';
export const BUDGET = Object.freeze({ docRaw: 1400000, scriptsGzip: 700000 });

export function firstPartyScripts(html) {
  const out = [];
  const re = /<script\b[^>]*\bsrc=["']([^"'?#]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const src = m[1];
    if (/^(?:[a-z]+:)?\/\//i.test(src)) continue;
    out.push(path.normalize(src.replace(/^\//, '')));
  }
  return out;
}

export function evaluate({ docRaw, scripts }, budget = BUDGET) {
  const fails = [];
  if (docRaw > budget.docRaw) fails.push(`P1 document ${docRaw} B raw > ${budget.docRaw} B`);
  const missing = scripts.filter(s => s.bytes == null).map(s => s.path);
  if (missing.length) fails.push('P3 missing scripts: ' + missing.join(', '));
  const gz = scripts.reduce((a, s) => a + (s.gzip || 0), 0);
  if (gz > budget.scriptsGzip) fails.push(`P2 first-party scripts ${gz} B gzip > ${budget.scriptsGzip} B`);
  return { fails, gz };
}

function measure() {
  const html = fs.readFileSync(path.join(ROOT, PAGE));
  const scripts = firstPartyScripts(html.toString('utf8')).map(p => {
    const abs = path.join(ROOT, p);
    if (!fs.existsSync(abs)) return { path: p, bytes: null, gzip: 0 };
    const b = fs.readFileSync(abs);
    return { path: p, bytes: b.length, gzip: zlib.gzipSync(b, { level: 9 }).length };
  });
  return { docRaw: html.length, scripts };
}

function selfTest() {
  const ok = { docRaw: 1000, scripts: [{ path: 'a.js', bytes: 10, gzip: 5 }] };
  const cases = [
    ['within budget', ok, []],
    ['document over', { ...ok, docRaw: BUDGET.docRaw + 1 }, ['P1']],
    ['scripts over', { ...ok, scripts: [{ path: 'a.js', bytes: 1, gzip: BUDGET.scriptsGzip + 1 }] }, ['P2']],
    ['script missing', { ...ok, scripts: [{ path: 'gone.js', bytes: null, gzip: 0 }] }, ['P3']],
  ];
  const parse = firstPartyScripts('<script src="js/a.js?v=1"></script><script src="https://cdn.x/y.js"></script><script defer src="/js/b.js"></script>');
  let bad = parse.join() === ['js/a.js', 'js/b.js'].join() ? 0 : 1;
  console.log((bad ? 'FAIL ' : 'ok   ') + 'parser: first-party only, query stripped -> ' + parse.join(','));
  for (const [name, input, want] of cases) {
    const got = evaluate(input).fails.map(f => f.slice(0, 2));
    const pass = got.join() === want.join();
    if (!pass) bad++;
    console.log((pass ? 'ok   ' : 'FAIL ') + name + ' -> [' + got.join(',') + ']');
  }
  console.log(bad ? `SELF-TEST FAIL ${bad}` : `SELF-TEST PASS ${cases.length + 1}/${cases.length + 1}`);
  process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
const m = measure();
const { fails, gz } = evaluate(m);
for (const f of fails) console.log('FAIL ' + f);
const line = `document ${m.docRaw} B raw (budget ${BUDGET.docRaw}), ${m.scripts.length} first-party scripts ${gz} B gzip (budget ${BUDGET.scriptsGzip})`;
console.log(fails.length ? `RESULT FAIL — ${line}` : `PASS DC AI page weight — ${line}`);
process.exit(fails.length ? 1 : 0);
