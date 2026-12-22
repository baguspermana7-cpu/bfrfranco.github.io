# PRD-CONV-ENGINE-PIN-PARSER: one parser for the engine cache token

Source row **C-A15** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:87`): "Engine version pin parse
logic copied per page". Drafted 2026-12-22 on cp19.

## 1. Measurement

PRD-P16 had already moved the pin itself into the generated `js/rz-engine-versions.js`. Every cockpit still parsed
its own engine `<script src>` with a copy of `/[?&]v=([^&]+)/`. There were **9 copies** on chiller-plant, fire-system,
datahall, fuel-system, dc-conventional, ict, water-system, EPMS_Telemetry and datahallAI. They had drifted:

- the script selectors differed (`src^=`, `src*=`, and `data-conv-engine-authority`);
- the "no token" result differed (`null` or `''`);
- only datahallAI guarded `decodeURIComponent` against a malformed token. A bad token threw on the other eight.

## 2. Decisions

1. The generator writes `RZ_ENGINE_PIN.requested(scriptOrSrc)` beside `RZ_ENGINE_VERSIONS`. It returns the decoded
   `v` token, or `null` when there is no script, no token, or a malformed token. `null` never equals a pin, so a page
   still fails CLOSED.
2. Each page keeps its own selector and its own failure value. Only the parse moves. A missing module gives `null`
   through the page's existing `window.RZ_ENGINE_PIN ? … : null` guard.

## 3. Laws (`tools/test-conv-engine-version-pins.mjs` V5)

- **V5a** static: no engine-loading cockpit, and not datahallAI, contains the `[?&]v=([^&]+)` parser. Each calls
  `RZ_ENGINE_PIN.requested(`.
- **V5b** module: `requested('js/conv-engine.js?v=2.15.0')` returns `'2.15.0'`. No token returns `null`, `null`
  returns `null`, and a malformed `%E0%A4%A` returns `null` without throwing.
- **V5c** browser: the authority gates stay green with the shared parser. Mutate `requested` to return `null` and
  they go red, because the cockpits fail closed.

## 4. Executed (v3.144.1)

- Red: V5 on the old tree failed with "EPMS_Telemetry.html: parses the engine ?v= token itself".
- Green: `PASS engine version pins — … 8 Conventional pages + datahallAI read the module`. Also green: probe 82/82,
  cockpit-audit-state, datahall-authority, dcai-engine-version-pin, ict-datahall-operator-runtime,
  operator-cockpit-regressions, hmi-sheet-destroy and conv-shell 644/0.
- Mutation: `requested` was forced to return `null`. datahall-authority and the probe went red, because the cockpits
  failed closed. The module was then restored, and `build-engine-versions --check` reads fresh.
- Not proven: the DCAI pin gate is static, so the mutation could not turn it red.
