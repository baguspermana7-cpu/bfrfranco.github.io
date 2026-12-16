# PRD-DCAI-HALL-DEPTH — Amendment 11: the row-end aisle is 1.12 m

Owner, 2026-12-05: "kmu yg putuskan" (you decide), in answer to the open question of Amendment 9: is the walkway
along the rack row ends 1 m or 1.12 m?

**Decision: 1.12 m.**

## 1. Why

Amendment 9 removed the service corridor. The only walkway along the 20 row ends is the north access aisle of the CDU
line. It was 1 m and marked ASSUMED. The follow-up of 2026-11-28 (in AMENDMENT-9-NO-CORRIDOR.md, with sources) found:

| reading of IBC 2021 chapter 10 | required clear width | 1 m aisle | 1.12 m aisle |
|---|---|---|---|
| aisle minimum (§1018) | 914 mm | passes | passes |
| access to mechanical or electrical equipment | 610 mm | passes | passes |
| §1018.5 → corridor table, occupant load under 50 | 914 mm | passes | passes |
| §1018.5 → corridor table, occupant load 50 or more | 1,118 mm (44 in) | **118 mm short** | passes, +2 mm |

The hall is 15,400 ft² and Table 1004.5 gives 300 ft² gross per occupant for mechanical equipment use. That is 52
occupants, which is 50 or more. The 1 m aisle passed only if the authority accepted a lower actual count. A design
basis must not depend on a waiver. At 1.12 m the aisle passes every reading above, so the condition is removed.

Cost: 0.12 m of hall width. The hall grows from 62 × 23.1 m to 62 × 23.22 m (+7.44 m², +0.52 %).

Not checked: NFPA 101 and the local adoption that governs a real site. The base ICC text was not retrieved; the
figures come from state and local adoptions that carry the model-code values (links in Amendment 9).

## 2. Decisions

1. New engine leaf `geometry.rowEndAisleM` = **1.12** (ADOPTED, with the clause in its source comment). New engine
   output `geometry.row_end_aisle_m`.
2. `geometry.cduLineDepthM` 3.9 → **4.02** = 1.12 m row-end aisle + 1.9 m CDU + 1.0 m south access aisle. The south
   aisle stays 1 m: it is equipment access (610 mm minimum), not the walkway.
3. `geometry.widthM` 23.1 → **23.22** = the width stack. `width_stack_slack_m` stays 0.
4. Every drawing reads the aisle from the engine. The typed `cduOff: 1.0` in the Drawing view and the typed `+1` in
   the building overview go. Items behind the CDU face (CDU bodies, HTW headers, pipe lines) move south by 0.12 m.
   Items inside the aisle (TCS headers, leak rope, row tags) stay.
5. No new visible text on the page. The aisle width is in the engine registry and the docs.
6. Engine 1.9.0 → **1.10.0**.

## 3. What follows by derivation (no page edit)

| quantity | before | after |
|---|---|---|
| hall width | 23.1 m | 23.22 m |
| hall area | 1,432.2 m² | 1,439.64 m² |
| IT density | 43.6 kW/m² | 43.4 kW/m² |
| width stack slack | 0 m | 0 m |

Building plate, fire detector counts, the electrical wing and PDF sheets follow the hall width as before.

## 4. Laws and proof

| law | check |
|---|---|
| RA1 engine: `row_end_aisle_m` ≥ 1.118; `cdu_line_depth_m` = aisle + 2.9; hall width = width stack = 23.22; slack 0; area 1,439.64 m² | `tools/test-dcai-engine.mjs` (red on ab1c92c82) |
| RA2 floor, 2D and 3D, 1440 and 390 px: the CDU north face is the engine aisle (± 0.03 m) from the row ends, to scale | `tools/test-dcai-no-corridor.mjs` NC2 (red on ab1c92c82: 1.00 m) |
| RA3 Drawing view: TCS headers and the leak rope are inside the aisle; drawn hall = engine L × W; south gallery ≤ 1.05 m behind the CDUs | `tools/test-dcai-no-corridor.mjs` NC2, NC3 |
| RA4 nothing else moves: DC AI gate set 63 of 63, conv gates 114 of 114, 0 page errors | release gates |
| RA5 the rendered floor is read at 1440 and 390 px | screenshots |

## 5. Not done

- ~~NFPA 101 and local adoptions are not checked.~~ Checked v3.135.1 (UIUX ledger DCAI-L25), primary text read:
  NFPA 101 (2012) 7.3.4.1(2) 36 in (915 mm) where the occupancy chapter sets no other width; Permen PU 26/PRT/M/2008
  Lampiran 3.10.3.3.1(2) 915 mm, capacity 5 mm per person on level ground (260 mm for 52); Permen PUPR
  14/PRT/M/2017 Lampiran II A.3.a 92 cm for one wheelchair user. 1.12 m clears all three; nothing moves. Its
  152 cm (one wheelchair user and one walker) is for a corridor between two walls, and A.3.a.16 sends evacuation
  widths to the fire regulation, so it is not applied. Still not checked: the NFPA 101 occupancy chapter of a real
  site and the local authority's reading. Gate: `test-dcai-engine` RA2.
- The 1 m south access aisle and the 1.9 m CDU depth stay typed in the Drawing view placement (they were before).
