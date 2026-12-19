# PRD-CONV-WATER-BALANCE: the tower's water follows its heat; the Tech Spec prints the engine's UPS modules

Owner: "Continue. Improve more" (2026-12-19). Source rows: **E-H1** and **E-H6** in
`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md`. Both were re-proven on v3.138.8 (rebased on 3cf38b8d2)
before this draft was written.

## 1. Measurement

### 1.1 E-H1: WUE is an input; the tower balance is solved backwards from it

`js/conv-engine.js`:

- `environment.wue_l_per_kwh` = **1.20** is an authored constant (`:559`).
- `waterFlowLpmForWue()` (`:501`) sets the make-up to WUE × IT / 60 = 1.20 × 30,000 / 60 = **600 L/min**.
- The tower balance (`:2078–2085`) then splits that make-up:

  | term | value | formula |
  |---|---|---|
  | drift | 3 L/min | make-up × 0.005 |
  | blowdown | 149.3 L/min | (make-up − drift) / C, with C = 4 |
  | evaporation | 447.8 L/min | the rest |

The same snapshot says the towers reject **34,462.5 kW** (`cooling.tower_rejection_kw_th`). Evaporating 447.8 L/min
removes 447.8 / 60 × 2,430 kJ/kg = **18.1 MW**, about half of what the towers must reject. The water side and the
heat side of one plant disagree by a factor of two.

Drift is also on the wrong base. `TOWER_DRIFT_FRACTION = 0.005` is documented as "0.5 % of makeup". The Cooling
Technology Institute states drift as a fraction of the **circulating** water flow: 0.0005–0.005 % for modern
eliminators. The circulating flow is 7 running chillers × 235.2 L/s = 98,784 L/min.

### 1.2 E-H6: Tech Spec UPS module count

`dc-conventional.html:2429` prints `['UPS module count','2 (A + B feed)','MODEL.electrical.ups_module_count']`. The
string is authored. It cites an engine leaf whose value is **64** (32 modules per system × 2 systems).

## 2. Decision (engine 2.11.0 → 2.12.0)

### 2.1 The tower water balance is solved forwards, from heat

| field | kind | value | basis |
|---|---|---|---|
| `water.latent_fraction` | ASSUMED | 0.85 | share of tower heat leaving as evaporation, from the CTI/Baker evaporation rule E = 0.00085 × Q(gpm) × range(°F); the rest leaves as sensible heat to the air |
| `water.h_fg_kj_per_kg` | ADOPTED | 2,430 | latent heat of water near 30 °C |
| `water.tower_drift_fraction_circ` | ADOPTED | 0.00005 | 0.005 % of circulating flow (CTI, upper end for modern eliminators) |
| `water.evaporation_lpm` | derived | rejection × latent fraction / h_fg × 60 | ≈ 723 L/min |
| `water.blowdown_lpm` | derived | evaporation / (C − 1) | ≈ 241 L/min |
| `water.drift_lpm` | derived | circulating flow × drift fraction | ≈ 4.9 L/min |
| `water.flow_lpm_for_wue` (make-up) | derived | evaporation + blowdown + drift | ≈ 969 L/min |
| `environment.wue_l_per_kwh` | derived (was authored 1.20) | make-up × 60 / IT kW | ≈ **1.94 L/kWh** |

- `wue_target_l_per_kwh` stays at 1.30 and is still published as a target. The cockpit already compares the target
  with the derived value; it will now show that the target is missed. That comparison is the honest one.
- `wueFromFlowLpm()` is kept. The relation `WUE = make-up × 60 / IT` stays an identity.

### 2.2 E-H6

The Tech Spec row reads the engine: `ups_module_count` (64), with the text "64 (32 per system × 2 systems, A + B
feed)", built from `ups_modules_per_system` and `ups_system_count`.

## 3. Laws (`tools/test-conv-water-balance.mjs`, red on v3.138.8 first)

- **WB1 heat.** evaporation × h_fg / 60 = tower rejection × latent fraction (±0.5 %). The law recomputes this; it
  does not trust the engine's number.
- **WB2 balance.** make-up = evaporation + blowdown + drift. Blowdown = evaporation / (C − 1). Drift = circulating
  flow × drift fraction, where the circulating flow is recomputed from the chiller CDW flows.
- **WB3 WUE.** WUE = make-up × 60 / IT (±0.005). WUE is not an authored constant in the parameter registry: its
  evidence class is derived, with deps on the tower rejection.
- **WB4 perturbation.** Raising IT load 10 % raises WUE's numerator and denominator together. Raising the tower range
  or the rejection alone raises WUE. Raising C (cycles) lowers the blowdown.
- **WB5 pages.** `dc-conventional`, `water-system` and the Tech Spec PDF print the derived WUE, all the same number.
  The reviewer probe CONV-Test-4 and the cross-page check (`probe-accuracy-validation.mjs:248,596–603`) move from the
  authored "1.20" to the engine value. The cross-page agreement assertion itself is kept.
- **WB6 Tech Spec.** The UPS module count row equals `electrical.ups_module_count` (64), and the page source holds no
  literal "2 (A + B feed)".
- **Unchanged:**
  - `test-conv-calc` (the 600 L/min check moves to the new identity);
  - the parameter registry and formula gates;
  - `test-conv-cooling-water-ui`;
  - the conv release set;
  - the engine version pin.

## 4. Risks

- CONV-Test-4 is a reviewer acceptance test. It encodes 1.20 because the old basis doc (09, lines 99–104) set WUE as
  an input. This PRD changes the expectation, not the test's intent: it still checks that every page prints the same
  WUE and that the WUE is the engine's. ACCURACY_VALIDATION Rule 4 ("marketing target ≠ derived value") calls for
  the change. It is recorded in that standard.
- Fixture files in `test-conv-cooling-water-ui.mjs` carry `wue_l_per_kwh: 1.20` stubs. They stay as fixtures; only
  the live-engine assertions move.

## 5. Out of scope

- E-M10: the grid factor 0.42. It needs a sourced Java-Bali emission factor (ESDM); search first.
- E-C1 and E-C2: re-prove them first, because EPMS changed after 2026-11-16.

## 6. Executed (v3.138.9, engine 2.12.0)

The final gate `tools/test-conv-water-balance.mjs` is red on v3.138.8 with 12 findings and green here.

Measured results: tower rejection 34,462.5 kW → evaporation 723.3, blowdown 241.1, drift 4.94 L/min (0.005 % of
98,794 L/min circulating) → make-up **969.3 L/min** → WUE **1.94 L/kWh** (target 1.30, missed). All-treated WUE
1.95 (977.3 L/min incl. 8 L/min domestic).

Decisions taken while executing:

- `environment.wue_l_per_kwh` and `water.wue_all_treated_l_per_kwh` are DERIVED with `formulaNotExpressible`: the
  formula is make-up × 60 / IT, but the make-up itself is proportional to the heat, so IT cancels in the measured
  perturbation and the registry rule "formula variables ⊆ deps with a measured edge" cannot hold for IT. Their only
  dep is `water.flow_lpm_for_wue`.
- The drift fraction keeps its key `water.tower_drift_fraction` (value 0.00005, now a fraction of the circulating
  flow) instead of a new `_circ` key, so no consumer breaks; `water.circulating_lpm` is new and derived.
- The Tech Spec printed more page literals than §1.2 named. All were bound to the snapshot in the same release:
  - §5.7 mass balance split the make-up by its own 0.85 / 0.002 / 0.17 factors "at 6 CoC" (engine runs 4);
  - §5.10 annual evaporation, drift and blowdown used the same factors;
  - "Effective WUE" added a typed 0.034;
  - UPS efficiency and fuel usable fraction were typed;
  - §5.2/5.3 taught `Flow = WUE × IT / 60`, which is now the derivation run backwards. It shows the balance and
    then WUE from it.
  WB6 now fails any Tech Spec row that types a number beside an engine key, any `waterFlowLpm * 0.xx`, and the 0.034.
- `water-system.html` raw tank (TK-101) stays "4 h of total treated flow": 977.3 × 240 = 235 m³ → **240 m³**
  nominal (was 150 m³ on 608 L/min).
- Docs moved to the engine numbers: manuals `water-system`, `dc-conventional`, `datahall`; `prd/dc-conventional`;
  their contracts in `test-conv-document-parity` and `test-telemetry-docs` (replacement map, not deletion). The conv
  manual and PRD also still printed tower rejection 36,403.4 kW (the rated-power figure retired in engine 2.10);
  they print 34,462.5 kW now.
- `probe-accuracy-validation.mjs` reads the expected WUE and make-up from the engine in Node; CONV-Test-4,
  TS-CONV-9a, DOC-CONV and X-Test-2 still assert every surface prints that one number.
- WUE point limit (`data/conv-limits.curated.json` `water.wue_l_per_kwh`): the warning sat at the 1.30 design
  target. With WUE derived (1.94) that became a standing warning at rest, "SYSTEM WARNING" on the water status bar,
  with no operator action (ISA-18.2 §5.3), and gate R1 of `test-conv-point-status-core` rejected the nominal outside
  the normal band. The warning now flags abnormal water use: hi_warn 2.2 L/kWh (about +13 % over the design point,
  a make-up near 1,100 L/min: stuck blowdown, overflow or leak), ASSUMED. The missed target stays visible as the
  "Target ≤ 1.30" line beside the value.
