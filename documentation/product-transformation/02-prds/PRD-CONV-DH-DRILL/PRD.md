# PRD-CONV-DH-DRILL: a data hall excursion happens when the operator runs a drill, not on a die roll

Source rows **C-A4** and **C-A5** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:76-77`). Drafted
2026-12-21 on origin/main 54152e460 (v3.139.1).

## 1. Measurement (54152e460)

| where | what it does | why it is wrong |
|---|---|---|
| `datahall.html:2145` | `setTimeout(fireExcursion, 30000)`, then `setInterval(fireExcursion, 120000)` | Every visitor's page raises a thermal alarm by itself, 30 s after load and then every 2 min. The alarm count, the hottest-inlet KPI and the banner change with no input and no engine cause. |
| `datahall.html:2095-2102` | `dhRand` (`Math.random`) picks the row, a CRAH, the duration 10–15 s and the inlet 27.5–30 °C | `ACCURACY_VALIDATION.md` Rule 2 and its state clause: an alarm or state is never a die roll. Two visitors see different alarms; a reload changes them. |
| same | the "affected" CRAH is drawn at random from all installed units | No model links a CRAH to a row on this page. The banner names a cause that nothing computed. |
| `datahall.html:346-347` | `.excursion-banner.on` runs `eb-flash` (0.6 s, infinite) | Owner rule: no decorative motion. State colour is enough. |
| `datahall.html:2187` `selectHall` | rebuilds the zones; the pending clear timer and the banner stay | C-A5: after a hall switch the banner keeps naming the old hall's row. The clear timer then writes the base inlet onto a row of the new hall. |

## 2. Decisions

1. **No autonomous excursion.** The load timer and the interval are removed. The page raises an excursion only
   from an operator action: a **Drill** button beside Events. The gate hook `window.__fireDatahallExcursion`
   stays (PC7 and the operator-engineering gate call it). It runs the same drill.
2. **Deterministic drill.**
   - Row: the one with the hottest base rack inlet. On a tie, the lowest index wins.
   - Inlet: 28.5 °C, the middle of this page's warn band (above `RACK_INLET_RECOMMENDED_MAX_C` 27 °C, at or
     below the 30 °C critical line).
   - Duration: 15 s, then the row returns to its base inlet.
   - The drill is labelled a drill: "DRILL (SIMULATED)".
3. **No invented cause.** The random "CRAH affected" marking is removed. The banner names the row and the inlet
   only.
4. **Static banner.** The `eb-flash` animation is removed.
5. **C-A5.** `selectHall` cancels a running drill: it clears the timer, hides the banner and restores the row,
   before it rebuilds the new hall.

## 3. Laws (red first, `tools/test-conv-dh-drill.mjs`)

- **DR1** static: `datahall.html` has no `Math.random`. No `setTimeout` or `setInterval` calls `fireExcursion`.
  No `eb-flash` animation.
- **DR2** browser: 33 s after load with no input, the banner is hidden and no row has `excursionUntil > 0`.
  The old page fires at 30 s.
- **DR3** browser: a click on Drill shows the banner for the row with the hottest base inlet. That row's rack
  inlet reads 28.5 °C. The alarm summary's warning count is baseline + 1 and its critical count is unchanged.
  Two fresh loads drill the same row with the same values.
- **DR4** browser (C-A5): with a drill running, `selectHall('B')` hides the banner, leaves no row with
  `excursionUntil > 0`, and returns the warning count to the hall B baseline.
- **DR5** browser: the banner's computed `animation-name` is `none`. 0 page errors.
- Unchanged: PC7 (`test-conv-point-coverage`) and `test-datahall-operator-engineering` pass.

## Amendment (v3.141.1): the banner sits in the stage

The live check of v3.140.2 at 390 px showed the fixed banner (`top: 56px`) over the hall buttons A/B and the strip
readings. At 1440 px it covered the Cooling and PUE cells. It now sits in the flow, inside `#dh-stage` above the
mode bar, and pushes the floor down while a drill runs instead of covering anything.

**DR6**: at 1440 and 390 px the banner intersects no button, link, `[data-point]` or strip reading. Red on v3.140.2:
12 elements at 390 px, and the Cooling/PUE cells at 1440 px. Green now. The screenshots at both widths were read.
