# PRD-CONV-FUEL-WATER-TRUTH: fuel alarms and trends read the engine; the water trend rolls no dice

Source rows **C-A1**, **C-A2**, **C-A3** and **C-A12** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:73-75, 84`).
Drafted 2026-12-22 on origin/main 54152e460 (v3.139.1). Re-proven against the code the same day.

## 1. Measurement (54152e460)

| row | where | what it does | why it is wrong |
|---|---|---|---|
| C-A1 | `fuel-system.html:1393-1394, 1401` | UST alarms test `state.ustPct < 30`, `< 60` and `> 95`, and type "30%", "60%", "95%" into the messages | The engine publishes `fuel.level_low_low_pct` 30, `level_low_pct` 60 and `level_overfill_pct` 95 (`js/conv-engine.js:920-922`, snapshot `:2066-2068`). The page already draws its tank marks from them (`:1553-1556`). If the engine moves a threshold, the marks move and the alarms do not. |
| C-A2 | `fuel-system.html:1951`, `:974` | the UST trend maps 80–90 % onto the plot and clamps everything else; the range row says "80–90 % · 60 min" | The simulation runs the UST from 0 to 98 % (draw-down, then fill to 98). Below 80 % the line lies flat on the floor; a fill above 90 % lies flat on the roof. A level that crosses the low alarm never shows as a crossing. |
| C-A12 | `fuel-system.html:1977-1978, 2055-2059` | `render()` writes "0s" every second; a second 1 s interval writes "1s" just after | The "Since render" cell only alternates 0 s and 1 s, because renders run every second. Two writers, no information. |
| C-A3 | `water-system.html:1426-1428` | Simulation Mode pushes `0.40 + Math.random()…` (filter DP) and `makeupLpm + Math.random()…` (make-up) every 2.5 s | `ACCURACY_VALIDATION.md` Rule 2. The chart's own seed and the operator-view trend already use a deterministic 24 h daily shape (`:883`, `:1351-1355`). The sim adds noise that two visitors see differently. |

## 2. Decisions

1. **C-A1.** The three UST alarms compare with `FUEL.level_low_low_pct`, `FUEL.level_low_pct` and
   `FUEL.level_overfill_pct`, and print those values. If the engine does not publish a threshold, its alarm is
   not evaluated (no literal fallback).
2. **C-A2.** The trend uses the whole tank: 0–100 % mapped onto the 4–54 px plot band. The dashed midline is
   replaced by dashed lines at the engine's low-low, low and overfill thresholds. The range row says
   "0–100 % · 60 min".
3. **C-A3.** Simulation Mode rolls the chart's own deterministic 24 h shape forward one hour per tick, for both
   series: filter DP and make-up, as in the seed. The seed and the sim use one function per series. The provenance
   line says the sim replays the deterministic daily shape, not noise. The comment that allowed `Math.random` for
   a "cosmetic ripple" is rewritten.

4. **C-A12.** One writer: `render()` writes the clock time of that render into the cell, now labelled "Last render". The second ticker and `state.lastUpdate` are removed.

## 3. Laws (red first, `tools/test-conv-fuel-water-truth.mjs`)

- **FW1** static: `water-system.html` code (comments excluded) has no `Math.random`.
- **FW2** static: no fuel alarm compares `state.ustPct` with a number literal. The three UST alarms read
  `FUEL.level_*_pct`.
- **FW3** browser: with the engine served at `level_low_pct` 90 (the UST stays at 85 %), the fuel alarm list
  carries `LIT-101 LO` and a message with "90". With `level_low_low_pct` 88, it carries `LIT-101 LO-LO`.
- **FW4** browser: with the engine served at fuel `level_pct` 40, every point of the UST trend polyline sits at
  y = 54 − 0.40 × 50 = 34 (± 0.2), not on the clamp. The range row reads "0–100 %". Three threshold lines are
  drawn at the engine values.
- **FW5** browser: water Simulation Mode ON, three ticks, on two fresh loads → both series are identical across
  the loads. Each appended make-up value equals the deterministic shape at its hour (± 0.01).
- **FW6** (C-A12): `fuel-system.html` has one writer of `#as-upd` and no `state.lastUpdate +=` ticker. In the browser the cell reads an advancing `HH:MM:SS`.
- 0 page errors on every load.
