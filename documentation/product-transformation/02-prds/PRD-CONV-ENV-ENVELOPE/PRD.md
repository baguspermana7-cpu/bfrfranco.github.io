# PRD-CONV-ENV-ENVELOPE: the hall air is classed against the ASHRAE A1 envelope it names

Source row **C-A13** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:85`). Drafted and executed
2026-12-21 as v3.139.1.

## 1. Measurement (origin/main 5a4ec111a)

| where | what it says | why it is wrong |
|---|---|---|
| `dc-conventional.html:1591-1595` (alarm summary counter) | "ASHRAE A1 recommended 18-27 C, 20-80% RH"; RH outside 20–80 % → warn; temperature crit only above 32 °C | 20–80 % RH is the **old allowable** band (2008/2011 editions), not "recommended". The recommended envelope bounds moisture by **dew point** (−9 to 15 °C) and 60 % RH; the A1 allowable floor is 15 °C, so a 14 °C hall counted only a warning. |
| `dc-conventional.html:1220-1221` callout | "RH (outdoor)" bound to `environment.avg_rh_pct` | that key is the hall average (the engine comment, the KPI, the right panel and the manual all call it hall RH). An outdoor RH is a different quantity. |
| `js/conv-engine.js:587`, `manual/dc-conventional.html:359` | "ASHRAE recommended 40-60% band midpoint" | ASHRAE replaced the 40–60 % RH band with dew-point limits in 2008. The page's own design sheet (`dc-conventional.html:2191`) and the TIA-942 checklist already print the dew-point form. |
| engine | no dew point published | the classification above cannot be made without it; each page would compute its own. |

Re-proved rows that are **closed** (not part of this PRD):

- E-C1 / E-C2 EPMS "2.5 MW" genset and "3150 kVA" transformer literals are gone from `EPMS_Telemetry.html`.
- E-C1's "180 L/min transfer pump vs ~258 L/min burn": the 258 is the **site** burn. P-101 serves one hall
  (`fuel-system.html` `state.halls[code].pump`). Per hall: 7 running sets × 3,000 kW × 0.356 L/kWh = 124.7 L/min at
  rating, so 180 L/min is 1.44× the rated draw of the running sets. Not a defect.

## 2. Envelope (source)

ASHRAE TC 9.9, *Thermal Guidelines for Data Processing Environments*, 5th ed. (2021), Class A1:

| envelope | dry bulb | moisture |
|---|---|---|
| recommended | 18–27 °C | dew point −9 to 15 °C and ≤ 60 % RH |
| allowable A1 | 15–32 °C | dew point −12 °C and 8 % RH, up to dew point 17 °C and 80 % RH |

Dew point by the Magnus form (Alduchov & Eskridge 1996): γ = ln(RH/100) + aT/(b+T), Td = bγ/(a−γ), a = 17.625,
b = 243.04 °C. Nominal 22.4 °C / 48 % → Td 10.9 °C, inside recommended.

## 3. Decisions

1. The engine publishes `environment.avg_dew_point_c` (derived) and `environment.envelope_class`
   ∈ {`recommended`, `allowable`, `outside`} (derived). The envelope limits sit in the engine model with the source.
2. The alarm summary counts `allowable` as a warning and `outside` as critical. It reads `envelope_class`; no page
   carries its own RH/temperature band.
3. The callout says "RH (hall)". The engine comment and the manual drop the 40–60 % claim and give the dew point.
4. Engine 2.13.0 → 2.14.0 (new outputs). The token is updated on the 8 conv pages.
5. Out of scope, recorded: `datahallAI.html:15607` prints the 2011 recommended dew point (5.5–15 °C); the DC AI
   pages belong to another tranche.

## 4. Laws (red first, `tools/test-conv-env-envelope.mjs`)

- **EV1** engine `avg_dew_point_c` = Magnus(avg_temp_c, avg_rh_pct) within 0.05 K; the registry lists it with
  deps `environment.avg_temp_c` + `environment.avg_rh_pct`.
- **EV2** `envelope_class` = `recommended` at nominal. Perturbations: RH 70 → `allowable`; RH 85 → `outside`;
  T 30 / RH 40 → `allowable` (T 30 / RH 48, dew point 17.8 °C → `outside`); T 14 → `outside`; T 27 / RH 60 (dew point 18.6 °C) → `outside`.
- **EV3** static: the dc-conventional alarm summary reads `envelope_class`; no `rh > 80 || rh < 20` band and no
  "20-80" RH next to "recommended" remains in a conv page.
- **EV4** static: no conv page labels `environment.avg_rh_pct` "outdoor"; neither the engine nor a conv manual calls
  40–60 % RH the ASHRAE recommended band.
- **EV5** browser (`--browser`): the engine is served with RH 70 → the alarm summary's warning count is the nominal
  count + 1; with RH 85 the critical count is nominal + 1; the RH callout reads "RH (hall)"; 0 page errors.

## 5. Executed

v3.139.1. Engine 2.14.0 publishes `avg_dew_point_c` 10.9 °C (Magnus 10.8525 °C, published to 0.1 K: a
two-decimal 10.85 printed with `toFixed(1)` reads 10.8, a double rounding) and `envelope_class` `recommended`. The
`envelope_a1` block holds the source. `dc-conventional.html` `paintAlarmStrip` counts the class. The callout reads
"RH (hall)". The engine comment, the registry method and `manual/dc-conventional.html` give the dew point instead of
the 40–60 % band. The token is 2.14.0 on the 8 pages.

- Red on 5a4ec111a: 18 static findings, plus 3 browser findings. RH 70 gave warn 0 → 0, RH 85 gave crit 0 → 0,
  and the label read "RH (outdoor)".
- The new Environment row first raised `dc-conventional` in the editorial render ratchet (277 → 278, one more
  10 px `span.stat-value`). The stats-title gap moves 6 → 8 px (on the 4 px grid; 16 values fewer): 262, ratchet
  tightened. 11 px values were rejected after the screenshot showed three right-panel values wrapping.
- Green: `PASS conv env envelope — EV1-EV4 + EV5 browser`. Ship-gate line after the chiller flow + COP gate; full
  Conventional release set.
