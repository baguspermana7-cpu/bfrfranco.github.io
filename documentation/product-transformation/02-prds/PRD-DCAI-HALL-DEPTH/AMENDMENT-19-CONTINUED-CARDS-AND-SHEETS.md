# PRD-DCAI-HALL-DEPTH — Amendment 19: a continued card says what it is; the fabric and the filters fill their space

Owner comment, 2026-12-11, after A18 (v3.128.1): "Continue improve more". Standing order from A18: "hilangkan dan
optimize agar g ada area kosong".

Measured on 3a4d28f8c (v3.128.1 live), light theme, 1440 × 900, screenshots read (every tab, scrolled).

## 1. What is wrong

| where | what the reader sees | cause |
|---|---|---|
| Spec cards, 5 tabs | A18 lets a long card continue at the top of the next column. The continued half has no title: Electrical shows "2N sizing / Loading" and "STS / Efficiency …" at the top of columns 2 and 4 with nothing saying they belong to Transformers and UPS System; Cooling "Active / Approach" (CDU Unit Data); Rack (NVSwitch Tray, Liquid Cooling Per Rack, NVLink Cable System); Network (NVLink5 Intra-Domain); Room Layout (Transformer Rooms A / B). 8 continued cards | CSS columns repeat the card's border (`box-decoration-break: clone`), not its heading |
| Network, DH-N-101 compute fabric | the six cores, spines and leaves stand in the left 430 px of a 1240 px sheet; right of the tier labels (x 970 → 1430) nothing is drawn for 400 px of height | the tier pitch is a fixed 86 px from x 120 |
| Alarms & Events, filters | the third filter row holds Action and Search (6 of 12 tracks); 6 tracks stay empty and the four buttons take a row of their own below | `.rz-ops-actions { grid-column: 1 / -1 }` |
| Fire & Safety, point list | the five filters wrap to two lines (Hall · Zone · Type / State · Search); the buttons sit to the right, a 340 × 60 px gap between | toolbar group widths |

Not in scope: the Data Hall legend column (104 px, it is the floor's key and sits beside it by design), DH-A-101's pan
(the legible-scale rule draws it at 1.34× and pans, A10), the drawings' own margins.

## 2. Decisions

1. **A continued card repeats its title.** Where a spec card breaks across columns, the first row of each continued
   part is a one-line heading row with the card's title (same style as the card's own `h4`, muted), hidden from
   assistive technology (the card is read once). It is recomputed whenever the grid's size or content changes
   (tab open, resize, fold, rebuild). No new figures; no other text.
2. **The compute fabric spreads over the sheet.** The tier pitch is the sheet width less the tier labels, over the
   drawn members: six members of each tier span x 120 → ~920, the tier label beside the last one ends inside the
   sheet. The off-sheet links leave from CORE-06's own x. Same nodes, links, counts and labels.
3. **The alarm buttons fill the last filter row.** The action group takes the six tracks Action and Search leave
   (≥ 1181 px, where a field is 2 of 12 tracks; narrower, the fields widen and the buttons keep their own row).
4. **The fire filters stand in one row at 1440.** The five filters and the three buttons sit on one line when they
   fit; they wrap only when they do not.

## 3. Laws and proof

| law | check |
|---|---|
| NE8 every spec card that spans more than one column fragment has, as the first row of each later fragment, a heading row with the card's title; no heading row is anywhere else (1440 × 900 and 1280 × 800, every tab) | `tools/test-dcai-no-empty-area.mjs` (red on 3a4d28f8c: 8 cards) |
| NE9 DH-N-101: the drawn members of each tier span ≥ 60 % of the sheet width; every tier note and node lies inside the sheet; node, link and count text unchanged | same gate (red: 35 %) |
| NE10 Alarms at 1440 and 1280: the action group's top equals the Search field's top (one row); at 1024 and 390 it stays below | same gate (red: own row) |
| NE11 Fire point list at 1440: all five filters and the three buttons share one row top | same gate (red: two rows) |
| NE12 0 page errors; NE1–NE7 hold; DC AI gate set and conv gates; screenshots of Electrical, Rack, Network, Alarms, Fire read | release gates, screenshots |
