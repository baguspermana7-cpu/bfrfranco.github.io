# PRD-CONV-EVERY-SYMBOL: every tagged symbol answers a click

Source rows **D1** and **D2** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:155-156`). Both rows were
still OPEN in the plan status table, although v3.66.0 had shipped the payload builder. Drafted 2026-12-22 on cp20.

## 1. Measurement

- **D1** said the inspector opened with empty tabs. Since v3.66.0, `sheet-truth.js` hands every payload to
  `js/conv/payloads.js`. `test-conv-payloads.mjs` P2 proves six filled tabs per class, but in Node, not by clicking.
- **D2** said 25 of 29 chiller items did nothing on click. `chwOpen` now calls the inspector for every node. The
  browser gate `test-conv-equipment-modal.mjs` clicks only **one item per class**. It cannot see an item that does not
  open, or opens under another name, when another item of the same class opens correctly.
- First run of the new gate at b7f0a04ac: chiller, fire, fuel and EPMS opened every tagged item. On water,
  **CH-PLANT** and **DOMESTIC · PROCESS** opened an inspector titled "Chiller plant condensers (CDW loop)" and
  "Domestic / process service header". Neither title carried the tag printed on the drawing. Every other water item
  reads "TAG · description", for example "TK-402 · Domestic / treated tank".

## 2. Decisions

1. New gate `tools/test-conv-every-symbol.mjs` clicks **every** `.hmi-node[data-node]` that has a printed tag on the
   default sheet of the five wired pages.
2. The two water titles start with their drawing tag: "CH-PLANT · Chiller plant condensers (CDW loop)" and
   "DOMESTIC · PROCESS · Service header".
3. **D10.** At 1440 px the inspector lay over the page. The five sheet pages now opt into the existing dock
   (`<body data-rz-inspector-dock="1">`): `js/rz-inspector.js` pads the body by 360 px at ≥ 1440 while it is open.
   EPMS lays its UI out in an absolute `.ui` layer that does not follow the body padding, so it gets
   `body.rz-inspector-docked .ui { right: 360px }`.
4. D9 (loop modal units, a secondary supply colder than the primary) stays open. This gate does not cover it.

## 3. Laws

- **E1**: each tagged symbol, clicked at the centre of its body at 1440 px, opens either the inspector, whose text
  names the drawing tag, or the equipment modal directly.
- **E2**: 0 page errors over all clicks.
- **E3** (D10): with the inspector open at 1440, no visible control outside it has its centre under the inspector.
  A symbol clipped by its sheet frame does not count: it is off screen until the sheet is panned.

## 4. Executed (v3.145.1)

- Red at b7f0a04ac: E1 failed for 2 items, `water-system.html` CH-PLANT (chplant) and DOMESTIC · PROCESS (service).
  `elementFromPoint` confirmed that the click hit the right node. The inspector opened under another name.
- Red for E3 before the dock: fire 17 controls covered (Login, Details, Find, −, Fit, Whole, +, Shade, symbols),
  chiller had Login and its tabs covered, and EPMS its sheet toolbar.
- Green: `PASS conv every symbol — E1-E3: CH-M-101 91/91, CH-M-102 35/35, FS-M-101 33/33, FU-M-101 43/43, WT-M-101
  20/20, E-S-101 84/84, E-S-102 51/51 tagged symbols open on click, the docked inspector covers no control`. The second
  sheets (CH-M-102 condenser water, E-S-102 LV distribution) are opened through their own buttons. E-S-102 re-proves
  audit row D3: the EPMS devices that once had no click.
- The full gate set caught one consequence of the dock in a test. `test-conv-point-truth.mjs` TR1b measured a pump
  while the previous pump's inspector was docked, pressed Escape, and double-clicked the old point. Escape undocks
  the inspector, so the page widens and the pump moves. The double-click landed beside it: red on pa2 and pa4.
  Removing the dock made it green, which confirms the cause. A single run on pa2 from a closed inspector opened the
  modal, so a user double-clicking where the pump is was never affected. TR1b now measures the pump again after
  Escape, and is green.
- The full gate set also caught a real consequence. `test-conv-equipment-modal.mjs` Q6 double-clicks one symbol per
  class at 1440. On TT-CHWS (chiller-plant) and PLN LINE 1 (EPMS), the first click opened the inspector, docking it
  narrowed the page, and the small symbol moved out from under the cursor. The second press missed it, so no modal
  opened. A user double-clicking there would see the same. `js/conv/sheet-truth.js` now treats the browser's second
  press of a double-click (`mousedown` `detail` 2) as belonging to the first symbol, and swallows the click it would
  have made elsewhere. A first version timed the second press itself (500 ms, 6 px). The next symbol's single click,
  centred by `scrollIntoView` at the same point, then opened the previous symbol (PICV-A Q2 flake). The browser's own
  click count does not have that problem. A second defect in that version: it kept a flag to swallow the click that follows the second press. When the
  view opens under the cursor, the browser may send no click at all. The flag then ate the next click anywhere: the
  modal's Next button (`test-conv-quantity-truth` L2) and the fuel ▸ (`test-conv-fuel-truth` F4) went red in the full
  set. A 600 ms window was still too wide: `test-conv-fuel-truth` F4 clicks ▸ 350 ms after the double-click. Now the
  mark is armed by the second press and lives from that press's own mouseup to the next task, which is exactly when
  its click is dispatched. Fuel truth (twice), quantity truth, the modal gate, point truth and every-symbol are green. Q6 was red on chiller (twice, deterministic) and is green 3/3; EPMS is green.
- Mutation: with the dock attribute removed from fire, E3 is red again with the same 17 controls.
- Screenshots of fire, chiller and EPMS with the inspector open at 1440 were read. EPMS has no Login, theme or clock
  slot with or without the dock. Its title reads "EP…" in both states.
