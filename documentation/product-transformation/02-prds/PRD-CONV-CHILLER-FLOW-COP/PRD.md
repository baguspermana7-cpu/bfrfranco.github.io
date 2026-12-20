# PRD-CONV-CHILLER-FLOW-COP: each chiller's flow carries its own duty; COP says what it divides

Owner: "Continue. Improve more" (2026-12-19). Source rows **E-M2** and **E-M3** in
`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md`. Both were re-proven on cp14 (engine 2.12.0) before this
draft. Ships after v3.138.9.

## 1. Measurement (engine 2.12.0)

### 1.1 E-M2: two per-chiller flows, the page loops on the IT-only one

| field | value | formula |
|---|---|---|
| `cooling.flow_per_machine_lps` | 134.7 L/s | IT-only reference 943.0 / 7 running |
| `cooling.chiller_unit_chw_flow_lps` | 140.3 L/s | unit duty 4,464.3 kW / (4.186 × 7.6) |
| `cooling.chw_primary_pump_flow_lps` | 140.3 L/s | = unit flow |

`chiller-plant.html:1149` sets `LOOP_FLOW_DESIGN = CHW.flowPerMachine` (134.7). At 134.7 L/s a chiller carrying
4,464.3 kW gives ΔT = 4,464.3 / (4.186 × 134.7) = **7.92 K**, while the page prints 7.6 K. The primary pump beside it
runs 140.3 L/s. One machine, two flows.

### 1.2 E-M3: "Plant COP" is the compressor COP

- `cooling.plant_cop` 9.73 = evaporator duty 31,250 / chiller input 3,212.5 kW.
- `cooling.plant_kw_per_rt` 0.36 = 3,212.5 / 8,885.4 RT.
- The plant also draws pumps 993 kW and tower fans; `cooling.mech_plant_input_kw` = 4,479.5 kW, so a plant-level
  COP is 31,250 / 4,479.5 = **6.98** (0.50 kW/RT).
- `chiller-plant.html:2226–2227` labels 9.73 "Plant COP" and 0.36 "Plant kW / RT". `js/conv/internals/chiller.js:258`
  labels it "COP (duty ÷ input)", which is correct for one chiller.

## 2. Decision (engine 2.12.0 → 2.13.0)

- `flow_per_machine_lps` is retired as a loop basis. The chiller page's loop design flow reads
  `chiller_unit_chw_flow_lps`. `flow_per_machine_lps` stays published (it is a reference share of the IT-only flow),
  renamed in labels "IT-only reference share"; no page uses it as a setpoint.
- The engine publishes both COPs:
  - `cooling.chiller_cop` = duty / chiller input (9.73), the compressor COP;
  - `cooling.plant_cop` = duty / `mech_plant_input_kw` (6.98), and `plant_kw_per_rt` = `mech_plant_input_kw` / RT
    (0.50).
  The page prints "Chiller COP" and "Plant COP" as two rows. The chiller internal keeps "COP (duty ÷ input)" and
  binds to `chiller_cop`.
- Registry: `chiller_cop` derived (deps duty, chiller input); `plant_cop` deps move to `mech_plant_input_kw`.

## 3. Laws (`tools/test-conv-chiller-flow-cop.mjs`, red on v3.138.9 first)

- **CF1** printed ΔT = unit duty / (c_p × loop design flow) within 0.05 K, on the chiller page in a browser.
- **CF2** loop design flow = `chiller_unit_chw_flow_lps` = primary pump flow.
- **CF3** `plant_cop` × `mech_plant_input_kw` = evaporator duty (± 0.5 %); `chiller_cop` × chiller input = duty.
- **CF4** page rows "Chiller COP" and "Plant COP" equal the two engine values; no row labelled "Plant" prints the
  compressor value.
- **CF5** perturbation: raising the pump power lowers `plant_cop` and leaves `chiller_cop`.
- Unchanged: test-conv-calc, registry, formula, chiller internals gates, conv release set.

## 4. Out of scope

- E-M9 (R-1234ze(E) saturation pressures): needs a sourced saturation table (CoolProp or the manufacturer) first.
- E-M10 (grid factor 0.42): no official ESDM Java-Bali figure found yet; stays parked.

## 5. Executed (v3.138.12, 2026-12-20)

Shipped as drafted, with these decisions and additions:

- **Red first.** `tools/test-conv-chiller-flow-cop.mjs` failed 13 static findings on v3.138.11 (loop flow on the IT
  share, no `chiller_cop`, `plant_cop` × plant input ≠ duty, registry deps, unit panel binding, CF5 did not move) and 7
  browser findings (loop flow, five efficiency rows).
- **Input rows (added).** The efficiency card's "Input power" row printed the compressor input (3,213 kW) under the
  label "Chiller plant input power". It is now "Chiller input" (compressors), beside a new "Plant input" (4,480 kW,
  `mech_plant_input_kw`). CF4 fails any row labelled "Plant" that prints a chiller-only figure.
- **Key moves.** `plant_cop` / `plant_kw_per_rt` keep their names and change boundary; the old values moved to
  `chiller_cop` / `chiller_kw_per_rt`. Consumers rebound: the unit control panel (`js/conv/internals/chiller.js`), the
  Carnot fraction (registry formula), `test-conv-internals-core`, `test-conv-plant-internals` L4 (now checks both),
  `test-conv-chiller-cycle`, `test-operator-cockpit-regressions` (plant 6.98 / 0.50), control points (labels name the
  boundary, `chiller_cop` added to the what-if list).
- **`flow_per_machine_lps`** stays published as the IT-only share, registry `display: internal` with the reason.
- **Engine pin.** `conv-engine.js?v=2.13.0` on the eight cockpits (the token is the version the page trusts; a
  missed token leaves the page UNAVAILABLE, which the first browser run showed).
- **Motion scale (found by the editorial ratchet).** Three new rows raised chiller-plant's off-scale durations
  212 → 221: every `[data-point]` carried a literal 240 ms crossfade from `css/conv-motion.css`. It now uses
  `--rz-dur-menu` (200 ms, inside MO2's 160-300 ms), which lowers the count on all eight cockpits.
- **Manual.** `manual/chiller-plant.html` still printed the pre-2.5.0 COP 6.06 / 5,153.4 kW / 0.58 kW/RT and the
  134.7 L/s split as the loop flow; both now print the engine 2.13.0 pairs and the 140.3 L/s loop flow.
