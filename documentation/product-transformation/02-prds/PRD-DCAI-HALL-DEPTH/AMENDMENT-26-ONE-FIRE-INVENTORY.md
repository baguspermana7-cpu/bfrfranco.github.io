# PRD-DCAI-HALL-DEPTH — Amendment 26: the fire inventory is built once

Owner: "Continue improve more, rancang prd detail" / "Jika sudah selesai lanjutkan yg lain" (2026-12-19). SEO ledger
row 8 (TBT), after Amendment 25.

## 1. Measurement (2026-12-19, HEAD 570fb4de4 = v3.138.1, local server, 390 x 844, 4x CPU, CPU profile median of 3)

After Amendment 25 the cockpit's main inline script fell from 518 ms to 319 ms inclusive. The next functions by
time:

| ms incl. | function | what it is |
|---|---|---|
| 127 | `auth.js placeLinks` | forced layout, needed for the next frame (A25 §1, not taken) |
| 124 | `mark` (datahallAI:15922) | the first layout read after load; it pays the page's first layout, not its own work |
| 123 | `fire-workstation.js init → boot` | builds the fire inventory, then evaluates and renders |
| 90 | `fire-points.js buildInventory` | the inventory itself, 51 ms of it `deepFreeze` |
| 67 | `fireInv` (datahallAI:8700) | the fire cards' counters build **the same inventory again** |

There are three callers of `RZDatahallAIFirePoints.buildInventory`, and all three pass the same geometry:

- `fireInv()` in the page (counters on the fire cards; A25 kept it eager);
- `boot()` in `fire-workstation.js`;
- `fireInventory()` in `hmi-payloads.js` (the fire sheet `dh-f-101`, on the fire tab; it caches only for itself).

The inventory is deep-frozen (fire-points law F1), so nothing can mutate it. Three builds of one immutable object
are pure waste.

The `mark` row was checked with an instrumented copy. At 390 px, all 17 spec grids return early (no columns),
and each call takes 0–3 ms. Its profile time is the first forced layout of the page, which some function must
pay. It is not taken.

## 2. Decision

`buildInventory` returns the remembered object for a geometry it has already built:

- the key is the **normalised** inputs (halls, length, width, rack rows, leak zones), so key order and unused
  fields do not split it;
- a small map holds at most 8 geometries (a page has one);
- an invalid geometry still throws before the cache is read.

No caller changes. `hmi-payloads.js` keeps its own one-entry cache; that cache now holds the shared object.

## 3. Laws

- **F1b (unit, `tools/test-datahall-ai-fire-points.mjs`).** The same geometry returns the same object (`===`),
  including with reordered keys and an extra field. A smaller hall still builds a different, smaller inventory.
  - Red on v3.138.1: "same geometry → the same frozen object, not a rebuild".
- **D8 (browser, `tools/test-dcai-deferred-panels.mjs`, ship gate).** At load, `fireInv()` and
  `RZDatahallAIFireWorkstation.inventory()` are the same object.
  - Red on v3.138.1: "D8 the fire inventory is not shared at load: two objects".
- **Unchanged:** fire-points F1–F13, the deferred-panels gate D1–D7, the full DC AI set, and 0 page errors.

## 4. Effect (interleaved, old tree 570fb4de4 vs new)

- **CPU profile (median of 3):**
  - `buildInventory`, inclusive over all its calls at load: 90 → 76 ms.
  - `fire-workstation boot`: 118 → 96 ms.
  - The fire tab no longer builds a third copy.
- **TBT, 6 + 6 interleaved runs:** old 864–995 ms, new 806–1,104 ms. **No measurable change**; the saving is
  below this harness's noise.

This amendment claims one inventory build and a gate that holds it there. It does not claim a TBT gain. Ledger
row 8 stays OPEN.
