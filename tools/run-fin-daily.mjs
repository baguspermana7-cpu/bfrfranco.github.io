#!/usr/bin/env node
/**
 * run-fin-daily.mjs — the nightly Top 10 job (PRD-FIN-FAIR-VALUE §6, §7). No key, no login, no Cloudflare.
 *
 * Universe  S&P 500 constituents = the SPY holdings file of its issuer (membership has a source and a date)
 *           ETFs = the issuer's equity funds listed in ETFS below
 * Data      prices and statements from Yahoo's public endpoints; the 10-year yield from ^TNX
 * Math      fin-fairvalue.js (fair value, implied expectations, ETF look-through, rank) and fin-engine.js
 *           (the seven-factor screening score, unchanged)
 * Output    data/fin/top10/<date>-stocks.json and -etfs.json  (written once, never overwritten)
 *           data/fin/latest.json   (both lists, context, measured record, every valued ticker for the screener)
 *
 * Run by .github/workflows/fin-daily.yml after the US close; also runs on any machine: node tools/run-fin-daily.mjs
 * Options: --limit N (first N constituents, for a quick run)  --out DIR  --dry (print, write nothing)
 * Exit 1 when no list could be made; a stored "no list" record says why.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FV = require(resolve(ROOT, 'fin-fairvalue.js'));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? (process.argv[i + 1] || true) : d; };
const LIMIT = Number(arg('--limit', 0)) || 0, OUT = resolve(ROOT, String(arg('--out', 'data/fin'))), DRY = process.argv.includes('--dry');
const log = (m) => process.stderr.write(m + '\n');
// Yahoo answers 429 to a long browser-like User-Agent from a script and 200 to this short one (measured 2026-12-05).
const UA = { 'User-Agent': 'Mozilla/5.0', Accept: '*/*' };

const HOLDINGS = (etf) => `https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${etf.toLowerCase()}.xlsx`;
const ETFS = ['SPY', 'DIA', 'MDY', 'XLK', 'XLF', 'XLV', 'XLE', 'XLI', 'XLY', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC', 'SPYG', 'SPYV', 'SPYD', 'SDY'];
// Statement lines kept per ticker for the stock page (data/fin/st/<SYM>.json)
const TTM_FLOWS = ['TotalRevenue', 'OperatingRevenue', 'GrossProfit', 'EBIT', 'NetIncome', 'OperatingCashFlow', 'CapitalExpenditure', 'FreeCashFlow', 'CashDividendsPaid',
  'InterestExpense', 'TaxProvision', 'PretaxIncome', 'ReconciledDepreciation', 'DepreciationAndAmortization'];
const TTM_BAL = ['StockholdersEquity', 'TotalDebt', 'LongTermDebt', 'CashAndCashEquivalents', 'TotalAssets', 'OrdinarySharesNumber'];
const ST_KEEP = ['TotalRevenue', 'GrossProfit', 'EBIT', 'NetIncome', 'OperatingCashFlow', 'CapitalExpenditure', 'FreeCashFlow', 'CashDividendsPaid', 'StockholdersEquity', 'TotalDebt',
  'CashAndCashEquivalents', 'TotalAssets', 'OrdinarySharesNumber'];
const ITEMS = ['TotalRevenue', 'OperatingRevenue', 'EBIT', 'EBITDA', 'NetIncome', 'FreeCashFlow', 'OperatingCashFlow', 'CapitalExpenditure', 'StockholdersEquity', 'TotalDebt', 'LongTermDebt',
  'CashAndCashEquivalents', 'TotalAssets', 'TotalLiabilitiesNetMinorityInterest', 'CurrentAssets', 'CurrentLiabilities', 'CashDividendsPaid', 'OrdinarySharesNumber',
  'InterestExpense', 'TaxProvision', 'PretaxIncome', 'GrossProfit', 'TotalDeposits', 'NetInterestIncome',
  // Beneish M inputs (v3.123.0)
  'AccountsReceivable', 'NetPPE', 'ReconciledDepreciation', 'DepreciationAndAmortization', 'SellingGeneralAndAdministration', 'NetIncomeContinuousOperations'];

function loadFinEngine() {
  const win = {}; win.window = win; win.CustomEvent = function () {}; win.dispatchEvent = function () {}; win.addEventListener = function () {}; win.console = console;
  vm.runInContext(readFileSync(resolve(ROOT, 'fin-engine.js'), 'utf8'), vm.createContext(win), { filename: 'fin-engine.js' });
  return win.FINEngine;
}
const FIN = loadFinEngine();

async function get(url, as) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000), redirect: 'follow' });
      if (r.status === 429 || r.status >= 500) { await new Promise((res) => setTimeout(res, 2500 * (attempt + 1))); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return as === 'buffer' ? Buffer.from(await r.arrayBuffer()) : await r.json();
    } catch (e) { if (attempt === 2) throw e; await new Promise((res) => setTimeout(res, 1500)); }
  }
  throw new Error('HTTP 429 after 3 tries');
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: String(e.message || e) }; } } }));
  return out;
}

/* ── xlsx: a zip of XML; read the two parts needed, no dependency ── */
function unzip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const files = {}; let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl), start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + size);
    files[name] = () => (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');
    p += 46 + nl + el + cl;
  }
  return files;
}
const xml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
function sheetRows(buf) {
  const z = unzip(buf), shared = [];
  if (z['xl/sharedStrings.xml']) for (const m of z['xl/sharedStrings.xml']().matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(xml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const name = Object.keys(z).find((k) => /^xl\/worksheets\/sheet1\.xml$/.test(k)) || Object.keys(z).find((k) => /^xl\/worksheets\//.test(k));
  const rows = [];
  for (const r of z[name]().matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = {};
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = (/r="([A-Z]+)\d+"/.exec(c[1]) || [])[1], type = (/t="(\w+)"/.exec(c[1]) || [])[1], body = c[2] || '';
      const v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1], inline = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('');
      if (col) row[col] = type === 's' ? shared[Number(v)] : type === 'inlineStr' ? xml(inline) : v != null ? xml(v) : '';
    }
    rows.push(row);
  }
  return rows;
}
async function holdings(etf) {
  const rows = sheetRows(await get(HOLDINGS(etf), 'buffer'));
  const hi = rows.findIndex((r) => Object.values(r).some((v) => /^ticker$/i.test(String(v).trim())));
  if (hi < 0) throw new Error('holdings file of ' + etf + ' has no Ticker column');
  const col = (re) => Object.keys(rows[hi]).find((k) => re.test(String(rows[hi][k]).trim()));
  const cT = col(/^ticker$/i), cW = col(/^weight$/i), cN = col(/^name$/i), cS = col(/^sector$/i);
  const asOf = rows.slice(0, hi).map((r) => Object.values(r).join(' ')).join(' ').match(/As of\s+([0-9A-Za-z\-\/ ,]+)/i);
  const list = [];
  for (const r of rows.slice(hi + 1)) {
    const sym = String(r[cT] || '').trim().toUpperCase(), w = Number(r[cW]);
    if (!/^[A-Z][A-Z.\-]{0,6}$/.test(sym) || !(w > 0)) continue;      // cash, futures and footer rows have no ticker of this form
    list.push({ sym, name: String(r[cN] || '').trim(), weight: w, sector: cS ? String(r[cS] || '').trim() : '' });
  }
  const sum = list.reduce((s, h) => s + h.weight, 0);
  if (list.length < 20 || sum < 80 || sum > 101) throw new Error(`holdings of ${etf} look wrong: ${list.length} rows, weights sum ${sum.toFixed(1)}`);
  return { etf, asOf: asOf ? asOf[1].trim() : null, list };
}

/* ── Yahoo ── */
const ysym = (s) => s.replace(/\./g, '-');
async function chart(sym) {
  const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym(sym))}?range=2y&interval=1d`);
  const r = j.chart && j.chart.result && j.chart.result[0]; if (!r || !r.timestamp) throw new Error('no price series');
  const q = r.indicators.quote[0], out = [];
  for (let i = 0; i < r.timestamp.length; i++) if (q.close[i] > 0) out.push({ t: r.timestamp[i], o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] || 0, d: new Date(r.timestamp[i] * 1000).toISOString().slice(0, 10) });
  out.name = (r.meta && (r.meta.longName || r.meta.shortName)) || null;   // the holdings file drops apostrophes ("MCDONALD S CORP")
  return out;
}
// TTM (PRD v3.125.0): the newest trailing point of each flow line and the newest quarter-end of each balance line, kept
// only when it carries the same date as net income / equity, so one record never mixes two periods.
function newestTtm(trail, quart) {
  const pick = (set, keys, anchor) => {
    const top = (k) => set[k] && set[k].length ? set[k][set[k].length - 1] : null, a = top(anchor) || keys.map(top).find(Boolean);
    if (!a) return { asOf: null, v: {} };
    return { asOf: a.asOf, v: Object.fromEntries(keys.map((k) => [k, top(k)]).filter(([, p]) => p && p.asOf === a.asOf).map(([k, p]) => [k, p.v])) };
  };
  const f = pick(trail, TTM_FLOWS, 'NetIncome'), b = pick(quart, TTM_BAL, 'StockholdersEquity');
  return (f.asOf || b.asOf) ? { asOf: f.asOf, flows: f.v, balanceAsOf: b.asOf, balance: b.v } : null;
}
async function statements(sym) {
  const now = Math.floor(Date.now() / 1000), types = [...ITEMS.map((k) => 'annual' + k), ...TTM_FLOWS.map((k) => 'trailing' + k), ...TTM_BAL.map((k) => 'quarterly' + k)].join(',');
  const j = await get(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(ysym(sym))}?type=${types}&period1=${now - 6 * 365 * 86400}&period2=${now}`);
  const annual = {}, trail = {}, quart = {};
  for (const r of (j.timeseries && j.timeseries.result) || []) {
    const type = r.meta && r.meta.type && r.meta.type[0]; if (!type || !r[type]) continue;
    const pts = r[type].filter((p) => p && p.reportedValue && Number.isFinite(p.reportedValue.raw)).map((p) => ({ asOf: p.asOfDate, v: p.reportedValue.raw }));
    if (!pts.length) continue;
    const m = /^(annual|trailing|quarterly)(.+)$/.exec(type); if (!m) continue;
    ({ annual, trailing: trail, quarterly: quart })[m[1]][m[2]] = pts;
  }
  const filled = FV.models.statements.fillFeedGaps(annual);   // the feed dropped TotalRevenue and EBITDA on 8 Dec 2026
  if (!filled.TotalRevenue || !filled.TotalRevenue.length) throw new Error('no statements');
  return { sym, currency: 'USD', annual: filled, ttm: newestTtm(trail, quart) };
}

const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const round = (v, n) => (Number.isFinite(v) ? Number(v.toFixed(n)) : null);
// Volatility by estimator for the ticker page (PRD v3.124.0); the ranked sigma stays the 1-year close-to-close value.
function volDetail(closes) {
  const g = FV.models.vol.garch(closes), rg = FV.models.vol.regime(closes);
  return { hist252: round(FV.models.vol.hist(closes, 252), 4), hist60: round(FV.models.vol.hist(closes, 60), 4), ewma: round(FV.models.vol.ewma(closes), 4),
    garch: g.fit ? { n: g.n, omega: Number(g.omega.toPrecision(4)), alpha: round(g.alpha, 4), beta: round(g.beta, 4), persistence: round(g.persistence, 4), halfLife: round(g.halfLife, 1),
      longRun: round(g.longRun, 4), current: round(g.current, 4), f21: round(g.forecast[21], 4), f63: round(g.forecast[63], 4), f252: round(g.forecast[252], 4) } : { n: g.n, reason: g.reason },
    regime: { now: round(rg.now, 4), median: round(rg.median, 4), ratio: round(rg.ratio, 3), word: rg.word } };
}

async function main() {
  const started = Date.now();
  const spy = await holdings('SPY');
  // The SPY file carries no sector; the eleven sector funds of the same issuer do, by membership.
  const SECTOR = { XLK: 'Information Technology', XLF: 'Financials', XLV: 'Health Care', XLE: 'Energy', XLI: 'Industrials', XLY: 'Consumer Discretionary', XLP: 'Consumer Staples',
    XLU: 'Utilities', XLB: 'Materials', XLRE: 'Real Estate', XLC: 'Communication Services' };
  const funds = ETFS.filter((e) => e !== 'SPY'), fundHold = {};
  (await pool(funds, 3, (e) => holdings(e))).forEach((h, i) => { fundHold[funds[i]] = h; });
  const sectorOf = {};
  for (const e of Object.keys(SECTOR)) if (fundHold[e] && fundHold[e].list) for (const h of fundHold[e].list) sectorOf[h.sym] = SECTOR[e];
  let universe = spy.list.map((h) => ({ ...h, sector: sectorOf[h.sym] || null })); if (LIMIT) universe = universe.slice(0, LIMIT);
  log(`sector known for ${universe.filter((h) => h.sector).length} of ${universe.length}`);
  log(`universe: ${universe.length} constituents from the SPY holdings file (${spy.asOf || 'date not stated'})`);
  const spyC = await chart('SPY'), tnx = await chart('^TNX');
  const date = spyC[spyC.length - 1].d, rf = tnx[tnx.length - 1].c / 100, erp = FV.data.erp.US, spyCloses = spyC.map((c) => c.c);
  log(`close of ${date}, 10-year yield ${(rf * 100).toFixed(2)} %`);

  const fails = [];
  const data = await pool(universe, 6, async (h) => ({ h, candles: await chart(h.sym), st: await statements(h.sym) }));
  const rows = [], fair = {}, priceBy = {}, stmts = {};
  /* peer pass: each name's sector multiples over the other names of this run (PRD-FIN-FAIR-VALUE v3.122.0) */
  const peerSet = FV.models.peers.multiples(data.map((d, i) => {
    if (!d || d.error) return null;
    const L = FV.models.statements.normalise(d.st).latest, h = universe[i];
    return { sym: h.sym, sector: h.sector || null, price: d.candles[d.candles.length - 1].c, eps: L.eps, bvps: L.bvps, ebit: L.ebit, shares: L.shares, debt: L.debt, cash: L.cash };
  }).filter(Boolean));
  log(`peer set for ${Object.values(peerSet).filter(Boolean).length} of ${universe.length}`);
  data.forEach((d, i) => {
    const h = universe[i];
    if (!d || d.error) { fails.push({ sym: h.sym, why: (d && d.error) || 'no data' }); return; }
    const closes = d.candles.map((c) => c.c), price = closes[closes.length - 1], st = FV.models.statements.normalise(d.st), L = st.latest;
    stmts[h.sym] = { sym: h.sym, currency: 'USD', source: 'Yahoo fundamentals-timeseries: annual, trailing twelve months, latest quarter-end', annual: Object.fromEntries(ST_KEEP.filter((k) => d.st.annual[k]).map((k) => [k, d.st.annual[k]])),
      ttm: d.st.ttm || null, ttmLines: st.ttmLines, basis: st.basis };
    priceBy[h.sym] = Object.fromEntries(d.candles.map((c) => [c.d, c.c]));
    const sigma = FV.models.vol.hist(closes, 252), beta = FV.models.vol.beta(closes, spyCloses);
    const ageMonths = st.asOf ? (Date.parse(date) - Date.parse(st.asOf)) / (30.44 * 86400000) : 99;
    const peers = peerSet[h.sym] || undefined;
    const fv = FV.models.fairValue.run(st, { price, sigma, beta: beta == null ? 1 : beta, rf, erp, statementAgeMonths: ageMonths, peers });
    const F = FV.models.quality.piotroski(st), BM = FV.models.quality.beneish(st), mcap = L.shares > 0 ? price * L.shares : null;
    const ebitda = L.ebitda;   // TTM EBIT + TTM D&A when both are newer, else the fiscal year's (PRD v3.125.0)
    const last20 = d.candles.slice(-20), prev = closes[closes.length - 2], m1 = closes[closes.length - 22];
    const screen = FIN.models.score.stock({
      pe: L.eps > 0 ? price / L.eps : null, pb: L.bvps > 0 ? price / L.bvps : null, evEbitda: (ebitda > 0 && mcap) ? (mcap + (L.debt || 0) - (L.cash || 0)) / ebitda : null,
      roe: L.roe, netMargin: (L.revenue > 0 && Number.isFinite(L.netIncome)) ? L.netIncome / L.revenue : null, debtEquity: (L.equity > 0 && Number.isFinite(L.debt)) ? L.debt / L.equity : null,
      chgPct: prev > 0 ? (price / prev - 1) * 100 : null, chg1m: m1 > 0 ? (price / m1 - 1) * 100 : null, divYield: L.dps > 0 ? L.dps / price : 0, mcap, vol: med(last20.map((c) => c.v)),
      technical: FIN.models.technical.analyze(d.candles).gauge.score }, { preset: 'balanced', market: 'US' });
    const f = fv.range ? { vp: fv.vp, vpLow: fv.vpLow, vpHigh: fv.vpHigh, gapSigma: fv.gapSigma, dispersion: fv.dispersion, impliedGap: fv.implied.gap, fittedModels: fv.fittedModels, confidence: fv.confidence.total,
      dd: fv.credit ? fv.credit.dd : null, bank: st.class === 'bank' || st.class === 'insurer_fin', f: F.of >= 7 ? F.score : null, fOf: F.of, m: BM.m, class: st.class, label: fv.label } : { status: fv.label };
    if (fv.range) fair[h.sym] = { vp: fv.vp, vpLow: fv.vpLow, vpHigh: fv.vpHigh, impliedGap: fv.implied.gap };
    rows.push({ sym: h.sym, name: d.candles.name || h.name, sector: h.sector || null, kind: 'stock', screening: screen.score, price, mcap, dollarVol: med(last20.map((c) => c.v * c.c)), priceDays: closes.length,
      statementAgeMonths: ageMonths, fiscalYears: st.fiscalYears, statementDate: st.asOf, statementBasis: st.basis, fiscalYearEnd: st.fiscalYearEnd, fair: f,
      detail: fv.range ? { low: round(fv.range.low, 2), base: round(fv.range.base, 2), high: round(fv.range.high, 2), sigma: round(sigma, 4), vol: volDetail(closes), beta: round(beta, 2), ke: round(fv.cost.ke, 4),
        impliedGrowth: round(fv.implied.growth, 4), actualGrowth: round(fv.implied.actualGrowth, 4), words: fv.implied.words, uncertainty: fv.uncertainty,
        models: fv.models.map((m) => ({ id: m.id, fit: m.fit, w: round(m.weight, 3), low: round(m.low, 2), base: round(m.base, 2), high: round(m.high, 2), reason: m.reason })),
        peers: peers ? { sector: peers.sector, used: ((fv.models.find((m) => m.id === 'multiples') || {}).inputs || {}).used || [], own: { pe: L.eps > 0 ? round(price / L.eps, 2) : null, pb: L.bvps > 0 ? round(price / L.bvps, 2) : null,
          evEbit: (L.ebit > 0 && L.shares > 0) ? round((price * L.shares + (L.debt || 0) - (L.cash || 0)) / L.ebit, 2) : null },
          multiples: Object.fromEntries(Object.entries(peers.multiples).map(([k, q]) => [k, { n: q.n, q1: round(q.q1, 2), med: round(q.med, 2), q3: round(q.q3, 2) }])) } : null,
        beneish: { m: round(BM.m, 3), flag: BM.flag, parts: BM.parts ? Object.fromEntries(Object.entries(BM.parts).map(([k, x]) => [k, round(x, 4)])) : null, missing: BM.missing } } : null });
  });
  log(`valued ${Object.keys(fair).length} of ${universe.length}; ${fails.length} without data`);
  if (fails.length) log('first reasons: ' + fails.slice(0, 3).map((f) => f.sym + ' ' + f.why).join(' | '));
  if (rows.length < Math.min(50, universe.length * 0.5)) throw new Error(`only ${rows.length} of ${universe.length} tickers returned data`);

  /* ETFs: look-through of the issuer's holdings */
  const etfRows = [];
  const etfData = await pool(ETFS, 3, async (e) => { const hold = e === 'SPY' ? spy : fundHold[e]; if (!hold || hold.error) throw new Error((hold && hold.error) || 'no holdings file'); return { e, hold, candles: e === 'SPY' ? spyC : await chart(e) }; });
  etfData.forEach((d, i) => {
    const e = ETFS[i];
    if (!d || d.error) { fails.push({ sym: e, why: (d && d.error) || 'no data' }); return; }
    const closes = d.candles.map((c) => c.c), price = closes[closes.length - 1], sigma = FV.models.vol.hist(closes, 252), lt = FV.models.etf.lookThrough(d.hold.list, fair);
    priceBy[e] = Object.fromEntries(d.candles.map((c) => [c.d, c.c]));
    const prev = closes[closes.length - 2], m1 = closes[closes.length - 22];
    const screen = FIN.models.score.stock({ chgPct: prev > 0 ? (price / prev - 1) * 100 : null, chg1m: m1 > 0 ? (price / m1 - 1) * 100 : null, vol: med(d.candles.slice(-20).map((c) => c.v)),
      technical: FIN.models.technical.analyze(d.candles).gauge.score }, { preset: 'balanced', market: 'US' });
    etfRows.push({ sym: e, name: SECTOR[e] ? SECTOR[e] + ' sector fund' : e, kind: 'etf', screening: screen.score, price, statementDate: d.hold.asOf,
      fair: lt.status === 'valued' ? { vp: lt.vp, vpLow: lt.vpLow, vpHigh: lt.vpHigh, gapSigma: sigma > 0 ? Math.log(lt.vp) / sigma : null, dispersion: 1 - lt.coverage, impliedGap: lt.impliedGap, coverage: lt.coverage,
        confidence: lt.coverage, class: 'equity ETF', label: null } : { status: lt.status, coverage: lt.coverage },
      detail: { holdings: d.hold.list.length, coverage: round(lt.coverage, 3), shareFarAbove: round(lt.shareFarAbove, 3), sigma: round(sigma, 4), vol: volDetail(closes),
        top: d.hold.list.slice().sort((a, b) => b.weight - a.weight).slice(0, 25).map((h) => ({ sym: h.sym, name: h.name, weight: round(h.weight, 3) })) } });
  });

  /* rank against the last stored list */
  const dir = resolve(OUT, 'top10'), stored = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}-(stocks|etfs)\.json$/.test(f)).sort() : [];
  const lastOf = (kind) => { const f = stored.filter((n) => n.endsWith(`-${kind}.json`) && n.slice(0, 10) < date).pop(); return f ? JSON.parse(readFileSync(resolve(dir, f), 'utf8')) : null; };
  const prevS = lastOf('stocks'), prevE = lastOf('etfs');
  const meta = { rf: round(rf, 4), erp, source: 'Yahoo public price and statement endpoints; SPY holdings file of its issuer', generatedAt: new Date().toISOString() };
  const stocks = { ...FV.models.daily.rank(rows, { date, kind: 'stock', previous: prevS && prevS.rows ? prevS.rows.map((r) => ({ sym: r.sym, rank: r.rank })) : undefined }), ...meta };
  const etfs = { ...FV.models.daily.rank(etfRows, { date, kind: 'etf', previous: prevE && prevE.rows ? prevE.rows.map((r) => ({ sym: r.sym, rank: r.rank })) : undefined }), ...meta };
  if (!stocks.rows.length) throw new Error('no eligible stock: ' + stocks.notRanked.slice(0, 3).map((n) => n.sym + ' ' + n.why).join('; '));

  /* measured record: every stored list, plus today's, against SPY */
  const dates = spyC.map((c) => c.d), pricesByDate = {};
  const lists = (kind, today) => FV.models.daily.recordLists(stored.filter((n) => n.endsWith(`-${kind}.json`)).map((n) => JSON.parse(readFileSync(resolve(dir, n), 'utf8'))), today);
  const allLists = { stocks: lists('stocks', stocks), etfs: lists('etfs', etfs) };
  for (const d of dates) { pricesByDate[d] = { SPY: priceBy.SPY ? priceBy.SPY[d] : null }; }
  for (const l of [...allLists.stocks, ...allLists.etfs]) for (const r of l.rows || []) if (priceBy[r.sym]) for (const d of dates) if (priceBy[r.sym][d]) pricesByDate[d][r.sym] = priceBy[r.sym][d];
  for (const d of dates) if (!pricesByDate[d].SPY) pricesByDate[d].SPY = spyC.find((c) => c.d === d).c;
  const record = { stocks: FV.models.daily.scoreboard(allLists.stocks, pricesByDate, dates, 'SPY'), etfs: FV.models.daily.scoreboard(allLists.etfs, pricesByDate, dates, 'SPY') };

  const sigmaSpy = FV.models.vol.hist(spyCloses, 252), compact = (r) => ({ sym: r.sym, name: r.name, sector: r.sector, price: round(r.price, 2), screening: r.screening, mcap: r.mcap ? Math.round(r.mcap) : null,
    vp: r.fair && Number.isFinite(r.fair.vp) ? round(r.fair.vp, 3) : null, gapSigma: r.fair ? round(r.fair.gapSigma, 2) : null, impliedGap: r.fair ? round(r.fair.impliedGap, 4) : null, class: r.fair ? r.fair.class || null : null,
    label: r.fair ? r.fair.label || r.fair.status || null : null, f: r.fair ? r.fair.f : null, dd: r.fair && Number.isFinite(r.fair.dd) ? round(r.fair.dd, 1) : null, statementDate: r.statementDate, statementBasis: r.statementBasis || null, fiscalYearEnd: r.fiscalYearEnd || null, ...r.detail });
  const latest = { date, ...meta, engine: FV.VERSION, rankVersion: stocks.rankVersion, runSeconds: Math.round((Date.now() - started) / 1000),
    universe: { stocks: universe.length, etfs: etfRows.length, valued: Object.keys(fair).length, noData: fails.length, membership: 'SPY holdings file, ' + (spy.asOf || 'date not stated') },
    context: { spy: round(spyCloses[spyCloses.length - 1], 2), spyChgPct: round((spyCloses[spyCloses.length - 1] / spyCloses[spyCloses.length - 2] - 1) * 100, 2), spySigma: round(sigmaSpy, 4), rf: round(rf, 4) },
    stocks, etfs, record, all: rows.map(compact), allEtfs: etfRows.map(compact), noData: fails, disclaimer: FV.DISCLAIMER };

  const line = (l) => l.rows.map((r) => `${r.rank}. ${r.sym} ${r.score}`).join('  ');
  console.log(`FIN DAILY ${date}: stocks ${stocks.eligible} eligible of ${rows.length} → ${line(stocks)}`);
  console.log(`FIN DAILY ${date}: ETFs ${etfs.eligible} eligible of ${etfRows.length} → ${line(etfs) || 'no list'}`);
  if (DRY) return;
  mkdirSync(dir, { recursive: true });
  for (const [kind, l] of [['stocks', stocks], ['etfs', etfs]]) {
    const f = resolve(dir, `${date}-${kind}.json`);
    if (existsSync(f)) { log(`kept the stored list ${date}-${kind}.json (a stored list is never overwritten)`); continue; }
    writeFileSync(f, JSON.stringify(l, null, 1) + '\n');
  }
  // latest.json shows the STORED lists of the day, so a second run cannot show a list that differs from the record
  latest.stocks = JSON.parse(readFileSync(resolve(dir, `${date}-stocks.json`), 'utf8')); latest.etfs = JSON.parse(readFileSync(resolve(dir, `${date}-etfs.json`), 'utf8'));
  writeFileSync(resolve(OUT, 'latest.json'), JSON.stringify(latest) + '\n');
  const stDir = resolve(OUT, 'st'); mkdirSync(stDir, { recursive: true }); let stWrote = 0;
  for (const [sym, obj] of Object.entries(stmts)) {
    const f = resolve(stDir, sym.replace(/[^A-Z0-9.\-]/g, '') + '.json'), txt = JSON.stringify(obj) + '\n';
    if (existsSync(f) && readFileSync(f, 'utf8') === txt) continue;   // unchanged statements: no new file version
    writeFileSync(f, txt); stWrote++;
  }
  log(`statements files: ${stWrote} written, ${Object.keys(stmts).length - stWrote} unchanged`);
  writeFileSync(resolve(OUT, 'index.json'), JSON.stringify({ latest: date, dates: [...new Set(readdirSync(dir).map((n) => n.slice(0, 10)))].sort() }) + '\n');
  log(`wrote ${OUT}/latest.json and top10/${date}-*.json in ${latest.runSeconds} s`);
}

main().catch((e) => {
  console.log('FIN DAILY: NO LIST — ' + (e.message || e));
  if (!DRY) { try { mkdirSync(OUT, { recursive: true }); writeFileSync(resolve(OUT, 'last-failure.json'), JSON.stringify({ at: new Date().toISOString(), status: 'no list', reason: String(e.message || e) }) + '\n'); } catch (_) { /* the reason is already printed */ } }
  process.exit(1);
});
