# PRD-DCAI-HALL-DEPTH — Amendment 17: the telemetry spine shows one figure per row; the rest is in the tooltip

Owner comment, 2026-12-10: "Jangan terlalu banyak tulisan di telemetry saya. Buat dalam tooltip aja" (DC AI).

Measured on v3.124.1 (791c1d367), DC Dashboard at 1440 px, light theme (screenshot read).

## 1. What is wrong

The left rail (the page's "telemetry spine", `#sUA … #sCRAH`) and the Dashboard's right rail (`#dkTx … #dkCrah`) print
composite strings. Eleven value cells hold more than the figure the row is named for, and eight of them wrap to two lines:

| cell | prints today | lines at 1440 |
|---|---|---|
| `#sUA`, `#sUB` (UPS A / B) | `40% nrm / 80% fail` | 1 |
| `#sGen` (GenSet) | `171 × 4 MW (169 duty, N+2) — facility` | 2 |
| `#sCDU` (CDUs / hall) | `54 / 55 · CoolIT CHx1000 (row CDU)` | 2 |
| `#sCH` (Chillers) | `36 run · 143 inst — facility` | 2 |
| `#dkTx` (TX) | `528 × 2.5 MVA · 33/feed/hall` | 2 |
| `#dkUps` (UPS) | `540/feed × 1.25 MW · 2N · 79.9%` | 2 |
| `#dkGen` (GenSet) | `171 × 4 MW · 169 duty · N+2 — facility` | 2 |
| `#dkCdu` (CDUs) | `440 inst · 54/55 per hall` | 1 |
| `#dkChl` (Chillers) | `36 run · 142 @ 36°C · 143 inst` | 2 |
| `#dkDry` (Dry coolers) | `593 run · 631 inst · 1000 kW` | 2 |
| `#dkCrah` (CRAHs) | `720 inst · 89/90 per hall` | 1 |

The owner rule "less visible text" already holds for captions and eyebrows (declutter pass). The spine is the
densest numeric block on the page and the first thing seen on every tab.

## 2. Decisions

1. Each of the eleven cells prints one short figure: a count over a count (`54 / 55`, `36 / 143`, `593 / 631`), a
   count × rating (`171 × 4 MW`, `528 × 2.5 MVA`, `540 × 1.25 MW`), a facility count (`440`, `720`), or the
   UPS loading pair (`40% / 80%`).
2. Everything dropped from the cell goes, unchanged in value, into that cell's tooltip (`title`): duty, redundancy,
   model, per-feed / per-hall breakdown, worst-bin count, unit rating, loading. No figure is lost; every one still
   comes from the same engine field.
3. `#dkCdu` keeps its existing formula tooltip (`CDU per hall = ceil(…) = 54 duty + 1 standby = 55 · CoolIT CHx1000`,
   rewritten every 4 s by `updateDashKPI`); its cell drops the per-hall pair, which that tooltip already states.
4. Touch: a tooltip does not show on a phone. Every one of these cells is already a basis button
   (`data-basis-param`, `role="button"`): a tap opens the basis drawer with all the engine fields it is built from. No
   new control.
5. Not in scope: the spec cards inside the other tabs (`#rackCards`, `#coolCards`, `#elecCards`, …). They are
   specifications, not telemetry; they can follow in a later amendment if the owner asks.

## 3. Laws and proof

| law | check |
|---|---|
| TS1 at 1440 and 1280 px on the DC Dashboard: no value cell of the left rail (`aside.side .rw .v`) or the right rail (`.ai-dashboard-rail table td:last-child`) wraps to a second line | `tools/test-dcai-spine-tooltips.mjs` (red on 791c1d367: 8 cells at 1440 and 1280) |
| TS2 each of the 11 cells prints its short figure, equal to the engine field(s) it names | same gate |
| TS3 each of the 11 cells' tooltip holds the figures dropped from the cell, equal to the engine (duty, redundancy, model, per-hall pair, worst bin, unit kW, loading) | same gate (red on 791c1d367: no tooltip on 10 cells) |
| TS4 every one of the 11 cells is still a basis button (`role="button"`, `data-basis-param`) | same gate |
| TS5 visible words in the two rails go down: 158 on 791c1d367, 106 on the branch, cap 110 | same gate |
| TS6 0 page errors; `probe-accuracy-validation` AI-Test-4 reads the per-hall CDU pair from the tooltip | same gate; probe |
| TS7 nothing else moves: DC AI gate set, conv gates, screenshot of the Dashboard read | release gates, screenshot |
