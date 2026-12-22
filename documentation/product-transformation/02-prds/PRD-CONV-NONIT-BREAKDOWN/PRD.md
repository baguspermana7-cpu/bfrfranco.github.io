# PRD-CONV-NONIT-BREAKDOWN: the Tech Spec itemises non-IT power from the engine, and names the remainder

Source row **E-M1** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:48`): "Heat balance and PUE not
reconciled bottom-up; PUE residual labelled Cooling overhead". Drafted 2026-12-22 on origin/main 468077b74.

## 1. Measurement (468077b74, engine 2.14.0, adopted scenario 30 MW IT)

| where | what it prints | value |
|---|---|---|
| `dc-conventional.html:2073` Tech Spec §2 | "Cooling overhead" = facility − IT | 13,500 kW |
| `:2098` §3 and `:2185` §4 | "Cooling overhead share" = (PUE − 1) × IT | 13,500 kW |
| engine `electrical.ups_loss_kw` | UPS losses at 96 % | 1,250 kW |
| engine `cooling.chiller_input_kw_e` | chiller compressors | 3,212.5 kW |
| engine `cooling.pump_fleet_input_kw` | CHW primary + secondary + CDW pumps | 993 kW |
| engine `cooling.tower_fan_fleet_kw` | tower fans | 274 kW |
| engine `cooling.mech_plant_headroom_kw` | non-IT − UPS − mechanical plant | 7,770.5 kW |

The engine already models 5,729.5 kW of non-IT power bottom-up. That is UPS losses plus a 4,479.5 kW mechanical
plant. The Tech Spec ignores all of it. It calls the whole 13,500 kW PUE residual "cooling". That residual is
more than three times the cooling plant the engine computes. CRAH fans, lighting, distribution losses and
ancillaries are not modelled. So 7,770.5 kW has no named load.

## 2. Decisions

1. The PUE stays the authored design-point 1.45. Deriving it bottom-up needs the unmodelled loads. That is
   parked under E-H3, which covers part-load PUE.
2. Tech Spec §2 replaces "Cooling overhead" with five rows. Each cites its engine key:
   - Non-IT load (PUE 1.45 residual) 13,500;
   - UPS losses 1,250;
   - Mechanical plant (chillers + pumps + tower fans) 4,479.5;
   - Not itemised (CRAH fans, lighting, distribution, ancillaries: not modelled) 7,770.5.
   The rows add up to the residual.
3. §3 and §4 rename the worked example "Non-IT load (PUE residual)". §4 adds one worked example: "Mechanical plant
   input = chillers + pumps + tower fans", with the engine numbers substituted.
4. No visible page outside the Tech Spec says "cooling overhead" for the PUE residual.

## 3. Laws (red first, `tools/test-conv-nonit-breakdown.mjs`)

- **NB1** static: `dc-conventional.html` never labels `facility − IT` or `(PUE − 1) × IT` as cooling.
- **NB2** browser: `buildTechSpecHtml()` prints the five rows. Each value equals its engine key to the display step.
  UPS + mechanical + not itemised = the residual within 1 kW.
- **NB3** browser: the mechanical worked example equals `cooling.mech_plant_input_kw`. Its substitution names the
  three engine terms. No HTML entity prints as text. With a dark OS preference the canvas stays white. 0 page
  errors.

## 3b. Row E-H3: the design-point PUE applied off-design

The registry says `site.pue` is the dPUE at the design point, and that off-design values are UNAVAILABLE without
an approved curve. The engine still multiplies the 75 %-load IT by it. The KPI captioned it "Target ≤1.5": a target
caption on a value that is neither a target nor measured.

- **Decision.** Keep the value, because blanking it would blank facility load, non-IT load and carbon, which all
  follow from it. Say what it is:
  - the KPI caption reads `dPUE · 75 % load`, derived from IT ÷ design IT;
  - the registry `site.pue` and `site.facility_load_kw` say part-load PUE is not modelled.
- **Parked.** A real part-load PUE needs an approved part-load curve, which `conv-design-basis.js` already
  validates. That is owner data, not code. E-H3 stays PARTIAL until the curve exists.
- **NB4** static: no target caption on the PUE. The registry text says part-load PUE is not modelled. Browser: the
  caption equals `dPUE · ${round(IT / IT_design × 100)} % load`. Red on the old page: "captions the PUE with a
  target".

## 4. Found while proving it

- **Literal entities.** `E()` escaped the `&` of entities the builder writes on purpose. Every basis column and
  formula printed `&minus;`, `&divide;` and `&times;` as text: 113 in one document. `E()` now keeps a named or
  numeric entity and still escapes `<`, `>` and a bare `&`.
- **Dark canvas.** The document set no page background. Under a dark OS preference, Chrome painted the canvas
  #121212 under #222 text, so the preview window was unreadable. It is now `color-scheme: light` on white paper.

## 5. Executed (v3.142.1)

Red on 468077b74: NB1 ×3 and NB2. Mutating `E()` back gave 113 literal entities. The old canvas was measured at
rgb(18,18,18). Green: `PASS conv non-IT breakdown — NB1 + NB2-NB3 browser: UPS 1250 + mechanical 4479.5 + not
itemised 7770.5 = 13500 kW`. The table and the worked example screenshots were read.
