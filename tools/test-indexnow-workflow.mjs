#!/usr/bin/env node
/**
 * test-indexnow-workflow.mjs — keeps SEO ledger row 23 ("IndexNow is manual") closed.
 *
 * Static laws on .github/workflows/indexnow.yml (shipped v3.136.0):
 *   W1  the workflow file exists
 *   W2  it runs on push to main, filtered to '**' + '/*.html' and 'sitemap.xml'
 *   W3  permissions are exactly `contents: read` (no write scope)
 *   W4  it calls tools/indexnow-submit.py --since, and that script exists
 *   W5  github.event.* values reach the shell only through env:, never inline
 *       ${{ }} inside a run: block (script-injection rule)
 *   W6  the public key file <32 hex>.txt exists at the site root (value never printed)
 *
 * Usage: node tools/test-indexnow-workflow.mjs [--self-test]
 * Exit 1 on any failed law.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WF = '.github/workflows/indexnow.yml';

export function checkWorkflow(yml, files) {
  const fails = [];
  if (yml == null) return ['W1 workflow file missing: ' + WF];
  const push = /\bon:\s*\n\s+push:\s*\n([\s\S]*?)(?=\n\S)/.exec(yml);
  const pushBody = push ? push[1] : '';
  if (!/branches:\s*\[\s*main\s*\]|branches:\s*\n\s+-\s*main\b/.test(pushBody)) fails.push('W2 not triggered on push to main');
  if (!/['"]\*\*\/\*\.html['"]/.test(pushBody)) fails.push("W2 paths filter lacks '**/*.html'");
  if (!/['"]?sitemap\.xml['"]?/.test(pushBody)) fails.push("W2 paths filter lacks 'sitemap.xml'");
  const perm = /\npermissions:[ \t]*\n((?:[ \t]+\S.*\n?)+)/.exec(yml);
  const scopes = perm ? perm[1].trim().split(/\n/).map(s => s.trim()).filter(Boolean) : [];
  if (scopes.length !== 1 || scopes[0] !== 'contents: read') fails.push('W3 permissions must be exactly "contents: read", got ' + JSON.stringify(scopes));
  if (!/python3?\s+tools\/indexnow-submit\.py\s+--since\b/.test(yml)) fails.push('W4 does not call tools/indexnow-submit.py --since');
  if (!files.submitScript) fails.push('W4 tools/indexnow-submit.py missing');
  const runBlocks = yml.split(/\n\s+run:\s*\|?/).slice(1).map(b => b.split(/\n\s+-\s+(?:name|uses):/)[0]);
  if (runBlocks.some(b => /\$\{\{\s*github\.event\./.test(b))) fails.push('W5 github.event value inlined in a run: block (use env:)');
  if (!files.rootKey) fails.push('W6 no <32 hex>.txt key file at the site root');
  return fails;
}

function readTree() {
  const p = path.join(ROOT, WF);
  const yml = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  return {
    yml,
    files: {
      submitScript: fs.existsSync(path.join(ROOT, 'tools/indexnow-submit.py')),
      rootKey: fs.readdirSync(ROOT).some(f => /^[0-9a-f]{32}\.txt$/.test(f)),
    },
  };
}

function selfTest() {
  const { yml } = readTree();
  const ok = { submitScript: true, rootKey: true };
  const cases = [
    ['current workflow', yml, ok, []],
    ['missing file', null, ok, ['W1']],
    ['write permission', yml.replace('contents: read', 'contents: write'), ok, ['W3']],
    ['extra scope', yml.replace('contents: read', 'contents: read\n  id-token: write'), ok, ['W3']],
    ['no sitemap path', yml.replace(/\n\s+- 'sitemap\.xml'/, ''), ok, ['W2']],
    ['wrong branch', yml.replace('[main]', '[dev]'), ok, ['W2']],
    ['inline event in run', yml.replace('SINCE="$BEFORE"', 'SINCE="${{ github.event.before }}"'), ok, ['W5']],
    ['submit call removed', yml.replace('tools/indexnow-submit.py', 'tools/other.py'), ok, ['W4']],
    ['no root key', yml, { submitScript: true, rootKey: false }, ['W6']],
  ];
  let bad = 0;
  for (const [name, y, f, want] of cases) {
    const got = checkWorkflow(y, f).map(m => m.slice(0, 2)).filter((v, i, a) => a.indexOf(v) === i);
    const pass = got.join() === want.join();
    if (!pass) bad++;
    console.log((pass ? 'ok   ' : 'FAIL ') + name + ' -> [' + got.join(',') + ']');
  }
  console.log(bad ? `SELF-TEST FAIL ${bad}/${cases.length}` : `SELF-TEST PASS ${cases.length}/${cases.length}`);
  process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
const { yml, files } = readTree();
const fails = checkWorkflow(yml, files);
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'PASS IndexNow workflow W1-W6 (ledger row 23)');
process.exit(fails.length ? 1 : 0);
