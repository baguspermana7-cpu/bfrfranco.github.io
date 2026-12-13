/**
 * fin-fairvalue.js — FIN Fair Value 1.0.0 (PRD-FIN-FAIR-VALUE). US stocks and equity ETFs.
 *
 * Statement-based fair value as a RANGE per model, what the price implies (the model run backwards), option
 * math (Black-Scholes, implied volatility), Merton distance to default, ETF look-through, and the daily rank.
 * Pure functions, no I/O, no DOM: the same file runs in the browser, in Node (the nightly job) and in a Worker.
 *
 * Educational analysis only. Every scored output carries DISCLAIMER. Gate: tools/test-fin-fairvalue.mjs.
 * Every DATA value has a DATA.sources entry (source + asOf); defaults marked ASSUMED are design choices.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FINFairValue = api;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : null), function () {
  'use strict';

  var VERSION = '1.6.0';
  var DISCLAIMER = 'Educational analysis from published statements and prices. Not investment advice, not an offer, not a forecast. Model outputs depend on the stated assumptions.';

  var DATA = {
    erp: { US: 0.0446 },
    defaultTax: 0.21,
    terminalGrowth: { low: 0.02, base: 0.03, high: 0.04, minSpread: 0.03 },
    bands: { growthStep: 0.03, kStep: 0.01, growthMin: -0.10, growthMax: 0.25, roeStep: 0.10, overSales: 0.03 },
    years: { stage1: 5, fade: 5, residualIncome: 10, horizon: 1 },
    beta: { blumeOwn: 0.67, blumeMarket: 0.33, min: 0.4, max: 2.0 },
    costOfDebt: { maxSpread: 0.06, maxTax: 0.35 },
    classRules: { bankNiiShare: 0.5, buybackRoe: 0.6, cyclicalCv: 0.5, ddmMinPayout: 0.40 },
    fairValueFit: {
      bank: { dcf: 0, ri: 0.50, ddm: 0.25, epv: 0, multiples: 0.25 },
      insurer_fin: { dcf: 0, ri: 0.50, ddm: 0.25, epv: 0, multiples: 0.25 },
      steady: { dcf: 0.35, ri: 0.25, ddm: 0.15, epv: 0.10, multiples: 0.15 },
      cyclical: { dcf: 0.20, ri: 0.25, ddm: 0.10, epv: 0.30, multiples: 0.15 },
      loss_making: { dcf: 0.40, ri: 0.20, ddm: 0, epv: 0, multiples: 0.40 },
      capital_heavy: { dcf: 0, ri: 0.40, ddm: 0.30, epv: 0.15, multiples: 0.15 }
    },
    labels: { gapSigma: 0.5, impliedBelow: -0.05, impliedAbove: 0.05, impliedFarAbove: 0.10 },
    uncertainty: { dispersion: [0.3, 0.6, 1.0], sigma: [0.2, 0.35, 0.5] },
    credit: { longTermDebtShare: 0.5, minDistance: 2 },
    etf: { minCoverage: 0.6, farAboveGap: 0.10 },
    peers: { min: 5, max: { pe: 100, pb: 30, evEbit: 60 } },
    ttm: { band: [0.5, 2] },
    shareClass: { 'BRK.B': 1500 },
    vol: { garchMinReturns: 250, garchStarts: [0.95, 0.80], horizons: [21, 63, 252], boundary: { minParam: 0.001, maxPersistence: 0.999 }, regimeDays: 63, regime: [0.8, 1.25] },
    beneish: { c: -4.84, dsri: 0.920, gmi: 0.528, aqi: 0.404, sgi: 0.892, depi: 0.115, sgai: -0.172, tata: 4.679, lvgi: -0.327 },
    dailyScore: { rankVersion: '1.6.0', wScreening: 0.5, wIntrinsic: 0.5, part: 25, value: [0.8, 1.3], expectations: [0.10, -0.05],
      significance: [0, 1], agreement: [1.0, 0.3], sectorCap: 3, size: 10, keepRank: 15 },
    eligibility: { statementMonths: 15, fiscalYears: 3, priceDays: 250, mcap: 2e9, dollarVol: 1e7, confidence: 0.4, fittedModels: 2,
      beneishM: -1.78, piotroskiF: 4, etfAum: 5e8, maxVp: 4, maxDispersion: 1.0 },
    sources: {
      erp: { source: 'Damodaran, country risk premiums table: United States (Aa1), total equity risk premium', asOf: '2026-01-05' },
      defaultTax: { source: 'US federal statutory corporate rate, IRC §11(b); used only when the statements give no rate', asOf: '2026-12-05' },
      terminalGrowth: { source: 'ASSUMED design default: long-run nominal growth 2 / 3 / 4 %, always held below the 10-year yield and at least 3 points under the discount rate (a smaller spread makes the terminal value explode)', asOf: '2026-12-05' },
      bands: { source: 'ASSUMED design default: low and high cases move growth 3 points, the discount rate 1 point, ROE 10 % of itself; explicit cash-flow growth is held to sales growth + 3 points and, from 1.5.0, not below sales growth (Damodaran, Investment Valuation ch. 11; Koller et al., Valuation ch. 3)', asOf: '2026-12-12' },
      years: { source: 'ASSUMED design default: 5 explicit years, 5 fade years (three-stage DCF); 10 years of excess return', asOf: '2026-12-05' },
      beta: { source: 'Blume (1971) adjustment 0.67 own + 0.33 market; clamp ASSUMED', asOf: '2026-12-05' },
      costOfDebt: { source: 'ASSUMED bounds: cost of debt within 6 points of the risk-free rate, effective tax at most 35 %', asOf: '2026-12-05' },
      classRules: { source: 'ASSUMED from the shape of 24 probed statements (banks carry deposits and no EBIT); ROE over 60 % marks a book shrunk by repurchases. ddmMinPayout ASSUMED 40 % (engine 1.6.0): the dividend model only where dividends are most of the payout (Damodaran, Investment Valuation ch. 13); measured on 502 names, PRD v3.131.0', asOf: '2026-12-14' },
      fairValueFit: { source: 'ASSUMED design default weights by statement class; banks are not valued on free cash flow (Damodaran, valuing financial service firms)', asOf: '2026-12-05' },
      labels: { source: 'ASSUMED design default thresholds for the wording of gaps', asOf: '2026-12-05' },
      uncertainty: { source: 'ASSUMED design default bands; the idea of an uncertainty-scaled range follows the Morningstar uncertainty rating', asOf: '2026-12-05' },
      credit: { source: 'Default point = short-term debt + half of long-term debt (KMV convention); minimum distance ASSUMED', asOf: '2026-12-05' },
      etf: { source: 'Look-through by holdings weight, uncovered holdings at 1.00 (Morningstar ETF fair value method); floors ASSUMED', asOf: '2026-12-05' },
      peers: { source: 'Peer set = the other names of the same sector fund in the same run; at least 5 peers per multiple; caps on P/E 100, P/B 30, EV/EBIT 60 are an ASSUMED outlier trim; quartiles by linear interpolation between ranks', asOf: '2026-12-07' },
      shareClass: { source: 'Berkshire Hathaway: one Class A share converts to 1,500 Class B shares (Class B split 50-for-1 in 2010, after the 1-for-30 original ratio); the statement feed counts shares as Class A equivalents while the listed price is Class B', asOf: '2026-12-10' },
      ttm: { source: 'Trailing twelve months: the feed\'s trailing<Line> flows and quarterly<Line> balance lines, used line by line when dated after the latest fiscal year; a line outside 0.5-2 x its fiscal-year value (sign kept) is treated as a feed glitch and not used: an ASSUMED sanity band, not a source', asOf: '2026-12-10' },
      vol: { source: 'GARCH(1,1): Bollerslev (1986), Journal of Econometrics 31(3); Gaussian likelihood by Nelder-Mead (Nelder & Mead 1965) with alpha + beta < 1 by construction; 250-return floor, the boundary rule (alpha or beta under 0.001, or alpha + beta at 0.999 or more: no long-run level, not used), two starts, horizons and the regime words (63-day value against its 2-year median, 0.8 / 1.25) are an ASSUMED convention', asOf: '2026-12-08' },
      beneish: { source: 'Beneish (1999), The Detection of Earnings Manipulation, Financial Analysts Journal 55(5), 8-variable model; AQI here keeps securities inside other assets (the feed has no single securities line)', asOf: '2026-12-08' },
      dailyScore: { source: 'ASSUMED design default: half the existing screening score, half the intrinsic parts; frozen per rankVersion', asOf: '2026-12-05' },
      eligibility: { source: 'ASSUMED design default floors; Beneish (1999) threshold -1.78', asOf: '2026-12-05' }
    }
  };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function rn(v, n) { var k = Math.pow(10, n); return Math.round(v * k) / k; }
  function lin(v, zero, full) { return clamp((v - zero) / (full - zero), 0, 1); }
  function bisect(f, lo, hi, iters) {
    var flo = f(lo), fhi = f(hi);
    if (!isNum(flo) || !isNum(fhi) || flo * fhi > 0) return null;
    for (var i = 0; i < (iters || 200); i++) { var mid = (lo + hi) / 2, fm = f(mid); if (flo * fm <= 0) { hi = mid; } else { lo = mid; flo = fm; } }
    return (lo + hi) / 2;
  }
  function wMedian(pairs) {
    var s = pairs.slice().sort(function (a, b) { return a[0] - b[0]; }), acc = 0;
    for (var i = 0; i < s.length; i++) { acc += s[i][1]; if (acc >= 0.5 - 1e-12) return s[i][0]; }
    return s.length ? s[s.length - 1][0] : null;
  }

  /* ───────────── options ───────────── */
  // Normal CDF, Hart (1968) rational form as given by West (2005): double precision.
  function normCdf(x) {
    var a = Math.abs(x), c, b;
    if (a > 37) c = 0;
    else {
      var e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        b = 3.52624965998911e-02 * a + 0.700383064443688; b = b * a + 6.37396220353165; b = b * a + 33.912866078383;
        b = b * a + 112.079291497871; b = b * a + 221.213596169931; b = b * a + 220.206867912376; c = e * b;
        b = 8.83883476483184e-02 * a + 1.75566716318264; b = b * a + 16.064177579207; b = b * a + 86.7807322029461;
        b = b * a + 296.564248779674; b = b * a + 637.333633378831; b = b * a + 793.826512519948; b = b * a + 440.413735824752; c = c / b;
      } else { b = a + 0.65; b = a + 4 / b; b = a + 3 / b; b = a + 2 / b; b = a + 1 / b; c = e / b / 2.506628274631; }
    }
    return x > 0 ? 1 - c : c;
  }
  function normPdf(x) { return Math.exp(-x * x / 2) / 2.5066282746310002; }
  function d1d2(S, K, s, T, r) { var d1 = (Math.log(S / K) + (r + s * s / 2) * T) / (s * Math.sqrt(T)); return { d1: d1, d2: d1 - s * Math.sqrt(T) }; }
  function bsCall(S, K, s, T, r) { var d = d1d2(S, K, s, T, r); return S * normCdf(d.d1) - K * Math.exp(-r * T) * normCdf(d.d2); }
  function bsPut(S, K, s, T, r) { var d = d1d2(S, K, s, T, r); return K * Math.exp(-r * T) * normCdf(-d.d2) - S * normCdf(-d.d1); }
  function greeks(S, K, s, T, r, type) {
    var d = d1d2(S, K, s, T, r), call = type !== 'put';
    return { delta: call ? normCdf(d.d1) : normCdf(d.d1) - 1, gamma: normPdf(d.d1) / (S * s * Math.sqrt(T)), vega: S * normPdf(d.d1) * Math.sqrt(T),
      theta: -S * normPdf(d.d1) * s / (2 * Math.sqrt(T)) - (call ? 1 : -1) * r * K * Math.exp(-r * T) * normCdf(call ? d.d2 : -d.d2) };
  }
  function impliedVol(price, S, K, T, r, type) {
    var f = type === 'put' ? bsPut : bsCall;
    return bisect(function (s) { return f(S, K, s, T, r) - price; }, 1e-4, 5, 100);
  }

  /* ───────────── valuation ───────────── */
  // Three stages: `stage1` years at g1, `fade` years moving linearly to gT, then a Gordon terminal. Returns enterprise value.
  function dcf3(p) {
    var n1 = p.stage1 == null ? DATA.years.stage1 : p.stage1, n2 = p.fade == null ? DATA.years.fade : p.fade;
    if (!isNum(p.fcf0) || !isNum(p.g1) || !isNum(p.gT) || !isNum(p.k) || p.gT >= p.k) return null;
    var f = p.fcf0, pv = 0, t;
    for (t = 1; t <= n1 + n2; t++) { var g = t <= n1 ? p.g1 : p.g1 + (p.gT - p.g1) * (t - n1) / n2; f *= 1 + g; pv += f / Math.pow(1 + p.k, t); }
    return pv + f * (1 + p.gT) / (p.k - p.gT) / Math.pow(1 + p.k, n1 + n2);
  }
  function equityPerShare(ev, debt, cash, shares) { return (isNum(ev) && shares > 0) ? (ev - (debt || 0) + (cash || 0)) / shares : null; }
  // Book value plus the present value of returns above the cost of equity. ROE starts at `roe` and moves linearly to ke.
  function residualIncome(p) {
    var n = p.years == null ? DATA.years.residualIncome : p.years;
    if (!isNum(p.bvps) || !isNum(p.roe) || !isNum(p.ke)) return null;
    var bv = p.bvps, v = p.bvps, pay = isNum(p.payout) ? clamp(p.payout, 0, 1) : 0;
    for (var t = 1; t <= n; t++) { var roe = p.roe + (p.ke - p.roe) * (t - 1) / n; v += (roe - p.ke) * bv / Math.pow(1 + p.ke, t); bv *= 1 + roe * (1 - pay); }
    return v;
  }
  function ddm2(p) {
    var n = p.years == null ? DATA.years.stage1 : p.years;
    if (!isNum(p.dps) || !isNum(p.g1) || !isNum(p.gT) || !isNum(p.ke) || p.gT >= p.ke) return null;
    var d = p.dps, pv = 0;
    for (var t = 1; t <= n; t++) { d *= 1 + p.g1; pv += d / Math.pow(1 + p.ke, t); }
    return pv + d * (1 + p.gT) / (p.ke - p.gT) / Math.pow(1 + p.ke, n);
  }
  function epv(p) { return (isNum(p.ebit) && isNum(p.k) && p.k > 0) ? equityPerShare(p.ebit * (1 - p.tax) / p.k, p.debt, p.cash, p.shares) : null; }
  function graham(eps, bvps) { return (eps > 0 && bvps > 0) ? Math.sqrt(22.5 * eps * bvps) : null; }

  /* ───────────── implied: the model run backwards ───────────── */
  function impliedGrowth(p) {
    if (!(p.fcf0 > 0) || !(p.price > 0)) return null;
    return bisect(function (g) { return equityPerShare(dcf3({ fcf0: p.fcf0, g1: g, gT: p.gT, k: p.k }), p.debt, p.cash, p.shares) - p.price; }, -0.5, 0.8, 200);
  }
  function impliedRoe(p) {
    if (!(p.bvps > 0) || !(p.price > 0)) return null;
    return bisect(function (roe) { return residualIncome({ bvps: p.bvps, roe: roe, ke: p.ke, payout: p.payout, years: p.years }) - p.price; }, -0.3, 1.5, 200);
  }

  /* ───────────── credit: Merton ───────────── */
  function merton(p) {
    var E = p.equity, sE = p.sigmaE, D = p.debt, r = p.r || 0, T = p.T || 1;
    if (!(E > 0) || !(sE > 0) || !(D > 0)) return null;
    var disc = D * Math.exp(-r * T), sA = sE * E / (E + disc), V = E + disc, nd1 = 1;
    for (var it = 0; it < 500; it++) {
      var sig = sA;
      V = bisect(function (v) { var d = d1d2(v, D, sig, T, r); return v * normCdf(d.d1) - disc * normCdf(d.d2) - E; }, E, E + disc + 1e-9, 200);
      if (V == null) return null;
      nd1 = normCdf(d1d2(V, D, sA, T, r).d1);
      var next = sE * E / (nd1 * V);
      if (Math.abs(next - sA) < 1e-14) { sA = next; break; }
      sA = next;
    }
    V = bisect(function (v) { var d = d1d2(v, D, sA, T, r); return v * normCdf(d.d1) - disc * normCdf(d.d2) - E; }, E, E + disc + 1e-9, 200);
    var dd = (Math.log(V / D) + (r - sA * sA / 2) * T) / (sA * Math.sqrt(T));
    return { assets: V, sigmaA: sA, leverage: D / V, dd: dd, modelDefaultProbability: normCdf(-dd) };
  }

  /* ───────────── volatility, beta, distribution ───────────── */
  function logReturns(closes) { var r = []; for (var i = 1; i < closes.length; i++) if (closes[i] > 0 && closes[i - 1] > 0) r.push(Math.log(closes[i] / closes[i - 1])); return r; }
  function stdev(a) { if (a.length < 2) return null; var m = a.reduce(function (s, v) { return s + v; }, 0) / a.length; return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (a.length - 1)); }
  function volHist(closes, days) { var r = logReturns(closes); if (days) r = r.slice(-days); var s = stdev(r); return s == null ? null : s * Math.sqrt(252); }
  function volEwma(closes, lambda) { var r = logReturns(closes), l = lambda || 0.94; if (r.length < 20) return null; var v = r[0] * r[0]; for (var i = 1; i < r.length; i++) v = l * v + (1 - l) * r[i] * r[i]; return Math.sqrt(v * 252); }
  // Nelder-Mead minimiser (Nelder & Mead 1965; standard reflection 1, expansion 2, contraction 0.5, shrink 0.5).
  function nelderMead(f, x0, step, iters) {
    var n = x0.length, P = [x0.slice()], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += step[i]; P.push(x); }
    var F = P.map(f);
    for (var it = 0; it < iters; it++) {
      var ord = P.map(function (_, k) { return k; }).sort(function (a, b) { return F[a] - F[b]; });
      P = ord.map(function (k) { return P[k]; }); F = ord.map(function (k) { return F[k]; });
      if (Math.abs(F[n] - F[0]) <= 1e-10 * (Math.abs(F[0]) + 1e-10)) break;
      var c = []; for (j = 0; j < n; j++) { var sm = 0; for (i = 0; i < n; i++) sm += P[i][j]; c.push(sm / n); }
      var at = function (t) { return c.map(function (cj, k) { return cj + t * (P[n][k] - cj); }); };
      var xr = at(-1), fr = f(xr);
      if (fr < F[0]) { var xe = at(-2), fe = f(xe); if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; }
      else {
        var xc = fr < F[n] ? at(-0.5) : at(0.5), fc = f(xc);
        if (fc < Math.min(fr, F[n])) { P[n] = xc; F[n] = fc; }
        else for (i = 1; i <= n; i++) { P[i] = P[i].map(function (v, k) { return P[0][k] + 0.5 * (v - P[0][k]); }); F[i] = f(P[i]); }
      }
    }
    var b = 0; for (i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: P[b], f: F[b] };
  }
  // GARCH(1,1), h_t = omega + alpha r_{t-1}^2 + beta h_{t-1}, by Gaussian maximum likelihood on demeaned daily log returns.
  // The search runs on (a, b, c): omega = e^a, p = alpha + beta = 0.9999 / (1 + e^-b), alpha = p / (1 + e^-c), beta = p - alpha,
  // so alpha, beta > 0 and alpha + beta < 1 hold by construction.
  function volGarch(closes) {
    var V = DATA.vol, r = logReturns(closes || []), n = r.length;
    if (n < V.garchMinReturns) return { fit: false, n: n, reason: n + ' returns; the fit needs ' + V.garchMinReturns };
    var m = r.reduce(function (s, v) { return s + v; }, 0) / n, e = r.map(function (v) { return v - m; });
    var v0 = e.reduce(function (s, v) { return s + v * v; }, 0) / n;
    if (!(v0 > 0)) return { fit: false, n: n, reason: 'the returns have no variance' };
    var sig = function (x) { return 1 / (1 + Math.exp(-x)); };
    var par = function (x) { var p = 0.9999 * sig(x[1]), a = p * sig(x[2]); return { omega: Math.exp(x[0]), alpha: a, beta: p - a, p: p }; };
    var nll = function (x) {
      var q = par(x), h = v0, L = 0;
      for (var t = 0; t < n; t++) { if (t) h = q.omega + q.alpha * e[t - 1] * e[t - 1] + q.beta * h; if (!(h > 0)) return 1e300; L += Math.log(h) + e[t] * e[t] / h; }
      return 0.5 * L;
    };
    var best = null;
    V.garchStarts.forEach(function (p0) {
      var a0 = 0.1 * p0, b0 = p0 - a0, x0 = [Math.log(v0 * (1 - p0)), Math.log(p0 / 0.9999 / (1 - p0 / 0.9999)), Math.log(a0 / b0)];
      var res = nelderMead(nll, x0, [0.5, 0.5, 0.5], 2000);
      res = nelderMead(nll, res.x, [0.1, 0.1, 0.1], 2000);
      if (!best || res.f < best.f) best = res;
    });
    var q = par(best.x);
    var B = V.boundary, edge = { fit: false, boundary: true, n: n, omega: q.omega, alpha: q.alpha, beta: q.beta, persistence: q.p };
    if (!(q.alpha >= B.minParam)) { edge.reason = 'α under ' + B.minParam + ': the returns show no volatility clustering for GARCH to fit'; return edge; }
    if (!(q.p < B.maxPersistence)) { edge.reason = 'α + β reached ' + B.maxPersistence + ' or more: shocks do not fade inside the window, so there is no long-run level'; return edge; }
    if (!(q.beta >= B.minParam)) { edge.reason = 'β under ' + B.minParam + ': the fit is a one-day echo (ARCH), not GARCH'; return edge; }
    var h = v0; for (var t = 1; t < n; t++) h = q.omega + q.alpha * e[t - 1] * e[t - 1] + q.beta * h;
    var h1 = q.omega + q.alpha * e[n - 1] * e[n - 1] + q.beta * h, VL = q.omega / (1 - q.p), fc = {};
    V.horizons.forEach(function (H) { var sm = 0; for (var k = 1; k <= H; k++) sm += VL + Math.pow(q.p, k - 1) * (h1 - VL); fc[H] = Math.sqrt(252 * sm / H); });
    return { fit: true, n: n, omega: q.omega, alpha: q.alpha, beta: q.beta, persistence: q.p, halfLife: Math.log(0.5) / Math.log(q.p),
      longRun: Math.sqrt(252 * VL), current: Math.sqrt(252 * h1), forecast: fc, logLik: -best.f - 0.5 * n * Math.log(2 * Math.PI) };
  }
  // Regime: the latest rolling close-to-close value against the median of every rolling value in the window.
  function volRegime(closes) {
    var V = DATA.vol, d = V.regimeDays, c = closes || [];
    if (c.length - 1 < 2 * d) return { now: null, median: null, ratio: null, windows: 0, word: null };
    var vals = []; for (var i = d; i < c.length; i++) vals.push(volHist(c.slice(i - d, i + 1)));
    var s = vals.slice().sort(function (a, b) { return a - b; }), k = s.length, med = k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2;
    var now = vals[vals.length - 1], ratio = med > 0 ? now / med : null;
    return { now: now, median: med, ratio: ratio, windows: k, word: ratio == null ? null : ratio < V.regime[0] ? 'calm' : ratio > V.regime[1] ? 'agitated' : 'near' };
  }
  function beta(closes, market) {
    var a = logReturns(closes), b = logReturns(market), n = Math.min(a.length, b.length);
    if (n < 60) return null;
    a = a.slice(-n); b = b.slice(-n);
    var ma = a.reduce(function (s, v) { return s + v; }, 0) / n, mb = b.reduce(function (s, v) { return s + v; }, 0) / n, cov = 0, vb = 0;
    for (var i = 0; i < n; i++) { cov += (a[i] - ma) * (b[i] - mb); vb += (b[i] - mb) * (b[i] - mb); }
    if (!(vb > 0)) return null;
    return clamp(DATA.beta.blumeOwn * cov / vb + DATA.beta.blumeMarket, DATA.beta.min, DATA.beta.max);
  }
  // Lognormal price at horizon T (years): quantile and the probability of ending below x.
  function quantile(price, sigma, T, z, mu) { return price * Math.exp(((mu || 0) - sigma * sigma / 2) * T + z * sigma * Math.sqrt(T)); }
  function probBelow(price, sigma, T, x, mu) { return normCdf((Math.log(x / price) - ((mu || 0) - sigma * sigma / 2) * T) / (sigma * Math.sqrt(T))); }

  /* ───────────── statements ───────────── */
  function series(annual, key) { var a = annual && annual[key]; return (a && a.length) ? a.filter(function (p) { return p && isNum(p.v); }) : []; }
  function last(annual, key) { var s = series(annual, key); return s.length ? s[s.length - 1].v : null; }
  function cagr(s) { if (s.length < 2) return null; var a = s[0].v, b = s[s.length - 1].v; return (a > 0 && b > 0) ? Math.pow(b / a, 1 / (s.length - 1)) - 1 : null; }
  // The feed sometimes drops a line it sent before (8 Dec 2026: annualTotalRevenue and annualEBITDA came back empty for
  // every ticker). Fill only from lines that mean the same thing; never invent a year. Returns a new object.
  function fillFeedGaps(annual) {
    var A = {}, k; for (k in (annual || {})) if (Object.prototype.hasOwnProperty.call(annual, k)) A[k] = annual[k];
    if (!series(A, 'TotalRevenue').length && series(A, 'OperatingRevenue').length) A.TotalRevenue = series(A, 'OperatingRevenue');
    if (!series(A, 'EBITDA').length && series(A, 'EBIT').length) {
      var dep = series(A, 'ReconciledDepreciation').length ? series(A, 'ReconciledDepreciation') : series(A, 'DepreciationAndAmortization'), byDate = {};
      dep.forEach(function (p) { byDate[p.asOf] = p.v; });
      var e = series(A, 'EBIT').filter(function (p) { return isNum(byDate[p.asOf]); }).map(function (p) { return { asOf: p.asOf, v: p.v + byDate[p.asOf] }; });
      if (e.length) A.EBITDA = e;
    }
    return A;
  }
  // TTM (PRD v3.125.0): line by line, a trailing-twelve-month flow or a quarter-end balance dated after the latest fiscal
  // year replaces the fiscal-year value, when it sits inside DATA.ttm.band times that value (same sign). Returns new objects.
  function withTtm(lt, ttm, fyEnd) {
    var out = {}, k, lines = [], newest = fyEnd, band = DATA.ttm.band;
    for (k in lt) if (Object.prototype.hasOwnProperty.call(lt, k)) out[k] = lt[k];
    if (!ttm || !fyEnd) return { latest: out, lines: lines, asOf: fyEnd };
    var fl = ttm.flows || {}, bl = ttm.balance || {}, flowNew = ttm.asOf && ttm.asOf > fyEnd, balNew = ttm.balanceAsOf && ttm.balanceAsOf > fyEnd;
    var take = function (key, v, date) {
      var r = isNum(v) && isNum(out[key]) && out[key] !== 0 ? v / out[key] : NaN;
      if (r >= band[0] && r <= band[1]) { out[key] = v; lines.push(key); if (date > newest) newest = date; return true; }
      return false;
    };
    if (flowNew) {
      var rv = isNum(fl.TotalRevenue) ? fl.TotalRevenue : fl.OperatingRevenue;
      take('revenue', rv, ttm.asOf);
      var ebitOk = take('ebit', fl.EBIT, ttm.asOf);
      take('netIncome', fl.NetIncome, ttm.asOf);
      take('fcf', isNum(fl.FreeCashFlow) ? fl.FreeCashFlow : (isNum(fl.OperatingCashFlow) && isNum(fl.CapitalExpenditure) ? fl.OperatingCashFlow + fl.CapitalExpenditure : null), ttm.asOf);
      if (isNum(fl.CashDividendsPaid)) take('div', Math.abs(fl.CashDividendsPaid), ttm.asOf);
      take('interest', fl.InterestExpense, ttm.asOf); take('taxProvision', fl.TaxProvision, ttm.asOf); take('pretax', fl.PretaxIncome, ttm.asOf);
      var dep = isNum(fl.ReconciledDepreciation) ? fl.ReconciledDepreciation : fl.DepreciationAndAmortization;
      if (ebitOk && isNum(dep)) { out.ebitda = out.ebit + dep; lines.push('ebitda'); }
    }
    if (balNew) {
      take('equity', bl.StockholdersEquity, ttm.balanceAsOf); take('debt', bl.TotalDebt, ttm.balanceAsOf); take('longTermDebt', bl.LongTermDebt, ttm.balanceAsOf);
      take('cash', bl.CashAndCashEquivalents, ttm.balanceAsOf); take('assets', bl.TotalAssets, ttm.balanceAsOf); take('shares', bl.OrdinarySharesNumber, ttm.balanceAsOf);
    }
    return { latest: out, lines: lines, asOf: newest };
  }
  function normalise(payload) {
    var A = payload.annual || {}, has = function (k) { return series(A, k).length > 0; }, sc = DATA.shareClass[payload.sym] || 1;
    var shares = isNum(last(A, 'OrdinarySharesNumber')) ? last(A, 'OrdinarySharesNumber') * sc : null, ni = last(A, 'NetIncome'), eq = last(A, 'StockholdersEquity'), rev = last(A, 'TotalRevenue');
    var div = last(A, 'CashDividendsPaid'); div = isNum(div) ? Math.abs(div) : null;
    var fcfS = series(A, 'FreeCashFlow'), ebitS = series(A, 'EBIT'), revS = series(A, 'TotalRevenue');
    var fcf = fcfS.length ? fcfS[fcfS.length - 1].v : (isNum(last(A, 'OperatingCashFlow')) && isNum(last(A, 'CapitalExpenditure')) ? last(A, 'OperatingCashFlow') + last(A, 'CapitalExpenditure') : null);
    var roe = (isNum(ni) && eq > 0) ? ni / eq : null, nii = last(A, 'NetInterestIncome');
    var noOps = !has('EBIT') && !has('CurrentAssets') && !has('GrossProfit');
    var flags = [], cls = 'steady', R = DATA.classRules;
    if (noOps && (has('TotalDeposits') || (isNum(nii) && rev > 0 && nii / rev > R.bankNiiShare))) cls = 'bank';
    else if (noOps) cls = 'insurer_fin';
    else {
      var meanFcf = fcfS.length ? fcfS.reduce(function (s, p) { return s + p.v; }, 0) / fcfS.length : null;
      if (isNum(ni) && ni <= 0) cls = 'loss_making';
      else if (isNum(meanFcf) && meanFcf <= 0) cls = 'capital_heavy';   // profit, but investment takes all the cash: REITs, utilities, builders
      else if (ebitS.length >= 3) { var m = ebitS.reduce(function (s, p) { return s + p.v; }, 0) / ebitS.length, sd = stdev(ebitS.map(function (p) { return p.v; })); var fell = ebitS.some(function (p, i) { return i > 0 && p.v < ebitS[i - 1].v; });   // a grower has a high spread too; a cycle has a down year
        if (m > 0 && fell && sd / m > R.cyclicalCv) cls = 'cyclical'; }
    }
    if ((isNum(roe) && roe > R.buybackRoe) || (isNum(eq) && eq <= 0)) flags.push('buyback_distorted');
    var divS = series(A, 'CashDividendsPaid').map(function (p) { return { v: Math.abs(p.v) }; });
    var need = ['TotalRevenue', 'NetIncome', 'StockholdersEquity', 'OrdinarySharesNumber', 'TotalDebt', 'FreeCashFlow'];
    var asOf = revS.length ? revS[revS.length - 1].asOf : null;
    var lt = { revenue: rev, ebit: last(A, 'EBIT'), ebitda: last(A, 'EBITDA'), netIncome: ni, fcf: fcf, div: div, equity: eq, debt: last(A, 'TotalDebt'), longTermDebt: last(A, 'LongTermDebt'),
      cash: last(A, 'CashAndCashEquivalents'), assets: last(A, 'TotalAssets'), shares: shares, interest: last(A, 'InterestExpense'), taxProvision: last(A, 'TaxProvision'), pretax: last(A, 'PretaxIncome') };
    var tt = payload.ttm, bal = tt && tt.balance && isNum(tt.balance.OrdinarySharesNumber) && sc !== 1 ? Object.assign({}, tt.balance, { OrdinarySharesNumber: tt.balance.OrdinarySharesNumber * sc }) : null;
    var T = withTtm(lt, bal ? Object.assign({}, tt, { balance: bal }) : tt, asOf); lt = T.latest; ni = lt.netIncome; eq = lt.equity; shares = lt.shares; div = lt.div;
    if (T.lines.length) roe = (isNum(ni) && eq > 0) ? ni / eq : null;   // the band keeps the sign, so the class still holds
    return {
      sym: payload.sym, currency: payload.currency || 'USD', class: cls, flags: flags, asOf: T.asOf, basis: T.lines.length ? 'ttm' : 'annual', ttmLines: T.lines, fiscalYearEnd: asOf, fiscalYears: revS.length,
      latest: { revenue: lt.revenue, ebit: lt.ebit, ebitda: lt.ebitda, netIncome: ni, fcf: lt.fcf, equity: eq, debt: lt.debt, longTermDebt: lt.longTermDebt, cash: lt.cash,
        assets: lt.assets, shares: shares, interest: lt.interest, taxProvision: lt.taxProvision, pretax: lt.pretax,
        eps: (isNum(ni) && shares > 0) ? ni / shares : null, bvps: (isNum(eq) && shares > 0) ? eq / shares : null, roe: roe,
        dps: (isNum(div) && shares > 0) ? div / shares : null, payout: (isNum(div) && ni > 0) ? div / ni : null },
      growth: { fcf3: cagr(fcfS), revenue3: cagr(revS), dividend3: cagr(divS) },
      missing: need.filter(function (k) { return !has(k); }),
      annual: A
    };
  }

  /* ───────────── quality: Piotroski F (signals that the statements allow) ───────────── */
  function piotroski(st) {
    var A = st.annual || {}, at = function (k, back) { var s = series(A, k); return s.length > back ? s[s.length - 1 - back].v : null; };
    var sig = [], add = function (ok) { if (ok !== null) sig.push(ok ? 1 : 0); }, cmp = function (a, b, f) { return (isNum(a) && isNum(b)) ? f(a, b) : null; };
    var ni0 = at('NetIncome', 0), ta0 = at('TotalAssets', 0), ta1 = at('TotalAssets', 1), ocf0 = at('OperatingCashFlow', 0), ni1 = at('NetIncome', 1);
    add(isNum(ni0) ? ni0 > 0 : null); add(isNum(ocf0) ? ocf0 > 0 : null);
    add((isNum(ni0) && isNum(ni1) && ta0 > 0 && ta1 > 0) ? ni0 / ta0 > ni1 / ta1 : null);
    add(cmp(ocf0, ni0, function (a, b) { return a > b; }));
    add((isNum(at('LongTermDebt', 0)) && isNum(at('LongTermDebt', 1)) && ta0 > 0 && ta1 > 0) ? at('LongTermDebt', 0) / ta0 <= at('LongTermDebt', 1) / ta1 : null);
    add((at('CurrentLiabilities', 0) > 0 && at('CurrentLiabilities', 1) > 0 && isNum(at('CurrentAssets', 0)) && isNum(at('CurrentAssets', 1))) ? at('CurrentAssets', 0) / at('CurrentLiabilities', 0) > at('CurrentAssets', 1) / at('CurrentLiabilities', 1) : null);
    add(cmp(at('OrdinarySharesNumber', 0), at('OrdinarySharesNumber', 1), function (a, b) { return a <= b * 1.001; }));
    add((at('TotalRevenue', 0) > 0 && at('TotalRevenue', 1) > 0 && isNum(at('GrossProfit', 0)) && isNum(at('GrossProfit', 1))) ? at('GrossProfit', 0) / at('TotalRevenue', 0) > at('GrossProfit', 1) / at('TotalRevenue', 1) : null);
    add((at('TotalRevenue', 0) > 0 && at('TotalRevenue', 1) > 0 && ta0 > 0 && ta1 > 0) ? at('TotalRevenue', 0) / ta0 > at('TotalRevenue', 1) / ta1 : null);
    return { score: sig.reduce(function (s, v) { return s + v; }, 0), of: sig.length };
  }

  /* ───────────── quality: Beneish M (1999, 8 variables), latest fiscal year against the one before ───────────── */
  function beneish(st) {
    var A = st.annual || {}, missing = [];
    var pick = function (keys) { for (var i = 0; i < keys.length; i++) { var s = series(A, keys[i]); if (s.length >= 2) return s; } missing.push(keys[0]); return null; };
    var L = {
      sales: pick(['TotalRevenue']), gp: pick(['GrossProfit']), rec: pick(['AccountsReceivable']), ca: pick(['CurrentAssets']), ppe: pick(['NetPPE']),
      ta: pick(['TotalAssets']), dep: pick(['ReconciledDepreciation', 'DepreciationAndAmortization']), sga: pick(['SellingGeneralAndAdministration']),
      cl: pick(['CurrentLiabilities']), ltd: pick(['LongTermDebt']), ni: pick(['NetIncomeContinuousOperations', 'NetIncome']), cfo: pick(['OperatingCashFlow'])
    };
    if (missing.length) return { m: null, flag: null, parts: null, missing: missing };
    var v = function (k, back) { var s = L[k]; return s[s.length - 1 - back].v; };
    var q = function (a, b) { return (isNum(a) && isNum(b) && b > 0 && a > 0) ? a / b : null; };
    var other = function (b) { return 1 - (v('ca', b) + v('ppe', b)) / v('ta', b); }, dr = function (b) { return v('dep', b) / (v('dep', b) + v('ppe', b)); };
    var lev = function (b) { return (v('cl', b) + v('ltd', b)) / v('ta', b); };
    var p = {
      dsri: q(q(v('rec', 0), v('sales', 0)), q(v('rec', 1), v('sales', 1))),
      gmi: q(q(v('gp', 1), v('sales', 1)), q(v('gp', 0), v('sales', 0))),
      aqi: (v('ta', 0) > 0 && v('ta', 1) > 0) ? q(other(0), other(1)) : null,
      sgi: q(v('sales', 0), v('sales', 1)),
      depi: (v('dep', 0) > 0 && v('dep', 1) > 0 && v('ppe', 0) >= 0 && v('ppe', 1) >= 0) ? q(dr(1), dr(0)) : null,
      sgai: q(q(v('sga', 0), v('sales', 0)), q(v('sga', 1), v('sales', 1))),
      lvgi: (v('ta', 0) > 0 && v('ta', 1) > 0) ? q(lev(0), lev(1)) : null,
      tata: v('ta', 0) > 0 ? (v('ni', 0) - v('cfo', 0)) / v('ta', 0) : null
    };
    var bad = Object.keys(p).filter(function (k) { return !isNum(p[k]); });
    if (bad.length) return { m: null, flag: null, parts: null, missing: bad.map(function (k) { return 'index ' + k + ' (a zero or negative denominator)'; }) };
    var C = DATA.beneish, m = C.c;
    Object.keys(p).forEach(function (k) { m += C[k] * p[k]; });
    return { m: m, flag: m > DATA.eligibility.beneishM, parts: p, missing: [] };
  }

  /* ───────────── fair value: one range, never one number ───────────── */
  function costOfCapital(st, mkt) {
    var L = st.latest, ke = mkt.rf + (isNum(mkt.beta) ? mkt.beta : 1) * (isNum(mkt.erp) ? mkt.erp : DATA.erp.US);
    var tax = (isNum(L.taxProvision) && L.pretax > 0) ? clamp(L.taxProvision / L.pretax, 0, DATA.costOfDebt.maxTax) : DATA.defaultTax;
    var E = (mkt.price > 0 && L.shares > 0) ? mkt.price * L.shares : null, D = L.debt > 0 ? L.debt : 0;
    var kd = (isNum(L.interest) && D > 0) ? clamp(Math.abs(L.interest) / D, mkt.rf, mkt.rf + DATA.costOfDebt.maxSpread) : mkt.rf + 0.02;
    var wacc = E ? (E * ke + D * kd * (1 - tax)) / (E + D) : ke;
    return { ke: ke, kd: kd, tax: tax, wacc: wacc };
  }
  // Peer multiples: for each ticker, the quartiles of each multiple over the other names of its sector with a positive
  // metric (P/E on EPS, P/B on book value per share, EV/EBIT on EBIT). A multiple with fewer than DATA.peers.min
  // peers is left out; a ticker with no sector has no peer set.
  function quart(v) {
    var s = v.slice().sort(function (a, b) { return a - b; }), q = function (p) { var i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
    return { q1: q(0.25), med: q(0.5), q3: q(0.75), n: s.length };
  }
  // rows: [{sym, sector, price, eps, bvps, ebit, shares, debt, cash}] of one run; returns {sym: {sector, multiples} | null}
  function peerMultiples(rows) {
    var P = DATA.peers, bySector = {}, out = {};
    rows.forEach(function (r) {
      if (!r.sector || !(r.price > 0)) return;
      var m = {};
      if (r.eps > 0) m.pe = r.price / r.eps;
      if (r.bvps > 0) m.pb = r.price / r.bvps;
      if (r.ebit > 0 && r.shares > 0) m.evEbit = (r.price * r.shares + (r.debt || 0) - (r.cash || 0)) / r.ebit;
      Object.keys(m).forEach(function (k) { if (!(m[k] > 0) || m[k] > P.max[k]) delete m[k]; });
      (bySector[r.sector] = bySector[r.sector] || []).push({ sym: r.sym, m: m });
    });
    rows.forEach(function (r) {
      var peers = r.sector ? (bySector[r.sector] || []).filter(function (p) { return p.sym !== r.sym; }) : [], o = {};
      ['pe', 'pb', 'evEbit'].forEach(function (k) { var v = peers.map(function (p) { return p.m[k]; }).filter(isNum); if (v.length >= P.min) o[k] = quart(v); });
      out[r.sym] = Object.keys(o).length ? { sector: r.sector, multiples: o } : null;
    });
    return out;
  }
  // The explicit cash-flow growth (engine 1.5.0, PRD v3.130.0). Cash flow cannot outgrow sales for long, so the 3-year
  // FCF trend is held to sales growth + 3 points; and a trend BELOW sales growth is a capex year or a one-off payment, not
  // the earning power (MSFT: capex 28 -> 116 bn put the trend at 4 % on sales +16 %), so it is not let fall under sales growth.
  function cashGrowth(g) {
    var B = DATA.bands, f = g && g.fcf3, r = g && g.revenue3;
    var raw = isNum(f) ? (isNum(r) ? Math.min(Math.max(f, r), r + B.overSales) : f) : (isNum(r) ? r : null);
    return isNum(raw) ? clamp(raw, B.growthMin, B.growthMax) : null;
  }
  function tri(a, b, c) { var v = [a, b, c].filter(isNum).sort(function (x, y) { return x - y; }); return v.length === 3 ? { low: v[0], base: v[1], high: v[2] } : null; }
  function run(st, mkt) {
    var L = st.latest, C = costOfCapital(st, mkt), B = DATA.bands, TG = DATA.terminalGrowth, isFin = st.class === 'bank' || st.class === 'insurer_fin';
    var gT = function (v, k) { return Math.min(v, mkt.rf - 0.001, k - TG.minSpread); };
    var models = [], off = function (id, reason, missing) { models.push({ id: id, fit: false, weight: 0, reason: reason, missing: missing || [], low: null, base: null, high: null }); };
    var on = function (id, t, inputs) { if (!t || !(t.base > 0)) return off(id, 'the model gives no positive value on these statements'); models.push({ id: id, fit: true, weight: 0, reason: null, missing: [], low: Math.max(t.low, 0), base: t.base, high: t.high, inputs: inputs }); };

    // DCF
    var g1 = cashGrowth(st.growth);
    if (isFin) off('dcf', 'not fit: a ' + (st.class === 'bank' ? 'bank' : 'financial firm') + ' is not valued on free cash flow');
    else if (!isNum(L.fcf)) off('dcf', 'input missing', ['FreeCashFlow']);
    else if (st.class === 'capital_heavy' || !(L.fcf > 0) || g1 == null) off('dcf', 'not fit: free cash flow is not positive');
    else {
      var dv = function (g, k, t) { return equityPerShare(dcf3({ fcf0: L.fcf, g1: clamp(g, B.growthMin, B.growthMax), gT: gT(t, k), k: k }), L.debt, L.cash, L.shares); };
      on('dcf', tri(dv(g1 - B.growthStep, C.wacc + B.kStep, TG.low), dv(g1, C.wacc, TG.base), dv(g1 + B.growthStep, C.wacc - B.kStep, TG.high)), { fcf0: L.fcf, g1: g1, k: C.wacc });
    }
    // Residual income
    if (st.flags.indexOf('buyback_distorted') >= 0) off('ri', 'not fit: book value distorted by buybacks');
    else if (!isNum(L.bvps) || !isNum(L.roe)) off('ri', 'input missing', ['StockholdersEquity', 'NetIncome'].filter(function (k) { return !series(st.annual, k).length; }));
    else {
      var rv = function (roe, ke) { return residualIncome({ bvps: L.bvps, roe: roe, ke: ke, payout: L.payout }); };
      on('ri', tri(rv(L.roe * (1 - B.roeStep), C.ke + B.kStep), rv(L.roe, C.ke), rv(L.roe * (1 + B.roeStep), C.ke - B.kStep)), { bvps: L.bvps, roe: L.roe, ke: C.ke });
    }
    // Dividends
    if (!(L.dps > 0)) off('ddm', 'not fit: no dividend paid');
    else if (L.payout > 1) off('ddm', 'not fit: the dividend is larger than the earnings');
    else if (!isFin && L.payout < DATA.classRules.ddmMinPayout) off('ddm', 'not fit: pays out ' + Math.round(L.payout * 100) + ' % of its profit as dividends; a dividend model would miss the rest it returns (buybacks, reinvestment)');
    else {
      var gd = isNum(st.growth.dividend3) ? clamp(st.growth.dividend3, B.growthMin, B.growthMax) : TG.base;
      var dd = function (g, ke, t) { return ddm2({ dps: L.dps, g1: clamp(g, B.growthMin, B.growthMax), gT: gT(t, ke), ke: ke }); };
      on('ddm', tri(dd(gd - B.growthStep, C.ke + B.kStep, TG.low), dd(gd, C.ke, TG.base), dd(gd + B.growthStep, C.ke - B.kStep, TG.high)), { dps: L.dps, g1: gd, ke: C.ke });
    }
    // Earnings power
    if (isFin) off('epv', 'not fit: a ' + (st.class === 'bank' ? 'bank' : 'financial firm') + ' has no operating profit line');
    else if (!isNum(L.ebit)) off('epv', 'input missing', ['EBIT']);
    else {
      var ev = function (k) { return epv({ ebit: L.ebit, tax: C.tax, k: k, debt: L.debt, cash: L.cash, shares: L.shares }); };
      on('epv', tri(ev(C.wacc + B.kStep), ev(C.wacc), ev(C.wacc - B.kStep)), { ebit: L.ebit, tax: C.tax, k: C.wacc });
    }
    // Peer multiples: the value at the peers' Q1 / median / Q3 of each usable multiple, averaged over the multiples used
    var PM = mkt.peers && mkt.peers.multiples;
    if (!PM) off('multiples', 'input missing: no peer set given', ['peers']);
    else {
      var per = {
        pe: L.eps > 0 ? function (q) { return q * L.eps; } : null,
        pb: L.bvps > 0 ? function (q) { return q * L.bvps; } : null,
        evEbit: (!isFin && L.ebit > 0 && L.shares > 0) ? function (q) { return (q * L.ebit - (L.debt || 0) + (L.cash || 0)) / L.shares; } : null
      };
      var used = ['pe', 'pb', 'evEbit'].filter(function (k) { return per[k] && PM[k] && PM[k].n >= DATA.peers.min; });
      var at = function (q) { return used.reduce(function (s, k) { return s + per[k](PM[k][q]); }, 0) / used.length; };
      if (!used.length) off('multiples', 'not fit: no multiple has ' + DATA.peers.min + ' peers with data and a positive own metric');
      else on('multiples', tri(at('q1'), at('med'), at('q3')), { sector: mkt.peers.sector || null, used: used, peers: used.map(function (k) { return { k: k, q1: PM[k].q1, med: PM[k].med, q3: PM[k].q3, n: PM[k].n }; }) });
    }

    var W = DATA.fairValueFit[st.class] || DATA.fairValueFit.steady, fitted = models.filter(function (m) { return m.fit && W[m.id] > 0; });
    models.forEach(function (m) { if (m.fit && !(W[m.id] > 0)) { m.fit = false; m.reason = 'not weighted for this statement class'; } });
    var sumW = fitted.reduce(function (s, m) { return s + W[m.id]; }, 0);
    fitted.forEach(function (m) { m.weight = W[m.id] / sumW; });

    var out = { sym: st.sym, class: st.class, flags: st.flags, asOf: st.asOf, price: mkt.price, cost: C, models: models, reference: { graham: graham(L.eps, L.bvps) }, disclaimer: DISCLAIMER, version: VERSION };
    if (!fitted.length) { out.range = null; out.label = 'no model fits these statements'; out.credit = null; out.creditReason = 'no value to test'; return out; }
    var range = { low: wMedian(fitted.map(function (m) { return [m.low, m.weight]; })), base: wMedian(fitted.map(function (m) { return [m.base, m.weight]; })), high: wMedian(fitted.map(function (m) { return [m.high, m.weight]; })) };
    var bases = fitted.map(function (m) { return m.base; }), T = DATA.years.horizon, sig = mkt.sigma;
    out.range = range;
    out.dispersion = fitted.length > 1 ? (Math.max.apply(null, bases) - Math.min.apply(null, bases)) / range.base : 0;
    out.vp = range.base / mkt.price; out.vpLow = range.low / mkt.price; out.vpHigh = range.high / mkt.price;
    out.marginOfSafety = 1 - mkt.price / range.base;
    out.gapSigma = sig > 0 ? Math.log(range.base / mkt.price) / (sig * Math.sqrt(T)) : null;
    out.probBelowLow = sig > 0 ? probBelow(mkt.price, sig, T, range.low) : null;
    out.probAboveHigh = sig > 0 ? 1 - probBelow(mkt.price, sig, T, range.high) : null;
    var gs = out.gapSigma, G = DATA.labels.gapSigma;
    out.label = (mkt.price < range.low && gs > G) ? 'below range' : (mkt.price > range.high && gs < -G) ? 'above range' : (mkt.price >= range.low && mkt.price <= range.high) ? 'inside range' : 'near the range edge';

    var ig = isFin ? null : impliedGrowth({ price: mkt.price, fcf0: L.fcf, gT: gT(TG.base, C.wacc), k: C.wacc, debt: L.debt, cash: L.cash, shares: L.shares });
    var ir = st.flags.indexOf('buyback_distorted') >= 0 ? null : impliedRoe({ price: mkt.price, bvps: L.bvps, ke: C.ke, payout: L.payout });
    var trend = cashGrowth(st.growth);   // the same growth the DCF uses (1.5.0)
    var gap = (isNum(ig) && isNum(trend)) ? ig - trend : (isNum(ir) && isNum(L.roe) ? ir - L.roe : null), LB = DATA.labels;
    out.implied = { growth: ig, actualGrowth: trend, roe: ir, actualRoe: L.roe, gap: gap,
      words: !isNum(gap) ? null : gap <= LB.impliedBelow ? 'priced below the trend' : gap <= LB.impliedAbove ? 'priced on the trend' : gap <= LB.impliedFarAbove ? 'priced above the trend' : 'priced far above the trend' };

    if (isFin) { out.credit = null; out.creditReason = 'not applicable: ' + (st.class === 'bank' ? 'bank' : 'financial firm') + ' (deposits and funding are its business, not its default point)'; }
    else if (!(sig > 0) || !(L.debt > 0)) { out.credit = null; out.creditReason = !(L.debt > 0) ? 'no debt in the statements' : 'no volatility given'; }
    else {
      var lt = isNum(L.longTermDebt) ? Math.min(L.longTermDebt, L.debt) : null, point = lt == null ? L.debt : (L.debt - lt) + DATA.credit.longTermDebtShare * lt;
      out.credit = merton({ equity: mkt.price * L.shares, sigmaE: sig, debt: point, r: mkt.rf, T: 1 }); out.creditReason = null;
      if (out.credit) out.credit.defaultPoint = point;
    }
    var U = DATA.uncertainty, lvl = function (v, b) { return v == null ? 1 : v <= b[0] ? 0 : v <= b[1] ? 1 : v <= b[2] ? 2 : 3; };
    var u = Math.max(lvl(out.dispersion, U.dispersion), lvl(sig, U.sigma));
    if (out.credit && out.credit.dd < DATA.credit.minDistance) u = 3;
    out.uncertainty = ['low', 'medium', 'high', 'very high'][u];
    var coverage = fitted.length / 4, agreement = 1 - Math.min(1, out.dispersion), fresh = isNum(mkt.statementAgeMonths) ? clamp(1 - (mkt.statementAgeMonths - 6) / 12, 0, 1) : 1;
    out.confidence = { coverage: Math.min(1, coverage), agreement: agreement, freshness: fresh, total: (Math.min(1, coverage) + agreement + fresh) / 3 };
    out.fittedModels = fitted.length;
    return out;
  }

  /* ───────────── ETF look-through ───────────── */
  function lookThrough(holdings, fv) {
    var H = (holdings || []).filter(function (h) { return h && h.sym && h.weight > 0; }), total = H.reduce(function (s, h) { return s + h.weight; }, 0);
    if (!H.length || !(total > 0)) return { status: 'not valued: no equity holdings', disclaimer: DISCLAIMER };
    var cov = 0, vp = 0, lo = 0, hi = 0, far = 0, gapW = 0, gapSum = 0;
    H.forEach(function (h) {
      var w = h.weight / total, f = fv[h.sym];
      if (f && isNum(f.vp) && f.vp > 0 && f.vp <= DATA.eligibility.maxVp) { cov += w; vp += w * f.vp; lo += w * (isNum(f.vpLow) ? f.vpLow : f.vp); hi += w * (isNum(f.vpHigh) ? f.vpHigh : f.vp);
        if (isNum(f.impliedGap)) { gapW += w; gapSum += w * f.impliedGap; if (f.impliedGap > DATA.etf.farAboveGap) far += w; } }
      else { vp += w; lo += w; hi += w; }
    });
    if (cov < DATA.etf.minCoverage) return { status: 'not enough coverage', coverage: cov, disclaimer: DISCLAIMER };
    return { status: 'valued', vp: vp, vpLow: lo, vpHigh: hi, coverage: cov, shareFarAbove: far, impliedGap: gapW > 0 ? gapSum / gapW : null, holdings: H.length, disclaimer: DISCLAIMER };
  }

  /* ───────────── the daily rank ───────────── */
  function whyNot(u, kind) {
    var E = DATA.eligibility, f = u.fair || {};
    if (kind === 'etf') {
      if (!(f.coverage >= DATA.etf.minCoverage)) return 'holdings coverage under 60 % by weight';
      if (isNum(u.aum) && u.aum < E.etfAum) return 'assets under $500 m';
      return null;
    }
    if (!(u.statementAgeMonths <= E.statementMonths)) return 'statements older than 15 months';
    if (!(u.fiscalYears >= E.fiscalYears)) return 'fewer than 3 fiscal years of statements';
    if (!(u.priceDays >= E.priceDays)) return 'price history under 250 days';
    if (!(u.mcap >= E.mcap)) return 'market cap under $2 bn';
    if (isNum(u.dollarVol) && u.dollarVol < E.dollarVol) return 'median daily dollar volume under $10 m';
    if (f.class === 'loss_making') return 'latest fiscal year is a net loss';
    if (f.vp > E.maxVp) return 'fair value over 4 × price: share count or statements do not match the listed share';
    if (isNum(f.dispersion) && f.dispersion > E.maxDispersion) return 'models disagree by more than 100 % of the base value';
    if (!(f.fittedModels >= E.fittedModels)) return 'fewer than 2 models fit the statements';
    if (!(f.confidence >= E.confidence)) return 'confidence under 0.4';
    if (!f.bank && isNum(f.dd) && f.dd < DATA.credit.minDistance) return 'distance to default under 2';
    if (isNum(f.m) && f.m > E.beneishM) return 'statement flag: Beneish M above -1.78';
    if (!f.bank && isNum(f.f) && f.f < E.piotroskiF) return 'statement quality: F-score under 4';
    return null;
  }
  function intrinsicParts(f) {
    var S = DATA.dailyScore, p = S.part;
    return { value: p * lin(f.vp, S.value[0], S.value[1]), expectations: isNum(f.impliedGap) ? p * lin(f.impliedGap, S.expectations[0], S.expectations[1]) : p / 2,
      significance: isNum(f.gapSigma) ? p * lin(f.gapSigma, S.significance[0], S.significance[1]) : 0, agreement: p * lin(isNum(f.dispersion) ? f.dispersion : 1, S.agreement[0], S.agreement[1]) };
  }
  function reasonsFor(u, kind) {
    var f = u.fair, out = [];
    out.push('fair value ' + f.vp.toFixed(2) + ' × price' + (isNum(f.gapSigma) ? ' (' + (f.gapSigma >= 0 ? '+' : '') + f.gapSigma.toFixed(1) + ' σ)' : ''));
    if (isNum(f.impliedGap)) out.push(Math.abs(f.impliedGap) < 0.005 ? 'price needs growth on its recent trend' : 'price needs growth ' + (Math.abs(f.impliedGap) * 100).toFixed(1) + ' pt ' + (f.impliedGap < 0 ? 'below' : 'above') + ' its recent trend');
    if (kind === 'etf' && isNum(f.coverage)) out.push('holdings covered ' + (f.coverage * 100).toFixed(0) + ' %');
    else if (isNum(f.f)) out.push('F-score ' + f.f + (isNum(f.fOf) ? ' of ' + f.fOf : ''));
    return out.slice(0, 3);
  }
  function rank(universe, opts) {
    opts = opts || {};
    var S = DATA.dailyScore, kind = opts.kind === 'etf' ? 'etf' : 'stock', notRanked = [], ok = [];
    (universe || []).forEach(function (u) {
      var why = (!u.fair || !isNum(u.fair.vp)) ? 'no fair value: ' + ((u.fair && u.fair.status) || 'no model fits') : whyNot(u, kind);
      if (why) { notRanked.push({ sym: u.sym, why: why }); return; }
      var parts = intrinsicParts(u.fair), intrinsic = r1(parts.value + parts.expectations + parts.significance + parts.agreement), screening = r1(clamp(isNum(u.screening) ? u.screening : 50, 0, 100));
      ok.push({ u: u, parts: parts, intrinsic: intrinsic, screening: screening, score: r1(S.wScreening * screening + S.wIntrinsic * intrinsic) });
    });
    ok.sort(function (a, b) { return (b.score - a.score) || ((b.u.fair.confidence || 0) - (a.u.fair.confidence || 0)) || ((b.u.mcap || 0) - (a.u.mcap || 0)) || (a.u.sym < b.u.sym ? -1 : a.u.sym > b.u.sym ? 1 : 0); });
    ok.forEach(function (o, i) { o.raw = i + 1; });
    var prev = (opts.previous || []).map(function (p) { return typeof p === 'string' ? { sym: p } : p; }), prevBy = {};
    prev.forEach(function (p) { prevBy[p.sym] = p; });
    var chosen = [], perSector = {}, take = function (o) {
      if (chosen.length >= S.size || chosen.indexOf(o) >= 0) return;
      var sec = o.u.sector || '—';
      if (kind === 'stock' && (perSector[sec] || 0) >= S.sectorCap) return;
      perSector[sec] = (perSector[sec] || 0) + 1; chosen.push(o);
    };
    ok.forEach(function (o) { if (prevBy[o.u.sym] && o.raw <= S.keepRank) take(o); });   // yesterday's names stay to rank 15
    ok.forEach(function (o) { take(o); });
    chosen.sort(function (a, b) { return a.raw - b.raw; });
    var rows = chosen.map(function (o, i) {
      var u = o.u, f = u.fair, p = prevBy[u.sym];
      return { rank: i + 1, sym: u.sym, name: u.name || null, sector: u.sector || null, score: o.score, screening: o.screening, intrinsic: o.intrinsic,
        parts: { value: r1(o.parts.value), expectations: r1(o.parts.expectations), significance: r1(o.parts.significance), agreement: r1(o.parts.agreement) },
        price: rn(u.price, 2), vp: rn(f.vp, 3), fairLow: isNum(f.vpLow) ? rn(f.vpLow * u.price, 2) : null, fairBase: rn(f.vp * u.price, 2), fairHigh: isNum(f.vpHigh) ? rn(f.vpHigh * u.price, 2) : null,
        gapSigma: isNum(f.gapSigma) ? rn(f.gapSigma, 2) : null, impliedGap: isNum(f.impliedGap) ? rn(f.impliedGap, 4) : null, class: f.class || null, label: f.label || null,
        reasons: reasonsFor(u, kind), statementDate: u.statementDate || null,
        change: !opts.previous ? null : !p ? 'new' : !isNum(p.rank) ? 'same' : p.rank > i + 1 ? 'up' : p.rank < i + 1 ? 'down' : 'same' };
    });
    var inList = {}; rows.forEach(function (r) { inList[r.sym] = 1; });
    notRanked.sort(function (a, b) { return a.sym < b.sym ? -1 : 1; });
    return { date: opts.date || null, kind: kind, rankVersion: S.rankVersion, engineVersion: VERSION, universeSize: (universe || []).length, eligible: ok.length, rows: rows,
      ranked: ok.map(function (o) { return { sym: o.u.sym, score: o.score, rank: o.raw }; }),
      left: prev.filter(function (p) { return !inList[p.sym]; }).map(function (p) { return p.sym; }).sort(), notRanked: notRanked, disclaimer: DISCLAIMER };
  }
  // The lists the record measures: every stored list in date order, then today's list only when no list is stored for its
  // date (a rerun on a stored date measures the stored list: a stored list is never rewritten, so neither is its record).
  function recordLists(stored, today) {
    var out = (stored || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (today && !out.some(function (l) { return l.date === today.date; })) out.push(today);
    return out;
  }
  // Measured record: forward return of each stored list against the benchmark. A list younger than the horizon is left out.
  function scoreboard(lists, prices, dates, bench, horizons) {
    var idx = {}; dates.forEach(function (d, i) { idx[d] = i; });
    var H = {}, sorted = lists.filter(function (l) { return idx[l.date] != null && l.rows && l.rows.length; }).sort(function (a, b) { return idx[a.date] - idx[b.date]; });
    (horizons || [1, 5, 21, 63]).forEach(function (h) {
      var ex = [], hits = [];
      sorted.forEach(function (l) {
        var j = idx[l.date] + h; if (j >= dates.length) return;
        var p0 = prices[l.date] || {}, p1 = prices[dates[j]] || {}; if (!(p0[bench] > 0) || !(p1[bench] > 0)) return;
        var b = p1[bench] / p0[bench] - 1, rets = [];
        l.rows.forEach(function (r) { var a = r.price > 0 ? r.price : p0[r.sym]; if (a > 0 && p1[r.sym] > 0) rets.push(p1[r.sym] / a - 1); });
        if (!rets.length) return;
        ex.push(rets.reduce(function (s, v) { return s + v; }, 0) / rets.length - b);
        hits.push(rets.filter(function (v) { return v > b; }).length / rets.length);
      });
      H[h] = { n: ex.length, meanExcess: ex.length ? ex.reduce(function (s, v) { return s + v; }, 0) / ex.length : null, hitRate: hits.length ? hits.reduce(function (s, v) { return s + v; }, 0) / hits.length : null };
    });
    var turns = [];
    for (var i = 1; i < sorted.length; i++) {
      var a = {}, b = {}; sorted[i - 1].rows.forEach(function (r) { a[r.sym] = 1; }); sorted[i].rows.forEach(function (r) { b[r.sym] = 1; });
      turns.push(Math.max(Object.keys(b).filter(function (s) { return !a[s]; }).length, Object.keys(a).filter(function (s) { return !b[s]; }).length));
    }
    // Per list: equal-weight return, benchmark return, excess and hit at each horizon; null while the list is younger than it.
    var hz = horizons || [1, 5, 21, 63];
    function fwd(l, h) {
      var j = idx[l.date] + h; if (j >= dates.length) return null;
      var p0 = prices[l.date] || {}, p1 = prices[dates[j]] || {}; if (!(p0[bench] > 0) || !(p1[bench] > 0)) return null;
      var b = p1[bench] / p0[bench] - 1, rets = [];
      l.rows.forEach(function (r) { var a = r.price > 0 ? r.price : p0[r.sym]; if (a > 0 && p1[r.sym] > 0) rets.push(p1[r.sym] / a - 1); });
      if (!rets.length) return null;
      var m = rets.reduce(function (s, v) { return s + v; }, 0) / rets.length;
      return { ret: m, bench: b, excess: m - b, hit: rets.filter(function (v) { return v > b; }).length / rets.length, priced: rets.length };
    }
    var perList = sorted.map(function (l) {
      var o = { date: l.date, rankVersion: l.rankVersion || null, names: l.rows.length, h: {} };
      hz.forEach(function (h) { o.h[h] = fwd(l, h); }); return o;
    }).reverse();
    // Growth of 1 held in the list in force each day (the latest stored list dated on or before it) against the same in the benchmark.
    var cumulative = [];
    if (sorted.length) {
      var g = 1, gb = 1, k = 0;
      cumulative.push({ date: sorted[0].date, list: 1, bench: 1, diff: 0 });
      for (var t = idx[sorted[0].date] + 1; t < dates.length; t++) {
        while (k + 1 < sorted.length && idx[sorted[k + 1].date] <= t - 1) k++;
        var d0 = dates[t - 1], d1 = dates[t], q0 = prices[d0] || {}, q1 = prices[d1] || {};
        if (!(q0[bench] > 0) || !(q1[bench] > 0)) continue;
        var rr = []; sorted[k].rows.forEach(function (r) { if (q0[r.sym] > 0 && q1[r.sym] > 0) rr.push(q1[r.sym] / q0[r.sym] - 1); });
        if (!rr.length) continue;
        g *= 1 + rr.reduce(function (s, v) { return s + v; }, 0) / rr.length; gb *= q1[bench] / q0[bench];
        cumulative.push({ date: d1, list: g, bench: gb, diff: g - gb });
      }
    }
    return { lists: sorted.length, since: sorted.length ? sorted[0].date : null, horizons: H, perList: perList, cumulative: cumulative, turnover: turns.length ? turns.reduce(function (s, v) { return s + v; }, 0) / turns.length : null, benchmark: bench, disclaimer: DISCLAIMER };
  }

  return {
    VERSION: VERSION, DISCLAIMER: DISCLAIMER, data: DATA,
    models: {
      options: { normCdf: normCdf, d1d2: d1d2, bsCall: bsCall, bsPut: bsPut, greeks: greeks, impliedVol: impliedVol },
      valuation: { dcf3: dcf3, equityPerShare: equityPerShare, residualIncome: residualIncome, ddm2: ddm2, epv: epv, graham: graham },
      implied: { growth: impliedGrowth, roe: impliedRoe },
      growth: { cash: cashGrowth },
      credit: { merton: merton },
      vol: { hist: volHist, ewma: volEwma, garch: volGarch, regime: volRegime, beta: beta },
      distribution: { quantile: quantile, probBelow: probBelow },
      statements: { normalise: normalise, fillFeedGaps: fillFeedGaps },
      quality: { piotroski: piotroski, beneish: beneish },
      costOfCapital: { run: costOfCapital },
      fairValue: { run: run },
      peers: { multiples: peerMultiples, quartiles: quart },
      etf: { lookThrough: lookThrough },
      daily: { rank: rank, scoreboard: scoreboard, recordLists: recordLists, whyNot: whyNot, intrinsicParts: intrinsicParts }
    }
  };
});
