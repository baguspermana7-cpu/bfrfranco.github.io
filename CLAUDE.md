# CLAUDE.md — resistancezero.com

> Project-specific instructions for Claude Code.
> **Read this file BEFORE making any changes.** Each section documents a class
> of mistakes already paid for in real regressions — don't repeat them.

---

## Site overview

- **Domain**: https://resistancezero.com
- **Hosting**: GitHub Pages (repo `baguspermana7-cpu/bfrfranco.github.io`, main branch, root)
- **Build**: zero-build — files served as-is
- **Tech**: HTML5 + CSS3 + vanilla ES5 JavaScript + Python tooling + Remotion (video)
- **Local server**: `python3 -m http.server 8081`
- **Pages**: 103+ indexable HTML pages (calc, articles, tools, virtual labs, simulations, hubs, legal)
- **Owner**: Bagus Dwi Permana (Engineering Operations Leader, Bekasi, Indonesia)

---

## Versioning discipline (REQUIRED)

Single source of truth: `js/rz-version.js`

```js
window.RZ_VERSION = '1.X.Y';
window.RZ_VERSION_DATE = 'YYYY-MM-DD';
window.RZ_VERSION_CODENAME = 'Pixel Rise';
```

**Every shipped change MUST**:
1. Bump `js/rz-version.js` per semver (PATCH for bug-fixes, MINOR for features, MAJOR for breaking layout/IA changes).
2. Append a `## v1.X.Y — YYYY-MM-DD` entry to `CHANGELOG.md`.
3. Run `python3 tools/build-changelog-html.py --apply` so the public `/changelog.html` regenerates.

**Audit before push**:
```bash
python3 tools/audit-script-tags.py --strict        # </script> in JS strings
python3 tools/audit-js-syntax.py --strict          # unterminated strings / CSS-in-JS (v1.19.0)
python3 tools/audit-version-stamp.py --strict      # version stamp on all pages
node   tools/test-asset-cache-tokens.mjs           # a token changes when its file does — RUN AFTER ANY VERSION BUMP OR ASSET EDIT
node   tools/test-asset-cache-tokens.mjs --fix <asset> …   # repairs the tokens for the assets YOU named, across every page that loads them
#   Forgotten twice in one session: js/rz-version.js shipped stale on 175 pages (v3.10.0) and
#   css/rz-article-dark.css on 39 (v3.11 figures). Both times the rule was known and written down.
#   --fix names assets EXPLICITLY because this repo is worked by more than one session at a time;
#   a blanket rewrite would stamp a token onto someone else's in-flight file and make it look shipped.
python3 tools/audit-mobile-responsive.py --strict  # responsive checkpoints (static scorer)
node   tools/audit-responsive-layout.mjs --strict  # render gate: real horizontal-scroll + wide article tables (v1.49.8)
python3 tools/audit-seo.py                         # SEO meta + JSON-LD
node   tools/audit-dark-coverage.mjs --strict      # NO white body/content in dark mode (v1.47.x)
node   tools/audit-article-charts.mjs --strict     # every article chart carries source + basisTag (v1.50.1)
node   tools/audit-interactions.mjs --strict      # REAL-input gate: palette, living diagrams, scrolly, polish (v1.50.34)
node   tools/audit-a11y.mjs --strict               # axe-core render gate: 0 critical/serious on 8-page set x both themes (v1.50.41)
node   tools/audit-page-gates.mjs --strict         # tier access-gate: any page with #rootGate/.root-gate/<body class=locked> MUST call enforceTierFeatureAccess() + wire #rootLoginBtn (v1.99.x — LTC labs stayed locked for root)
node   tools/audit-hero-images.mjs --strict        # hero images: any page with .brief-hero-img / [data-rz-hero] MUST load js/rz-hero-fit.js (blur-letterbox; else the hero stretches/distorts)
node   tools/test-rz-motion-kit.mjs             # MOTION KIT (v3.135.0): js/rz-motion-kit.js ten transitions on motion-lab.html by real input at 1440/390 — toggle stretch, hold drain, magnetic ≤ 6 px (mouse only), segmented leading edge, skeleton FLIP, progress never overshoots, menu origin = click point, search clip, slider tilt, heart slosh; rAF stops at rest; reduced motion; touch. MOTION_STANDARD §Motion kit.
node   tools/test-rz-motion.mjs --strict           # MOTION gate: RZToast + RZSheet actually move, and move the way standarization/MOTION_STANDARD.md says — 39 assertions reading COMPUTED values out of a real browser after real interaction (incl. a pointer-driven drag), in both motion preferences. Proven to fail first: seeding `transition: all 500ms ease-in`, a scale(0) entrance and a removed rz-dragging class produced 12 failures naming each defect.
node   tools/audit-css-structure.mjs --strict      # CSS the browser silently DISCARDS: selectorless rules, unbalanced braces, empty selector-list slots, declarations outside any rule. Script bodies blanked first (its first version parsed JS template literals as CSS and reported 83 artifacts). Catches the historical cx-calculator selectorless rule when run on the pre-fix tree.
node   tools/test-flatten-ratchet.mjs --strict     # RATCHET (per page+theme): translucent card washes the editorial runtime repairs in the browser (52) and COLOURED STRIPES ON CARDS (0 — UX law #14: a card is grouped by a panel + 1px hairline, never a stripe). Either may fall, a rise fails. Its first version ENFORCED red/green rails the owner rightly called slop; they were withdrawn. Re-record with --baseline after a deliberate cleanup.
python3 tools/test-incidents-fmea.py --strict --require-all   # every incident dossier carries a retrospective FMEA: >=4 modes, S/O/D 1-10 each with a written rationale, >=2 evidence pointers per mode that RESOLVE (quotes verbatim against the field they name), revised scores only against a published action, and the rendered page shows one row per mode. Writer rules: standarization/DC_INCIDENTS_QA_STANDARD.md §4b.
node tools/test-fmea-sim.mjs --strict   # js/rz-fmea-sim.js on all 43 incident pages at 390 + 1440px: starts, its 'As found' and 'Published actions' totals EQUAL the builder's metabar, every replay step / scenario / what-if drag runs without a page error, the slider survives its own update, nothing past the viewport. Proven to fail: a perturbed scenario rule gave 12 findings. Also the hub's library-wide FMEA: mode count = sum over pages, every `#FM-nn` link resolves, fits 390px.
python3 tools/test-incidents-response.py --strict --require-all   # every incident dossier carries a role layer: actions credited to a role ONLY with a verbatim quote from the sequence of events (a role the record never shows acting stays silent — a finding, never filled in), and every FMEA mode a playbook of >=4 actions from >=3 roles across detect/contain/recover, each citing a named practice (NIMS/ICS, NFPA, SRE, ISO 22301 …) or the dossier's own COE/improvement/lesson. Rendered: Response section, one tab per role, 'Who acts' in every FMEA row. Rules: tools/incidents_response.py.
node tools/test-pue-reference.mjs    # R120 step 3a: models.pue.measured against the Data Center Metrics Task Force v2 (Table 2 source weights, categories 0-3, Appendix A cases A 1.705 and B 1.708), refusals with a reason
node tools/test-pue-measured.mjs     # R125 browser: pue-calculator.html opens on Estimate; Measured shows the engine's number for typed inputs, the engine's reason for refused ones, Add energy type, the "What drives this result" panel after the Estimate bench and hidden on Measured, 390/1440 both themes axe 0
python3 tools/test-incidents-reproduce.py   # PRD-Q03: owner-accepted reproduce entries validate RV1-RV17 (planted defect per rule), links decode to baseline + set with origin, #reproduce renders only where accepted, baselines file current
node tools/test-incidents-reproduce.mjs     # PRD-Q03 browser: each dossier Reproduce link restores every input in the calculator and shows the gap (TIA < 100 %, top gaps = violated items; tier Physical < defaults); section clean at 390/1440 both themes
node tools/build-incident-diagrams.mjs --check   # the failure chain (+ its one-column phone variant) and fishbone on every dossier, drawn through the RZ diagram engine with IEC/ISA symbols: zero engine warnings (overflow, transit, colour-only legend, zone label overflow), and data/incidents/_diagrams.json current.
node tools/test-ltc-plant.mjs   # the shared LTC plant model (js/ltc-plant.js): electricity in = heat out within 0.5 % on 202 plants, 100 MW hand checks (CDU/CRAH/chiller counts, TCS flow), physics direction, fault overlay, and the practitioner claims recomputed (VSD part-load points, adiabatic vs fluid-cooler count, preset water–energy shape).
python3 tools/build-incidents.py --check        # FRESHNESS: every incident-*.html + dc-incidents.html must equal what the builder produces. Never hand-edit a generated incident page — sweeps did, and a rebuild silently reverted five fixes across 44 pages.
node tools/test-incidents-corpus.mjs   # every incident dossier: provenance + structure (officialPostmortem only with an official/regulatory source cited); wired in ship-gate since PRD-Q09
node tools/test-incident-verification.mjs --strict --phase A   # PRD-Q09: every dossier stores sourcing.state (seed|legacy|verified, tools/lib/incident_rules.py) and shows it under the title (seed note on seeds; hub marks seed rows + count; no 'post-incident report' overclaim); _build-order.json = a Node recount of the stated rule (R1 confirmed primary publisher via data/incidents/_publishers.json, R2 facility, R3 newest); coordinates + cluster + chunks on every dossier; 390/1440 both themes. L2-L4 (publisher rule, primary source, queue decisions) REPORT until phase C; --self-test = every plant red
python3 tools/test-incidents-verify.py   # PRD-Q09 T-5: incident_rules V1-V15, `tools/incidents_verify.py brief <slug>` (worksheet) / `check <slug>|--all` (exit 1 names each V-failure), and the stamp `owner_decisions.py record incident-verification <slug> --request R<nnn> --set reviewer=… --set checked=n --set corrected=n --set struck=n [--set primary-refs=i,j]`, which refuses and writes nothing unless the checks pass; U8 refusal, U9 write, U10 byte round trip
node tools/test-incident-patterns.mjs --strict   # PRD-Q18 incident pattern views (root-only dc-incident-patterns.html by category + dc-incident-subsystems.html by subsystem, data/incidents/_patterns.json schema 2 = cells as indexes into one modes list; all generated by build-incidents.py): L1 JSON = independent Node recount incl. subsystem rows adding up to the total, L2 page numbers = JSON on both views + tabs + hub caption, L3 every cell links a list of exactly its size, every FM anchor exists, one label per dossier, L4 sample sentences + % only on n>=10, L5 seeds never in researched counts, L6 both views noindex/locked/absent from discovery, L7 builder outputs = dossiers+4, L8 labels + both views at 390/1440 x both themes render/axe. --self-test: 13 plants, each must go red. Every FMEA mode needs `subsystem` from incidents_fmea.SUBSYSTEMS (validate_fmea).
node tools/test-learning-paths.mjs --strict   # PRD-Q17 learning-paths.html: three paths (article section → explain-DB terms → tier-advisor exercise → root-only incident FMEA row) from data/paths/*.json, rendered by tools/build-learning-paths.py between <!--rz-paths:start/end--> (never hand-edit). L1 V1-V12 (anchors, terms, select defaults, no typed numbers), L2 Q1 edges accepted + fresh build, L3 every stated answer = a fresh browser run of tier-advisor (default, #rzs= link = select route, signed out = premium, 3 reloads) — values written ONLY by `--compute --write` into data/paths/computed.json, L4 end to end incl. root seam, L5 no gamification/bars/motion, L6 no "((" titles, L7 "Root access" + isRootOnlyHref, L8 metadata/sitemap/llms + 390/1440 × both themes axe. --self-test: 10 planted fixtures. Progress = localStorage rz_paths_v1 only (js/rz-paths.js). standarization/LEARNING_PATHS_STANDARD.md.
python3 tools/test-relations-lib.py && node tools/test-relations.mjs --strict   # PRD-Q01 relation file data/relations.json (rz-relations/1): accepted article/tool/incident/term edges render as static rows on BOTH ends between generator-owned markers (articles <!-- rz:related -->, tool pages <!-- rz-related:start -->, dossier #related via build-incidents.py); L2 both ends, L3 links resolve, L5 only accepted edges render, L7 fresh render, L8 coverage + render 390/1440 both themes, L9 idempotent; L6 every dossier row reads "Root access" and auth.js isRootOnlyHref locks /incident-*.html (D-Q01-3); --self-test: 11 planted fixtures must go red. Never hand-write a related block: tools/build-relations.py propose/decide/--apply. standarization/RELATIONS_STANDARD.md.
node   tools/test-register-css.mjs                 # every page declaring data-rz-register loads a stylesheet carrying that register (map derived from the CSS; 97/97). The register lives in one sheet per page family; css/rz-dark.css is the Style Lab reference (UIUX ledger row B, decided v3.138.13).
node   tools/report-register-wiring.mjs            # REPORT, not a gate (exits 0): how far the Style Lab tokens (--rz-accent/--rz-radius from css/rz-dark.css) reach. No sheet outside rz-dark.css reads --rz-accent.
python3 tools/audit-published-datasets.py --strict  # every downloadable CSV parses to its own header width (41k rows, 51 files — four rows once mis-parsed on unquoted commas in chemical names, one of them introduced BY the commit that fixed the other); clean-agent relations that hold by definition (design >= extinguishing, NOAEL <= LOAEL); and every PURE fluid's vapour pressure checked against its own boiling point via Trouton/Clausius-Clapeyron — the check that would have caught Novec 7100's pressure sitting on the Novec 7000 row. Mixtures exempt BY NAME with a reason, never by pattern.
node   tools/test-journal.mjs                      # JOURNAL family gate (v3.23.0): data/journal.json = every article's meta and every generated grid; the per-page CSS sweep is a no-op; structure (no fixed decorative canvas, blur >= 20px, transition:all, hover lift, ticker, serif face, navy literal, per-page accent — RED on a seeded navy + ticker); the topic/series/search filter in a real browser at 390 + 1440 (counts equal the JSON, URL state restored, Clear, empty state, aria-pressed); computed fonts/backgrounds, composited layers <= 20, fact lists render as rows. The blank-on-scroll hub had 48 layers.
python3 tools/audit-post-drafts.py --strict         # every journal page (article-N, FF-N, geopolitics-N) carries its five social drafts (x, linkedin, mastodon, medium, facebook; any prefix/extension) with UTM-tagged resistancezero links and a Medium import/canonical line (v3.24.1 — the v1 audit expected file names nobody used and never passed). Other pages monitored. `--fix-utm` tags older drafts.
node   tools/test-rz-ops-access.mjs              # rz-ops admin console (v3.57.1): a forged localStorage session or a signed-in non-root account sees the LOGIN, only a Supabase profile with tier=root sees the console; Mayar payer text cannot inject markup (X1); no tab scrolls sideways at 390 px. Function laws: dashboard/users/tier/growth numbers equal the stubbed profiles + audit_log rows (D1), identical across two loads (D2), no invented revenue/uptime/session numbers (D3), Supabase errors visible (D4), Credentials tab + in-memory create form gone (R1), Subscribers/User Activity name their source and nothing is seeded (S1), no cookie banner or pre-login clock (C1), no lift/blur/glow CSS (V1). js/rz-supabase.js is stubbed in-browser. Fails A1/A2/X1/M1 on v3.57.0 and C1b/D1/D1b/D3/R1/S1/V1/C1/D2/D4 on v3.57.2.
node   tools/test-rz-ops-theme.mjs                # rz-ops theme alignment (w5): every embedded app (DCA, Finance Terminal, StockMap) shows the console theme after load and after each toggle from either start (T1: <html data-theme> + painted luminance); 0 theme-mismatched large backgrounds (T2) and 0 text under WCAG AA 4.5/3 (T3, gradient-aware: every stop, alpha composited) on every tab + shell in both themes; System Health is measured, no Mock buttons (T4); the clock names the real zone (T5); AUTH_V2 controls hidden (T6); no violet-family colour BY HUE on any visible element of the console or the DCA app and no blur (T7); login follows rz_admin_theme and clears AA (T8); Platform Config holds only checkable facts — no Cloudflare, calculator count = data/calculators.json (T9); the Terminal tape never scrolls a status off its left edge (T10). --all prints every finding, --only T2,T3 while iterating, RZ_OPS_THEME_SHOTS=<dir> writes w5-*.png. Fails T1/T2/T3/T4/T5/T7/T8/T9/T10 on 552c7ce35.
node   tools/test-finance-terminal-data.mjs         # Finance Terminal market data (w6f): every tab served from this checkout, gateway + third parties intercepted with fixtures. D1 0 requests to corsproxy/allorigins/codetabs and 0 direct CoinGecko/Yahoo/Frankfurter/Finnhub reads; D2 gateway /crypto 429 + Binance fallback down → crypto tiles '—' + 'rate-limited', never $0/0 coins/0.0%; D3 healthy fixtures shown on Overview/Stocks/Crypto/Forex; D4 gateway aborted → 'Market data gateway unreachable from this network' banner + 0 fake zeros in 24 tile regions; D5 0 page errors, 13 tabs x 3 scenarios x both themes; D6 <=4 gateway requests in flight and a 429 retried exactly once. Fails D1-D6 on 0e8a7dcb0. Sources: standarization/FIN_ENGINE.md §Data sources.
node   tools/test-feature-overrides.mjs           # feature overrides + educator role come from Supabase, never the visitor's localStorage (audit F2): a forged rz_admin_features_by_page / sessionStorage cache / rz_admin_educators grants nothing (V1, V1c, V4); a server override is applied on the real gated page both ways (V2); Supabase down → shipped defaults, 0 errors (V3); a reload in the TTL makes no Supabase request (P1); rz-ops toggles call setFeatureOverride and write no localStorage, failed writes revert (A1); educator promote/demote call addEducator/removeEducator, emails escaped (A2). js/rz-supabase.js stubbed in-browser. Fails V1/V2/V2b/V4/P1/A1/A1b/A2/A2x on v3.57.6.
node   tools/test-no-client-secrets.mjs --law X1.2a   # SECRET gate (PRD-X-DEFECTS FR-X1.3): every git-tracked text file, incl. published dcmoc/_next, against 11 key/token/password patterns; prints file:line + pattern + length, NEVER the value. A hit outside tools/secret-scan-baseline.json fails. --law X1.2b fails until the baseline is empty (owner actions OA-1..3, D-XDEF-11). --self-test plants a run-time fake key.
python3 tools/test-site-hygiene.py                 # every reachable page (tracked html outside robots Disallow): local links resolve (H1), CDN scripts carry SRI (H2), in sitemap or noindex or exempt with a reason (H3), _blank has noopener (H4). Red 15 on v3.133.6. Lessons: standarization/LESSONS_LEARNED_STANDARD.md.
python3 tools/test-article-series.py               # series navigation current on every article (counts, Prev/Next, the previous article's tail) — after adding an article run the sync tool in the same folder with --apply (sync-article-series) first.
node   tools/test-llm-calc.mjs                      # article 29's five LLM calculators (js/rz-llm-calc.js): every worked example in Article/Article_29/CALCULATORS.md (396 assertions incl. the number format a reader sees), invalid inputs, monotonicity, a source on every constant, formula strings match the spec.
node   tools/test-agent-calc.mjs                    # article 30's four agent calculators (js/rz-agent-calc.js): agent-or-script, run cost and reliability with compounding error, loop budget, verification-ladder coverage, number format (578 assertions).
python3 "Apps/second brain/sync-graph.py" --strict   # Second Brain graph: every page in data/journal.json has a node (checks 1-4 only tested the graph against itself and said "healthy" with 26 of 36 journal pages missing); after adding an article run it with --sync-journal, which regenerates the journal:auto block. Also dead URLs and orphans.
node   tools/test-second-brain.mjs                 # Second Brain (v3.132.0): inline handlers resolve (closeSB threw on every click), every button at 390/1440 with 0 page errors, CDN scripts pinned with SRI, sync-graph in sync with 0 missing vault notes. Red 11/37 on v3.131.0. v3.133.0: SB5 a forged localStorage root never unlocks for one frame (one gate, sb-gate.js, asks auth.js for the PROVEN role; generator emits it), SB6 a proven root still opens.
```

**Engine + accuracy tests** (v1.32.x accuracy-review work — gate any ship that touches the BMS cockpit pages):
```bash
node tools/test-datahall-calc.mjs                  # 57/57 doc-21 worked examples
node tools/test-conv-calc.mjs                      # 22/22 conv DoD identities
RZ_BASE=file node tools/probe-accuracy-validation.mjs   # 82/82 reviewer acceptance tests
node tools/test-dc-corpus.mjs                      # DC corpus gate — provenance-mandatory facts + monotonic distributions (gate any corpus/aggregate change)
node tools/test-rz-engine.mjs                      # RZEngine v2.0 — model worked examples + data invariants + reachability + provenance (gate any change to rz-engine.js)
node tools/test-fin-engine.mjs                     # FIN Engine — ratios/valuation/technical/score worked examples + ta.js PARITY + invariants + provenance + disclaimer (gate any change to fin-engine.js)
node tools/backtest-fin-screener.mjs               # FIN Engine — walk-forward technical-gauge backtest vs live gateway /candles (accuracy check, needs network; not a strict gate — honest verdict: gauge is descriptive not predictive)
node tools/test-market-posture.mjs                 # Market Posture (js/rz-market-posture.js, Finance Terminal 'Posture' tab) — PARITY with the ORIGINAL tradermonty/claude-trading-skills Python: replays the 251 calls its own pytest suites make, fixture CSVs end to end, 180 seeded scenarios (live `python3 -I -B` when ~/.code/claude-trading-skills exists, else committed golden), a perturbation that must fail the old answer, and the tab in a browser (390/1440, dark+light, axe, error + partial states). Caught a real bug first run: Python sum() is compensated, so the 0.8 available weight became 0.7999999999999999 with += and weighted_contribution 6.2 flipped to 6.3.
```

**RZEngine / FIN Engine build step** (whenever `rz-engine.js` or `fin-engine.js` changes): regenerate the min twin reproducibly, never hand-edit it, then bump the shared `?v=` on the pages that load it:
```bash
terser rz-engine.js  -c -m -o rz-engine.min.js    # reproducible minify (A8)
terser fin-engine.js -c -m -o fin-engine.min.js   # FIN Engine (finance) — see standarization/FIN_ENGINE.md
# then bump the min `?v=YYYY-MM-DD-tag` across the pages that load it (+ rz-engine pdf.scriptTagsHTML())
```
**AUTO-LINKING chain (owner mandate — engine changes must propagate to docs WITHOUT manual edits):** after ANY `rz-engine.js` change also run `node tools/build-engine-catalog.mjs` (regenerates `dcmoc/src/lib/engine-catalog.json` — models/functions/params/sources/consumers, grep-derived) then `node tools/test-value-bindings.mjs` (SHIP GATE: value-bindings coherence + catalog staleness — a changed engine with a stale catalog does NOT ship). The DCMOC Knowledge Base + FAQ render the catalog live, so regeneration = all doc surfaces current. See ENGINE_UNIFICATION.md §AUTO-LINKING CHAIN. **TRACE-PARITY GATE** (`node tools/_dcmoc_trace_parity_probe.mjs`): clicks every `[data-trace]` number on ~20 pages (incl. per-row inline-trace cells) and asserts the popover value matches the rendered KPI (fuzzy mantissa/scale) — catches mirror-node drift; run after any value-trace.ts or page-formula change (214/214 baseline as of v1.121.10 (Tax/Grid/Talent detail cells re-traced inline to their own country-scoped value; SiteIntel keeps the site-scoped nodes), whitelisted local-param nodes WARN only). **MODEL-CALIBRATION GATE** (`node tools/test-model-calibration.mjs`, SHIP GATE): validates engine constants against the LIVE corpus per `DATA.calibrationSpec` (single source shared with the DCMOC "Model Calibration" UI) — run after any change to `DATA.pueMatrix`/`capexPerMw`/`waterFootprint`, the spec, or a corpus regen; drift is a REPORTED finding, bands are never silently loosened (see `standarization/MODEL_CALIBRATION_STANDARD.md`). **ENUM-COVERAGE GATE** (`node tools/audit-dcmoc-enum-coverage.mjs`, SHIP GATE): every cost/value UI `<select>` option value must resolve to a real key in the engine DATA map it indexes (`CapexEngine` does `(cd.xMult ?? xMultipliers)[uiValue] || 1.0` — a missing key SILENTLY falls back to a neutral 1.0 / $1M default, mis-costing the choice). Extracts option domains from `CapexDashboard.tsx` + curated array-selects, checks against `DATA.capexDetail.*` / `DATA.markets` (cityMarket alias-aware via `resolveMarketKey`); 11/11 baseline, exit 1 on any gap. Run after adding/renaming any CAPEX/market select option OR any `DATA.capexDetail` map key. Caught nothing new after v1.115.62 fixed the last gaps — it exists to keep it that way (this bug class bit us in v1.115.61 market + v1.115.62 capex).

Every `DATA` value must carry a `DATA.sources` entry (`source`+`asOf`); no economically-material literal may live inside a `models.*` function body. See `standarization/SUPER_ENGINE.md` §Z (RZ) + `standarization/FIN_ENGINE.md` (finance). **FIN Engine is educational analysis only — not investment advice/not a licensed advisor; every scored output carries `FINEngine.DISCLAIMER` (gate-asserted).** Its `models.technical` must stay parity-identical to `cf-worker/src/ta.js`.

The probe is the verification harness for `Documents/screenshot bms rz/dc ai/review/26-accuracy-validation-and-correction-list.md` + `Documents/screenshot bms rz/conv/review/16-accuracy-validation-and-correction-list.md`. It covers per-page assertions on `datahallAI.html`, `dc-conventional.html`, `datahall.html` + cross-page consistency (PUE/WUE/IT reconciles across all displaying pages). See `standarization/ACCURACY_VALIDATION.md` for the 6 rules + 23 acceptance tests it enforces.

If the probe fails, do NOT push. Investigate the failure — the probe was authored specifically to catch the bugs the reviewer flagged, and it caught two real ones (FAQ ReferenceError + dashboard random KPIs) on its first run.

**After push**: `python3 tools/indexnow-submit.py --since HEAD~1` pings Bing/Yandex/Seznam.

---

## CRITICAL: 2-stylesheet architecture

**`index.html` loads ONLY `styles-index.min.css`. NO other page does.**

Most other pages load the full `styles.css` / `styles.min.css`.

This caused 3 separate session regressions:
- **v1.4.1**: Floating share-buttons invisible — `.share-buttons` rules were in `styles.css`, never reached index.
- **v1.6.3**: Video-modal X close button rendered as default browser button — same root cause.
- **(others)**: Various CSS additions to `styles.css` invisible on index.

**Rule**: When adding ANY CSS that affects `index.html`, the rule MUST be in BOTH:
- `styles.css` (for the rest of the site), AND
- `styles-index.css` (for the homepage)

After editing either, **re-minify**:
```bash
cleancss styles.css -o styles.min.css
cleancss styles-index.css -o styles-index.min.css
```

Bump the cache-bust query string when changes ship: `styles-index.min.css?v=YYYYMMDD-tag`.

---

## CRITICAL: `</script>` inside JS string literals

The browser HTML tokenizer is **not JS-aware**. A literal `</script>` inside a JS string terminates the surrounding `<script>` element early and silently breaks every function declaration below.

**Always escape as `<\/script>`** in:
- PDF print-window template strings
- Dynamic HTML injection
- Any JS template literal that emits HTML

This bug previously killed every interactive feature on 5 calc pages (commits `a9a2c4b`, `a93d7d0`).

**The auditor catches it**: `python3 tools/audit-script-tags.py --strict` blocks any push with a regression.

---

## Dark-mode coverage discipline

**Every CSS rule with hardcoded light backgrounds MUST have a matching `[data-theme="dark"]` override.**

3 separate regressions in one session traced to this gap:
- **v1.2.2**: `.brief-card` (un-prefixed) had no dark override on opex/capex (tco uses `.tco-brief-*` prefixed — agent missed the un-prefixed variant).
- **v1.2.3**: `.model-card` is opex-only — agent's pattern-match across pages didn't catch it.
- **v1.4.1**: HTML uses `.input-field` but CSS targeted page-prefixed `.opex-input` / `.capex-input` — class-mismatch broke ALL select dropdowns on 5 pages.

**Never trust class-name pattern-matching across pages.** Each calc page's classes must be enumerated individually before claiming dark-mode coverage is complete.

**Audit hint**: `grep -E '\\[data-theme="dark"\\]' <page>.html | wc -l` should report ≥30 on calc pages. Reference: `tco-calculator.html` (49 dark rules, canonical pattern).

### CRITICAL: the `:root, [data-theme="light"]` cascade bug (v1.47.x — fixed 11 pages)

Many bespoke pages (cdu-*, compare-*, fire-*, pln-sumatra) rendered **white body in dark mode** — "only the nav + title go dark, the article background stays white". Root cause was a theme-var cascade bug:

```css
[data-theme="dark"]          { --bg: #0f172a; }   /* dark values */
:root, [data-theme="light"]  { --bg: #f8fafc; }   /* WRONG: :root matches in ALL themes */
```

`:root` (specificity 0,1,0) matches the html element regardless of theme and, coming **after** the `[data-theme="dark"]` block (equal specificity), **always wins** — so dark values never apply. **Always write the light fallback as `:root:not([data-theme="dark"])`** (or `[data-theme="light"]` only):

```css
:root:not([data-theme="dark"]) { --bg: #f8fafc; }   /* CORRECT: light only when NOT dark */
```

**Every content page MUST define a dark palette** (a `[data-theme="dark"]{ --bg/--surface/--text/... }` block redefining its surface + text vars) **or load the standard skin, and MUST pass `node tools/audit-dark-coverage.mjs --strict`** — the render gate that fails any page showing a white body or large light content block in dark mode (it also statically flags the `:root,` cascade bug). This is now in the ship-audit suite. Don't ship a page that fails it. See [DARK_MODE_STANDARD.md] and the [implement-applicable-standards] memory mandate.

---

## Auth tiers (v1.22.x, educator-tier migration)

The auth model is a 4-tier matrix with a 5-role overlay. Session schema is
unchanged (`{email, tier, expires, role?}` in `rz_premium_session`).

**Tier ladder** (4 columns in `rz-feature-flags.js`):

```
free  →  demo  →  pro  →  root
```

**Role ladder** (orthogonal label on the session):

```
free  →  demo  →  pro  →  educator  →  root
```

Educator users have `session.tier === 'pro'` (educator is a ROLE, not a
tier) AND `session.role === 'educator'`. They consume the PRO column for
feature-flag access but are blocked from the rz-ops admin panel just like
plain pro users. Existing `session.tier === 'pro'` checks across article
pages remain correct because educator already satisfies them.

**Helpers** (in `auth.js`):

- `window._rzAuth.getTier(session?)` → `'free' | 'demo' | 'pro'` (root emails return `'pro'`)
- `window._rzAuth.getRoleFromSession(session)` → `'' | 'pro' | 'demo' | 'educator' | 'root'`
- `window._rzAuth.enforceTierFeatureAccess(pageKey)` — page-level gate that consults the `page-access` feature on the page entry. DC AI, DC Conventional, DCMOC, and all LTC labs were converted from the legacy `ROOT_ONLY_PATHS` hard block to this matrix-driven pattern. `/dc-market-tracker.html` remains root-only via the residual `ROOT_ONLY_PATHS` list.

**EDUCATOR badge** (header dropdown pill, post-login): instrument-cyan,
NOT purple. Tokens: `background: rgba(8,145,178,0.18); color: #67e8f9;`.
CSS rule is mirrored in BOTH `styles.css` AND `styles-index.css` per the
2-stylesheet architecture rule above.

**Educator role and feature overrides are SERVER state** (audit F2): educator =
`public.is_educator()` (`educator_allowlist` row or `profiles.role`), resolved by
`auth.js` at login and re-checked per tab; overrides = Supabase
`feature_overrides`, read by `js/rz-feature-flags.js` after first paint (5 min
restrict-only sessionStorage cache, shipped matrix when Supabase is down) and
written only by root from rz-ops. The old client keys `rz_admin_features_by_page`
/ `rz_admin_educators` are never read and are deleted on load — never bring a
client-side grant back.

Full spec: `standarization/AUTH_STANDARD.md` (§Auth tiers),
`standarization/PRO_MODE_STANDARDIZATION.md` (§14),
`standarization/FEATURE_FLAGS_STANDARD.md` (§12).

---

## Mobile responsive standard (mandate from Plan v15, v1.8.0+)

Every public HTML page MUST score ≥7/10 on `tools/audit-mobile-responsive.py`. Required checkpoints:

```css
@media (max-width: 768px) {
    html, body { overflow-x: hidden; max-width: 100vw; }
    img { max-width: 100%; height: auto; display: block; }
    .nav-menu, .nav-links { display: none; }
    .footer-grid { grid-template-columns: 1fr; gap: 1.25rem; padding: 1rem; }
    button, a.btn, [role="button"] { min-height: 44px; }
}
```

Plus required:
- `<meta name="viewport" content="width=device-width, initial-scale=1.0">` in `<head>`
- v1.8.0 marker comment for idempotency: `/* v1.8.0 — mobile responsive patch */` (variants per category — see `standarization/RESPONSIVE_STANDARD.md`)
- Floating `.share-buttons` → bottom-bar transition on mobile

### CRITICAL: hamburger toggle is MANDATORY (lesson from v1.8.4)

When `.nav-menu/.nav-links { display: none; }` hides the menu on mobile, you MUST also provide a hamburger toggle so users can still access navigation. v1.8.0 shipped without this and 116 pages had no mobile menu access.

The toggle is provided by `js/rz-mobile-nav.js` (auto-injects a hamburger button into any `nav.navbar` / `header.navbar` / `.navbar`). Loaded on every page via `<script src="js/rz-mobile-nav.js?v=…" defer>`. CSS for `.rz-nav-burger` + `body.rz-nav-open` drawer styling lives in BOTH `styles.css` AND `styles-index.css`.

DO NOT remove the hamburger script tag from any page. DO NOT remove the open-state CSS. If you change the navbar markup, ensure the hamburger script can still find the `.nav-container` or `.nav-right` host.

---

## Rejected patterns — DO NOT REINTRODUCE

These were explicitly rejected by the owner. Adding them back is a regression. Items 10–16 (2026-10-15…17)
supersede what items 1, 3, 6 and 7 once recommended as the replacement; the full list with detectors is
`standarization/ANTI_VIBECODE_STANDARD.md` §A1–34.

1. **Dot-grid pattern on any background** — "default Claude noise". (The "soft radial washes" once offered as
   the alternative are withdrawn too: see 11.)
2. **Rotated `.floating-side-cards`** at right-edge of index.html — rejected as noisy.
3. **Anthropic-default purple `#8B5CF6`** as a pill/accent. Its v1 replacement, a mint pill, is a second hue: the
   register carries ONE accent (signal amber).
4. **Cursor-tracking effects** (mouse spotlight, magnetic cursor, 3D tilt) — disabled in `script.js`
   (`initCardTilt`, `initSpotlight` return early). Don't re-enable.
5. **Visible "GitHub" label + URL** in Contact/footer — removed v1.1.0; `sameAs` JSON-LD stays.
6. **Saturated emerald bento cards — and the pastel rotation that replaced them.** Bento as filler is §A16; a
   pastel palette is §A15.
7. **Callout fills and accent rails.** v1.50.1 replaced 3–4 px gradient callouts with a tint + 2 px rail; on
   2026-10-17 the owner rejected that too ("Itu banyak sekali ai design slop"). A callout, card or panel is a
   graphite panel with ONE 1 px hairline — no wash, no coloured left stripe, no glow (UX law 14).
8. **White text on saturated category-gradient number badges** — use a neutral mono chip.
9. **Article body centered per-paragraph with a `ch` measure** — one LEFT-aligned fixed-`rem` column; justified
   on desktop, LEFT-aligned on a phone (lists included).
10. **Gradient text** on any heading (§A27); the headline's second clause is MUTED and upright, never amber italic.
11. **Aurora / blurred radial mesh and the navy cast** (`#0a0e1a`, `#0f172a`, `#1e293b` as surfaces) (§A33).
12. **Neon green `#00FF88`** and any second accent hue in chrome; cyan/blue floating buttons (§A32).
    Exception, by the owner's choice (2026-11-09, K33): the HOMEPAGE runs 60/30/10 — graphite/white base, electric
    blue as light behind panels (not bands), orange accent — gated by `tools/test-index-depth.mjs`; see ANTI_VIBECODE_STANDARD §B. Other pages unchanged.
    Also by the owner (2026-11-10, R107): homepage cards carry a coloured light rising from their bottom edge (inset
    box-shadow only, never a pseudo-element or gradient fill — axe goes blind), gated by `tools/test-index-micro.mjs`.
13. **Serif display + mono-uppercase chrome** (Fraunces hero, tracked mono nav/buttons) (§A34).
14. **Stat-tile strips, glass by token, hover lift, keyword marquee/ticker** (§A28–31). Facts render as a
    fact list (`data-rz-fact-list`), one per row.
15. **Decorative motion on a page that should read:** fixed animated canvases, 20 px+ blurs, `transition: all`
    — they also made the journal hub go blank on a phone (48 composited layers).
16. **A slop claim checked on source only.** The owner judges the rendered page; gate the COMPUTED style of every
    element (`tools/test-journal.mjs` J5f). See `standarization/ANTI_VIBECODE_STANDARD.md` "Computed, not source".

---

## Canonical patterns to follow

The site register (hub, journal, articles): neutral graphite surfaces `#0b0c0e / #121316 / #191b1f` (articles:
`--rz-art-bg #0E0F12`, `--rz-art-panel #16181D`), light mode `#F5F7FA / #FFFFFF`; ONE accent, signal amber
(`#E8B563` text in dark, `#7A4800`/`#92400e` in light for AA); IBM Plex Sans for headings and body, JetBrains/IBM
Plex Mono only for numbers, eyebrows, chips and figure labels; 1 px hairlines; radius ≤ 4 px; motion on the
`--rz-ease-*` / `--rz-dur-*` tokens, border-colour on hover, no transforms. Tokens: `css/rz-hub.css:12–37`,
`css/rz-article-dark.css` `--rz-art-*`.

### `.share-buttons` floating right-column

5 canonical platforms ONLY (in this order): LinkedIn / X (Twitter) / WhatsApp / Instagram / Facebook.
Pattern in `styles.css` and `styles-index.css`; collapses to a bottom bar under 768 px. Neutral surface, no
per-page colour variants.

### Articles and the journal

Every article follows `standarization/ARTICLE_PRODUCTION_STANDARD.md` (dossier → fragments → calculators with
tests → engine figures → assembler → siblings → social drafts → gates). The hub and the series landings are
GENERATED by `tools/build-journal.py`; page CSS is kept on the register by `tools/sweep-journal-register.py`
(`--check` in the freshness gate) and, for what the cascade assembles, by `registerSurfaces()` in
`js/rz-article-editorial.js`.

### Open Graph cards

Per-page 1200×630 WebP at `assets/og/<slug>.webp`, always rendered by `tools/build-og-images.py` (never a hand-made
card; `tools/test-og-card-freshness.py`). Fallback: `assets/profile-photo.jpg`.

### Dark-mode default colours

```css
[data-theme="dark"] body   { background: #0b0c0e; color: #e8edf5; }   /* graphite, never navy */
[data-theme="dark"] .card  { background: #121316; border: 1px solid rgba(255,255,255,0.12); }
[data-theme="dark"] .input-field { background: #0b0c0e; color: #e8edf5; border-color: rgba(255,255,255,0.12); }
[data-theme="dark"] select option { background: #121316; color: #e8edf5; }
```
`styles.css` still carries the old navy defaults for pages not yet on a register; never copy them into new work.

### Withdrawn (kept here so an old commit message makes sense)

Aurora mesh hero (v1.4.0), pastel bento palette, card shine sweep on hover, keyword marquee strip, the Pixel Rise
bouncing scroll cue as decoration, mint user pill, the 2 px editorial accent rail. All withdrawn by the owner
2026-10-15…17; do not reintroduce.

---

## Remotion video (current: v4)

Source: `/home/baguspermana7/my-video/src/compositions/`
- `ResistanceZeroIntro.tsx` — 1920×1080 landscape (90s, 9 scenes)
- `ResistanceZeroIntroPortrait.tsx` — 1080×1920 portrait (90s, 9 scenes)

Reusable VFX components in `src/components/`:
- `glitch-transition.tsx` (RGB chromatic aberration + scan-line corruption between scenes)
- `holographic-grid.tsx` (animated hex-grid overlay)
- `kinetic-text.tsx` (spring-powered slide-in with blur-out)
- `lens-distortion.tsx` (pincushion warp on finale)

9-scene structure (2700 frames @ 30 fps):
1. Electricity Awakens · 2. DC Awakens · 3. SLD · 4. Calculators · 5. Virtual Labs (LTC honeycomb) · 6. DC AI vs Conventional · 7. Market & Grid Monitors · 8. DCMOC + Finance · 9. Knowledge Graph + Finale

Output: `assets/resistancezero-intro.mp4` (13 MB) + `assets/resistancezero-intro-portrait.mp4` (11 MB) + matching posters.

Auto-detect in `index.html` `openIntroVideo()`: `matchMedia('(max-width: 768px) and (orientation: portrait)')` → swap MP4.

Music: `my-video/public/audio/intro-music.mp3` — currently a synthesized electric drone via `ffmpeg lavfi sine`. Replace with a real CC0 cinematic track if user provides one.

---

## SEO + AI search

- **Sitemap**: `sitemap.xml` (103 URLs). Regen via `tools/build-sitemap.py --apply`.
- **AI content map**: `/llms.txt` (140 lines, 98 pages, llmstxt.org spec). Regen via `tools/build-llms-txt.py --apply`.
- **AI full-content**: `/llms-full.txt` is an index (~3 KB) over `/llms/full-<section>.txt` parts, each ≤ 400 KB (v3.137.0). Regen via `python3 tools/build-llms-txt.py --apply`; `--check` covers the index and every part. `tools/build-llms-full.py` is only the page extractor now; running it delegates.
- **`robots.txt`**: 12 explicit AI-bot allows (GPTBot, ClaudeBot, anthropic-ai, ChatGPT-User, OAI-SearchBot, PerplexityBot, Google-Extended, Bingbot, cohere-ai, Diffbot, etc.).
- **IndexNow**: key already verified at `/768683436ffdfcc2bb9140345660b139.txt` (2026-03). DO NOT generate new key — sync `.indexnow-key` to use this.
- **Per-page schema**: every page gets at least Article/WebApplication + BreadcrumbList. Calc pages get +FAQPage + HowTo. Index gets +Person + Organization + WebSite + SearchAction.

---

## Tooling reference

| Tool | Purpose |
|---|---|
| `tools/audit-script-tags.py` | `</script>` in JS strings — STRICT for CI |
| `tools/audit-version-stamp.py` | version-stamp on all pages — STRICT for CI |
| `tools/audit-mobile-responsive.py` | 8-checkpoint responsive scorer — STRICT for CI |
| `tools/audit-dark-coverage.mjs` | render gate — fails any page with white body/content in dark mode + the `:root,` cascade bug — STRICT for CI (v1.47.x) |
| `tools/audit-responsive-layout.mjs` | render gate — fails real mobile/tablet horizontal scroll (actual `scrollX`) + article tables wider than the reading column — STRICT for CI (v1.49.8) |
| `tools/audit-article-charts.mjs` | data-viz provenance gate — fails any `[data-rz-chart]` config missing `source`/`basisTag` — STRICT for CI (v1.50.1) |
| `tools/audit-interactions.mjs` | interaction gate — exercises palette / living diagrams / scrollytelling / reading polish with real keyboard+scroll input (own HTTP server) — STRICT for CI (v1.50.34) |
| `tools/audit-published-datasets.py` | downloadable datasets — column-count integrity across all 51 CSVs, definitional relations in the clean-agent table, and bp↔vapour-pressure physics per fluid row (Trouton/Clausius-Clapeyron); mixtures exempt by name — STRICT for CI (v3.11.3) |
| `tools/audit-seo.py` | per-page SEO meta health — non-strict |
| `tools/build-sitemap.py` | regen sitemap.xml from filesystem |
| `tools/build-llms-txt.py` | regen llms.txt |
| `tools/build-llms-full.py` | page extractor imported by build-llms-txt.py (running it delegates; v3.137.0) |
| `tools/build-search-sections.py` | regen search-sections.json (palette deep search over h2 sections) — run `--apply` after adding/renaming article sections |
| `tools/build-og-images.py` | generate per-page OG cards |
| `tools/build-changelog-html.py` | regen public /changelog.html from CHANGELOG.md |
| `tools/insert-version-script.py` | walk pages and inject `<script src="js/rz-version.js">` |
| `tools/indexnow-submit.py` | POST changed URLs to Bing/Yandex IndexNow |
| `tools/inject-schema-faq-howto.py` | add FAQ/HowTo JSON-LD to calc/tool pages |
| `tools/test-datahall-calc.mjs` | DC AI engine — 57/57 doc-21 worked examples |
| `tools/test-conv-calc.mjs` | DC Conv engine — 22/22 DoD identities |
| `tools/test-conv-datahall-space.mjs` | Data hall gives the screen to the hall — SP1–SP10 (floor share, readable cabinets, words, no inner scroll, every reading kept), 43 checks |
| `tools/test-conv-motion.mjs` | Conventional BMS motion (PRD-CONV-BMS-MOTION) — MO1–MO7 on 8 cockpits × both motion preferences: trend dialog moves on pointer and is instant on keyboard (one key = one dialog), worsening point marked once, press scale on every control, panel swaps, arrival ≤ 600 ms, no new loop, static rules on css/conv-motion.css; 360 checks |
| `tools/test-conv-live.mjs` | Conventional live plant (PRD-CONV-BMS-LIVE, owner R184) — LV0–LV8: marks in view advance on chiller, water, EPMS, ict, datahall; slug ≥ 1.8 px inside a wider medium tube; medium chroma, CHW jacket tinted only while running, current dots lighter than the conductor; datahall exhaust/supply speed from row heat, ict speed from link load; a CRAH off silences its supply; UP links carry traffic, STANDBY none; reduced motion still; chiller clock ≤ 50 ms |
| `tools/probe-accuracy-validation.mjs` | Reviewer's 23 acceptance tests + cross-page Rule-1 consistency — 82/82 executed assertions at v2.0.0 (GB300 DC AI switch; see standarization/ACCURACY_VALIDATION.md) |
| `tools/build-countries-data.mjs` | Generates `rz-engine.js DATA.countries` (single-source country reference) from `dcmoc/src/constants/countries.ts`. Rerun after editing countries.ts, then terser + `?v=` bump. See standarization/ENGINE_UNIFICATION.md |
| `tools/test-reference-parity.mjs` | Reference-data parity gate — fails if `DATA.countries` drifts from the DCMOC source, or per-country electricity/grid-carbon/tax/enums/currency diverge (126/0) |

---

## Shared article/site JS modules — REUSE, never re-implement

These shared modules are the ONLY implementation of their feature. Do NOT hand-roll a per-page copy —
that is exactly how the site ended up with 3 divergent inline search implementations (2 of them broken,
unified in v1.50.23–.27). When editing any of these, **cache-bust the `?v=` on every page that loads it**.

| Module | Feature | Notes |
|---|---|---|
| `js/rz-command-palette.js` | Site search + command palette (Ctrl/Cmd+K, "/", self-hosted Fuse.js `js/vendor/fuse.min.js` over search-index.json with per-word matching, Commands group + page actions: Copy link / Save / Export PDF where the page has them). Loads `css/rz-command-palette.css` itself on pages without styles.css (P14). Index: `tools/build-search-index.py`; gate `tools/test-search-palette.mjs` | Self-injects modal markup if absent; guard `window.__rzPalette`. NEVER re-add an inline search block. |
| `js/rz-scenario.js` `track()` | Activity events (P15): `rzScenario.track(action, targetType, targetId, meta)` → `rzSupa.logEvent`; allowlists `TRACK_ACTIONS` / `TRACK_META`; `hookPdfExports()` wraps each calculator's PDF builder. Shown on account.html "Recent activity". Gate `tools/test-activity-log.mjs` | New action = add it to `TRACK_ACTIONS` AND `ACT_LABEL` in account.html. Never call `logEvent` directly from a page. |
| `js/rz-sensitivity.js` | "What drives this result" panel (P07): reads the page's `sensitivity` entry in `data/calculators.json`, measures each factor through `RZEmbedCompute.session()` (one hidden iframe, the page's own events). Kinds: continuous / step / unmet. Inputs inside `.locked` are reported as Pro inputs, not measured. Gate `tools/test-sensitivity.mjs` | Never add a page whose code saves state to localStorage on change (rfs) — the embedded copy would overwrite the reader's data. |
| `js/rz-project.js` + `css/rz-project.css` | Facility project (P01 stage 1): one project in `localStorage rz_projects_v1` read by capex/opex/tco/roi/carbon/pue through the `fields` / `results` / `consumes` entries in `data/calculators.json`; overrides only from trusted input; a `#rzs=` / pending scenario wins; never runs in an iframe or `?embed=` copy; account.html lists projects. Core is UMD (Node gate). Gates `tools/test-project-core.mjs` + `tools/test-project-ui.mjs` | New calculator = add its registry entry, not page code. Kill switch: `<body data-rz-project="off">`. |
| `js/rz-compare.js` + `compare.html` + `css/rz-compare.css` | Compare (P03): 2-4 cases of one calculator, each RECOMPUTED through `RZEmbedCompute.run({mode:'compare', probe})`, results read from the registry `results` selectors; tray `sessionStorage rz_compare_<calc>`; Add to compare on calculators, account multi-select, `?links=`. Core is UMD (Node gate). Gates `tools/test-compare-core.mjs` + `tools/test-compare-ui.mjs` | A page that saves state on change gets `noCompare` in the registry (rfs). Never read a saved `summary` into compare. |
| `js/rz-manual-links.js` | Manual links (P17): "Manual →" after each calculator input-group heading from the registry `manual: {page, anchor, groups}`; on the manual, `?from=<page>#<id>&g=<label>` shows "Back to <calculator> · <group>" and marks the section. `from` must match `^[a-z0-9-]+\.html(#id)?$`. Gate `tools/test-manual-links.mjs` | New calculator or manual = registry entry + script tag on both. |
| `js/rz-pack.js` | Project pack (P04): "Project pack" in the P01 popover; each chosen calculator is RECOMPUTED in a hidden copy (`RZEmbedCompute.run({mode:'pack', inputs: function(doc)})` — project values clamped to that page's fields, overrides, CAPEX into ROI) and its visible `.tool-results` blocks are copied with charts as images and SVG colours inlined; anything the page hides or masks behind sign-in prints as it shows ("—"). Built in the visible tab (a pop-up would hide it and stop requestAnimationFrame), then Print (hidden srcdoc frame) or Open (blob tab). Assumptions register + basis notes. Gates `test-pack-core.mjs`, `test-pack-ui.mjs` |
| `js/rz-asof.js` + `css/rz-asof.css` | Data dates (P26A): `<span data-rz-asof="<DATA.sources key>">` shows "as of Mon YYYY" from `RZEngine.data.sources[key].asOf`; past `RZEngine.data.sourceRefresh[prefix].months` it adds "· older than N months" in the warning colour. Age counts from the LATEST month a stamp allows ("2025" = Dec 2025). Every new `DATA.sources` key needs a `sourceRefresh` prefix entry (gate `test-asof.mjs`); rebuild `rz-engine.min.js` after editing the engine |
| `js/rz-ask.js` | Ask about this page (P21 stage 1, no AI): `<span data-rz-ask-slot>` + `<script src="js/rz-ask.js" data-rz-ask-index="data/explain/<page>.json" defer>` after the basis drawer. Answers are templates over the page's registry records and manual sections; coverage threshold → honest miss. Index: `tools/build-explain-index.mjs` (freshness gate); synonyms `data/explain-synonyms.json`. Gate `tools/test-explain-ask.mjs` | Rebuild the index after any registry or manual change. Never phrase an answer: add a record or a synonym. |
| `js/rz-article-editorial.js` | Editorial runtime: read-progress, related rail, entrance stagger, heading anchors, "≈N min left" chip | Activates only under `data-rz-register="editorial"`. |
| `js/rz-article-chart.js` | Interactive sourced charts (`[data-rz-chart]` + `rz-chart-cfg` JSON) | Provenance gated (`audit-article-charts.mjs`). See ARTICLE_DATAVIZ_STANDARD.md. |
| `js/rz-article-diagram.js` | Living diagrams — animated SVG schematics + ticker + fault scenarios (`[data-rz-diagram]`) | Same provenance gate; conduit stroke idiom (4px base + 2px dash). |
| `js/rz-scrolly.js` | Scrollytelling — pinned canvas + step cards (`[data-rz-scrolly]`) | Flagship: article-23. Recipe in ARTICLE_DATAVIZ_STANDARD.md. |
| `js/rz-mobile-nav.js` | Hamburger nav (mandatory on every page) | See responsive section above. |
| `js/rz-chrome.js` + `css/rz-chrome.css` | THE theme button and top bar (`window.RZChrome.get/set/toggle`, event `rz-theme-change`, key `localStorage.theme`): sticky bar at one height, slot order search · theme · sign-in · menu, the head snippet sets the theme before first paint | Pages are refitted ONLY by `tools/sweep-site-chrome.py --apply` (`--check` in the ship gate). Never write a per-page toggle function, theme key, `.navbar { … }` rule or `data-theme` literal on `<html>`. Gate `tools/test-site-chrome.mjs` (ratchet). See standarization/SITE_CHROME_STANDARD.md. |
| `css/rz-nav-float.css` + `js/rz-mega-menu.js` + `data/nav-menu.json` | THE floating translucent site bar and its mega menu (site kind only, owner exception ANTI_VIBECODE §B-2026-11-20): 12 px radius, 8 px padding, the page's ONE painted backdrop-filter; one panel as wide as the bar, three link columns + a preview column; phone = accordions in the drawer | Menu content only through `tools/build-nav-menu.mjs` (also stamps the nested `?v=` hashes; `--check` in the gate). Never a per-page menu. Gate `tools/test-nav-float.mjs`; standard `SITE_CHROME_STANDARD.md` §2a/§2b. |
| `js/conv/equipment-modal.js` + `js/conv/internals.js` + `js/conv/internals/*.js` | THE equipment modal of the Conventional cockpits (`RZConvModal` 2.0.0): the INSIDE of a machine drawn as a governed mini-sheet per class (chiller with its P-h chart, CDW / CHW pumps, tower cell, CRAH; on EPMS the power and distribution transformers, the UPS, every circuit breaker and every protection relay, read from the page's own solve through `js/conv/epms-internals.js`; the action footer runs the page's own operate buttons through `RZDatahallAIInspectorActions`, so select-before-operate stays the page's), unit navigator over `CONV_CALC.getFleet()`, fleet strip, block detail; values only from the engine, "not modelled" otherwise | A new equipment class = one `internals/<class>.js` + its catalogue in PRD-CONV-EQUIPMENT-TRUTH §5; never a per-page modal. The Setpoints & limits block inside it is `js/rz-sp-block.js` (one writer, gate C14 of `test-control-registry.mjs`); the DC AI inspector shows the same block through `js/datahall-ai/sp-inspector.js` on the `rz-inspector-payload` event (gate `test-dcai-setpoints.mjs`). Gates `test-conv-internals-core.mjs`, `test-conv-internals-render.mjs`, `test-conv-plant-internals.mjs`, `test-conv-internals-p3.mjs`, `test-conv-internals-p4.mjs`, `test-conv-ph-chart.mjs`. |
| `js/conv/point-status.js` + `css/conv-point.css` + `data/conv-limits.curated.json` | THE point state of the Conventional cockpits (`window.RZPointStatus`, PRD-CONV-POINT-STATUS-TREND): `limits(id)` from the one limits registry (merged into `data/conv-parameters.json` `limits` by `tools/build-conv-parameter-registry.mjs`), `classify(v, L, prev)` with the ISA-18.2 deadband, `apply(el, id, v)` (`data-pt-state`, glyph ▲/▼/◆, aria, tooltip), `bindAll(root)` for `[data-point]` (registers the trend, history bounded per P-6). The `--rz-pt-*` state colours exist only in `css/conv-point.css`. `js/rz-trend.js` 3.0.0 reads it for the normal band, state header and stats (ranges 1H/8H/1D/7D/30D, phone = `RZSheet`). **Trend design (PRD-CONV-TREND-DESIGN):** pen 1 is ink and turns warn/alarm colour only on the pieces outside a limit; one neutral normal band; limits are solid hairlines with muted HH/H/L/LL labels, edge markers (`HH 40.0 ↑`) when outside the data-fitted nice-tick axis; one axis per unit (small multiples, never a dual axis); max 2 compare pens in `RZTrend.slots()` (validated ≥ 15 ΔE from every state token); source, limits basis and zone in the ⓘ tooltip; stats as one ink line. Never bring back a cycled pen palette, coloured band washes, dashed limits or coloured label text. **Database (§5b):** limits from Supabase `conv_points` after first paint (5 min cache, shipped registry when down), history from the `conv_point_series` RPC (`RZTrend.dbProvider`, pg_cron writes it), fallback = local model labelled "Local model (database unreachable)"; never two sources in one open. `RZTrend.register(points, { provider })` for other sources (rows or min/avg/max buckets, 4 s timeout); `RZPointStatus.define(id, L)` / `fromSimple({warn, alarm, kind})` for points outside the registry; precedence DB row > define() > registry (DB never over a define() of a non-conv id). Root edits in rz-ops → Point limits | A page never types a limit or a state colour: add a row to the curated limits file and rebuild the registry, then `node tools/build-conv-points-seed.mjs`. Gates `test-conv-point-status-core.mjs`, `test-conv-trend-ranges.mjs`, `test-conv-point-coverage.mjs` (ratchet), `test-conv-points-sql.mjs` (local postgres:16). Owner runbook `documentation/product-transformation/02-prds/PRD-CONV-POINT-STATUS-TREND/RUNBOOK-DB.md`. |
| `tools/run-conv-release-gates.sh` | THE release gate of any Conventional-cockpit change: every ship-gate line that COVERS the Conventional family (selected by name and command, continuation lines joined) + the site audits a cockpit change can break | Run it inside a browser lane before every Conventional push; a gate set chosen by file-name filter once missed the fire authority gate for four releases. |
| `js/conv/shell.js` + `css/conv-shell.css` | THE cockpit top bar of the nine Conventional BMS pages (`window.RZConvShell`): one 48 px sticky bar, slots back · portfolio · title · PRD · manual · alarm · CTA · login · theme · clock (· More ≤ 1100 px), each at the same x on every page (empty slots keep their width), bare Login, one primary CTA (owner exception: lift, rotating conic ring, win label, plane loop) | Pages mark existing controls with `data-cv="…"`; never build a per-page cockpit header again. Gate `tools/test-conv-shell.mjs`; standard `SITE_CHROME_STANDARD.md` §9. |
| `js/rz-calc-utils.js` | Calculator input-validation + CSV export (`window.RZCalc`) | Rollout tracker: standarization/CALC_HARDENING_ROLLOUT.md. |
| `css/rz-finance-suite.css` | Finance/admin suite design tokens (`--fs-*`) + shell classes (`.fs-card/.fs-chip/.fs-btn/.fs-skel`) | EDIT ONCE → re-skins rz-ops, Finance Terminal, account, StockMap, DCA (DCA at build). Adoption: `<html data-rz-suite>` + link the file. See standarization/FINANCE_SUITE_STANDARD.md. NEVER hardcode suite colors in adopting pages. |
| `js/rz-diagram.js` + `js/rz-diagram-metrics.js` + `js/rz-diagram-layout.js` | RZDiagram — THE block-diagram engine. Measures text per character BEFORE drawing, sizes nodes from their own content, places labels by search, routes connectors orthogonally around non-endpoint boxes | **Every new block diagram goes through this.** Do NOT add hand-typed SVG coordinates — that is the defect it removes. Treat engine `warnings` (`node-overflow`, `label-unplaced`, `transit`) as failures of the LAYOUT, not of the engine. No literal hex: colours resolve to the page's own custom properties. Gates: `node tools/test-rz-diagram-engine.mjs` + `node tools/demo-rz-diagram.mjs` + `node tools/test-diagram-engine-adoption.mjs` (RATCHET — hand-authored geometry per cockpit file may fall freely, a rise FAILS; re-record with `--baseline` after a migration). See standarization/DIAGRAM_ENGINE_STANDARD.md. |
| `js/rz-explain.js` + `js/rz-explain-db.js` | RZExplain — THE tooltip/explanation engine (hover any parameter/menu/tab → rich panel; nested terms; a11y; mobile bottom-sheet) | DB is GENERATED (`tools/build-explain-db.py` from glossary.html + tools/explain-extra.json — curated wins). NEVER hardcode tooltip text in a page; use `data-explain="key"` or `data-explain-scan`. Legacy per-page tooltip families DEPRECATED (see standarization/EXPLAIN_ROLLOUT.md). Gate: `node tools/test-explain-db.mjs`. |
| `js/rz-toast.js` | Toast / notification (`window.RZToast` — `show/ok/warn/fault/info`) | THE toast. Transition-driven (never keyframes — a toast is the canonical rapidly-triggered element), stack of 3 expressed as transforms, dwell pauses on hover+focus, message is `textContent` and never `innerHTML`. Self-injects CSS; guard `window.__rzToast`. Prefer it over `window.alert` — an alert blocks every later script and freezes an automated browser. Gate: `node tools/test-rz-motion.mjs --strict`. See standarization/MOTION_STANDARD.md. |
| `js/rz-sheet.js` | Bottom sheet / drawer (`window.RZSheet.open/close`) | THE sheet. Drag is 1:1 with `transition:none` while a finger is down; dismissal decided by VELOCITY (flick >0.55 px/ms) or 40% of the height; rubber-band upward; focus moved in, trapped, and returned to the opener; Escape closes. Guard `window.__rzSheet`. Same gate and standard. |
| `js/rz-cookie-consent.js` | Cookie-consent banner (accept/decline + GA gating) | Self-injects markup+CSS; guard `window.__rzCookieConsent`; key `rz_cookie_consent` (migrates legacy `cookieConsent`); dispatches `rz-cookie-consent` CustomEvent on `document` — sequence first-visit features (e.g. spares tour) on it. Localize via inline `window.RZ_COOKIE_TEXT` BEFORE the script tag (`/id/` pages). NEVER re-add a per-page inline banner (115 copies removed v1.54.3 via `tools/rollout-cookie-consent.py`). Per-page head GA snippets read the same key pre-GA-load — leave them. |

## Standardisation docs

Reference these BEFORE adding new patterns. Update them WHEN shipping a new pattern.

- **`standarization/MOTION_STANDARD.md` — READ BEFORE adding or changing any animation or transition.** The frequency gate (a keyboard shortcut gets NO animation, ever), the `--rz-ease-*` / `--rz-dur-*` tokens (measured: 825 duration declarations on this site and ZERO ease tokens before v3.12.2 — use them, do not fork a parallel scale), transform/opacity only, transitions rather than keyframes for anything rapidly triggered, exit along the entrance path, and a `prefers-reduced-motion` floor that is gentler rather than absent. Components: `js/rz-toast.js`, `js/rz-sheet.js` — never hand-roll another.
- **`standarization/UIUX_AUDIT_LEDGER.md` — the living UI/UX ledger.** Every row carries a status; CLOSED only with the version AND the gate that keeps it closed. Read it before claiming a visual defect is new.
- `standarization/VERSIONING_STANDARD.md` — semver scheme + bump checklist
- `standarization/RESPONSIVE_STANDARD.md` — mobile breakpoints + 8 checkpoints
- `standarization/UI_FEATURES_STANDARD.md` — share-buttons, scroll cue, navbar, hero, bento, version stamp, dark-mode coverage
- `standarization/SEO_OPTIMIZATION_STANDARD.md` — meta, canonical, OG, JSON-LD, AI search optimisation
- `standarization/AUTH_STANDARD.md` — login modal, auth widget injection
- `standarization/PDF_EXPORT_STANDARD.md` — PDF print-window templates + `<\/script>` escape rule
- **`standarization/CONTENT_LINKAGE_PLAYBOOK.md` — READ AT START & END of any content/feature task.** The "when X changes, also update Y" handoff (new article → insights feed + articles index + series page + glossary + sitemap + search-index + llms + post-drafts; new tool → tools/dc-solutions/rz-ops; every change → version+changelog+sw+gates+memory). Changelog is easter-egg-only (version stamp), never a nav item.
- **`standarization/DIAGRAM_ENGINE_STANDARD.md` — READ BEFORE drawing or editing any block diagram.** Why the engine exists (the drawing code could not ask how wide a label is), what it guarantees (per-character width budget, placement by search, orthogonal routing, labels painted last), and the two `diagram-design` §4 anti-patterns this brand deliberately overrides with reasons written down. Skin is brand; geometry is not negotiable.
- **`standarization/ACCURACY_VALIDATION.md` — READ BEFORE touching cockpit pages** (DC AI / DC Conv / datahall / chiller-plant / water-system / fire-system / fuel-system / ict / EPMS). 6 rules (one source of truth · no Math.random on basis KPIs · explicit denominator on every metric · marketing target ≠ derived value · terminology must match engineering basis · basis chip on every critical KPI) + 23 acceptance tests codified in `tools/probe-accuracy-validation.mjs`. Owner-exclusion on `#p-dash` / `updateDashKPI()` / `dcCallouts` was LIFTED 2026-05-23 — those zones are now under the same accuracy gates as the rest. Source review docs: `Documents/screenshot bms rz/dc ai/review/26-accuracy-validation-and-correction-list.md` + `.../conv/review/16-accuracy-validation-and-correction-list.md`.
- **`standarization/BMS_SHELL.md`** — shared cockpit foundation library; adoption status across 9 pages.
- **`standarization/CX_ANALYSIS_STANDARD.md`** — the Cx Analysis tab (cx-calculator.html): one source of numbers (`programPlan`), four-field status, the 3D campus palette/LOD/basis rules (PRD colours in both themes, GL read-back probe), the seven `test-cx-*` gates.
- **`standarization/TECH_SPEC_PDF.md`** — Generate Design + FAQ buttons + Tech Spec PDF build pattern (datahallAI + dc-conventional).

---

## Process discipline

> **Cross-linkage handoff:** before starting AND before shipping any content
> or feature task, walk `standarization/CONTENT_LINKAGE_PLAYBOOK.md` §1–§4.
> A green build with a stale cross-reference (e.g. insights feed missing new
> articles, search-index missing a page) is still a failure.

### Use TaskCreate for multi-step work

Track progress + show user where you are. Mark completed as soon as done.

### Don't break what's working

Make MINIMAL surgical changes for the user's literal complaint. Don't refactor surrounding code. If unclear, ASK before changing.

### Verify before claiming "fixed"

Especially for second-attempt bugs. Screenshot or hard-refresh confirmation required before reporting a UI fix done.

### Think comprehensively

Never patch piecemeal. Audit ALL related state/counters/UI before fixing user-reported symptom. Pre-flight grep for related keys saves round-trips.

### Always log user comments

Every request → memory or task tracker, even if deferred.

### Always update standardization

After any CSS/JS pattern fix or new UI lesson, update `standarization/` docs.

---

## Project memory

Persistent memory at `~/.claude/projects/-home-baguspermana7/memory/`.

Key entries that affect this project:
- `project_rz_versioning.md` — versioning regime + Plan v12-v15 patterns
- `feedback_script_tag_in_js_string.md` — never embed unescaped `</script>` in JS strings
- `feedback_dont_break_approved.md` — minimal surgical changes
- `feedback_verify_before_claim.md` — screenshot-confirmed before reporting fixed
- `feedback_think_comprehensive.md` — pre-flight grep, audit related state
- `feedback_dispatch_sonnet_for_execution.md` — Opus plans, sonnet executes
- `feedback_user_reference_assets.md` — use exact reference assets user supplies
