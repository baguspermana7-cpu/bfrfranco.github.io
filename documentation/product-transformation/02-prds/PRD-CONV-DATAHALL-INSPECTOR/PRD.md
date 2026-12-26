# PRD-CONV-DATAHALL-INSPECTOR — a cabinet or a CRAH unit on the conventional data hall opens a six-tab inspector

Audit row **D5** (CONV_TOTAL_AUDIT_2026-11-16, HIGH), package D-3 of CONV_EXECUTION_PLAN_2026-11-16, page row
`datahall`. This is Phase A: cabinets and CRAH units. ICT is covered separately (it already has the deep modal,
v3.72.0).

## 1. Problem (measured on 455a0bb7d)

| measure | value | how |
|---|---|---|
| what a cabinet click opens | the page's own side card (`#sel-detail`): 15 text rows, no tabs, no value hooked to the registry, no SIM mark | screenshot, 1440 dark |
| what a CRAH click opens | a floating popover (`#crahPop`), 10 text rows, no hook, no mark | source `window.__inspectCrah` |
| CRAH fan speed and CHW valve | **authored literals 72 % and 64 %** for every running unit | `datahall.html` `crahUnits.push({ fan: running ? 72 : 0, valve: running ? 64 : 0 })` |
| the same quantities in the engine | `cooling.crah_fan_speed_pct` = 99.5 %, `cooling.crah_valve_open_pct` = 99.5 %, `cooling.crah_unit_duty_kw` = 129.31 kW | `data/conv-parameters.json` |
| depth probe | numerals 172: hooked 6, declared-only 160, bare 6; tagged SVG equipment 0 (cabinets carry no SVG text, so probe M cannot see them) | `tools/test-conv-depth.mjs --page=datahall.html` |
| cabinet card "Status" row | prints the load band name (for example `70-85%`) under the word Status | screenshot |

An operator who clicks a cabinet gets numbers with no source, no alarm limits, no trend and no dependency. A CRAH
popover states a fan speed and a valve position that contradict the engine it claims to show.

## 2. Decisions

- **D1. One shared inspector.** A cabinet click (mouse, or Enter on the floor plan's keyboard cursor) and a CRAH unit
  click open `RZInspector.openPayload` (js/rz-inspector.js), the six-tab inspector water and fuel already use. The
  side card and the CRAH popover stay as the quick read (two existing gates read them: SP9 and the operator runtime).
- **D2. Every cell says where it comes from.** A registry value carries `basis` (a `data/conv-parameters.json` id); the
  inspector then hooks it to the basis drawer. A cabinet value that comes from the page's simulated distribution
  carries `quality: 'simulated'`, `sim: true` and a declared sentence. The inspector prints its SIM mark. No row has
  neither.
- **D3. Cabinet payload.**
  - LIVE: electrical load (SIM; the per-cabinet split is simulated, its sum is checked against `hall.it_load_kw`),
    share of rating (SIM), rack inlet (SIM), the rack-inlet design target (`cooling.rack_inlet_target_c`), hot aisle of
    its row (SIM), relative humidity and dew point of its row (SIM).
  - CAPACITY: rating (`hall.rack_design_avg_kw`), selected peak (`hall.rack_selected_peak_kw`), hall cooling available
    (`cooling.crah_available_kw`), hall IT load (`hall.it_load_kw`), allocated cooling and cooling coverage (declared:
    available / demand, applied to this cabinet).
  - DEPS: upstream = its cold aisle and the hall CRAH pool; downstream = its row's hot aisle. Clicking the CRAH pool
    opens the first running CRAH unit. The engine has no cabinet-to-CRAH or cabinet-to-PDU assignment, so none is
    named.
  - ALARMS: configured alarm points read the limits registry: `datahall.rack.inlet_c` (hi_warn, hi_alarm) and
    `datahall.rack.load_pct` (hi_warn, hi_alarm). An active record appears when the cabinet's inlet or load crosses a
    limit. The status chip says NORMAL, WARNING or ALARM from the same comparison.
  - TREND: 60 seeded ticks of rack inlet around the current value, declared as a training trend, with the design
    target as the reference line.
  - MAINT: declared interval rows (thermal survey, blanking-panel check), each naming its source as site practice.
- **D4. CRAH payload.** LIVE: state, leaving air and return air (as the unit list prints them), fan speed
  (`cooling.crah_fan_speed_pct`), CHW valve (`cooling.crah_valve_open_pct`), duty (`cooling.crah_unit_duty_kw`) for a
  running unit, 0 for standby. CAPACITY: unit sensible capacity, running / required / installed, N+1 available. DEPS:
  upstream CHW supply (the chilled-water loop), downstream the hall. ALARMS: the two class points the chiller sheet's
  CRAH coil already declares. TREND: seeded supply air. MAINT: ASHRAE/ACCA 180 coil and filter row (the `a180coil`
  row the chiller sheet uses).
- **D5. The CRAH literals go.** `fan`, `valve` and `capKw` of a running unit are the engine's
  `crah_fan_speed_pct`, `crah_valve_open_pct` and `crah_unit_duty_kw`. The popover therefore prints 99.5 % and
  129.3 kW, not 72 %, 64 % and 129 kW.
- **D6. The card's "Status" row says what it is.** It reads `Load band` when it prints a band name.

## 3. Laws (each with its proof command)

`node tools/test-conv-datahall-inspector.mjs` (new; real browser, 1440 and 390, dark and light):

| law | check |
|---|---|
| I1 | Each of 30 cabinets opens `aside.rz-inspector.open`: the first and last cabinet of every 5th row, plus 20 seeded picks. Title = the cabinet tag. Six tabs, every tab has at least one row or card. No `undefined`, `NaN` or `null` text. |
| I2 | Every value cell in all six tabs carries `data-basis-param` with an id that exists in the registry, or `data-rz-authored-basis` of 40 or more characters. Every `data-rz-sim` cell shows a computed `::before` content of `"SIM"`. |
| I3 | Cabinet LIVE electrical load = the drawn cabinet's `data-kw` (2 dp). Rack inlet = `rackInletFor(idx)`. ALARMS configured points = the registry limits of `datahall.rack.inlet_c` and `datahall.rack.load_pct`. |
| I4 | Drill (the existing deterministic excursion): a cabinet in the drilled row opens with chip WARNING and an active record naming `datahall.rack.inlet_c`. Before the drill the same cabinet reads NORMAL with no active record. |
| I5 | Every CRAH unit (running and standby) opens the inspector. A running unit's fan, valve and duty cells equal the registry values and hook `cooling.crah_fan_speed_pct`, `cooling.crah_valve_open_pct` and `cooling.crah_unit_duty_kw`. The popover `#cp-grid` prints the same fan and valve. Source grep: no `? 72 :` and no `? 64 :` in `datahall.html`. |
| I6 | Keyboard: focus the floor, move the cursor, press Enter. The inspector opens. Escape closes it and focus returns to the floor. |
| I7 | At 390 px the inspector fits the viewport width and the page does not scroll sideways. 0 page errors in all four runs. |

Existing gates stay green, the whole datahall set: `test-conv-datahall-space` (SP9 card fill and Escape),
`test-conv-datahall-air`, `test-conv-floor-plan --target=datahall.html`, `test-conv-dh-drill --browser`,
`test-datahall-authority`, `test-ict-datahall-operator-runtime`, the cockpit-quiet, contrast and text-floor sets.

Red first: I1–I6 must fail on 455a0bb7d. I7 may already pass; it guards the change.

## 4. Out of scope (Phase B)

- Row inspector (the row panel already carries hooked points, PRD-CONV-DATAHALL-FLOOR 3.6).
- Making `datahall.html` STRICT in `tools/conv-depth-thresholds.json`. Probe M finds equipment by SVG text tags, and
  cabinets have none. The new gate is the strict check for cabinets until the probe learns `[data-rz-equipment]`
  without text.
- The 160 declared-only numerals and 6 bare numerals (row D6) and the label tooltips (row D8).

## 5. Result (v3.146.11)

| measure | before (455a0bb7d) | after |
|---|---|---|
| `test-conv-datahall-inspector.mjs` | 140 of 153 checks failed | PASS, 2618 checks (1440 and 390, dark and light) |
| cabinets that open the six-tab inspector | 0 | 30 of 30 sampled at 1440 dark, 3 per other run |
| CRAH units that open it | 0 | 78 of 78 at 1440 dark |
| running CRAH fan / valve / duty | 72 % / 64 % / 129 kW (literals) | 99.5 % / 99.5 % / 129.3 kW (engine) |
| phone tap | bottom sheet over the panel | inspector only (mutation: sheet back = I7 red, 2 checks) |

Datahall gates unchanged: space 43, air 48, floor plan, drill DR1–DR6, authority, operator runtime, accuracy probe
82/82, live 41. Depth probe on datahall is unchanged (probe M sees no SVG text tags on cabinets; §4).

Found while proving: the CRAH literals (D5) and the phone sheet covering the inspector (screenshot at 390 px).
Open: `js/rz-inspector.js` has no light theme; its panel stays navy in light mode on every page that uses it.
