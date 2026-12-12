# PRD-DCAI-HALL-DEPTH — Amendment 20: a drawn line never runs through a word

Owner comment, 2026-12-12, after A19 (v3.129.1): "continue" (standing orders: "Continue improve more", "selalu rancang
prd yang sangat detail", less visible text, no decorative motion).

Measured on 93c5c422f (v3.129.1 live), light theme, 1440 × 900, every tab and sub-tab, screenshots read.

## 1. What is wrong

Pipes, links and conductors run straight through the words on the drawings. The reader sees a struck-through tag:

| sheet | what the reader sees | crossed texts |
|---|---|---|
| DH-N-101 compute fabric | every CORE / SPINE / LEAF tag has its own uplink or downlink through the middle of it ("CORE‑|01") | 14 |
| DH-F-102 clean agent release | each selector valve's tag and zone ("SV-01 / Z01") is cut by its drop to the nozzle | 25 |
| DH-F-103 fire interlocks | each control module's tag ("CM-01") sits on its own control line | 15 |
| DH-E-101 … 108 hall SLDs | "UPS-A01 … UPS-A68 · 1250 kW ×68" cut by the UPS input; "STATIC BYPASS" cut by the bypass run; MSB bus tags cut by the incomers | 6 per hall |
| DH-M-101 cooling overview | DC-01 … DC-631, DRY COOLERS, 593 duty / 631, COOLANT DISTRIBUTION UNITS, R01 … R440 cut by their pipes | 12 |
| DH-M-102 heat rejection | DC-01, DRY COOLER, DC-02 … DC-631, 593 duty, CH-01 … | 7 |
| DH-B-101 BMS architecture | SW-01 … SW-06 and CORE cut by the ring drops | 8 |
| DH-M-103 CDU line, DH-E-001 site SLD, DH-A-101 room layout, DH-N-102 WAN | TCS FLOW, PRESSURISATION UNIT, AIR / DIRT SEPARATOR, AUTO AIR VENT; HV BUS / MVB bus tags; zone tags Z05–Z08; RTR-A, NGFW-A | 4, 4, 4, 2 |

143 crossed texts on 11 of the 23 DC AI sheets.

Cause: the shared sheet renderer (`js/rz-hmi-sheet.js`) prints a symbol's tag 10 units under the symbol by default, and
the same symbol's links leave through its bottom (and top) port. Notes and zone names are placed at fixed points with no
knowledge of the lines drawn later.

Not in scope: symbol marks drawn on a line (the "HMI" badge of a BMS controller), the spec-card value wrapping, the
DH-A-101 pan (A10), Conventional cockpit sheets (they share the renderer; they do not change, see decision 4).

## 2. Decisions

1. **Words move, lines stay.** A word whose letters a drawn edge crosses or touches is moved; no edge is re-routed and no
   symbol moves. Clearance from an edge = half its drawn tube with the deep-shade shadow + 1.5 units (bus 4.5, main 4,
   branch 3.5, signal / instrument 2). "Crosses" means the cap-height ink box over the baseline: a rule in the
   descender gap does not cross a letter.
2. **Where a tag goes.** A tag moves with its name and rating as one stack, to the first free place in this order: right
   of its symbol, left, above, below, the four corners above and below; each place is tried with small nudges (≤ 30
   units) before the next. A free place touches no edge, no symbol body, no other word, and lies inside the sheet.
   If no place is free and the name has several words, the name is set one word per line ("STATIC" / "BYPASS") and the
   search runs again. A note (bus tag, reading, zone tag) slides along its line (≤ 80 units) or 6 / 12 units across it.
   A zone's name slides along its top edge inside the zone; else it is split at its " · " into two lines inside the
   zone, else over the zone's top edge.
3. **A tier reads one way.** On DH-N-101 every switch's tag stands to its right (the links leave through top and bottom),
   so a tier does not mix right-hand and under tags; the tier's range note starts after the last member's tag.
4. **Opt-in per sheet.** The renderer moves words only on a sheet that sets `dodge` (every DC AI sheet, in
   `finish()` of `js/datahall-ai/hmi-sheets.js`). On any other sheet the markup is byte-for-byte what it was.
5. No new words, figures or colours; moved texts carry `data-dodged` (and the stack its symbol in `data-dodge-grp`) so
   a gate can find them.

## 3. Laws and proof

| law | check |
|---|---|
| LC1 every DC AI sheet, every tab and sub-tab: no text (tag, name, rating, note, zone name; not edge line labels, legend, title block, rotated text) has its ink box crossed or touched by a drawn edge, with the clearances of decision 1 | `tools/test-dcai-line-clear.mjs` (red on 93c5c422f: 143 texts on 11 sheets) |
| LC2 a moved word overlaps no other word and no symbol body, and lies inside the viewBox | same gate |
| LC3 a moved tag stays beside its own symbol: ≤ 40 units from the symbol body | same gate |
| LC4 every node with a tag prints it once | same gate |
| LC5 a sheet that does not ask moves nothing (chiller-plant.html: 0 `data-dodged`); the Conventional release gates hold | same gate + `tools/run-conv-release-gates.sh` |
| LC6 0 page errors; NE1–NE11 hold (NE9: DH-N-101 text inside the sheet); geometry gate G1 and the diagram ratchet hold; DC AI gate set and conv gates; screenshots of N-101, M-101, M-102, E-101, B-101, F-102, F-103 read | release gates, screenshots |
