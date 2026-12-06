# PRD-DCAI-HALL-DEPTH — Amendment 14: labels stay apart; every drawing on a tab is measured

Own audit, 2026-12-06, on v3.120.0 (5ad1cab63). Every DC AI tab at 1440 and 390 px, light theme; screenshots read,
then the label boxes of every visible drawing measured.

## 1. What is wrong

| where | measured | why it is wrong |
|---|---|---|
| Cooling & Piping, DH-M-101 cooling overview | `PRESSURISATION` (PU-FWS, x 470) runs into `DEGASSER` (DG-FWS, x 530); the same pair at PU-TCS 780 / DG-TCS 840. 2 label collisions, the only 2 among 10 drawings measured | it reads "PRESSURISATIODEGASSER". Two items look like one. |
| Collision gate scope | `test-conv-geometry` G1 measures the drawings named in `tools/lib/cockpit-tabs.mjs`. The Cooling tab shows four sheets (`hmiCoolOverSvg`, `hmiCoolSvg`, `hmiCoolPlantSvg`, `hmiCoolRowsSvg`); only `hmiCoolSvg` is named. Room Layout's `hmiFloorPlanSvg` (DH-A-101) is not named either | the collision above shipped with every gate green. An unnamed drawing reads as clean. |
| Room Layout, DH-A-101 (found once the sheet entered the register) | the L2 support strip stacks the rooms Z09-Z12 in two 9 m deep columns, to scale by area; the longer column is 38.9 m against a 23.22 m hall and ran 180 px past the sheet's foot (G2: 3 boxes outside the sheet at all 8 viewport/theme pairs) | Z11 and Z12 were cut off. |
| Both rails (`.rw`, left rail at 1440 px about 165 px wide) | a long value pushes against its label with no gap: "GenSet171 × 4 MW", "Chillers36 run"; "CDUs / hall" breaks over two lines | the label and the number read as one word. |

## 2. Decisions

1. DH-M-101: DG-FWS moves to x 570 and DG-TCS to x 900. Each still tees into its own loop line. No text change.
2. `cockpit-tabs.mjs` names the three missing Cooling sheets and DH-A-101, so G1 (collision), G2 (clip), G3
   (legibility) and the legibility audit measure them at 4 viewports and 2 themes.
3. New gate `tools/test-dcai-drawing-coverage.mjs`: on every tab, every visible drawing with 10 or more labels must be
   named in the register. A new sheet that nobody measures fails the build.
4. DH-A-101: the room depth grows (in 0.5 m steps, never under 9 m) until the longer column fits the hall depth.
   Rooms stay to scale by area; the strip stays inside the sheet; the sheet keeps the hall's depth.
5. Rails: a row keeps at least 6 px between label and value; the label stays on one line; a long value wraps inside
   its own box, right-aligned. No text change.

## 3. Laws and proof

| law | check |
|---|---|
| LA1 DH-M-101 at 1440 and 360 px, both themes: 0 label collisions | `test-conv-geometry --page=datahallAI.html` G1, now including the sheet (red on 5ad1cab63 with the register entry: 2 collisions) |
| LA1b DH-A-101: 0 boxes outside the sheet at 4 viewports and 2 themes | `test-conv-geometry` G2 (red on 5ad1cab63 with the register entry: 3 boxes, 24 rows) |
| LA2 every visible drawing with ≥ 10 labels on every tab at 1440 px is in the register | `test-dcai-drawing-coverage.mjs` (red on 5ad1cab63: 4 drawings unnamed) |
| LA3 rails at 1440 and 1280 px: every row has label text right + 6 ≤ value text left, and the label is one line | `test-dcai-drawing-coverage.mjs` RL (red on 5ad1cab63) |
| LA4 nothing else moves: DC AI gate set, conv gates 114 of 114, 0 page errors | release gates |
| LA5 screenshots of DH-M-101 and the left rail are read | screenshots |

## 4. Not done

- Labels crossed by a line (BMS `SW-01`, the dry-cooler name over its riser) are drawing convention, not collisions.
- The L3 detail dialogs are drawn on demand and are measured by their own gates, not by this register.
