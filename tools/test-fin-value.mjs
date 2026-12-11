#!/usr/bin/env node
/**
 * test-fin-value.mjs — the stock / ETF page, the valued universe and the method page of the Finance Terminal
 * (PRD-FIN-FAIR-VALUE §8.4–§8.7) in a real browser, served from this checkout on a free port.
 *   V1 value.html?sym=AAPL: the summary shows the stored range (low, base, high), price, label, implied and actual
 *      growth of data/fin/latest.json; one model row per model, the ones that do not fit with their stored reason
 *   V2 page = engine: the 12-month price quantiles and the probability of ending below the range's low equal
 *      FINFairValue.models.distribution on the same price and sigma (Node)
 *   V3 a bank (JPM): DCF and EPV rows say why they do not fit; distance to default says "not applicable"
 *   V4 an ETF (XLK): look-through value, coverage, and one row per stored top holding, each covered holding linked
 *   V5 an unknown ticker: one sentence and a link to the universe, no page error
 *   V6 the universe (value.html without sym): one row per valued stock and ETF; search narrows; sort by V/P puts the
 *      largest first; the label filter count equals the file
 *   V7 statements: the table of data/fin/st/<SYM>.json (years x lines) when the file exists; one sentence when not
 *   V8 Today links every ticker to its page; the stored-list picker lists data/fin/index.json and opens a stored list
 *   V9 method.html: the fit table equals FINFairValue.data.fairValueFit; the score weights and floors are the DATA
 *      values; the disclaimer is on the page
 *   V11 the peer set: one row per stored multiple (peers, Q1, median, Q3, the name's own multiple, used or not) equal
 *       to the stored peers; a name without a peer set says so in one sentence
 *   V15 TTM (planted on MSFT): the statements table has a 'TTM to' column = the stored TTM values, a line the engine left
 *       out is marked; the header says 'TTM to <date>, fiscal year to <date>'; a file without ttm has no column
 *   V18 phone header: every Today / value link sits inside the viewport at 390; record fact labels stay on one line
 *   V19 rank history (planted stored lists): one row per readable list, newest first, rank of eligible, score, top-10
 *       flag, the not-eligible reason, a missing file counted; a rank line once two lists rank the name
 *   V20 CSV: the universe file = the rows on screen after a search and a sort (parsed back, raw numbers), the date and
 *       disclaimer in the comment lines; Today's file = the stored Top 10 in order
 *   V21 watchlist: star survives a reload, the Watchlist filter shows the starred rows, Today lists them with the stored
 *       placement and rank; with storage blocked the star still works for the visit and nothing throws
 *   V10 390 and 1440, dark and light: no sideways scroll, 0 page errors, text >= 11 px, no advice word
 * Run inside a browser lane: node tools/test-fin-value.mjs   (RZ_FIN_VALUE_SHOTS=<dir> writes screenshots)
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
const SHOTS = process.env.RZ_FIN_VALUE_SHOTS || '';
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/latest.json'), 'utf8'));
const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/index.json'), 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));   // free port: another session may hold a fixed one
const BASE = `http://127.0.0.1:${server.address().port}/Apps/finance-terminal/`;

let pass = 0; const fails = [];
const ok = (id, c, m) => { if (c) pass++; else fails.push(id + ' ' + m); };
const f2 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function open(url, { width = 1440, theme = 'dark', body = null, st = null, routes = [], ctx: keep = null, noStorage = false } = {}) {
  const ctx = keep || await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
  const page = await ctx.newPage(), errors = [];
  await page.setViewport({ width, height: width < 500 ? 844 : 900, isMobile: width < 500, hasTouch: width < 500 });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) return r.abort();
    if (body && /data\/fin\/latest\.json/.test(r.url())) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (st && /data\/fin\/st\//.test(r.url())) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
    for (const [re, b] of routes) if (re.test(r.url())) return b == null ? r.respond({ status: 404, body: '' }) : r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    return r.continue();
  });
  await page.evaluateOnNewDocument((t) => { try { localStorage.setItem('ft_theme', t); } catch (e) { /* no storage */ } }, theme);
  if (noStorage) await page.evaluateOnNewDocument(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }); });
  const cdp = await page.target().createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
  const resp = await page.goto(BASE + url, { waitUntil: 'networkidle0' });
  return { page, errors, ctx, status: resp ? resp.status() : 0 };
}
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
const layout = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, body: document.body.innerText,
  small: [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 10.5).map((e) => (e.className || e.tagName) + ':' + getComputedStyle(e).fontSize).slice(0, 3) }));
function laws10(tag, L, errors) {
  ok('V10', L.sw <= L.iw, `${tag}: sideways scroll ${L.sw} > ${L.iw}`);
  ok('V10', L.small.length === 0, `${tag}: text under 11 px: ${L.small.join(' ')}`);
  ok('V10', errors.length === 0, `${tag}: page errors: ${errors.slice(0, 2).join(' | ')}`);
  ok('V10', !/\b(buy|sell|pick|recommend\w*|target price)\b/i.test(L.body), `${tag}: advice word on the page`);
}

/* V1, V2, V7, V10 — a stock */
const AAPL = DATA.all.find((r) => r.sym === 'AAPL');
for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
  const tag = `AAPL ${width} ${theme}`, { page, errors, ctx, status } = await open('value.html?sym=AAPL', { width, theme });
  ok('V1', status === 200, `${tag}: value.html answers ${status}`);
  const sum = await text(page, '#summary');
  ok('V1', [AAPL.low, AAPL.base, AAPL.high, AAPL.price].every((v) => sum.includes(f2(v))) && sum.includes(AAPL.label), `${tag}: summary carries low/base/high/price/label (${sum.slice(0, 160)})`);
  ok('V1', sum.includes((AAPL.impliedGrowth * 100).toFixed(1) + ' %') && sum.includes((AAPL.actualGrowth * 100).toFixed(1) + ' %'), `${tag}: implied ${(AAPL.impliedGrowth * 100).toFixed(1)} % and actual ${(AAPL.actualGrowth * 100).toFixed(1)} % growth in the summary`);
  const models = await page.$$eval('#models [data-model]', (rs) => rs.map((r) => ({ id: r.getAttribute('data-model'), fit: r.getAttribute('data-fit'), t: r.textContent.replace(/\s+/g, ' ') })));
  ok('V1', models.length === AAPL.models.length && AAPL.models.every((m) => { const r = models.find((x) => x.id === m.id); return r && r.fit === String(m.fit) && (m.fit ? r.t.includes(f2(m.base)) : r.t.includes(m.reason)); }), `${tag}: model rows ${JSON.stringify(models.map((m) => m.id + ':' + m.fit))}`);
  if (width === 1440 && theme === 'dark') {
    const q = await page.$$eval('#quant [data-q]', (cs) => cs.map((c) => ({ k: c.getAttribute('data-q'), t: c.textContent.trim() })));
    const Z = { p05: -1.6448536269514722, p16: -0.9944578832097497, p50: 0, p84: 0.9944578832097497, p95: 1.6448536269514722 };
    const want = Object.entries(Z).map(([k, z]) => ({ k: '12:' + k, t: f2(FV.models.distribution.quantile(AAPL.price, AAPL.sigma, 1, z)) }));
    ok('V2', want.every((w) => q.some((c) => c.k === w.k && c.t === w.t)), `12-month quantiles equal the engine: want ${want.map((w) => w.t).join(' ')}, got ${q.filter((c) => c.k.startsWith('12:')).map((c) => c.t).join(' ')}`);
    const pb = await text(page, '#probLow');
    const pB = FV.models.distribution.probBelow(AAPL.price, AAPL.sigma, 1, AAPL.low), pBt = pB < 0.005 ? 'under 1 %' : (pB * 100).toFixed(0) + ' %';
    ok('V2', pb.includes(pBt), `probability below the low equals the engine: ${pBt} (${pb})`);
    const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/st/AAPL.json'), 'utf8')), years = st.annual.TotalRevenue.map((p) => p.asOf.slice(0, 4));
    const th = await page.$$eval('#statements th[data-year]', (t) => t.map((x) => x.getAttribute('data-year')));
    ok('V7', JSON.stringify(th) === JSON.stringify(years), `statement years ${th} = ${years}`);
    const rev = await page.$$eval('#statements tr[data-line="TotalRevenue"] td[data-y]', (t) => t.map((x) => x.textContent.trim()));
    ok('V7', rev.length === years.length && rev[rev.length - 1] === (st.annual.TotalRevenue[st.annual.TotalRevenue.length - 1].v / 1e9).toFixed(1), `revenue row in $ bn: ${rev}`);
  }
  laws10(tag, await layout(page), errors);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `value-aapl-${width}-${theme}.png`), fullPage: true });
  await ctx.close();
}

/* V3 — a bank; V7 — missing statements file */
{
  const { page, errors, ctx } = await open('value.html?sym=JPM');
  const m = await page.$$eval('#models [data-model]', (rs) => Object.fromEntries(rs.map((r) => [r.getAttribute('data-model'), r.textContent.replace(/\s+/g, ' ')])));
  ok('V3', /bank is not valued on free cash flow/.test(m.dcf || '') && /bank has no operating profit line/.test(m.epv || ''), `JPM DCF/EPV reasons: ${m.dcf} | ${m.epv}`);
  ok('V3', /not applicable/.test(await text(page, '#risk')), 'JPM distance to default says not applicable');
  laws10('JPM', await layout(page), errors); await ctx.close();
  const st = path.join(ROOT, 'data/fin/st/KO.json'), keep = fs.existsSync(st) ? fs.readFileSync(st) : null;
  if (keep) fs.renameSync(st, st + '.off');
  try {
    const r = await open('value.html?sym=KO');
    ok('V7', /statements file is not available/i.test(await text(r.page, '#statements')) && r.errors.length === 0, 'missing statements file: one sentence, no error');
    await r.ctx.close();
  } finally { if (keep) fs.renameSync(st + '.off', st); }
}

/* V4 — an ETF */
{
  const XLK = DATA.allEtfs.find((r) => r.sym === 'XLK');
  for (const width of [1440, 390]) {
    const { page, errors, ctx } = await open('value.html?sym=XLK', { width, theme: width < 500 ? 'light' : 'dark' });
    const sum = await text(page, '#summary');
    ok('V4', sum.includes(XLK.vp.toFixed(2)) && sum.includes(Math.round(XLK.coverage * 100) + ' %'), `XLK summary: look-through ${XLK.vp} and coverage (${sum.slice(0, 140)})`);
    const hs = await page.$$eval('#holdings [data-holding]', (rs) => rs.map((r) => ({ sym: r.getAttribute('data-holding'), href: (r.querySelector('a') || {}).getAttribute ? r.querySelector('a').getAttribute('href') : null })));
    ok('V4', hs.length === XLK.top.length && hs.every((h, i) => h.sym === XLK.top[i].sym), `holding rows ${hs.length} = stored top ${XLK.top.length}`);
    const covered = XLK.top.filter((h) => DATA.all.some((r) => r.sym === h.sym)).map((h) => h.sym);
    ok('V4', covered.every((s) => (hs.find((h) => h.sym === s) || {}).href === 'value.html?sym=' + encodeURIComponent(s)), 'every covered holding links to its own page');
    laws10(`XLK ${width}`, await layout(page), errors);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `value-xlk-${width}.png`), fullPage: true });
    await ctx.close();
  }
}

/* V5 — unknown ticker */
{
  const { page, errors, ctx } = await open('value.html?sym=ZZZZ');
  const sum = await text(page, '#summary');
  ok('V5', /not in today's valued universe/i.test(sum) && (await page.$('#summary a[href="value.html"]')) !== null && errors.length === 0, `unknown ticker: "${sum.slice(0, 120)}", errors ${errors.length}`);
  await ctx.close();
}

/* V6 — the universe */
for (const width of [1440, 390]) {
  const { page, errors, ctx } = await open('value.html', { width, theme: 'dark' });
  const n = await page.$$eval('#universe tbody tr', (r) => r.length);
  ok('V6', n === DATA.all.length + DATA.allEtfs.length, `${width}: universe rows ${n} = ${DATA.all.length} + ${DATA.allEtfs.length}`);
  await page.type('#q', 'apple'); await page.waitForFunction(() => document.querySelectorAll('#universe tbody tr:not([hidden])').length < 20);
  const hits = await page.$$eval('#universe tbody tr:not([hidden])', (r) => r.map((x) => x.getAttribute('data-sym')));
  ok('V6', hits.includes('AAPL') && hits.length < 10, `search "apple": ${hits.join(',')}`);
  await page.$eval('#q', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#universe th[data-sort="vp"]'); await page.click('#universe th[data-sort="vp"]');
  const first = await page.$eval('#universe tbody tr:not([hidden])', (r) => r.getAttribute('data-sym'));
  const maxVp = [...DATA.all, ...DATA.allEtfs].filter((r) => Number.isFinite(r.vp)).sort((a, b) => b.vp - a.vp)[0].sym;
  ok('V6', first === maxVp, `sort by V/P descending puts ${maxVp} first, got ${first}`);
  await page.select('#flabel', 'below range');
  const shown = await page.$$eval('#universe tbody tr:not([hidden])', (r) => r.length);
  ok('V6', shown === DATA.all.filter((r) => r.label === 'below range').length, `label filter "below range": ${shown} rows`);
  laws10(`universe ${width}`, await layout(page), errors);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `universe-${width}.png`), fullPage: false });
  await ctx.close();
}

/* V8 — Today links and the stored-list picker */
{
  const { page, errors, ctx } = await open('today.html');
  const links = await page.$$eval('#rows > li.row .sym a', (as) => as.map((a) => [a.textContent, a.getAttribute('href')]));
  ok('V8', links.length === 10 && links.every(([s, h]) => h === 'value.html?sym=' + encodeURIComponent(s)), `Today ticker links: ${links.slice(0, 2).join(' ')}`);
  const opts = await page.$$eval('#pick option', (o) => o.map((x) => x.value).filter(Boolean));
  ok('V8', JSON.stringify(opts) === JSON.stringify(INDEX.dates.slice().reverse()), `picker dates ${opts} = ${INDEX.dates}`);
  const d = INDEX.dates[0], stored = JSON.parse(fs.readFileSync(path.join(ROOT, `data/fin/top10/${d}-stocks.json`), 'utf8'));
  await page.select('#pick', d); await page.waitForFunction((s) => (document.querySelector('#rows .sym') || {}).textContent === s, {}, stored.rows[0].sym);
  const syms = await page.$$eval('#rows > li.row .sym', (e) => e.map((x) => x.textContent));
  ok('V8', JSON.stringify(syms) === JSON.stringify(stored.rows.map((r) => r.sym)), `picking ${d} shows that stored list`);
  ok('V8', errors.length === 0, `Today page errors: ${errors.join(' | ')}`);
  await ctx.close();
}

/* V9 — method page */
for (const theme of ['dark', 'light']) {
  const { page, errors, ctx, status } = await open('method.html', { width: theme === 'dark' ? 1440 : 390, theme });
  ok('V9', status === 200, `method.html answers ${status}`);
  const fit = await page.$$eval('#fit tbody tr', (rs) => rs.map((r) => [r.getAttribute('data-class'), [...r.querySelectorAll('td.num')].map((c) => c.textContent.trim())]));
  const want = Object.entries(FV.data.fairValueFit).map(([c, w]) => [c, ['dcf', 'ri', 'ddm', 'epv', 'multiples'].map((k) => (w[k] > 0 ? w[k].toFixed(2) : 'off'))]);
  ok('V9', JSON.stringify(fit) === JSON.stringify(want), `fit table = DATA.fairValueFit (${JSON.stringify(fit[0])})`);
  const body = (await layout(page)).body;
  ok('V9', body.includes(FV.DISCLAIMER) && body.includes(FV.data.dailyScore.rankVersion) && body.includes(String(FV.data.eligibility.statementMonths)), 'disclaimer, rank version and floors from DATA');
  laws10(`method ${theme}`, await layout(page), errors);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `method-${theme}.png`), fullPage: false });
  await ctx.close();
}

/* V11 — the peer set (planted on AAPL; the stored file may not carry one yet) */
{
  const PEERS = { sector: 'Information Technology', used: ['pe', 'evEbit'], own: { pe: 31.5, pb: 48.2, evEbit: 24.1 },
    multiples: { pe: { n: 23, q1: 20.36, med: 36.44, q3: 46.89 }, pb: { n: 4, q1: 5.75, med: 8.79, q3: 14.34 }, evEbit: { n: 22, q1: 18.59, med: 27.61, q3: 39.02 } } };
  const plant = (peers) => ({ ...DATA, all: DATA.all.map((r) => (r.sym === 'AAPL' ? { ...r, peers } : r)) });
  for (const width of [1440, 390]) {
    const { page, errors, ctx } = await open('value.html?sym=AAPL', { width, body: plant(PEERS) });
    const rows = await page.$$eval('#peers [data-mult]', (rs) => rs.map((r) => ({ k: r.getAttribute('data-mult'), used: r.getAttribute('data-used'), t: [...r.cells].map((c) => c.textContent.trim()) })));
    ok('V11', rows.map((r) => r.k).join() === 'pe,pb,evEbit', `${width}: one row per stored multiple (${rows.map((r) => r.k)})`);
    rows.forEach((r) => {
      const q = PEERS.multiples[r.k], own = PEERS.own[r.k], used = PEERS.used.includes(r.k);
      ok('V11', r.t.includes(String(q.n)) && [q.q1, q.med, q.q3, own].every((v) => r.t.includes(f2(v))) && r.used === String(used), `${width}: ${r.k} row = stored (${r.t.join(' | ')}, used ${r.used})`);
    });
    const t = await text(page, '#peers');
    ok('V11', t.includes(PEERS.sector) && errors.length === 0, `${width}: sector named, 0 errors (${errors.length})`);
    if (SHOTS) { await page.$eval('#peers', (e) => e.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `value-peers-${width}.png`) }); }
    laws10('AAPL peers ' + width, await layout(page), errors); await ctx.close();
  }
  const { page, errors, ctx } = await open('value.html?sym=AAPL', { body: plant(null) });
  ok('V11', /no peer set/i.test(await text(page, '#peers')) && errors.length === 0, 'no peer set: one sentence, no error');
  await ctx.close();
}

/* V12 — Beneish M (planted on AAPL): the panel = the stored indices; "not computed" names what is missing */
{
  const BM = { m: -2.214, flag: false, parts: { dsri: 1.0412, gmi: 0.9821, aqi: 1.1034, sgi: 1.0643, depi: 0.9712, sgai: 1.0204, lvgi: 0.9933, tata: -0.0412 }, missing: [] };
  const plant = (beneish) => ({ ...DATA, all: DATA.all.map((r) => (r.sym === 'AAPL' ? { ...r, beneish } : r)) });
  const KEYS = ['dsri', 'gmi', 'aqi', 'sgi', 'depi', 'sgai', 'lvgi', 'tata'];
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const { page, errors, ctx } = await open('value.html?sym=AAPL', { width, theme, body: plant(BM) });
    const rows = await page.$$eval('#beneish [data-idx]', (rs) => rs.map((r) => ({ k: r.getAttribute('data-idx'), v: r.querySelector('[data-v]') && r.querySelector('[data-v]').textContent.trim() })));
    ok('V12', rows.map((r) => r.k).join() === KEYS.join(), `${width} ${theme}: 8 index rows in the paper's order (${rows.map((r) => r.k)})`);
    ok('V12', rows.every((r) => r.v === BM.parts[r.k].toFixed(3)), `${width} ${theme}: each index = stored (${rows.map((r) => r.v).join(' ')})`);
    const t = await text(page, '#beneish');
    ok('V12', t.includes('−2.21') && /below −1\.78/.test(t) && !/manipulat/i.test(t), `${width} ${theme}: M and the threshold, no claim of manipulation (${t.slice(0, 120)})`);
    ok('V12', KEYS.every((k) => t.includes(Math.abs(FV.data.beneish[k]).toFixed(3))), `${width} ${theme}: the paper's weights are shown`);
    if (SHOTS) { await page.$eval('#beneish', (e) => e.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `value-beneish-${width}-${theme}.png`) }); }
    laws10(`AAPL beneish ${width} ${theme}`, await layout(page), errors); await ctx.close();
  }
  { const { page, errors, ctx } = await open('value.html?sym=AAPL', { body: plant({ ...BM, m: -1.2, flag: true }) });
    const t = await text(page, '#beneish');
    ok('V12', /above −1\.78/.test(t) && /not ranked/i.test(t) && errors.length === 0, `M above the threshold: flagged and not ranked (${t.slice(0, 140)})`); await ctx.close(); }
  { const { page, errors, ctx } = await open('value.html?sym=AAPL', { body: plant({ m: null, flag: null, parts: null, missing: ['GrossProfit', 'AccountsReceivable'] }) });
    const t = await text(page, '#beneish');
    ok('V12', /not computed/i.test(t) && /gross profit/i.test(t) && /receivables/i.test(t) && errors.length === 0, `not computed names what is missing (${t.slice(0, 160)})`); await ctx.close(); }
  { const { page, errors, ctx } = await open('value.html?sym=AAPL', { body: plant(undefined) });
    ok('V12', /not computed/i.test(await text(page, '#beneish')) && errors.length === 0, 'an older stored row (no beneish field): a sentence, no error'); await ctx.close(); }
  { const { page, ctx } = await open('method.html');
    const t = await text(page, 'body'); ok('V12', /Beneish/.test(t) && t.includes('−1.78') && /securities/.test(t), 'method page: the M rule, its threshold and the AQI deviation'); await ctx.close(); }
}

/* V13 — volatility by estimator (planted on AAPL and SPY): the table = the stored values; GARCH line; regime; older file */
{
  const VOL = { hist252: 0.2498, hist60: 0.2033, ewma: 0.2054, garch: { n: 501, omega: 0.00000612, alpha: 0.0883, beta: 0.8425, persistence: 0.9308, halfLife: 9.7, longRun: 0.2814, current: 0.2263, f21: 0.2401, f63: 0.2702, f252: 0.2844 },
    regime: { now: 0.2105, median: 0.2462, ratio: 0.855, word: 'near' } };
  const plant = (sym, vol) => ({ ...DATA, all: DATA.all.map((r) => (r.sym === sym ? { ...r, vol } : r)), allEtfs: DATA.allEtfs.map((r) => (r.sym === sym ? { ...r, vol } : r)) });
  const WANT = { hist252: VOL.hist252, hist60: VOL.hist60, ewma: VOL.ewma, garchNow: VOL.garch.current, garch252: VOL.garch.f252, garchLong: VOL.garch.longRun };
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const { page, errors, ctx } = await open('value.html?sym=AAPL', { width, theme, body: plant('AAPL', VOL) });
    const rows = await page.$$eval('#volest [data-est]', (rs) => rs.map((r) => ({ k: r.getAttribute('data-est'), v: r.cells[1].textContent.trim() })));
    ok('V13', rows.map((r) => r.k).join() === Object.keys(WANT).join(), `${width} ${theme}: 6 estimator rows (${rows.map((r) => r.k)})`);
    ok('V13', rows.every((r) => r.v === (WANT[r.k] * 100).toFixed(1) + ' %'), `${width} ${theme}: each value = stored (${rows.map((r) => r.v).join(' ')})`);
    const g = await text(page, '#garchfit'), rg = await text(page, '#regime');
    ok('V13', g.includes('501') && g.includes('0.0883') && g.includes('0.8425') && g.includes('0.9308') && g.includes('9.7') && /below 1/.test(g), `${width} ${theme}: GARCH parameters, half-life, the constraint (${g})`);
    ok('V13', rg.includes('21.1 %') && rg.includes('24.6 %') && /near its 2-year median/.test(rg), `${width} ${theme}: regime sentence (${rg})`);
    if (SHOTS) { await page.$eval('#volest', (e) => e.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `value-vol-${width}-${theme}.png`) }); }
    laws10(`AAPL vol ${width} ${theme}`, await layout(page), errors); await ctx.close();
  }
  { const { page, errors, ctx } = await open('value.html?sym=XLK', { body: plant('XLK', { ...VOL, garch: { n: 200, reason: '200 returns; the fit needs 250' } }) });
    const t = await text(page, '#volest');
    ok('V13', /not fitted: 200 returns; the fit needs 250/.test(t) && /not fitted/.test(await text(page, '#volest [data-est="garchLong"]')) && errors.length === 0, `ETF page, GARCH not fitted: the reason (${t.slice(0, 160)})`); await ctx.close(); }
  { const { page, errors, ctx } = await open('value.html?sym=AAPL', { body: plant('AAPL', undefined) });
    ok('V13', /older run/.test(await text(page, '#volest')) && errors.length === 0, 'an older stored row (no vol field): a sentence, no error'); await ctx.close(); }
  { const { page, ctx } = await open('method.html');
    const t = await text(page, '#m-vol'); ok('V13', /GARCH\(1,1\)/.test(t) && /below 1/.test(t) && /250/.test(t) && /fatter tails/.test(t), 'method page: GARCH, the constraint, the floor and the deviation'); await ctx.close(); }
}

/* V15 — TTM statements (planted on MSFT) */
{
  const ST = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/st/MSFT.json'), 'utf8')), lastY = ST.annual.TotalRevenue.at(-1).asOf;
  const TTM = { asOf: '2026-09-30', flows: { OperatingRevenue: 346.4e9, EBIT: 180.8e9, NetIncome: 142.6e9, FreeCashFlow: 59.9e9, CashDividendsPaid: -27.0e9 },
    balanceAsOf: '2026-09-30', balance: { StockholdersEquity: 470.1e9, TotalDebt: 55.2e9, OrdinarySharesNumber: 7.43e9 } };
  const st = { ...ST, ttm: TTM, ttmLines: ['revenue', 'ebit', 'netIncome', 'fcf', 'equity', 'debt', 'shares'], basis: 'ttm' };
  const body = { ...DATA, all: DATA.all.map((r) => (r.sym === 'MSFT' ? { ...r, statementBasis: 'ttm', statementDate: '2026-09-30', fiscalYearEnd: lastY } : r)) };
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const { page, errors, ctx } = await open('value.html?sym=MSFT', { width, theme, body, st });
    await page.waitForSelector('#statements table', { timeout: 8000 }).catch(() => {});
    const th = await text(page, '#statements th[data-ttm]'), cell = (k) => text(page, `#statements [data-ttm-cell="${k}"]`);
    ok('V15', th === 'TTM to 2026-09', `${width} ${theme}: TTM column header (${th})`);
    ok('V15', (await cell('TotalRevenue')) === '346.4' && (await cell('NetIncome')) === '142.6' && (await cell('StockholdersEquity')) === '470.1' && (await cell('OrdinarySharesNumber')) === '7.4', `${width} ${theme}: TTM cells = stored values`);
    ok('V15', /◇/.test(await cell('CashDividendsPaid')) && !/◇/.test(await cell('TotalRevenue')), `${width} ${theme}: a line the engine left out is marked, a used one is not`);
    const meta = await text(page, '#meta');
    ok('V15', meta.includes('statements TTM to 2026-09-30, fiscal year to ' + lastY) && !/statements to TTM/.test(meta), `${width} ${theme}: header names both dates (${meta})`);
    laws10(`MSFT TTM ${width} ${theme}`, await layout(page), errors);
    if (SHOTS) { await page.$eval('#statements', (e) => e.scrollIntoView()); await page.screenshot({ path: `${SHOTS}/value-ttm-${width}-${theme}.png` }); }
    await ctx.close();
  }
  { const { page, errors, ctx } = await open('value.html?sym=MSFT', { st: { ...ST, ttm: undefined } });
    await page.waitForSelector('#statements table', { timeout: 8000 }).catch(() => {});
    ok('V15', (await page.$('#statements th[data-ttm]')) === null && errors.length === 0, 'a statements file without ttm: no TTM column, no error'); await ctx.close(); }
}

/* V24 — the growth column names its years and is the compound rate between them; BRK.B shares in Class B equivalents (v3.127.0) */
{
  const ST = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/st/MSFT.json'), 'utf8')), R = ST.annual.TotalRevenue, y0 = R[0].asOf.slice(0, 4), y1 = R.at(-1).asOf.slice(0, 4);
  const cagr = ((Math.pow(R.at(-1).v / R[0].v, 1 / (R.length - 1)) - 1) * 100).toFixed(1) + ' %';
  const { page, errors, ctx } = await open('value.html?sym=MSFT');
  await page.waitForSelector('#statements table', { timeout: 8000 }).catch(() => {});
  const head = await text(page, '#statements th[data-growth]'), rev = await text(page, '#statements tr[data-line="TotalRevenue"] td[data-growth]');
  ok('V24', head === 'Per year ' + y0 + '–' + y1 && rev === cagr && errors.length === 0, `growth column header names its years (${head}) and revenue = compound rate ${cagr} (${rev})`);
  ok('V24', !/(^|\s)[-−]0\.0 %/.test(await text(page, '#statements tbody')), 'no signed zero in the growth column');
  ok('V24', /compound/i.test(await page.$eval('#statements th[data-growth]', (e) => e.title).catch(() => '')), 'growth header explains it is a compound rate');
  await ctx.close();
  const BS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fin/st/BRK.B.json'), 'utf8')), sh = BS.annual.OrdinarySharesNumber.at(-1);
  const b = await open('value.html?sym=BRK.B');
  await b.page.waitForSelector('#statements table', { timeout: 8000 }).catch(() => {});
  const shc = await text(b.page, `#statements tr[data-line="OrdinarySharesNumber"] td[data-y="${sh.asOf.slice(0, 4)}"]`), note = await text(b.page, '#statements .note');
  ok('V24', shc === (sh.v * 1500 / 1e9).toFixed(1) && /Class B/.test(note) && /1,500/.test(note) && b.errors.length === 0, `BRK.B shares in Class B equivalents (${shc}; note: ${note.slice(-160)})`);
  await b.ctx.close();
}

/* V18 — phone header and record facts */
for (const pg of ['today.html', 'value.html', 'value.html?sym=MSFT', 'record.html', 'method.html']) {
  const { page, ctx } = await open(pg, { width: 390 });
  const out = await page.evaluate(() => [...document.querySelectorAll('.top .links a, .top .links select')].filter((a) => { const r = a.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map((a) => a.textContent.trim()));
  ok('V18', out.length === 0, `${pg} 390: header links outside the viewport: ${out.join(', ')}`);
  await ctx.close();
}
for (const width of [1440, 390]) {
  const { page, ctx } = await open('today.html', { width });
  await page.waitForFunction(() => document.querySelectorAll('#rec li').length > 2, { timeout: 8000 }).catch(() => {});
  const wrapped = await page.evaluate(() => [...document.querySelectorAll('.facts li > span:first-child')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1; }).map((e) => e.textContent.trim()));
  ok('V18', wrapped.length === 0, `today ${width}: fact labels on two lines: ${wrapped.join(' | ')}`);
  const split = await page.evaluate(() => [...document.querySelectorAll('.facts li > span:last-child')].map((e) => e.textContent).filter((t) => t.includes(' · ') && t.split(' · ').some((p) => / /.test(p.trim()))));
  ok('V18', split.length === 0, `today ${width}: a fact value can break inside a part: ${split.join(' | ')}`);
  await ctx.close();
}

/* V19 — rank history on planted stored lists */
{
  const ix = { latest: '2026-12-04', dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'] };
  const L = (ranked, rows, notRanked, eligible) => ({ rankVersion: '1.4.0', eligible, ranked, rows, notRanked });
  const routes = [[/data\/fin\/index\.json/, ix],
    [/top10\/2026-12-01-stocks/, L([{ sym: 'AAPL', rank: 3, score: 70 }], [{ sym: 'AAPL', rank: 3 }], [], 50)],
    [/top10\/2026-12-02-stocks/, L([], [], [{ sym: 'AAPL', why: 'statements older than 18 months' }], 48)],
    [/top10\/2026-12-03-stocks/, null],
    [/top10\/2026-12-04-stocks/, L([{ sym: 'AAPL', rank: 12, score: 55.5 }], [], [], 60)]];
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const { page, errors, ctx } = await open('value.html?sym=AAPL', { width, theme, routes });
    await page.waitForSelector('#history tr[data-list]', { timeout: 8000 }).catch(() => {});
    const rows = await page.$$eval('#history tr[data-list]', (t) => t.map((r) => [r.getAttribute('data-list'), ...[...r.children].map((c) => c.textContent.replace(/\u00a0/g, ' ').trim())]));
    ok('V19', rows.map((r) => r[0]).join() === '2026-12-04,2026-12-02,2026-12-01', `${width} ${theme}: readable lists newest first (${rows.map((r) => r[0])})`);
    const r4 = rows[0] || [], r2 = rows[1] || [], r1 = rows[2] || [];
    ok('V19', r4[2] === '12 of 60' && r4[3] === '55.5' && r4[4] === 'no' && r1[2] === '3 of 50' && r1[3] === '70.0' && r1[4] === 'yes', `${width} ${theme}: rank, score, top-10 (${JSON.stringify([r4, r1])})`);
    ok('V19', r4[5] === 'made with rank 1.4.0', `${width} ${theme}: the note names the rank a list was made with (${r4[5]})`);
    ok('V19', (await page.$$eval('#history td.num', (t) => t.filter((c) => { const g = document.createRange(); g.selectNodeContents(c); return new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size > 1; }).length)) === 0, `${width} ${theme}: rank and score cells stay on one line`);
    ok('V19', await page.$eval('#history .scroll', (e) => e.scrollWidth <= e.clientWidth + 1).catch(() => false), `${width} ${theme}: the history table fits its panel, no inner sideways scroll`);
    ok('V19', r2[2] === '—' && /not eligible: statements older than 18 months/.test(r2[5] || ''), `${width} ${theme}: the not-eligible reason (${JSON.stringify(r2)})`);
    ok('V19', /1 stored list could not be read/.test(await text(page, '#history')), `${width} ${theme}: the missing file is counted`);
    ok('V19', (await page.$$eval('#history svg.rankline circle', (c) => c.length).catch(() => 0)) === 2, `${width} ${theme}: rank line with the 2 ranked lists`);
    laws10(`history ${width} ${theme}`, await layout(page), errors);
    if (SHOTS) { await page.$eval('#history', (e) => e.scrollIntoView()); await page.screenshot({ path: `${SHOTS}/value-history-${width}-${theme}.png` }); }
    await ctx.close();
  }
}

/* V20 — CSV of the rows on screen */
{
  const parse = (t) => { const out = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += c; } return out; };
  const { page, errors, ctx } = await open('value.html');
  await page.waitForSelector('#q');
  await page.type('#q', 'corp'); await page.click('th[data-sort="price"]');
  const shown = await page.$$eval('#universe tbody tr:not([hidden])', (t) => t.map((r) => r.getAttribute('data-sym')));
  await page.click('#csv').catch(() => {});
  const csvText = await page.evaluate(() => window.__ftLastCsv || '');
  const lines = parse(csvText.replace(/^\ufeff/, '')), comments = lines.filter((l) => /^# /.test(l[0])), head = lines.find((l) => !/^# /.test(l[0])) || [], body = lines.slice(lines.indexOf(head) + 1);
  ok('V20', shown.length > 5 && body.map((l) => l[0]).join() === shown.join(), `universe CSV rows = the ${shown.length} rows on screen in order (${body.length})`);
  const iP = head.indexOf('price'), row0 = body[0] || [], src = DATA.all.concat(DATA.allEtfs).find((r) => r.sym === row0[0]);
  ok('V20', src && Number(row0[iP]) === src.price, `price is the raw stored number (${row0[iP]} vs ${src && src.price})`);
  ok('V20', comments.length === 2 && comments[0][0].includes(DATA.date) && /not investment advice/i.test(comments[1][0]), 'comment lines carry the date and the disclaimer');
  ok('V20', errors.length === 0, 'no page error on the universe CSV'); await ctx.close();
  const t = await open('today.html');
  await t.page.waitForSelector('#rows .row');
  await t.page.click('#csv').catch(() => {});
  const tt = parse((await t.page.evaluate(() => window.__ftLastCsv || '')).replace(/^\ufeff/, '')).filter((l) => !/^# /.test(l[0]));
  ok('V20', tt.slice(1).map((l) => l[1]).join() === DATA.stocks.rows.map((r) => r.sym).join() && t.errors.length === 0, `Today CSV = the stored Top 10 in order (${tt.slice(1).map((l) => l[1])})`);
  await t.ctx.close();
}

/* V21 — watchlist */
{
  const first = await open('value.html?sym=MSFT'), ctx = first.ctx;
  await first.page.waitForSelector('.top [data-watch]', { timeout: 8000 }).catch(() => {});
  await first.page.click('.top [data-watch]').catch(() => {});
  ok('V21', (await first.page.$eval('.top [data-watch]', (b) => b.getAttribute('aria-pressed')).catch(() => '')) === 'true', 'star on the ticker page');
  await first.page.reload({ waitUntil: 'networkidle0' });
  ok('V21', (await first.page.$eval('.top [data-watch]', (b) => b.getAttribute('aria-pressed')).catch(() => '')) === 'true', 'still starred after a reload');
  const u = await open('value.html', { ctx });
  await u.page.waitForSelector('#fkind'); await u.page.select('#fkind', 'watch');
  const vis = await u.page.$$eval('#universe tbody tr:not([hidden])', (t) => t.map((r) => r.getAttribute('data-sym')));
  ok('V21', vis.join() === 'MSFT' && /^1 of /.test(await text(u.page, '#universe .count')), `Watchlist filter shows the starred row (${vis})`);
  await u.page.select('#fkind', ''); await u.page.click('#universe tr[data-sym="AAPL"] [data-watch]').catch(() => {}); await u.page.select('#fkind', 'watch');
  const vis2 = await u.page.$$eval('#universe tbody tr:not([hidden])', (t) => t.map((r) => r.getAttribute('data-sym')).sort());
  ok('V21', vis2.join() === 'AAPL,MSFT', `starring in the table updates the filter (${vis2})`);
  await u.page.select('#fkind', ''); await u.page.click('#universe tr[data-sym="XLK"] [data-watch]').catch(() => {});
  // V25: the previous stored list is planted — MSFT ranked 5 there, so its row says where it was
  const PREV = '2026-12-01', wroutes = [[/data\/fin\/index\.json/, { dates: [PREV, DATA.date] }],
    [new RegExp('top10/' + PREV + '-stocks\\.json'), { date: PREV, kind: 'stocks', ranked: [{ sym: 'MSFT', rank: 5, score: 60 }], rows: [], notRanked: [] }], [new RegExp('top10/' + PREV + '-etfs\\.json'), null]];
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const td = await open('today.html', { ctx, width, theme, routes: wroutes });
    await td.page.waitForSelector('#watch [data-watch-move]', { timeout: 8000 }).catch(() => {});
    const mv = await text(td.page, '#watch li[data-watch-row="MSFT"] [data-watch-move]'), rkNow = (DATA.stocks.ranked || []).find((x) => x.sym === 'MSFT');
    ok('V25', mv === (rkNow ? (rkNow.rank < 5 ? '▲ ' + (5 - rkNow.rank) : rkNow.rank > 5 ? '▼ ' + (rkNow.rank - 5) : 'same') + ' since 1 Dec' : 'was 5 on 1 Dec'), `${width} ${theme}: MSFT move against the previous stored list (${mv})`);
    ok('V25', (await text(td.page, '#watch li[data-watch-row="XLK"] [data-watch-move]')) === '', `${width} ${theme}: no previous ETF list → no move, no error (${td.errors.slice(0, 1)})`);
    const geo = await td.page.$$eval('#watch li', (l) => l.map((x) => { const d = x.querySelector('[data-watch-detail]'), k = x.querySelector('[data-watch-rank]'); return d && k ? Math.round(k.getBoundingClientRect().height) + ':' + Math.round(parseFloat(getComputedStyle(k).lineHeight) || 18) : 'missing'; }));
    ok('V25', geo.length === 3 && geo.every((g) => g !== 'missing' && +g.split(':')[0] <= +g.split(':')[1] + 2), `${width} ${theme}: each watch row has a one-line rank and a detail line (${geo.join(' ')})`);
    await td.page.close();
  }
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const td = await open('today.html', { ctx, width, theme });
    await td.page.waitForSelector('#watch li', { timeout: 8000 }).catch(() => {});
    const w = await td.page.$$eval('#watch li', (l) => l.map((x) => x.getAttribute('data-watch-row') + '|' + x.textContent.replace(/\s+/g, ' ').trim()));
    const msft = DATA.all.find((r) => r.sym === 'MSFT'), rk = (DATA.stocks.ranked || []).find((x) => x.sym === 'MSFT');
    const xlk = DATA.allEtfs.find((r) => r.sym === 'XLK');
    ok('V21', w.some((x) => x.startsWith('XLK|') && x.includes('holdings ' + xlk.vp.toFixed(2) + ' × price')), `${width} ${theme}: an ETF shows its look-through value, not a placement (${w.find((x) => x.startsWith('XLK|'))})`);
    ok('V21', w.length === 3 && w.some((x) => x.startsWith('MSFT|') && x.includes(msft.label) && x.includes(rk ? 'rank ' + rk.rank : 'not ranked')), `${width} ${theme}: Today lists the watchlist with the stored placement (${w.join(' ; ')})`);
    laws10(`today watch ${width} ${theme}`, await layout(td.page), td.errors);
    if (SHOTS) { await td.page.$eval('#watchp', (e) => e.scrollIntoView()); await td.page.screenshot({ path: `${SHOTS}/today-watch-${width}-${theme}.png` }); }
    await td.page.close();
  }
  await ctx.close();
  const nb = await open('value.html?sym=MSFT', { noStorage: true });
  await nb.page.waitForSelector('.top [data-watch]', { timeout: 8000 }).catch(() => {});
  await nb.page.click('.top [data-watch]').catch(() => {});
  ok('V21', (await nb.page.$eval('.top [data-watch]', (b) => b.getAttribute('aria-pressed')).catch(() => '')) === 'true' && nb.errors.length === 0, `storage blocked: the star works for the visit, no error (${nb.errors.slice(0, 1)})`);
  await nb.ctx.close();
}

/* V26 — Compare (v3.128.0): 2-4 tickers side by side, every cell the stored value, URL state, CSV, entry points */
{
  const parse = (t) => { const out = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += c; } return out; };
  const R = (s) => DATA.all.concat(DATA.allEtfs).find((r) => r.sym === s), M = R('MSFT'), A = R('AAPL'), X = R('XLK');
  const cellOf = (page, m, s) => page.$eval(`#cmp tr[data-m="${m}"] td[data-col="${s}"]`, (e) => e.textContent.trim()).catch(() => '');
  for (const width of [1440, 390]) for (const theme of ['dark', 'light']) {
    const { page, errors, ctx } = await open('compare.html?s=MSFT,AAPL,XLK', { width, theme });
    await page.waitForSelector('#cmp td', { timeout: 8000 }).catch(() => {});
    const cols = await page.$$eval('#cmp thead th[data-col]', (t) => t.map((x) => x.getAttribute('data-col')));
    ok('V26', cols.join() === 'MSFT,AAPL,XLK', `${width} ${theme}: three columns in URL order (${cols})`);
    const pr = await page.$eval('#cmp tbody tr', (e) => e.parentNode.querySelector('tr[data-m^="Price, close"] td[data-col="MSFT"]').textContent).catch(() => '');
    ok('V26', pr === M.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), `${width} ${theme}: MSFT price = stored (${pr})`);
    ok('V26', (await cellOf(page, 'Gap in σ of the price', 'AAPL')) === (A.gapSigma >= 0 ? '+' : '−') + Math.abs(A.gapSigma).toFixed(1) + ' σ' && (await cellOf(page, 'F-score', 'MSFT')) === M.f + ' of 9', `${width} ${theme}: gap and F-score = stored`);
    const dcf = M.models.find((m) => m.id === 'dcf');
    ok('V26', (await cellOf(page, 'DCF base', 'MSFT')) === dcf.base.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) && (await cellOf(page, 'Holdings covered by weight', 'XLK')) === Math.round(X.coverage * 100) + ' %', `${width} ${theme}: model base and ETF coverage = stored`);
    const ratios = await page.$$eval('#ratio [data-ratio-row]', (l) => l.map((x) => x.getAttribute('data-ratio-row') + ':' + (x.querySelector('[data-ratio]') || { getAttribute: () => '' }).getAttribute('data-ratio')));
    ok('V26', ratios.join() === [M, A, X].map((r) => r.sym + ':' + r.vp.toFixed(3)).join(), `${width} ${theme}: ratio ticks = base ÷ price (${ratios})`);
    const order = await page.$$eval('#ratio [data-ratio-row]', (l) => l.map((x) => { const b = x.querySelector('.base'), p = x.querySelector('.px'); return b && p ? (parseFloat(b.style.left) < parseFloat(p.style.left) ? 'L' : 'R') : '?'; }));
    ok('V26', order.join('') === [M, A, X].map((r) => (r.vp < 1 ? 'L' : 'R')).join(''), `${width} ${theme}: a base under the price sits left of the price dot (${order.join('')})`);
    ok('V26', /^holdings file of /.test(await cellOf(page, 'Statements', 'XLK')), `${width} ${theme}: an ETF row names its holdings file, not statements (${await cellOf(page, 'Statements', 'XLK')})`);
    const fit = await page.$eval('#side .cmpwrap', (w) => w.scrollWidth - w.clientWidth).catch(() => 999);
    ok('V26', fit <= 1, `${width} ${theme}: three tickers fit the panel, no sideways scroll inside it (${fit} px over)`);
    const split = await page.$$eval('#cmp td', (tds) => { const bad = []; for (const td of tds) { const t = td.firstChild; if (!t || t.nodeType !== 3) continue; const re = /\S+/g; let m; while ((m = re.exec(t.data))) { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))); if (lines.size > 1) bad.push(m[0]); } } return bad; });
    ok('V26', split.length === 0, `${width} ${theme}: no word broken across lines (${split.slice(0, 4)})`);
    const fonts = await page.$$eval('#cmp td.w', (tds) => [...new Set(tds.map((td) => getComputedStyle(td).fontFamily === getComputedStyle(document.body).fontFamily ? 'sans' : 'mono:' + td.parentNode.getAttribute('data-m')))]);   // v3.129.0: words read in the text face at every width, numbers stay mono
    ok('V26', fonts.join() === 'sans' && (await page.$$eval('#cmp td.num:not(.w)', (tds) => tds.every((td) => getComputedStyle(td).fontFamily !== getComputedStyle(document.body).fontFamily))), `${width} ${theme}: word cells in the text face, number cells mono (${fonts.slice(0, 3)})`);
    laws10(`compare ${width} ${theme}`, await layout(page), errors);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/compare-${width}-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  { const { page, errors, ctx } = await open('compare.html?s=MSFT');
    await page.waitForSelector('#add', { timeout: 8000 }).catch(() => {});
    const typeAdd = async (v) => { await page.type('#add', v).catch(() => {}); await page.click('#addbtn').catch(() => {}); };
    await typeAdd('nvda'); await typeAdd('ZZZZ');
    const msg = await text(page, '#msg');
    ok('V26', new URL(page.url()).searchParams.get('s') === 'MSFT,NVDA' && /ZZZZ is not in the stored universe/.test(msg), `add by typing updates the URL, an unknown ticker is refused in words (${page.url()} · ${msg})`);
    for (const s of ['AAPL', 'XLK']) await typeAdd(s);
    await page.$eval('#add', (e) => { e.value = 'GOOGL'; e.form.requestSubmit(); }).catch(() => {});
    ok('V26', (await page.$$('#cmp thead th[data-col]')).length === 4 && /Four at most/.test(await text(page, '#msg')), `a fifth is refused (${await text(page, '#msg')})`);
    await page.click('#chips [data-chip="NVDA"] button').catch(() => {});
    ok('V26', new URL(page.url()).searchParams.get('s') === 'MSFT,AAPL,XLK' && (await page.$('#cmp th[data-col="NVDA"]')) === null, 'remove drops the column and the URL entry');
    await page.click('#csv').catch(() => {});
    const L = parse((await page.evaluate(() => window.__ftLastCsv || '')).replace(/^﻿/, '')), com = L.filter((l) => /^# /.test(l[0])), body = L.filter((l) => !/^# /.test(l[0]));
    const head = body[0] || [], dcfRow = body.find((l) => l[0] === 'DCF base') || [];
    ok('V26', head.join() === 'measure,MSFT,AAPL,XLK' && Number(dcfRow[1]) === M.models.find((m) => m.id === 'dcf').base && com.length === 2 && /not investment advice/i.test(com[1][0]), `CSV: one column per ticker, raw stored numbers, disclaimer (${head} · ${dcfRow.slice(0, 2)})`);
    ok('V26', errors.length === 0, `no page error while adding and removing (${errors.slice(0, 1)})`); await ctx.close(); }
  { const { page, errors, ctx } = await open('compare.html');
    ok('V26', /Add two to four tickers/.test(await text(page, '#msg')) && await page.$eval('#side', (e) => e.hidden).catch(() => false) && errors.length === 0, 'no tickers: guidance, no table, no error'); await ctx.close(); }
  { const { page, ctx } = await open('value.html?sym=MSFT');
    await page.waitForSelector('.top [data-compare]', { timeout: 8000 }).catch(() => {});
    ok('V26', (await page.$eval('.top [data-compare]', (a) => a.getAttribute('href')).catch(() => '')) === 'compare.html?s=MSFT', 'the ticker page links to Compare with its ticker');
    await page.click('.top [data-watch]').catch(() => {});
    const v2 = await open('value.html?sym=AAPL', { ctx }); await v2.page.waitForSelector('.top [data-watch]', { timeout: 8000 }).catch(() => {}); await v2.page.click('.top [data-watch]').catch(() => {});
    const td = await open('today.html', { ctx }); await td.page.waitForSelector('[data-watch-compare]', { timeout: 8000 }).catch(() => {});
    ok('V26', (await td.page.$eval('[data-watch-compare]', (a) => a.getAttribute('href')).catch(() => '')) === 'compare.html?s=MSFT,AAPL', 'the Today watchlist links to Compare with the starred tickers');
    const cp = await open('compare.html', { ctx }); await cp.page.waitForSelector('#fromwatch:not([hidden])', { timeout: 8000 }).catch(() => {}); await cp.page.click('#fromwatch').catch(() => {});
    ok('V26', new URL(cp.page.url()).searchParams.get('s') === 'MSFT,AAPL', 'Use the watchlist fills the comparison');
    await ctx.close(); }
}

await browser.close(); server.close();
if (fails.length) { console.log(`FIN VALUE: FAIL (${fails.length} of ${pass + fails.length})`); fails.slice(0, 30).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`FIN VALUE: OK (${pass} checks: stock, bank, ETF, unknown, universe, statements, Today links + picker, method, 390/1440 x dark/light)`);
