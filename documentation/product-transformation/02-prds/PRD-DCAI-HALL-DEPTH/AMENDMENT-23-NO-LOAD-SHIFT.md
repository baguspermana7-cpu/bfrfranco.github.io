# PRD-DCAI-HALL-DEPTH — Amendment 23: the page does not move while it loads

Owner: "Continue improve more, rancang prd detail" (2026-12-18). The full audit of 2026-12-16 (FULL_AUDIT_2026-12-16
G-6, plan F6) and SEO ledger row 8 keep `datahallAI.html` open as "heavy". The ledger says a new measurement must
come first. The peer session handed F6 to this session on 2026-12-18 (PRD_SITE_QUALITY_2026_12 §Q5).

## 1. Measurement (2026-12-18, HEAD a4621a199 = v3.135.1, local server on a free port, headless Chrome 4x CPU)

### 1.1 Bytes

| what | raw | gzip -9 |
|---|---|---|
| `datahallAI.html` | 1,391,408 B | 383,059 B |
| ... of which inline `<script>` (10 blocks) | 1,204,378 B | — |
| ... of which head `<style>` | 68,979 B | — |
| ... markup outside script and style | 112,431 B | — |
| 59 first-party scripts it loads | 2,560,558 B | 686,566 B |
| 10 stylesheets | 170,954 B | — |

Largest first-party scripts (raw / gzip): `rz-engine.min.js` 547,956 / 174,984; `js/dcai-parameters.js`
272,774 / 23,724; `js/datahall-ai/hmi-sheets.js` 172,847 / 48,895; `js/datahall-ai/hmi-payloads.js` 118,713 /
30,957; `js/rz-hmi-sheet.js` 83,079 / 26,663; `js/datahall-ai/hmi-v2.js` 82,340 / 24,957.

The 5 largest inline blocks (by line on a4621a199):

| lines | bytes | what |
|---|---|---|
| 1643–12504 | 925,270 | the cockpit script (panels, builders, tickers) |
| 12945–15804 | 239,436 | v1.20.3 block (HMI and design-pack builders; holds a `<style>` string literal) |
| 62–820 | 68,979 | head `<style>` |
| 12581–12944 | 19,671 | v1.20.2 block |
| 1524–1642 | 6,487 | early helpers |

### 1.2 Load (median of 3 or 5 runs; signed out, as a visitor and a crawler see it)

| width | FCP | LCP | TBT | longest task | long tasks | CLS |
|---|---|---|---|---|---|---|
| 390 x 844 | 1.5 s | 1.7 s | 1.6 s | 0.76 s | 20 | **0.218** |
| 1440 x 900 | 1.1 s | 1.3 s | 1.1 s | 0.57 s | 14 | 0.056 |

CLS was 0.218 in every one of 5 runs at 390 px: above the Core Web Vitals "good" limit (0.1) and near "poor"
(0.25). It is deterministic, so it is a defect and not noise. TBT is far above the 200 ms "good" band, but the
ledger's 2026-09 trace already shows that the cost is the builders and layout, not compile (`v8.compile` 160–208 ms).
A new extraction plan would need a new trace. This amendment does not reopen it (§5).

### 1.3 Where the shift comes from (`layout-shift` attribution + a MutationObserver on the gate and header)

| t (390 px) | score | cause |
|---|---|---|
| ~4.0 s | 0.206 | `hmi-v2.js` `shell()` ran after DOMContentLoaded, at the end of a 1.4 MB document. Until then the legacy two-row header (`.hdr-main` + `.hdr-r`, 100 px at 390) was painted. It was then rebuilt as the 44 px tool row (header 53 px), so the whole public brief (`#rootGate`) moved up 47 px. |
| ~3.8 s | 0.009 + later | `#rzBriefGrid` (8 figure cells) was empty in the markup and filled at DOMContentLoaded by a block deep in the 925 KB script, so the text under it dropped 245 px (390) / 183 px (1440). |
| 3.7 s | 0.010 | PRD/Manual lifted by auth.js into the fixed public layer; Get my design CTA settles. Small, left alone. |

## 2. Decisions

1. **The tool row is built while the page parses.** New `js/datahall-ai/toolrow.js` is loaded synchronously right
   after `js/conv/shell.js`, which has just built `.cv-bar`. It moves (never clones) the banner slot, Ask slot,
   Replay and the BoD/FAQ triggers into `nav.dh2-toolrow` and hides `.hdr-main` / `.hdr-r`. This is the same
   construction `hmi-v2.js` did, moved earlier. `hmi-v2.js` keeps only the no-bar fallback, and its `data-dh2`
   guard returns early when the row already exists.
2. **The brief paints its cells where they stand.** The public-brief block (FIGS, `registry()`, `paint()`,
   `rzPaintPublicBrief`) moves from the 925 KB script to a small inline script directly after `#rzBriefGrid`. It
   paints at once, with em dashes until authority is `current` (the fail-closed rule is unchanged), and repaints on
   the same attribute observer. A cell's height does not change when its value fills.
3. **The site mobile nav does not claim a page's tool row.** Because the row now exists at DOMContentLoaded,
   `js/rz-mobile-nav.js` `findNavbar()` matched it through `header > nav` and injected a burger into it (seen in a
   probe and caught by LS4). `findNavbar()` now skips any hit carrying `data-rz-shell-nav`. Only the DC AI tool
   rows carry it, so the other 163 pages that load the script see no change.
4. No visual change at rest: the header, brief and cockpit look the same once loaded (screenshots §4). Only the
   intermediate state changes.

## 3. Laws (`tools/test-dcai-load-shift.mjs`, wired in the ship gate's DC AI half)

- **LS1 held parse.** The test server sends the document up to "Why the cockpit itself is gated" and holds the
  rest. While it waits, the header already carries the tool row (`data-dh2`, `.dh2-toolrow`, legacy rows hidden)
  and `#rzBriefGrid` holds 8 cells, at 390 and 1440 px.
- **LS2.** After the rest arrives and the page settles, the header height and the brief links' y sit where they were
  during the hold (±1 px).
- **LS3.** On a real load at 4x CPU, signed out, the summed layout shift is < 0.05 at 390 x 844 and 1440 x 900.
- **LS4.** The tool row holds, in order: banner, spacer, Ask, Replay, Docs. Docs holds `#bodTrig`, `#faqTrig`.
  There are 0 page errors.

**Red on a4621a199** (gate copied into a detached worktree): 10 of 20. LS1 ×4 (no row, 0 cells), LS2 ×4 (header
100 → 53 px, links 799 → 997 px at 390; 47 → 45 px, 560 → 741 px at 1440), LS3 ×2 (0.218, 0.056).
**Mutation red:** the first cut without decision 3 failed LS4 at both widths ("banner,sp,ask,replay,docs,BUTTON").
**Green:** 20/20.

## 4. Verification

- Screenshots read at 390 dark and 1440 light, locked and open. They are identical to a4621a199 once loaded.
- Full DC AI and Conventional gate sets. Mobile nav gates cover decision 3 on the other pages.
- Live: CLS probe on resistancezero.com at 390 and 1440 after deploy.

## 5. Not in this amendment (budget proposal for ledger row 8)

- **CLS ≤ 0.05** on both widths is gated (LS3).
- **Size ratchet, proposed, not gated yet:** `datahallAI.html` ≤ 1,400,000 B raw and first-party scripts ≤ 700 KB
  gzip. Today: 1,391,500 B and 686,566 B. A ratchet would stop growth. It does not cut weight.
- **TBT** stays outside the good band. Cutting it needs a fresh `devtools.timeline` trace that names the builders
  on the critical path before any extraction is planned (ledger row 8's own rule).
- Found, not changed: at 390 px while locked, auth.js's lifted PRD/Manual links overlap the Replay button in the
  tool row. It is the same on a4621a199. The row sits under the sign-in modal's dim layer; whether it still takes clicks was not checked. Ledger DCAI-L38.
