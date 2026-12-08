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

async function open(url, { width = 1440, theme = 'dark', body = null } = {}) {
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
    const rev = await page.$$eval('#statements tr[data-line="TotalRevenue"] td.num:not(.hide-sm)', (t) => t.map((x) => x.textContent.trim()));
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

await browser.close(); server.close();
if (fails.length) { console.log(`FIN VALUE: FAIL (${fails.length} of ${pass + fails.length})`); fails.slice(0, 30).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`FIN VALUE: OK (${pass} checks: stock, bank, ETF, unknown, universe, statements, Today links + picker, method, 390/1440 x dark/light)`);
