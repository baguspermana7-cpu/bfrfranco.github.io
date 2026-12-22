# PRD-CONV-BASIS-ENTRY: one basis drawer shell for registry and page records

Source row **C-A8** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:80`): "Two drifted inline basis
drawers beside the shared `rz-basis-drawer.js`; keydown listener leaks per open". Drafted 2026-12-22 on cp19
36404190b.

## 1. Measurement

| where | what | evidence |
|---|---|---|
| `dc-conventional.html` `showBasisDrawer` (39 lines) | own dialog `#kpiBasisDrawer` for the Uptime card | builds the DOM with inline styles. Its output is filled healthy green (#0a7d28) unless the record is UNAVAILABLE. It has an amber left stripe on the note, which is a rejected pattern (UX law 14). |
| `datahall.html` `showBasisDrawer` (36 lines) | a second copy for Hall State and Cooling Margin | It drifted from the first: a different close-button id, different rows. |
| both | `d.addEventListener('keydown', function esc…)` on every open, removed only by Escape | Closing with × or the backdrop leaves the listener in place. Measured: the document keydown listeners went **10 → 12** (dc-conventional) and **11 → 13** (datahall) after five open/close cycles. |
| both | no focus management | Focus stays on the page behind the modal (`aria-modal="true"`) and is not returned. |

The shared `js/rz-basis-drawer.js` already owns a shell that does all of this correctly, with one Escape listener,
focus moved in and back, and one close path. It only renders registry ids. These records are not registry
parameters: an UNAVAILABLE uptime, a placeholder hall state, and a page-derived margin percentage.

## 2. Decisions

1. `RZBasisDrawer.openEntry(entry)` (module 2.2.0) renders a page-supplied record in the shared shell. The rows are
   Formula, Inputs, Output (`data-output-state`), Evidence, Scope, Denominator, Source, Last update and Note. Every
   field is escaped text. A subtitle says "Page basis · not a registry parameter".
2. Both pages keep their `basisFor()` records, because the content is theirs. `showBasisDrawer` becomes four lines
   that call `openEntry`. The inline shells, the leaking listener, the green fill and the stripe are gone.
3. In datahall's authority-unavailable state, `openEntry` is neutralised alongside `open`.
4. The probe (DH drawer cases, CONV uptime) and `test-datahall-authority` now read `#rz-basis-drawer`.

## 3. Laws (`tools/test-conv-basis-entry.mjs`)

- **BE1** static: neither page builds `#kpiBasisDrawer` or adds a keydown listener per open. Both call `openEntry`.
- **BE2** browser: after five open/close cycles (Close, backdrop, Escape), the document keydown listener count is
  unchanged (CDP `DOMDebugger.getEventListeners`).
- **BE3** browser: the record opens in `#rz-basis-drawer` with Formula, Output, Evidence and Source. Focus moves to
  Close and returns to the card. Escape closes. The output is not healthy green. An entry title with an `<img
  onerror>` does not create an element. 0 page errors.

## 4. Executed

Red on 36404190b: BE1 ×6, BE2 ×2 (10 → 12, 11 → 13), BE3 ×8. Green: `PASS conv basis entry — BE1 + BE2-BE3 browser`.
Also green: datahall-authority, conv-basis-drawer (100 hooks), conv-text-budget, cockpit-quiet, and probe 82/82.
