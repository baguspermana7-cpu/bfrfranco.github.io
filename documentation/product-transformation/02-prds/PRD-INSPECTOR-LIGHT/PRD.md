# PRD-INSPECTOR-LIGHT — the shared six-tab inspector follows the page theme

Open item of PRD-CONV-DATAHALL-INSPECTOR (CONVENTIONAL_DC_OPERATIONS_STANDARD, 2026-12-26: "rz-inspector has no light
theme"). Component: `js/rz-inspector.js` 1.46.0, loaded by nine cockpits: water-system, fuel-system, fire-system,
chiller-plant, datahall, ict, EPMS_Telemetry, datahallAI, and the fire-system manual.

## 1. Problem (measured on 886a3d1e0)

| measure | value | how |
|---|---|---|
| panel background in light theme | `rgba(15,23,42,0.97)`: a navy slab on the white `datahallAI.html` page | `js/rz-inspector.js:36`, screenshot `insp-datahallAI-light.png` (red run) |
| which cockpits have a light theme | only `datahallAI.html` (theme button, 108 `[data-theme="light"]` rules, sets `<html data-theme>`). The seven Conventional cockpits that load the inspector have no theme button and no light rules: asked for light they paint dark | gate note line, screenshot `insp-datahall-light.png` (dark page) |
| light-scoped rules in the component | 0 of 70 | `grep -c 'data-theme="light"' js/rz-inspector.js` |
| colours written for a dark surface only | text `#f1f5f9` / `#e2e8f0`, keys `#94a3b8`, accent `#7dd3fc`, states `#86efac` `#fbbf24` `#fca5a5` `#67e8f9`, SIM `#e3a6c6`, sparkline stroke `#7dd3fc` | source lines 41–110, 473 |
| DC AI setpoint block inside the panel | 41 rules, all dark (`--cvm-bg:#121316`, text `#e8edf5`, borders `rgba(255,255,255,.12)`) | `js/datahall-ai/sp-inspector.js:25` |
| basis record inside the panel (DC AI) | `.rz-inspector-basis .rz-basis-record b{color:#fff}` | `css/datahall-ai-operator.css` |

A light-theme operator on the DC AI cockpit gets a dark slab over a white page. The panel carries its own contrast
(pale text on dark), so axe passes it today; the defect is the theme, not the contrast. If someone later lightens the
surface without the text tokens, every value turns pale-on-white. Both must move together.

Correction to the 2026-12-26 open item: it said the data hall inspector shows navy "in light mode". The data hall
cockpit has no light mode; the v3.146.11 "light" screenshot was a dark page. The real case is `datahallAI.html`, and
any Conventional cockpit that later gains a light theme gets the light panel for free through the same scope.

## 2. Decisions

- **D1. One light block, scoped.** The dark rules stay byte-for-byte. A second block, every selector prefixed
  `[data-theme="light"]`, repaints the panel. The site chrome sets `data-theme` on `<html>` (js/rz-chrome.js). This is
  the pattern `js/rz-trend.js` uses.
- **D2. Light palette = the register's light surfaces.** Panel `#ffffff`, hairline `rgba(20,22,26,.14)`, text
  `#1b2430`, keys `#4b5563`. The instrument accent moves from `#7dd3fc` to `#0e7490` (the same cyan family, AA on
  white). States keep their hue and get darker: run/normal/energized `#15803d`, standby/open `#92400e`,
  fault/trip/alarm `#b91c1c`, maintenance/isolated `#0e7490`. SIM mark `#8a3866` on a `rgba(138,56,102,.55)` border.
  The sparkline stroke and reference line get CSS overrides, because CSS beats the SVG presentation attribute.
- **D3. No new motion, glow or blur.** The light panel drops the `backdrop-filter` (an opaque white panel has nothing
  to blur) and uses a 1 px hairline with a light shadow `0 0 0 1px` style edge, no glow.
- **D4. Embedded blocks follow.** The DC AI setpoint block redefines its `--cvm-*` variables and its literal borders
  and greys under `[data-theme="light"]`. The basis record `b` reads the panel text colour in light. Basis mode hosts
  `RZBasisDrawer.renderRecord`, whose six text colours are inline styles for a dark surface; the light block maps each
  one (`#8fa2b8`, `#c9d4e2`, `#fff`, `#d99a2b`, `#e4564a`, `#E8B563`) to its AA counterpart with `!important`, the
  only way past an inline style. The drawer itself (its own dark modal) is unchanged.
- **D6. Dark stays as it is.** The dark panel is still the navy `rgba(15,23,42,.97)`. Moving it to graphite touches
  every dark cockpit and is a separate decision (follow-up, CONVENTIONAL_DC_OPERATIONS_STANDARD).
- **D5. Theme switch while open.** The repaint is pure CSS, so toggling the theme with the panel open repaints it
  without a reopen. No script listens for the theme.

## 3. Laws (proof: `node tools/test-inspector-light.mjs`, real browser)

A fixture payload in the gate carries every class the component paints: rows with each state class, a `basis` row, a
declared row, a `sim` row, configured alarm points and an active alarm record, upstream and downstream dependency
cards, a declared trend with a reference line, maintenance rows, a status chip, an action, a warning action and a
disabled action, provenance. It opens through the page's own `RZInspector.openPayload` on each of the 8 cockpits. On
`datahallAI.html` the fixture takes a class id that holds setpoints, so the setpoint block attaches. `datahall.html`
also opens a real cabinet (`__dhInspectRack`).

| law | check |
|---|---|
| L1 | The panel follows the theme the page painted (`<html data-theme="light">`). Light: panel background luminance > 0.85 and title text luminance < 0.10. Otherwise: background luminance < 0.05. Setting the attribute with the panel open repaints it without a reopen. A page asked for light that paints dark is listed in a note line, never failed. |
| L2 | axe `color-contrast` finds 0 nodes inside `aside.rz-inspector`, on each of the 6 tabs and in basis mode, light and dark, 1440 and 390, on all 8 pages. |
| L3 | Light theme: state text keeps its meaning by hue. run/normal is green (hue 90–160°), standby amber (20–50°), fault red (345–15°), maintenance cyan (175–200°). Each has contrast ≥ 4.5 against the panel. The SIM mark text has contrast ≥ 4.5. The sparkline stroke has contrast ≥ 3 (non-text). |
| L4 | Dark theme is unchanged: computed colours of title, key, value, accent tab, each state, SIM mark and panel background equal the 1.46.0 values pinned in the gate. Static: every rule that mentions `light` in the three files is scoped `[data-theme="light"]`. |
| L5 | `datahallAI.html` light: the setpoint block is present inside the panel and its background luminance > 0.85. Its cells are covered by L2. |
| L6 | 0 page errors in every run. At 390 the panel fits the viewport width. |

Red first: L1 and L5 must fail on 886a3d1e0. L2, L3 and L4 pass there (pale text on the navy panel has contrast);
they guard the change. A wrong scope is caught too: `:root:not([data-theme="dark"])` painted the panel white on the
seven dark-only cockpits and turned L1, L2 and L4 red (186 checks).

Existing gates stay green: `test-conv-datahall-inspector`, `test-inspector-wrap`, `test-datahall-ai-inspector-runtime`,
`test-dcai-inspector-under-modal`, `test-dcai-setpoints`, `test-dcai-light-contrast`, `test-cockpit-light-gate`,
the Conventional release set and the diagram ratchet.

## 4. Out of scope

- The evidence dot colours from `RZEvidence` (5 px non-text marks, already shared with the SVG basis layer).
- Telemetry-quality and alarm-state chips: their own modules carry light rules already.

## 5. Result (v3.146.14)

| check | 886a3d1e0 (red) | v3.146.14 |
|---|---|---|
| `test-inspector-light.mjs` | 21 failed: L1 × 19 (DC AI light panel luminance 0.009, title light text; switching to light left the panel navy), L5 × 2 (setpoint block dark) | 772 checks, 0 failed, 32 page runs |
| wrong-scope mutation `:root:not([data-theme="dark"])` | — | 186 failed (white panel on the seven dark-only cockpits: L1, L2, L4) |
| screenshot DC AI light 1440 | navy slab on a white page | white panel, run green, standby amber, trip red, LOTO cyan, SIM mark, setpoint block light |
