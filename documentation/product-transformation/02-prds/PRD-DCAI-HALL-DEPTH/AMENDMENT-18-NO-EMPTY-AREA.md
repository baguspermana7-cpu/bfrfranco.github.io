# PRD-DCAI-HALL-DEPTH — Amendment 18: no empty area; one card per subject

Owner comment, 2026-12-10, after A17: "Continue improve more. Dan hilangkan dan optimize agar g ada area kosong" (DC AI).

Measured on a63fa890f (v3.126.3 page), light theme, 1440 × 900, screenshots read. Empty area = the largest rectangle
inside `#main-content` that holds no text, drawing, image or control (20 px grid; text, svg, canvas, img and form
controls count as content; card backgrounds and borders do not).

## 1. What is wrong

| tab | empty area | cause |
|---|---|---|
| DC Dashboard | 980 × 165 px band under the picture at 1440 × 900 (83 px at 1920 × 1080, 42 px at 1280 × 720); the right rail ends 55 px above the picture | the dashboard grid takes the photo's aspect height (`height: calc(100% - 42px)` of an auto-height panel), not the viewport |
| Rack | 620 × 280 hole in the spec grid; three of six cards 81–189 px empty at the bottom | the spec cards sit in a CSS grid: every card in a row is as tall as the tallest one, and the last row is half full |
| Cooling & Piping | 940 × 280 hole: last row holds one card of four | same |
| Electrical SLD, Overview | 940 × 220 hole and seven cards 66–106 px empty at the bottom; **six subjects printed twice** (Transformers, Generator Pool, UPS System, Auxiliary Basis, Cooling Basis, Metering & SCADA) plus MV Customer Substation beside MV Switchgear, 16 cards for 9 subjects | two card grids (`#elecOvCards` inside the Overview and `#elecCards` under every sub-tab) were written at different times and both kept |
| Electrical SLD, DH-0n | the facility cards of `#elecCards` print under every hall sheet, beside the hall's own Transformers and UPS System cards | `#elecCards` sits outside the sub-tab panels |
| Electrical SLD, head | the 2N-path summary (2 lines) and the sequence of events (1 line) each sit in a box 72 px tall | `.rz-ops-detail { min-height: 72px }` |
| Room Layout | 320 × 160 empty column right of the three "Floor and air budget" boxes | `.gr` is `auto-fill`: a fourth, empty track is kept |

## 2. Decisions

1. **Spec card grids flow as columns (masonry).** `.dh-specwrap > .gr` lays cards in balanced CSS columns (≥ 280 px
   each, the same width rule as before), each card unbroken. No card is taller than its content; no row hole. Same
   cards, same order down each column.
2. **One card per subject on the Electrical tab.** Facility cards live on the Overview only, in one grid. Where two
   cards described the same subject, one is kept and every figure the other held that the kept one lacked is moved
   into it, from the same engine field:
   - Transformers, Generator Pool, UPS System, Metering & SCADA: the `#elecCards` card is kept (it holds more rows);
     from the Overview card it gains Generator *Sharing*, *ATS* and *Drawn* (bank count) and UPS *Loading* (one
     decimal, with the hall IT load).
   - Auxiliary Basis, Cooling Basis: the Overview card is kept (thousands separators); Cooling gains *Total*.
   - MV Customer Substation is kept over MV Switchgear: its feeder count follows the engine hall count
     (16 × VCB for 8 halls) where MV Switchgear printed a fixed "8× VCB: 4 from Bus A + 4 from Bus B"; it gains
     *2N Path*.
   Result: the Overview prints 9 cards for 9 subjects (16 before); a hall sheet prints only its own 7 cards.
3. **The DC Dashboard fills the viewport.** The panel is as tall as the scroll area minus the legal line; the picture
   takes the remaining height (`object-fit: cover`, callouts unchanged), the right rail's cards share the extra height
   in proportion to their rows. No new content, no new text.
4. **Detail boxes are as tall as their text.** `.rz-ops-detail` loses its 72 px minimum.
5. **A short grid fills its row.** `.gr` uses `auto-fit`: three boxes on a four-track row widen to the full row.
6. Not in scope: the drawings' own margins (a rack elevation's empty U space, the SLD canvas) — they are the drawing.

## 3. Laws and proof

| law | check |
|---|---|
| NE1 at 1440 × 900 and 1280 × 800: no empty rectangle ≥ 240 × 100 px inside any open spec grid (`.dh-specwrap[open] > .gr`, every tab), and no spec card has more than 24 px empty below its last row | `tools/test-dcai-no-empty-area.mjs` (red on a63fa890f: Rack, Cooling, Electrical) |
| NE2 Electrical: no card title is printed twice in the visible spec area of any sub-tab; the Overview prints the 9 subjects; DH-01 prints its own 7 and none of the facility cards | same gate (red: 7 duplicate titles on the Overview, 2 on DH-01) |
| NE3 every figure the removed cards printed is still printed by the kept card of the same subject (Generator sharing, ATS, bank count; UPS loading %; Cooling total; 2N path), equal to the engine | same gate |
| NE4 DC Dashboard at 1440 × 900, 1920 × 1080 and 1280 × 800: the legal line ends ≤ 12 px above the bottom of the scroll area (no empty band); the right rail's last card ends ≤ 12 px above the picture's bottom; callouts stay inside the picture | same gate (red: 165 px band at 1440 × 900) |
| NE5 Electrical head: the 2N-path summary box and the events box are ≤ 12 px taller than their text | same gate (red: 72 px boxes) |
| NE6 Room Layout: the three budget boxes span the row (≤ 12 px empty at the right) | same gate (red: 320 px) |
| NE7 0 page errors; nothing else moves: DC AI gate set, conv gates; screenshots of the Dashboard, Rack, Cooling, Electrical and Room Layout read | release gates, screenshots |
