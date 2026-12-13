#!/usr/bin/env node
/**
 * test-fin-fairvalue.mjs — gate of fin-fairvalue.js (PRD-FIN-FAIR-VALUE §9). Node, no network.
 *   V1  Black-Scholes reproduces the owner video: 738.82 / 739 / 14.2 % / 29 d / 4.2 % -> 12.95; 22 d -> 11.13;
 *       12.96 inverts to 14.21 %
 *   V2  put-call parity and greeks against finite differences on seeded inputs
 *   V3  DCF, residual income, DDM and EPV equal their closed forms
 *   V4  round trip: the growth / ROE implied by a model's own value is the growth / ROE put in
 *   V5  Merton: both equations hold to 1e-8; more debt = smaller distance to default
 *   V6  class rules: a bank is not put through DCF, EPV or Merton; a buyback-shrunk book is not put through
 *       residual income; a missing input is named
 *   V8  every DATA value has a source and a date; every output carries the disclaimer; no advice word
 *   V9  ETF look-through: hand value, coverage floor, uncovered holdings counted at 1.00
 *   V10 the daily rank is deterministic, caps a sector at 3, keeps yesterday's names to rank 15, and never lists
 *       an ineligible ticker
 *   V13 scoreboard arithmetic on a hand fixture; a list younger than the horizon is left out, not counted as 0
 *   V14 per-list rows (excess, return, hit per horizon; null when too young) and the growth of 1 in the list in force vs SPY
 *   V16 peer multiples: sector quartiles of P/E, P/B, EV/EBIT, self excluded, caps, at least 5 peers
 *   V17 run(): multiples = mean over usable multiples of the value at Q1/median/Q3; banks P/E and P/B only
 *   V15 the record measures the stored lists: a rerun on a stored date never replaces the stored list
 *   V7  GARCH(1,1) recovers seeded (omega, alpha, beta) within 15 %; alpha + beta < 1 on every fit; forecast and
 *       long-run value follow the fitted parameters; fewer than 250 returns -> no fit, the count named
 *   V21 volatility regime: latest 63-day value against the median of every rolling 63-day value
 *   V23 share class: BRK.B shares in Class B (the feed counts Class A equivalents)
 *   V22 TTM: a newer trailing-twelve-month flow and a newer quarter-end balance replace the fiscal-year value line by
 *       line; an older or equal TTM is ignored; a TTM line outside 0.5-2 x the fiscal year is not used; growth, F and M
 *       stay on fiscal years; asOf, basis and ttmLines say what was used
 * Run: node tools/test-fin-fairvalue.mjs   (exit 1 on any failure)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let F;
try { F = require(resolve(ROOT, 'fin-fairvalue.js')); } catch (e) { console.log('FIN FAIR VALUE: FAIL — fin-fairvalue.js does not load: ' + e.message); process.exit(1); }

let pass = 0; const fails = [];
const ok = (id, c, m) => { if (c) pass++; else fails.push(id + ' ' + m); };
const near = (id, got, want, tol, m) => ok(id, typeof got === 'number' && Math.abs(got - want) <= tol, `${m}: got ${got}, want ${want} ± ${tol}`);
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const M = F.models;

/* ── V1 ── */
near('V1', M.options.bsCall(738.82, 739, 0.142, 29 / 365, 0.042), 12.95, 0.01, 'video call price');
near('V1', M.options.bsCall(738.82, 739, 0.142, 22 / 365, 0.042), 11.13, 0.01, 'video, one week less');
near('V1', M.options.impliedVol(12.96, 738.82, 739, 29 / 365, 0.042, 'call'), 0.1421, 0.0002, 'video price inverted');
ok('V1', M.options.impliedVol(0.0001, 100, 300, 0.1, 0.03, 'call') === null || M.options.impliedVol(0.0001, 100, 300, 0.1, 0.03, 'call') > 0, 'a far strike does not throw');

/* ── V2 ── */
for (let i = 0; i < 200; i++) {
  const S = 20 + rnd() * 500, K = S * (0.6 + rnd() * 0.8), s = 0.08 + rnd() * 0.7, T = 0.02 + rnd() * 2, r = rnd() * 0.08;
  const c = M.options.bsCall(S, K, s, T, r), p = M.options.bsPut(S, K, s, T, r);
  ok('V2', Math.abs(c - p - (S - K * Math.exp(-r * T))) < 1e-8 * Math.max(1, S), `parity at S ${S.toFixed(2)} K ${K.toFixed(2)}: ${c - p - (S - K * Math.exp(-r * T))}`);
  if (i < 40) {
    const g = M.options.greeks(S, K, s, T, r, 'call'), h = S * 1e-4;
    const dFd = (M.options.bsCall(S + h, K, s, T, r) - M.options.bsCall(S - h, K, s, T, r)) / (2 * h);
    const vFd = (M.options.bsCall(S, K, s + 1e-5, T, r) - M.options.bsCall(S, K, s - 1e-5, T, r)) / 2e-5;
    ok('V2', Math.abs(g.delta - dFd) < 1e-4, `delta ${g.delta} vs ${dFd}`);
    ok('V2', Math.abs(g.vega - vFd) < 1e-3 * Math.max(1, vFd), `vega ${g.vega} vs ${vFd}`);
  }
}

/* ── V3 closed forms ── */
// growth equal to the terminal growth in every year = Gordon on next year's cash flow
near('V3', M.valuation.dcf3({ fcf0: 100, g1: 0.03, gT: 0.03, k: 0.09 }), 100 * 1.03 / (0.09 - 0.03), 1e-6, 'DCF with one growth rate');
ok('V3', M.valuation.dcf3({ fcf0: 100, g1: 0.05, gT: 0.09, k: 0.09 }) === null, 'DCF refuses terminal growth >= discount rate');
// ROE equal to the cost of equity = book value, whatever the payout
near('V3', M.valuation.residualIncome({ bvps: 50, roe: 0.10, ke: 0.10, payout: 0.4, years: 10 }), 50, 1e-9, 'residual income at ROE = ke');
ok('V3', M.valuation.residualIncome({ bvps: 50, roe: 0.20, ke: 0.10, payout: 0.4, years: 10 }) > 50, 'ROE above ke is worth more than book');
// one year of excess return, by hand: 50 + (0.20-0.10)*50/1.10
near('V3', M.valuation.residualIncome({ bvps: 50, roe: 0.20, ke: 0.10, payout: 1, years: 1 }), 50 + 5 / 1.1, 1e-9, 'residual income, one year');
near('V3', M.valuation.ddm2({ dps: 2, g1: 0.04, gT: 0.04, ke: 0.09 }), 2 * 1.04 / (0.09 - 0.04), 1e-6, 'DDM with one growth rate');
near('V3', M.valuation.epv({ ebit: 200, tax: 0.25, k: 0.10, debt: 300, cash: 100, shares: 10 }), (200 * 0.75 / 0.10 - 300 + 100) / 10, 1e-9, 'EPV by hand');
near('V3', M.valuation.equityPerShare(1500, 300, 100, 10), 130, 1e-9, 'EV to equity per share');

/* ── V4 round trips ── */
for (const g of [-0.10, 0, 0.05, 0.15]) {
  const ev = M.valuation.dcf3({ fcf0: 80, g1: g, gT: 0.03, k: 0.095 }), px = M.valuation.equityPerShare(ev, 200, 50, 12);
  near('V4', M.implied.growth({ price: px, fcf0: 80, gT: 0.03, k: 0.095, debt: 200, cash: 50, shares: 12 }), g, 1e-6, `implied growth of g ${g}`);
}
for (const roe of [0.06, 0.12, 0.25]) {
  const v = M.valuation.residualIncome({ bvps: 40, roe, ke: 0.10, payout: 0.5, years: 10 });
  near('V4', M.implied.roe({ price: v, bvps: 40, ke: 0.10, payout: 0.5, years: 10 }), roe, 1e-6, `implied ROE of ${roe}`);
}
ok('V4', M.implied.growth({ price: 1e9, fcf0: 80, gT: 0.03, k: 0.095, debt: 200, cash: 50, shares: 12 }) === null, 'a price no growth in range explains returns null');

/* ── V5 Merton ── */
{
  const E = 2100, sE = 0.35, D = 750, r = 0.05, T = 1, m = M.credit.merton({ equity: E, sigmaE: sE, debt: D, r, T });
  const N = M.options.normCdf, d1 = (Math.log(m.assets / D) + (r + m.sigmaA ** 2 / 2) * T) / (m.sigmaA * Math.sqrt(T)), d2 = d1 - m.sigmaA * Math.sqrt(T);
  ok('V5', Math.abs(m.assets * N(d1) - D * Math.exp(-r * T) * N(d2) - E) / E < 1e-8, 'equity equation residual');
  ok('V5', Math.abs(N(d1) * m.sigmaA * m.assets - sE * E) / (sE * E) < 1e-8, 'volatility equation residual');
  ok('V5', m.sigmaA < sE && m.assets > E, `assets ${m.assets} > equity, asset sigma ${m.sigmaA} < equity sigma`);
  const m2 = M.credit.merton({ equity: E, sigmaE: sE, debt: 3 * D, r, T });
  ok('V5', m2.dd < m.dd, `three times the debt: DD ${m2.dd} < ${m.dd}`);
  ok('V5', M.credit.merton({ equity: E, sigmaE: sE, debt: 0, r, T }) === null, 'no debt = no Merton result');
}

/* ── fixtures: statements in the gateway/job shape ── */
const yrs = ['2023-12-31', '2024-12-31', '2025-12-31'];
const ser = (a) => a.map((v, i) => ({ asOf: yrs[i], v }));
const STEADY = { sym: 'STDY', currency: 'USD', annual: {
  TotalRevenue: ser([1000, 1080, 1160]), EBIT: ser([200, 215, 232]), NetIncome: ser([140, 150, 162]), FreeCashFlow: ser([120, 130, 141]),
  OperatingCashFlow: ser([170, 182, 196]), CapitalExpenditure: ser([-50, -52, -55]), StockholdersEquity: ser([800, 870, 940]),
  TotalDebt: ser([300, 300, 300]), CashAndCashEquivalents: ser([100, 110, 120]), TotalAssets: ser([1600, 1700, 1800]),
  TotalLiabilitiesNetMinorityInterest: ser([800, 830, 860]), CurrentAssets: ser([500, 520, 540]), CurrentLiabilities: ser([300, 310, 320]),
  LongTermDebt: ser([250, 250, 250]), CashDividendsPaid: ser([-56, -60, -65]), OrdinarySharesNumber: ser([100, 100, 100]),
  InterestExpense: ser([15, 15, 15]), TaxProvision: ser([45, 48, 52]), PretaxIncome: ser([185, 198, 214]), GrossProfit: ser([400, 432, 464]) } };
const BANK = { sym: 'BNK', currency: 'USD', annual: {
  TotalRevenue: ser([500, 520, 540]), NetIncome: ser([120, 126, 132]), FreeCashFlow: ser([900, -400, 700]), StockholdersEquity: ser([1000, 1060, 1120]),
  TotalDebt: ser([50, 50, 50]), CashAndCashEquivalents: ser([400, 400, 400]), TotalAssets: ser([12000, 12500, 13000]),
  TotalLiabilitiesNetMinorityInterest: ser([11000, 11440, 11880]), TotalDeposits: ser([9000, 9300, 9600]), NetInterestIncome: ser([350, 364, 378]),
  CashDividendsPaid: ser([-48, -50, -53]), OrdinarySharesNumber: ser([200, 200, 200]), TaxProvision: ser([30, 32, 33]), PretaxIncome: ser([150, 158, 165]) } };
const BUYBACK = JSON.parse(JSON.stringify(STEADY)); BUYBACK.sym = 'BYBK'; BUYBACK.annual.StockholdersEquity = ser([200, 160, 130]);
const NOEBIT = JSON.parse(JSON.stringify(STEADY)); NOEBIT.sym = 'NOEB'; delete NOEBIT.annual.EBIT;

/* ── V6 ── */
const sS = M.statements.normalise(STEADY), sB = M.statements.normalise(BANK), sY = M.statements.normalise(BUYBACK), sN = M.statements.normalise(NOEBIT);
ok('V6', sS.class === 'steady', `steady fixture class is ${sS.class}`);
ok('V6', sB.class === 'bank', `bank fixture class is ${sB.class}`);
ok('V6', sY.flags.includes('buyback_distorted'), `buyback fixture flags: ${sY.flags}`);
near('V6', sS.latest.eps, 1.62, 1e-9, 'EPS from the statements'); near('V6', sS.latest.roe, 162 / 940, 1e-9, 'ROE from the statements');
near('V6', sS.growth.fcf3, Math.pow(141 / 120, 1 / 2) - 1, 1e-9, 'FCF growth over the years given');
const mkt = (px, sigma) => ({ price: px, sigma, beta: 1, rf: 0.05, erp: 0.0446 });
const fvS = M.fairValue.run(sS, mkt(20, 0.25)), fvB = M.fairValue.run(sB, mkt(8, 0.25)), fvY = M.fairValue.run(sY, mkt(20, 0.25)), fvN = M.fairValue.run(sN, mkt(20, 0.25));
const mod = (fv, id) => fv.models.find((m) => m.id === id);
ok('V6', mod(fvS, 'dcf').fit && mod(fvS, 'ri').fit && mod(fvS, 'epv').fit, 'steady: DCF, residual income and EPV fit');
ok('V6', !mod(fvB, 'dcf').fit && /bank/.test(mod(fvB, 'dcf').reason) && !mod(fvB, 'epv').fit && fvB.credit === null && /bank/.test(fvB.creditReason), 'bank: DCF, EPV and Merton are off with the reason');
ok('V6', mod(fvB, 'ri').fit && mod(fvB, 'ri').weight >= 0.5, 'bank: residual income carries the weight');
ok('V6', !mod(fvY, 'ri').fit && /buyback/.test(mod(fvY, 'ri').reason), 'shrunk book: residual income is off with the reason');
ok('V6', !mod(fvN, 'epv').fit && mod(fvN, 'epv').missing.includes('EBIT'), 'missing EBIT is named');
ok('V6', fvS.range.low <= fvS.range.base && fvS.range.base <= fvS.range.high, `range ordered: ${JSON.stringify(fvS.range)}`);
ok('V6', Math.abs(fvS.models.filter((m) => m.fit).reduce((a, m) => a + m.weight, 0) - 1) < 1e-9, 'fitted weights sum to 1');
near('V6', fvS.gapSigma, Math.log(fvS.range.base / 20) / 0.25, 1e-9, 'gap in sigma');
ok('V6', ['below range', 'inside range', 'above range', 'near the range edge'].includes(fvS.label), `label "${fvS.label}"`);
ok('V6', fvS.implied && typeof fvS.implied.growth === 'number' && typeof fvS.implied.actualGrowth === 'number', 'implied and actual growth both present');

/* ── V6b: findings of the first full run (2026-12-05, 503 names) ── */
{
  // a low-beta payer: the high case must not explode when the discount rate nears the terminal growth
  const lowBeta = M.fairValue.run(sS, { price: 20, sigma: 0.2, beta: 0.4, rf: 0.05, erp: 0.0446 });
  ok('V6b', lowBeta.models.filter((m) => m.fit).every((m) => m.high <= 2.5 * m.base), `high case within 2.5 × base: ${lowBeta.models.filter((m) => m.fit).map((m) => m.id + ' ' + (m.high / m.base).toFixed(1)).join(', ')}`);
  // profit but no free cash flow (REIT, utility) is capital-heavy, not loss-making
  const CAPEX = JSON.parse(JSON.stringify(STEADY)); CAPEX.sym = 'CPX'; CAPEX.annual.FreeCashFlow = ser([-40, -60, -30]);
  const sC = M.statements.normalise(CAPEX), fvC = M.fairValue.run(sC, mkt(20, 0.25));
  ok('V6b', sC.class === 'capital_heavy', `profit with negative free cash flow is class ${sC.class}`);
  ok('V6b', !mod(fvC, 'dcf').fit && mod(fvC, 'ri').fit && mod(fvC, 'ddm').fit, 'capital-heavy: DCF off, residual income and dividends on');
  const LOSS = JSON.parse(JSON.stringify(STEADY)); LOSS.annual.NetIncome = ser([-10, -20, -5]);
  ok('V6b', M.statements.normalise(LOSS).class === 'loss_making', 'a net loss is loss-making');
  // a cash-flow jump on flat sales is not a growth rate (ZTS in the first run: 25 % a year carried for five years, 3.9 × price)
  const JUMP = JSON.parse(JSON.stringify(STEADY)); JUMP.annual.FreeCashFlow = ser([40, 90, 141]);
  const g1 = mod(M.fairValue.run(M.statements.normalise(JUMP), mkt(20, 0.25)), 'dcf').inputs.g1, rev3 = Math.pow(1160 / 1000, 1 / 2) - 1;
  ok('V6b', g1 <= rev3 + 0.03 + 1e-12, `explicit growth ${(g1 * 100).toFixed(1)} % is held to sales growth + 3 points (${((rev3 + 0.03) * 100).toFixed(1)} %)`);
  // V6c (engine 1.5.0): a cash-flow trend below sales growth is a capex year or a one-off, not the earning power (MSFT capex 28 → 116 bn, KO one-off payment)
  { const LOW = JSON.parse(JSON.stringify(STEADY)); LOW.annual.FreeCashFlow = ser([141, 120, 100]);
    const sL = M.statements.normalise(LOW), fvL = M.fairValue.run(sL, mkt(20, 0.25)), d = mod(fvL, 'dcf'), rev3 = Math.pow(1160 / 1000, 1 / 2) - 1;
    ok('V6c', sL.growth.fcf3 < 0 && d.fit && Math.abs(d.inputs.g1 - rev3) < 1e-12, `FCF trend ${(sL.growth.fcf3 * 100).toFixed(1)} % under sales ${(rev3 * 100).toFixed(1)} %: DCF growth = sales growth (${d.fit ? (d.inputs.g1 * 100).toFixed(1) : 'off'} %)`);
    ok('V6c', fvL.implied && Math.abs(fvL.implied.actualGrowth - d.inputs.g1) < 1e-12, `the implied block's trend is the DCF's growth (${fvL.implied && fvL.implied.actualGrowth} vs ${d.inputs && d.inputs.g1})`);
    const cg = M.growth && M.growth.cash;
    ok('V6c', typeof cg === 'function' && cg({ fcf3: 0.05, revenue3: null }) === 0.05 && cg({ fcf3: null, revenue3: 0.04 }) === 0.04 && Math.abs(cg({ fcf3: 0.20, revenue3: 0.05 }) - 0.08) < 1e-12 && cg({ fcf3: -0.30, revenue3: -0.20 }) === -0.10 && cg({ fcf3: null, revenue3: null }) === null,
      'cashGrowth: FCF only, sales only, capped at sales + 3 pt, clamped at the floor, nothing → null'); }
  // V6d (engine 1.6.0): the dividend model only where dividends are most of the payout (DDM was the lowest model in 104 of 106 low-payout names over the disagreement limit)
  { const pay = (base, d) => { const x = JSON.parse(JSON.stringify(base)); x.annual.CashDividendsPaid = ser(d); return x; };
    const lowS = M.statements.normalise(pay(STEADY, [-28, -30, -32])), low = mod(M.fairValue.run(lowS, mkt(20, 0.25)), 'ddm');
    ok('V6d', !low.fit && /pays out 20 % of its profit/.test(low.reason || ''), `payout ${(lowS.latest.payout * 100).toFixed(0)} %: DDM off with the reason in words ("${low.reason}")`);
    const hi = mod(M.fairValue.run(M.statements.normalise(pay(STEADY, [-90, -94, -97])), mkt(20, 0.25)), 'ddm');
    ok('V6d', hi.fit, `payout 60 %: DDM fits (${hi.reason})`);
    const bk = mod(M.fairValue.run(M.statements.normalise(pay(BANK, [-36, -38, -40])), mkt(20, 0.25)), 'ddm');
    ok('V6d', bk.fit, `a bank paying out 30 % keeps DDM (${bk.reason})`);
    ok('V6d', F.data.classRules.ddmMinPayout === 0.4, `the floor is data, 40 % (${F.data.classRules.ddmMinPayout})`); }
  // steady growth is not a cycle
  const GROW = JSON.parse(JSON.stringify(STEADY)); GROW.annual.EBIT = ser([100, 300, 900]);
  const DIP = JSON.parse(JSON.stringify(STEADY)); DIP.annual.EBIT = ser([900, 100, 600]);
  ok('V6b', M.statements.normalise(GROW).class === 'steady' && M.statements.normalise(DIP).class === 'cyclical', 'a grower is steady, a down year with a wide spread is cyclical');
}

/* ── V8 ── */
{
  const src = F.data.sources, need = [];
  (function walk(o, p) { for (const k of Object.keys(o)) { if (k === 'sources') continue; const q = p ? p + '.' + k : k; if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) walk(o[k], q); else need.push(q); } })(F.data, '');
  const covered = (path) => Object.keys(src).some((s) => path === s || path.startsWith(s + '.'));
  const bare = need.filter((p) => !covered(p));
  ok('V8', bare.length === 0, `DATA values without a source: ${bare.slice(0, 6).join(', ')}`);
  ok('V8', Object.values(src).every((s) => s.source && s.asOf), 'every source has source + asOf');
  ok('V8', fvS.disclaimer === F.DISCLAIMER && F.DISCLAIMER.length > 40, 'fair value carries the disclaimer');
  const text = readFileSync(resolve(ROOT, 'fin-fairvalue.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const words = (text.match(/'[^'\n]*'|"[^"\n]*"/g) || []).filter((s) => /\b(buy|sell|pick|recommend\w*|target price)\b/i.test(s));
  ok('V8', words.length === 0, `advice words in strings: ${words.slice(0, 3).join(' ')}`);
}

/* ── V9 ETF ── */
{
  const h = [{ sym: 'A', weight: 50 }, { sym: 'B', weight: 30 }, { sym: 'C', weight: 20 }];
  const fv = { A: { vp: 1.2, vpLow: 1.0, vpHigh: 1.4, impliedGap: -0.06 }, B: { vp: 0.8, vpLow: 0.7, vpHigh: 0.9, impliedGap: 0.12 } };
  const e = M.etf.lookThrough(h, fv);
  near('V9', e.vp, 0.5 * 1.2 + 0.3 * 0.8 + 0.2 * 1.0, 1e-9, 'look-through V/P, uncovered at 1.00');
  near('V9', e.coverage, 0.8, 1e-9, 'coverage by weight'); near('V9', e.shareFarAbove, 0.3, 1e-9, 'weight priced far above the trend');
  ok('V9', M.etf.lookThrough(h, { A: fv.A }).status === 'not enough coverage', 'coverage under 60 % is refused');
  near('V9', M.etf.lookThrough(h, { A: fv.A, B: { vp: 900 }, C: { vp: 1.1 } }).vp, 0.5 * 1.2 + 0.3 * 1.0 + 0.2 * 1.1, 1e-9, 'a holding valued over 4 × its price counts as uncovered');
  ok('V9', M.etf.lookThrough([], fv).status === 'not valued: no equity holdings', 'no holdings = not valued');
}

/* ── V10 daily rank ── */
{
  const row = (sym, sector, screening, vp, gap, extra) => Object.assign({ sym, sector, kind: 'stock', screening, price: 100, mcap: 5e10, dollarVol: 5e8, priceDays: 400,
    statementAgeMonths: 4, fiscalYears: 4, fair: { vp, gapSigma: gap, dispersion: 0.4, impliedGap: -0.02, fittedModels: 3, confidence: 0.7, dd: 6, bank: false, f: 6, m: -2.5 } }, extra || {});
  const U = [];
  for (let i = 0; i < 8; i++) U.push(row('T' + i, 'Tech', 90 - i, 1.3, 1.0));
  for (let i = 0; i < 8; i++) U.push(row('E' + i, 'Energy', 70 - i, 1.2, 0.8));
  for (let i = 0; i < 8; i++) U.push(row('H' + i, 'Health', 60 - i, 1.1, 0.5));
  for (let i = 0; i < 8; i++) U.push(row('S' + i, 'Staples', 50 - i, 1.0, 0.2));
  U.push(row('STALE', 'Util', 99, 1.5, 2, { statementAgeMonths: 20 }));
  U.push(row('TINY', 'Util', 99, 1.5, 2, { mcap: 5e8 }));
  U.push(row('WEAK', 'Util', 99, 1.5, 2, { fair: { vp: 1.5, gapSigma: 2, dispersion: 0.4, impliedGap: 0, fittedModels: 3, confidence: 0.7, dd: 1.2, bank: false, f: 6, m: -2.5 } }));
  U.push(row('WIDE', 'Util', 99, 1.5, 2, { fair: { vp: 1.5, gapSigma: 2, dispersion: 1.2, impliedGap: 0, fittedModels: 3, confidence: 0.7, dd: 6, bank: false, f: 6, m: -2.5 } }));
  U.push(row('BIGV', 'Util', 99, 9, 2));
  U.push(row('BANKF', 'Util', 10, 0.9, 0, { fair: { vp: 0.9, gapSigma: 0, dispersion: 0.4, impliedGap: 0, fittedModels: 2, confidence: 0.7, dd: null, bank: true, f: 2, m: null } }));
  U.push(row('LOSS', 'Util', 99, 1.5, 2, { fair: { vp: 1.5, gapSigma: 2, dispersion: 0.4, impliedGap: -0.45, fittedModels: 2, confidence: 0.7, dd: 6, bank: false, f: 5, m: null, class: 'loss_making' } }));
  const a = M.daily.rank(U, { date: '2026-12-07', kind: 'stock' }), b = M.daily.rank(U.slice().reverse(), { date: '2026-12-07', kind: 'stock' });
  ok('V10', JSON.stringify(a) === JSON.stringify(b), 'same universe in another order gives the same list');
  ok('V10', a.rows.length === 10, `10 rows: ${a.rows.length}`);
  const bySector = {}; a.rows.forEach((r) => { bySector[r.sector] = (bySector[r.sector] || 0) + 1; });
  ok('V10', Math.max(...Object.values(bySector)) <= 3, `sector cap: ${JSON.stringify(bySector)}`);
  ok('V10', !a.rows.some((r) => ['STALE', 'TINY', 'WEAK', 'WIDE', 'BIGV'].includes(r.sym)), 'no ineligible ticker in the list');
  const why = Object.fromEntries(a.notRanked.map((r) => [r.sym, r.why]));
  ok('V10', /statements/.test(why.STALE) && /market cap/.test(why.TINY) && /default/.test(why.WEAK), `reasons: ${JSON.stringify(why)}`);
  ok('V10', /disagree/.test(why.WIDE) && /4 × price/.test(why.BIGV) && !why.BANKF, `models that disagree and a mismatched share count are not ranked; the F-score is not applied to a bank: ${why.WIDE} | ${why.BIGV} | ${why.BANKF}`);
  ok('V10', /net loss/.test(why.LOSS || ''), `a company whose latest year is a net loss is not ranked (KHC, first stored list): ${why.LOSS}`);
  ok('V10', a.rows.every((r) => !/implies/.test(r.reasons.join(' ')) && r.reasons.some((x) => /needs growth .* (below|above) its recent trend|on its recent trend/.test(x))), `the expectations reason reads as a sentence: ${a.rows[0].reasons.join(' | ')}`);
  ok('V10', a.rows.every((r) => r.score >= 0 && r.score <= 100 && Math.abs(r.score - (0.5 * r.screening + 0.5 * r.intrinsic)) < 0.051), 'score = half screening, half intrinsic');
  ok('V10', a.rows.every((r, i) => r.rank === i + 1) && a.rows.every((r) => r.reasons.length >= 1 && r.reasons.length <= 3), 'ranks 1..10 and 1 to 3 reasons');
  // hysteresis: yesterday's name that now sits at rank 12 stays; one at rank 20 leaves
  const flat = a.ranked.map((r) => r.sym), keep = flat[11], drop = flat[19];
  const c = M.daily.rank(U, { date: '2026-12-08', kind: 'stock', previous: [keep, drop] });
  ok('V10', c.rows.some((r) => r.sym === keep) && !c.rows.some((r) => r.sym === drop), `hysteresis: ${keep} (rank 12) stays, ${drop} (rank 20) leaves`);
  ok('V10', c.rows.find((r) => r.sym === keep).change === 'same' && c.rows.some((r) => r.change === 'new'), 'change markers set against yesterday');
  ok('V10', a.rankVersion === F.data.dailyScore.rankVersion && a.disclaimer === F.DISCLAIMER, 'list carries its rank version and the disclaimer');
}

/* ── V13 scoreboard ── */
{
  const lists = [
    { date: 'D1', rows: [{ sym: 'A', price: 100 }, { sym: 'B', price: 50 }] },
    { date: 'D2', rows: [{ sym: 'A', price: 110 }, { sym: 'C', price: 20 }] },
    { date: 'D3', rows: [{ sym: 'C', price: 22 }] }];
  const px = { D1: { A: 100, B: 50, C: 20, SPY: 400 }, D2: { A: 110, B: 45, C: 20, SPY: 404 }, D3: { A: 121, B: 45, C: 22, SPY: 408.04 } };
  const dates = ['D1', 'D2', 'D3'];
  const s = M.daily.scoreboard(lists, px, dates, 'SPY', [1]);
  // D1: A +10 %, B -10 % = 0 %, SPY +1 % -> -1 %; D2: A +10 %, C +10 % = +10 %, SPY +1 % -> +9 %; D3 has no next day
  near('V13', s.horizons[1].meanExcess, (-0.01 + 0.09) / 2, 1e-9, 'mean excess return at 1 day');
  ok('V13', s.horizons[1].n === 2, `2 lists counted at 1 day, the newest left out: ${s.horizons[1].n}`);
  near('V13', s.horizons[1].hitRate, (1 / 2 + 2 / 2) / 2, 1e-9, 'hit rate');
  near('V13', s.turnover, (1 + 1) / 2, 1e-9, 'names replaced per list');
}

/* ── V14 per-list record and the growth of 1 against SPY ── */
{
  const lists = [
    { date: 'D1', rankVersion: '1.0.0', rows: [{ sym: 'A', price: 100 }, { sym: 'B', price: 50 }] },
    { date: 'D2', rankVersion: '1.1.0', rows: [{ sym: 'A', price: 110 }, { sym: 'C', price: 20 }] },
    { date: 'D3', rankVersion: '1.1.0', rows: [{ sym: 'C', price: 22 }] }];
  const px = { D1: { A: 100, B: 50, C: 20, SPY: 400 }, D2: { A: 110, B: 45, C: 20, SPY: 404 }, D3: { A: 121, B: 45, C: 22, SPY: 408.04 }, D4: { C: 22, SPY: 408.04 } };
  const s = M.daily.scoreboard(lists, px, ['D1', 'D2', 'D3', 'D4'], 'SPY', [1, 2]);
  const P = s.perList || [];
  ok('V14', P.length === 3 && P.map((l) => l.date).join() === 'D3,D2,D1', `one row per stored list, newest first: ${P.map((l) => l.date).join()}`);
  const d1 = P.find((l) => l.date === 'D1') || { h: {} }, d3 = P.find((l) => l.date === 'D3') || { h: {} };
  near('V14', d1.h[1] && d1.h[1].excess, -0.01, 1e-9, 'D1 at 1 day: 0 % against SPY +1 %');
  near('V14', d1.h[1] && d1.h[1].hit, 0.5, 1e-9, 'D1 at 1 day: 1 of 2 names above SPY');
  near('V14', d1.h[2] && d1.h[2].ret, ((121 / 100 - 1) + (45 / 50 - 1)) / 2, 1e-9, 'D1 at 2 days: equal-weight return');
  ok('V14', d1.names === 2 && d1.rankVersion === '1.0.0', `D1 names and rank: ${d1.names} ${d1.rankVersion}`);
  ok('V14', d3.h[2] === null, `D3 at 2 days is not measurable yet (null, not 0): ${JSON.stringify(d3.h[2])}`);
  const C = s.cumulative || [];
  ok('V14', C.length === 4 && C[0].date === 'D1' && C[0].diff === 0, `growth line starts at the first list at 0: ${JSON.stringify(C[0])}`);
  near('V14', C[2] && C[2].list, 1.0 * 1.1, 1e-9, 'growth of 1 in the list in force, D1 to D3');
  near('V14', C[2] && C[2].bench, 1.01 * 1.01, 1e-9, 'growth of 1 in SPY, D1 to D3');
  near('V14', C[3] && C[3].diff, 1.1 * 1.0 - 1.0201, 1e-9, 'D4: the D3 list held one more day (C flat), SPY flat');
}

/* ── V15 the record measures the stored lists: a rerun on a stored date never replaces the stored list ── */
{
  const stored = [{ date: 'D2', rankVersion: '1.0.0', rows: [{ sym: 'K' }] }, { date: 'D1', rankVersion: '1.0.0', rows: [{ sym: 'A' }] }];
  const rerun = { date: 'D2', rankVersion: '1.1.0', rows: [{ sym: 'Z' }] }, fresh = { date: 'D3', rankVersion: '1.1.0', rows: [{ sym: 'Z' }] };
  const fn = M.daily.recordLists || (() => []);
  const a = fn(stored, rerun), b = fn(stored, fresh), c = fn([], fresh);
  ok('V15', a.length === 2 && a.map((l) => l.date).join() === 'D1,D2', `rerun on a stored date: 2 lists, date order (${a.map((l) => l.date)})`);
  ok('V15', a[1] && a[1].rankVersion === '1.0.0' && a[1].rows[0].sym === 'K', `rerun on a stored date measures the stored list, not the rerun (${a[1] && a[1].rankVersion} ${a[1] && a[1].rows[0].sym})`);
  ok('V15', b.length === 3 && b[2] === fresh, `a new date adds today's list last (${b.map((l) => l.date)})`);
  ok('V15', c.length === 1 && c[0] === fresh, 'no stored list: today alone');
}

/* ── V16 peer multiples: quartiles over the other names of the sector ── */
{
  const R = [{ sym: 'X', sector: 'Tech', price: 50, eps: 1, bvps: 25, ebit: 10, shares: 1, debt: 0, cash: 0 }];
  [10, 12, 14, 16, 18, 20].forEach((pe, i) => R.push({ sym: 'P' + i, sector: 'Tech', price: pe, eps: 1, bvps: pe / 2, ebit: i < 4 ? pe / 8 : null, shares: 1, debt: 0, cash: 0 }));
  R.push({ sym: 'HI', sector: 'Tech', price: 150, eps: 1, bvps: 75, shares: 1 });          // P/E 150 above the cap: dropped
  R.push({ sym: 'NEG', sector: 'Tech', price: 30, eps: -1, bvps: 15, shares: 1 });         // loss: no P/E, P/B 2 kept
  R.push({ sym: 'NOSEC', sector: null, price: 10, eps: 1, bvps: 5, shares: 1 });
  const P = (M.peers && M.peers.multiples) ? M.peers.multiples(R) : {};
  const x = P.X || { multiples: {} }, pe = x.multiples.pe || {};
  ok('V16', pe.n === 6, `P/E over 6 peers: self, a capped and a loss-making name left out (n ${pe.n})`);
  near('V16', pe.q1, 12.5, 1e-9, 'P/E first quartile (linear between ranks)');
  near('V16', pe.med, 15, 1e-9, 'P/E median');
  near('V16', pe.q3, 17.5, 1e-9, 'P/E third quartile');
  ok('V16', x.multiples.pb && x.multiples.pb.n === 8 && Math.abs(x.multiples.pb.med - 2) < 1e-9, `P/B over 8 peers (the capped P/E name and the loss-maker keep their book): ${JSON.stringify(x.multiples.pb)}`);
  ok('V16', !x.multiples.evEbit, `EV/EBIT with 4 peers is left out (minimum 5): ${JSON.stringify(x.multiples.evEbit)}`);
  ok('V16', x.sector === 'Tech' && P.NOSEC === null, `sector named; a name without a sector has no peer set (${P.NOSEC})`);
}

/* ── V17 the multiples model in run(): mean over usable multiples of the value at Q1 / median / Q3 ── */
{
  const L = sS.latest, peers = { sector: 'Tech', multiples: { pe: { q1: 10, med: 12, q3: 14, n: 6 }, pb: { q1: 1, med: 1.5, q3: 2, n: 6 }, evEbit: { q1: 8, med: 10, q3: 12, n: 6 } } };
  const ev = (q) => (q * L.ebit - (L.debt || 0) + (L.cash || 0)) / L.shares;
  const exp = (k, q) => (q.pe[k] * L.eps + q.pb[k] * L.bvps + ev(q.evEbit[k])) / 3;
  const Q = peers.multiples, mm = mod(M.fairValue.run(sS, { ...mkt(20, 0.25), peers }), 'multiples');
  ok('V17', mm.fit, `steady firm with a peer set: multiples fit (${mm.reason})`);
  near('V17', mm.base, (Q.pe.med * L.eps + Q.pb.med * L.bvps + ev(Q.evEbit.med)) / 3, 1e-6, 'base = mean of P/E, P/B, EV/EBIT values at the median');
  near('V17', mm.low, (Q.pe.q1 * L.eps + Q.pb.q1 * L.bvps + ev(Q.evEbit.q1)) / 3, 1e-6, 'low = the same at the first quartile');
  near('V17', mm.high, (Q.pe.q3 * L.eps + Q.pb.q3 * L.bvps + ev(Q.evEbit.q3)) / 3, 1e-6, 'high = the same at the third quartile');
  ok('V17', mm.inputs && mm.inputs.used && mm.inputs.used.join() === 'pe,pb,evEbit', `inputs name the multiples used (${mm.inputs && mm.inputs.used})`);
  const mb = mod(M.fairValue.run(sB, { ...mkt(8, 0.25), peers }), 'multiples'), LB = sB.latest;
  ok('V17', mb.fit && mb.inputs.used.join() === 'pe,pb', `a bank uses P/E and P/B only (${mb.inputs && mb.inputs.used})`);
  near('V17', mb.base, (Q.pe.med * LB.eps + Q.pb.med * LB.bvps) / 2, 1e-6, 'bank base = mean of P/E and P/B values');
  const m0 = mod(M.fairValue.run(sS, mkt(20, 0.25)), 'multiples');
  ok('V17', !m0.fit && /peer/.test(m0.reason), `no peer set: off with a reason (${m0.reason})`);
  const m1 = mod(M.fairValue.run(sS, { ...mkt(20, 0.25), peers: { sector: 'Tech', multiples: {} } }), 'multiples');
  ok('V17', !m1.fit && /5 peers/.test(m1.reason), `no multiple with 5 peers: off with a reason (${m1.reason})`);
}

/* ── V18: Beneish M on a hand fixture (two fiscal years) ── */
{
  const yr = (a, b) => [{ asOf: '2025-12-31', v: a }, { asOf: '2026-12-31', v: b }];
  const A = { TotalRevenue: yr(1000, 1200), GrossProfit: yr(400, 456), AccountsReceivable: yr(100, 150), CurrentAssets: yr(500, 600), NetPPE: yr(300, 350),
    TotalAssets: yr(1000, 1250), ReconciledDepreciation: yr(30, 33), SellingGeneralAndAdministration: yr(150, 168), CurrentLiabilities: yr(200, 260),
    LongTermDebt: yr(200, 240), NetIncomeContinuousOperations: yr(80, 110), OperatingCashFlow: yr(100, 90), NetIncome: yr(70, 999) };
  const B = M.quality && M.quality.beneish ? M.quality.beneish({ annual: A }) : null;
  const want = { dsri: (150 / 1200) / (100 / 1000), gmi: (400 / 1000) / (456 / 1200), aqi: (1 - 950 / 1250) / (1 - 800 / 1000), sgi: 1200 / 1000,
    depi: (30 / 330) / (33 / 383), sgai: (168 / 1200) / (150 / 1000), lvgi: (500 / 1250) / (400 / 1000), tata: (110 - 90) / 1250 };
  const wm = -4.84 + 0.920 * want.dsri + 0.528 * want.gmi + 0.404 * want.aqi + 0.892 * want.sgi + 0.115 * want.depi - 0.172 * want.sgai + 4.679 * want.tata - 0.327 * want.lvgi;
  ok('V18', !!B, 'models.quality.beneish exists');
  if (B) {
    Object.keys(want).forEach((k) => near('V18', B.parts && B.parts[k], want[k], 1e-9, `index ${k}`));
    near('V18', B.m, wm, 1e-9, 'M = the 1999 8-variable sum');
    ok('V18', B.flag === false && Math.abs(wm - -1.8703) < 0.001, `M ${wm.toFixed(4)} is below -1.78: no flag (${B.flag})`);
    const A2 = { ...A, ReconciledDepreciation: undefined, DepreciationAndAmortization: yr(30, 33) };
    near('V18', M.quality.beneish({ annual: A2 }).m, wm, 1e-9, 'depreciation and amortisation stands in for reconciled depreciation');
    const A3 = { ...A, NetIncomeContinuousOperations: undefined, NetIncome: yr(80, 110) };
    near('V18', M.quality.beneish({ annual: A3 }).m, wm, 1e-9, 'net income stands in for continuing income');
    const A4 = { ...A, AccountsReceivable: undefined }, B4 = M.quality.beneish({ annual: A4 });
    ok('V18', B4.m === null && B4.missing.includes('AccountsReceivable'), `a missing line gives no M and names it (${B4.m}, ${B4.missing})`);
    const A5 = { ...A, GrossProfit: undefined, TotalDeposits: yr(5000, 6000) }, B5 = M.quality.beneish({ annual: A5 });
    ok('V18', B5.m === null && B5.missing.includes('GrossProfit'), `a bank (no gross profit) gives no M (${B5.m})`);
    const A6 = { ...A, AccountsReceivable: yr(0, 150) }, B6 = M.quality.beneish({ annual: A6 });
    ok('V18', B6.m === null, `a zero denominator gives no M (${B6.m})`);
    const A7 = { ...A, AccountsReceivable: yr(100, 400) }, B7 = M.quality.beneish({ annual: A7 });
    ok('V18', B7.m > -1.78 && B7.flag === true, `receivables jumping ahead of sales lifts M above -1.78 (${B7.m && B7.m.toFixed(3)})`);
    ok('V18', F.data.beneish && /Beneish \(1999\)/.test((F.data.sources.beneish || {}).source || ''), 'coefficients carry their source');
  }
}
/* ── V19: eligibility excludes M above -1.78 ── */
{
  const base = { sym: 'X', kind: 'stock', mcap: 1e10, dollarVol: 1e8, priceDays: 500, statementAgeMonths: 4, fiscalYears: 4,
    fair: { vp: 1.2, gapSigma: 1, dispersion: 0.4, impliedGap: 0, fittedModels: 3, confidence: 0.7, dd: 6, bank: false, f: 6 } };
  ok('V19', /Beneish M above -1\.78/.test(M.daily.whyNot({ ...base, fair: { ...base.fair, m: -1.5 } }, 'stock') || ''), 'M -1.5 is not ranked, with the reason');
  ok('V19', M.daily.whyNot({ ...base, fair: { ...base.fair, m: -2.2 } }, 'stock') === null, 'M -2.2 passes');
  ok('V19', M.daily.whyNot({ ...base, fair: { ...base.fair, m: null } }, 'stock') === null, 'no M (not computable) passes');
  ok('V19', F.VERSION === '1.6.0' && F.data.dailyScore.rankVersion === '1.6.0', `engine 1.6.0, rank 1.6.0 (DDM only at payout >= 40 %) (${F.VERSION}, ${F.data.dailyScore.rankVersion})`);
}

/* ── V20: feed gaps (8 Dec 2026 the feed stopped sending annualTotalRevenue and annualEBITDA) ── */
{
  const yr = (a, b) => [{ asOf: '2025-12-31', v: a }, { asOf: '2026-12-31', v: b }];
  const fill = M.statements.fillFeedGaps;
  ok('V20', typeof fill === 'function', 'models.statements.fillFeedGaps exists');
  if (typeof fill === 'function') {
    const raw = { OperatingRevenue: yr(1000, 1200), EBIT: yr(100, 130), ReconciledDepreciation: yr(20, 25), TotalRevenue: [] };
    const out = fill(raw);
    ok('V20', JSON.stringify(out.TotalRevenue) === JSON.stringify(raw.OperatingRevenue), 'an empty TotalRevenue takes OperatingRevenue');
    ok('V20', JSON.stringify(out.EBITDA) === JSON.stringify(yr(120, 155)), `EBITDA = EBIT + depreciation per year (${JSON.stringify(out.EBITDA)})`);
    ok('V20', raw.TotalRevenue.length === 0 && !raw.EBITDA, 'the input is not changed');
    const keep = fill({ TotalRevenue: yr(5, 6), OperatingRevenue: yr(1, 2), EBITDA: yr(9, 9), EBIT: yr(1, 1), ReconciledDepreciation: yr(1, 1) });
    ok('V20', keep.TotalRevenue[1].v === 6 && keep.EBITDA[1].v === 9, 'lines the feed sends are kept');
    const part = fill({ EBIT: yr(100, 130), DepreciationAndAmortization: [{ asOf: '2026-12-31', v: 30 }] });
    ok('V20', part.EBITDA.length === 1 && part.EBITDA[0].v === 160, 'EBITDA only for years that have both lines');
    ok('V20', !fill({ EBIT: yr(1, 2) }).EBITDA && !fill({}).TotalRevenue, 'no line is made up without its inputs');
  }
}

/* ── V7: GARCH(1,1) by maximum likelihood recovers seeded parameters; alpha + beta < 1 always ── */
{
  const G = M.vol.garch;
  ok('V7', typeof G === 'function', 'models.vol.garch exists');
  if (typeof G === 'function') {
    const gauss = () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
    const simulate = (s, om, al, be, n) => {
      seed = s; let h = om / (1 - al - be), r = 0, c = 100; const closes = [c];
      for (let i = 0; i < n + 500; i++) { h = om + al * r * r + be * h; r = Math.sqrt(h) * gauss(); if (i >= 500) { c *= Math.exp(r); closes.push(c); } }
      return closes;
    };
    for (const [s, om, al, be] of [[101, 2e-6, 0.08, 0.90], [202, 4e-6, 0.12, 0.83]]) {
      const g = G(simulate(s, om, al, be, 8000));
      ok('V7', g && g.fit === true && g.n === 8000, `seed ${s}: fitted on 8000 returns (${g && g.fit} ${g && g.n})`);
      if (g && g.fit) {
        ok('V7', Math.abs(g.alpha / al - 1) <= 0.15, `seed ${s}: alpha ${g.alpha.toFixed(4)} within 15 % of ${al}`);
        ok('V7', Math.abs(g.beta / be - 1) <= 0.15, `seed ${s}: beta ${g.beta.toFixed(4)} within 15 % of ${be}`);
        ok('V7', Math.abs(g.omega / om - 1) <= 0.15 || Math.abs(Math.sqrt(252 * g.omega / (1 - g.alpha - g.beta)) / Math.sqrt(252 * om / (1 - al - be)) - 1) <= 0.15,
          `seed ${s}: omega ${g.omega.toExponential(3)} or the long-run volatility it implies within 15 % of the seed`);
        ok('V7', g.alpha > 0 && g.beta > 0 && g.alpha + g.beta < 1 && Math.abs(g.persistence - g.alpha - g.beta) < 1e-12, `seed ${s}: alpha, beta > 0 and alpha + beta < 1 (${g.persistence})`);
        near('V7', g.longRun, Math.sqrt(252 * g.omega / (1 - g.persistence)), 1e-12, `seed ${s}: long-run volatility = sqrt(252 omega / (1 - alpha - beta))`);
        near('V7', g.halfLife, Math.log(0.5) / Math.log(g.persistence), 1e-9, `seed ${s}: half-life = ln 0.5 / ln(alpha + beta)`);
        const h1 = g.current * g.current / 252, VL = g.longRun * g.longRun / 252;
        for (const H of [21, 63, 252]) {
          let sum = 0; for (let k = 1; k <= H; k++) sum += VL + Math.pow(g.persistence, k - 1) * (h1 - VL);
          near('V7', g.forecast[H], Math.sqrt(252 * sum / H), 1e-12, `seed ${s}: ${H}-day forecast = the mean of E[h] over ${H} days, annualised`);
        }
        ok('V7', Math.abs(g.forecast[252] - g.longRun) <= Math.abs(g.forecast[21] - g.longRun) + 1e-15, `seed ${s}: the forecast moves toward the long-run value with the horizon`);
      }
    }
    const nearUnit = G(simulate(303, 1e-7, 0.05, 0.949, 3000));
    ok('V7', nearUnit && nearUnit.persistence < 1 && (nearUnit.fit ? nearUnit.persistence < 0.999 : /0\.999/.test(nearUnit.reason)), `near-integrated series (0.999): alpha + beta < 1, and a fit at 0.999 or above is not used (${nearUnit && nearUnit.persistence} ${nearUnit && nearUnit.reason})`);
    for (const sd of [606, 1, 2, 3, 4, 5]) { seed = sd; const cl = [100]; for (let i = 0; i < 500; i++) cl.push(cl[i] * Math.exp(0.015 * gauss()));
      const iid = G(cl), truth = 0.015 * Math.sqrt(252);
      ok('V7', iid.fit ? Math.abs(iid.longRun / truth - 1) <= 0.15 : (iid.boundary === true && iid.persistence < 1 && /under 0\.001|0\.999/.test(iid.reason)),
        `constant-variance returns, seed ${sd}: a fit keeps the long-run level within 15 % of the true ${(truth * 100).toFixed(1)} %, else no fit with the boundary named (${iid.fit ? (iid.longRun * 100).toFixed(1) + ' %' : iid.reason})`); }
    { seed = 707; const cl = [100]; for (let i = 0; i < 500; i++) cl.push(cl[i] * Math.exp((i % 125 === 60 ? 0.25 : 0.01) * gauss()));
      const jump = G(cl);
      ok('V7', jump.fit === false || (jump.alpha >= 0.001 && jump.beta >= 0.001 && jump.persistence < 0.999), `four isolated earnings-size jumps: a boundary fit is never reported as a fit (${jump.fit} ${jump.reason || jump.persistence})`); }
    ok('V7', F.data.vol.boundary && F.data.vol.boundary.minParam === 0.001 && F.data.vol.boundary.maxPersistence === 0.999, 'boundary thresholds in DATA.vol');
    { seed = 505; let h = 1e-4, r = 0, c = 100; const cl = [c];
      for (let i = 0; i < 1500; i++) { h = 1e-7 + 0.12 * r * r + 0.90 * h; r = Math.sqrt(h) * gauss(); c *= Math.exp(r); cl.push(c); }
      const ex = G(cl);
      ok('V7', ex && ex.persistence < 1 && ex.alpha + ex.beta < 1 && ex.fit === false && /0\.999/.test(ex.reason), `explosive series (seeded alpha + beta = 1.02): held below 1 and not used as a fit (${ex && ex.persistence} ${ex && ex.reason})`); }
    const short = G(simulate(404, 2e-6, 0.08, 0.90, 200));
    ok('V7', short && short.fit === false && short.n === 200 && /200/.test(short.reason) && /250/.test(short.reason), `200 returns: no fit, the count named (${short && short.reason})`);
    ok('V7', G([]).fit === false && G(null).fit === false, 'no closes: no fit, no throw');
    const flat = G(Array.from({ length: 400 }, () => 100));
    ok('V7', flat.fit === false, `a flat price (zero variance): no fit (${flat.reason})`);
  }
}

/* ── V21: volatility regime = latest 63-day value against the median of every rolling 63-day value ── */
{
  const R = M.vol.regime;
  ok('V21', typeof R === 'function', 'models.vol.regime exists');
  if (typeof R === 'function') {
    const build = (parts) => { let c = 100; const out = [c]; parts.forEach(([n, a]) => { for (let i = 0; i < n; i++) { c *= Math.exp(i % 2 ? -a : a); out.push(c); } }); return out; };
    const hi = build([[400, 0.01], [63, 0.02]]), g = R(hi);
    near('V21', g.now, M.vol.hist(hi, 63), 1e-12, 'now = the latest 63-day close-to-close value');
    near('V21', g.median, M.vol.hist(hi.slice(0, 64), 63), 1e-12, 'median = the calm window value (most windows are calm)');
    ok('V21', g.windows === 401 && Math.abs(g.ratio - g.now / g.median) < 1e-12 && g.word === 'agitated', `401 windows, ratio ${g.ratio && g.ratio.toFixed(3)}, word ${g.word}`);
    const lo = R(build([[400, 0.02], [63, 0.01]]));
    ok('V21', lo.word === 'calm' && lo.ratio < 0.8, `the reverse is calm (${lo.ratio && lo.ratio.toFixed(3)})`);
    const mid = R(build([[463, 0.01]]));
    ok('V21', mid.word === 'near' && Math.abs(mid.ratio - 1) < 0.05, `a steady series is near its median (${mid.ratio && mid.ratio.toFixed(3)})`);
    ok('V21', R(build([[100, 0.01]])).word === null, 'fewer than 126 returns: no regime');
    ok('V21', F.data.vol && F.data.vol.regime && F.data.sources.vol && /convention/i.test(F.data.sources.vol.source), 'thresholds in DATA.vol, stated as a convention');
  }
}

/* ── V22: TTM statements (PRD v3.125.0) ── */
{
  const N = M.statements.normalise, yr = (v0, v1, v2) => [{ asOf: '2024-06-30', v: v0 }, { asOf: '2025-06-30', v: v1 }, { asOf: '2026-06-30', v: v2 }];
  const annual = { TotalRevenue: yr(100, 110, 121), EBIT: yr(20, 22, 25), NetIncome: yr(15, 16, 18), FreeCashFlow: yr(10, 12, 14), OperatingCashFlow: yr(18, 20, 24),
    CapitalExpenditure: yr(-8, -8, -10), CashDividendsPaid: yr(-4, -5, -6), StockholdersEquity: yr(80, 90, 100), TotalDebt: yr(30, 30, 30), CashAndCashEquivalents: yr(10, 10, 10),
    TotalAssets: yr(200, 210, 220), OrdinarySharesNumber: yr(10, 10, 10), GrossProfit: yr(50, 55, 60), CurrentAssets: yr(60, 60, 60), CurrentLiabilities: yr(40, 40, 40) };
  const ttm = { asOf: '2026-09-30', flows: { OperatingRevenue: 130, EBIT: 27, NetIncome: 20, FreeCashFlow: 15, CashDividendsPaid: -6.5, ReconciledDepreciation: 3 },
    balanceAsOf: '2026-09-30', balance: { StockholdersEquity: 105, TotalDebt: 28, CashAndCashEquivalents: 12, TotalAssets: 225, OrdinarySharesNumber: 9.8 } };
  const a = N({ sym: 'T', annual }), t = N({ sym: 'T', annual, ttm });
  ok('V22', t.latest.revenue === 130 && t.latest.ebit === 27 && t.latest.netIncome === 20 && t.latest.fcf === 15, `TTM flows replace the fiscal year (rev ${t.latest.revenue}, EBIT ${t.latest.ebit}, NI ${t.latest.netIncome}, FCF ${t.latest.fcf})`);
  ok('V22', t.latest.equity === 105 && t.latest.debt === 28 && t.latest.cash === 12 && t.latest.shares === 9.8, 'the newer quarter-end balance replaces the fiscal-year balance');
  near('V22', t.latest.eps, 20 / 9.8, 1e-12, 'EPS = TTM net income / quarter-end shares');
  near('V22', t.latest.dps, 6.5 / 9.8, 1e-12, 'DPS from TTM dividends');
  ok('V22', t.latest.ebitda === 30 && a.latest.ebitda == null, `EBITDA = TTM EBIT + TTM D&A (${t.latest.ebitda}); none without D&A`);
  ok('V22', t.asOf === '2026-09-30' && t.basis === 'ttm' && a.basis === 'annual' && a.asOf === '2026-06-30', `asOf ${t.asOf}, basis ${t.basis}; annual payload ${a.basis} ${a.asOf}`);
  ok('V22', Array.isArray(t.ttmLines) && ['revenue', 'ebit', 'netIncome', 'fcf', 'equity', 'shares'].every((k) => t.ttmLines.includes(k)) && !t.ttmLines.includes('interest'), `ttmLines lists what came from TTM (${(t.ttmLines || []).join(',')})`);
  ok('V22', JSON.stringify(t.growth) === JSON.stringify(a.growth) && t.fiscalYears === a.fiscalYears, 'growth and the fiscal-year count stay on fiscal years');
  ok('V22', JSON.stringify(M.quality.piotroski(t)) === JSON.stringify(M.quality.piotroski(a)) && JSON.stringify(M.quality.beneish(t)) === JSON.stringify(M.quality.beneish(a)), 'F and M stay on fiscal years');
  const old = N({ sym: 'T', annual, ttm: { ...ttm, asOf: '2026-06-30', balanceAsOf: '2026-06-30' } });
  ok('V22', old.latest.revenue === 121 && old.latest.equity === 100 && old.basis === 'annual', 'a TTM dated on the fiscal year end is ignored');
  const glitch = N({ sym: 'T', annual, ttm: { ...ttm, flows: { ...ttm.flows, OperatingRevenue: 400, NetIncome: 5 } } });
  ok('V22', glitch.latest.revenue === 121 && glitch.latest.netIncome === 18 && glitch.latest.ebit === 27, 'a TTM line outside 0.5-2 x the fiscal year is not used; the others are');
  const sign = N({ sym: 'T', annual, ttm: { ...ttm, flows: { ...ttm.flows, NetIncome: -3 } } });
  ok('V22', sign.latest.netIncome === 18, 'a TTM line with the other sign is outside the band');
  const ocf = N({ sym: 'T', annual, ttm: { ...ttm, flows: { OperatingCashFlow: 26, CapitalExpenditure: -11 } } });
  ok('V22', ocf.latest.fcf === 15 && ocf.ttmLines.includes('fcf'), 'TTM FCF = OCF + capex when the FCF line is missing');
  ok('V22', F.data.ttm && F.data.ttm.band && F.data.sources.ttm && /ASSUMED/.test(F.data.sources.ttm.source), 'band in DATA.ttm, stated as ASSUMED');
}

/* ── V23: share class — the feed counts Berkshire in Class A equivalents; the price is Class B ── */
{
  const N = M.statements.normalise, y = (v) => [{ asOf: '2025-12-31', v }];
  const annual = { TotalRevenue: y(370e9), NetIncome: y(90e9), StockholdersEquity: y(700e9), OrdinarySharesNumber: y(1438223), TotalDebt: y(130e9), FreeCashFlow: y(20e9) };
  const b = N({ sym: 'BRK.B', annual, ttm: { asOf: '2026-09-30', flows: { NetIncome: 80e9 }, balanceAsOf: '2026-09-30', balance: { OrdinarySharesNumber: 1418900 } } });
  ok('V23', b.latest.shares === 1418900 * 1500 && b.ttmLines.includes('shares'), `BRK.B shares = Class A equivalents x 1,500 (${b.latest.shares}), TTM shares kept`);
  near('V23', b.latest.bvps, 700e9 / (1418900 * 1500), 1e-9, 'book value per Class B share');
  ok('V23', N({ sym: 'X', annual }).latest.shares === 1438223, 'other tickers unchanged');
  ok('V23', F.data.sources.shareClass && /1,500/.test(F.data.sources.shareClass.source), 'the conversion ratio has a source');
}

if (fails.length) { console.log(`FIN FAIR VALUE: FAIL (${fails.length} of ${pass + fails.length})`); fails.slice(0, 30).forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`FIN FAIR VALUE: OK (${pass} checks: options, valuation, implied, credit, class, provenance, ETF, daily rank, scoreboard)`);
