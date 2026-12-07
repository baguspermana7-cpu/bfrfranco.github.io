#!/usr/bin/env node
/*
 * Finance record page (Apps/finance-terminal/record.html), PRD-FIN-FAIR-VALUE §7.5 + §8.7.
 * Served from this checkout on a free port; data/fin/latest.json is replaced by a fixture whose record is computed
 * by FINFairValue.models.daily.scoreboard itself on hand prices, so the page is held to the engine, not to a copy.
 *   R1 scoreboard: one row per horizon (1/5/21/63); lists measured, mean excess and hit equal the record; a horizon
 *      with no measured list says "not yet measurable", never 0
 *   R2 every stored list: one row per perList entry, newest first, rank version, names; each cell = the engine's
 *      excess for that horizon, "—" when the list is younger than it
 *   R3 the line: one path point per cumulative entry, the end label = the last diff; under 2 points a sentence and
 *      no path; a file without perList/cumulative (older run) gives a sentence, not an error
 *   R4 the Stocks/ETFs toggle shows the other record; aria-pressed follows
 *   R5 390 and 1440, dark and light: no sideways scroll, 0 page errors, text >= 11 px, no advice word, the
 *      disclaimer and "too few to conclude" under 250 lists
 *   R6 Today links to record.html
 * Run inside a browser lane: node tools/test-fin-record.mjs   (RZ_FIN_RECORD_SHOTS=<dir> writes screenshots)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FV = require(path.join(ROOT, 'fin-fairvalue.js'));
const SHOTS = process.env.RZ_FIN_RECORD_SHOTS || '';
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/latest.json'), 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));   // free port: another session may hold a fixed one
const BASE = `http://127.0.0.1:${server.address().port}/Apps/finance-terminal/`;

/* fixture: 30 trading days, a stored stock list every 5th day, one ETF list on the last day */
const dates = Array.from({ length: 30 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
const syms = ['AAA', 'BBB', 'CCC', 'DDD'], prices = {};
dates.forEach((d, i) => { prices[d] = { SPY: 500 * (1 + 0.001 * i) }; syms.forEach((s, k) => { prices[d][s] = 100 * (1 + (0.002 * (k - 1)) * i + 0.01 * Math.sin(i + k)); }); });
const sl = dates.filter((_, i) => i % 5 === 0).map((d, j) => ({ date: d, rankVersion: j < 2 ? '1.0.0' : '1.1.0', rows: syms.slice(j % 2, j % 2 + 3).map((s) => ({ sym: s, price: prices[d][s] })) }));
const el = [{ date: dates[29], rankVersion: '1.1.0', rows: [{ sym: 'AAA', price: prices[dates[29]].AAA }] }];
const REC = { stocks: FV.models.daily.scoreboard(sl, prices, dates, 'SPY'), etfs: FV.models.daily.scoreboard(el, prices, dates, 'SPY') };
const FIX = { ...DATA, date: dates[29], record: REC };

let pass = 0; const fails = [];
const ok = (id, c, m) => { if (c) pass++; else fails.push(id + ' ' + m); };
const pct = (v) => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(2) + ' %';
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function open(url, { width = 1440, theme = 'dark', body = FIX } = {}) {
  const ctx = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
  const page = await ctx.newPage(), errors = [];
  await page.setViewport({ width, height: width < 500 ? 844 : 900, isMobile: width < 500, hasTouch: width < 500 });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) return r.abort();
    if (body && /data\/fin\/latest\.json/.test(r.url())) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    return r.continue();
  });
  await page.evaluateOnNewDocument((t) => { try { localStorage.setItem('ft_theme', t); } catch (e) { /* no storage */ } }, theme);
  await page.goto(BASE + url, { waitUntil: 'networkidle0' });
  return { page, errors, ctx };
}
const read = (page) => page.evaluate(() => ({
  board: [...document.querySelectorAll('#board tbody tr')].map((tr) => ({ h: tr.getAttribute('data-h'), cells: [...tr.cells].map((c) => c.textContent) })),
  lists: [...document.querySelectorAll('#lists tbody tr')].map((tr) => ({ date: tr.getAttribute('data-list'), cells: [...tr.cells].map((c) => c.textContent) })),
  pts: (document.querySelector('#chart path.pen') || { getAttribute() { return null; } }).getAttribute('data-points'),
  last: (document.getElementById('lastdiff') || {}).textContent || '', chart: document.getElementById('chart').textContent,
  pressed: [document.getElementById('b-stocks').getAttribute('aria-pressed'), document.getElementById('b-etfs').getAttribute('aria-pressed')],
  sw: document.documentElement.scrollWidth, iw: innerWidth, text: document.body.innerText, theme: document.documentElement.getAttribute('data-theme'),
  small: [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 10.5).map((e) => e.tagName + '.' + e.className).slice(0, 3)
}));
const H = [1, 5, 21, 63];
function checkRecord(tag, s, R) {
  ok('R1', s.board.length === 4 && s.board.map((b) => b.h).join() === '1,5,21,63', `${tag}: 4 horizon rows (${s.board.map((b) => b.h)})`);
  s.board.forEach((b) => {
    const x = R.horizons[b.h];
    ok('R1', x.n ? b.cells[1] === String(x.n) && b.cells[2] === pct(x.meanExcess) && b.cells[3] === Math.round(x.hitRate * 100) + ' %' : /not yet measurable/.test(b.cells.join(' ')) && !/0\.00/.test(b.cells.join(' ')),
      `${tag}: horizon ${b.h} = engine (n ${x.n}: ${b.cells.join(' | ')})`);
  });
  ok('R2', s.lists.length === R.perList.length && s.lists.every((r, i) => r.date === R.perList[i].date), `${tag}: ${s.lists.length} list rows, newest first, file has ${R.perList.length}`);
  s.lists.forEach((r, i) => {
    const l = R.perList[i];
    ok('R2', r.cells[1] === l.rankVersion && r.cells[2] === String(l.names) && H.every((h, k) => r.cells[3 + k] === (l.h[h] ? pct(l.h[h].excess) : '—')), `${tag}: list ${r.date} = engine (${r.cells.join(' | ')})`);
  });
  const C = R.cumulative;
  ok('R3', C.length >= 2 ? s.pts === String(C.length) && s.last === pct(C[C.length - 1].diff) : s.pts === null && /starts once/.test(s.chart), `${tag}: line ${s.pts} points, end ${s.last} (file ${C.length}, end ${C.length ? pct(C[C.length - 1].diff) : '-'})`);
}

for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
  const tag = `${width} ${theme}`; let { page, errors, ctx } = await open('record.html', { width, theme }); let s = await read(page);
  checkRecord(tag + ' stocks', s, REC.stocks);
  ok('R4', s.pressed.join() === 'true,false', `${tag}: Stocks pressed first (${s.pressed})`);
  ok('R5', s.sw <= s.iw, `${tag}: no sideways scroll (${s.sw} vs ${s.iw})`);
  ok('R5', s.small.length === 0, `${tag}: text under 11 px: ${s.small.join(' ')}`);
  ok('R5', s.theme === theme, `${tag}: theme ${s.theme}`);
  ok('R5', !/\b(buy|sell|pick|recommend\w*|target price)\b/i.test(s.text), `${tag}: advice word on the page`);
  ok('R5', s.text.includes(DATA.disclaimer) && /too few to conclude/.test(s.text) && /never backtested/i.test(s.text), `${tag}: disclaimer, "too few to conclude", never backtested`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `record-${width}-${theme}.png`), fullPage: true });
  await page.click('#b-etfs'); s = await read(page);
  checkRecord(tag + ' etfs', s, REC.etfs);
  ok('R4', s.pressed.join() === 'false,true', `${tag}: ETFs pressed (${s.pressed})`);
  ok('R5', errors.length === 0, `${tag}: page errors: ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

/* R3: an older stored file (record without perList/cumulative) reads as a sentence, not an error */
{
  const old = { ...DATA, record: { stocks: { lists: 1, since: DATA.date, horizons: { 1: { n: 0 }, 5: { n: 0 }, 21: { n: 0 }, 63: { n: 0 } }, turnover: null }, etfs: { lists: 1, since: DATA.date, horizons: { 1: { n: 0 }, 5: { n: 0 }, 21: { n: 0 }, 63: { n: 0 } }, turnover: null } } };
  const { page, errors, ctx } = await open('record.html', { width: 390, body: old }); const s = await read(page);
  ok('R3', /no daily line yet/.test(s.chart) && /no per-list rows yet/.test(s.text) && errors.length === 0, `older file: sentences, 0 errors (${errors.length})`);
  await ctx.close();
}
/* R6 */
{
  const { page, ctx } = await open('today.html', { body: null });
  const n = await page.$$eval('a[href="record.html"]', (a) => a.length); ok('R6', n >= 1, `Today links to the record (${n})`); await ctx.close();
}

await browser.close(); server.close();
if (fails.length) { console.log(`FIN RECORD: FAIL (${fails.length} of ${pass + fails.length})`); fails.slice(0, 30).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`FIN RECORD: OK (${pass} checks: scoreboard = engine, every stored list, growth line, toggle, 390/1440 x dark/light)`);
