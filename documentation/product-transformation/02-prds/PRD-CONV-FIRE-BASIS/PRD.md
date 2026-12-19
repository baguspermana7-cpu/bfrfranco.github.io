# PRD-CONV-FIRE-BASIS: the conventional fire pumps, pressures and agent hold together

Owner: "Continue improve more, rancang prd detail" / "Jika sudah selesai lanjutkan yg lain" (2026-12-19).
Source: `standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md`, rows E-H5, E-M6, E-M7, E-M8 and C-A6. The
plan's status table (§11) still lists all of them as OPEN. Each was re-proven on HEAD 856f23e2f (v3.138.4) before
this PRD was written. C-A7 (pump setpoints were page literals) is already closed: the setpoints come from
`data/control-points.curated.json`, and the control registry's law C16 checks their NFPA 20 spacing.

## 1. Measurement (HEAD 856f23e2f)

Engine `fire` snapshot: static 12.5 bar, demand 2,500 L/min, reserve 114 m³. The page `fire-system.html`
and the control registry say the following.

| row | what the page says | why it is wrong |
|---|---|---|
| E-H5 | FP-01 "227 m³/h @ 120 m · 75 kW" (pump card `:861`, inspector `:1448`) | Hydraulic power alone is ρ g Q H = 1000 × 9.81 × 0.0631 × 120 = **74.3 kW**. Shaft power at about 75 % pump efficiency is about 99 kW. NFPA 20 also requires the motor to carry the 150 % flow point. A 75 kW motor trips. |
| E-H5 | JP-01 "18 m³/h @ 140 m · 5.5 kW" (`:857`, `:1459`) | Hydraulic power is 6.9 kW, which is more than the motor. The flow is also wrong. 18 m³/h is 300 L/min, which is more than one sprinkler discharges (K80 at the 0.5 bar minimum gives 57 L/min). A jockey that large holds pressure while a head is open, so the main pump never starts. NFPA 20 A.4.27 sizes the jockey below the flow of one sprinkler. |
| E-M6 | jockey stop 12.8 bar, static 12.5 bar (registry, engine) | Standard sprinkler components are rated 12.1 bar (175 psi), per NFPA 13 §7.1 and NFPA 20 §4.8. The header sits above that rating at rest. The limits registry warns only at 14 bar ("PN16"). |
| E-M7 | The agent is stated four ways: "FM-200 status" (meta description), "N2 purge / nitrogen inerting", "N2-GEN-01 · Inert Gas Generator" with a release circuit, abort station and 600 s hold time, and "Stage 5: Inert gas / pre-action released" | The drawing FS-M-101 (`js/conv/fire-sheet.js`) and the equipment catalogue (`payloads.js`) say what the system is: **pre-action sprinklers, with nitrogen as the supervisory gas in the dry pipe**. Nitrogen is not discharged on a fire. Release circuit, abort station and hold time belong to a gaseous system this site does not have. |
| E-M8 | The reserve is sized on 2,500 L/min; the pumps are rated 227 m³/h (3,785 L/min) | Sizing the reserve on system demand is correct (NFPA 22: demand × duration). The page never says so, and it never shows what the rated pump flow does to the reserve, so the two numbers read as a contradiction. |
| C-A6 | FP-02 card: "battery charger OK · fuel 88 %"; inspector: "Battery charger OK", "Fuel level 88 %", "Last test 2026-05-12" on both pumps | All are authored strings, shown as live controller state. No point, engine field or registry row stands behind them. |

## 2. Decision

All pump, pressure and motor numbers come from the engine. The page keeps none. Engine `2.10.0` → `2.11.0` (minor:
new fields, and `static_pressure_bar` moves). The pin moves on all 8 conventional pages and in
`js/rz-engine-versions.js` in the same commit.

### 2.1 Engine `fire` inputs (all ASSUMED; no site hydraulic calculation exists)

| field | value | basis |
|---|---|---|
| `pump_rated_flow_m3h` | 227.1 | 1,000 US gpm, a listed NFPA 20 size, ≥ the 150 m³/h demand |
| `pump_rated_pressure_bar` | 9.5 | net rated pressure (96.8 m) |
| `pump_churn_ratio` | 1.20 | churn pressure / rated pressure, within the NFPA 20 §6.2 limit of 1.40 |
| `pump_overload_flow_ratio` / `_head_ratio` | 1.50 / 0.65 | the NFPA 20 §6.2 overload point |
| `pump_efficiency_rated` / `_overload` | 0.78 / 0.70 | horizontal split-case at BEP and at 150 % (ASSUMED, no vendor curve) |
| `suction_static_bar` | 0.5 | flooded suction from the above-ground reserve |
| `component_rating_bar` | 12.1 | 175 psi standard component rating |
| `jockey_rated_flow_m3h` | 3.0 | 50 L/min, below one K80 head at 0.5 bar (57 L/min) |
| `jockey_efficiency` | 0.40 | small multistage pump (ASSUMED) |

### 2.2 Engine `fire` outputs (computed)

- **Pump pressures.**
  - `pump_rated_head_m` = P_rated / (ρ g).
  - `pump_churn_bar` = ratio × P_rated.
  - `max_system_pressure_bar` = churn + suction. This is also the NFPA 20 A.14.2.6 jockey stop: churn plus minimum static.
  - `static_pressure_bar` = `max_system_pressure_bar`, the header at rest after the jockey stops (was the constant 12.5).
- **Pump power.**
  - `pump_shaft_kw_rated` = ρ g Q H / η at the rated point.
  - `pump_shaft_kw_overload` = the same formula at the overload point.
  - `pump_motor_kw` = the smallest IEC 60072 size ≥ the larger of the two shaft powers. No service-factor credit is taken.
- **Jockey.**
  - `jockey_head_m` = (jockey stop − suction) / (ρ g).
  - `jockey_shaft_kw` = the same power formula.
  - `jockey_motor_kw` = the smallest IEC size ≥ the jockey shaft power.
- **Reserve at rated pump flow.** `duration_at_pump_rated_min` = stored volume / rated pump flow. The reserve stays
  sized on demand, and the page now says so.

Expected results:

| output | value |
|---|---|
| rated head | 96.8 m |
| churn | 11.4 bar |
| max system pressure (= static) | 11.9 bar |
| main pump shaft power | 76.8 kW rated, 83.6 kW at 150 % |
| main pump motor | **90 kW** |
| jockey head | 116.2 m |
| jockey shaft power | 2.4 kW |
| jockey motor | **3 kW** |
| reserve at rated pump flow | 27.7 min |

### 2.3 Pressure ladder (control registry, C16 spacing kept)

| switch | was (bar) | now (bar) | rule |
|---|---|---|---|
| jockey stop | 12.8 | 11.9 | equals the engine's churn + suction |
| jockey start | 11.5 | 11.2 | ≥ 0.69 bar below the jockey stop |
| FP-01 start | 10.5 | 10.8 | ≥ 0.34 bar below the jockey start |
| FP-02 start | 9.5 | 10.1 | ≥ 0.69 bar below FP-01 |
| low alarm | 8.5 | 8.5 | stays below the last start |

The limits row `fire.static_pressure_bar`:

| band | was (bar) | now (bar) | why |
|---|---|---|---|
| nominal | 12.5 | 11.9 | the new header pressure at rest |
| lo_warn | 10.5 | 10.8 | equals FP-01 start (law C16 already ties lo_warn to it) |
| hi_warn | 14 | 12.1 | the component rating |
| hi_alarm | 16 | 14 | unchanged band above the warning (ASSUMED) |

### 2.4 Page copy

- The FP-01 and FP-02 cards and the inspector read rated flow, head, motor kW and the start setpoint from the engine
  and the registry.
- FP-02 says "battery and fuel: not monitored on this page" instead of "OK / 88 %".
- "Last test 2026-05-12" becomes "Test interval: weekly churn (NFPA 25), no test log on this page". This follows owner
  default §10.2 of the plan: show the standard interval, not a fake record.
- The inspector entry for N2-GEN-01 becomes "Nitrogen generator · pre-action supervisory gas". It lists the
  supervisory pressure, the mode, and the zones it supervises. The release circuit, abort station and hold time are
  removed.
- Stage 5 log reads: "pre-action valves open; water reaches the zone piping and discharges at the heads that have
  fused".
- The meta description says "pre-action sprinklers" instead of "FM-200".
- The og and twitter descriptions say "nitrogen-supervised pre-action". The title "Fire System & N2 Purge Control"
  stays: nitrogen purging of pre-action pipe is a real practice, and a title change would churn the sitemap, llms
  and search index for no accuracy gain.
- The jockey simulated flow (`fireView().q`) uses the engine's jockey flow, and the main pump flow uses the engine's
  rated flow (was 18.0 / 227.0 literals).

## 3. Laws (`tools/test-conv-fire-basis.mjs`, new ship gate; red on 856f23e2f first)

- **FB1 pressure.**
  - `max_system_pressure_bar` ≤ `component_rating_bar`.
  - `static_pressure_bar` ≤ `component_rating_bar`.
  - The registry jockey stop equals `max_system_pressure_bar` (±0.05).
  - Limits `hi_warn` equals `component_rating_bar`.
- **FB2 motor.**
  - `pump_motor_kw` ≥ both shaft powers.
  - `jockey_motor_kw` ≥ the jockey shaft power.
  - Both motor sizes are in the IEC list.
  - Each shaft power recomputes from ρ g Q H / η within 0.5 %. The law computes this itself; it does not trust the
    engine's number.
- **FB3 jockey.** The jockey flow is below one K80 head at 0.5 bar (80 × √0.5 = 56.6 L/min).
- **FB4 reserve.**
  - Demand ≤ rated pump flow.
  - `required_capacity_m3` = demand × duration, so the reserve is sized on demand.
  - `duration_at_pump_rated_min` = stored / rated flow.
- **FB5 page source.** `fire-system.html` contains none of the following:
  - the pump-spec literals: `227 m³/h`, `75 kW`, `5.5 kW`, `18 m³/h`, `@ 120 m`, `@ 140 m`, `227.0`, `18.0 :`;
  - the fake controller state: `fuel 88`, `Fuel level`, `Battery charger', authorityState('OK')`, `Last test`;
  - `FM-200`;
  - the gaseous words on the nitrogen generator: `Inert Gas Generator`, `Release circuit`, `Hold time`;
  - `Inert gas /`.
- **FB6 browser** (390 and 1440 px, 0 page errors).
  - The FP-01 card shows `90 kW` and `227 m³/h`.
  - The JP-01 card shows `3 kW` and `3 m³/h`.
  - The inspector for FP-02 shows no `88`.
  - The header gauge at rest reads `11.9 bar`.
- **Unchanged (must stay green):**
  - control registry C1–C16 (C16 with the new ladder);
  - the conventional parameter registry;
  - the fire runtime-authority gate;
  - fire-calc;
  - the conv release set;
  - the engine version-pin gate.

## 4. Out of scope (stay OPEN in the plan)

- E-C1 and E-C2 (EPMS generator fleet and transformer loading).
- E-H1, E-H2, E-H3, E-H6, E-H7.
- E-M1–M5, M9, M10.
- C-A11 (the conv HMI sheets claim the DC AI engine). Next PRD.
- **Found while executing:** the stage machine still runs a 30 s "ABORT" countdown before release (Stage 4,
  `MCP-01 / ABORT-01`). An abort station is a gaseous-system device (NFPA 2001). A pre-action release has no
  abort. This was left as is because it changes the stage machine that the runtime-authority gate drives. It is
  recorded as new finding F-AB1 for the next fire tranche.

## 5. Docs

- CHANGELOG v3.138.7.
- `standarization/` conventional standard: a fire-basis section.
- The audit plan's §11 status table is reconciled against evidence. E-4, C-A6 and C-A7 are marked with versions; the
  rest is re-proven or left OPEN, with no assumption that silence means done.
