#!/usr/bin/env node
/**
 * PRD-CONV-SHEET-SOURCE — each drawing names its own source; the pre-action release has no abort.
 * Audit row C-A11 (CONV_TOTAL_AUDIT_2026-11-16) and finding F-AB1 (PRD-CONV-FIRE-BASIS §4).
 *
 *   SB1 browser: every svg.hmi-svg on the five conventional cockpits names its own js/conv/ builder (which exists and
 *       the page loads) and js/conv-engine.js, and none of DC AI / datahall-ai / hmi-payloads / not declared
 *   SB2 static: every conventional sheet definition declares source.file = its own path; data globals it reads are
 *       named in source.data and every file named there is read by the builder (or the snapshot is passed in)
 *   SB3 static: the renderer keeps no engine name of its own; DC AI Sheet() declares hmi-sheets.js with the same meaning
 *   AB1 static: no abort / countdown on the fire page, FS-M-101 or the release panel payload
 *   AB2 browser seam: stages 3 and 4 move no water (header static, pumps not running, PAVs closed, FE-01 0.0)
 *   AB3 browser real sequence: stages 1..5 in order with the interlock-2 line, tank holds before stage 5, 0 errors
 *   MR1 static (F-MR1): MCP-01 on FS-M-101 resolves to a call-point class (raises Stage 3, releases nothing), the
 *       same meaning as the page's grp-mcp entry; the generic manualStation class stays a release station
 *
 * Run: node tools/test-conv-sheet-source.mjs [--browser]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep, extname, join } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const BANNED = ['DC AI', 'datahall-ai', 'hmi-payloads', 'not declared'];

/* SB2: the conventional sheet definitions */
const convFiles = [...readdirSync('js/conv').map((f) => 'js/conv/' + f), ...readdirSync('js/conv/internals').map((f) => 'js/conv/internals/' + f)]
  .filter((p) => p.endsWith('.js') && /svgId:\s*'/.test(read(p)));
const defs = convFiles.reduce((n, f) => n + (read(f).match(/svgId:\s*'/g) || []).length, 0);
ok(defs >= 16, `SB2 expected >= 16 conventional sheet definitions, found ${defs} in ${convFiles.length} files`);
for (const f of convFiles) { const src = read(f); ok((src.match(/svgId:\s*'/g) || []).length === (src.match(/source:\s*\{\s*file:/g) || []).length, `SB2 ${f}: a sheet definition without source:`); }
const GLOBALS = [['CONV_CALC', 'js/conv-engine.js'], ['RZControlPoints', 'data/control-points.json'], ['RZ_CONV_PARAMETERS', 'data/conv-parameters.json']];
for (const f of convFiles) {
  const src = read(f);
  const m = src.match(/source:\s*\{\s*file:\s*'([^']+)',\s*data:\s*'([^']+)'/);
  if (!m) { ok(false, `SB2 ${f}: no source: { file, data } on its sheet`); continue; }
  ok(m[1] === f, `SB2 ${f}: source.file is "${m[1]}", not its own path`);
  for (const [g, file] of GLOBALS) {
    const uses = new RegExp('\\b' + g + '\\b').test(src.replace(/source:\s*\{[^}]*\}/, ''));
    const names = m[2].includes(file);
    if (uses) ok(names, `SB2 ${f}: reads ${g} but source.data does not name ${file}`);
    /* the engine file is named by every sheet (the page or internals.js reads it); the registries only by a builder that reads them */
    if (names && !uses && g !== 'CONV_CALC') ok(false, `SB2 ${f}: source.data names ${file} but the builder never reads ${g}`);
  }
  ok(m[2].includes('js/conv-engine.js'), `SB2 ${f}: source.data does not name the conventional engine js/conv-engine.js`);
}

/* SB3: renderer + DC AI */
const rend = read('js/rz-hmi-sheet.js');
const basisLine = (rend.split('\n').find((l) => l.includes('data-rz-authored-basis="')) || '');
for (const b of ['DC AI', 'datahall-ai', 'hmi-payloads']) ok(!basisLine.includes(b), `SB3 renderer basis line still names "${b}"`);
ok(/sheet\.source/.test(basisLine), 'SB3 renderer basis line does not read sheet.source');
const dc = read('js/datahall-ai/hmi-sheets.js');
const dm = dc.match(/source:\s*\{\s*file:\s*'([^']+)',\s*data:\s*'([^']+)'/);
ok(dm && dm[1] === 'js/datahall-ai/hmi-sheets.js', 'SB3 DC AI Sheet() does not declare source.file js/datahall-ai/hmi-sheets.js');
ok(dm && /DC AI engine snapshot/.test(dm[2]) && /hmi-payloads\.js/.test(dm[2]), 'SB3 DC AI source.data lost "DC AI engine snapshot" / "hmi-payloads.js"');

/* AB1: no gaseous-system abort on the pre-action site */
const fireHtml = read('fire-system.html'), fireSheet = read('js/conv/fire-sheet.js');
ok(!/abort/i.test(fireHtml), `AB1 fire-system.html still says "abort" (${(fireHtml.match(/abort/gi) || []).length}x)`);
ok(!/countdown/i.test(fireHtml), `AB1 fire-system.html still has a countdown (${(fireHtml.match(/countdown/gi) || []).length}x)`);
ok(!/abort/i.test(fireSheet) && !/abortSwitch/.test(fireSheet), 'AB1 js/conv/fire-sheet.js still places an abort switch');
const rp = (read('js/conv/payloads.js').match(/releasePanel:\s*\{[\s\S]*?\n {4}\w+:/) || [''])[0];
ok(rp && !/pre-discharge delay/i.test(rp) && !/abort/i.test(rp), 'AB1 payload releasePanel still has a pre-discharge delay or an abort');

/* browser */
/* MR1: the call point means one thing on the drawing, the inspector and the page */
{
  const P = require(resolve(ROOT, 'js/conv/payloads.js'));
  const sheetSrc = readFileSync('js/conv/fire-sheet.js', 'utf8');
  const mcp = (sheetSrc.match(/\{ id: 'mcp'[^}]*\}/) || [''])[0];
  const sym = (mcp.match(/sym: '(\w+)'/) || [])[1];
  const cls = sym ? P.classOf('fire', sym, { id: 'mcp', sym }) : null;
  const txt = cls ? [cls.name, cls.role].concat((cls.cap || []).map((r) => (r.label || '') + ' ' + (r.text || r.declared || ''))).join(' | ') : '';
  ok(cls && /call point/i.test(cls.name), `MR1 MCP-01 (${sym}) opens class "${cls && cls.name}", not a call point`);
  ok(/Stage 3/.test(txt), 'MR1 the MCP-01 class does not say it raises Stage 3');
  ok(!/releases? without delay|release the system/i.test(txt), `MR1 the MCP-01 class still says it releases the system: ${txt}`);
  ok(/call point/i.test(mcp), 'MR1 FS-M-101 no longer labels MCP-01 a call point');
  const gen = P.classOf('conv', 'manualStation', { id: 'x', sym: 'manualStation' });
  ok(gen && /release/i.test(gen.name), 'MR1 the generic manualStation class must stay a release station (used by other systems)');
}

if (process.argv.includes('--browser')) {
  const { createServer } = await import('node:http');
  const puppeteer = require('puppeteer');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const full = resolve(ROOT, '.' + p);
    if (!full.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream' }).end(readFileSync(full)); } catch { res.writeHead(404).end(); }
  });
  await new Promise((a) => server.listen(0, '127.0.0.1', a));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const open = async (page, w = 1440) => {
    const tab = await browser.newPage(); const errs = [];
    tab.on('pageerror', (e) => errs.push(String(e.message || e)));
    tab.on('dialog', (d) => d.accept());
    await tab.setViewport({ width: w, height: 900 });
    await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) {} });
    await tab.goto(`${base}/${page}`, { waitUntil: 'load', timeout: 120000 });
    await new Promise((a) => setTimeout(a, 2000));
    return { tab, errs };
  };
  try {
    /* SB1 */
    let sheets = 0;
    for (const page of ['fire-system.html', 'fuel-system.html', 'water-system.html', 'chiller-plant.html', 'EPMS_Telemetry.html']) {
      const { tab, errs } = await open(page);
      const html = read(page);
      const r = await tab.evaluate(() => [...document.querySelectorAll('svg.hmi-svg')].map((s) => ({ id: s.id, b: s.getAttribute('data-rz-authored-basis') || '' })));
      ok(r.length > 0, `SB1 ${page}: no hmi sheet drawn`);
      for (const s of r) {
        sheets++;
        const file = (s.b.match(/drawn by (js\/conv\/[\w/.-]+\.js)/) || [])[1];
        ok(file && existsSync(join(ROOT, file)), `SB1 ${page} #${s.id}: basis names no existing js/conv/ builder: "${s.b.slice(0, 160)}"`);
        if (file) ok(html.includes(file) || (file.includes('/internals/') && html.includes('js/conv/internals.js')), `SB1 ${page} #${s.id}: ${file} is not loaded by the page`);
        ok(s.b.includes('js/conv-engine.js'), `SB1 ${page} #${s.id}: basis does not name js/conv-engine.js`);
        for (const b of BANNED) ok(!s.b.includes(b), `SB1 ${page} #${s.id}: basis says "${b}"`);
      }
      ok(errs.length === 0, `SB1 ${page}: page errors ${errs.join(' | ')}`);
      await tab.close();
    }
    /* AB2 seam */
    const { tab, errs } = await open('fire-system.html');
    const st = (n) => tab.evaluate((k) => {
      window.RZFireOperator.stageForTest(k);
      const svg = document.getElementById('fire-svg');
      const vtext = (t) => { let x = ''; t.childNodes.forEach((c) => { if (!(c.classList && c.classList.contains('rz-pt-g'))) x += c.textContent; }); return x.trim(); };
      const val = (node, key) => { const t = svg && svg.querySelector('[data-val="' + node + ':' + key + '"]'); return t ? vtext(t) : ''; };
      const state = (id) => (svg && svg.querySelector('.hmi-node[data-node="' + id + '"]') || { getAttribute: () => 'missing' }).getAttribute('data-state') || '';
      return { fp1: state('fp1'), fp2: state('fp2'), pav: [1, 2, 3, 4, 5].map((i) => state('pav' + i)), pt: val('pt', 'p'), fe: val('fe', 'q') };
    }, n);
    const s0 = await st(0);
    for (const n of [3, 4]) {
      const s = await st(n);
      ok(s.pt === s0.pt && s.pt !== '', `AB2 stage ${n}: PT-01 reads "${s.pt}", the static header reads "${s0.pt}" (no water moves before the valve trips)`);
      ok(s.fp1 !== 'running' && s.fp2 !== 'running', `AB2 stage ${n}: a main pump runs against closed valves (FP-01 ${s.fp1}, FP-02 ${s.fp2})`);
      ok(s.pav.every((v) => v !== 'open'), `AB2 stage ${n}: a pre-action valve is open (${s.pav.join(',')})`);
      ok(s.fe === '0.0 m³/h', `AB2 stage ${n}: FE-01 reads "${s.fe}", expected 0.0 m³/h`);
    }
    const s5 = await st(5);
    ok(s5.fp1 === 'running' && s5.pav[0] === 'open', `AB2 stage 5: FP-01 ${s5.fp1}, PAV-01 ${s5.pav[0]} (expected running / open)`);
    await tab.evaluate(() => window.RZFireOperator.stageForTest(0));
    /* AB3 real sequence */
    await tab.evaluate(() => { window.toggleSimArm(); });
    const tankNow = () => tab.evaluate(() => (document.getElementById('m-tank-pct') || {}).textContent || null);
    const tank0 = await tankNow();
    await tab.evaluate(() => window.confirmSimFire());
    const samples = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 22000) {
      samples.push(await tab.evaluate(() => ({ stage: (document.querySelector('#fire-stages-legend .fs-chip.is-active') || {}).getAttribute ? Number(document.querySelector('#fire-stages-legend .fs-chip.is-active').getAttribute('data-stage')) : -1, tank: (document.getElementById('m-tank-pct') || {}).textContent || null })));
      if (samples[samples.length - 1].stage >= 5 && Date.now() - t0 > 12000) break;
      await new Promise((a) => setTimeout(a, 500));
    }
    const log = await tab.evaluate(() => { const el = document.getElementById('log-view'); return el ? el.innerText : ''; });
    const lines = log;
    const order = ['Stage 1', 'Stage 2', 'Stage 3', 'Stage 4', 'interlock 2 of 2', 'Stage 5'].map((k) => lines.indexOf(k));
    ok(order.every((v) => v >= 0) && order.every((v, i) => i === 0 || v > order[i - 1]), `AB3 log order wrong or missing: ${order.join(',')} in "${log.slice(0, 300).replace(/\n/g, ' / ')}"`);
    ok(!/abort|countdown/i.test(log), 'AB3 a log line says abort or countdown');
    const pre5 = samples.filter((s) => s.stage >= 0 && s.stage < 5 && s.tank != null);
    ok(tank0 != null && pre5.every((s) => s.tank === tank0), `AB3 the tank fell before stage 5 (start ${tank0}, pre-release ${[...new Set(pre5.map((s) => s.tank))].join(',')})`);
    ok(samples.some((s) => s.stage === 5), 'AB3 the staged scenario never reached stage 5');
    ok(errs.length === 0, `AB3 page errors ${errs.join(' | ')}`);
    await tab.close();
    console.log(`  SB1 read ${sheets} conventional sheets`);
  } finally { await browser.close(); server.close(); }
}

if (fails.length) { console.log(`FAIL conv sheet source — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS conv sheet source — SB2 ${defs} sheets in ${convFiles.length} builders declare their own source, SB3, AB1, MR1${process.argv.includes('--browser') ? ' + SB1, AB2, AB3' : ''}`);
