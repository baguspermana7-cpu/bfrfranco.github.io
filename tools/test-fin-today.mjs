#!/usr/bin/env node
/**
 * test-fin-today.mjs — Apps/finance-terminal/today.html (PRD-FIN-FAIR-VALUE §8.3) in a real browser.
 * Served from this checkout on a free port; data/fin/latest.json is the committed file unless a case replaces it.
 *   T1 the page shows the STORED list: 10 stock rows whose ticker, score and price equal data/fin/latest.json, in order
 *   T2 the ETF toggle shows the ETF list of the same file; aria-pressed follows
 *   T3 every row has a range bar whose price dot and band sit where the numbers say (price left of the band when
 *      price < fair low), and a text twin (aria-label) with the four numbers
 *   T4 four states: blocked file + no kept copy = one sentence + Retry, 0 skeleton blocks; blocked file + kept copy =
 *      the kept list with its date and a banner; an old date = the age banner; Retry loads the list
 *   T5 390 and 1440, dark and light: no sideways scroll, 0 page errors, text >= 11 px, no advice word on the page
 *   T6 the disclaimer and the source line are on the page; a list of fewer than 250 says "too few to conclude"
 *   T7 a list made by an older rank than the run's (latest.rankVersion) names both versions; a list of the current rank says nothing
 * Run inside a browser lane: node tools/test-fin-today.mjs   (RZ_FIN_TODAY_SHOTS=<dir> writes screenshots)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.RZ_FIN_TODAY_SHOTS || '';
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/latest.json'), 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));   // free port: never a fixed one, another session may hold it
const BASE = `http://127.0.0.1:${server.address().port}/Apps/finance-terminal/today.html`;

let pass = 0; const fails = [];
const ok = (id, c, m) => { if (c) pass++; else fails.push(id + ' ' + m); };
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function open({ width, theme, mode, snapshot, body }) {
  // its own context: localStorage of one case must not become the "kept copy" of the next
  const ctx = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext()), page = await ctx.newPage(), errors = [];
  await page.setViewport({ width, height: width < 500 ? 844 : 900, deviceScaleFactor: 1, isMobile: width < 500, hasTouch: width < 500 });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return r.abort();
    if (/data\/fin\/latest\.json/.test(u)) { if (mode === 'blocked') return r.abort(); if (body) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); }
    r.continue();
  });
  await page.evaluateOnNewDocument((t, snap) => { try { localStorage.setItem('ft_theme', t); if (snap) localStorage.setItem('ft_today_snapshot_v1', snap); } catch (e) { /* no storage */ } }, theme, snapshot || null);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  return { page, errors };
}
const read = (page) => page.evaluate(() => ({
  rows: [...document.querySelectorAll('#rows > li.row')].map((li) => ({ sym: (li.querySelector('.sym') || {}).textContent, score: (li.querySelector('.score b') || {}).textContent, price: (li.querySelector('.price') || {}).textContent,
    aria: (li.querySelector('.rb') || { getAttribute() { return ''; } }).getAttribute('aria-label'), px: li.querySelector('.rb .px') ? parseFloat(li.querySelector('.rb .px').style.left) : null,
    bandL: li.querySelector('.rb .band') ? parseFloat(li.querySelector('.rb .band').style.left) : null, bandW: li.querySelector('.rb .band') ? parseFloat(li.querySelector('.rb .band').style.width) : null })),
  skel: document.querySelectorAll('.skel').length, banner: document.getElementById('banner').hidden ? '' : document.getElementById('banner').textContent, meta: document.getElementById('meta').textContent,
  retry: !!document.querySelector('#banner button'), pressed: [document.getElementById('b-stocks').getAttribute('aria-pressed'), document.getElementById('b-etfs').getAttribute('aria-pressed')],
  scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, text: document.body.innerText, theme: document.documentElement.getAttribute('data-theme'),
  small: [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 10.5).map((e) => e.className + ':' + getComputedStyle(e).fontSize).slice(0, 3),
  bg: getComputedStyle(document.body).backgroundColor }));
const f2 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
  const tag = `${width} ${theme}`, { page, errors } = await open({ width, theme });
  let s = await read(page);
  ok('T1', s.rows.length === DATA.stocks.rows.length && s.rows.length === 10, `${tag}: ${s.rows.length} rows, file has ${DATA.stocks.rows.length}`);
  ok('T1', s.rows.every((r, i) => r.sym === DATA.stocks.rows[i].sym && r.score === DATA.stocks.rows[i].score.toFixed(1) && r.price === f2(DATA.stocks.rows[i].price)), `${tag}: rows equal the stored list (${s.rows.slice(0, 3).map((r) => r.sym + ' ' + r.score).join(', ')})`);
  ok('T3', s.rows.every((r, i) => { const d = DATA.stocks.rows[i]; return r.aria && r.aria.includes(f2(d.fairLow)) && r.aria.includes(f2(d.price)) && (d.price < d.fairLow ? r.px < r.bandL + 0.01 : d.price > d.fairHigh ? r.px > r.bandL + r.bandW - 0.01 : (r.px >= r.bandL - 0.01 && r.px <= r.bandL + r.bandW + 0.01)); }), `${tag}: every range bar places the price where the numbers say and has a text twin`);
  ok('T5', s.scrollW <= s.innerW, `${tag}: no sideways scroll (${s.scrollW} vs ${s.innerW})`);
  ok('T5', s.small.length === 0, `${tag}: text under 11 px: ${s.small.join(' ')}`);
  ok('T5', s.theme === theme && (theme === 'dark') === (parseInt(s.bg.match(/\d+/)[0], 10) < 60), `${tag}: theme applied (${s.theme}, body ${s.bg})`);
  ok('T5', !/\b(buy|sell|pick|recommend\w*|target price)\b/i.test(s.text), `${tag}: advice word on the page`);
  ok('T6', s.text.includes(DATA.disclaimer) && /Sources:/.test(s.text) && /too few to conclude/.test(s.text), `${tag}: disclaimer, sources and the "too few" line`);
  ok('T4', s.skel === 0 && s.banner === '', `${tag}: no skeleton and no banner on a fresh list (${s.skel}, "${s.banner}")`);
  { const lv = DATA.stocks.rankVersion, rv = DATA.rankVersion, note = /made with rank/.test(s.text);
    ok('T7', lv && rv && (lv !== rv ? note && s.text.includes('rank ' + lv) && s.text.includes('rank ' + rv) : !note), `${tag}: list rank ${lv}, run rank ${rv}, note shown ${note}`); }
  { // T8 (v3.129.0): each Measured record value reads on one line beside its label
    const rec = await page.$$eval('#ctx li, #rec li', (lis) => lis.map((li) => { const v = li.lastElementChild, r = document.createRange(); r.selectNodeContents(v); return { k: li.firstElementChild.textContent, v: v.textContent, lines: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size }; }));
    const two = rec.filter((r) => r.lines > 1);
    ok('T8', rec.length >= 3 && two.length === 0, `${tag}: context and record values on one line (${two.map((r) => r.k + ' = ' + r.v).join(' | ') || rec.length + ' rows'})`); }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `today-${width}-${theme}-stocks.png`), fullPage: true });
  await page.click('#b-etfs'); s = await read(page);
  ok('T2', s.rows.length === DATA.etfs.rows.length && s.rows.every((r, i) => r.sym === DATA.etfs.rows[i].sym) && s.pressed.join() === 'false,true', `${tag}: ETF list shown (${s.rows.length} rows, pressed ${s.pressed})`);
  ok('T5', s.scrollW <= s.innerW, `${tag}: no sideways scroll on the ETF list`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `today-${width}-${theme}-etfs.png`), fullPage: true });
  ok('T5', errors.length === 0, `${tag}: page errors: ${errors.slice(0, 2).join(' | ')}`);
  await page.close();
}

/* T4 states */
{
  let { page, errors } = await open({ width: 390, theme: 'dark', mode: 'blocked' }); let s = await read(page);
  ok('T4', s.rows.length === 0 && s.skel === 0 && /could not be loaded/.test(s.banner) && s.retry && /No list to show/.test(s.meta), `blocked, nothing kept: sentence + Retry, 0 skeleton (rows ${s.rows.length}, skel ${s.skel}, "${s.banner}")`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'today-390-dark-failed.png'), fullPage: true });
  ok('T4', errors.length === 0, 'blocked: no page error'); await page.close();

  const kept = JSON.stringify({ date: '2026-12-01', generatedAt: '2026-12-01T22:40:00.000Z', erp: DATA.erp, source: DATA.source, universe: DATA.universe, context: DATA.context, stocks: DATA.stocks, etfs: DATA.etfs, record: DATA.record, disclaimer: DATA.disclaimer });
  ({ page, errors } = await open({ width: 1440, theme: 'dark', mode: 'blocked', snapshot: kept })); s = await read(page);
  ok('T4', s.rows.length === 10 && /copy kept in this browser/.test(s.banner) && /1 Dec 2026/.test(s.banner) && s.retry, `blocked with a kept copy: the kept list, its date and Retry ("${s.banner}")`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'today-1440-dark-stale.png'), fullPage: false });
  await page.close();

  ({ page, errors } = await open({ width: 1440, theme: 'light', body: { ...DATA, date: '2026-01-05' } })); s = await read(page);
  ok('T4', /days old/.test(s.banner), `an old list says its age ("${s.banner}")`); await page.close();

  ({ page, errors } = await open({ width: 390, theme: 'dark', body: { ...DATA, rankVersion: '1.1.0', stocks: { ...DATA.stocks, rankVersion: '1.0.0' } } })); s = await read(page);
  ok('T7', /made with rank 1\.0\.0/.test(s.text) && /rank 1\.1\.0/.test(s.text) && s.scrollW <= s.innerW, `an older-rank list names both ranks (${(s.text.match(/[^\n]*made with rank[^\n]*/) || ['none'])[0]})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'today-390-dark-oldrank.png'), fullPage: true });
  await page.close();
}

await browser.close(); server.close();
if (fails.length) { console.log(`FIN TODAY: FAIL (${fails.length} of ${pass + fails.length})`); fails.slice(0, 25).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`FIN TODAY: OK (${pass} checks: stored list shown, ETF toggle, range bars, four states, 390/1440 x dark/light)`);
