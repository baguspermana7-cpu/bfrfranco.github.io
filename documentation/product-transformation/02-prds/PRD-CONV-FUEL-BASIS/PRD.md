# PRD-CONV-FUEL-BASIS: the bulk tank is back-solved, and nothing calls 48 h a sourced target

Source row **E-L5** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:62`): "Tank ASSUMED but back-solved
from the 48 h target; ICT hard-codes PUE". The ICT half was closed by PRD-CONV-ICT-ACCESS (v3.142.1): the Bases line
reads `SNAP.site.pue`. Drafted 2026-12-22 on v3.142.1 (cp18 3c48dfea9).

## 1. Measurement

| where | what it says | what is true |
|---|---|---|
| `js/conv-engine.js:506`, `:924`, `:931` | "The sourced 48 hr autonomy TARGET is preserved"; source `09 lines 133-147` | Review doc 09 (owner's local `conv/review/`, not in the repo) gives the formula and a **worked example**: 60,000 L × 0.90 × 0.85 = 45,900 L, so 956 L/h lasts 48 h at about 2.7 MW. It states no autonomy requirement. |
| engine `fuel.tank_capacity_l` 972,737 L | ASSUMED, "sized to hold the autonomy target" | Back-solved: 48 h × 15,503 L/h ÷ (0.90 × 0.85). The 0.85 is the **simulated** fill level, so the tank is sized for the level the simulation happens to show. A full tank gives 56.5 h. |
| `manual/fuel-system.html:338`, `manual/dc-conventional.html:367` | "assumed sizing to preserve / retain the 48 h target" | Same misreading. |
| `manual/fuel-system.html:459` | "48.0 hr ✓ exceeds the authored 24 hr duration objective" | The 24 h comparison is valid. The 48.0 h itself only reproduces the sizing. The manual does not say so. |
| Tech Spec §7.1 `dc-conventional.html` | "Bulk tank capacity … MODEL.fuel.tank_capacity_l" | The basis column hides that the value is an assumption back-solved from the autonomy figure. |
| `tools/test-telemetry-docs.mjs:207` (EPMS reference list) | "Uptime Institute … 48 hr fuel autonomy requirement for Tier III/IV" | **Not verified.** The Tier Standard text is not in the repo, and the search I ran gave no checkable source. Parked: see §5. |

So 48.0 h on every surface is an input played back, not a check. A reader sees "48.0 h ✓" and concludes that the tank
meets a requirement. No requirement was ever supplied.

## 2. Decisions

1. Values stay. The tank, usable fraction and level are owner data. Changing them without a Basis of Design is
   invention in the other direction.
2. Every "sourced target" or "preserve the 48 h target" claim goes. The engine comments, the registry method and the
   two manuals say: back-solved so the simulated level gives 48 h at the campus burn. The 48 h is the arithmetic of a
   worked example in review doc 09. No autonomy requirement has been supplied.
3. Registry `fuel.autonomy_hr` keeps doc 09 as the source of the **formula**. Its method says that the value at the
   simulated level reproduces the tank sizing, so it is not an independent check.
4. Tech Spec §7.1 basis for the bulk tank reads "ASSUMED · back-solved from the autonomy figure, not a surveyed
   tank". It has no new numbers.
5. The manual's worked example keeps the 24 h comparison and adds one clause: the 48.0 h reproduces the sizing.

## 3. Laws (`tools/test-conv-fuel-basis.mjs`, red first)

- **FB1** static: no file in the repo (except CHANGELOG, changelog.html, llms and search artefacts) pairs 48 h with
  "sourced", "target" or "preserve" for fuel autonomy.
- **FB2** static: registry `fuel.tank_capacity_l` method says "back-solved" and "worked example". `fuel.autonomy_hr`
  method says it "reproduces the tank sizing".
- **FB3** engine: the sizing identity holds, tank × usable × level ÷ burn = 48.0 h within 0.05. At level 100 the
  engine's own formula gives more than 48 h. So the 48 h is tied to the simulated level, which the text must say.
- **FB4** browser: Tech Spec §7.1 bulk-tank basis contains "back-solved". 0 page errors.

## 4. Proof plan

Red on cp18 3c48dfea9: FB1 (engine ×3, manuals ×2), FB2 ×2, FB4. Green after the edits. Then document-parity,
fire-fuel-operator, conv-formula, parameter-registry, generator freshness, explain index, and asset tokens.

## 5. Parked

- **EPMS Uptime citation** (`EPMS_Telemetry.html` reference list, locked by `test-telemetry-docs.mjs:207`). This needs the
  Tier Standard: Topology text. My recollection is a 12 h on-site fuel minimum, but that is not verified. The fix needs
  the owner to supply the standard text, or a permitted download.
- **Real autonomy requirement**: a Basis of Design figure (owner data). When it exists it becomes
  `fuel.autonomy_required_hr`, and the page compares against it.

## 6. Executed (v3.142.1)

Red on cp18 3c48dfea9: FB1 ×11 (engine ×3, manuals ×3, Tech Spec worked example "matches 48 hr canonical", a gate
comment; audit files describing the defect are excluded) and FB2 ×2. Green: `PASS conv fuel basis — FB1-FB3 + FB4
browser: tank back-solved to 48 h at 85 %, 56.5 h full; no sourced-target claim`. Also green: conv-formula (185),
parameter-registry, generator freshness, explain-db, explain-ask 22/22, conv-calc, document-parity,
fire-fuel-operator, quantity-truth 1935/0, day-tank, non-IT breakdown, basis-drawer, probe 82/82. No value changed.

## 7. Amendment: row E-M4, the load an autonomy holds at (PARTIAL)

Row E-M4: "Fuel specific consumption 30–40 % above full-load diesel data; 48 h target holds only at 75 % load".

- **Measured.** At design IT (4 × 10,000 kW) the engine's own recompute gives 36.0 h, not 48. dc-conventional printed
  "48 hrs · bulk tank @ campus load". Tech Spec §7 called the operating 43,500 kW "full facility load".
- **Decision.** The engine publishes `fuel.generator_consumption_design_lph` (IT design × dPUE × specific consumption
  = 20,670 L/h) and `fuel.autonomy_design_hr` (36.0 h). These are DERIVED registry rows. Every autonomy surface names
  its load: the dc-conventional row reads "48 hrs · bulk tank at 43,500 kW · 36 at design". The fuel KPI line adds
  "36.0 h at design load". Tech Spec §7 says "operating load" and adds an "Autonomy at design load" row.
- **Laws.** FB5: engine design autonomy = usable ÷ (IT design × dPUE × sfc), shorter than now, and equal to it at
  design IT. FB6: both registry rows are DERIVED with a formulaExpr. FB7 browser: the three surfaces print it.
  Red on c44793ff3: FB5 ×4, FB6 ×2. Green after the change. Probe CONV-Test-4b kept its surface literal; it was
  updated to the new text.
- **Parked.** The specific consumption 0.356384 L/kWh comes from the retired 956 L/h at 2,682.5 kW pair. Re-sourcing it
  needs a named genset fuel curve at the per-set loading, which is owner data or a permitted download. E-M4 stays
  PARTIAL until then.
