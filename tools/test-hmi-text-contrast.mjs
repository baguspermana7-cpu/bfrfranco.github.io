#!/usr/bin/env node
/* Text inside the HMI drawings meets WCAG AA (UIUX ledger DCAI-L21 open item: "text inside drawings").
   The drawings are svg, so the HTML contrast gates (test-dcai-light-contrast, test-dcai-dialog-contrast) never read them.
   Method: on each view the svg text is hidden, the viewport is captured, and each label's backdrop is the most common
   pixel by luminance inside its box (what is really painted under it: sheet, panel, equipment fill; a thin frame
   or a pipe crossing the box does not decide it). The label's computed
   fill is measured against that colour.
   HT1  every visible svg text in an .hmi-svg drawing, each theme the page has, 1440 px: >= 4.5:1 (3:1 at >= 18.66 px rendered,
        or >= 14 px bold) on DC AI (every tab) and the five Conventional HMI cockpits.
   HT2  each page measures >= 40 labels (a law over nothing proves nothing).
   HT3  0 page errors.
   HT4  text painted over a picture (an img, canvas or video under the text's centre: the DC AI dashboard photo
        callouts) is measured the same way at 1440 AND 390 px, under the HT1 limit; on DC AI >= 5 such texts are
        found at each width (v3.133.7; red on a planted transparent callout chip: 1.00 to 4.39:1).
   Text drawn see-through (opacity < 1 on it or an ancestor) is counted and reported, not measured. */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import sharp from 'sharp';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const fails = []; let checks = 0;
const ok = (id, c, m) => { checks++; if (!c) fails.push(id + ' ' + m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = [['datahallAI.html', 'dc-ai'], ['chiller-plant.html', 'chiller-plant'], ['water-system.html', 'water-system'],
  ['fuel-system.html', 'fuel-system'], ['fire-system.html', 'fire-system'], ['EPMS_Telemetry.html', 'epms']].filter((p) => !ONLY || ONLY.split(',').includes(p[1]));

const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

async function open(file, key, theme) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  await pg.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await pg.evaluateOnNewDocument((theme, entries) => {
    try {
      if (sessionStorage.getItem('__htSeeded')) return;
      sessionStorage.setItem('__htSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', theme); localStorage.setItem('rz_theme', theme); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, theme, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + file, { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, key);
  await wait(2500);
  return pg;
}

/* HTML text painted over a picture (img, canvas, video under it at the text's centre): the CSS backdrop is not what
   the reader sees, so it is measured the same way as the svg labels (HT4). Each element is tagged and its text box is
   the range of its own content. */
function picLabels() {
  const res = [];
  const W = innerWidth, H = innerHeight;
  document.querySelectorAll('body *').forEach((el) => {
    if (el.closest('.hmi-svg') || /^(SCRIPT|STYLE|svg|IMG|CANVAS|VIDEO)$/i.test(el.tagName)) return;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const rg = document.createRange(); rg.selectNodeContents(el);
    const r = rg.getBoundingClientRect();
    if (r.width < 3 || r.height < 4 || r.top < 0 || r.left < 0 || r.bottom > H || r.right > W) return;
    const under = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const i = under.indexOf(el); const pic = under.slice(i < 0 ? 0 : i + 1).find((u) => /^(IMG|CANVAS|VIDEO)$/.test(u.tagName));
    if (!pic) return;
    let op = 1; for (let a = el; a && a.nodeType === 1; a = a.parentElement) op *= +getComputedStyle(a).opacity;
    const cs = getComputedStyle(el), m = (cs.color || '').match(/rgba?\(([^)]+)\)/); if (!m) return;
    const v = m[1].split(',').map(Number); if (v[3] !== undefined && v[3] < 0.99) op *= v[3];
    const px = parseFloat(cs.fontSize);
    el.setAttribute('data-ht-pic', '');
    res.push({ k: 'pic|' + el.textContent.trim().slice(0, 24) + '|' + Math.round(r.left) + ',' + Math.round(r.top + scrollY), x: r.left, y: r.top, w: r.width, h: r.height, fill: v.slice(0, 3), op, big: px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700), role: 'pic:' + (el.id || el.className || el.tagName), text: el.textContent.trim().slice(0, 18), pic: true });
  });
  return res;
}

/* one view: walk the page a screen at a time, measure the labels wholly on screen */
async function measureView(pg, seen, picOnly) {
  const out = { n: 0, faint: 0, bad: [], pic: 0 };
  const H = await pg.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 800) {
    await pg.evaluate((y) => window.scrollTo(0, y), y); await wait(250);
    const labels = await pg.evaluate(() => {
      const res = [];
      document.querySelectorAll('.hmi-svg text').forEach((t) => {
        if (!t.checkVisibility() || !t.textContent.trim()) return;
        const r = t.getBoundingClientRect(); if (r.width < 3 || r.height < 4 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return;
        let op = 1; for (let a = t; a && a.nodeType === 1; a = a.parentElement) op *= +getComputedStyle(a).opacity;
        const cs = getComputedStyle(t), m = (cs.fill || '').match(/rgba?\(([^)]+)\)/); if (!m) return;
        const v = m[1].split(',').map(Number); if (v[3] !== undefined && v[3] < 0.99) op *= v[3];
        const ctm = t.getScreenCTM(), px = parseFloat(cs.fontSize) * (ctm ? Math.hypot(ctm.a, ctm.b) : 1);
        const id = (t.closest('[data-hmi-sheet]') || t.closest('svg')).getAttribute('data-hmi-sheet') || (t.closest('svg').id || '') ;
        res.push({ k: id + '|' + t.textContent.trim().slice(0, 24) + '|' + Math.round(r.left) + ',' + Math.round(r.top + scrollY), x: r.left, y: r.top, w: r.width, h: r.height, fill: v.slice(0, 3), op, big: px >= 18.66 || (px >= 14 && +cs.fontWeight >= 700), role: t.getAttribute('data-role') || t.getAttribute('class') || '' , text: t.textContent.trim().slice(0, 18) });
      });
      return res;
    });
    if (picOnly) labels.length = 0;
    labels.push(...await pg.evaluate(picLabels));
    const fresh = labels.filter((l) => !seen.has(l.k)); if (!fresh.length) continue;
    fresh.forEach((l) => seen.add(l.k));
    await pg.addStyleTag({ content: '.hmi-svg text, .hmi-svg tspan { visibility: hidden !important; } [data-ht-pic] { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }' }).then((h) => pg.evaluate((s) => { s.id = '__htHide'; }, h));
    await wait(60);
    const png = await pg.screenshot({ type: 'png' });
    await pg.evaluate(() => { const s = document.getElementById('__htHide'); if (s) s.remove(); });
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    for (const l of fresh) {
      if (l.op < 0.99) { out.faint++; continue; }
      const px = [];
      for (let yy = Math.floor(l.y); yy < Math.ceil(l.y + l.h); yy++) for (let xx = Math.floor(l.x); xx < Math.ceil(l.x + l.w); xx++) {
        const i = (yy * info.width + xx) * info.channels; if (i < 0 || i + 2 >= data.length) continue;
        px.push([data[i], data[i + 1], data[i + 2]]);
      }
      if (!px.length) continue;
      /* the median pixel by luminance: a thin frame or a pipe crossing the box does not decide it, a gradient body does */
      px.sort((a, b) => lum(a) - lum(b));
      const best = px[px.length >> 1];
      const bg = best, cr = ratio(l.fill, bg);
      out.n++; if (l.pic) out.pic++;
      if (cr < (l.big ? 3 : 4.5)) out.bad.push({ pair: hex(l.fill) + ' on ' + hex(bg), cr, ex: l.role + ':' + l.text });
    }
  }
  return out;
}

for (const theme of ['dark', 'light']) {
  for (const [file, key] of PAGES) {
    const pg = await open(file, key, theme);
    if (theme === 'light' && await pg.evaluate(() => document.documentElement.getAttribute('data-theme') !== 'light')) { console.log(`  light ${file}: the page has no light theme, not measured`); await pg.close(); continue; }
    const tabs = await pg.evaluate(() => [...document.querySelectorAll('#tabs [data-t]')].map((b) => b.getAttribute('data-t')));
    const seen = new Set(); let n = 0, faint = 0; const bad = {}; const pics = { 1440: 0, 390: 0 };
    const keep = (t, w) => (b) => { const g = bad[b.pair] = bad[b.pair] || { cr: b.cr, n: 0, ex: [] }; g.n++; if (g.ex.length < 2) g.ex.push((w === 390 ? '390 ' : '') + (t ? t + ' ' : '') + b.ex); g.cr = Math.min(g.cr, b.cr); };
    const tabClick = async (t) => { if (t) { await pg.evaluate((t) => { document.querySelector('#tabs [data-t="' + t + '"]').click(); window.scrollTo(0, 0); }, t); await wait(2200); } };
    for (const t of (tabs.length ? tabs : [null])) {
      await tabClick(t);
      const r = await measureView(pg, seen); n += r.n; faint += r.faint; pics[1440] += r.pic;
      r.bad.forEach(keep(t, 1440));
    }
    /* HT4: text over a picture is re-measured at 390 px, where the callouts move over a different part of the photo */
    if (pics[1440]) {
      await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 }); await wait(1200);
      const seen390 = new Set();
      for (const t of (tabs.length ? tabs : [null])) { await tabClick(t); const r = await measureView(pg, seen390, true); pics[390] += r.pic; r.bad.forEach(keep(t, 390)); }
    }
    if (key === 'dc-ai') ok('HT4', pics[1440] >= 5 && pics[390] >= 5, `${theme} ${file}: text over the dashboard photo measured ${pics[1440]} at 1440, ${pics[390]} at 390 (>= 5 each)`);
    const groups = Object.entries(bad).sort((a, b) => b[1].n - a[1].n).map(([k, g]) => `${k} ${g.cr.toFixed(2)} x${g.n} e.g. ${g.ex.join(' | ')}`);
    ok('HT1', groups.length === 0, `${theme} ${file}: drawing text under 4.5:1 (3:1 large): ${groups.slice(0, 8).join(' ; ')}`);
    ok('HT2', n >= 40, `${theme} ${file}: only ${n} labels measured`);
    ok('HT3', pg.errors.length === 0, `${theme} ${file}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
    console.log(`  ${theme} ${file}: ${n} labels measured (${pics[1440]} over a picture; ${pics[390]} at 390), ${faint} see-through not measured, ${Object.values(bad).reduce((s, g) => s + g.n, 0)} under`);
    await pg.close();
  }
}
await browser.close(); srv.close();
if (fails.length) { console.log(`HMI DRAWING TEXT CONTRAST — ${checks - fails.length}/${checks}, ${fails.length} FAILED`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS HMI drawing text contrast — ${checks} checks (HT1-HT4)`);
