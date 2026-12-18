# PRD-DCAI-HALL-DEPTH — Amendment 24: the public PRD and Manual links cover nothing while the page is locked

Owner: "Continue improve more, rancang prd detail" (2026-12-18). UIUX ledger DCAI-L38, found during DCAI-L37
(Amendment 23).

## 1. Measurement (2026-12-18, HEAD d18fdca75 = v3.135.2, signed out, local server)

A locked cockpit still has to offer its public PRD and Manual. `auth.js` (`exposePublicContractLinks`) lifts both
links into a fixed layer (`.rz-public-contract-layer`, z 100002) above the sign-in gate. Each link stands over the
hidden slot it replaces. When that slot has no box, the link is "parked". This happens when the slot sits in the
cockpit bar's closed More panel, at bar widths up to 1100 px. A parked link goes into a right-aligned row 8 px under
`.cv-bar`.

On `datahallAI.html` the band directly under the bar is the page's own tool row (`nav.dh2-toolrow`: provenance
banner, Ask, Replay, Docs). The parked row lands on top of it.

| width | PRD box | Manual box | covers |
|---|---|---|---|
| 390 x 844 | 266,56 – 311,100 | 319,56 – 382,100 | Replay, Docs |
| 800 x 900 | 676,56 – 721,100 | 729,56 – 792,100 | Replay, Docs |
| 1100 x 900 | 976,56 – 1021,100 | 1029,56 – 1092,100 | Replay, Docs |
| 1440 x 900 | in the bar (slots visible) | in the bar | nothing |

The ledger row recorded only 390 px. The probe found the same overlap at 800 and 1100 px.

The tool row is inert while the page is locked, so this is a visual defect: two buttons painted over two others,
under the sign-in dim layer.

`dc-conventional.html` parks in the same place, and there the parked row lies over Ask and FAQ at 800 and 1100 px.
That page's restricted overlay is opaque (`#rzRestrictedOverlay`), so nothing under it can be seen. It is not a
defect, and the gate must not count it as one.

## 2. Decision

When a page tool row (`[data-rz-shell-nav]`, carried only by the DC AI tool rows since Amendment 23) sits within
16 px under the bar, the parked links go 8 px under the tool row instead. This is the same rule as before, "just
under the chrome", with the tool row counted as chrome. Nothing else moves:

- the 1440 px placement over the visible slots is unchanged;
- the unlocked placement in the bar or More menu is unchanged;
- pages without a tool row (the nine Conventional cockpits) keep the old geometry.

`auth.min.js` is rebuilt with `terser auth.js -o auth.min.js --compress --mangle` (AUTH_STANDARD), and the tokens of
both files are fixed.

## 3. Laws (`tools/test-public-links-clear.mjs`; ship gate DC AI half + `run-conv-release-gates.sh` EXTRA)

Pages: `datahallAI.html` and `dc-conventional.html`, at 390, 800, 1100 and 1440 px, locked.

- **PL1.** No part of a lifted link lies over a control (button, link, summary, Ask slot, menu item) that is painted
  at that point when the link layer is set aside. The measurement samples 15 points per link with
  `elementsFromPoint`. It sees through translucent dim layers and stops at an opaque surface. The gate makes chrome
  inert and inert nodes leave hit-testing, so the measurement lifts `inert` and restores it afterwards.
- **PL2.** Each link is inside the viewport, at least 44 x 44 px, and the topmost element at its centre. It is clear
  of the other link and of the sign-in dialog.
- **PL3.** Unlocked, no link remains in the fixed layer.
- **PL4.** 0 page errors.

**Red that proved nothing:** the first cut of the gate passed 56/56 on the defective tree, because `elementsFromPoint`
skips inert nodes. With `inert` lifted during the measurement, the gate went **red 3 of 56** on d18fdca75: PL1 on
datahallAI at 390, 800 and 1100 px ("PRD over #rzReplayTrig:Replay, Manual over summary:Docs"). dc-conventional
stayed green, as it should behind its opaque overlay.
**Green:** 56/56 after the fix.

## 4. Verification

- Screenshots read: datahallAI locked at 390 dark and 1100 light. PRD and Manual stand right-aligned under the tool
  row, Replay and Docs are visible, and the links are clear of the sign-in dialog.
- `tools/audit-min-twins.mjs`: 7 twins match.
- Full DC AI and Conventional gate sets. Live probe after deploy.
