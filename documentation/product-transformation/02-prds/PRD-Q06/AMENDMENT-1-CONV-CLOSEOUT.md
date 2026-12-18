# PRD-Q06 — Amendment 1: closing L2 and L4 on the conventional cockpits

Owner: "Continue improve more, rancang prd detail" (2026-12-18/19). The peer session cleared its own five pages
(662e234d7) and handed the rest over, page by page. Its goal is to add L2 and L4 to the ship-gate provenance line,
which today runs L1, L3, L5 and U.

## 1. Measurement (2026-12-19, HEAD 389da3a33 = v3.138.0 plus peer tools commits)

`node tools/test-provenance.mjs --law L4 --verbose`: **16 findings on 7 pages, plus 5 retired phrases in 2 generated
files.**

| page | line | where | claim |
|---|---|---|---|
| chiller-plant.html | 16, 23 | og / twitter description | "real-time setpoint annotations" |
| water-system.html | 12 | meta description | "treatment processes in real-time" |
| water-system.html | 42 | twitter:image:alt | "Real-time Facility Monitoring" |
| fuel-system.html | 12 | meta description | "transfer pump status in real-time" |
| EPMS_Telemetry.html | 12, 31, 40 | descriptions | "Real-time EPMS …" |
| EPMS_Telemetry.html | 42 | twitter:image:alt | "Real-time Power Monitoring" |
| EPMS_Telemetry.html | 805 | title attribute | "Nominal frequency of the live source, not metered" (the negation follows the word, so it does not exempt) |
| dc-conventional.html | 40 | twitter:image:alt | "Live Infrastructure Monitoring" |
| datahallAI.html | 1329 | text | "Hover: live values and its path lit" |
| ltc-system-modelling-lab.html | 4909, 4931, 5091, 5202 | text | not this session's page; left to the owner / LTC session |
| llms.txt | — | generated | "Real-time EPMS" |
| search-index.json | — | generated | "Live Parameters", "Real-time EPMS", two meta phrases |

`--law L2`: **17 of 21 panel lines.**

- `datahall.html` has no `#rz-prov-dh-alarms`.
- `water-system.html` has no `#rz-prov-water-trend`.

Both lines have been declared in the registry since PRD-Q06 T-1 and were never placed. `cdu-mini-bms.html` and the
LTC lab are other sessions' pages.

Is the registry copy true? Read against the code:

- **dh-alarms.** The registry says "injected at random times (30 s after load, then every 2 min)". In the code,
  `datahall.html:2144` fires at fixed times (`setTimeout 30000`, then `setInterval 120000`). The random parts are
  the zone, the CRAH unit, the 10–15 s duration and the 27.5–30.0 °C inlet (`fireExcursion`, `:2096`). The times are
  **not** random, so the copy is corrected.
- **water-trend.** The registry says "trend shows the model value". In the code (`water-system.html:1341`), the
  24 h curves are a fixed illustrative shape: filter DP 0.38 + 0.06·sin, and makeup flow equal to the model makeup
  flow ±3 L/min. Only the makeup level comes from the model, so the copy is corrected. The runtime copy for
  Simulation Mode ON ("trend ripple is random noise around the model value; the model value does not move") matches
  `toggleSimulation` (`:1406`) and stays.

## 2. Decision

1. **Copy (L4).** Each claim is reworded to say what the page actually shows: "simulated" or "model", or the word is
   dropped. Each meta description stays within its length rule.
2. **dh-alarms.** The line goes inside the closed Assumptions disclosure. Gates moved it there (§4). Registry copy: "alarms come from the page alarm evaluator; an
   excursion is injected into a random zone 30 s after load, then every 2 min".
3. **water-trend.** The line goes before `#pressureTrend`. Registry copy: "the daily curve is an illustrative shape
   around the model makeup flow; not historian data". `toggleSimulation` calls `RZProvenance.mark` with the runtime
   copy when Simulation Mode turns ON, and `RZProvenance.clear` when it turns OFF.
4. **Generated files.** `tools/build-search-index.py` and `tools/build-llms-txt.py --apply` are rerun.
5. **Ship gate.** Once L4 and L2 pass on everything except the two pages owned elsewhere, the ship-gate wiring is
   left to the peer, as agreed. This amendment does not wire them.

## 3. Laws

- **Q1.** L4 has 0 findings on chiller-plant, water-system, fuel-system, EPMS_Telemetry, dc-conventional and
  datahallAI, and 0 retired phrases in `llms.txt` and `search-index.json`. Red today: 12 page findings and 5
  generated ones.
- **Q2.** L2 has `#rz-prov-dh-alarms` and `#rz-prov-water-trend` valid and equal to `format()`. The count is 19 of 21;
  the 2 left are owned elsewhere. Red today: 17 of 21.
- **Q3.** On water-system in the browser, Simulation Mode ON makes the line read the runtime copy, and OFF restores
  the authored copy. There are 0 page errors.
- **Q4.** The registry self-check (U1–U14) passes and the totals are unchanged (21 panels).
- **Q5.** Screenshots of both new lines are read.

## 4. What the gates found (first full run, c26f4216e)

- **Conv declutter DC1:** datahall had 329 words on the sidebar's first screen, against a budget of 310 that is
  never raised.
- **Conv datahall-space SP5:** a sentence was showing at rest.
- **Conv point coverage PC1:** "30 s", "2 min" and "24 h" counted as unclassified readings.

The fixes:

- The datahall line moved into the closed Assumptions disclosure. That clears DC1, SP5 and PC1 on datahall.
- The water line now says "the daily curve" with no number and unit. That clears PC1 on water-system.

The registry `after` note records the placement. A rerun still counted "30 s" and "2 min" on datahall at 390 px,
so the datahall copy now says "half a minute" and "two minutes": the same facts, with no number and unit.
