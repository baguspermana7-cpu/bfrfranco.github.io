# PRD-DCAI-HALL-DEPTH — Amendment 21: a spec value reads as text

Owner: "continue" / "Finish all" (2026-12-14). Standing: less visible text, readable at a glance.
Follows Amendment 20 (lines clear of words), whose report named this as the next defect.

## Problem (measured on v3.130.1, 9399185f9, 1440 x 900, every spec card open)

| tab | value cells | wrapped | 3+ lines | ragged right-aligned |
|---|---|---|---|---|
| Room Layout | 15 | 2 | 0 | 2 |
| Electrical SLD | 81 | 39 | 3 (max 4) | 39 |
| Cooling & Piping | 31 | 8 | 4 | 8 |
| Rack Architecture | 68 | 8 | 0 | 8 |
| Network | 50 | 1 | 0 | 1 |

58 values wrapped. Each wrapped value kept `text-align:right`, so the reader got a ragged left edge on a sentence
("8.4 cal/cm² incident energy at the 20 kV incomers — PPE category 2" in four lines). Cause: the label column was
fixed at 40 % of the card while the longest label is about 25 %; the evidence dot (`::after` inline-block) sat in
the text flow and could wrap onto a line of its own.

## Decisions
1. The label column is as wide as its words (`width:1%`, `nowrap`), the value column takes the rest.
2. The value sits in `<span class="dh-v">` (inline-block, left-aligned). A one-line value shrinks to its text and stays
   on the right edge as before; a wrapped value becomes a left-aligned block, top-aligned with its label.
3. The evidence dot moves from the cell to the value span, absolutely placed on the value's first line, outside the text flow.
4. Scope: DC AI spec cards (`.dh-specwrap`) only. The DC Dashboard rail, Conventional cards and the side bar are unchanged.

## Laws (gate `tools/test-dcai-spec-values.mjs`, 1440 x 900, 1280 x 800, 390 x 844, tabs over/elec/cool/rack/net)
- SV1 no label wraps; a label cell's content box is at most the card's widest label + 6 px.
- SV2 every wrapped value starts each line at one x; a one-line value ends at the cell's right edge.
- SV3 the evidence dot is outside the text flow, on the value's first line, inside the cell.
- SV4 at 1440 at most 36 values wrap, none over 4 lines.
- SV5 no value cell empty.
- SV6 0 page errors.

Red on 9399185f9: 58 wrapped (ragged), lone-dot risk on every evidence cell, label cells up to 124 px wider than their
words. Green: 109 checks, 36 wrapped values at 1440.
