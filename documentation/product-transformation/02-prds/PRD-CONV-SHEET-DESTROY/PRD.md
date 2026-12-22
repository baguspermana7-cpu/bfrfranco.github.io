# PRD-CONV-SHEET-DESTROY: RZHmiSheet.destroy() lets go of the drawing

Source row **C-A10** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:82`): "`RZHmiSheet` binds
listeners per render; `destroy()` never removes them". Drafted 2026-12-22 on cp19 9d02f6a21.

## 1. Measurement

- The two window listeners named in the row (`pointermove`, `pointerup`) were fixed in v3.63.3: `destroy()` removes
  them. That part of the row is already closed.
- `destroy()` still left four holders on the drawing: the pan-rail `ResizeObserver`, the crop `ResizeObserver`, the
  key-label `MutationObserver` and the `(max-width: 600px)` media-query `change` listener. The media-query list lives
  as long as the document, and its listener closes over the sheet.
- Measured on fuel-system, where each hall switch destroys the sheet and mounts a new one: after 12 switches and a
  forced garbage collection, **12 detached `svg.hmi-svg` drawings** were still reachable. That is one whole drawing
  per mount. The same applies on chiller-plant, EPMS LV, the equipment modal and the DC AI hmi-v2 sheets, which all
  call `destroy()`.

## 2. Decision

`destroy()` disconnects the three observers, cancels a pending pan-rail frame and removes the media-query listener.
There is no API change.

## 3. Laws (`tools/test-hmi-sheet-destroy.mjs`)

- **HS1** browser: after 12 hall switches on fuel-system and a forced GC, at most one detached `svg.hmi-svg` is
  reachable. Red: 12. Green: 0.
- **HS2** browser: one connected sheet remains after the switches. 0 page errors.
- Every shipped gate that renders an HMI sheet (24 gates) stays green.

## 4. Executed (v3.142.1)

Red on 9d02f6a21: HS1, with 12 detached sheets. Green: `PASS hmi sheet destroy — HS1-HS2: 0 detached sheet(s) reachable after 12
mounts, 1 live`. All 24 shipped HMI-sheet gates are green.
