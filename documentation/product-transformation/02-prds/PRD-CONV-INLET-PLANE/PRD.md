# PRD-CONV-INLET-PLANE: the white-space temperature is the rack inlet the thermal chain already derives

Source row **E-H4** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:44`). Drafted 2026-12-22 on
origin/main 468077b74 (v3.140.0).

## 1. Measurement (468077b74)

The audit row asked to "re-check the caption". Reading the code shows three meanings for one number:

| where | what it says `environment.avg_temp_c` is | value |
|---|---|---|
| `js/conv-engine.js:602-604` | "conventional cold-aisle setpoint band", AUTHORED from a dashboard review | 22.4 °C |
| `js/conv-engine.js:110-140` (thermal chain) | the engine's own cold-aisle air: CRAH supply = rack inlet target − 0 K mixing (containment) | **25.4 °C** (`cooling.rack_inlet_target_c`, ADOPTED) |
| `chiller-plant.html:2197` | "a site annual average", i.e. an ambient | — |
| `data/conv-limits.curated.json:83-87` | "white-space average air temperature", nominal 22.4 | 22.4 °C |
| `manual/dc-conventional.html:358` | "cold-aisle average temperature" | 22.4 °C |

With 0 K supply-side mixing, the cold aisle IS the rack inlet plane. A 22.4 °C cold aisle and a 25.4 °C rack
inlet cannot both hold: the dashboard prints 22.4 in the KPI, the callout and the right panel, while datahall
and the plant run on 25.4. Since v3.139.1 the ASHRAE A1 envelope class is computed from this number. ASHRAE
defines the envelope **at the IT equipment inlet**, so the class was taken 3 K cold.

## 2. Decisions

1. `environment.avg_temp_c` becomes DERIVED: the white-space cold-aisle (rack inlet) air temperature =
   `cooling.rack_inlet_target_c` = 25.4 °C. The id stays, because 16 files read it. Label: "Cold-aisle (rack inlet)
   temperature". The authored 22.4 and its source comment go.
2. `environment.avg_rh_pct` stays 48 % (ASSUMED, hall RH). At 25.4 °C the dew point is 13.6 °C: A1 recommended.
3. Engine 2.14.0 → 2.15.0. The token changes on the 8 conv pages.
4. Text:
   - `chiller-plant.html` stops calling it a site annual average. The ambient slider stays an operator input.
   - The limits nominal becomes 25.4, and the band is unchanged (ASHRAE 18–27 / 15–32).
   - The manual row gives 25.4 and the derivation.
   - The probe expectations move from 22.4 to 25.4.
5. `test-conv-env-envelope` EV5 plants RH 57, allowable at 25.4 °C (dew point 16.3), instead of RH 70. EV2's fixed
   cases stay.

## 3. Laws (red first, `tools/test-conv-inlet-plane.mjs`)

- **IP1** the engine `environment.avg_temp_c` equals `cooling.rack_inlet_target_c`, and equals the CRAH supply
  air plus the supply-path mixing. Perturbing the rack inlet target to 24.0 in the model moves `avg_temp_c`
  to 24.0. The registry marks it DERIVED with dep `cooling.rack_inlet_target_c`.
- **IP2** static: no conv page or manual calls `avg_temp_c` a site annual average or an ambient. The limits
  nominal equals the engine value.
- **IP3** browser: `dc-conventional.html` shows 25.4 °C on `kpiTemp`, `cTemp` and `sTempAvg`. `datahall.html`'s
  design rack inlet equals the same number. The dew point row prints the Magnus value at (25.4, 48) to one decimal
  (13.6 °C). 0 page errors.

## 4. Executed

v3.142.1, engine 2.15.0. `coldAisleC(m)` = CRAH supply + supply-path mixing. `environment.avg_temp_c` reads 25.4 °C
and the dew point 13.6 °C (recommended). The KPI caption reads "°C inlet". The point labels read "Cold-aisle
(rack inlet) temperature". The limits nominal is 25.4. `chiller-plant.html` names the plane. The manual rows,
the probe (82/82) and EV5 (RH 57) follow.

- Red on 468077b74: 7 findings (IP1 ×4, IP2 chiller-plant annual average, IP3 datahall 25.4 vs 22.4).
- Green: `PASS conv inlet plane — IP1-IP2 + IP3 browser`. The ship-gate line sits after the envelope gate.
