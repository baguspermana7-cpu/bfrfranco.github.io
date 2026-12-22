# PRD-CONV-DAY-TANK: one day-tank basis for every page

Source row **E-L4** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:61`): "Day-tank capacity differs
between pages". Re-proven 2026-12-22 on 468077b74.

## 1. Measurement

| where | what it printed |
|---|---|
| `fuel-system.html` `DT_CAP_HR = 4` | each set's day tank = 4 h × 3,000 kW × 0.356 L/kWh = 4,277 L (page literal) |
| `dc-conventional.html` Tech Spec §7 worked example | "2,000 L (typical day tank) ÷ 15,503 L/hr = 0.1 hr per refill": one tank divided by the whole campus burn |
| Tech Spec §2 | "Fuel level (day-tank) 85 %" from `fuel.level_pct`, which is the bulk-tank level |

## 2. Decisions

1. The engine (2.15.0) carries `fuel.day_tank_hr = 4` (ASSUMED design selection; no tank schedule supplied) and
   `fuel.day_tank_l_per_set = day_tank_hr × genset_unit_kw × specific_consumption_l_per_kwh` (DERIVED, 4,276.6 L).
   Both are registry rows with a formula expression.
2. The fuel cockpit reads `DT_CAP_HR` from the engine. Its basis line is a keyboard-reachable basis hook.
3. The Tech Spec worked example becomes "Day tank per generator set": 4 h × 3,000 kW × 0.356 L/kWh = 4,277 L. The §2
   row is relabelled "Fuel level (bulk tank)".

## 3. Laws (`tools/test-conv-day-tank.mjs`)

- **DT1** static: no typed day-tank hours on the fuel page; no typed day-tank litres or campus-burn division in the
  Tech Spec; the bulk level is never called a day-tank level.
- **DT2** `day_tank_l_per_set` = hours × set rating × specific consumption.
- **DT3** browser: the fuel cockpit basis line and the Tech Spec worked example print the same litres as the engine.
  0 page errors.

## 4. Executed (v3.142.1)

Red on the pre-change files: 4 findings (DT1 ×3, DT2). Green: `PASS conv day tank — DT1-DT2 + DT3 browser: 4 h x 3000
kW x 0.356384 L/kWh = 4,277 L per set on every page`. Also green: `test-conv-fuel-truth`, `test-conv-fire-fuel-operator`,
`test-conv-parameter-registry` (R8: both new ids rendered), `test-conv-formula` (185 formulas), `test-conv-basis-drawer`,
the probe 82/82.

Found while proving: `environment.avg_temp_c`, made DERIVED by PRD-CONV-INLET-PLANE, had no formula expression;
`test-conv-formula` named it. It now evaluates `cooling.rack_inlet_target_c`. The `crah_installed` expression still read
`crah_required + 1`; it now reads `ceil(hall.it_design_kw / crah_unit_sensible_kw) + 1`.
