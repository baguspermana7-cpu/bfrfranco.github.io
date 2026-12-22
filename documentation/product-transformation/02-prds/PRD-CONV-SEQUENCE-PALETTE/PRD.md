# PRD-CONV-SEQUENCE-PALETTE: the sequence figure's palette is complete, and T3 reads it

Source: `node tools/test-rz-diagram-engine.mjs` failed T3 on live v3.144.1 (3 of 135), reported by the peer session
2026-12-22. Drafted 2026-12-22 on cp21 (base: the v3.145.1 candidate).

## 1. Measurement

- **When it broke.** chiller-plant has loaded `js/rz-diagram.js` since v3.105.0 (618233cd5). fuel-system and
  EPMS_Telemetry have loaded it since v3.107.0 (4384f4cf8). The engine draws the sequence-of-operations figure for
  `js/conv/sequence-view.js`. The gate is a ship-gate line, and it is not in `run-conv-release-gates.sh`, so the
  Conventional release set never ran it.
- **What T3 saw.** It scans the page HTML and its linked CSS. `--bd --bd2 --bg1 --bg3 --t1 --t2 --t3` are defined at
  run time, by the style that `sequence-view.js` injects on `.rz-cvm-seq`, so the scan could not see them.
  `--o --g --r --c` (accent and ISA-18.2 state channels) are defined nowhere on fuel-system and EPMS.
- **What renders.** New browser gate, every sequence on all three pages in both themes. Every colour the rendered
  figure names resolves. The lit step is stroked in the modal accent. The figure uses no state channel today, so the
  missing four were a latent gap, not a visible defect.

## 2. Decisions

1. `.rz-cvm-seq` maps the four missing tokens: `--o` to `--cvm-acc`; `--g` and `--r` to the point-state colours
   `--rz-pt-ok` / `--rz-pt-alarm` (falling back to the text colour); `--c` to the text colour. A future state on the
   figure then resolves to the cockpit's own state colours.
2. T3 also reads the local scripts a page loads, because a script can inject the palette.

## 3. Laws

- **SP1** (`tools/test-conv-sequence-palette.mjs`): on chiller-plant, fuel-system and EPMS_Telemetry, dark and light,
  every custom property named in a fill, stroke, colour or style of the rendered figure resolves at that element.
- **SP2**: the lit step is stroked in the modal accent.
- **SP3**: 0 page errors.
- **T3** (`tools/test-rz-diagram-engine.mjs`): every page that loads the engine defines every token it asks for, in
  its HTML, linked CSS or linked local scripts.

## 4. Executed

- SP1-SP3 green on the old and new palette. Mutation: removing `--t1` from `.rz-cvm-seq` turned SP1 red on all six
  page/theme runs; restored.
- T3 with the wider scan on the old palette: red 2, EPMS (`--c --g --o --r`) and fuel (`--c --g --r`). These are
  exactly the real gaps, so the wider scan is not blind. With the new palette: `PASS 135/135`.
- datahallAI also loads `sequence-view.js` (DC AI inspector); its cache token moved with the file.

## 5. The DC AI setpoint block drew on navy

Also reported by the peer session on live v3.144.1. `node tools/audit-vibecode.mjs --strict` failed with
`✗ aurora-navy: js/datahall-ai/sp-inspector.js`. Since v3.105.x (381ed4ef8), the setpoint and sequence block in the
DC AI inspector set `--cvm-bg:#0f172a` and `--cvm-panel:#16213a`, the navy cast the owner withdrew (ANTI_VIBECODE
§A33). It now uses the Conventional modal's graphite: `#121316`, `#191b1f`, text `#e8edf5`, muted `#9aa4b2`.
Re-run: 0 gating findings. `test-dcai-setpoints.mjs`: PASS on 4 classes × 390/1440 × dark/light.
