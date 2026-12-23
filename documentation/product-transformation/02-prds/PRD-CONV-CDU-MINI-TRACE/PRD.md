# PRD-CONV-CDU-MINI-TRACE — every number on the CDU mini-BMS says where it comes from; every tag opens

Audit row **D4** (CONV_TOTAL_AUDIT_2026-11-16, HIGH), package D-3 of CONV_EXECUTION_PLAN_2026-11-16. Phase A.

## 1. Problem (measured on a55c52e1a, `tools/test-conv-depth.mjs --page=cdu-mini-bms.html`)

| measure | value |
|---|---|
| numerals | 90: hooked 0, declared 0, bare 90 |
| tagged SVG items | 13, cursor pointer on 0, open on click 0 (R1–R7 minus the CDU slot, HV-01, TCV-01, HV-02, MV-01, PSV-01, HV-03) |
| tooltips on labels | 3/37 |

The 90 "numerals" are of three kinds:

- **Identifiers the probe counts as quantities.** These are 33 rack/CDU labels in the layout schematic (`sch-sub`: R1…R7, CDU, SC), 12 tile tags (`FT-01`, `TT-01` …) and the tag in the trend title. Also counted: the CDU type buttons ("L2L · End-of-Row") and the speed buttons (0.5× … 4×). None of these is a measurement.
- **Control state.** The drawing zoom level (`.zlvl`, "100%").
- **Real values, about 33.** These are the 11 tile values, 9 normal-band texts, 9 P&ID live labels, the rated capacity chip and the type text.

The page has no engine. Every value comes from the page's own scenario simulation: the per-type design values in `TYPES` (setpoints from the control registry through `RZControlPoints.value`), plus a scenario offset (`SCEN`) and a bounded noise. The normal bands are the registry limits (`data/conv-limits.curated.json`, 7 `cdu-mini-bms.*` points). The page says this once, in a footnote. No single value says it.

## 2. Decisions

- **D1.** No engine is invented. A simulated value is declared as simulated: `data-rz-sim` plus `data-rz-authored-basis` naming its formula (for example "Simulated: TYPES[type].flow + scenario offset + noise"), and a visible SIM mark on the tile value (the same mark as the chiller loop dialog). The P&ID live labels sit inside the drawing, whose header already reads SIMULATION. They carry the same attributes, and their device card (D3) shows the SIM mark.
- **D2.** A normal-band text names its source: the registry limit id when the tile has one, the authored band otherwise. The rated-capacity chip names the TYPES table as a rating, not a reading.
- **D3.** Every tagged item opens. A tagged instrument already opens its trend drawer. Racks, valves, the pumps and the tank now open the same drawer in **device mode**: the tag, what it is, and what the simulation models for it. Where a point is linked, the card shows that value with its SIM mark and an "Open trend" button. Otherwise it says "not modelled" in words. No value is invented for a device the model does not carry (valve position, relief set pressure, rack heat).
- **D4.** The probe stops counting identifiers and controls as quantities. Excluded: text matching the tag grammar (`R1`, `FT-01`, `TT-01Σ`, `HV-03`, `P-01A`, `T-01 EXP`), text inside an HTML `<button>`, and elements marked `data-rz-control`. This metric is report-only on every page (no threshold reads it), so no ratchet moves. The before/after counts for all nine pages are recorded in §5.

## 3. Laws (each with its proof command)

| law | check | proof |
|---|---|---|
| L1 | cdu-mini numerals: bare 0, declared + hooked = all | `node tools/test-cdu-mini-trace.mjs` C1 |
| L2 | every tile value carries `data-rz-sim` with a visible SIM mark (computed `::before` content), and its basis text names its formula | C2 |
| L3 | every normal-band text carries a basis; a tile with a registry limit names that id, and the id exists in `data/conv-parameters.json` `limits` | C3 |
| L4 | every tagged SVG item on the page opens a dialog (probe M: opened 100 %); device cards print no number that is not a linked simulated point | C4 + `test-conv-depth.mjs --page=cdu-mini-bms.html` |
| L5 | keyboard: Enter on a focused device opens its card, Escape closes it and returns focus | C5 |
| L6 | 0 page errors at 390 and 1440, dark and light; existing CDU gates still pass | C6 + `test-conv-cdu-*` lines of the ship gate |

Red first: C1–C5 must fail on a55c52e1a.

## 4. Out of scope (Phase B)

- A six-tab inspector for cdu-mini, so the page can enter STRICT in `tools/conv-depth-thresholds.json`.
- Tooltips on labels (row D8, package D-5).

## 5. Probe identifier rule: before / after (v3.146.5)

Measured with `tools/test-conv-depth.mjs` at 1440, dark. Numerals / hooked / declared / bare:

| page | before (a55c52e1a) | after |
|---|---|---|
| dc-conventional | 39 / 32 / 0 / 7 | 38 / 31 / 0 / 7 |
| datahall | 174 / 6 / 162 / 6 | 172 / 6 / 160 / 6 |
| chiller-plant | 249 / 8 / 197 / 44 | 183 / 8 / 139 / 36 |
| water-system | 80 / 16 / 43 / 21 | 57 / 16 / 22 / 19 |
| fire-system | 68 / 4 / 45 / 19 | 46 / 4 / 27 / 15 |
| fuel-system | 171 / 2 / 130 / 39 | 112 / 2 / 89 / 21 |
| ict | 82 / 4 / 70 / 8 | 74 / 4 / 63 / 7 |
| EPMS_Telemetry | 177 / 17 / 157 / 3 | 138 / 17 / 118 / 3 |
| cdu-mini-bms | 90 / 0 / 0 / 90 | 29 / 0 / 29 / 0 |

Tags opened on cdu-mini: 0 / 13, then 13 / 13. The rule removed identifiers only; no page's hooked count fell by more
than one (dc-conventional 32 → 31: one hooked text now falls under an exclusion: an identifier, a button or a control). cdu-mini enters `tools/conv-depth-thresholds.json`
with `openedPct 100`, `bareMax 0`.

Found while proving (fixed in the same release): the drawing pan captured the pointer on pointerdown, so no tap reached
a symbol at 390 px (C7 keeps the pan), and the trend drawer sat under the site bar, hiding its title and close button
(C8).
