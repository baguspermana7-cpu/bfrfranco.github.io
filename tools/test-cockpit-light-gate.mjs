#!/usr/bin/env node
/**
 * PRD-COCKPIT-LIGHT-GATE: the sign-in gate of an instrument-register cockpit follows the theme. Row U1 (F-4).
 *
 *   LG1 static: every .rz-modal / .rz-user-dropdown rule in css/rz-cockpit-instrument.css is scoped
 *       :not([data-theme="light"]), as the file header promises
 *   LG2 (browser) each cockpit that loads the register, signed out (the gate shows), light and dark, 1440 and 390:
 *       axe color-contrast finds 0 nodes
 *   LG3 (browser) in light theme the sign-in panel is light (luminance > 0.8) and the scrim under the public PRD /
 *       Manual links is light; in dark theme the panel stays dark (luminance < 0.1)
 *
 * Run: node tools/test-cockpit-light-gate.mjs [--only=page,page]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';

const ROOT = process.cwd();
const require = createRequire(resolve(ROOT, 'tools') + sep);
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

/* LG1 */
const css = readFileSync('css/rz-cockpit-instrument.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const m of css.matchAll(/([^{}]+)\{/g)) {
  for (const sel of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    if (/\.rz-modal|\.rz-user-dropdown|\.rz-dd-badge|\.rz-user-avatar/.test(sel) && !/:not\(\[data-theme="light"\]\)|\[data-theme="light"\]/.test(sel)) fails.push(`LG1 unscoped auth-chrome rule paints light mode too: ${sel}`);
  }
}

const onlyArg = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const PAGES = (onlyArg ? onlyArg.split(',') : ['dc-conventional', 'datahall', 'chiller-plant', 'water-system', 'fuel-system', 'fire-system', 'ict', 'EPMS_Telemetry', 'cdu-mini-bms', 'datahallAI']).map((p) => p + '.html');

const puppeteer = require('puppeteer');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const srv = createServer((q, r) => { const pp = decodeURIComponent(new URL(q.url, 'http://x').pathname); const full = resolve(ROOT, '.' + pp); if (!full.startsWith(ROOT)) { r.writeHead(403).end(); return; } try { r.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(full)); } catch { r.writeHead(404).end(); } });
await new Promise((a) => srv.listen(0, '127.0.0.1', a));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const AXE = readFileSync('tools/vendor/axe.min.js', 'utf8');
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
let checked = 0;
try {
  for (const page of PAGES) for (const theme of ['light', 'dark']) for (const [w, h] of [[1440, 900], [390, 844]]) {
    const t = await browser.newPage(); const errs = []; t.on('pageerror', (e) => errs.push(String(e.message || e)));
    await t.setViewport({ width: w, height: h });
    await t.setRequestInterception(true);
    t.on('request', (r) => (r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort()));
    await t.evaluateOnNewDocument((th) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('theme', th); localStorage.setItem('rz_cookie_consent', 'declined'); } catch (x) {} }, theme);
    await t.goto(ORIGIN + page, { waitUntil: 'networkidle2', timeout: 90000 });
    await new Promise((a) => setTimeout(a, 2500));
    /* finite entrance animations would be sampled mid-fade (memory: axe contrast flake) */
    await t.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))));
    await t.addScriptTag({ content: AXE });
    const r = await t.evaluate(async () => {
      const res = await axe.run(document, { runOnly: ['color-contrast'] });
      const lum = (c) => { const m = (c || '').match(/[\d.]+/g); if (!m) return null; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m[0]) + 0.7152 * f(+m[1]) + 0.0722 * f(+m[2]); };
      const modal = document.querySelector('.rz-modal-overlay.show .rz-modal');
      const ov = document.querySelector('.rz-modal-overlay.show');
      return {
        v: res.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ') + ' ' + ((n.any[0] && n.any[0].data && n.any[0].data.contrastRatio) || ''))),
        modal: modal ? lum(getComputedStyle(modal).backgroundColor) : null,
        scrim: ov ? lum(getComputedStyle(ov).backgroundColor) : null
      };
    });
    const tag = `${page} ${theme} ${w}`;
    ok(r.v.length === 0, `LG2 ${tag}: ${r.v.length} contrast failure(s): ${r.v.slice(0, 4).join(' | ')}`);
    if (r.modal != null) {
      if (theme === 'light') { ok(r.modal > 0.8, `LG3 ${tag}: sign-in panel luminance ${r.modal.toFixed(2)} in light theme`); ok(r.scrim > 0.5, `LG3 ${tag}: scrim luminance ${r.scrim && r.scrim.toFixed(2)} in light theme`); }
      else ok(r.modal < 0.1, `LG3 ${tag}: sign-in panel luminance ${r.modal.toFixed(2)} in dark theme`);
    }
    checked++;
    await t.close();
  }
} finally { await browser.close(); srv.close(); }

if (fails.length) { console.log(`FAIL cockpit light gate — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS cockpit light gate — LG1 + LG2-LG3: ${checked} page states (light + dark, 1440 + 390), 0 contrast failures`);
