# FIN_ENGINE.md — the finance engine standard

> Sibling of [SUPER_ENGINE.md](./SUPER_ENGINE.md). RZ Engine covers data-centre technical math;
> **FIN Engine (`fin-engine.js`) covers finance.** ONE shared, gate-tested, provenance-sourced brain
> for every finance surface (Finance Terminal screener + advisor scorecard, StockMap, future pages).

## What it is
`fin-engine.js` (repo root) + reproducible `fin-engine.min.js` (terser) exposes `window.FINEngine`:
`{ version, DISCLAIMER, data, models, format, events }`.

- **`data`** — single source of truth: `markets` (US, ID — currency, benchmark index `^GSPC`/`^JKSE`,
  risk-free snapshot), `universes` (US large-caps + IDX `.JK` blue chips, each sourced), `sectors`,
  `scoreBands` (metric → 0-100 normalization), `factorWeights` (preset strategies), `floatBands`,
  `verdictBands`, plus `sources` (provenance sidecar) and `provenance[]` (citations).
- **`models.ratios`** — P/E, P/B, PEG, EV/EBITDA, ROE, net margin, current/quick, D/E.
- **`models.valuation`** — DCF (two-stage), Graham number, dividend-discount (Gordon), multiples fair value.
- **`models.technical`** — sma/ema/rsi/macd/bollinger/stochastic/atr + `analyze()` (0-100 gauge). **Ported
  verbatim from `cf-worker/src/ta.js`** and **parity-tested** so the client and the gateway agree exactly.
- **`models.risk`** — returns, volatility, beta, sharpe, max-drawdown, position size.
- **`models.score`** — the shared multi-factor algorithm (below). Powers **both** the screener ranking and
  the per-stock scorecard → all finance features correlate through one engine.
- **`models.portfolio`** — equal/score weights, correlation, diversification.
- **`format`** — multi-currency (incl **IDR** → `Rp`), percent, T/B/M abbrev, `.JK` ticker handling.

## The scoring algorithm (`models.score`)
Seven factors, each normalized 0-100 via `scoreBands`: **value** (inv P/E, P/B, EV/EBITDA), **quality**
(ROE, margins, low D/E), **momentum** (day + multi-day change), **dividend** (yield), **liquidity** (mcap,
volume), **float** (free-float health), **technical** (the gauge). A **preset** is a factor-weight config
(`factorWeights`), not a threshold. `score.stock(s, {preset, market})` blends the factors that have data,
**re-normalizing weights** over them and returning `confidence` = fraction of weight covered. Output:
`{ score, verdict, factors, rationale, confidence, disclaimer }`. `score.rank(list, opts)` scores + sorts.

- **Float** is first-class. True free-float isn't in Finnhub's free tier, so: **ID** tickers use the
  StockMap sourced free-float dataset; **US** uses a shares/insider proxy where available, else float is
  `null` and excluded (recorded in `confidence`). Never faked. Bands: float-trap <5%, tight 5-15%,
  institutional ≥35%.
- **Market-aware:** US gets full value/quality; ID (Yahoo `.JK`) leans momentum/liquidity/float.

## Non-negotiable rules
1. **Not advice.** This is educational analysis / decision-support — NOT personalized investment advice and
   NOT a licensed financial advisor. **Every scored/technical output carries `FINEngine.DISCLAIMER`** (the
   gate asserts it). Outputs are descriptive signals/scores, never "you should buy X."
2. **Provenance (SUPER_ENGINE §Z).** Every economically-material value lives in `DATA` with a
   `DATA.sources[path] = {source, asOf, unit?, method?}` entry; no buried constants in `models.*` bodies.
   The gate fails if any `sources` entry lacks `source`+`asOf`.
3. **Engine ↔ gateway coupling.** The engine holds only sourced methodology/structural constants +
   deterministic math. **Live prices/fundamentals come from the deployed Cloudflare gateway**
   (`rz-finance-gateway`, `/screener /q /candles /analyze /metric /profile`), never from `DATA`.
4. **Single version + reproducible min.** `DATA.version` is the one content version. Regenerate the min with
   `terser fin-engine.js -c -m -o fin-engine.min.js` (never hand-edit) and bump the shared `?v=` on every
   page that loads it. The gate + a min-parity check confirm the min matches the source.
5. **ta.js parity.** If `cf-worker/src/ta.js` changes, update `models.technical` to match and keep the parity
   test green (the client and server gauge must never diverge).

## Accuracy — backtest harness `tools/backtest-fin-screener.mjs` (Phase 4)
Walk-forward backtest of the **technical gauge** over real gateway `/candles` history (5Y weekly): at each
step it scores the history-to-date and measures the forward return, bucketing by signal (Buy ≥60 / Sell ≤40
/ Neutral) vs baseline. Needs network (hits the live Worker). **Honest scope + finding:** it backtests the
price/technical gauge only — the fundamental factors (value/quality/dividend) can't be cheaply backtested (no
free historical fundamentals). On a 15-ticker large-cap sample (~3k obs) the gauge showed **no clean forward
edge** (mean-reversion dominates) — so the gauge is a **descriptive** read of current technicals, **not a
predictor**. This is *why* the engine blends multiple factors and disclaims; the harness prints this verdict.

## Free-float data (honest position)
The `float` factor is first-class. True numeric free-float is not on the *market-data* free tier, so:
- **ID (Indonesian):** `DATA.idxFundamentals` carries **sourced** free-float (+ snapshot pe/pb/roe) for 18
  IDX blue chips, compiled from the **StockMap sourced ledger** (issuer ownership disclosures / IDX pages,
  per-ticker `asOf`). `FINEngine.idxEnrich(sym, stock)` fills these into a `.JK` stock (only where the caller
  left them null) → the terminal's ID screener + scorecard score Float/Value/Quality with real data
  (confidence rises accordingly). Tickers without a sourced value keep `floatPct=null` (honest "n/a") — the
  pe/pb/roe are issuer-disclosure **snapshots** (as-of), NOT live. Numbers are never fabricated.
- **US:** no free-float on free data → `null`, shown "n/a", excluded (recorded in `confidence`).

StockMap itself is intentionally "official-source-only" (no live data), so live FIN scoring is NOT grafted
onto it; the engine instead *borrows* StockMap's float taxonomy (`floatBands`) + its sourced free-float.

## Factor Zoo + Investment Committee (v1.52.7 — deterministic adaptation of Vibe-Trading, NO LLM)
- **`models.alphas`** — a deterministic Factor Zoo of well-known formulaic alphas (Jegadeesh-Titman 12-1
  momentum, George-Hwang 52-week-high, low-volatility, short reversal, trend-vs-200d, volume trend, Amihud
  illiquidity, alpha101 intraday strength). Each is a pure function of a candle series → `{value, score,
  vote, label}`; literature cites live in `DATA.sources['alphas.*']`. `alphas.compute(candles)` → composite.
- **`models.committee`** — the no-LLM "swarm": `run(stock, candles, opts)` executes 4 fixed rule-based
  **panels** (Fundamental via `models.score` · Technical via `models.technical` · Quant via `models.alphas`
  · Risk via volatility/drawdown/Amihud), each votes, then a weighted consensus (`COMMITTEE_WEIGHTS`,
  re-normalized over panels present) → `{verdict, score, confidence, panels[], bullCase[], bearCase[],
  disclaimer}`. The **bull/bear case** = the strongest supporting vs opposing signals across panels — a
  deterministic stand-in for an agent debate. Descriptive, disclaimed; never a prediction (the backtest
  confirms the technical gauge isn't predictive). The terminal scorecard renders this as an Investment
  Committee.

## Berkshire Value Gate + conviction (v1.53.0 — deterministic adaptation of ai-berkshire, NO LLM)
- **`models.valueGate.run(stock, opts)`** — a deterministic Buffett/Munger value screen (adapted from
  **xbtlin/ai-berkshire**): hard checks — **ROE ≥ 15%**, **Debt/Equity ≤ 0.5**, **net margin ≥ 10%**,
  **P/E ≤ market median** (`DATA.peMedian`), **earnings-yield ≥ risk-free** — each `null` when its input is
  missing; a sector-baseline **moat** heuristic (`DATA.moatBySector`, 1–5★ with durability bumps from
  ROE/margin); a **weighted composite** (`DATA.valueGate.weights` = valuation·0.30 / moat·0.25 / growth·0.20
  / risk·0.15 / certainty·0.10, re-normalized over components with data) → **Pass / Gray / Fail**. Returns
  `{ rating, score, checks[], moat, mirrorTest[≤5], dataGrade:'A'|'B'|'C', components, disclaimer }`. A broken
  balance sheet (**D/E > 2**) hard-caps the rating to at most Gray; **no fundamental data → `rating:null`**
  (moat+certainty alone can't judge value — never guessed). All thresholds/weights/medians live in `DATA` with
  `DATA.sources` provenance (ai-berkshire methodology + Buffett/Damodaran).
- **`models.committee`** seats a **5th "Value (Berkshire)" panel** driven by `valueGate` (present whenever
  fundamentals exist, skipped otherwise). Weights rebalanced: Fundamental 0.25 / **Value 0.25** / Technical
  0.20 / Quant 0.20 / Risk 0.10. The run now returns a descriptive **`conviction`** (High / Medium / Low from
  consensus × confidence × panel agreement × data grade) plus the surfaced `valueGate` + `dataGrade`. The
  terminal scorecard shows the Pass/Gray/Fail chip + moat + Mirror Test + conviction + data grade.

## Crypto market (v1.53.1 — technical-only)
Crypto has **no fundamentals**, so the engine treats it honestly as a **technical-only** asset class:
- **Committee** — `models.committee.run({}, candles, {preset:'momentum'})` naturally yields a **Technical +
  Quant (Factor Zoo) + Risk** committee: the Fundamental panel (`models.score`) and the Berkshire **Value**
  panel both self-skip on empty fundamentals. `conviction` cannot reach **High** (no data grade). The terminal
  renders this in the crypto detail modal (`loadCryptoCommittee`) with an explicit **high-risk / technical-only**
  banner; candles come from the gateway `/candles` (Yahoo `BTC-USD`).
- **Screener** — the Crypto screener mode runs `models.score.rank` over the CoinGecko universe; only the
  factors crypto has (**momentum + liquidity + volatility/technical**) contribute, weights re-normalize, and
  `confidence` reflects the absent value/quality/dividend/float factors. Each coin gets a FIN Score; clicking a
  row opens the coin detail + its technical-only committee.
- Crypto emphasizes the disclaimer (elevated volatility/risk) — descriptive signals, **never** advice, **no**
  price targets or position sizing.

## Gate — `tools/test-fin-engine.mjs` (SHIP GATE, mirrors `test-rz-engine.mjs`)
Node-vm load + assertions: worked examples (ratios/valuation/technical/score/risk), **ta.js parity**
(dynamic-imports the real `ta.js`), data invariants (currencies resolvable, universes sourced, factor
weights sum ~1), provenance audit, and disclaimer presence. Keep it green on every engine change.

## Consumers
- `Apps/finance-terminal/index.html` — the screener (`FINEngine.models.score.rank`) + the per-stock advisor
  scorecard (`FINEngine.models.score.stock`), both loading `fin-engine.min.js?v=…`.
- `Apps/stock_screener/prototype` (StockMap) — Phase 4, same scoring.
- Any future finance page reuses the same engine — never re-implement finance math per page.


## Portfolio Doctor + Compare committee (2026-07-14, v1.57.0)

**Engine**: `DATA.portfolioBands` (HHI warn .18 / high .25, top-weight .25/.40, corrHigh .80 —
Herfindahl + Markowitz provenance) + `models.portfolio.concentration(weights)` → {hhi, topWeight,
effectiveN (1/HHI), flag}. Gate-tested (368 asserts).

**Terminal Portfolio tab — `#portDoctor` card** (rendered by `renderPortfolioDoctor` inside
`loadPortfolioAnalytics`, reusing its 1-year candles): value-weighted committee consensus per holding
(technical/quant/risk panels — no per-holding fundamentals fetched), per-holding score/verdict/conviction
table, concentration read (HHI + effective positions), diversification score, highly-correlated pairs
(≥ corrHigh). **Descriptive flags ONLY — no trade prescriptions / target weights / position sizing**;
`FINEngine.DISCLAIMER` rendered.

**Compare panel** — FIN committee row per compared symbol (score/verdict/conviction/Value-Gate/top
bull/top bear) from the already-fetched 3-month candles, keyless; window labeled; disclaimed.

**Build discipline reminder (paid for)**: any `fin-engine.js` change REQUIRES `terser fin-engine.js -c -m
-o fin-engine.min.js` + `?v=` bump — the terminal loads the MIN twin; a stale min made
`DATA.portfolioBands` undefined at runtime while the gate (which reads fin-engine.js) stayed green.

Probe: `tools/_portdoctor_probe.mjs` (offline: gateway stub + deterministic yahooCandles override).

## Market Posture (2026-11-14) — port of tradermonty/claude-trading-skills (MIT), NO paid API

**Module** `js/rz-market-posture.js` (UMD, no DOM: `window.RZMarketPosture` / `require`). A faithful JS port of
three skills from **[tradermonty/claude-trading-skills](https://github.com/tradermonty/claude-trading-skills)**
(MIT licence, © tradermonty): `market-breadth-analyzer` (csv_client + 6 calculators + scorer: level & trend 25 /
8MA-vs-200MA 20 / cycle 20 / bearish flag 15 / percentile 10 / S&P divergence 10, weight redistributed when a
component has no data), `uptrend-analyzer` (data_fetcher + 5 calculators + scorer: breadth 30 / sector participation 25
/ rotation 15 / momentum 20 / history 10, warning penalties late-cycle −5, high-spread −3, divergence −3, +1 when ≥2),
and `exposure-coach` `calculate_exposure.py` (8-input weighted composite, −10 per missing critical input, ceiling map,
participation, confidence).

**Data** — TraderMonty's public CSVs, fetched directly by the browser (all serve `access-control-allow-origin: *`;
never through a public CORS proxy — the terminal has none since 2026-11-14, see **Data sources** below):
`tradermonty.github.io/market-breadth-analysis/market_breadth_{data,summary}.csv` and
`raw.githubusercontent.com/tradermonty/uptrend-dashboard/main/data/{uptrend_ratio_timeseries,sector_summary}.csv`
(~3.6 MB together). The file `Last-Modified` header is shown as the freshness stamp; the as-of date is the CSV's last row.

**Surface** — Finance Terminal tab **Posture** (`loadPosture` / `renderPosture`): posture card (posture label, model
exposure ceiling, coach composite, confidence, which inputs were used and which are missing), breadth and uptrend
cards (composite + zone, every component with its weight, score, the source signal and the input value it came from),
warnings, sources with links, `FINEngine.DISCLAIMER`. Loading (skeleton), fetch-error (retry) and partial
(one analysis missing → posture computed without it) states.

**Policy (non-negotiable)**
- The source skills also emit prescriptions — zone `actions`, `exposure_guidance`, `guidance`, warning `actions`, the
  coach's `rationale` ("New positions allowed…", "consider trimming…"). **None of those are ported.** The coach's
  recommendation code is kept only as `model_state` for parity and rendered as a descriptive label:
  `CASH_PRIORITY` → **Defensive**, `REDUCE_ONLY` → **Cautious**, `NEW_ENTRY_ALLOWED` → **Constructive**.
- The "model exposure ceiling" is labelled as the source framework's mapping of the regime, explicitly not a
  recommendation for any portfolio. No orders, sizes or weights.
- Only 2 of the coach's 8 inputs exist in a browser without paid data (breadth, uptrend). Regime, top-risk,
  institutional flow, sector, theme and FTD come from other skills that need FMP/FINVIZ/yfinance — not ported. The
  coach therefore always runs with a −20 haircut (−30 if breadth fails) and **LOW** confidence; the page says so.

**Parity gate** `node tools/test-market-posture.mjs` — Python truth is the ORIGINAL code, not a re-derivation:
- **P1** `tools/market-posture-recorder.py` (pytest plugin) recorded every call the skills' own pytest suites make into
  the scoring functions (251 calls, suites green: 159 + 224 + 169) → `tools/fixtures/market-posture/python-test-calls.jsonl.gz`;
  the JS replays each and compares every output field (numbers ≤ 1e-9, labels exact; prescriptions omitted by name).
- **P2/P3** `tools/market-posture-golden.py` runs the skills' own fetch + main() path on the fixture CSVs (trimmed live
  snapshot, 2026-11-13/14) and 60+60 seeded scenarios (PRNG mirrored in the test). Live `python3 -I -B` when
  `RZ_TRADING_SKILLS` / `~/.code/claude-trading-skills/skills` exists, else the committed `golden.json.gz`
  (`--write-golden` refreshes it).
- **P4** perturbation: latest 8MA −0.30 moves the breadth composite 53.4 → 22.8; the JS must then FAIL against the
  unperturbed Python answer and match the perturbed one.
- **B1** the tab in headless Chrome (fixtures intercepted, free port): expected text at 390/1440 dark+light, no page
  errors, no sideways scroll, axe 0 serious/critical in the panel, error + partial states.

**Python semantics the port must keep (paid for):** `round()` is half-even on the exact binary value (`round(6.25,1)`
= 6.2); `sum()` of floats is CPython ≥3.12 compensated (Neumaier) summation — the breadth scorer's available-weight
total is 0.8 in Python but 0.7999999999999999 with a plain `+=` (50 × 0.1/total = 6.250000000000002), which flipped `weighted_contribution` 6.2 → 6.3
(the gate's first run caught it); `int()` truncates; f-string `:.Nf` is correctly rounded; `str(25.0)` is `"25.0"`;
`max(d, key=d.get)` keeps the first key on ties. Helpers live in `RZMarketPosture.py`.

## Data sources — Finance Terminal (2026-11-14, gate `tools/test-finance-terminal-data.mjs`)

Every keyless market read goes through the first-party gateway, one constant: `GATEWAY_URL` in
`Apps/finance-terminal/index.html` (= `https://rz-finance-gateway.resistancezero0us.workers.dev`, `cf-worker/`).

| Panel | Source | When it fails |
|---|---|---|
| Quotes: overview indices, world ETFs, commodities, heatmap, movers, watchlist, portfolio, alerts, yield curve | `/q?syms=` (≤60 per call, chunks serial) | "—" + reason; price 0 from `/q` = missing, never a price |
| Sectors / Futures / Economy | `/sectors` `/futures` `/economy` | "—" + reason + Retry |
| Charts, crypto history, committee | `/candles?sym=&tf=` | "Price history unavailable" |
| Crypto prices + global stats | `/crypto` (CoinGecko server-side) | prices from **Binance** `data-api.binance.vision/api/v3/ticker/24hr` (official, keyless, `ACAO: *`, verified 2026-11-14; source line under the table names it); global stats (cap, volume, dominance, coin count) have no fallback → "—" |
| Forex, converter, cross matrix, econ currencies | `/fx` `/fx-history` | "—" per pair; never a default rate of 0 or 1 |
| News, earnings/IPO calendars, stock quote/profile/metric/search, analytics | `/news` `/calendar/*` `/quote` `/profile` `/metric` `/search` `/analyze` | message + Retry |
| Peers, recommendations, insider, targets, dividends, filings, company news, economic calendar, live stream | Finnhub with the **visitor's own key** only | hidden / "needs API key" |
| Crypto trending, coin genesis date / hashing algorithm | none (no gateway route) | panel says it is unavailable |

Rules: no public CORS proxy (codetabs / corsproxy.io / allorigins were dead and let a third party alter prices);
no direct browser call to CoinGecko / Yahoo / Frankfurter. The client keeps ≤4 gateway requests in flight
(90/min), shares identical in-flight GETs, reuses a success for 30 s and a crypto failure for 60 s, and retries a
429/5xx once after `Retry-After` (≤8 s) or 3 s. A network error (not an HTTP error) shows one banner, "Market data
gateway unreachable from this network" — some Indonesian ISPs DNS-block `*.workers.dev`; no DNS workaround in code.
A value that failed to load renders "—" with a short reason (rate-limited / gateway unreachable / source unavailable
/ needs API key); "0" only when the source returned 0. A missing price never fires a price alert. Known upstream
limit: the gateway's `r2(x)||0` cannot tell a 0 % change from a missing one (worker change, not deployed here).

## Fair value and the daily Top 10 (2026-12-05) — `fin-fairvalue.js`, gate `tools/test-fin-fairvalue.mjs`

Spec and research: `documentation/prd/PRD_FIN_FAIR_VALUE.md`. Scope: US stocks and US equity ETFs.

- **One file, three runtimes.** `fin-fairvalue.js` is UMD (`window.FINFairValue`, `require`, Worker). Pure functions,
  no I/O. The seven-factor screening score stays in `fin-engine.js` and is used unchanged.
- **Never one number.** `models.fairValue.run(statements, market)` returns a low / base / high per model, the
  weight-median range, the dispersion between models, the gap in σ, and what the price implies (the model run
  backwards). A model that does not fit is returned with `fit: false` and its reason; it is never dropped silently.
- **Class from the statements' shape** (`models.statements.normalise`): `bank`, `insurer_fin`, `steady`, `cyclical`,
  `capital_heavy`, `loss_making`, flag `buyback_distorted`. The fit weights per class are `DATA.fairValueFit`.
- **Every `DATA` value has a `DATA.sources` entry.** Design defaults say ASSUMED in the source text. The daily
  score is frozen per `DATA.dailyScore.rankVersion`; changing a weight or a threshold bumps it.
- **No advice words.** The gate fails on "buy", "sell", "pick", "recommend…" or "target price" in any string of the
  file, and every output carries `DISCLAIMER`.
- **The nightly job is not a Worker.** `tools/run-fin-daily.mjs` runs in `.github/workflows/fin-daily.yml`
  (22:30 UTC Monday–Friday) and commits `data/fin/`. A page reads `data/fin/latest.json` from its own origin; it
  never calls Yahoo or an issuer. A stored list `data/fin/top10/<date>-<kind>.json` is never overwritten, and
  `latest.json` shows the stored lists, so a second run cannot show a list that differs from the record.
- **Sources of the job:** constituents, weights and sectors from the issuer's daily holdings files (SPY and the
  eleven sector funds); prices and annual statements from Yahoo's public chart and fundamentals-timeseries
  endpoints (short User-Agent: a long browser-like one is answered 429); the risk-free rate from `^TNX`.
- **Run it by hand:** `node tools/run-fin-daily.mjs --dry` prints both lists and writes nothing;
  `--limit 40 --out <dir>` for a quick trial.
- **Gateway deploys** run from `.github/workflows/deploy-gateway.yml` on a change under `cf-worker/` once the
  repository secret `CLOUDFLARE_API_TOKEN` exists.
- **Today page** (`Apps/finance-terminal/today.html`, gate `tools/test-fin-today.mjs`): reads `data/fin/latest.json` only; shows
  the stored list, never a recomputed one. Four states on the list: loading, data, kept copy with its date (the last
  good file is kept in `localStorage ft_today_snapshot_v1`), failed with one sentence and Retry. Suite tokens only.
  The terminal links to it as its first tab.
- **Ticker page, universe, method** (`value.html?sym=`, `value.html`, `method.html`; gate `tools/test-fin-value.mjs`): every
  number is read from `data/fin/latest.json` (`all`, `allEtfs`; an ETF row carries its 25 largest holdings in `top`) or
  recomputed by `FINFairValue.models.distribution` from the stored price and σ; statements from `data/fin/st/<SYM>.json`,
  one file per ticker, rewritten by the nightly job only when the statements change. A missing file is one sentence,
  never an error. The method page prints `FINFairValue.data` (fit weights, score ends, eligibility), never a copy.
  Today links each ticker to its page and opens any stored list from `data/fin/index.json`; a stored list is shown
  as stored, even when a later rank version would list other names; it then says which rank made it and which rank the
  method is now (law T7, v3.120.1).
- **Peer multiples** (v3.122.0, laws V16/V17, value-page law V11): `models.peers.multiples(rows)` gives each name the
  quartiles of P/E, P/B and EV/EBIT over the other names of its sector in the same run (positive values only, caps in
  `DATA.peers.max`, at least `DATA.peers.min` = 5 peers per multiple). `fairValue.run(st, {…, peers})` values the name
  at Q1 / median / Q3 of each usable multiple and averages over the multiples; banks and insurers use P/E and P/B only.
  The runner stores the peer set per name (`peers: {sector, used, own, multiples}`); the ticker page shows it.
  Engine 1.1.0, rank 1.2.0.
- **Beneish M** (v3.123.0, laws V18/V19, value-page law V12): `models.quality.beneish(st)` = the 8-variable model of
  Beneish (1999), coefficients in `DATA.beneish`, latest fiscal year against the one before. Returns `{m, flag, parts,
  missing}`; `m` is null when a line is missing (named in `missing`) or a denominator is not positive. Fallbacks:
  depreciation and amortisation for reconciled depreciation, net income for continuing income. AQI keeps securities
  inside other assets (no single securities line in the feed). Eligibility drops M above `DATA.eligibility.beneishM`
  (−1.78) with the reason "statement flag: Beneish M above -1.78". The ticker page shows M, the threshold, the
  8 indices and their weights. Engine 1.2.0, rank 1.3.0.
- **Reader features** (v3.126.0, value-page laws V19–V21): `Apps/finance-terminal/fv-extra.js` is the one
  implementation of the watchlist (`localStorage ft_watch_v1`, never sent anywhere, in-memory fallback), CSV export
  (RFC 4180, `#` comment lines with date and disclaimer, cells starting `= + - @` prefixed so a spreadsheet does not run
  them, raw numbers) and the rank history over the stored lists (`ranked` / `notRanked` / `rows` of each
  `top10/<date>-<kind>.json`, newest 30). Pages never re-implement these. No engine change.
  v3.127.0 (laws V24/V25): `FVX.previous(kind, date)` reads the stored list just before a date and `FVX.move` words
  the change ("▲ 2 since 8 Dec", "new since …", "was 5 on …"); the Today watchlist row is ticker + rank on one line,
  placement and gap under it. The statements growth column is "Per year <first>–<last>": the compound rate between the
  first and last fiscal year (TTM not in it), never a signed zero; share rows apply `DATA.shareClass` (BRK.B in
  Class B equivalents) like the engine does.
- **DDM payout floor** (engine 1.6.0, rank 1.6.0, v3.131.0, law V6d): the dividend model fits a non-financial firm
  only when dividends are at least `classRules.ddmMinPayout` (ASSUMED 40 %) of net income; banks and insurers keep
  it. Measured on 502 names: models-disagree 392 → 324, median |ln(base ÷ price)| 0.553 → 0.455. PRD v3.131.0 note.
- **DCF growth** (engine 1.5.0, rank 1.5.0, v3.130.0, law V6c): the explicit growth is `cashGrowth` = the 3-year FCF
  trend held between sales growth and sales growth + 3 pt, clamped to the growth band; the implied block's "trend" is
  the same number. Measured on 37 large names before adoption: median |ln(DCF ÷ price)| 0.671 → 0.436; a value-driver
  DCF (NOPAT (1 − g ÷ RONIC)) was measured and rejected (breaks low-ROIC acquirers and insurers). PRD v3.130.0 note.
- **Compare** (v3.128.0, value-page law V26): `Apps/finance-terminal/compare.html?s=A,B,C` puts 2 to 4 tickers of the
  stored run side by side: one log axis of base ÷ price and range ÷ price (price = 1), and a table of 31 measures
  (price, range, base, gap σ, placement, today's rank, screening, F-score, class, implied vs actual growth, ke, beta,
  volatility and regime, distance to default, each model's base, own vs sector-median multiples, ETF coverage, data
  date). Every cell is the stored value; rows are not ordered and nothing is coloured or marked better. State lives
  in the URL; CSV through `FVX.csv`. Entry points: "Compare" on the ticker page, "Compare these" in the Today
  watchlist, "Use the watchlist" on the page. Phone: three tickers fit 390 px with no inner sideways scroll and no
  word broken across lines.
  Word cells (name, kind, sector, class, placement, data date) use the text face at every width, number cells mono
  (v3.129.0, V26). Today's Market context and Measured record values read on one line: a long value moves under its label whole (law T8).
- **TTM statements** (v3.125.0, laws V22/V23, value-page laws V15/V18): the runner asks one fundamentals-timeseries
  request for `annual<Line>`, `trailing<Line>` (flows) and `quarterly<Line>` (balance) and stores `ttm = { asOf, flows,
  balanceAsOf, balance }` (newest point per line, only lines dated like net income / equity). `models.statements.normalise`
  takes, line by line, the TTM flow or quarter-end balance dated after the latest fiscal year when it sits inside
  `DATA.ttm.band` (0.5–2 x the fiscal-year value, sign kept; ASSUMED); returns `asOf` (newest date used), `basis`
  (`ttm` | `annual`), `ttmLines`, `fiscalYearEnd`, `latest.ebitda` (TTM EBIT + TTM D&A). Growth, Piotroski F and
  Beneish M stay on fiscal years. `DATA.shareClass` converts the feed's Class A equivalents for BRK.B (x 1,500). Names
  come from the chart feed's long name. Engine 1.4.0, rank 1.4.0.
- **Volatility** (v3.124.0, laws V7/V21, value-page law V13): `models.vol.garch(closes)` = GARCH(1,1) by Gaussian
  maximum likelihood (Nelder-Mead) on demeaned daily log returns; ω = e^a, α + β = 0.9999·logistic(b), α = (α + β)·logistic(c),
  so α, β > 0 and α + β < 1 by construction. Returns `{fit, n, omega, alpha, beta, persistence, halfLife, longRun, current,
  forecast{21,63,252}, logLik}` or `{fit:false, n, reason}` below 250 returns or with zero variance.
  `models.vol.regime(closes)` = latest 63-day value / median of every rolling 63-day value, words by `DATA.vol.regime`
  (0.8 / 1.25, a convention). The runner stores `vol` per stock and ETF; the ranked σ stays `hist(closes, 252)`.
  Engine 1.3.0, rank unchanged 1.3.0.
  v3.124.1 (engine 1.3.1): a fit on the edge (α or β < `DATA.vol.boundary.minParam` 0.001, or α + β ≥
  `maxPersistence` 0.999) returns `{fit:false, boundary:true, reason, omega, alpha, beta, persistence}`: no long-run level
  is claimed. The first live run had 15 such names (BDX long run 0.01 %, FFIV 209 %).
- **Feed gaps** (v3.123.0, law V20): `models.statements.fillFeedGaps(annual)` returns a copy in which an empty
  `TotalRevenue` takes `OperatingRevenue` and an empty `EBITDA` = EBIT + depreciation per fiscal year that has both.
  It never makes a line without its inputs. The runner applies it to every ticker (the feed stopped sending both lines on
  8 Dec 2026; without the fill every ticker read "no statements" and no list was made).
- **Record lists** (v3.121.2, law V15): the record measures `models.daily.recordLists(stored, today)` = every stored list in
  date order, plus today's only for a date with no stored list. A rerun on a stored date never replaces the stored list.
- **Record page** (`Apps/finance-terminal/record.html`, gate `tools/test-fin-record.mjs`, v3.121.0): reads `record` of
  `data/fin/latest.json`. `models.daily.scoreboard` returns, besides the horizon means, `perList` (newest first: date,
  rankVersion, names, and per horizon `{ret, bench, excess, hit, priced}` or `null` while the list is younger than the
  horizon) and `cumulative` (growth of 1 held in the list in force each trading day, the latest stored list dated on or
  before the previous day, against the same in SPY: `{date, list, bench, diff}`, starting at 0 on the first list). A
  horizon with no measured list reads "not yet measurable", never 0; no backtested line is drawn beside it.
