# PRD-CONV-SHEET-SOURCE: each drawing names its own source; the pre-action release has no abort

Owner: "Continue. Improve more" (2026-12-19). Source rows:

- **C-A11** in `standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md`. The plan's §11 lists it OPEN (re-proven
  2026-12-19).
- **F-AB1**, found while executing PRD-CONV-FIRE-BASIS (v3.138.7) and recorded there.

All rows were measured on HEAD 5f3ab0c01 (v3.138.7) before this PRD was written.

## 1. Measurement (HEAD 5f3ab0c01)

### 1.1 C-A11: every conventional drawing claims the DC AI engine

`js/rz-hmi-sheet.js:307` writes one sentence into `data-rz-authored-basis` on every sheet it draws:

> counts, ratings and design temperatures come from the DC AI engine snapshot (…) through
> js/datahall-ai/hmi-sheets.js; live values and states from the equipment payload (hmi-payloads.js)

The sentence is true only for the 43 DC AI sheets built by `Sheet()` in `js/datahall-ai/hmi-sheets.js`. The
renderer also draws **16 conventional sheet definitions**, and none of them loads that engine, that file or that
payload builder:

| builder | sheets | what it actually reads |
|---|---|---|
| `js/conv/fire-sheet.js` | FS-M-101 | control registry (`RZControlPoints`); values from the page's reads |
| `js/conv/fuel-sheet.js` | FU-M-101 | `CONV_CALC.getFleet`, control registry |
| `js/conv/water-sheet.js` | WT-M-101 | control registry |
| `js/conv/chiller-sheet.js` | CH-M-101, CH-M-102 | `CONV_CALC.listHalls` / `getFleet`, control registry |
| `js/conv/epms-sheet.js` | E-S-101 | parameter registry (`RZ_CONV_PARAMETERS`) |
| `js/conv/epms-lv.js` | E-S-102 (per hall) | the conventional engine snapshot passed to `build()` |
| `js/conv/internals/*.js` (9 files) | the equipment-inside drawings (`*-INT`) | the conventional engine snapshot, via `js/conv/internals.js` |

Inspector rows on all five conventional pages come from `js/conv/payloads.js`; registry values come from
`data/conv-parameters.json`, which is generated from `js/conv-engine.js`. The coverage gates accept any basis of 40
characters or more, so the wrong sentence passed every gate for a month.

### 1.2 F-AB1: a pre-action release with a gaseous-system abort

`fire-system.html`, `js/conv/fire-sheet.js` and `js/conv/payloads.js` (`releasePanel`, `abortSwitch`) say the following.

| where | what it says | why it is wrong |
|---|---|---|
| stage machine `:1373`, `:1392–1410` | Stage 4 "Suppression ARMED. 30 s countdown. ABORT station live", then a 1 Hz countdown with "(ABORT available)" every 5 s, then Stage 5 | A 30 s pre-discharge delay with an abort (hold) switch is the release sequence of a **clean-agent system** (NFPA 2001 §6.x, the abort switch is defined only there). The site has pre-action sprinklers (FS-M-101; PRD-CONV-FIRE-BASIS §2.4). A **double-interlock pre-action** valve (NFPA 13 §8.3.2.3) opens when two things are true: the detection system has operated, and the supervisory pressure has fallen because a sprinkler head has fused. Nothing counts down, and nothing can be held. |
| FS-M-101 node `abt` | `ABT-01` "Abort / hold switch" on the detection loop | The same gaseous-system device on the P&ID |
| inspector `grp-mcp` | "MCP-01 · Manual Call Point / ABORT-01", row "Abort station · Hold-to-inhibit during pre-action countdown (Stage 4)" | The same |
| payload `releasePanel.cap` | "Delay · 30 s pre-discharge delay", "Abort · abort switch holds the timer" | The same |
| stage machine `:1381` and `stageForTest` `:816` | From Stage 3 the header pressure falls (`P_FP1_ON − 0.2` at 3, `P_FP2_ON − 0.5` at 4), so FP-01 and FP-02 start | **No water moves before the pre-action valve trips** (Stage 5). With every valve closed the jockey holds the header; a main pump that starts at Stage 3 is a pump running against a closed system. During the old countdown the tank also drained 0.4 %/s with no valve open. |

## 2. Decision

### 2.1 C-A11: the sheet declares its source; the renderer prints only what it is told

- **Renderer** (`js/rz-hmi-sheet.js`). The basis sentence is built from `sheet.source = { file, data }`:
  `HMI sheet <no> (<basis>): drawn by <file>; <data>`. The renderer keeps no engine name of its own. A sheet without
  `source` reads "source not declared"; law SB1 fails it.
- **DC AI** (`Sheet()` in `js/datahall-ai/hmi-sheets.js`) declares the sentence it had before, word for word:
  file `js/datahall-ai/hmi-sheets.js`, data "counts, ratings and design temperatures come from the DC AI engine
  snapshot; live values and states from the equipment payload (js/datahall-ai/hmi-payloads.js)". The DC AI pages see
  no change in meaning.
- **Each conventional builder** declares its own file and what it reads (the table in §1.1). Every conventional
  sentence names the conventional engine `js/conv-engine.js`. It names the registry or control file the builder
  actually reads, and `js/conv/payloads.js` for the inspector rows.

### 2.2 F-AB1: a double-interlock pre-action sequence

| stage | was | now |
|---|---|---|
| 3 Confirmed | header falls to `P_FP1_ON − 0.2`, FP-01 starts | header holds at the static pressure. FACP outputs are requested; no water moves. |
| 4 | "Suppression ARMED · 30 s countdown · ABORT station live"; header `P_FP2_ON − 0.5`; tank drains | "Release ready: detection interlock made". The release panel waits for the second interlock. The header holds and the tank holds. After 4 s the log reads "Supervisory pressure low: a sprinkler head has fused (interlock 2 of 2)". At 8 s the stage moves to 5. |
| 5 | discharge, set when the countdown reaches 0 | The pre-action valve trips and water fills the zone pipe. The header falls below FP-01 and then FP-02 start, so the pumps start on the pressure rule (C16 ladder). The tank draws down at 1 Hz for 30 s (same rate and floor as before). The log text is unchanged. |

- The `stageForTest` seam follows the same physics. Stages 0–4 hold `P_STATIC`; stage 5 and later hold
  `P_FP2_ON − 0.5`.
- The legend chip 4 reads "4 · Release ready (1 of 2)". The cause-and-effect name reads "Stage 4 — Release ready
  (detection made, awaiting a fused head)". The banner at stage 4 reads "CONFIRMED FIRE — PRE-ACTION RELEASE READY".
- `ABT-01` and its loop drop are removed from FS-M-101. The inspector entry `grp-mcp` becomes "MCP-01 · Manual Call
  Point" and loses the abort row. The `grp-pacv` row reads "Released at Stage 5: detection AND supervisory-pressure
  loss (double interlock)".
- In the payload, `releasePanel.cap` replaces the delay and abort rows with "Interlock · detection AND low
  supervisory pressure (double interlock)". The generic `abortSwitch` class stays in `payloads.js`, because the
  equipment class library is shared and unused classes are allowed. No conventional drawing places it.
- `state.countdown` and `armCountdown` are removed. The confirmation dialog text says "suppression armed →
  discharge", which becomes "release ready → valve trips".

## 3. Laws (`tools/test-conv-sheet-source.mjs`, new ship gate; red on 5f3ab0c01 first)

- **SB1 (browser).** On `fire-system`, `fuel-system`, `water-system`, `chiller-plant` and `EPMS_Telemetry`, every
  `svg.hmi-svg` basis:
  - names a builder file under `js/conv/` that exists, and that the page loads (an internals file through
    `js/conv/internals.js`);
  - names `js/conv-engine.js`;
  - contains none of `DC AI`, `datahall-ai`, `hmi-payloads`, `not declared`.
- **SB2 (static).** Every conventional sheet definition (a file under `js/conv/` with an `svgId:` sheet literal, 16
  files) carries `source:`, and that `source.file` is the file's own path. A builder that references a data global
  (`CONV_CALC`, `RZControlPoints`, `RZ_CONV_PARAMETERS`) names the matching file in its `source.data`
  (`js/conv-engine.js`, `data/control-points.json`, `data/conv-parameters.json`). A builder that names one of those
  files references the matching global, or receives the snapshot as a parameter (internals and `epms-lv.js`).
- **SB3 (static).**
  - The renderer's basis line contains no `DC AI`, `datahall-ai` or `hmi-payloads` literal.
  - `Sheet()` in `hmi-sheets.js` declares `source.file` = `js/datahall-ai/hmi-sheets.js`.
  - The DC AI sentence still contains "DC AI engine snapshot" and "hmi-payloads.js", so the meaning is unchanged.
- **AB1 (static).**
  - `fire-system.html` and `js/conv/fire-sheet.js` contain no `abort` (any case) and no `countdown`.
  - `fire-sheet.js` places no `abortSwitch` node.
  - `payloads.js` `releasePanel` has no `pre-discharge delay` and no `abort`.
- **AB2 (browser, seam).** `stageForTest(3)` and `stageForTest(4)`:
  - PT-01 reads the static pressure;
  - FP-01 and FP-02 are not running;
  - every PAV is closed;
  - FE-01 reads 0.0 m³/h.

  `stageForTest(5)` keeps the runtime-authority expectations: FP-01 running, PAV-01 open, FE-01 at the rated flow.
- **AB3 (browser, real sequence).** The gate arms the simulation, accepts the confirmation and runs the staged
  scenario on the real timers. It takes about 17 s.
  - The log shows Stage 1, 2, 3, 4, the interlock-2 line and Stage 5, in that order.
  - The tank level does not fall before Stage 5.
  - No log line contains "abort" or "countdown".
  - The page raises 0 errors.
- **Unchanged (must stay green):**
  - fire runtime-authority;
  - conv fire basis FB1–FB6;
  - the conventional coverage, depth and equipment-modal gates (basis ≥ 40 chars);
  - test-dcai-basis-hooks;
  - test-dh-drawings;
  - the DC AI inspector runtime;
  - control registry;
  - text budget;
  - the conv release set.

## 4. Out of scope

- `MCP-01`: the page says a call point raises Stage 3, while the payload class `manualStation` says "Manual
  release station, releases without delay". The two disagree about whether the device is an alarm initiator or a
  release device. This is recorded as **F-MR1** for the next fire tranche. Changing it moves the cause-and-effect
  matrix.
- The N2 supervisory pressure "2.4 bar" is an authored inspector string (it is marked `authorityState`). It stays as
  is until the engine models the N2 line.
- C-A13 (comment only), E-C1/E-C2 and the other plan rows still OPEN.

## 5. Docs

- CHANGELOG v3.138.8.
- `standarization/CONVENTIONAL_DC_OPERATIONS_STANDARD.md` §10: a sheet-source rule and the pre-action sequence.
- The plan's §11: C-A11 and F-AB1 DONE v3.138.8; F-MR1 OPEN (new).

## 6. Amendment (v3.138.9): F-MR1 executed

Decision: MCP-01 is an alarm initiator. The page (`grp-mcp`: "raises confirmed alarm (Stage 3)"), the drawing label
("Manual call point") and the DC AI call point already agreed; only the inspector class disagreed. The conventional
fire sheet gets its own class `fire:manualStation` ("Manual call point": raises Stage 3, releases nothing). The
generic `manualStation` class keeps its release-station meaning, because a clean-agent system elsewhere can place
one. The cause-and-effect matrix does not move. Law **MR1** (static, `test-conv-sheet-source.mjs`): MCP-01 resolves
to a call-point class that names Stage 3 and no release; the generic class stays a release station. Red on v3.138.8
with 3 findings.
