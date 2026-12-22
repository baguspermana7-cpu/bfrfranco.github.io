# PRD-CONV-TECHSPEC-SPLIT: the Tech Spec builder becomes a list of section builders

Source row **C-A14** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:86`): "Oversized functions:
`buildTechSpecHtml` 768 lines". Drafted 2026-12-22 on cp20 b7f0a04ac (v3.144.1).

## 1. Measurement

| what | evidence |
|---|---|
| `buildTechSpecHtml` in `dc-conventional.html` | **788 lines** at v3.144.1 (string- and comment-aware brace match). It had grown from 768 at the audit. |
| structure | One closure. It computes about 60 values from the snapshot, defines the helpers `R`, `TC`, `WK`, `round1` and `fmtUsd`, and then appends 17 sections to one string `H`. Derived values sit between sections: the cooling and fuel values before section 4, and the cost rates before section 10. |
| state shared across sections | Only the table counter `tblN`. `TC` increments it, and Appendix C prints it. |
| consumers | `window.__convTechSpecHtml` (Tech Spec, Basis of Design and Operator Handover PDFs) and five gates that read its output: fuel-basis, day-tank, nonit-breakdown, ups-eff-basis and the probe. |

The risk in splitting it is silent drift. One changed character in a 40 kB engineering document would not show in any
screenshot.

## 2. Decisions

1. `convTsContext(issue)` holds the value block, the helpers and the table counter, exposed as `t.tblN()`. It
   returns one object, or `null` when there is no snapshot. That is the old early return.
2. Each section becomes a top-level `convTs<Section>(t)`: TypeToc, TypePages, Title, Toc, Exec, Site, Power,
   Cooling, Water, Fire, Fuel, Ict, Carbon, Cost, References, AppendixA, AppendixB, AppendixC and Document (the
   CSS and the wrapper). The first line of each binds only the context names it reads, under their old names.
   The section text is copied by script and is not edited.
3. `buildTechSpecHtml` is 7 lines. It concatenates the builders in the old order, left to right, so every `TC`
   call still numbers its table in document order.
4. No content change. Every wording or value fix stays a separate change with its own gate.

## 3. Laws (`tools/test-conv-techspec-split.mjs`)

- **TS1** static: `buildTechSpecHtml` is at most 40 lines. Each `convTs*` builder is at most 200 lines. There are
  at least 14 builders.
- **TS2** browser: all three document types render ten numbered sections, References and Appendix A–C. The table
  index "T1..Tn" equals the number of table captions. The text contains no `undefined`, `NaN` or `[object`.
  There are 0 page errors.
- **TS3** browser, with `--ref <git-ref>`: all three documents are byte-identical to the ones the page at that ref
  builds. A later refactor runs this against its parent.

## 4. Executed (v3.145.1)

- Red on b7f0a04ac: TS1 ×2 (788 lines, 0 builders). TS2 passed there, so the render check is sound before the split.
- Green: `PASS conv techspec split — TS1-TS2 + TS3 byte-identical to b7f0a04ac: buildTechSpecHtml 7 lines, 20 section builders, 3 document types`.
- Mutation: changing `TC('Fire references')` to `TC('Fire reference')` turned TS3 red for all three types, at the
  changed character. The change was reverted.
- The largest builder is `convTsWater` at 174 lines.
