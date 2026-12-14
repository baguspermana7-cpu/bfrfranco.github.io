# PRD-DCAI-HALL-DEPTH — Amendment 22: the letters inside a symbol stay clear and inside it

Owner: "continue" (2026-12-14). Named as the open item in the v3.130.1 and v3.132.2 reports.

## Problem (measured on v3.132.2, aa2ff49ac, 1440 x 900, every DC AI sheet and sub-tab)
Amendment 20 cleared lines off every tag, name, rating and note, but left the letters drawn inside a symbol out of
its law. With them included:

| sheet | letters | cause |
|---|---|---|
| DH-B-101 BMS | HMI x5 (LDC-01..05) | the ring-switch link ended at the panel's centre, through its letters; the 26-unit panel cannot hold three letters at 8.5 px, so they spilled over the circle |
| DH-E-001 MV | 51 x2 (relay A, B) | the trip signal ran from the relay's centre, through its ANSI number |
| DH-M-103 CDU | TT, TIC | the signal left the bubble's process port (under it) and ran up through the bubble; TIC (28 units) spilled over its circle |

## Decisions
1. A line meets a symbol at the edge that faces it: a signal leaving upward starts at the bubble's top; a link from
   above ends at the panel's top edge; the relay's trip line leaves from its input side.
2. A panel bubble with three letters is 44 units (the renderer's fit keeps 8.5 px as the floor and needs R >= 11.3),
   the same rule the Conventional sheets follow (test-conv-sheet-ink-clear K4).
3. One additive renderer change only (decision 4); Conventional sheets unchanged.
4. A line stays node to node: it meets a symbol by a face port (`top`/`bottom`/`left`/`right`), never by a bare
  coordinate. `js/rz-hmi-sheet.js` resolves a face port the symbol does not define to that face (as for a box), so
  the sheet graph keeps the TT -> TIC -> TV loop (D11 of `test-dcai-setpoints`, which went red when the first cut
  used coordinates).

## Laws (`tools/test-dcai-line-clear.mjs`)
- LC1 now includes the letters inside a symbol (HMI, TT, TIC, ANSI numbers): no line crosses or touches their ink.
- LC7 an ISA bubble's letters (instField, instPanel) stay inside its circle; a panel's stay above its control-room line.
- LC2-LC6 unchanged.

Red on aa2ff49ac: LC1 9 letters (B-101 5, E-001 2, M-103 2), LC7 6 bubbles (5 HMI, TIC). Green: 118 checks, 23 sheets.
