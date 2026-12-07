# PRD-DCAI-HALL-DEPTH — Amendment 15: the Data Hall tiles are filled the moment the tab opens

Own audit, 2026-12-07, on v3.120.2 (64f47bfe1). Light-theme screenshots of every tab read; the Data Hall KPI strip
was then sampled over time after the tab was opened.

## 1. What is wrong

| where | measured | why it is wrong |
|---|---|---|
| Data Hall, KPI strip: GPU% (`#kG`), ΔT (`#kD`), W/GPU (`#kW`) | at 1440 and 390 px, 1 s after the tab opens all three read "—"; filled by 4 s | the page tick `upd()` runs every 3 s and skips the hall's cells while the hall is hidden, so on entry the reader waits up to 3 s on blanks. ΔT is an engine value (`DH.tcsDeltaT`) and has no reason to wait at all. |

The tab handler already repaints the live panels it owns on entry (`elec`, `dash`, `fire`). The Data Hall was left
out.

## 2. Decisions

1. `upd()` is exposed as `window.__rzTickHall` and the tab handler calls it when the Data Hall opens, the same way
   as the other live panels. One extra tick per tab entry; no new timer.
2. No text, layout or value change. GPU% and W/GPU stay declared simulated readings.

## 3. Laws and proof

| law | check |
|---|---|
| HT1 at 1440 and 390 px, 300 ms after the Data Hall tab is clicked on a fresh load: GPU% and W/GPU are numbers, ΔT equals the engine's `tcs_delta_t` to 1 decimal | `tools/test-dcai-hall-tiles-entry.mjs` (red on 64f47bfe1) |
| HT2 a second entry (Data Hall → Dashboard → Data Hall) also reads numbers at 300 ms | same gate |
| HT3 0 page errors | same gate |
| HT4 nothing else moves: DC AI gate set, conv gates, 0 page errors | release gates |
