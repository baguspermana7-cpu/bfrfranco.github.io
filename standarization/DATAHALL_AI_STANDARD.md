# DataHall AI Dashboard Standard

> **Last reviewed: 2026-08-30** · Status: `ACTIVE` · Release: `v1.134.15`
>
> Canonical feature key remains `datahall-ai`; the implementation filename remains
> `datahallAI.html`. Access is root plus the explicit educator-role exception. A plain
> Pro session does not satisfy `page-access`.

> Patterns, conventions, and lessons learned for `datahallAI.html`

Last updated: 2026-08-30 (truthful first paint and responsive operator priority)

---

## v2.0.0 GB300 basis engine — page SWITCHED (was: v1.136.0 "built alongside")

**Status:** `datahallAI.html` now loads the GB300 basis engine as its authority. This section was
originally written when the engine existed only alongside the page (v1.136.0); Track A §A2b
(2026-09-06) completed the switch and this note is updated in place rather than left describing a
state that no longer exists.

**Owner decisions (2026-09-05):** IT 300–500 MW, four halls, NVL72-class racks at 100–140 kW or
newer; "500 MW" is RACK IT, not the total envelope; cooling basis "yang terbaik" = warm TCS,
dry-only heat rejection, so the `WUE 0.00` the cockpit already shows becomes true; nothing may be
tuned to reach a PUE ("jangan dibuat-buat").

**Files.** `js/dcai-model.js` (authored leaves only, every one with a `// source:` line and an
evidence class) + `js/dcai-engine.js` (pure; `window.DCAI_CALC.snapshot`, `meta.version 1.0.0`) +
`js/dcai-parameters.js` (generated registry twin, `window.RZ_DCAI_PARAMETERS`) are the current
authority, loaded via `<script data-datahall-model-authority>` / `data-datahall-calc-authority` /
`data-datahall-registry>` at pinned `?v=1.0.0`, spec version `gb300-500mw-2026-09-06`. The shared
`js/rz-basis-drawer.js?v=2.0.0` is loaded with `data-rz-registry="RZ_DCAI_PARAMETERS"` so the AI
page's basis drawer is the SAME component as the Conventional cockpits, not a page-local copy.

The GB200 pair `js/datahall-model.js` + `js/datahall-calculations.js` is **RETIRED, FROZEN and
STILL TESTED** — the ship gate refuses any byte change to them and `test-datahall-calc.mjs` keeps
proving 57/57. `datahallAI.html` no longer loads them at runtime; they remain on disk solely as the
tested retirement record and as the named "reference study" in the platform-comparison selector
(`baselineImpact: NONE` — it can never move the adopted GB300 numbers).

**Known open gap (tracked, not silently accepted):** the Tech Spec PDF builder
(`buildTechSpecHtml()`) and its §3.4–3.6 worked sections (per-domain power matrix, floor-loading
note, cable-schedule preview) have not completed their GB300 rewrite — they still use `rack-pos`
vocabulary, and `legacyView().eq.busway` does not publish the `selectedRatingA` /
`undersizedRatingA` fields those sections read, so Generate-Design PDF export currently throws
`Non-finite numeric input: NaN` and aborts. The Basis-of-Design PDF builder (`buildBodPdfHtml()`)
is fully rewritten and carries none of the retired vocabulary. See
`standarization/ACCURACY_VALIDATION.md` Rule 5 status note for the probe evidence
(`AI-Test-3a`, `TS-AI-1`).

**LV electrical grouping (new at GB300 — a per-rack SLD will not fit a hall of this size).** Each
1,439.64 m² hall (62 × 23.22 m since v3.118.0; 62 × 23.1 m from v3.114.0; 62 × 31 m before) is laid out as **20 rows × 22 racks in two banks of 10** (v3.0.0; it was
40 rows of 880 racks until the floor budget showed that hall could not hold its own CDUs and CRAHs).
Each row IS one **RPP group
of 22 racks** (`geometry.racks_per_row` 22, `geometry.rack_rows` 40, `geometry.rack_banks` 2, `geometry.rows_per_bank` 20, `geometry.racks_per_group` 22,
`geometry.rack_groups_per_hall` 40 → RG-01..RG-40 per hall, fed A+B). One group is
22 × 142 kW = **3.12 MW ≈ 4.7 kA at 400 V / PF 0.96** (`distribution.group_kw`,
`distribution.group_current_a`), which a **5,000 A busway trunk** carries
(`distribution.busway_trunk_a`, `distribution.busway_loading_pct`). This is the aggregation unit
every diagram (SLD L6, hall mimic row strips, BoD PDF per-group table) now draws instead of a
per-rack node — per-rack edges at this count would not fit any diagram legibly.

**Basis.** `facility.racksPerHall 440` × 8 halls × `facility.rackItKw 142` → `power.rack_it_facility_mw`
499.84 (`power.it_envelope` = `rack-only`; `power.nameplate_it_mw_label` 500 is a LABEL, never a
denominator — Rule 4). `power.total_it_mw` 539.05 adds fabric (`fabric.switchKw` 4 kW × 2/rack,
ASSUMED — the softest electrical input), OOB and a 2 % storage/management allowance.

**Why 142 kW is ADOPTED, not official.** The public GB300 NVL72 page prints no rack power. The
DGX SuperPOD GB300 RA publishes two bounds: 8 power shelves × 33 kW = 264 kW installed, and a
1.2 MW Scalable Unit of 8 racks = 150 kW/rack all-in. 142 kW sits inside both. With 33 kW shelves
`power.shelves_duty` is 5 and `power.shelf_redundancy_label` is **N+3**; `4+4` symmetric redundancy
is arithmetically unachievable (4 × 33 = 132 < 142) and `power.shelf_symmetric_redundancy_achievable`
says so rather than the page asserting it.

**Thermal chain (planes P00–P20, `design.planes.*`).** The economiser inequality is published on
BOTH sides: `p03_htw_required_c` = TCS supply − CDU approach (keyed to the SUPPLY plane, not the
return — using the return over-reports free cooling by ~10 K), `p02_dry_cooler_leaving_c` = ambient
+ dry-cooler approach, and `p04_free_cooling_margin_k` is their difference. At the adopted Jakarta
design day (34 °C DB) the margin is **exactly 0.0 K** — the design point sits ON the cliff
(`pue.free_cooling_cliff_ambient_c` 34). The 36 °C bin loses free cooling, the liquid path lands on
the chiller, and `equipment.chillers_running_worst_bin` is 142 against 36 at design. That is stated,
not averaged away.

**PUE, honestly.** `pue.design_day` **1.165**, `pue.annual_bin_weighted` 1.158, `pue.worst_bin`
1.250, `pue.gap_to_target` +0.045 against the 1.12 target. The largest non-IT term at design is the
AIR-path chiller (`pue.largest_non_it_term`), because everything outside the rack — fabric, OOB,
storage, UPS and distribution losses, aux — is air-cooled and routed through a chiller at a 46 °C
dry-cooled condenser. `meta.annual_evidence_class` is ASSUMED: `weather.bins` are shaped, not a TMY.

**Registry.** `data/dcai-parameters.json` (176 parameters: 131 derived, 0 slack, 45 authored) from
`tools/build-dcai-parameter-registry.mjs`, which perturbs every model leaf in BOTH directions
(×1.37 and ×0.73) at TWO operating points (design and half a kelvin past the cliff) and reads
provenance from the model file's own comments rather than a second hand-maintained copy. A third
kind `slack` exists for parameters no leaf moves at design but one moves past the cliff; it measured
zero here because the design point is on the cliff, so bidirectional probing reaches the regime
everywhere. Gates: `tools/test-dcai-engine.mjs` (181 assertions — identities, energy balance at
every bin, positive approach at every bin, the cliff step, perturbation response) and
`tools/test-dcai-parameter-registry.mjs` (schema, staleness, provenance, wiring, scope, semantics;
R7 "every parameter asserted" STRICT from day one; R8 "rendered" REPORTED until §A2b).

## v1.134.15 First-paint and mobile-foreground contract

- PUE, WUE, CUE, IT load, GPU count and NVL72-domain count render their exact governed value on
  first paint. Decorative count-up and delayed restoration are prohibited.
- At 1024 px and below, the telemetry spine begins compact and exposes a direct 40 px disclosure.
  Mobile and desktop preferences are independent; expanding the spine cannot create page overflow.
- The Basis of Design drawer owns the foreground while open. Public contract links yield, and fixed
  table layout plus explicit wrapping keeps values and source identifiers visible at 390 px.
- Shared authentication chrome follows the flat instrument register: no purple gradient, glow,
  glass treatment, decorative grid or neon selection fill.
- Automated rendering targets the unique `data-rz-cockpit-root="dc-ai"` identity. Only exact
  authentication overlay IDs may be removed; engineering dialogs remain intact and incomplete
  evidence must terminate the audit with a non-zero status.

## v1.134.14 Authority and cross-project boundary

- AI/HPC and Conventional remain separate authorities. Neither page may borrow a plausible
  value, cache, drawer registry entry, fallback literal, or study field from the other project.
- Every engine-owned consumer requires its governed version **and** complete schema. Missing,
  legacy, requested-version-mismatched, or same-version-incomplete payloads fail closed across
  first paint, scheduled refresh, KPI/sidebar duplicates, generated documents, shared drawers,
  and hidden controls.
- Conventional current authority is `CONV_CALC v2.0.0`: four halls, 30,000 kW current IT,
  43,500 kW facility load, PUE 1.45, and 2,000 installed rack positions (500 per hall).
  The 40,000 kW IT figure is the four-hall planning/design capacity only.
- UI copy uses **simulated**, **deterministic display refresh**, or **scenario state**. A timer
  does not make browser-generated values live telemetry.

## v1.130.0 Operator-workspace contract

This release adds evidence-oriented operator workspaces without replacing the established
P&IDs, SLD, rack diagrams, engineering model, or Scenario A calculations.

### Capacity boundaries (never merge these projects)

| Scope | Current/adopted basis | Study-only basis |
|---|---|---|
| DC AI/HPC | `DCAI_CALC v1.0.0` (spec `gb300-500mw-2026-09-06`): 8 halls × 440 GB300 NVL72 racks/hall = 3,520 racks; one rack IS one NVLink domain at **142 kW/rack**; rack IT 499.84 MW facility (`power.rack_it_facility_mw`, LABEL "500 MW" never a denominator), total IT 539.05 MW facility (the PUE denominator); 253,440 GPUs; PUE 1.165 design day; hall 62×31 m, 1,922 m², 32.5 kW/m² gross IT density, floor budget and air path both closed (`geometry.floor_budget_closes`, `geometry.fan_wall_fits`) | GB200 split-domain reference (RETIRED, frozen, `baselineImpact: NONE`): 4 halls × 3.564 MW IT; 27 logical NVL72 domains/hall, 2 physical rack positions/domain, 54 positions/hall, 66 kW/position, 14.256 MW facility IT. Kept only as a named comparison in the platform selector — it can never move the adopted GB300 numbers. |
| DC Conventional | `CONV_CALC v2.0.0`: 4 halls × 7.500 MW = 30.000 MW current simulated IT; 43.500 MW facility at PUE 1.45; 2,000 installed positions (500/hall) | 4 halls × 10 MW IT = 40 MW planning/design capacity. It is not current load or telemetry and requires Engineer-of-Record validation. |

Density means `IT load per hall / gross hall floor area`. The public field is
`hallItDensityKWPerM2`; the ambiguous `densityKWPerM2` name is retired.

### Alarm & Events workspace

- Source of truth: `js/datahall-ai/alarm-query.js`; presentation:
  `js/datahall-ai/operator-ui.js`.
- Composable filters: From/To, tag or point, system, severity, lifecycle, quality,
  analog comparator/value, previous/current discrete state, event, action, free text,
  plus validated nested AND/OR groups.
- Saved views and first-out are deterministic. First-out is grouped by stable incident
  identity, never by a collision-prone display string or a newly filtered subset. The UI
  intersects visible records with source `firstOutIds` provenance.
- Invalid filters clear stale rows, all local counters and stale detail, mark the form
  invalid, and disable export until a valid query succeeds. Query-result counters never
  write into the independently refreshed live BMS health KPIs.
- Export includes filter metadata, source first-out provenance, requested-by, and capture
  time. CSV output is a local browser download; it does not imply a historian connection.
  Formula-leading spreadsheet cells (`=`, `+`, `-`, `@`) are neutralized before download.
- Operational terminology follows the lifecycle direction of ISA-18.2 / IEC 62682.
  All shipped records are labelled simulated fixtures.

### Electrical semantic-state rule

- Source of truth: `js/datahall-ai/electrical-topology.js`; visual projection contract:
  `js/datahall-ai/electrical-visual-map.js`; four-second basis renderer:
  `js/datahall-ai/electrical-live.js`.
- Animation is a projection of evaluated edge state. CSS color or a legacy SVG class is
  never allowed to decide whether a conductor is energized.
- Every animated conductor binds to an exact topology edge or an explicit rack-edge prefix.
  Unknown conductors fail closed; known normally-open ties render `open`, not `energized`.
- Overview is a declared four-hall projection (216 physical positions). A DH tab is a
  one-hall projection (54 positions); hidden halls are `out-of-scope`, not silently painted.
- Each rendered segment exposes semantic state, evaluated source IDs, and topology edge IDs.
  Utility/generator transfer, busway trip, and rack-feed loss must be visibly traceable all
  the way through the selected hall to the rack-bank boundary.
- Scenarios must report rack service, redundancy (`2N`, `DEGRADED`, `LOST`, or
  `COMMON_SOURCE`) and a sequence-of-events timeline.
- De-energized conductors are quiet gray and non-animated. Feed A/B/generator colors are
  secondary cues; summary text and topology state remain authoritative.
- The live timer may jitter instrument readings such as voltage, current, SOC, temperature,
  or efficiency inside their stated simulation bands. It must never randomize IT/facility
  load, PUE, cooling/auxiliary basis, equipment count, or generator state. Those fields bind
  to `DHE` and the selected semantic scenario on initial render and every 4-second tick.
- Generator-pool state must be projected per unit, not copied from one aggregate flag. On a
  successful source-loss transfer the adopted N+1 basis is 7 RUNNING + 1 STANDBY; normal is
  0 RUNNING + 8 STANDBY, and a failed/unavailable pool fails closed at every installed unit.
  The reconciled heading must include the failed-unit count whenever it is non-zero.
- A live-render exception must invalidate every field owned by the renderer (hall IT/facility,
  auxiliary, cooling, generator units, pool summary and facility summary). Showing stale values
  beside only one error message is forbidden.

### CDU current-state rule

- Selected-hall current basis is **9 running / 12 installed**, 350 kW nameplate each,
  derived from `ceil(3,029.4 / 350) = 9`. Facility inventory is 48 installed across four halls.
- A current-state view must use `DHE.cduRunning`, `DHE.cduInstalled`, `DHE.liquidHeat`, and
  `DHE.tcsFlowTotal`; legacy 24-CDU / 22-pump labels are forbidden unless explicitly isolated
  and labelled as a separate study.
- Standby units remain visible and non-animated. A running CDU shows the engine-derived
  per-unit duty; plant-header flow cannot be multiplied into a selected-hall heat KPI.

### Fire cause-and-effect rule

- Source of truth: `js/datahall-ai/fire-cause-effect.js`.
- The FACP owns control authority. BMS/DCIM records and annunciates; it never becomes the
  releasing controller.
- Effects are zoned and can include notification, elevator recall, egress-door release,
  AHU/CRAH and smoke-control sequence, clean-agent preparation/release, zoned EPO, PA,
  fire-brigade/NOC notification, CCTV focus, and generator protection interactions.
- Clean-agent release fails closed: elapsed time alone is insufficient. Required proofs,
  permissives, abort/inhibit state, and reset authority are explicit data.
- A generic global building shutdown is forbidden; the engineered event/zone matrix decides.

### Fire workstation (Track A §A6, v2.3.0)

The fire tab is a WORKSTATION whose home screen is a point list, not a drawing (owner comment (5),
doc-27 §5.6, doc-24 §8, doc-08). Sub-tabs `points → zones → mimic → cause & effect` under one scoped
strip (`.fire-tabs .ft`, panels `.fp` — never `.et` / `.ep`: the electrical strip's handler is
document-global). Ids `fire*` / `fp-*` are reserved.

- **Content lives in `js/datahall-ai/fire-points.js`** (DOM-free, deep-frozen, no clock, no die roll):
  the point inventory is generated from the engine hall geometry × ADOPTED NFPA 72 spacing (9.1 m spot
  smoke on two cross-zoned loops, 15.2 m listed heat, 7.5 m aspirating port) for every hall — counts are
  formulas and are DECLARED, never hooked: the engine publishes no fire quantity. Ids are
  `DH-01-Z05-SD1-03`, `DH-01-VD-2`, `DH-01-MCP-N`, `DH-01-Z09-EPO`; a VESDA unit is one point serving
  three zones. EPO exists only in electrical-room zones (Tech Spec §6.9); the exits carry manual call points.
- **Isolation rules are the content.** `isolate / restore / extend` are pure functions on a register:
  life-safety points (MCP, EPO, release, abort) are never isolable; nothing is isolated while the FACP
  is in alarm; owner, a reason ≥ 10 characters and an explicit expiry (2h/8h/24h/72h) are required; an
  isolation may be extended twice. Dropping a clean-agent zone below **two independent detection means**
  is not refused — it is a consequence the operator must acknowledge, after which the zone is IMPAIRED,
  its release is inhibited (`CE-SUPPRESSION-ARMED` row inhibited, the `inhibited` release interlock set)
  and a FIRE WATCH is raised page-wide. An expired isolation stays isolated and raises its own record.
- **Every action is a record** in the alarm-query schema (`system:'fire'`, `quality:'simulated'`,
  `scenario:'training'`), appended to the Alarms workspace through
  `RZDatahallAIAlarmWorkspace.appendEvents()` — the workspace IS the isolation log (saved view Fire).
- **One snapshot per 4 s tick.** `evaluate(inventory, register, run, tick)` feeds the point list, the
  zone tiles, the summary strip, the page-wide banner (`#fireImpairmentBanner`, outside `.mn`, above the
  tab bar — doc-27: fire/leak alarm overlays every page), the sidebar counters, the alarm-strip terms
  (`rules()`: confirmed fire / discharge / EPO active / wet leak = critical; impaired zone or expired
  isolation = warning; maintenance = isolated count), the mimic painter (`RZDatahallAIFireMimic.paint`),
  the equipment payloads (`ctx.fire`) and the cause-and-effect input (`elapsedSeconds`, `runtimeRows`,
  `interlocks`). The tick is the sim tick, so `window.__rzSimTick` pins everything.
- **The register is a TRAINING register in this browser** (localStorage `dhFireIsolationRegister`,
  versioned, discarded with a record when it fails validation; `Clear register` empties it with a
  record). No command leaves the page (FR-40); the FACP stays the authority.
- **The isolation dialog is the only modal** (`#fireIsoDialog`, a DHModal panel): owner, reason, expiry,
  the consequence preview from `previewIsolate`, an acknowledgement checkbox. Restore is a one-click
  action with a confirm line in the inspector. Life-safety points show the action DISABLED with the
  reason, never hidden. Inspector actions beyond "Open equipment HMI" are `payload.actions.custom[]`
  resolved through `window.RZDatahallAIInspectorActions` (see INSPECTOR.md).
- **Agent label** follows doc-30 §10.5: `clean-agent suppression — project selection pending`
  (`RZDatahallAIFirePoints.AGENT_LABEL`); no design concentration is printed on an operator surface.

Gates: `tools/test-datahall-ai-fire-points.mjs` (F1–F12: formula counts, refusals, the two-means chain,
record validity with the workspace fixture, tick expiry, static clock/random scan, purity, C&E plumbing,
stage model, persistence validation) and `tools/test-datahall-ai-fire-runtime.mjs` (R1–R12: scoped
sub-tabs, isolate through inspector + dialog, life-safety refusal, impairment → banner on another tab +
strip + sidebar, C&E BLOCKED, restore, determinism, staged run, ESC, no random, persistence, walker
clean). The workstation views are `kind:'html'` entries of the tab set: coverage walks them as rows.

### Shared Design Studio

- `js/rz-design-studio.js` and `css/rz-design-studio.css` provide one accessible modal
  contract for both DC types: labelled dialog, keyboard trap, Escape, overlay close, and
  focus return.
- Default scope is always the locked current design. Study appendices require an explicit
  operator selection.
- A generated document captures one immutable engine snapshot and records document type,
  scope, revision note, capture time, and provenance. Study data is appended; it cannot
  write into either calculation engine.

### Required regression gates

```text
node tools/test-datahall-ai-alarm-query.mjs
node tools/test-datahall-ai-rack-density.mjs
node tools/test-datahall-ai-cdu-basis.mjs
node tools/test-datahall-ai-electrical-topology.mjs
node tools/test-datahall-ai-electrical-live.mjs
node tools/test-datahall-ai-fire-cause-effect.mjs
node tools/test-datahall-ai-operator-ui.mjs
node tools/test-datahall-ai-operator-runtime.mjs
node tools/test-datahall-ai-electrical-visual-map.mjs
node tools/test-datahall-calc.mjs
```

Browser evidence must cover desktop, tablet, and 390 px; normal pointer navigation; modal
focus return; internal table scrolling; zero document overflow; and no uncaught page error.

### Lessons learned

1. A data-model field rename can silently render `NaN`; integration tests must assert the
   public property name and a real rendered number.
2. Monolithic SVG pages can contain duplicate DOM IDs across unrelated panels. New
   workspaces must reserve unique prefixes (`alarm*`, `electrical*`, `fireCauseEffect*`, `fire*` / `fp-*`).
3. A sticky header can cover a non-sticky tab rail after the page scrolls. Desktop stacks
   header + rail; narrow layouts keep a bounded horizontally scrollable rail.
4. Hardware-generation comparisons are reference studies until the owner/EoR adopts a new
   baseline. Newer does not mean current.
5. A vendor-style `72×1` label cannot be attached to a project-specific two-position split
   baseline. Keep the adopted project basis and vendor reference studies visibly distinct.
6. Role-wide animation fallback can make dead conductors look live. Exact edge mapping plus
   scenario parity tests are required before a topology animation is accepted.
7. A visually correct initial SVG can regress four seconds later when an old telemetry timer
   rewrites engine values. Exercise the scheduled callback and assert the post-tick DOM, not
   only first paint.
8. Mixing facility plant inventory, selected-hall terminal equipment, and a discarded legacy
   design produced a false 24-CDU current state. Every equipment count must carry its scope and
   derive from one adopted basis.

## File Structure

- **Primary HTML shell**: `datahallAI.html` (legacy monolith; new pure data modules live in `js/datahall-ai/`)
- **3 script blocks**: 1 main (bulk), 1 auth/root-gate, 1 cookie/scroll
- All SVG rendering is done via IIFEs that build SVG string and assign to `el.innerHTML`
- Tab-based navigation includes dedicated `p-alarms` alongside the existing dashboard, hall, room, rack, cooling, electrical, network, fire and BMS panels.
- **Auth gating**: Root OR educator-role exception (body.locked + .root-gate overlay), shared auth/feature flags loaded externally
  - `page-access` is root-only; `role=educator` is admitted explicitly. Plain Pro, demo and free remain locked.
  - `ag()` called at 60ms, 550ms, 1600ms timeouts + on `rz-auth-change` event
  - Gate message must reflect the canonical root-or-educator policy.
- **Building tab sub-navigation**: Isometric 3D overview → click floor → 2D floor plan detail (back button)

## SVG Rendering Pattern (IIFE)

Every tab's SVG follows this pattern:

```javascript
$('tabSu').textContent = 'Summary text...';
(function(){
  const el = $('tabC'); if(!el) return;
  let s = '';
  // Build SVG string using helper functions
  s += bx(x,y,w,h,color);    // rect box
  s += tx(x,y,text,color,size,anchor,bold);  // text label
  s += fl(x1,y1,x2,y2,color,class,opacity,strokeWidth); // flow line
  s += symCB(cx,cy,color,closed);  // circuit breaker symbol
  s += symTX(cx,cy,color);         // transformer symbol
  s += symUPS(cx,cy,color);        // UPS symbol
  s += symGen(cx,cy,color);        // generator symbol
  s += symMeter(cx,cy,color,label); // metering symbol
  el.innerHTML = s;
  // Live update interval
  setInterval(()=>{ /* update live IDs */ }, 3000-4000);
})();
```

### Key Rules
1. **IIFE isolation**: Each tab SVG is a self-contained IIFE
2. **String concatenation**: Build entire SVG as string, assign once via `innerHTML`
3. **Helper functions** are defined globally (lines ~577-601), not inside IIFEs
4. **Live values**: Use `class="lv"` on text elements, unique `id` attributes, updated by `setInterval`
5. **Tooltips**: Use `data-tip="..."` attribute on `<g>` wrappers — tooltip system reads these on hover
6. **Animated flow**: CSS classes `fR` (flow right), `fL` (flow left), `fU` (flow up), `fD` (flow down)
7. **Color variables**: `var(--o)` orange, `var(--g)` green, `var(--r)` red, `var(--b)` blue, `var(--c)` cyan, `var(--p)` purple, `var(--pk)` pink

## SVG viewBox Sizes

| Tab | viewBox | Notes |
|-----|---------|-------|
| Data hall (hSvg) | 1200 720 | v3.21.0: the whole 62 x 31 m room at one scale (17 px/m) |
| Rack (rackSvg) | varies | Per-rack detail |
| Cooling (coolSvg) | 960 750 | Full P&ID |
| **Electrical (elecSvg)** | **960 3800** | Full facility SLD — very tall, scrollable |
| Network (netSvg) | 960 520 | Fat-tree topology |
| Fire (fireSvg) | 960 580 | Detection & suppression |
| BMS (bmsSvg) | 960 480 | BMS/DCIM architecture |

## Hall plan contract (v3.21.0 — supersedes v3.3.0)

Owner, on the phone (2026-10-13): *"Jelek sekali dan nggak sesuai aneh cdunya mana, crah utk residual
air gimana. Designnya sangat kurang immersive"*, then *"Harus super immersive, intuitive dan keren
tampilannya. Modal2 saat click harus tetap ada dan improved accurate"*. Layout choice: **"Ikut engine"**.

### The room is the ENGINE's room

The engine budgets a 62 x 31 m hall: two 13.2 m row banks plus the 4.6 m cross aisle are exactly the
31 m width, and ten 3.1 m rows are exactly 31 m of the 62 m length. The other 818 m2 is the
mechanical zone: CDU gallery (220 m2), air plant (450 m2), spare (148 m2). The v3.3.0 drawing drew
the rack field only, put the CRAH units on the walls the rows already touch, and put the CDUs in the
egress aisle. Now:

| zone | position | footprint source |
|---|---|---|
| rack field | west 31 m; bank A north, cross aisle, bank B south | engine geometry leaves; pair = cold 1.2 / rack 1.2 / hot 2 x 0.7 / rack / cold |
| cross aisle | full 62 m; TCS headers N (bank A) + S (bank B), leak rope, cold supply | engine `cross_aisle_m`; kept CLEAR of equipment (egress) |
| CDU gallery | first 7.8 m of the mechanical zone, two lines, both blocks | CHx1000 0.9 x 1.9 m + 1 m access each end (model comment), one glyph per installed unit |
| air plant | next 18 m, six 3 m gallery lines, units at frontage pitch | `airPlantDepthM` 3 m; one glyph per installed CRAH, fans spin only on duty units |
| spare | the remainder | prints the engine's `floor_spare_m2` |

**ONE scale**: `SC` px per metre on both axes. Every element is placed in metres and converted once.

### Both heat paths, end to end

* Liquid: rack cold plates, then the rear-face row manifold (supply and return, period = the row flow),
  then the TCS header, the gallery riser, the CDU plate HX, and HTW from the east wall to the dry coolers.
* Residual air (`heat.air_hall_kwth`, about 26 % of hall IT, not "15 %"): CRAH discharge west into the
  cross aisle, then into every cold aisle, through the rack fronts into the contained hot aisle (drawn
  as a red circled dot: air rising out of the plane), then the ceiling plenum, then the CRAH coil on CHW.
* The header states both, with engine numbers: LIQUID kWth to n CDU, RESIDUAL AIR kWth to n CRAH.

### Layers, not clutter

Thermal / Airflow / Liquid / Leak / Overhead chips (`#hallLayers`). State lives in ONE attribute on
the svg root (`data-hp-hide`, `data-hp-flash`), never in classes on children: `js/rz-svg-legible.js`
rescales on any class change under `<body>`, and a rescale resets the pan. "Go to" chips scroll the
pan container to the rack field, the CDU gallery or the air plant: on a phone those are off screen.

### Modals stay, and say what the engine says

Click opens the equipment HMI, Shift+click or right-click opens the inspector, and hover shows the
SAME payload the HMI and the inspector render, so the three cannot disagree. Standby units
(n > duty count) print zero flow, duty and fan or pump speed, and say STANDBY in the chip, header and
mode tile. CRAH duty is the engine per-unit duty. CHW flow is derived from it; return air is the
engine plane p11. A CHx1000 has no fan, so the tile is pump speed.

### Aisle instrumentation

Three points per aisle in both banks, ids `H{pair}{point}t` / `C{pair}{point}t`, each with its own
`RZ_SIM` seed key. The heat map colours each segment from its own reading (`hallHeat()`), so colour
compares across the hall.

### Measuring legibility on this page

* The gate floor is **8.5 effective px** — authored viewBox units × the render scale, not the
  `font-size` attribute. At the hall's 1.304 scale a `font-size="2.9"` label renders 3.8 px.
* `audit-legibility` lists `datahallAI.html` in `MONITOR_PAGES`: reported, **not gating**. Treat a
  clean run as no signal for this page; read the NOTE line.
* **HTML text holds the same floor (v3.117.6).** No visible HTML text on any tab is under 8.5 px computed, at
  1440 and at 390. New small text is 9 px or more. `tools/test-dcai-text-floor.mjs` gates the 10 tabs at rest;
  it does not open dialogs or tooltips, so author those at 9 px too.
* **A dialog is above the inspector (v3.117.12).** The inspector (`aside.rz-inspector`, z-index 9999) stays open
  under an equipment dialog but must never cover it: `css/datahall-ai-operator.css` lowers it to 140 while a
  `.dh-modal-host.show` or a visible `.hmi-modal-back` exists. A new dialog host needs the same rule.
  `tools/test-dcai-inspector-under-modal.mjs` hit-tests every dialog opened from the inspector at 1440 and 390.
* **A dialog is clear of the cockpit bar, and a hit test must lift `inert` (v3.117.14).** The cockpit bar is
  z-index 1000. A dialog with a lower z-index must start under the bar (48 px) on every width. The page behind a
  dialog is `inert`, and `elementFromPoint` skips inert content: remove the attribute for the measurement and put
  it back, or the test cannot see the bar. On a phone a dialog is one column: a side panel goes under the drawing,
  a toolbar scrolls inside itself, and a panel that folds keeps its own toggle in view.
* **A dialog's sheet toolbar is two rows on a phone (v3.117.16).** At 600 px or narrower the drawing bar inside a
  dialog wraps: row one is the sheet number and the Find list, row two is the zoom buttons and Shade. One row left
  the Find list 15 to 68 px wide and put Shade off screen. The spacer `.hmi-sp` is the row break (`order: 2`,
  `flex: 0 0 100%`). The MV single-line results toggle is turned a quarter turn there, because the panel sits under
  the drawing. Gate: `tools/test-dcai-inspector-under-modal.mjs` IM7 (no sideways scroll, Find at least 96 px).
* **A block placed in the inspector takes the inspector's type (v3.117.18).** A block built for another surface
  (the sequence of operations from `js/conv/sequence-view.js`) is restyled where it is attached: its heading is the
  inspector's section heading (`.rz-inspector-sec`, 10 px caps), its control label is 11.5 px. A count of a thousand
  or more in its note is grouped (592,712 kWth). Gate: `tools/test-dcai-setpoints.mjs` D11.
* **The declutter pass leaves live regions alone (v3.117.20).** `declutter()` in `js/datahall-ai/hmi-v2.js` moves
  captions and eyebrows into the heading's tooltip. A line inside an `aria-live` region is state, not explanation,
  and stays on the sheet: the pass had hidden both lines of `#electricalPathSummary` (scenario health and
  `3520/3520 racks served`), which left a 72 px empty box on the Electrical tab at every width. A test for shown
  text reads `innerText`, never `textContent` (hidden text counts there). Gate: `tools/test-electrical-bms.mjs` E5.
* **Records before filters up to 800 px; the active tab is in the strip (v3.117.37).** The alarm filter fold is
  closed on a fresh load at 800 px and under (was 480 px). Whenever a tab becomes active, by a tap, a link or a
  script, its button is centred in the tab strip with `scrollLeft` (never `scrollIntoView`: the page must not
  move). Gate: `tools/test-dcai-alarm-filters-phone.mjs` AF9 and AF10.
* **No empty area; one card per subject (v3.128.1).** Spec cards flow down balanced columns
  (`.dh-specwrap > .gr`, ≥ 280 px), never a grid row as tall as its tallest card; a card may continue in the next
  column between two rows. A subject has one card on a tab; when two builders describe it, keep one and move every
  figure the other held. The DC Dashboard fills the scroll area. A detail box is as tall as its text. Gate:
  `tools/test-dcai-no-empty-area.mjs`.
* **A continued card says what it is (v3.129.1).** When a spec card breaks across columns, each
  continued part starts with a heading row carrying the card's title (`tr.dh-cont`, aria-hidden). Insert such rows
  with the grid held at its balanced height (`column-fill: auto`), never into balanced columns (they re-balance and
  the break can vanish). A drawing's repeated members spread over the sheet; a button group beside filters takes its
  own width. Gate: `tools/test-dcai-no-empty-area.mjs` NE8–NE11.
* **A line meets a symbol at the edge that faces it (v3.133.1).** Never at its centre and never through the
  port on its far side: the letters drawn inside it (HMI, TT, TIC, an ANSI number) stay clear. A panel bubble with three
  letters is 44 units. Gate: `tools/test-dcai-line-clear.mjs` LC1 + LC7.
* **A spec value reads as text (v3.132.2).** In a spec card the label column is as wide as its words and never
  wraps; the value is a left-aligned inline-block (`.dh-v`) so a wrapped value reads as a block and a one-line value
  stays on the right; the evidence dot rides the value's first line, outside the text flow. Gate:
  `tools/test-dcai-spec-values.mjs` SV1–SV6.
* **A drawn line never runs through a word (v3.130.1).** A DC AI sheet sets `dodge`; the shared renderer
  (`js/rz-hmi-sheet.js` `dodgeAll`) moves a tag stack, note or zone name that an edge crosses or touches (clearance:
  half the drawn tube with its shadow + 1.5 units) to the first free place beside its symbol; lines and symbols never
  move. Draw a tier's tags on one side. Gate: `tools/test-dcai-line-clear.mjs` LC1–LC6.
* **One figure per telemetry-spine row (v3.126.3).** A rail value cell (left rail, Dashboard right rail)
  prints one figure on one line: a count over a count, a count × rating, or a facility count. Duty, redundancy,
  model and per-hall breakdowns are the cell's `title` tooltip, from the same engine fields; the cell stays a basis
  button so a tap opens the drawer on touch. Gate: `tools/test-dcai-spine-tooltips.mjs`.
* **A basis cell is filled; a panel is never empty (v3.123.1).** Every `[data-basis-param]` cell carries
  `data-dcai-fill` (or its own writer) and reads its engine value; "—" only where the engine value is `null`. A box
  whose children are all hidden by the declutter pass is not drawn; a box holding its own text stays. Gate: `tools/test-dcai-basis-cells-filled.mjs`.
* **A live panel is repainted on entry (v3.121.1).** A panel whose values come from a periodic tick is ticked once
  when its tab opens (`elec`, `dash`, `fire`, `hall`), so no tile reads "—" while the reader waits for the next
  interval. Gate: `tools/test-dcai-hall-tiles-entry.mjs`.
* **A drawing on a tab is in the register (v3.120.2).** Every SVG drawing a DC AI tab shows with 10 or more labels
  is named in `tools/lib/cockpit-tabs.mjs`, so the collision, clip and legibility gates measure it; a drawing missing
  there is unmeasured, and unmeasured reads as clean. Rail rows keep 6 px between label and value. Gate:
  `tools/test-dcai-drawing-coverage.mjs`.
* **A state is an attribute and is bound (v3.119.1).** On the dashboard rails a status word is written by its
  source (the fire workstation) and carries `data-state` ok, warn or crit; only `[data-state]` is coloured. No
  status word is typed in the markup, and no colour class marks a state. Fire is critical at ALARM, ARMED,
  DISCHARGED and LOCKOUT, on the rails and in the status bar alike. Words with no state model behind them (the
  network words) are text in the text colour. Gate: `tools/test-dcai-dash-rails-state.mjs` RS1 to RS4.
* **A number carries no colour that is not a state (v3.118.2).** On the DC Dashboard and the KPI strips a value is
  drawn in the text colour and a callout border in one grey. The one coloured number is the alarm count, which
  reads Critical + Warning from the status bar's own rules and takes `data-state` crit (red), warn (amber) or ok
  (green). No count on the page is typed. Gate: `tools/test-dcai-dash-state-colour.mjs` DS1 to DS4.
* **A dialog is titled with the item that opened it (v3.117.35).** A rack opens "Rack R<row>-<position> — typical
  GB300 NVL72 rack" on the whole elevation, never a part's dialog. A drawing that is one typical unit says
  "typical" in the title. Gate: `tools/test-dcai-dialog-contrast.mjs` DX5. The drawing inside carries that rack's
  own tags (LD-R01-22, R01-22-CT-01 …; v3.133.5, DX6); only the Rack tab draws the typical rack, R07.
* **Text inside the drawings meets 4.5:1 too (v3.133.6).** Every svg label of every tab, both themes, is measured
  against the pixels painted under it (`tools/test-hmi-text-contrast.mjs --only=dc-ai`). Text over a picture
  (the dashboard photo callouts) is measured the same way at 1440 and 390 px (HT4, v3.133.7): a callout keeps its
  own dark chip, never bare text on the photo.
* **A dialog opens on its item (v3.117.34).** When a dialog selects one item of a drawing, that item is scrolled
  to the centre of the drawing's box (`scrollIntoView` with `inline: 'center'`), never `nearest`: on a phone
  `nearest` stops with the item on the box edge. Gate: `tools/test-dcai-dialog-contrast.mjs` DX4 at 390 px.
* **What a click opens meets 4.5:1 too (v3.117.32).** A dialog title is ink (`--t1`), never an equipment family
  colour: colour means state only. The shared inspector is see-through (`rgba(15,23,42,0.97)`), so its text is
  chosen against the surface composited over a light page as well (`#161e30`). The light `--g` is `#14743a`,
  checked on tinted surfaces (`#d6ece3`, `#e7eaee`) and the four light surfaces. Gate:
  `tools/test-dcai-dialog-contrast.mjs` (`--theme=dark` and `--theme=light`): inspector of every equipment class
  on its six tabs, then its dialog.
* **Tablet widths (601 to 1100 px) keep the floor on the first screen (v3.117.30).** The hall bar wraps instead of
  cutting the totals line; the KPI tiles are a grid of two rows from 601 to 800 px; a hidden floor tag is held to
  its column width (`visibility:hidden` still makes scrollable overflow, and scroll snap then moves the floor);
  an edge check measures against `.fp-canvas`, not a box that stays still while the content scrolls. Gate:
  `tools/test-dcai-visible-at-rest.mjs` VR10 at 680, 768, 900 and 1100 px.
* **Dark theme text meets 4.5:1 too (v3.117.28).** The dark `--p` (the grey of maintenance and neutral values) is
  `#7b8ba1`, chosen against the lightest dark surface (`--bg3` `#1d1f24`, 4.75:1). A dark token used for text is
  checked on all four dark surfaces (`#0b0c0e`, `#0f1012`, `#15171a`, `#1d1f24`). Gate:
  `tools/test-dcai-light-contrast.mjs --theme=dark` (same law as the light run; it measures all rendered text of
  each tab; LC3 (v3.133.4) repeats it with the tab scrolled to its end and every closed fold open. Dialogs
  are `tools/test-dcai-dialog-contrast.mjs`; drawings are not measured).
* **Light theme text meets 4.5:1 (v3.117.26).** The light theme tokens in `datahallAI.html`
  (`[data-theme="light"]{…}`) are chosen against the darkest light surface they sit on (`--bg3` `#e2e8f0`), not
  against white: `--p` `#566579` (4.82:1) and `--c` `#0c6d88` (4.79:1). A new light token is checked on all four
  surfaces (`#ffffff`, `#f8fafc`, `#f1f5f9`, `#e2e8f0`) before use. Gate: `tools/test-dcai-light-contrast.mjs`
  LC1 (computed colour against the nearest solid background, all rendered text of every tab at 1440 and 390 px)
  and LC3 (the same with the tab scrolled to its end and every closed fold open, v3.133.4).
* **Chips over a picture are laid out in groups (v3.117.24).** A chip placed alone in percent takes no account of
  its neighbour's size, so a narrow picture puts one chip under the next. The DC Dashboard photo has three groups
  (`.dc-col--l`, `.dc-col--r`, `.dc-row` in `#dcCallouts`); at 600 px or narrower the right column hangs from the
  right edge and the bottom row spreads its four chips. A chip's value never wraps (`white-space: nowrap`). Red is
  a state colour: a chip that carries no state (Seismic zone, a site fact) is neutral. Gate:
  `tools/test-dcai-dash-callouts.mjs` DK1 to DK4 (pairwise rect overlap, inside the photo, value inside its chip).
* **A value is never cut on a phone (v3.117.22).** A tooltip does not exist on a touch screen, so "one line, full
  text in the tooltip" hides the value there. At 600 px or narrower a line that carries numbers wraps
  (`.dh-sum` beside the view switch: `IT … kW · Liquid … kWth (… %) · Air … kWth`, three lines at 390 px); an
  ellipsis is allowed only where the full value is also on the sheet. Gate: `tools/test-dcai-visible-at-rest.mjs`
  VR4b (`scrollWidth` against `clientWidth`, the three names in `innerText`, no overlap with the switch).
* **A gate polls for a state (v3.117.22).** After it plants a value a gate reads the page until the expected state
  arrives, with an upper limit (8 s in `tools/test-dcai-station-alarms.mjs`), and then asserts as before. A fixed
  wait (900 ms) failed three gate runs on an unchanged tree under load. The poll must stay able to fail: prove it
  red with a planted wrong value.
* **Data before filters on a phone (v3.117.20).** A filter form of more than a few fields folds away at 480 px or
  narrower (`<details>`, closed at start, summary `Filters N in use`), so the first record is on the first screen.
  Wider than a phone the fold is open and has no summary. "On the first screen" is proven by a hit test, not by a y
  value: a panel that scrolls inside itself can clip a row that is inside the window. A closed `<details>` keeps
  non-zero rects for its content; use `checkVisibility()`. A table caption in a sideways scroll box keeps the box's
  width and stays put while the columns scroll (`container-type: inline-size` on `.rz-ops-table-wrap`, caption
  `position: sticky; left: 0; max-width: 100cqw`): a caption as wide as its 920 px table showed 356 px of its
  sentence. Gate: `tools/test-dcai-alarm-filters-phone.mjs` AF1 to AF8.
  PRD: `documentation/prd/datahall-ai/PRD_BMS_OPERATOR_HMI.md` §5.
* Overlap must be measured with **`getBoundingClientRect()`**, never `getBBox()`. getBBox ignores
  `transform`, so it reads a rotated label at its unrotated position — it reported 34 collisions
  where the reader sees 2.
* Density is the defect, not font size. Space came first (bank captions rotated into the left
  margin, CDU caption moved east of its band, CRAH id merged onto one line with its unit count);
  only then could the readouts reach the floor **with the overlap count unchanged**.

## Hall count and building stacking (v3.21.3)

The engine owns HOW MANY halls there are (`facility.halls`, 8 since 2026-09-09). The page owns
WHERE they sit, in exactly one place: `window.HALL_LAYOUT` in `datahallAI.html`.

- Rule (ADOPTED, declared on the drawing): two halls per level, North wing then South wing, from
  Floor 2 up. Floor 1 is the MEP ground floor; the roof carries heat rejection. 8 halls = Floors 2-5.
- Everything that names a hall or a floor reads it: the hall switcher (one button per engine hall),
  the sidebar location, the building elevation (one slab per hall level), the per-level floor plan
  (`renderHallLevel`, which replaced the copy-pasted `renderFloor2`/`renderFloor3`), the per-hall SLD
  tabs, the SLD overview columns and the KPI cards.
- Never type a hall list (`['DH-01',...,'DH-04']`) or a floor name. A new hall count must change
  nothing but the engine leaf.
- Per-hall SLD sheets are cloned from the DH-01 template at load and DRAWN ON FIRST OPEN
  (`window.drawHallSld`). Eight 2,400-unit sheets built up front is the hidden-panel cost removed
  in v3.11.7.
- Line ids and scopes in `electrical-visual-map.js` accept halls 1-9. Before v3.21.3 they matched
  `[1-4]`, so DH-05..DH-08 fell back to hall 1's scope. `test-datahall-ai-electrical-visual-map.mjs`
  asserts dh05..dh08 are halls (proven RED on the old patterns).
- OPEN: the building footprint is still the retired 72 x 48 m grid, captioned as such. Two 62 x 31 m
  halls on one level need at least 62 x 62 m before any corridor; the site re-grid is its own change.

## Hall layout — the hyperscale liquid hall (v3.21.7)

The owner rejected the v3.21.0 arrangement: 90 CRAHs in six lines in the middle of the room, the
CDUs in an east gallery, and cold air travelling 31 m down a cross aisle. The hall now follows the
pattern of the GB300 reference designs (Vertiv 360AI RD0019: perimeter CHW fan walls plus
liquid-to-liquid CDUs; Schneider GB300 NVL72 hall). From north to south, each band from the engine:

| band | depth | engine |
|---|---|---|
| fan-wall gallery N | 3 m | `geometry.airPlantDepthM`; 45 modules at `fan_wall_module_pitch_m` |
| rack field | 13.2 m | 20 rows × 22 racks, rows north–south at 3.1 m pitch = the 62 m length |
| CDU line | 4.02 m | `cduLineDepthM`; 1.12 m aisle at the row ends (`rowEndAisleM`: TCS headers overhead, leak rope, egress), the CDUs, 1 m aisle (HTW, busway, trays) |
| fan-wall gallery S | 3 m | as N |

- **No service corridor (v3.114.0, Amendment 9, owner 2026-11-26).** `crossAisleM` = 0 and the hall width = the width stack, 23.1 m (`width_stack_slack_m` = 0), so the hall is 62 × 23.1 m = 1,432.2 m² (was 62 × 31 = 1,922 m² with a 4.6 m corridor and 3.3 m of empty floor). IT density rises from 32.5 to 43.6 kW/m². Gate `tools/test-dcai-no-corridor.mjs` (NC2, NC3) and `test-dcai-engine` NC1.
- **The row-end aisle is 1.12 m (v3.118.0, Amendment 11, owner 2026-12-05).** `geometry.rowEndAisleM` = 1.12: the walkway along the row ends takes the corridor width for an occupant load of 50 or more, 44 in = 1,118 mm (IBC 2021 §1018.5 and the corridor table; this hall is 52 occupants at 300 ft² gross each). The CDU line is 4.02 m (1.12 + 1.9 + 1.0), the hall is 62 × 23.22 m = 1,439.64 m², IT density 43.4 kW/m². Every drawing reads the aisle from the engine (`geometry.row_end_aisle_m`); no drawing types it. NFPA 101 (2012) 7.3.4.1 and the Indonesian rules (Permen PU 26/2008 3.10.3.3.1, 915 mm; Permen PUPR 14/2017 A.3.a, 92 cm) checked v3.135.1, 1.12 m clears them (RA2); the occupancy chapter of a real site is not. Gates: `test-dcai-engine` RA1, `test-dcai-no-corridor` NC2 (CDU face = the engine aisle ± 0.03 m).
- **Visible at rest (v3.116.0, Amendment 10, owner 2026-11-27).** The floor opens on Thermal (a stored lens wins). Thermal prints every station's reading under its point; below 1000 px only the warmest inlet per row pair. A pair's half of the cold aisle takes its worst inlet's state (warn/alarm); at normal, and on the hot aisle, the tint is the supply/return liquid identity, never a state colour. Thermal and Cooling print FAN WALL N/S (run, SA, RA, fan %, CHW valve %) and CDU LINE (run, TCS, pump %, FWS valve %) on their bands; a phone keeps the chips. The run count is read off the drawn cells after the standbys are marked. The building overview has no minimum width (1.0× on desktop). On DH-A-101 the rack-zone tags sit in the row-end aisle and the CDU-zone tags on the CDU line's south edge. Gate `tools/test-dcai-visible-at-rest.mjs`.
- **A warm inlet is an alarm (A8e SA2, v3.117.0).** A cold aisle station above 27 °C is an alarm record `TT-CA<pair>-<point>`,
  point `INLET`, severity high (critical above 30 °C): the same limits the Thermal lens paints. It joins the hall's
  alarm set (status strip count, Alarms & Events journal on start and clear) and carries one floor flag anchored on the
  station. A stale station raises nothing (SA3). Gate: `tools/test-dcai-station-alarms.mjs`.
- **The plan closes.** `geometry.width_stack_fits` (23.22 of 23.22 m) and `length_stack_fits` (62 of 62 m) prove it. `fan_wall_fits` compares the face area needed at 2.5 m/s with the two long walls' face.
- **The same arrangement everywhere.** The Room Layout level plans draw both halls of a level at true scale on a 90 × 68 m plate. The plate's core, spine and electrical wing are page-authored allowances, declared as such. The electrical wing is schematic and not sized to the UPS frame count.
- **Gate.** `tools/test-datahall-ai-hall-plan.mjs` asserts that every CDU stands in the CDU line, and that every air unit is a fan-wall module in the N or S gallery, split evenly.

## Site plan and building plate (v3.21.9)

- The building plate is an engine output: `site.plate_length_m` = core + hall length + electrical wing, and `site.plate_width_m` = two halls + spine. The electrical wing is `site.electrical_wing_m`: the hall's 2N rooms divided by the hall width, rounded up to whole metres. No drawing may type a plate, wing, core or spine dimension.
- Plant that does not fit the building is drawn on the ground-floor site plan, never captioned away. Each yard area is the engine count × a `site.*` allowance. The roof carries `site.dry_coolers_roof` and the yard carries `site.dry_coolers_yard`; the two must sum to the installed count.
- The campus arrangement is an engine layout (v3.21.16): `site.road_m`, `site.setback_m`, `site.stp_m2`, the band depths (`north_band_depth_m`, `south_band_depth_m`), `genset_yard_width_m`, `site_width_m`, `site_depth_m`, and `site_area_m2` = width × depth. `site.roads_m2` is everything that is not a block. Three bands on roads, a perimeter road inside the fence, the setback to the property line; the STP stands between the main transformers and the fuel farm so two fire loads are never neighbours. Page-authored and declared where drawn: which block sits in which band, the gates and gatehouse, the bund and fire-wall drawing of a transformer bay, and room zoning inside the plate.
- Labels never straddle a drawn edge: a roof bank's label sits inside the bank on an opaque pill above its units; a gallery label sits in the free band between the hall edge and the fan-wall ribbon; a shallow site block carries its tag astride its south edge over the road, never over its units.
- The building view is an exploded stack of opaque plates zoned like their own plans, with labels in one column beside it.

## Hall plan micro-interactions (v3.21.7)

`js/datahall-ai/hall-interact.js` lets the reader ask the hall plan a question by pointing at it.
Hovering an object lights the part of the plant it belongs to and dims everything else to 22 %:

| pointed at | stays lit |
|---|---|
| a rack | its row, its row label, its contained hot aisle, that aisle's thermal cells and sensors |
| a CDU or the HTW entry | the liquid path: CDU stubs, row-end TCS headers, row manifolds (racks dimmed), HTW |
| a fan-wall module | the air path: cold supply, hot aisles, plenum return, sensors, both fan-wall galleries |
| a layer chip / a key entry | that layer / that kind of object |

Other behaviour:
- **Selection ring.** Clicking a unit puts a ring on it, and the ring survives a re-render. Closing the HMI then shows where you were.
- **Hall switch.** Switching hall crossfades the new drawing in over 280 ms.
- **Layer toggles.** A layer fades in or out over 200 ms (`display` transitions with `allow-discrete`).
- **Tooltip.** The first tooltip after a pause eases in over 125 ms. Moving between objects then updates it in place, with no animation.

Rules:
- **State is attributes.** Use `data-hp-focus`, `data-hp-hot` and `data-hp-sel`. Never write a class: `rz-svg-legible` refits on any class change and the refit resets the pan.
- **The spotlight is opacity only.** It waits a 110 ms dwell before it first engages, then retargets instantly, so sweeping across 880 racks never strobes.
- **Keyboard parity.** Focusing a unit gives the same spotlight as hovering it.
- **Mouse and pen only for hover.** Touch never triggers a false hover.
- **Reduced motion keeps the opacity cues and drops all movement.** That removes the press scale and the crossfade offset.
- **The spotlight joins on builder hooks.** They are `data-pi` (containment-pair index) on the row, its thermal cells, containment and sensors; `data-row-l` on the row label; and `hp-wall`. `tools/test-datahall-ai-hall-interact.mjs` fails if any hook disappears.

## CRITICAL: SVG Layout Anti-Overlap Rules

When building complex SVGs with multiple columns (like the 4-DH electrical SLD):

1. **Column spacing**: Minimum 150px between column centers. The SLD uses C=[170,320,470,620] (150px spacing). NEVER use <100px — causes text overlap
2. **Vertical section spacing**: Each level section needs 250-380px of vertical space. Use section Y constants (S1,S2,S3...) at the top of the IIFE for easy adjustment
3. **Font sizes**: Minimum 4px for any readable text. Use 5-6px for labels, 7-8px for section headers. Never use 2.8-3px — unreadable and overlaps
4. **Breaker labels**: A breaker with ID + rating + specs needs ~50px vertical space (y-16 to y+36). Account for this when spacing elements vertically
5. **Right panel clearance**: If using a right-side spec panel (x=725+), ensure the rightmost column (C[3]) elements don't extend past x=700
6. **Section headers**: Use full-width colored bars (`sH()` helper) to visually separate levels
7. **Equipment boxes**: Use `bx()` with minimum 100×55px for equipment with 3+ lines of text
8. **Bus bars**: Horizontal bus bars need 6-8px height + 6px label above + 16px live value below = 30px total vertical footprint
9. **MV section uses full width** (no right panel) since PLN A (left) and PLN B (right) need the space
10. **Right panel starts at Level 2** (TX section) where the layout narrows to 4 DH columns

## Electrical SLD Architecture (4 Data Halls) — v5

### Hierarchy (12 Levels, L-HV then L0-L10)

Every count below is an ENGINE value (`DCAI_CALC.snapshot`), reached on the drawing through
`DHAX()` and hooked with `bo()`. The figures in this table are the current basis at the time of
writing; the drawing reads the engine, never this table.

0. **L-HV 150 kV switchyard** (v3.7.0): two independent PLN intakes, 4× 250 MVA circuits (N-1,
   3 duty), one line bay per circuit — surge arrester, 89-L isolator, 150 kV CB — a 150 kV bus per
   intake with **no tie**, then the transformer bay (89-T) and **16× 100 MVA 150/20 kV YNyn0(d),
   Z 14 %**, one machine per feed per hall. 4 line + 16 transformer = 20 bays.
1. **L0 MV Switchgear**: the 20 kV board, fed from MAIN-TX above — SM6 24kV 11-panel
   (2 Inc + 1 Tie + 8 Fdr). The board incomer is the transformer secondary (2,887 A rated into a
   3,150 A board), never the grid.
2. **L1 RMU**: Per-DH Schneider RM6 3-panel (Feed A VCB + Bus Tie + Feed B VCB)
3. **L2 Unit substations**: 2.5 MVA cast-resin dry Dyn11, **33 per feed per hall**, 20/0.4 kV
4. **L3 LV Distribution**: MSB Form 4b + LV Tie N.O. + outgoing feeders
5. **L4 ATS**: CB-Normal (CLOSED) + CB-Emergency (OPEN/STANDBY) + Interlock
6. **L5 UPS & Battery**: **68× 1.25 MW** modular UPS per feed per hall + Li-Ion (no STS, dual-corded)
7. **L6 Busway & RPP**: Canalis KTA **5,000 A** Cu → **40 RPP** per hall, tap-off per RPP group
8. **L7 Rack Power**: 8 halls × **440 GB300 NVL72 racks** (one rack = one domain, 142 kW), aggregated
   as **20 RPP groups × 22 racks**; dual-corded PSU 400V→**48VDC** η>97%
9. **L8 Mech/NC/Cooling**: ATS-backed non-critical + cooling loads
10. **L9 Protection**: SPD, earthing, arc flash, metering, standards
11. **L10 KPI Dashboard**: Per-DH live values, 4-sec refresh

**A transformer steps ONE level, and the step is DRAWN.** `tools/test-dcai-voltage-chain.mjs`
holds the page to the three published levels; `tools/test-dcai-hv-switchyard.mjs` holds the SLD to
drawing the 150/20 kV machine between them — a section header that names a transformer is not a
transformer. The second gate exists because the first one passed while the drawing still ran a
150 kV source box straight into 20 kV gear.

### Color-Coded Flow System (v5)
| Path | Color | CSS Var | Animation | Usage |
|------|-------|---------|-----------|-------|
| Feed A | Blue | `var(--b)` | semantic `.rz-flow-active` only | All Source A power path elements; red remains alarm/trip only |
| Feed B | Green | `var(--g)` | semantic `.rz-flow-active` only | All Source B power path elements |
| Dead/Standby | Gray | `rgba(107,114,128,.35)` | NONE, dashed `4 3` | GenSet, open breakers, standby circuits |
| Bus Tie N.O. | Purple | `var(--p)` | NONE, dashed `6 4` | MV/RMU/LV tie breakers |
| ATS Mech | Orange | `var(--o)` | `.fD` downward | Mechanical load path via ATS |

### Side-Label Pattern (v5)
- Feed A elements at AX=300: labels to **RIGHT** of CB symbol (`'R'`)
- Feed B elements at BX=700: labels to **LEFT** of CB symbol (`'L'`)
- Saves ~30px per breaker vs below-label pattern (v4 used ~50px per CB)
- Center elements (Bus Tie, etc.) still use below-label pattern

### Continuous Connection Rule (v5)
- Every level transition uses `connector(x, yFrom, yTo, color, 'fD')`
- Includes animated flow line + arrowhead at bottom showing flow direction
- No gaps > 5px between connected elements
- Red connectors for Feed A path, green for Feed B path

### Compact ViewBox (v5)
- Per-DH SVG: `1200×2400` (was 1200×3800 in v4)
- ViewBox set dynamically: `svgEl.setAttribute('viewBox','0 0 '+W+' '+H)`
- Y-coordinates: L0=30, L1=200, L2=340, L3=480, L4=610, L5=740, L6=890, L7=1380, L8=1510, L9=1750, L10=1950

### Breaker Label Pattern
Side-label CB (v5 default for Feed A/B breakers):
```
[CB] ── CB-ID              (beside at x±14)
          rating | specs    (beside, 9px below)
```
Center-label CB (Bus Tie, etc.):
```
CB-ID [rating]
kW | V | A | PF
```

### Live Value ID Convention
| ID Pattern | Count | Description |
|------------|-------|-------------|
| `eMSB1..4` | 4 | MSB voltage/amps/PF per DH |
| `eBw1a..8b` | 8 | Busway voltage/amps/load% (a=Feed A, b=Feed B) |
| `eBat1a..8b` | 8 | Battery SOC% |
| `eOvGen1..8` | 8 | Per-unit facility generator state; selected scenario plus 7+1 N+1 basis |
| `eOvGenPoolTitle` | 1 | Reconciled running/standby count for the facility generator pool |
| `eNC1..4` | 4 | PUE auxiliary basis, 75 kW/hall |
| `eCool1..4` | 4 | PUE cooling basis, 849 kW/hall |
| `eLive` | 1 | Facility summary: 14.26 MW IT, 18.55 MW total, PUE 1.30 |

### Engine-bound per-hall power basis

| Basis component | Current value | Authority |
|---|---:|---|
| IT load | 3,564 kW | `DHE.itHall` |
| Chiller input | 524 kW | `DHE.pb_chiller` |
| Pumps, fans, CDU and CRAH | 325 kW | `DHE.pb_cooling - DHE.pb_chiller` |
| Cooling total | 849 kW | `DHE.pb_cooling` |
| UPS/distribution loss | 150 kW | `DHE.pb_upsDist` |
| Auxiliary | 75 kW | `DHE.pb_aux` |
| Non-IT total | 1,074 kW | `DHE.pb_nonIT` |
| Facility total | 4,638 kW | `DHE.pb_facility` |
| CDU pump connected / running | 12×5 / 9×5 kW | installed / active current basis |

## In-Rack CDU HMI (Vertiv CoolChip CDU 121)

### Temperature Ranges (Correct Values)
| Sensor | Circuit | Correct Range | Notes |
|--------|---------|---------------|-------|
| T1 | Primary Supply (from TCS loop) | 32-34°C (~33°C) | TCS warm water, NOT chilled water |
| T5 | Primary Return (back to TCS) | 42-44°C (~43°C) | After heat exchange with secondary |
| T2a | Secondary Supply (to cold plates) | 35-37°C (~37°C) | Warmed by ~3°C HX approach ΔT |
| T4 | Secondary Return (from cold plates) | 48-52°C (~48°C) | After GPU heat pickup |
| T2c | Room/Controller | 35.2-37.2°C | Ambient sensor |

### Critical Lesson: In-Rack CDU vs End-of-Row CDU
- **In-Rack CDU** (CoolChip CDU 121): Connects to **TCS loop** (warm building coolant ~33°C/43°C)
- **End-of-Row CDU**: Handles the **FWS↔TCS** heat exchange (chilled water ~12°C/20°C)
- An in-rack CDU's primary circuit should NEVER show chilled water temps (12°C) — that's an EoR CDU characteristic

### HMI Modal Rendering
- `renderInRackCduHmi(el, rackId)` builds complete P&ID schematic
- Auto-refreshes every 3 seconds when visible
- Components: T1, FM(6), Plate HX(4), T2a, PS2, Filter(11), VFD Pump(1), PS3 → Rack (supply)
- Return: Rack → Relief(8), T4, PS1 → HX → 3-Way Valve(7) → T5 → exit
- Fill system: Fill Pump(5), WLS(10), Drain(9), Tank(12)

## MC Card Pattern (elecCards)

Cards use the `mc()` function. Standard order for electrical tab:
1. MV Switchgear (orange)
2. Transformers (orange)
3. Generator System (red)
4. UPS System (green)
5. Non-Critical Loads (cyan)
6. Cooling Loads (blue)
7. Metering & SCADA (cyan)

## Helper Function Custom Extensions

For complex SLDs, define additional helpers **inside** the IIFE:
```javascript
// Breaker with full labels
function brk(x,y,id,rating,kw,v,a,pf,c) { ... }
// Equipment block with specs
function eqBlock(x,y,w,h,id,label,specs,c) { ... }
// Section header bar
function secHdr(y,label,c) { ... }
// Bus bar with optional live value
function busBar(x,y,w,label,c,liveId) { ... }
```
These supplement the global `bx`, `tx`, `fl`, `symCB`, `symTX`, `symUPS`, `symGen`, `symMeter`.

## Traceability on drawings (Track A §A3, v2.1.0)

Every engine number drawn inside the thirteen SVG diagrams carries a registry hook and a visible
mark, and every number without a registry twin carries a declared reason. The gate is
`tools/test-dcai-coverage.mjs --strict --settle=9000` (hook-aware: value-string coincidence counts
for nothing), with `tools/test-dcai-basis-hooks.mjs` (marks well-formed, one real click per diagram
opens the inspector) and `tools/test-dcai-basis-map.mjs` (the field→id map is true, complete and at
parity with the adapter).

**The seam.** The text helpers take a trailing options argument:

```javascript
tx(x,y,t,c,s,a,w,o)   tx2(...,o)   lv(id,...,o)   busEtap(...,o)   eq/eqLive(...,o)
rm/rmLive(...,{sub:bo('field'), equip:bo('field',{also:[...]})})   isoLabel/isoBox(...,o)
mc(c,t,su,[[label,value,bo('field')],...],{declared|basis})          // HTML cards
o = bo('<DHE field>')                       // -> {basis:'<registry id>'} via window.DH_BASIS
o = bo('<field>',{also:['f2','f3']})        // composite: every id the string prints
o = bo('<field>',{nomark:true})             // repeated row: hooked, no symbol
o = bp('<plane key>')                       // design.planes.<key>
o = {declared:'<reason ≥ 40 chars>'}        // no registry twin — say what it is
```

`window.DH_BASIS` is the ONE map from adapter field to registry id (JSON syntax, parsed by the map
gate and credited by the registry generator). `RZSvgBasis.tag()` emits the group; the mark colour
comes from the registry's evidence class through `js/rz-evidence.js`, never from a page literal.

**Rules.** One mark per parameter per diagram (repeats use `nomark`). A number that is an identity
over marked parameters (row kW = racks × rack kW, half of a hall flow) is either published by the
engine and hooked, or declared as that identity — never hooked to a parameter it does not equal (the
gate reports that as MISMATCH). Simulated sensor jitter is declared as simulated and jitters around
the engine plane; **no ticker may overwrite a basis quantity** — the cooling ticker that rolled the
retired 12/22 °C FWS, 35/45 °C TCS, COP 6.5–7.2 and 500 m³/h every few seconds was retired in
v2.1.0. Standards citations, tag ids, model names, refrigerant designations and durations are
labels the walker scrubs; anything else with a digit is counted.

**Flip record.** RED baseline 2026-09-06 (page untouched): 3,086 numerals, 199 hooked, 2,868
untraced across 13 diagrams + HTML. After the sweep: 2,926 numerals, 2,281 hooked, 644 declared,
0 mismatch, 0 untraced → the gate went `--strict` in the same commit.

## Two-tier equipment inspection (Track A §A5, v2.2.0)

Review doc-27 §3.2 asked that a click on equipment open the right-side inspector, never a centre
modal, and that the modal be reserved for a heavy action. That is now the rule for every diagram:

1. **Every clickable block carries `data-rz-equipment="<classId>:<id>"`** plus `tabindex="0"
   role="button"` and a `<title>`. The class inventory lives in `js/datahall-ai/hmi-payloads.js`
   (`classList()`); the hall comes from `data-rz-hall` / `data-dh` on an ancestor or the active
   `.dh-btn`. Legacy `*-click` / `data-rack` / `data-sld-click` hooks stay for tier 2 only.
2. **Single click = the HMI modal when the class has one (owner decision 2026-09-07, v2.3.1).**
   `js/datahall-ai/equipment-inspector.js` is a capture-phase `document` listener: a plain click builds
   the payload and, when `actions.openHmi` is set, calls its named opener directly; classes without a deep
   mimic open the inspector instead. **Shift+click, right-click and Shift+Enter open the right-side
   inspector** (six tabs). Clicks whose target sits inside `[data-basis-param]` keep the §A3 behaviour
   (basis mode). This reverses the v2.2.0 "inspector first" order at the owner's request; the inspector
   and every payload rule stay.
3. **Tier 2 is also reachable from the inspector.** `Open equipment HMI` or double-click calls a named opener
   in `window.RZDatahallAIHmiOpeners` (`cdu, chiller, dryCooler, eq, stp, ahu, crah, corr, rack,
   mimic, bat`). Network, BMS, room and roof classes have no tier 2 (§A7 owns the network
   workstation) and the inspector says so by offering no action; fire classes have no deep mimic either —
   their second tier is the fire WORKSTATION (§A6) and their inspector actions are isolate / restore / extend.
4. **One payload, both tiers.** Every deep mimic starts with `var P=RZ_HMI_P(classId,id,hall,renderer)`
   and prints `P.v(point)` / `P.n(point)`; `P.state(point)` drives every state flip; `RZ_ALM(P,point)`
   decides an alarm badge. The renderer's extra points (the ones a die roll used to produce) are
   declared in the generated manifest `js/datahall-ai/hmi-points.js`, each anchored to an engine field,
   a plane, or a declared rating with a band. The renderer bodies are bounded by
   `/* @rz-hmi:begin X */ … /* @rz-hmi:end X */` markers so the static Rule 2 scan can see them.
5. **Simulated means seeded.** `js/datahall-ai/sim-telemetry.js` derives every sensor-class value
   from `(point id, 4 s tick)` — identical on every reload inside a tick, moving slowly between
   ticks, overridable with `window.__rzSimTick` so a gate can pin it. No SIMULATED registry record is
   minted: a simulated cell is declared (`data-rz-authored-basis="simulated: … (Track A §A5)"`),
   never hooked. The page-level `R()` / `RI()` helpers are deleted; `RZ_SIM(site,lo,hi,digits)` is
   the only jitter source left outside the renderers and it is a seeded reading too.
6. **States come from scenarios.** Electrical states read `RZDatahallAIElectrical.evaluateScenario`
   (`#electricalScenario`); cooling states read the `COOLING_SCENARIOS` table through the new
   `#coolingScenario` select (`normal`, `cdu-pump-fail`, `chiller-trip`, `leak-z07`); fire states
   read the fire workstation snapshot (`fire-points.evaluate`: isolation register + training run, mapped
   onto the FACP cause-and-effect engine). A coin flip is never a state.
7. **Modal lifecycle.** `DHModal` keeps a panel stack; `DHModal.onClose(panel, fn)` runs on every
   close path (ESC, scrim, close button, programmatic); `DHModal.timer(panel, fn, ms)` is the only
   way a panel may tick, so `DHModal.activeTimers()` must read `{}` once the stack is empty; the
   background is `inert` while a panel is open; focus is trapped on the top panel and returned to
   the invoker (falling back to the inspector's action if the invoker was re-rendered).
8. **One modal system, two declared types (v2.15.0, owner comment 3).** The system lives in one block
   in `css/datahall-ai-operator.css` and is applied through `.dh-modal-host`, the class `DHModal` adds
   to every registered panel, so a new panel joins the system by being registered and by nothing else.
   A **PANEL** is a centred equipment read-out: `--dhm-w` 820 px, or 960 px only where the mimic inside
   needs the extra column. A **DIALOG** is a centred short form: 600 px, because a four-field form set
   panel-width reads as a panel with a hole in it. Those two widths are the whole difference; max-height
   (90 vh), surface (opaque `--bg1`, no gradient wash), hairline (1 px `--bd2`), radius (4 px), elevation,
   header type and body rhythm are shared. System identity is a 2 px `--dhm-accent` top rail, never a
   coloured perimeter or a filled box. Blur belongs to the dim layer, never to the panel.
   **One entrance**, 160 ms: a PANEL rises (opacity + 4 px translate) because its opener positions it with
   inline `left`/`top`; a transform-centred DIALOG fades, because a second transform would throw it off
   centre. Under `prefers-reduced-motion: reduce` every panel and the scrim must compute
   `animation-name: none`. A panel that is not a centred modal — the BoD drawer, the full-screen SLD
   overlay — carries `.dh-modal-host` for the focus trap only and is excluded from every rule by id.
   Because the system owns the width, **an opener may not position a panel from a hard-coded width**:
   `DHModal.onOpen()` re-centres each inline-positioned panel from its laid-out box.

Gates: `tools/test-datahall-ai-hmi-payloads.mjs` (Node: every class, parity or declared, determinism,
scenario states, static Rule 2 scan of the marker blocks and the modules, fail-closed),
`tools/test-datahall-ai-inspector-runtime.mjs` (Puppeteer, `--strict-rule2` arms a `Math.random`
counter per open modal), `tools/test-dcai-coverage.mjs --strict --settle=9000 --modals` (inspector
and modal rows walk like diagrams). Views without equipment blocks are reported as MONITOR rows,
never as clean: today `bldgSvg` (floors are navigation, not equipment) and `elecOvSvg` (an aggregate).

## Replay a recorded trend file (PRD-P05 stage 1, v3.55.0)

The header **Replay** button loads `js/datahall-ai/replay-core.js` + `replay-ui.js` on first use. A CSV
(RFC 4180, `,` or `;`, decimal comma with `;`) or JSON (`[{t, point, value}]` or `[{t, …}]`) file up to
20 MB is parsed in `replay-worker.js`, its columns are matched to cockpit points by normalised name
(`#replayDialog`, a DHModal DIALOG), and the mapping is kept in `localStorage.rz_replay_maps` under
`sha256(header + first timestamp)`, 20 newest.

Rules:
- **One seam.** Replay enters only through `RZDatahallAISimTelemetry.setProvider(fn, {source})`. With no
  provider `point()`/`series()` are byte-identical to the module before the seam (3,861 readings compared).
  Nothing else on the page may read the file.
- **Strict while replaying.** A mapped point prints the file value (× factor) at the cursor, sample-and-hold,
  never interpolated. Every other simulated reading — payload rows and `RZ_SIM` drawing readings — prints
  `—`. A seeded number is never shown next to recorded ones.
- **Rule 2 holds.** Engine planes, registry-hooked cells and scenario states never pass through the seam;
  they stay engine values during replay (the gate checks TCS supply).
- **Labels.** `body[data-rz-data-mode="replay"]`, the header slot reads `REPLAY · <file> · <span>`, every
  `[data-rz-mode-label]` reads its `data-rz-mode-replay` text, payload rows carry `quality:'replay'` and a
  declared reason naming the file. Exit restores all of them and the seeded simulation exactly.
- **Untrusted file.** Cells become numbers or are dropped; text reaches the page through `textContent` only;
  no request is made from Start to Exit. `body[data-rz-replay="off"]` hides the entry.

Gates: `tools/test-datahall-ai-replay.mjs` (Node, 10 tests: seam identity, parsers, time model, match,
strict provider, inert source) and `tools/test-datahall-ai-replay-runtime.mjs` (Puppeteer: file → mapping
→ value equality at 3 scrub positions in payload and inspector, unmapped dash, no network, exit
deep-equal at tick 4242, axe on the dialog, 390 px). Stage 2 (Conventional cockpits, which do not use
sim-telemetry) is planned, not built.

## Zoom & Pan System

SVG containers use CSS classes:
- `.svg-zw` — zoom wrapper
- `.svg-zi` — scrollable inner (cursor: grab)
- `.svg-zb` — sticky button bar (zoom +, -, reset, level display)
- Max height: `calc(100vh - 160px)`

The zoom system is initialized in the main script (line ~5920+) and applies to all SVG IDs.

## Rack architecture drawing (v2.12.0)

`#rackSvg` is a front elevation at three label tiers (9 / 7.5 / 7 user units) on a sheet that never
renders below 1,200 px (`#p-rack #rackSvg { min-width: 1200px }`; it scrolls inside `.svg-zi`). No
`<animate>` on a rack — risers are static with arrowheads. Glyphs: AC/DC shelf, GPU / CPU / NIC / DPU
tray, port-row switch. Spec tables live in the HTML cards below the drawing, not in the SVG. Published
per-tray leaves the registry does not carry (`gb300.cpuPerTray`, `nvswitchPerTray`, `cx8Gbps`) are drawn
with a declaration, never with a hook. Every equipment hook and modal opener from §A5 is preserved.

## Network views (v2.13.0, §A7)

The Network tab is three views behind `#netTabs` (`.net-tabs .nt` / `#p-net .np`, `data-np`, panels `np-*`)
with its own scoped handler — never `.et` / `.ep`, whose handler is document-global. Compute fabric prints
the engine's tier and link counts and the radix arithmetic that produced them; the glyph banks are a
declared representative sample. Corporate/DC internet and Security are page-authored architecture: every
figure shows the arithmetic that produced it and carries a declaration naming what the engine does and does
not publish. SL-T is always labelled a target, never an achieved level. Every block opens a
**detail modal** (`#netModal`) on a plain click — the owner's rule is that a drawing stays a drawing and the
detail lives in a pop-up: identity, the arithmetic behind every figure, dependencies and failure domain, and
the basis of every number. Shift/right-click still opens the right-side inspector. The six `net-*` payload
classes carry `tier2: 'net'`; a class whose META keeps `tier2: null` has its `b.tier2()` stripped at build
time, so both places must agree.

## BMS view (v2.14.0, owner comment 6)

One shared `BMS_MODEL` feeds the drawing and the detail panels, so a count on the sheet and the same count in
a modal cannot drift. Six labelled layers at the standard three label tiers on a sheet that never renders
below 1,200 px; no decorative animation on a monitoring diagram. Every block carries a `bms-*` hook and a
tier-2 modal (`#bmsModal`): identity, protocol and transport with port, points and poll interval, what it
serves, failure domain, alarm-priority mapping, and an AUTHORITY section on every panel stating that the
cockpit is monitor-only. Specification cards state the monitoring contract, never a list of vendor names.

## Per-tab loading — groundwork (PRD-P09 FR-P09-1/2, v3.61.0)

No inline block moves into a tab module until the cross-block global map is regenerated for the page as it is now:
`node tools/report-datahall-globals.mjs` writes `documentation/product-transformation/05-test-evidence/P09-global-map.{json,md}`
(per block: names defined at program level, hoisted `var`, implicit globals with their line, `window.X` writes; free
reads; which other block each read comes from). `node tools/test-report-datahall-globals.mjs --fresh` must pass before
a move stage. A move keeps every cross-block name reachable from where it is read.
Tab modules load through `js/datahall-ai/tab-loader.js`: `RZDatahallTabLoader.create({tab: [urls]}).ensureTab(id)` loads
in order, once (single flight), announces `rz:tab-ready` {id} on `document`, and on failure announces `rz:tab-error`
{id, url} without caching the failure, so the next activation retries. Gates wait for `rz:tab-ready`, never a timer.

## Point limits and the Data Hall tab (PRD-DCAI-NUMBERS B1 + B5a, v3.82.0)

**Point limits.** `js/datahall-ai/points.js` (`window.RZDatahallAIPoints`, UMD) is the one registry of DC AI point
limits. A record is a point class (`cdu/tcs_supply_c`): kind `high | low | window | none`, limits RELATIVE to the
engine setpoint (`design.planes.*` or a snapshot path) or absolute, a written source and an evidence class
(`standard` = published limit, `design` = engine or page design figure, `assumed` = declared training setting, shown
as "limits ASSUMED"). `resolve(id, snapshot)` returns the absolute shape `RZPointStatus.define()` takes. Rules:
- a limit with no source is not written: the record is kind `none` and the value shows without a colour;
- the design point plus the simulator's noise amplitude must classify `normal` (a fixed 35/37 °C band on a 40 °C TCS
  design paints the healthy plant red);
- a typed setpoint must equal the value the payload row authors.
Gate `tools/test-dcai-points.mjs`; the owner's table: `node tools/test-dcai-points.mjs --table`.

**Data Hall tab.**
- The alarm strip names the worst severity once: the state is a coloured dot whose word is screen-reader text and
  tooltip; the count chip carries the visible word.
- The hall selector never wraps a label and scrolls sideways on a phone with an edge fade; a picked chip is centred
  horizontally (never `scrollIntoView`, which moves the page).
- At <= 600 px the KPI strip is a 3-column grid (<= 200 px tall), not nine stacked cards.
- The sidebar hall title uses `var(--t1)`, never a literal (light theme was 1.48:1).
- Above the plan: one hall line (<= 8 words, geometry in its tooltip) and one AREA CHECK chip (the floor budget and the
  closure sentences in its tooltip). Never free prose lines there.
- Aisle sensors are upright chips named `TT-HA-nn-p` / `TT-CA-nn-p`, the value only, the unit in one legend and the
  tooltip (`data-unit`). No rotated value text.
- Any hall item with `data-tip` shows its tooltip on hover, keyboard focus and a tap; the tooltip is clamped inside
  the window.
Gate `tools/test-dh-hall.mjs` (DH1-DH4, DH6, DH9-DH11).

## Nothing moves while the page loads (PRD-DCAI-HALL-DEPTH Amendment 23, v3.135.2)

- Anything painted before the end of the document has its final shape when it first paints. The tool row is
  built during parse by `js/datahall-ai/toolrow.js` (loaded synchronously right after `js/conv/shell.js`). The
  public brief's figure cells are painted by the small inline block right after `#rzBriefGrid`: em dashes until
  authority is `current`, the same cell box after. No builder at the end of the document may restructure the
  header or the brief.
- A page tool row carries `data-rz-shell-nav`; `js/rz-mobile-nav.js` never takes such a row as the site navbar.
- Moving an inline block regenerates the global map (`node tools/report-datahall-globals.mjs`) in the same release.
- Gate `tools/test-dcai-load-shift.mjs` LS1-LS4: during a held parse the row and the 8 cells exist; the header and
  the brief do not move after load; CLS < 0.05 at 390 and 1440 px signed out at 4x CPU; tool row order and 0 page
  errors. Re-measure the page's weight with the method in Amendment 23 §1 (SEO ledger row 8).
- Page-weight ratchet `tools/test-dcai-page-weight.mjs` (ship-gate, 2026-12-18): `datahallAI.html` <= 1,400,000 B raw
  and its first-party scripts <= 700,000 B gzip (zlib 9, summed per file); every script it loads exists. The budget
  only falls; a push that grows past it shrinks the page instead.

## Locked: the public PRD and Manual cover nothing (PRD-DCAI-HALL-DEPTH Amendment 24, v3.137.1)

- While locked, `auth.js` lifts PRD and Manual above the sign-in gate. Where their slots are hidden in the closed More
  menu (bar <= 1100 px), it parks them in a row under the chrome. A page tool row (`[data-rz-shell-nav]`) directly
  under the bar counts as chrome, so the row goes 8 px under the tool row, not over Replay and Docs.
- Gate `tools/test-public-links-clear.mjs` PL1-PL4 on datahallAI + dc-conventional at 390 / 800 / 1100 / 1440 px.
  Covered controls are found by hit-testing with `inert` lifted for the measurement: inert nodes drop out of
  `elementsFromPoint`, and the first cut of the gate passed the defect for that reason.

## Hidden drawings wait for their tab (PRD-DCAI-HALL-DEPTH Amendment 25, v3.138.0)

- Any builder that draws into a hidden panel queues in `RZDefer` behind its tab, using the named-IIFE pattern
  `__rzPaint_<name>`. This applies even when hmi-v2 retires that drawing later. Since v3.138.0 it covers the site
  SLD overview `elecOvC`, the fire P&ID `fireC`, and the net views `secC` and `wanC`.
- The fire inventory stays eager, because the sidebar counters need it.
- Gate `tools/test-dcai-deferred-panels.mjs` checks 12 containers. Each one is empty at load and with no click, is
  painted once when its tab opens, and its hidden panel does not mutate.
- When a new hidden builder is added, add its container to `PANELS` in the same commit.

## One fire inventory per geometry (PRD-DCAI-HALL-DEPTH Amendment 26, v3.138.3)

- `RZDatahallAIFirePoints.buildInventory(geometry)` returns the remembered deep-frozen object for a geometry it
  has already built. The key is the normalised inputs, so key order and unused fields do not matter.
- The fire cards' counters (`fireInv`), the fire workstation and the fire sheet therefore hold one object. Before,
  the page built the inventory twice at load and a third time on the fire tab.
- Never mutate or copy-then-mutate the inventory. Derive new objects instead.
- Two gates keep this:
  - fire-points F1 asserts `===` for the same geometry;
  - deferred-panels D8 asserts that the page and the workstation share the object at load.

## Inspector in the light theme (v3.146.14, PRD-INSPECTOR-LIGHT)

- The shared inspector, its setpoint block and its basis record follow `<html data-theme="light">`: white panel, AA
  text, states keep their hue. Any new block appended to the panel through `rz-inspector-payload` carries its own
  `[data-theme="light"]` rules, or `tools/test-inspector-light.mjs` L2 fails on it.

