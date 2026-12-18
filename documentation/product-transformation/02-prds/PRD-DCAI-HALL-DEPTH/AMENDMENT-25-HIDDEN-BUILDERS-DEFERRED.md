# PRD-DCAI-HALL-DEPTH — Amendment 25: four hidden drawings are no longer built at load

Owner: "Continue improve more, rancang prd detail" (2026-12-18). SEO ledger row 8 (TBT). Amendment 23 §1 said TBT
needs a fresh trace that names the builders on the critical path before any plan. This amendment is that trace and
the plan that follows from it.

## 1. Measurement (2026-12-18, HEAD 538418966 = v3.137.1, signed out, local server, 390 x 844, 4x CPU)

The devtools.timeline trace has 21 tasks over 50 ms. The longest is **714 ms**: one `ParseHTML` holding a 702 ms
`EvaluateScript` (159 ms of it `v8.compile`). That task is the cockpit's main inline script, which starts at line 1718.

Next, a CPU profile (sampled every 200 µs, median of 3 runs) breaks that script down. Its top level has 518 ms
inclusive. The children are:

| line | builder | ms (4x) | panel | what happens to it when the tab opens |
|---|---|---|---|---|
| 3901 | site SLD overview into `#elecOvC` | 143 | elec, hidden | hmi-v2 `mount('elecOvSvg','dh-e-001')` retires it |
| 8702 | `fireN` → the fire inventory | 74 | sidebar counters | still needed at load (v3.11.8) |
| 8713 | fire P&ID into `#fireC` | 40 | fire, hidden | `mount('fireSvg','dh-f-101')` retires it |
| 4272 | per-DH SLD (defines `drawDH`) | 34 | elec | drawing is already deferred (`drawHallSld`) |
| 8631 | security zones into `#secC` | 12 | net, hidden | `mount('secSvg','dh-n-104')` retires it |
| 8391 | WAN into `#wanC` | 6 | net, hidden | `mount('wanSvg','dh-n-102')` retires it |

At the load event the four hidden containers held 209,129 + 55,854 + 20,406 + 13,107 = **298,496 characters** of
SVG.

Other cost the profile shows, examined and not taken:

- `auth.js` `placeLinks` runs about 10–16 times per load, for 56–135 ms of forced layout. That layout is mostly
  needed for the next frame anyway. A change there would rebuild `auth.min.js` and touch every page for a small gain.
- `shell.js` `fit` takes 84 ms of self time. It is the bar's one layout read, and it is needed.
- `deskOK` (`applyAll`) takes 129 ms. It reads `innerWidth`, and the time is the forced layout that read triggers. The
  layout itself is needed.

## 2. Decision

Each of the four builders now waits in `RZDefer` behind its tab, using the pattern `__rzPaint_cool/rack/net/bms`
already use. A named IIFE queues itself on the first run and builds on the first `RZDefer.ensure(tab)`:

```js
(function __rzPaint_fire(){if(window.RZDefer&&!__rzPaint_fire.go){RZDefer.add('fire',function(){__rzPaint_fire.go=1;__rzPaint_fire();});return;} ...
```

Only the opening line of each IIFE changes. The tab handler calls `RZDefer.ensure(t)` after it marks the panel `.on`
and before the browser can paint, so the legacy drawing still exists when hmi-v2 mounts its sheet over it. That
keeps the fallback (a builder that throws restores the legacy drawing) intact. `replay-ui.js` drains every pending
id before a replay, as before.

The pieces that read these drawings are safe:

- the 4 s elec ticker is null-safe and tests `.pn.on`;
- the fire workstation paints `RZDatahallAIFireMimic` only while the fire panel is shown, and the mimic is defined
  when the builder runs;
- no external script reads `elecOvC`, `fireC`, `secC` or `wanC`.

The fire inventory stays eager, because the sidebar counters derive from it.

## 3. Laws (`tools/test-dcai-deferred-panels.mjs`, ship gate)

- **D1/D2:** `elecOvC`, `fireC`, `secC` and `wanC` are empty at the load event and stay empty with no click (12
  containers in all).
- **D3/D4:** opening the tab paints each container exactly once. The gate now activates the fire tab too; it did not
  before.
- **D5:** 0 page errors.
- **D6/D7:** hidden panels do not mutate, and active panels keep ticking.

**Red:** 12 failures on v3.137.1 — D1, D2 and D3 for each of the four containers. **Green:** clean after the change.
The first green run failed on `fireC`, and the cause was the gate, not the page: the gate never clicked the fire tab.

## 4. Effect (interleaved A/B, the same harness, old tree 538418966 vs the new tree)

| viewport | runs | TBT old → new (median) | longest task old → new | DOM at load |
|---|---|---|---|---|
| 390 x 844 | 6 + 6 | 1,237 → 1,047 ms | 568–821 → 460–516 ms | 7,853 → 5,552 |
| 1440 x 900 | 4 + 4 | ~1,410 → ~1,017 ms | 616–728 → 459–522 ms | 7,853 → 5,552 |

Every new run's longest task is below every old run's. TBT is noisy on this harness, so the claim rests on the
longest task, the DOM count and the gate. CLS is unchanged (0.010 at 390 px, 0.003 at 1440 px). Ledger row 8 stays
OPEN: TBT of about 1 s is still outside the good band. What is left is the parse and evaluation of the 1.39 MB
document itself.

## 5. Verification

- The full DC AI and Conventional gate sets.
- `tools/test-report-datahall-globals.mjs --fresh`, with the P09 global map regenerated.
- The page-weight ratchet (P1–P3).
- Screenshots of the elec, fire and net tabs after the click.
- A live probe after deploy.
