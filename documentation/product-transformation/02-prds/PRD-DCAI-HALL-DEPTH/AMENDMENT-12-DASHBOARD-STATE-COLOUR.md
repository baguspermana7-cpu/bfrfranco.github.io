# PRD-DCAI-HALL-DEPTH — Amendment 12: the dashboard's alarm count is the real count; colour means state

Own audit, 2026-12-05, on live v3.118.1 (probe `alm.mjs`, 1440 and 390 px).

## 1. What is wrong

| where | measured | why it is wrong |
|---|---|---|
| DC Dashboard, Details strip, tile "Alarms" | reads `0`, green (`rgb(34, 197, 94)`), written once by `el('dkAlm').textContent='0'` | the status bar on every other tab computes the count from the alarm rules and reads `Critical 1 · Warning 0` at rest. Two different answers to one question on one page. The typed 0 is not a function of anything. |
| DC Dashboard, 12 callouts over the site picture | value and border in cyan, slate, amber, green, pink, blue | none of these colours is a state. Amber on PUE and IT Load reads as a warning; green on GPUs and Uptime reads as healthy; pink is not a BMS colour at all. |
| KPI values: 8 in the Details strip, 6 in the Data Hall strip | the same typed colours (`style="color:var(--c)"` and so on) | same. |

Owner rule (standing): BMS colours are green, amber and red, and they mean state only.

## 2. Decisions

1. The "Alarms" tile reads **Critical + Warning** from the same `rules()` call that paints the status bar, on load, on
   every `rz-hall-alarms` event and on the 4 s tick. It carries `data-state`: `crit` (red) when Critical > 0, `warn`
   (amber) when only Warning > 0, `ok` (green) at 0. Its sub-line stays "active · simulated".
2. Every callout value and every KPI value is drawn in the primary text colour. Callout borders are one neutral
   grey. No typed identity colour stays on a number.
3. The only coloured number on these surfaces is the alarm count, because it is a state.
4. No new visible text. No layout change.

## 3. Laws and proof

| law | check |
|---|---|
| DS1 Dashboard, Details open: the Alarms tile = Critical + Warning of the status bar, at rest and after a planted 28.4 °C cold point (+1) | `tools/test-dcai-dash-state-colour.mjs` (red on 5c132219d: tile 0, bar 1) |
| DS2 the tile's `data-state` and hue follow the count: `crit` and a red hue while Critical > 0 | same |
| DS3 dark and light, 1440 px: all 12 callout values and borders and all 14 KPI values are neutral (channel spread ≤ 40) | same (red on 5c132219d) |
| DS4 0 page errors; `test-dcai-dash-callouts`, `test-dcai-light-contrast` and the full gate sets stay green | gates |
| DS5 the dashboard is read at 1440 and 390 px, dark and light | screenshots |

## 4. Not done

- The dashboard side rails (Compute, Power, Cooling, Network, Safety) still colour non-state numbers through the
  `.vg`, `.vo` and `.vc` classes, and their Network and Safety words (All Up, Normal, Armed, Clear) are typed.
  Those classes also carry real state words, so they need their own audit (ledger DCAI-L26, open).

- The hall is Critical 1 at rest because the CDU duty margin is under 5 % by the doc-22 rule
  ((duty units × unit duty − liquid heat) ÷ capacity). That is the rule's result on the design basis, not a paint
  fault; whether the design basis should rest in alarm is a separate question and is not changed here.
- Diagram identity colours (CHW blue, HTW green, TCS cyan on pipes) are line identities on drawings, not numbers,
  and stay.
