# PRD-FIN-FAIR-VALUE v2 — Fair value, a daily Top 10 and a new Finance Terminal screen (US stocks and ETFs)

**Owner requests, 2026-12-05 (in order):**
1. "Sempurnakan [the investing and screening app] dan tambahkan logika algo ini untuk fair price, compare dengan
   laporan keuangan. Deep research dulu, rancang detail PRD." Attached: a 73 s video on the Black-Scholes equation.
2. "Sempurnakan lagi."
3. "Selalu akan kasih Top 10 setiap hari based screening saat ini dan tambahan algo ini."
4. "ETF, US stocks aja."
5. "Ubah UI/UX untuk itunya, agar bagus. Deep research dan rancang perubahan UI/UX."

**Status:** design only. No code is changed by this document. Every number was computed or probed on 2026-12-05
from the source named beside it, or is marked ASSUMED.

**What changed from v1:** scope is US stocks and US ETFs (Indonesian tickers are out of this PRD); a daily Top 10
(§7); an ETF valuation method (§5.9); a redesign of the Finance Terminal around these (§8); open items O2 and O3 of
v1 are closed by probes (§3).

---

## 0. Which app this is

The admin panel (`rz-ops-p7x3k9m.html`) has three finance sections, each an iframe:

| admin menu | app | file | today |
|---|---|---|---|
| Stock Investment | DCA Intelligence v4 | `Apps/dca-app/` | DCA plan, FIRE tracker. No valuation. |
| **Finance Terminal** | Finance Terminal | `Apps/finance-terminal/index.html` (284 kB) | 13 tabs incl. Stocks and **Screener** |
| IDR Stocks | StockMap Indonesia | `Apps/stock_screener/prototype/` | IDX free-float screener (not in this PRD) |

Shared engine: `fin-engine.js` (FIN Engine 1.0.0; gate `tools/test-fin-engine.mjs`, 368 passed on 2026-12-05).
Live data: Cloudflare Worker `rz-finance-gateway` (`cf-worker/`), which already has two KV namespaces and a
`scheduled()` handler that is empty and whose cron is commented out.

**Target: Finance Terminal + FIN Engine + gateway.**

---

## 1. The video, and the part of it that can price a share

### 1.1 Content (read from 24 frames) and check

- Black-Scholes call: `C = S·N(d1) − K·e^(−rT)·N(d2)`, `d1 = [ln(S/K) + (r + σ²/2)T] / (σ√T)`, `d2 = d1 − σ√T`.
- Example: SPY 738.82, K 739, σ 14.2 %, T 29 days, r 4.2 % → **$12.96**; one week less $11.13.
- Its weak point: one constant σ. Real prices give a different σ per strike (the smile) and σ moves in time (GARCH).
- Its lasting use: **run it backwards** — real price in, volatility out ("every dot is a Black-Scholes number").

**My run, same inputs:** C = 12.95, one week less 11.13, and 12.96 inverts to σ = 14.21 %. The video is correct;
these are golden test V1.

### 1.2 What transfers

Black-Scholes prices an option given the share price. It does not value the share. Four of its ideas do transfer:

| idea | what it becomes | section |
|---|---|---|
| formula run backwards | **market-implied expectations**: the growth or ROE the price requires, set against the statements | §5.3 |
| σ sets the width of outcomes | **price range with probabilities**; a gap to fair value measured in σ | §5.4 |
| constant σ is wrong | three volatility estimates side by side (history, EWMA, GARCH) | §5.4 |
| an option = right to buy at a strike | **equity as a call on the firm's assets, debt as strike** (Merton) | §5.5 |

Statement-based valuation is the anchor. The option logic bounds it, tests it and says how much the market disagrees.
For ETFs, whose price is the option's underlying in the video (SPY), the listed option market itself is a later
phase (§11, F8).

---

## 2. Where the app stands (evidence)

| # | finding | evidence |
|---|---|---|
| S1 | Valuation math exists in the engine and no screen uses it. | `models.valuation` = `dcf`, `graham`, `ddm`, `multiplesFairValue`; `grep -c "models.valuation" Apps/finance-terminal/index.html` = **0** |
| S2 | The stock page shows ratios, not a value. | `renderStockFinancials()`: P/E, P/B, EV/EBITDA, margins from Finnhub `/stock/metric` |
| S3 | The engine never reads a financial statement. | it receives ratios only |
| S4 | The screener universe is 60 US names; "value" = inverse P/E, P/B, EV/EBITDA. | `cf-worker/src/symbols.js` `SCREENER_UNIVERSE` 60; `FIN_ENGINE.md` §scoring |
| S5 | ETFs appear only as proxies (11 sector, 7 bond, 12 futures proxies). No ETF is screened or valued. | `symbols.js` |
| S6 | No daily list, no history of past rankings, no cron. | `scheduled()` empty; `[triggers]` commented |
| S7 | The technical gauge has no forward edge by the engine's own backtest. | `FIN_ENGINE.md` §Accuracy |
| S8 | **When the gateway is unreachable the terminal is an empty frame.** Overview: 4 blank tiles and 7 empty cards under "Loading market data…". Stock page: 12 skeleton cards, 2,049 px of nothing. The message "gateway unreachable … some ISPs block `*.workers.dev`" appears only on the Screener tab. | my screenshots of the live page, 1440 and 390, 2026-12-05 (`ft/overview-1440.png`, `ft/stocks-1440-full.png`, `ft/screener-1440.png`) |
| S9 | 13 tabs of equal weight; the stock page is 12 cards of equal weight with no conclusion at the top. | same screenshots |
| S10 | Two accents: a green logo and teal buttons beside the amber accent of the suite. | same screenshots; `FINANCE_SUITE_STANDARD.md` carries one accent |

---

## 3. Research findings (sources in §14)

### 3.1 Data (own probes, 2026-12-05)

| # | finding | consequence |
|---|---|---|
| R1 | Yahoo `ws/fundamentals-timeseries` answers 200 with no key or crumb. 24 tickers probed with 34 line items: every one returned **4 fiscal years**. | statements are free; gateway route `/fundamentals` |
| R2 | US coverage is near complete (AAPL, MSFT, NVDA, KO: 32 to 33 of 34 items; missing only minority interest / deposits). Always present on all 24: revenue, net income, FCF, equity, total debt, cash, total assets, total liabilities, retained earnings, interest expense, tax, pretax income, SG&A, net PPE, shares. | Piotroski, Altman and **Beneish are computable for US** (v1 open item O3 closed) |
| R3 | A bank has no EBIT, current assets, gross profit, capex or EBITDA and does have deposits (JPM). | **sector class can be read from the statements' shape**, no profile feed needed |
| R4 | `quarterly*` and `trailing*` series exist (TTM net income and FCF, latest quarter 2026-09-30). | valuation uses TTM, so it is at most one quarter old |
| R5 | `^TNX` on the chart endpoint gives the US 10-year yield (5.02 % on 2026-12-05). | risk-free is live, not typed (v1 open item O2 closed) |
| R6 | Damodaran table, updated 5 Jan 2026: United States Aa1, total equity risk premium **4.46 %**. | `DATA.markets.US.erp` with source and date |
| R7 | SSGA publishes the full SPY holdings file (daily, xlsx, 200 OK, about 500 rows with weights; top weight 7.91 %). | ETF look-through valuation is feasible from issuer files |
| R8 | Yahoo `v7/finance/options` returns 401 without a cookie and crumb; the crumb endpoint answered 429 to this machine. | option-chain data unproven → phase F8 behind a feasibility probe |
| R9 | The gateway on `*.workers.dev` did not connect from this network (S8). | a custom domain for the gateway is part of the plan (O1) |

### 3.2 Method

| # | finding | consequence |
|---|---|---|
| M1 | Banks cannot be valued on free cash flow (Damodaran): use excess return or dividends. | fit table by class |
| M2 | Merton (1974): equity is a call on assets with debt as strike; distance to default from equity value and volatility. | structural check, non-banks |
| M3 | Reverse DCF (Rappaport and Mauboussin): start from price, solve the expectations. | "what the price implies" |
| M4 | **Morningstar's rating compares price with fair value, and the discount needed for the top rating grows with an "uncertainty" rating** (low … extreme; 20 % at low uncertainty). | our label depends on the range width and σ, not on a fixed % |
| M5 | **Morningstar values an ETF by look-through**: asset-weighted fair value of the covered holdings; uncovered holdings assumed at fair value; coverage stated. | §5.9 uses the same construction with our own estimates |
| M6 | Value-to-price (Frankel and Lee), F-score (Piotroski) and M-score (Beneish) carried return information in published studies; part is explained by other factors. | shown as inputs, no prediction claim |
| M7 | Published "top lists" (Seeking Alpha Top Rated, Zacks Rank #1) disclose a method and self-reported or backtested performance; neither publishes turnover or an auditable day-by-day record. | our list keeps **every day's list and its later returns**, shown as measured (§7.5) |
| M8 | Dashboard practice: lead with the conclusion, defer detail (progressive disclosure), show timestamps as a trust signal, cut density. | §8 |

### 3.3 The models disagree: measured on US names

Statements FY latest (Yahoo), prices 2026-12-05, r_f 5.02 %, ERP 4.46 %, β against SPY (Blume-adjusted):

| ticker | price | k_e | σ 1 y | DCF at 0 / 5 / 10 % growth | **implied 5-y FCF growth** | actual 3-y FCF growth | residual income | Graham | DD |
|---|---|---|---|---|---|---|---|---|---|
| AAPL | 345.87 | 9.4 % | 25.0 % | 125 / 167 / 222 | **18.0 %** | 11.0 % | 368 (ROE 118 %: not valid) | 40 | 17.0 |
| MSFT | 450.00 | 9.2 % | 33.8 % | 123 / 165 / 221 | **22.9 %** | 4.0 % | 147 | 155 | 12.3 |
| KO | 95.72 | 6.8 % | 19.1 % | 21 / 31 / 45 | **21.8 %** | −17.8 % | 22 | 23 | 13.5 |
| XOM | 162.30 | 6.9 % | 27.4 % | 119 / 164 / 223 | **4.9 %** | −26.1 % | 74 | 98 | 11.1 |
| NVDA | 138.81 | 12.6 % | 50.9 % | 37 / 48 / 62 | **25.9 %** | 193.9 % | 89 | 27 | 11.1 |
| JPM | 317.85 | 9.2 % | 23.0 % | not valid (bank) | — | — | 180 | 253 | not valid |

What this proves for the design:
- One "fair price" would be false. The page shows a **range per model** and **what the price implies**.
- "Implied vs actual" is the most informative line: MSFT's price needs 22.9 % a year against 4.0 % delivered.
- Residual income breaks when buybacks shrink book value (AAPL ROE 118 %). Rule: ROE above 60 % or negative equity
  → residual income and Graham are "not fit: book value distorted by buybacks".
- With σ 25 %, AAPL's one-year 1σ band is 287 to 473. A 10 % "discount" is inside noise. The label must use σ.

---

## 4. Principles (binding)

1. **Never one number.** Low / base / high per model, and the spread between models.
2. **Fit and inputs are declared.** Not fit or input missing → `null` with the reason, shown as a row.
3. **Statements are dated and sourced** (period end, currency, source). Older than 15 months = STALE.
4. **Assumptions are visible and editable**, each with its basis; defaults live in `DATA` with `sources`.
5. **Run it backwards** wherever a model takes an assumption.
6. **No advice.** Descriptive wording; the engine disclaimer on every output; the words "buy", "sell", "pick",
   "recommendation" and "target price" never appear. The list is "Top 10 by score".
7. **Deterministic**; the same inputs give the same list in the Worker, the browser and Node.
8. **Engine first**: all math in `fin-engine.js`, gate-tested; pages render.
9. **A record, not a claim**: every daily list is stored unchanged and its later returns are shown next to it.

---

## 5. Model catalogue (FIN Engine 1.1.0)

New namespaces: `statements`, `costOfCapital`, `valuation` (extended), `implied`, `options`, `vol`,
`distribution`, `credit`, `quality`, `fairValue`, `etf`, `daily`.

### 5.1 `models.statements`

Input: `/fundamentals` payload (annual + quarterly + trailing). Output per period: the 34 items of R1, derived
EPS, BVPS, ROE, margins, payout, net debt, 3-year CAGRs, `missing[]`, and **`class`**:

| class | rule (from the statements' shape, R3) |
|---|---|
| `bank` | EBIT, current assets and gross profit absent; deposits or net interest income > 50 % of revenue |
| `insurer_fin` | EBIT absent, deposits absent |
| `buyback_distorted` | ROE > 60 % or equity ≤ 0 (flag; combines with a class below) |
| `loss_making` | TTM net income ≤ 0 or 3-year mean FCF ≤ 0 |
| `cyclical` | 4-year coefficient of variation of EBIT > 0.5 |
| `steady` | none of the above |

Sanity laws: `|assets − liabilities − equity − minority| / assets < 2 %`; FCF = reported, else OCF − capex;
TTM preferred over the last fiscal year when the latest quarter is newer.

### 5.2 Statement-based fair value

| model | formula | fit |
|---|---|---|
| **DCF, 3 stage** | years 1–5 at g₁, years 6–10 linear fade to g∞, terminal `FCF₁₁/(k − g∞)`; equity = EV − debt + cash | not `bank`, `insurer_fin`; `loss_making` only with normalised margin |
| **Residual income** | `V = BV₀ + Σ (ROEₜ − kₑ)·BVₜ₋₁/(1+kₑ)ᵗ`, ROE fades to kₑ over N = 10 | all except `buyback_distorted`; primary for `bank` |
| **Dividend discount, 2 stage** | 5 years at g₁, then Gordon | payers with payout ≤ 100 % |
| **Earnings power value** | `normalised EBIT × (1 − tax)/k`, no growth | not `bank`, `insurer_fin` |
| **Peer multiples** | class-median P/E, EV/EBIT, P/B × own metric | ≥ 5 peers with data |
| Graham number | `√(22.5·EPS·BVPS)` | floor reference only, not weighted |

Each returns `{low, base, high, inputs, assumptions, fit, missing, asOf}`. Low and high come from the assumption
band of §5.6.

### 5.3 `models.implied`

| output | solved from | compared with |
|---|---|---|
| implied 5-year FCF growth | DCF(g) = price (bisection, g ∈ [−50 %, +80 %]) | actual 3-year FCF CAGR, and revenue CAGR |
| implied long-run ROE | residual income(ROE) = price | 3-year mean ROE |
| implied dividend growth | DDM(g) = price | 3-year dividend CAGR |
| implied years of excess return | N with residual income(N) = price | default 10 |

Words (thresholds in `DATA`, each with a basis): gap = implied − actual; `≤ −5 pt` "priced below the trend",
`−5…+5` "priced on the trend", `+5…+10` "priced above the trend", `> +10` "priced far above the trend".

### 5.4 `models.options`, `models.vol`, `models.distribution`

- `options`: `bsCall`, `bsPut`, `d1d2`, greeks, `impliedVol` (bisection, 1e-6), put-call parity. Normal CDF:
  Abramowitz-Stegun 7.1.26, error ≤ 7.5e-8.
- `vol` from daily closes: close-to-close (252 and 60 days), EWMA λ = 0.94, GARCH(1,1) by maximum likelihood
  (Nelder-Mead, α + β < 1) with the forecast to horizon T; `volRegime` = current against the 2-year median;
  quality flag when fewer than 120 closes.
- `distribution` (lognormal, drift μ, σ, T): quantiles 5/16/50/84/95 % at 3, 6, 12 months; `probBelow(x)`;
  **`gapSigma = ln(fairBase/price)/(σ√T)`**.

### 5.5 `models.credit` (Merton)

Inputs: market cap E, σ_E, default point D = current liabilities' debt part when split, else short-term debt +
½ long-term debt, else total debt (stated), r, T = 1.
Solve `E = V·N(d1) − D·e^(−rT)·N(d2)` and `σ_E·E = N(d1)·σ_A·V`. Outputs: V, σ_A, D/V,
`DD = [ln(V/D) + (r − σ_A²/2)T]/(σ_A√T)`, `N(−DD)` labelled "model default probability (textbook Merton, not a
rating)". Off for `bank` and `insurer_fin`. DD < 2 caps confidence and adds the line "value depends on survival".

### 5.6 `models.costOfCapital`

`kₑ = r_f + β·ERP`. r_f = `^TNX` (live, with time). ERP = 4.46 % (Damodaran, 5 Jan 2026; reviewed each January
and July). β: 2 years of daily returns against SPY, Blume-adjusted (0.67β + 0.33), clamped [0.4, 2.0].
WACC: market-value weights; cost of debt = interest expense / average debt, bounded [r_f, r_f + 6 pt]; tax =
tax provision / pretax income, bounded [0, 35 %], else 21 %.
Band: growth = historical ∓ 1 standard error, bounded [−10 %, +25 %]; k ± 1 pt; g∞ ∈ {2, 3, 4 %} and < r_f.
Terminal value above 75 % of EV → flag "value rests on the terminal".

### 5.7 `models.quality`

Piotroski F (x of 9 scored), Altman Z (non-financial), accrual ratio, cash conversion (3-year FCF / net income),
Beneish M (8 variables, only when all are present; R2 says they are for US non-banks).

### 5.8 `models.fairValue`

```
{ range:{low,base,high},  models:[{id,low,base,high,fit,weight,missing}],
  dispersion, marginOfSafety, vp, gapSigma, probBelowLow, probAboveHigh,
  implied:{…}, uncertainty:'low'|'medium'|'high'|'very high',
  confidence:{coverage,agreement,freshness,quality,total},
  label, disclaimer }
```

- base = weight-median of the fitted models' bases; range = weight-median of lows and highs.
- **uncertainty** (the Morningstar idea, M4, with our own inputs): from `dispersion`, σ, `class` and DD.
- **label** uses the range and σ together:
  `below range` (price < low and gapSigma > 0.5), `inside range`, `above range` (price > high and gapSigma < −0.5),
  else `near the range edge`.
- Fit weights (`DATA.fairValueFit`, **ASSUMED design defaults**, editable, shown on the method page):

| class | DCF | residual income | DDM | EPV | multiples | Merton |
|---|---|---|---|---|---|---|
| bank, insurer_fin | off | 0.50 | 0.25 | off | 0.25 | off |
| steady | 0.35 | 0.25 | 0.15 | 0.10 | 0.15 | on |
| cyclical | 0.20 (normalised) | 0.25 | 0.10 | 0.30 | 0.15 | on |
| loss_making | 0.40 | 0.20 | off | off | 0.40 | on |
| + buyback_distorted | — | off (weight moved to DCF and multiples) | — | — | — | — |

### 5.9 `models.etf` — valuing an ETF

An ETF has no statements. Its price tracks its net asset value by arbitrage, so "is the ETF mispriced against NAV"
is not the question. The question is **what the basket inside is worth**. Method (M5):

1. Holdings and weights from the issuer's daily file (SSGA, iShares, Vanguard, Invesco: one adapter each;
   R7 proves SSGA).
2. For each holding with a `fairValue`: `vpᵢ = baseᵢ/priceᵢ`, and the same for low and high.
3. `ETF V/P = Σ wᵢ·vpᵢ` over covered holdings, re-normalised; uncovered holdings assumed at 1.00; **coverage %
   by weight is printed** and coverage under 60 % returns "not enough coverage".
4. Look-through fundamentals by the harmonic rule: earnings yield, FCF yield, implied growth (weighted),
   weighted F-score, share of weight "priced far above the trend".
5. From its own price series: σ (three estimators), the 12-month quantile band, drawdown, tracking of its index,
   and cost (expense ratio from the issuer file).
6. Equity-ETF only in this PRD (broad, sector, factor, dividend). Bond, commodity, leveraged and inverse ETFs are
   listed as "not valued: no equity holdings" and never enter the Top 10.

ETF universe v1: 40 US equity ETFs (11 sector SPDRs, SPY, QQQ, DIA, IWM, VTI, VOO, RSP, the major factor and
dividend funds); the list lives in `DATA.universes.ETF` with issuer and holdings URL per row.

---

## 6. Data: gateway routes and the nightly job

| route | source | returns | cache |
|---|---|---|---|
| `GET /fundamentals?sym=` | Yahoo fundamentals-timeseries, explicit `period1/period2`, annual + quarterly + trailing | 34 items × periods, `missing[]`, `source`, `fetchedAt` | KV 24 h |
| `GET /rates` | `^TNX` | `{rf, asOf}` | 1 h |
| `GET /holdings?etf=` | issuer file → `[{sym, weight}]`, expense ratio, `asOf` | KV 24 h |
| `GET /fairvalue?syms=` (≤ 50) | KV snapshot of the nightly run | §5.8 compact objects | until next run |
| `GET /top10?date=&kind=stocks\|etfs` | KV | the stored list of that day (§7.4) | immutable |
| `GET /top10/record` | KV | every list with later returns (§7.5) | 24 h |
| `GET /version` | — | route list, engine version, last run | — |

**Universe:** stocks = S&P 500 constituents taken from the SPY holdings file itself (so membership has a source
and a date); 60 today → about 500. ETFs = 40 (§5.9).

**Nightly job** (`scheduled()`, cron `30 22 * * 1-5` UTC = after the US close and the issuer files):
1. holdings and constituents; 2. quotes and 2-year candles (batched, ≤ 4 in flight as today);
3. fundamentals for the tickers whose KV copy is older than 7 days or that reported since (about 75 a day);
4. engine run in the Worker (`engine-shim.js` already exists) → `fairValue` per stock, `etf` per fund;
5. `daily.rank` → the two lists; 6. write `top10:<date>:<kind>` (never overwritten) and update the record.

Budget: one run ≤ 700 subrequests (500 quotes in batches of 50 = 10, candles 540, fundamentals ≤ 80, holdings 40),
inside the Workers paid-plan limit of 1,000 per invocation and split in two invocations on the free plan (50).
**The plan the account is on is an owner fact (O1).**

Deploy and the custom domain (R9) are owner actions; until then F1–F3 ship as engine and tests, and a local
script `tools/run-fin-daily.mjs` produces the same list from this machine for review.

---

## 7. The daily Top 10

### 7.1 What it is

Two lists every US trading day: **Top 10 stocks by score** and **Top 10 equity ETFs by score**, each row with the
reasons, the data dates and what changed since yesterday. Descriptive ranking, not advice (principle 6).

### 7.2 Eligibility (a ticker must pass all, else it is listed under "not ranked" with the reason)

| rule | stocks | ETFs |
|---|---|---|
| data | statements ≤ 15 months old, ≥ 3 fiscal years, price series ≥ 250 days | holdings coverage ≥ 60 % by weight |
| size / liquidity | market cap ≥ $2 bn, 20-day median dollar volume ≥ $10 m | assets ≥ $500 m |
| confidence | `confidence.total` ≥ 0.4 and ≥ 2 fitted models | — |
| survival | DD ≥ 2 or bank | — |
| statement quality | Beneish M below −1.78 when computable; F ≥ 4 | — |
| type | common stock | equity ETF, not leveraged or inverse |

### 7.3 Score

`score = 0.5 × screening + 0.5 × intrinsic`, both 0–100.

- **screening** = today's FIN score exactly as the screener computes it (`models.score.stock`, preset
  `balanced`, the seven factors). Nothing in it changes, so "based on the screening now" is literal.
- **intrinsic** = the new algorithm, four parts of 25 each:

| part | measure | 0 points | full points |
|---|---|---|---|
| value | `vp` = fair base / price | ≤ 0.8 | ≥ 1.3 |
| expectations | implied growth − actual growth | ≥ +10 pt | ≤ −5 pt |
| significance | `gapSigma` (is the gap larger than noise) | ≤ 0 | ≥ 1.0 |
| agreement | 1 − dispersion between models | dispersion ≥ 100 % | ≤ 30 % |

  For ETFs the same four parts use the look-through values of §5.9; "agreement" is holdings coverage.
- The 50/50 split and the band ends are **ASSUMED design defaults** in `DATA.dailyScore` with a basis line each.
  They are frozen per version; a change bumps `rankVersion`, which is stored with every list.

Ties: higher confidence, then larger market cap. Sector cap: at most 3 of 10 from one sector (stocks).

### 7.4 Stability and the stored record

- Hysteresis: a name on yesterday's list stays while its rank is ≤ 15; a new name enters at rank ≤ 10.
  Expected turnover is measured and shown, not promised.
- Stored per day and kind, immutable:
  `{date, kind, rankVersion, engineVersion, rf, universeSize, eligible, rows:[{rank, sym, score, screening,
  intrinsic, parts, price, fairLow, fairBase, fairHigh, gapSigma, impliedG, actualG, class, reasons[3],
  statementDate, change:'new'|'up'|'down'|'same'|null}], dropped:[{sym, why}]}`.
- A day with a failed run stores `{date, status:'no list', reason}`. No list is ever back-filled.

### 7.5 The scoreboard (principle 9)

For every stored list: equal-weight forward return at 1, 5, 21 and 63 trading days, minus SPY over the same days;
hit rate (share of names above SPY); average turnover; count of lists. Shown as a table and a small-multiple line
of cumulative difference against SPY, from the first stored day. Wording: "measured since <first date>, n lists;
too few to conclude" until n ≥ 250. No backtested line is ever drawn beside it.

This also builds what the free data lacks (§10): point-in-time inputs, stored the day they were known.

### 7.6 Delivery

- **Terminal:** the new home screen (§8.2).
- **Alerts tab:** an optional alert "today's list is ready" and "a watchlist name entered or left the list"
  (in-app only; no e-mail or push is designed here).
- **Export:** CSV and a one-page print view of the day's list with the method link.

---

## 8. UI/UX redesign of the Finance Terminal

### 8.1 Problems to fix (from §2) and the rules that answer them

| problem | rule |
|---|---|
| S8: empty frame when data fails | **every region has four states**: loading (skeleton ≤ 8 s), data, stale ("as of 21:40, gateway unreachable"), failed (one sentence + Retry). The last good snapshot is kept in `localStorage` per route with its time and shown as stale. The gateway banner is on **every** tab. |
| S9: 13 equal tabs | **5 primary destinations**; the rest under "Markets" |
| S9: 12 equal cards on the stock page | **conclusion first**: a summary band, then detail by progressive disclosure (M8) |
| S10: two accents | one accent (suite amber, `--fs-*` tokens); green and red only for price change and state; the logo mark takes the ink colour |
| no dates on numbers | every block header carries its source and time (M8 trust signal) |
| dense tables on a phone | at 390 px a row becomes a two-line card; nothing scrolls sideways |

House rules that bind it: `FINANCE_SUITE_STANDARD.md` (tokens), `ANTI_VIBECODE_STANDARD.md` (graphite panels,
1 px hairlines, radius ≤ 4 px, no gradient text, no glass, no hover lift, no ticker tape: the scrolling price tape
at the top is removed, it is rejected pattern 14), `MOTION_STANDARD.md` (tab change by keyboard = no animation;
transform/opacity only; reduced motion respected).

### 8.2 Navigation

```
before:  Overview | Stocks | Forex | Crypto | Commodities | Screener | Watchlist | News | Sectors | Posture | Economy | Futures | Alerts
after:   Today | Screener | Stock / ETF | Watchlist | Markets ▾ (Overview, Sectors, Posture, Economy, Futures, Forex, Commodities, Crypto, News) | Alerts
```

Keyboard: `1`–`5` for the primary destinations, `/` search, `g m` Markets menu. On a phone: a bottom bar with the
five, 56 px, safe-area inset.

### 8.3 Today (new home)

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ TODAY · Fri 5 Dec 2026 · list of the close of 4 Dec · run 22:41 UTC · universe 503 stocks, 40 ETFs     │
├──────────────────────────────────────────────────────┬─────────────────────────────────────────────────┤
│ TOP 10 STOCKS BY SCORE              [Stocks] [ETFs]  │ MARKET CONTEXT                                  │
│ #  ticker  score  price   fair range      gap  why   │ S&P 500   6,9xx  −0.4 %                         │
│ 1  XOM  ▲2  81   162.30  [──●────────]  +0.9σ        │ 10-y yield 5.02 %     σ of SPY 14 % (low)       │
│      priced on 4.9 % growth · F 7/9 · 3 models agree │ Posture: … (existing tab's one-line read)       │
│ 2  …                                                 ├─────────────────────────────────────────────────┤
│ …                                                    │ SCOREBOARD since 8 Dec 2026 · 12 lists          │
│ 10 …                                                 │ +5 d: +0.3 % vs SPY · hit 54 % · turnover 1.1/d │
│ entered: ABC, DEF · left: GHI (rank 17)              │ too few lists to conclude          [Open record]│
├──────────────────────────────────────────────────────┴─────────────────────────────────────────────────┤
│ not ranked today: 41 (17 statements stale · 12 below confidence · 8 DD < 2 · 4 flagged M-score) [List] │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- A row: rank and change marker, ticker and name, score (number, with a 2-part bar screening | intrinsic), price,
  **range bar** (fair low–high as a track, price as a marker), gap in σ, one reason line of ≤ 3 facts.
- Row click or Enter opens the Stock / ETF page. Hover shows the four intrinsic parts.
- Phone: each row is a card (rank, ticker, score on line 1; range bar on line 2; reason on line 3); the context
  and scoreboard collapse under the list.
- Empty states: "No list for today yet: the run starts at 22:30 UTC" with yesterday's list marked "previous
  close"; "No list: <reason>" on a failed run.

### 8.4 Stock page (rebuilt order)

```
AAPL  Apple Inc. · Technology · class steady                     345.87  +0.6 %   as of 4 Dec close
┌ SUMMARY ────────────────────────────────────────────────────────────────────────────────────────────┐
│ Fair range 165 – 240      price is above the range (−1.4 σ)      uncertainty medium · confidence 0.62│
│ The price needs FCF to grow 18.0 % a year for 5 years. The last 3 years: 11.0 %.                     │
│ Score 61 (screening 78 · intrinsic 44)        rank 212 of 503 today                                  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
[ Valuation ] [ Statements ] [ Price & risk ] [ Chart ] [ Company ] [ News & filings ]
```

- **Valuation** (default): the range chart (one row per model: low ● base ○ high, the ±1σ 12-month price band as a
  shaded track, the price marker), then "What the price implies" (§5.3), then the assumptions (editable, reset,
  marked "your assumptions" when changed), then models that are not fit, kept visible with the reason.
- **Statements**: 4 fiscal years + TTM in one table (revenue, EBIT, net income, FCF, equity, debt, shares), a
  spark per row, growth rates, quality scores (§5.7), every figure with its period end; "Open the filing" link to
  SEC EDGAR (the existing filings block moves here).
- **Price & risk**: volatility by three estimators and the regime; quantile table at 3 / 6 / 12 months;
  "probability below the range's low in 12 months"; Merton block (asset value, asset σ, DD) or the bank reason.
- **Chart / Company / News & filings**: the existing blocks, unchanged in content, regrouped.
- The current "Analyst rating" and "Analyst price targets" blocks stay under Company, labelled as third-party
  opinion; they are never mixed into the fair range.
- Phone: the summary band, then the six sections as an accordion; only Valuation open.

### 8.5 ETF page

Summary band (look-through V/P, coverage %, "x % of the weight is priced far above the trend", expense ratio,
σ regime); then **Holdings** (top 25 with weight, each holding's range bar and gap, a bar of the weight by label:
below / inside / above range / not covered); **Price & risk** (as for stocks, without Merton); Chart.
"Not valued: no equity holdings" for other ETF kinds, with the price and risk section still shown.

### 8.6 Screener

- One table for stocks and one for ETFs (toggle), 503 / 40 rows, virtualised, sticky header and first column.
- Default columns: rank, ticker, score, price, range bar, V/P, gap σ, implied − actual growth, F-score, class.
  A column chooser adds the rest (models' bases, DD, M-score, dispersion, statement date, the seven factors).
- Filters as chips above the table (class, sector, label, "passes eligibility", ranges by slider with typed
  entry). Presets: the existing strategies plus "Below range, statements sound", "Priced below the trend",
  "Priced far above the trend". The current filter set is written to the URL so a view can be reopened.
- The seven-factor score keeps its meaning; the new "intrinsic" factor has weight 0 in the existing presets, so
  their rankings do not move (law V11).
- Phone: two-line cards, sort and filter in a bottom sheet (`RZSheet`).

### 8.7 Record and method

- **Record** (from Today): the scoreboard of §7.5 and a date picker that opens any stored list as it was.
- **Method page** `manual/finance-fair-value.html`: every formula of §5, the fit table, the score, the
  eligibility rules, the sources, the limits of §10 and §12. Linked from every block header ("How this is
  computed").

### 8.8 Copy, colour, accessibility

- Copy: sentences a reader can check ("priced on 18.0 % growth; 3 years actual 11.0 %"), no adjectives of
  quality, units always, "not applicable: bank" not "N/A".
- Colour: state is never colour alone; the range bar carries the marker position and the text label.
  Text contrast AA in both themes (gate T3 of `test-rz-ops-theme.mjs` already covers the embedded terminal).
- Keyboard: every row and control reachable; the range chart has a text table twin for screen readers.
- Performance: Today paints from the KV snapshot in one request; first contentful paint ≤ 1.5 s on the lane
  machine; an assumption edit recomputes ≤ 50 ms p95.

---

## 9. Laws and gates

Engine laws in `tools/test-fin-engine.mjs` (Node), browser laws in new `tools/test-fin-fair-value.mjs`, worker
laws in `cf-worker/test/`. Each is red before green; the red line goes in the release note.

| law | claim | red condition |
|---|---|---|
| V1 | `bsCall(738.82, 739, .142, 29/365, .042)` = 12.95 ± 0.01; T = 22/365 → 11.13 ± 0.01; `impliedVol(12.96,…)` = 0.1421 ± 0.0002 | function absent |
| V2 | put-call parity ≤ 1e-8 on 200 seeded inputs; greeks = finite differences ± 1e-4 | sign error in `d2` |
| V3 | DCF, residual income, DDM, EPV match hand-worked fixtures (AAPL, MSFT, KO, XOM, JPM, NVDA statements of §3.3, stored with source and date) ± 0.01 % | wrong discount exponent |
| V4 | round trip `implied.growth(dcf(g))` = g ± 1e-6 for g ∈ {−10, 0, 5, 15 %}; same for ROE and dividend growth | one-year shift |
| V5 | Merton residuals < 1e-8; fixture DDs reproduce §3.3 ± 0.1 | D = total liabilities |
| V6 | class rules: JPM fixture → `bank`, DCF/EPV/Merton off with a reason; AAPL → `buyback_distorted`, residual income off; a fixture without EBIT → EPV `missing:['ebit']` | route JPM through DCF |
| V7 | GARCH recovers seeded (ω, α, β) within 15 %; α + β < 1 always | unconstrained fit |
| V8 | every new `DATA` value has `sources`; every output has the disclaimer; no output or page string contains "buy", "sell", "pick", "recommend", "target price" | bare constant; planted word |
| V9 | ETF look-through: a 3-holding fixture gives the hand value; coverage < 60 % → "not enough coverage"; a bond ETF → "not valued" | uncovered holdings dropped instead of set to 1.00 |
| V10 | `daily.rank` is deterministic (same input twice = identical JSON); sector cap ≤ 3; hysteresis keeps rank ≤ 15; an ineligible ticker never appears and has a reason | plant a stale-statement ticker with a high score |
| V11 | existing screener rankings for existing presets are unchanged (30-ticker snapshot) | weight 0.1 on the new factor |
| V12 | a stored list is immutable: a second run for the same date does not change it; a failed run stores "no list" | overwrite |
| V13 | scoreboard arithmetic: a 3-list fixture gives the hand-computed forward returns and hit rate; lists younger than the horizon are excluded, not counted as zero | count missing as 0 |
| V14 | page = engine: for 6 tickers and 3 ETFs every shown number equals the Node engine on the same payload; an edit recomputes < 50 ms p95 | page-side formula |
| V15 | four states: with `/top10` blocked Today shows the stale snapshot with its time; with no snapshot it shows the failure sentence and Retry; **0 regions left as skeleton after 8 s** on every tab | today's page (S8) fails this |
| V16 | 390 and 1440, dark and light: axe 0 serious, no sideways scroll, text ≥ 11 px, 0 page errors; 5 primary destinations; one accent hue in chrome (hue band, not hex) ; no scrolling tape | today's page fails (13 tabs, tape, teal) |
| V17 | gateway: `/fundamentals?sym=AAPL` ≥ 3 fiscal years + TTM; `/holdings?etf=SPY` weights sum to 100 ± 0.5 %; one nightly run stays under the subrequest budget | drop `period1` |
| V18 | min parity and `?v=` tokens (existing gate) | — |

Live proof after each release: screenshots of Today, a stock page and an ETF page at 390 and 1440 in both themes,
looked at; the stored list of the day fetched from the live gateway and compared with a local run.

---

## 10. Accuracy: what can and cannot be shown

- Tested: every formula (V1–V7, V9), the ranking (V10), the page against the engine (V14).
- Measured going forward: the scoreboard (§7.5) is the only performance figure shown. It starts empty.
- Weak: a walk-forward on Yahoo's 4 fiscal years has 3 formation dates and restated numbers (look-ahead) and only
  surviving companies. `tools/backtest-fin-fairvalue.mjs` prints it with those words and it is not drawn in the UI.
- Confidence is coverage × agreement × freshness × statement quality. It is never called a probability of being
  right.

---

## 11. Phases

| phase | content | needs deploy |
|---|---|---|
| **F1** | Engine 1.1.0: `statements` (class), `costOfCapital`, valuation, `implied`, `fairValue`; fixtures. V3, V4, V6, V8, V11, V18 | no |
| **F2** | Engine: `options`, `vol` (history, EWMA), `distribution`, `credit`, `quality`. V1, V2, V5 | no |
| **F3** | Engine: GARCH, `etf`, `daily` (score, eligibility, hysteresis, scoreboard math). V7, V9, V10, V13. Local runner `tools/run-fin-daily.mjs` prints today's two lists from this machine | no |
| **F4** | Gateway: `/fundamentals`, `/rates`, `/holdings`, universe from SPY holdings, nightly job, KV record, `/top10`, `/fairvalue`. V12, V17 | **yes** (owner; custom domain) |
| **F5** | UI part 1: navigation (5 + Markets), the four states on every region, one accent, tape removed. V15, V16 | no (works on today's routes) |
| **F6** | UI part 2: Today, Record, method page. V14 (lists) | yes |
| **F7** | UI part 3: Stock page and ETF page rebuilt; Screener table, columns, presets, URL state | yes |
| **F8** | Feasibility probe, then: option chain through a cookie-and-crumb session in the Worker; implied-volatility smile, expected move, risk-neutral density (smoothed smile, Breeden-Litzenberger) for SPY, QQQ and the stocks with liquid options; the fair range placed on the market's own distribution | yes |

F1–F3 and F5 need no deploy and can start now. Each phase is one release with changelog, `FIN_ENGINE.md` /
`FINANCE_SUITE_STANDARD.md` and this PRD's phase note in the same commit.

---

## 12. Risks and limits

| risk | effect | guard |
|---|---|---|
| Yahoo's unofficial endpoints change or block the Worker | no statements, no list | isolated in the gateway; "no list: <reason>" state; live probe in the data gate; SEC EDGAR XBRL "company facts" noted as the official fallback for US statements (free, documented; adapter not designed here) |
| A daily list read as advice | harm; against the site rule | principle 6, law V8, the scoreboard beside the list, method page |
| The list underperforms | loss of trust | the record is shown from day one, including bad stretches; no backtest beside it |
| Issuer holdings files differ per issuer or move | ETF values missing | one adapter per issuer with a schema check; an ETF with a failed file is "not valued today" |
| Megacap prices imply growth far above the trend (§3.3), so few large names rank | list tilts to cyclicals and value | sector cap; the "expectations" part is one of four; the tilt is stated on the method page |
| Lognormal understates crash risk | probabilities too tight | three σ estimates; stated; F8 replaces it where options exist |
| Engine size (68 kB) | slower first paint | budget +40 kB source, +16 kB min, measured in the gate; `etf` and `daily` run in the Worker only and are split out of the browser bundle if the budget is passed |
| `*.workers.dev` blocked on the owner's network (R9) | the terminal stays empty | custom domain (O1); stale snapshot state (V15) |

---

## 13. Open items

| # | item | default if no answer |
|---|---|---|
| O1 | Gateway deploy, cron and a custom domain need the owner's Cloudflare login; the account's plan decides the subrequest budget. | F1–F3 and F5 ship; F4 code waits; the local runner produces the list for review |
| O2 | Score weights and eligibility thresholds (§7.2, §7.3) and fit weights (§5.8) are ASSUMED defaults. | ship as written, versioned, shown on the method page |
| O3 | Universe: S&P 500 (503) + 40 ETFs. A wider one (Russell 1000) multiplies the nightly work by two. | S&P 500 |
| O4 | Is the Top 10 public on the site or only inside the admin panel? | admin panel only (the terminal is embedded there today) |
| O5 | Indonesian tickers and the DCA app. | out of scope |

---

## 14. Sources

- Video: @tradionquant, "the Black-Scholes Equation" (owner upload); figures verified in §1.1.
- Merton model: https://en.wikipedia.org/wiki/Merton_model ·
  https://www.bankofengland.co.uk/-/media/boe/files/working-paper/2003/a-merton-model-approach-to-assessing-the-default-risk-of-uk-public-companies.pdf ·
  https://www.mathworks.com/help/risk/default-probability-using-the-merton-model-for-structural-credit-risk.html
- Risk-neutral density: https://www.bis.org/publ/bisp06b.pdf
- Reverse DCF: https://business.columbia.edu/faculty/research/expectations-investing-reading-stock-prices-better-returns-revised-and-updated ·
  https://rpc.cfainstitute.org/blogs/enterprising-investor/2022/book-review-expectations-investing
- Financial firms (Damodaran): https://pages.stern.nyu.edu/~adamodar/pdfiles/country/finsvce.pdf
- Equity risk premium table (5 Jan 2026): https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ctryprem.html
- Rating with uncertainty: https://www.morningstar.com/investing-terms/fair-value-uncertainty ·
  https://morningstar.co.uk/uk/news/227180/what-is-the-morningstar-uncertainty-rating.aspx
- ETF look-through: https://www.morningstar.com/etfs/introducing-our-newly-enhanced-fair-value-estimate-equity-etfs ·
  https://www.morningstar.com.au/etfs/fair-value-tracker-how-much-are-you-paying-companies-inside-your-aussie-shares-etf
- Value-to-price, F-score, M-score: https://bura.brunel.ac.uk/bitstream/2438/33169/4/FullText.pdf ·
  https://www.iimb.ac.in/sites/default/files/2018-07/Fundamental_Analysis_Latest_%2827.08.2014%29.pdf ·
  https://bpb-us-w2.wpmucdn.com/sites.udel.edu/dist/a/855/files/2020/07/Earnings-Manipulation-and-Expected-Returns.pdf
- Top lists: https://help.seekingalpha.com/premium/how-are-stocks-picked-for-the-top-rated-stocks-list ·
  https://www.nasdaq.com/articles/how-use-zacks-rank-find-top-stocks
- Dashboard practice: https://ixdf.org/literature/topics/progressive-disclosure ·
  https://www.uxstudioteam.com/ux-blog/dashboard-design ·
  https://www.ramotion.com/blog/fintech-dashboard-design-examples/
- Own probes, 2026-12-05: Yahoo `ws/fundamentals-timeseries` (24 tickers × 34 items), `v8/finance/chart`
  (`^TNX`, prices), `v7/finance/options` (401), SSGA SPY holdings file (200), live Finance Terminal screenshots.
- Repo: `fin-engine.js`, `standarization/FIN_ENGINE.md`, `standarization/FINANCE_SUITE_STANDARD.md`,
  `standarization/ANTI_VIBECODE_STANDARD.md`, `cf-worker/src/`, `Apps/finance-terminal/index.html`.

---

## 15. Phase note F1–F3 + the nightly job without Cloudflare (2026-12-05)

Owner, 2026-12-05: "bolak balik ini harus di deploy Cloudflare, sempurnakan agar auto dan tidak harus bolak balik" and
"cari cara kamu lakukan". §6 planned the nightly job as a Worker cron, which needs a manual deploy and a login.
**Changed: the job runs in GitHub Actions and stores its result in the repository**, so GitHub Pages serves it from
the site's own domain. No Cloudflare, no key, no login; it also works on a network that blocks `*.workers.dev` (R9).

| part | file | state |
|---|---|---|
| math | `fin-fairvalue.js` 1.0.0 (UMD: browser, Node, Worker) | options, DCF 3-stage, residual income, DDM, EPV, implied growth and ROE, Merton, volatility, beta, statement class, Piotroski F, fair value range, ETF look-through, daily rank, scoreboard |
| gate | `tools/test-fin-fairvalue.mjs` | 352 checks; red first (module absent), then 6 red on the findings below |
| job | `tools/run-fin-daily.mjs` | 503 S&P 500 constituents (SPY holdings file) + 18 equity ETFs of the same issuer in 14–17 s |
| schedule | `.github/workflows/fin-daily.yml` | 22:30 UTC Monday–Friday, on demand, and on a change to the job or the math |
| output | `data/fin/latest.json`, `data/fin/top10/<date>-stocks.json`, `-etfs.json`, `data/fin/index.json` | a stored list is never overwritten |
| gateway | `.github/workflows/deploy-gateway.yml` | deploys `cf-worker/` on change once the owner adds the secret `CLOUDFLARE_API_TOKEN`; without it nothing is deployed |

The gateway stays for live quotes and charts. The Top 10, the fair values and the record no longer depend on it.

**Findings of the first full run, each now a law (V6b, V9, V10):**

| finding | evidence | rule |
|---|---|---|
| The high case exploded for low-beta names | MCD 178 / 396 / 1,348 | terminal growth at least 3 points under the discount rate |
| One wrong share count poisoned every ETF | BRK.B at 1,979 × price → SPY "33.8 × price" | a value over 4 × price is not ranked and counts as uncovered in a look-through |
| "Loss-making" on profitable REITs and utilities | 65 names | new class `capital_heavy` (profit, negative free cash flow): DCF off |
| A grower classed as cyclical | NVDA, AMZN, LLY | cyclical needs a down year, not only a wide spread |
| A cash-flow jump carried as growth | ZTS at 25 % a year, 3.9 × price | explicit growth held to sales growth + 3 points |
| Piotroski F applied to a bank | JPM "F under 4" | F is not applied to banks |
| Models that disagree by more than the value itself | 263 of 503 | not ranked: "models disagree by more than 100 % of the base value" |
| Yahoo answers 429 to a long browser User-Agent | 429 vs 200 on the same URL | short User-Agent, comment in the job |

**Result for the close of 2026-12-04:** 213 of 503 eligible. Megacaps sit above their range as §3.3 predicted
(median fair value 0.48 × price), so the list is made of payers and capital-heavy names; the method page must say so.

**Differences from §5–§7 as written:** ETF universe is 18 funds of one issuer (the other issuers' files need their own
adapter); the SPY file has no sector, so sector = membership of the eleven sector funds; peer multiples are off until a
peer set exists; GARCH and Beneish M are not built; `fin-fairvalue.js` is its own file, not a namespace of
`fin-engine.js` (the browser loads it only on the pages that show a value).

**v3.119.0:** the Today page (§8.3) is live as `Apps/finance-terminal/today.html`, first tab of the terminal, gate `tools/test-fin-today.mjs`; rank 1.1.0 leaves out a company whose latest year is a net loss.

**v3.121.0:** the record (§7.5, §8.7): `record.html` with the scoreboard, every stored list with its excess over SPY at 1/5/21/63 trading days, and the growth of 1 in the list in force minus SPY; `scoreboard` returns `perList` and `cumulative` (laws V14, R1-R6).

**v3.121.2:** the record measures the stored lists. A rerun on a date that already has a stored list (the nightly run after a push, on the last close) used to measure the rerun's list in its place: the live record showed the 4 Dec 2026 list as rank 1.1.0 while the stored file says 1.0.0. `daily.recordLists(stored, today)` keeps the stored list and adds today's only for a new date (law V15).

**v3.120.1:** a stored list made by an older rank than the run names both ranks under the list (law T7); stored lists stay immutable.

**v3.120.0:** the ticker page (§8.4: summary, models with reasons, price spread, risk, statements), the ETF page (§8.5: look-through, largest holdings), the valued universe (search, sort, filter) and the method page (§8.7, printed from the engine data) are live; Today opens any stored list. Gate `tools/test-fin-value.mjs`.

**v3.122.0 (plan, written before the code):** peer multiples (§5.2 row 5), built as follows.
- Peer set: the other names of the same sector in the same nightly run (sector = membership of the issuer's eleven
  sector funds, §7 note above), never the name itself. §5.2 says "class-median"; a statement class mixes industries
  (a steady utility and a steady software firm), so the peer set is the sector. Names without a sector get no peer set.
- Multiples per peer: P/E = price / EPS, P/B = price / book value per share, EV/EBIT = (price × shares + debt − cash)
  / EBIT. Only positive values; values above a cap (P/E 100, P/B 30, EV/EBIT 60, ASSUMED outlier trim) are dropped.
  A multiple counts only with at least 5 peers (`DATA.peers.min`).
- Value per share for the name, per usable multiple with its own metric positive: P/E × EPS, P/B × BVPS,
  (EV/EBIT × EBIT − debt + cash) / shares. Banks and insurers: P/E and P/B only (enterprise value has no meaning for a
  firm whose debt is its raw material).
- low / base / high = the mean over the usable multiples of the value at the peers' first quartile / median / third
  quartile. Weights stay `DATA.fairValueFit` (multiples already weighted 0.15–0.40 by class).
- Fair values change, so the daily rank becomes 1.2.0 and the engine 1.1.0; stored lists keep their rank (T7 names it).
- The ticker page shows the peer set: sector, and per multiple the number of peers, Q1 / median / Q3 and the name's
  own multiple. The method page describes the rule instead of "switched off".
- Laws: V16 `peerMultiples` on a hand fixture (quartiles, self excluded, caps, minimum 5, no sector → none);
  V17 `run()` multiples = mean of the per-multiple values, a bank gets no EV/EBIT, fewer than 5 peers → off with a
  reason; value-page law: the peer panel equals the stored peer set.

**v3.122.0 shipped as planned above.** Dry run on 120 names of the 4 Dec 2026 close: a peer set for 112, multiples fit for 112.

**v3.123.0 (plan, written before the code):** Beneish M (§5.7, eligibility row "statement quality"), built as follows.
- The 8-variable model of Beneish (1999), "The Detection of Earnings Manipulation", Financial Analysts Journal 55(5):
  `M = −4.84 + 0.920 DSRI + 0.528 GMI + 0.404 AQI + 0.892 SGI + 0.115 DEPI − 0.172 SGAI + 4.679 TATA − 0.327 LVGI`,
  year t = the latest fiscal year, t−1 the one before. Coefficients sit in `DATA.beneish` with that source.
- Indices: DSRI = (receivables/sales)ₜ ÷ (receivables/sales)ₜ₋₁; GMI = gross marginₜ₋₁ ÷ gross marginₜ (gross margin =
  gross profit / sales); AQI = [1 − (current assets + net PPE)/total assets]ₜ ÷ the same at t−1; SGI = salesₜ ÷ salesₜ₋₁;
  DEPI = [dep/(dep + net PPE)]ₜ₋₁ ÷ the same at t; SGAI = (SG&A/sales)ₜ ÷ (SG&A/sales)ₜ₋₁; LVGI = [(current liabilities +
  long-term debt)/total assets]ₜ ÷ the same at t−1; TATA = (income from continuing operations − operating cash flow)ₜ /
  total assetsₜ.
- Deviation, stated on the method page: the paper's AQI also removes securities from "other" assets; the statement
  feed has no single securities line, so AQI here counts them as other assets (a fund-holding company reads a little
  higher). Depreciation = reconciled depreciation, else depreciation and amortisation; continuing income falls back to
  net income.
- Computed only when all 8 indices have their inputs and every denominator is positive; otherwise M = null with the
  missing inputs named. Banks and insurers have no gross profit, so they get no M (the eligibility row already says
  "when computable").
- The runner fetches 6 more statement lines (receivables, net PPE, reconciled depreciation, depreciation and
  amortisation, SG&A, continuing income) and passes M into eligibility: M above −1.78 leaves the list with the reason
  "statement flag: Beneish M above -1.78". Eligibility changes, so the daily rank becomes 1.3.0 and the engine 1.2.0;
  stored lists keep their rank.
- The ticker page shows M with the threshold and the 8 indices with their values; the method page adds the rule and
  the deviation. M is a flag on the statements, never a claim that a company manipulated anything.
- Laws: V18 `beneish` on a hand fixture (each index and M equal the hand values; a missing line → null with its name;
  a bank → null); V19 eligibility excludes M above −1.78 with the reason; value-page law: the M panel equals the stored
  indices, "not computed" names what is missing.

**v3.123.0 shipped as planned above, plus one fix found on the way.** On 8 Dec 2026 the statement feed returned
`annualTotalRevenue` and `annualEBITDA` empty for every ticker (AAPL, KO, JPM probed), so the runner, old code included,
made no list ("only 0 of 40 tickers returned data"). `statements.fillFeedGaps` now takes `OperatingRevenue` for an empty
revenue line and EBIT + depreciation for an empty EBITDA (law V20). Dry run on 60 names of the 4 Dec 2026 close: 60 of
60 valued; M computed for 49, flagged for 3 (NVDA −1.13, MU 0.47, LRCX −1.68: fast sales growth lifts SGI); 11 without
M lack gross profit, current assets or SG&A (banks, insurers). Screening moved for 1 of 60 names (PM 52 → 42): EBITDA is
now EBIT + depreciation where the feed sent its own figure before.

**Not done yet:** other ETF issuers, TTM statements, GARCH.

**v3.124.0 (plan, written before the code):** GARCH(1,1) and the volatility panel (§5.4, law V7), built as follows.
- `models.vol.garch(closes)`: daily log returns of the stored 2-year closes, demeaned. Model
  `h_t = ω + α·r²_{t−1} + β·h_{t−1}`, h₁ = the sample variance, Gaussian log-likelihood
  `−½ Σ (ln h_t + r²_t / h_t)` maximised by Nelder-Mead. The search runs on unconstrained numbers mapped to
  ω = e^a, persistence p = α + β = 0.9999 / (1 + e^−b), α = p / (1 + e^−c), β = p − α, so α, β > 0 and α + β < 1 hold by
  construction, never by a clip after the fit. Two starts (p 0.95 and 0.80); the higher likelihood wins.
- Outputs: ω, α, β, persistence, half-life of a shock = ln ½ / ln(α + β) days, long-run volatility
  √(252 · ω / (1 − α − β)), the next day's volatility √(252 · h_{T+1}), and the average forecast over 21, 63 and 252
  trading days, `E[h_{T+k}] = V_L + (α + β)^{k−1} (h_{T+1} − V_L)`, annualised. Fewer than 250 returns → no fit, with
  the count named (§5.4 sets the quality line at 120 closes for the simpler estimators; a 3-parameter likelihood needs
  more).
- `models.vol.regime(closes)`: the latest 63-day close-to-close volatility against the median of every rolling 63-day
  value in the stored window; words at ratio < 0.8 "calm against its 2-year median", 0.8–1.25 "near its 2-year median",
  > 1.25 "agitated against its 2-year median" (thresholds in `DATA.vol`, a stated convention, not a source).
- The runner stores, per stock and ETF, `detail.vol = { hist252, hist60, ewma, garch, regime }`. The ranked σ stays the
  1-year close-to-close value, so eligibility and scores do not change: the daily rank stays 1.3.0; the engine becomes
  1.3.0.
- The ticker page's Price & risk panel gains "Volatility by estimator": one row per estimator with its annual value and
  its basis, the GARCH parameters and half-life, and the regime sentence. An older file without `vol` gets one
  sentence. The method page states the model, the constraint and the deviation (Gaussian likelihood; fat tails make
  the parameter errors wider than the textbook ones).
- Laws: V7 GARCH on seeded series (2 seeds × 8,000 returns from known ω, α, β): each fitted parameter within 15 %,
  α + β < 1 on every fit including a near-integrated series (α + β = 0.999); the forecast tends to the long-run value;
  fewer than 250 returns → null with the count. V21 regime on a hand series. Value-page law V13: the panel = the stored
  values, an older row gets the sentence, the method page names GARCH and the constraint.

**v3.124.0 shipped as planned above.** Dry run on 30 names of the 7 Dec 2026 close: GARCH fitted for 30 of 30 in under
a second in total; persistence 0.37 to 0.97, none at the 0.9999 ceiling; AMZN fits a pure ARCH (β ≈ 0), a corner the
likelihood chose, shown as it is. NVDA after a +27 % day reads EWMA 109 % against a 1-year 51 %: the reason the page
shows estimators side by side.

**v3.124.1 (fix, found on the live check):** the live run of 8 Dec 2026 fitted 507 of 520 rows, but 15 sat on the
boundary (α ≈ 0 with β ≈ 0.9999): long-run levels of 0.01 % (BDX) and 209 % (FFIV), half-lives of 6,931 days. The
likelihood is flat there, so the long-run level is not identified. Rule: α or β under 0.001, or α + β at 0.999 or more
→ no fit, the edge named (law V7 extended, red on 1.3.0). Dry run of 150 names: long-run level 0.86 to 1.54 × the
1-year value.

**Owner 2026-12-10:** "Polish more add more feature agar sekelas production". The live audit of 10 Dec 2026 (5 pages x
1440/390, 0 page errors, no sideways scroll) found: statements up to 5 months older than the latest quarter (MSFT
fiscal year to 2026-06-30 while the feed holds 2026-09-30); phone header links cut at the right edge (the link row does
not wrap); holdings-file names that lose apostrophes ("MCDONALD S CORP"); record facts that wrap mid-number.

**v3.125.0 (plan, written before the code):** trailing twelve months (TTM) and the polish above.
- The runner asks the same fundamentals-timeseries request for `trailing<Line>` (flows) and `quarterly<Line>`
  (balance-sheet lines) beside `annual<Line>`: one request per ticker, as before. Stored per ticker as
  `ttm = { asOf, flows: {Line: v}, balanceAsOf, balance: {Line: v} }`, only the newest point of each line.
- `models.statements.normalise` uses, line by line, the newest period the feed gives: a TTM flow (revenue, EBIT, net
  income, free cash flow or operating cash flow + capex, dividends, interest, tax, pretax, D&A) when the TTM date is
  later than the latest fiscal year; the latest quarter-end balance (equity, total and long-term debt, cash, assets,
  shares) when its date is later. The record lists which lines came from TTM (`st.ttmLines`), `st.asOf` becomes the
  newest date used and `st.basis` is `ttm` or `annual`. A TTM line outside 0.5 to 2 x the latest fiscal year (sign
  kept) is a feed glitch and is not used (ASSUMED sanity band, named on the page).
- Growth rates, the Piotroski F-score and the Beneish M-score stay on fiscal years: they compare a year with the year
  before, and a TTM window overlaps the last fiscal year.
- EBITDA for the screening score = TTM EBIT + TTM D&A when both exist (the feed has no TTM EBITDA line).
- Fair values, ages and so the scores change: engine 1.4.0, daily rank 1.4.0. Stored lists keep the rank they were
  made with.
- Names: the company name comes from the price feed's long name (the same chart request), else the holdings file.
- Ticker page: the statements table gains a "TTM to <date>" column for flow lines and a "<date> quarter" value for
  balance lines; the summary says "TTM to <date>, fiscal year to <date>"; an older file gets the annual table only.
- Polish: the header link row wraps on a phone; a fact label does not wrap, its value wraps at the separator.
- Laws: V22 TTM normalise on hand payloads (newer TTM wins line by line, an older or equal TTM is ignored, the 0.5–2 x
  band, growth/F/M unchanged by TTM, asOf and basis); V19 engine 1.4.0, rank 1.4.0; value-page V15 the TTM column =
  stored values at 390/1440 x dark/light, an older file without `ttm` shows no column; today-page T-phone: every header
  link inside the viewport at 390.

**v3.125.0 shipped as planned above, plus one fix found by its dry run.** Full dry run on the 9 Dec 2026 close: 503 of
503 statements files carry a TTM record; 477 names are valued on TTM, 26 stay annual (their fiscal year ends on the
latest quarter). Lines used from TTM: revenue 475, EBIT 399, net income 400, free cash flow 400; balance: equity 455,
shares 475. 57 base values moved by more than 1.5 x either way (NVDA x 1.54, XOM x 1.67 on TTM net income 40.6 bn
against 28.8 bn for 2025; CVS x 2.81 on TTM free cash flow 15.6 bn against 7.8 bn, its TTM net income 11.0 bn against
1.8 bn sits outside the band and is not used). Fix: BRK.B's base value read 676,571 for a 571 share because the feed
counts shares in Class A equivalents; `DATA.shareClass` (x 1,500, the conversion ratio) gives 410.73 (law V23, red
3 on 1.4.0 before the fix).

**v3.126.0 (plan, written before the code):** three reader features the audit of 10 Dec 2026 found missing.
- **Rank history on the ticker page.** A panel "In the stored lists" reads `data/fin/index.json` and the stored list of
  each date (newest 30 at most, one request each, in parallel), and shows one row per list: date, rank among the
  eligible names (`ranked`), score, and whether the name made the top 10; "not eligible: <reason>" from `notRanked`;
  "not in the universe that day" when absent. A rank line (SVG, ink only, rank 1 at the top, the top-10 line marked)
  when there are 2 lists or more. The ETF page reads the ETF lists. Missing files are skipped and counted.
- **CSV download.** The universe table and the Top 10 get "Download CSV": the rows on screen (search, filters and sort
  applied), the columns shown, numbers unformatted, the date and the disclaimer in the first lines. Made in the browser
  (Blob), nothing sent anywhere. File name `finance-universe-<date>.csv` / `finance-top10-<kind>-<date>.csv`.
- **Watchlist.** A star button on the ticker page and on each universe row adds or removes the ticker, kept in this
  browser only (`localStorage ft_watch_v1`, a per-viewer convenience; a blocked storage leaves the button working for
  the visit). The universe gains a "Watchlist" filter; Today gains a "Watchlist" panel: each watched ticker's label,
  gap and today's rank (or why not ranked), linked to its page. Nothing about the watchlist leaves the browser.
- Laws (`tools/test-fin-value.mjs` V19–V21, `tools/test-fin-today.mjs`): V19 history rows = the stored lists
  (rank, score, top-10 flag, not-eligible reason) on planted files, a missing file is skipped and counted; V20 the CSV
  equals the rows on screen after a search + sort (parsed back), header lines carry the date and disclaimer; V21 star →
  reload → still starred, the Watchlist filter count = starred count, Today's panel lists them with the stored rank;
  storage blocked → no page error. 390/1440 x dark/light, no sideways scroll, no advice word.
- No engine change: engine 1.4.0 and rank 1.4.0 stay.

**v3.126.0 shipped as planned above**, plus the header wording found on the v3.125.0 live check ("statements to TTM
to …" now reads "statements TTM to …, fiscal year to …"). Laws V19–V21 were red 37 on the v3.125.0 pages.

**v3.126.1 (fix, found on the live check of v3.126.0):** at 390 px the history rank "112 of 213" broke over three
lines, an older list's note read "rank 1.0.0" without saying what it meant, and a watched ETF read "not placed". Rank
cells stay on one line, the note says "made with rank 1.0.0", an ETF shows its look-through value (V19, V21: 10 red).

**v3.126.2 (fix, live check of v3.126.1):** the history's Note column ran past the panel at 390 px; on a phone each
list is one grid row with its note under it (V19 fit law, 2 red).

**v3.127.0 (owner 2026-12-10 "Continue improve more"; plan written before the code):**
- The statements column "Change a year" was the compound rate from the first to the last fiscal year (NVDA revenue
  27.0 → 215.9 in 3 years = 100 %/year) but read like a one-year change. It becomes "Per year <first>–<last>", the
  rate between exactly those two columns, with the method in its tooltip and the note; -0.0 % prints 0.0 %.
- BRK.B shares on the statements table showed 0.0 bn (the feed counts Class A equivalents). The table applies the
  same `DATA.shareClass` as the engine and says so in the note.
- Watchlist rows: the move since the previous stored list (rank up/down, new, was N), from `data/fin/index.json` and
  that list's `ranked`, two requests per kind, cached; ticker + rank on one line, placement and gap under it.
- Laws: value-page V24 (header names years, cell = compound rate, BRK.B shares × 1,500, no signed zero) and V25
  (planted previous list: move text, no previous ETF list = no move and no error, one-line rank). 11 red on v3.126.2.

**v3.128.0 (owner 2026-12-10 "Continue improve more lebih powerfull"; plan before code):** Compare.
- `compare.html?s=A,B,C`: 2 to 4 tickers (stocks and ETFs) of the stored run side by side. A ratio panel puts each
  base and fair range divided by its own price on one log axis (price = 1), so names of any price compare on one
  scale. A table of 31 measures, every cell the stored value, "—" when a measure does not apply, "not fitted" for a
  model that did not fit; not-ranked reasons as a footnote. Rows keep a fixed order; nothing is coloured, sorted or
  marked better (the page compares, it does not choose).
- URL state, add by typing (datalist of the universe), unknown ticker refused in words, a fifth refused, remove by
  chip; CSV of the table (one column per ticker, raw numbers, date and disclaimer lines).
- Entry points: "Compare" on the ticker page; "Compare these" in the Today watchlist (2 or more starred);
  "Use the watchlist" on the page.
- Laws V26 (value-page test): cells = stored values (price, gap, F-score, DCF base, ETF coverage), ratio ticks =
  base ÷ price and on the correct side of the price, URL add/refuse/remove, CSV parse-back, entry points, ETF row
  names its holdings file, 390 px: three tickers fit with no inner scroll and no broken word; 32 + 6 + 2 red first.

**Other ETF issuers: blocked, measured 2026-12-10.** iShares' holdings download answers a script with an HTML page
(status 200, content type text/csv, body `<!DOCTYPE html>`), Invesco answers 406, Schwab 403. A nightly job cannot
read them without a browser session; the ETF list stays on the one issuer whose files a script can read.

**v3.129.0 — reading polish (laws T8, V26).** Today's Measured record value ("+0.72 % · hit 65 % · n 4") broke between its
parts in the 1440 sidebar, and the context's "SPY holdings file, 10-Dec-2026" broke inside the date; each now moves under its label whole when it does not fit. Compare word cells use the text
face at desktop as on the phone; numbers stay mono. Both laws failed on v3.128.1 (2 + 2 findings) before the fix.

**v3.130.0 — DCF growth: the cash-flow trend is not let fall below sales growth (engine 1.5.0).**
Owner, 2026-12-12: "continue" on the open candidate "normalise capex in the DCF" (MSFT base 141 against a price of 458).

*Measured first (scratch run on fresh statements, 2026-12-12, 40 largest non-financial names, 37 with a fitted DCF).*
Three DCF variants against the price; the closeness to the price is a symptom check, not the target.

| variant | free cash flow (year 0) | growth, years 1–5 | median \|ln(DCF ÷ price)\| | within 2× of price |
|---|---|---|---|---|
| now (1.4.0) | reported | FCF 3-year trend, at most sales growth + 3 pt | 0.671 | 19 |
| value driver (Koller et al., *Valuation*: FCF = NOPAT (1 − g ÷ RONIC), terminal RONIC = WACC) | NOPAT less reinvestment | sales growth | 0.649 | 21 |
| sales only | reported | sales growth | 0.478 | 25 |
| **chosen** | reported | FCF 3-year trend, **not below sales growth**, at most sales growth + 3 pt | **0.436** | **25** |

What the numbers say:
- MSFT's level of free cash flow is not the fault: the value-driver cash flow is 63.5 bn against the reported 60.0 bn.
  The fault is the growth input: a 3-year FCF trend of 4.0 % while sales grew 16.1 % a year, because capex rose from
  28 to 116 bn. KO shows the same fault from a one-off payment: FCF trend −17.8 % (held at −10 %) on sales +3.7 %.
- The value driver repairs MSFT and GOOGL but breaks names whose trailing ROIC is low from acquisition goodwill or
  insurance float (JNJ 247 → 89, AMD, PANW, PLTR, BRK.B 1,215, UNH 463). It is not adopted.
- The chosen rule changes only the names whose FCF trend sits below their sales growth. Sources for the rule: cash
  flow grows from sales growth and margin (Damodaran, *Investment Valuation*, ch. 11; Koller et al., *Valuation*,
  ch. 3); a lumpy capex year or a one-off moves the trend, not the earning power. The cap at sales + 3 pt stays.

*Whole universe (stored statements, prices of the 10 Dec run, 501 names with a range):* the blended base moves on 85
names, 64 closer to the price and 21 farther; median |ln(base ÷ price)| 0.700 → 0.657; within 2× of the price 248 →
259; DCF fitted 407 → 415. Names whose models disagree by more than 100 % rise 264 → 272: a DCF that newly fits on a
heavily indebted firm gives a small equity value (CHTR 12 against residual income 535; URI 130), and the weighted
median can pick it. That is the model's answer on those balance sheets, shown, not tuned away.

*Engine change.* `cashGrowth(st)` = clamp(min(max(fcf3, revenue3), revenue3 + 3 pt)) when both exist, else whichever
exists. The DCF's explicit growth and the "growth on its trend" behind the implied gap use the same number, so the
page never says "priced far above the trend" against a trend the DCF did not use. Engine VERSION 1.5.0 and rankVersion 1.5.0 (the
DCF base and the implied gap feed the daily score); the stored lists say which engine and rank made them. The lists
already stored stay as made (1.4.0); the first 1.5.0 list is the next scheduled run (Mon 2026-12-14, 22:30 UTC), and
the Today page names the rank of an older list (law T7).

*Laws (test-fin-fairvalue V6c, red on 1.4.0):* an FCF trend below sales growth gives sales growth (KO shape); one
above sales + 3 pt stays capped (ZTS shape, V6b kept); no sales series keeps the FCF trend; the implied block's
trend equals the DCF's growth.

**v3.131.0 — the dividend model only where dividends are most of the payout (engine 1.6.0).**
Owner, 2026-12-14: "Continue". Finding on the stored run of 11 Dec (engine 1.5.0): 413 of 503 stocks were not ranked,
374 of them because "models disagree by more than 100 % of the base value". The spread is (highest model − lowest
model) ÷ blended base, so one model that is wrong for a firm removes the firm.

*Which model is the outlier (383 names over the limit):* lowest model DDM 181, residual income 113, EPV 68; the
farthest from the blend DCF 122, DDM 97, multiples 89. By payout ratio (dividends ÷ net income), on names where DDM
fits: payout under 25 %, DDM is the lowest model in 104 of the 106 names over the limit; 25–40 %, in 59 of 82. A US
firm that returns cash by buybacks and pays a small dividend is valued by a dividend model on a fraction of what it
returns. Damodaran (*Investment Valuation*, ch. 13): the dividend discount model suits firms whose dividends are close
to the cash they can pay out; for a low-payout firm it understates value.

*Measured (engine on the stored statements of all 502 names with a range, DDM off below a payout floor; banks and
insurers keep DDM, a standard model for them):*

| payout floor | models disagree | DDM fitted | median \|ln(base ÷ price)\| | within 2× of price |
|---|---|---|---|---|
| none (1.5.0) | 392 | 345 | 0.553 | 299 |
| 25 % | 353 | 240 | 0.510 | 313 |
| **40 % (chosen, ASSUMED)** | **324** | **154** | **0.455** | **330** |
| 50 % | 313 | 114 | 0.446 | 336 |

40 % takes most of the gain; 50 % adds little and drops 40 more dividend payers. The floor is a design value (ASSUMED),
stated on the method page. The DDM weight of a class goes to the other fitted models (weights are renormalised).
The disagreement rule itself is unchanged; 324 names stay over it, which is the next item to measure.

*Laws (test-fin-fairvalue V6d, red on 1.5.0):* a non-financial firm paying out under 40 % has DDM off with the reason in
words; at 60 % it fits; a bank paying out 30 % keeps DDM. V19 pins engine and rank 1.6.0.

**Not done yet:** other ETF issuers (blocked, above).
