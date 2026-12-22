# PRD-CONV-CRAH-INSTALLED: installed air handlers are fixed by design, not by load

Source row **E-H2**. Re-proven 2026-12-22 on 468077b74 + cp18:

- `js/conv-engine.js:1972` sets `crah_installed: crahRequired(m) + 1`. `crahRequired` is ceil(operating IT per hall / 130 kW).
- `:1975` sets `crah_n1_available_kw: crahRequired(m) × 130`, which also follows the load.
- At the adopted 7,500 kW/hall: 58 required, **59 installed**, 7,540 kW N+1. At the 10,000 kW/hall design: 77 required,
  but the installed count rises with load. A hall cannot grow air handlers when its load rises.
- Consumers: `datahall.html:1280` CRAH_TOTAL (draws the fleet, `:1387`), `:1365` maintCount, `:1477`, `:1553`;
  `js/conv/payloads.js:144`. On datahallAI the counterpart is a separate engine (not in scope).

## Decisions
1. `crah_installed` = ceil(design IT per hall / unit sensible) + 1 = 77 + 1 = **78** (N+1 on the design load).
2. `crah_required` and `crah_running` stay load-following, at 58.
3. `crah_n1_available_kw` = (installed − 1) × unit = 10,010 kW, the capacity with the largest unit out.
4. The datahall fleet draws 78 units: 58 RUN and 20 STBY. Check the floor geometry, text budget and point coverage.

## Laws
- CI1: the installed count does not change when the operating IT changes (perturb 5,000 / 7,500 / 10,000 kW per hall).
- CI2: installed = ceil(design / unit) + 1. Running = ceil(operating / unit). Running ≤ installed − 1 at design.
- CI3: browser datahall: the fleet count = 78, RUN = 58 = engine. No geometry, overlap or text-budget regression.
- CI4 (found while proving): the datahall "Maint" cell read installed − running, so it counted standby units as
  maintenance (1 at 59 units, 20 at 78). It now counts units in maintenance, which is 0.

## Executed (v3.142.1, engine 2.15.0)

`crahInstalled(m)` = ceil(design hall IT / unit) + 1, and the snapshot and `getFleet('crah')` both use it. N+1 available
= (installed − 1) × unit = 10,010 kW. Red on 468077b74: installed 40 / 59 / 78 at 5,000 / 7,500 / 10,000 kW per hall,
N+1 7,540 kW. Green: `PASS conv CRAH installed — CI1-CI2 + CI3-CI4 browser: 78 installed per hall at every load, 58
running at the adopted load`. Updated: the registry (formula, deps, method), `test-conv-plant-internals` (last tag
from the count), the datahall-space fixture `bb-np1sub` (one id, the intended value) and the manual rows. The floor
screenshots at 1440 and 390 px were read: 58 RUN, 20 STBY, Maint 0.
