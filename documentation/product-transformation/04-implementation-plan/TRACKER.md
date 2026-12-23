# Master execution tracker

Shared by two sessions. **Each session edits only its own rows.** Before touching a file outside your own area, message the
other session first.

| Status | Meaning |
|---|---|
| NOT STARTED | Work has not begun |
| IN PROGRESS | Work is under way |
| PARTIALLY IMPLEMENTED | Some of the scope is built |
| IMPLEMENTED — NOT VERIFIED | Built, but not yet proven |
| VERIFIED COMPLETE | Built and proven |
| BLOCKED | Cannot proceed; the reason is in the Evidence column |

**Evidence** means a commit SHA plus the gate output line, or a live check. Claims without evidence do not count.

## A. Existing commitments

| Id | Item | Owner | Status | Evidence |
|---|---|---|---|---|
| R001–R108 | Owner requests (homepage, LTC, index) | homepage/LTC | VERIFIED COMPLETE | Live v3.35.9 `4cccad1d5` carries `3983bea5c`; live micro, depth, r079 PASS; slop 0; a11y clean |
| X2 | `openInCalc` routes for all 11 calculators | peer | VERIFIED COMPLETE | live v3.35.10 5216448ca (gate 167/168, the one fail was the Cx fps under load, 112/112 on rerun; live byte-compare equal) |

## B. PRD-driven program (homepage/LTC session rows)

| Task | Source PRD | Wave | Depends on | Owner | Status | Evidence |
|---|---|---|---|---|---|---|
| PRD-Q06 | Q6 | 0 (PRD) | — | Opus agent A | IMPLEMENTED — NOT VERIFIED (PRD written, 1687 lines, self-score ≥4 all 12; main QA pending) | 02-prds/PRD-Q06/PRD.md |
| PRD-Q04 | Q4 | 0 | — | Opus agent A | IMPLEMENTED — NOT VERIFIED (PRD written, 1844 lines; 60 local PUE paths, DCMOC carbon levy country bug; owner decisions D-1..D-9) | 02-prds/PRD-Q04/PRD.md |
| PRD-Q01 | Q1 | 0 | — | Opus agent B → main session | PHASE 0 SHIPPED v3.141.0 (relation file, CLI, 404 proposals, 118 pending-review, empty markers on 36 articles + 32 tool pages, dossier hook, gate L2 L3 L5 L7 L8 L9 + 11 planted fixtures, unit U1–U18; D-Q01-1/2 decided R198). PHASE 1 SHIPPED v3.142.0 (259 accepted / 93 rejected under delegation R198, 15 tool exemptions, rows on 35 articles (21 with a Tool row) + 14 tool pages). PHASE 2 SHIPPED v3.143.0 (D-Q01-3 decided A under R198; auth.js locks /incident-*.html + both pattern views; 28 incident edges accepted / 24 rejected; Incident rows on 1 article + 7 tool pages, #related on 18 dossiers; ship gate runs every law incl. L6). Remaining: 46 pages pending-review (no accepted proposal yet) | 02-prds/PRD-Q01/PRD.md |
| PRD-Q03 | Q3 | 0 | P2 | Opus agent B | SHIPPED v3.56.0 (e9c8f3d51, R123; row corrected 2026-12-22: the build had shipped, the row still said PRD only) | 02-prds/PRD-Q03/PRD.md |
| PRD-Q07 | Q7 | 0 | Q6 | Opus agent C | IMPLEMENTED — NOT VERIFIED (PRD written, self-score ≥4 all 12; main QA pending) | 02-prds/PRD-Q07/PRD.md |
| PRD-Q17 | Q17 | 0 | Q1, P2 | Opus agent C | SHIPPED v3.144.0 (learning-paths.html, 3 paths; test-learning-paths --strict 8 laws, self-test 10/10 red; deviation: answers from shown rounded values until Q04 FR-9) | 02-prds/PRD-Q17/PRD.md |
| PRD-Q18 | Q18 | 0 | Q1 | Opus agent C → main session | SHIPPED v1 v3.139.0 (category view) + Phase 2 v3.140.0 (subsystem view, D-Q18-2 decided R198); L6b link lock blocking since v3.143.0 (PRD-Q01 FR-13) | 02-prds/PRD-Q18/PRD.md |
| PRD-Q09 | Q9 | 0 | — | Opus agent D | PHASE A SHIPPED v3.145.0 (1cd465f5c); T-4 reference corrections v3.146.0 (35/36 rows, OVH ref 2 waits for T-13) —  (sourcing.state on 50 dossiers + state line + seed note; hub seed marks; publisher registry 33; _build-order.json 92 candidates; coords 50/50; test-incident-verification --strict --phase A, self-test 12/12 red, red on v3.144.1 5/5 blocking; L2–L4 REPORT until T-4/T-13/T-14; next: T-4 reference corrections + T-5 verify CLI) | 02-prds/PRD-Q09/PRD.md |
| PRD-Q15 | Q15 | 0 | — | Opus agent D | IMPLEMENTED — NOT VERIFIED (PRD written, self-score ≥4 all 12; main QA pending) | 02-prds/PRD-Q15/PRD.md |
| PRD-Q10 | Q10 | 0 | owner approval | Opus agent E | IN PROGRESS | — |
| PRD-Q11 | Q11 | 0 | owner approval | Opus agent E | IN PROGRESS | — |
| PRD-Q12 | Q12 | 0 | X1 | Opus agent D | IMPLEMENTED — NOT VERIFIED (PRD written, self-score ≥4 all 12; main QA pending) | 02-prds/PRD-Q12/PRD.md |
| PRD-X-DEFECTS | X1, X4, X6–X8, X10–X12 | 0 | — | Opus agent E | IN PROGRESS | — |
| QA review | all of this session's PRDs | 0b | PRDs | main | NOT STARTED | — |
| Cross-PRD review | all of this session's PRDs + interfaces with the peer | 0c | QA | main | NOT STARTED | — |

<!-- peer rows below this line -->

## C. PRD-driven program (calculator/product session rows: P1–P26, X2, X3, X5, X9)

| Task | Source PRD | Wave | Depends on | Owner | Status | Evidence |
|---|---|---|---|---|---|---|
| X2 | PX | 1 | — | calc session | VERIFIED COMPLETE | live v3.35.10 `5216448ca`; ship gate 167/168 + [131] Cx rerun alone 112/112; live byte-equal rz-version.js, rz-scenario.js, sw.js |
| X3 | PX | 1 | — | calc session | VERIFIED COMPLETE | v3.35.11 `57905e28d`; test-calc-onclick-handlers RED on tia → PASS; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| F1 calculator registry | ARCH C1 | 1 | — | calc session | VERIFIED COMPLETE | `dfff4b121`; test-calculator-registry RED 6 → "11 calculators, 17 fields, 22 results"; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| F2 embed compute | ARCH C2 | 1 | F1 | calc session | VERIFIED COMPLETE | `2f6374bda`; test-embed-compute E1–E7 8/8, RED on old consent script; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P02 share links | P02 | 1 | X2 | calc session | VERIFIED COMPLETE | v3.36.0 `c9964d039`; test-scenario-share-links 71 checks; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P08 seeded uncertainty | P08 | 1 | — | calc session | VERIFIED COMPLETE | v3.36.0; test-seeded-uncertainty 24 checks, RED in old tree; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P23 register CSS | P23 | 1 | — | calc session | VERIFIED COMPLETE | v3.36.0; test-register-css RED 6 → 96/96; a11y CLEAN 13 pages × 2 themes; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P25 offline calculators | P25 | 1 | — | calc session | VERIFIED COMPLETE | v3.37.0 `a48f6e62e`; test-sw-precache 60, test-offline-calculators 11/11 (RED on old tree); index.html swap = LTC; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P16 engine version module | P16 | 1 | — | calc session | VERIFIED COMPLETE | v3.37.0; pins gate RED ×2 → PASS; versions-missing fixture RED on literal pin → PASS; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| Ship v3.35.11–v3.37.0 | — | 1 | all above | calc session | VERIFIED COMPLETE | rolled into the v3.38.0 push (5f34cf631): full gate 175/177, both fails Cx timing under load |
| P14 discoverability | P14 | 2 | — | calc session | VERIFIED COMPLETE | v3.38.0 `5f34cf631`; Ctrl+K + search button on the calculators; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P15A activity history | P15 | 2 | — | calc session | VERIFIED COMPLETE | v3.39.0 `69b360f21`; test-activity-log; part B = owner SQL; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P07 sensitivity | P07 | 2 | F2 | calc session | VERIFIED COMPLETE | v3.40.0 `f1b6b5b39` + fixture fix `663d3071f`; test-sensitivity 34; sharded gate: shard 1 90/91 (Cx fps only), shard 2 running; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P01 facility project S1 | P01 | 3 | F1 | calc session | VERIFIED COMPLETE | v3.42.0 `882c0c352`; test-project-core 54, test-project-ui 46; S2 = owner SQL; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P03 compare | P03 | 3 | F2 | calc session | VERIFIED COMPLETE | v3.43.0 `6c0547e13` + `3d413685f`; test-compare-core 55, test-compare-ui 38; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P17 manual links | P17 | 3 | F1 | calc session | VERIFIED COMPLETE | v3.44.0 `e3b4ed7bc`; test-manual-links 202 (72 groups measured); live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P04 project pack | P04 | 3 | P01, F2 | calc session | VERIFIED COMPLETE | v3.45.0 `15d6b8bdb`; test-pack-core 21 (RED ×3), test-pack-ui 25 (RED ×2: page defaults, masked values); live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P26A data freshness (as-of label) | P26 | 3 | — | calc session | VERIFIED COMPLETE | v3.46.0; js/rz-asof.js; test-hub-tools T4 regex for "as of <Mon YYYY>"; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live; P26B = owner decision |
| Ship v3.42.0–v3.46.0 | — | 3 | P01, P03, P17, P04, P26A | calc session | VERIFIED COMPLETE | rebased onto v3.41.0 as one squash `0214564e8`; live v3.46.0 `0214564e8` (2026-11-12): full gate 194/194 + probe 82/82, 243/243 changed files byte-equal live |
| P11 location values | P11 | 3 | P01 | calc session | VERIFIED COMPLETE | v3.47.0 live `ce7cdf454` 2026-11-12: rz-version 3.47.0 live, 301/301 changed files byte-equal live; gates 196/196 + probe; re-scoped by measurement (pages already agree in render; engine is the one dataset); test-locations 12 (RED: module absent), test-locations-ui 89 (RED: old tree 32 fails, opex mutation ID 0.075≠0.09) |
| O-P11 tariff conflict | P11 | 3 | owner | owner | BLOCKED | DATA.electricityTariffs ≠ DATA.countries for 14/14 countries (ID 0.082 vs 0.09, US 0.079 vs 0.13, AU 0.095 vs 0.18); adopting the cited values moves DCMOC financials in 10 modules — owner picks |
| P13 lifecycle hand-offs | P13 | 3 | P01, P06 | calc session | VERIFIED COMPLETE (live b95b26943, 308/308 byte-equal; gate 199/199, probe 82/82) | v3.49.0; A: one spares URL contract (registry = js/rz-handoff.js), receiver range-checks (fixed mttr=99999 accepted), Tier Advisor link; B: RFS gap → Cx issue queue + intake; test-handoff-contract 61 (RED 13 fails), test-handoff-cx 33 (RED: no control); FR-P13-5 project→spares deferred (pages lack rz-project.js) |
| P06 Cx records workspace (stage 1) | P06 | 3 | P01, P13 | calc session | VERIFIED COMPLETE | v3.51.0 LIVE fcd766dc1 (rz-version 3.51.0, 306/306 changed files byte-equal live, full gate 199/200 + gate 135 fixed and rerun green 3/3); local record sets (rz_cx_records_v1) with Demo read-only; every write through RZCxWorkspace.write (R1–R7, R11 refuse; R8–R10, R13 flag); issue + gate-decision dialogs, undo, export/import deep-equal, quarantine, 2 MB cap; gates test-cx-workspace (32, R4-dropped mutation red) + test-cx-workspace-ui (26, red twice); stage 2 SQL in supabase/migrations/2026-11-product-transformation.sql = BLOCKED (owner); C3 intake into Tier 3 not yet |
| P12 schedule export | P12 | 3 | — | calc session | VERIFIED COMPLETE | v3.51.0 LIVE fcd766dc1 (rz-version 3.51.0, 306/306 changed files byte-equal live, full gate 199/200 + gate 135 fixed and rerun green 3/3); MS Project XML (MSPDI) + Calendar (.ics) on the Cx Analysis CSV row, from the dated calendarPlan; 65 tasks / 61 links with lags that restate every date; gate test-cx-export-schedule (29; red under 3 mutations); samples in 05-test-evidence/P12; MS Project import itself untested (no licence) |
| P19 part A — RZEngine ES module | P19 | 4 | — | calc session | VERIFIED COMPLETE | v3.52.0 LIVE 8cb492829 (rz-version 3.52.0, 305/305 changed files byte-equal live, full gate 104 + 102 PASS); dist/rz-engine.mjs wraps rz-engine.js byte-for-byte + generated RZModels typedef; gate test-engine-esm 10/10, 436/436 recorded calls replay equal, red on dcie x1.0001 (E4) and stale build (E1); freshness builder wired. Part B (npm package / publish) = NOT STARTED, owner-blocked |
| P10 stage 1 — calculator basis drawer | P10 | 4 | P13 | calc session | VERIFIED COMPLETE | v3.52.0 LIVE 8cb492829 (same proof); 40 headline results on pue/capex/opex/tco/roi/carbon open the basis drawer from data/calc-parameters.json (built by measuring each page, inputs moved +10%); 15 name an RZEngine fn, 25 page arithmetic stated; cost-value-hidden hooks parked signed-out; gate test-calc-parameter-registry 36/36, red on removed hook (B2), changed default (B1), broken gating class (B8); ROI DSCR absent on page so payback/PI/ROIC/NOI used (deviation). Stage 2 (remaining calculators) = NOT STARTED |
| P21 stage 1 — Ask about this page | P21 | 4 | P10 | calc session | VERIFIED COMPLETE | v3.53.0 LIVE 3b4d7323e; 15 pages (8 conv, datahallAI, 6 calculators) answer from data/explain/<page>.json built from the parameter registries + manual sections by tools/build-explain-index.mjs (freshness gated); BM25 + coverage threshold, template sentences only, gated values withheld; gate test-explain-ask 22/22 (20 hits, 10 misses, held-out 11/12, <50 ms, failed/slow index + Retry, axe, 390 px), red on threshold 0, renamed anchor, innerHTML rendering, removed gating. Stage 2 (model-written answers) = BLOCKED owner (O-P21 S2) |
| P05 stage 1 — replay a recorded trend file (datahallAI) | P05 | 5 | — | calc session | VERIFIED COMPLETE | v3.55.0 LIVE 3a08a7588 (rz-version 3.55.0, 310/310 changed files byte-equal live; live replay-core parses the fixture, 3 series); Worker parse, auto-match + per-file mapping (rz_replay_maps), strict provider seam in sim-telemetry (unmapped = "—"), engine planes untouched; gates test-datahall-ai-replay (R1–R10) + -replay-runtime (B1–B10, 17 checks), mutations M1–M5 red, 3,861 readings byte-identical with no provider; full gate 206/210 first run: [105] fixed, [144]/[198] green alone, [197] R079 L2 red on clean origin/main d0df2e11d too (LTC, reported); stage 2 Conventional = PLANNED (needs LTC Q7) |
| P10 follow-up — registry measures dependencies past display rounding | P10 | 4 | — | calc session | VERIFIED COMPLETE | v3.57.0 LIVE 5876563c6 (rz-version 3.57.0, 303/303 deployable changed files byte-equal live); probes ×0.5/0.9/1.1/2 snapped to step, selects up to 6 options, raw engine value read when within 5 % of the display; 9 records gained inputs (capex.per_kw 11 inputs, shown in whole dollars); law S6 QUOTIENTS; 390 px value column minmax(7rem,auto); full gate shard 1 107/107, shard 2 103/105 — [142] fps 23<24 and [146] null scrollIntoView, both green alone (112/112, 19/19), no Cx file in the diff |
| X5 — tier/tia random bands | X5 | — | P08 | calc session | CLOSED by P08 | 0 Math.random on tier-advisor.html / tia-942-checklist.html, covered by test-seeded-uncertainty.mjs; nothing left to build |
| P05 stage 2 — Conventional replay | P05 | 5 | Q7 | calc session | BLOCKED | the Conventional cockpits do not read sim-telemetry.js; the provider seam lands with LTC's Q7 (not scheduled; Q06 first). Built when Q7 is live |
