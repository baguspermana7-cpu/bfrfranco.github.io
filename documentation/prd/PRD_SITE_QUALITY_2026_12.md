# PRD — Site quality, December 2026: audit plan F2–F6 and motion-kit adoption

**Owner, 2026-12-18 (R197):** "Continue improve more, rancang prd detail. Task2 lain leverage yg lain kerjakan."
**Inputs:** `standarization/Audit result/FULL_AUDIT_2026-12-16.md` (plan F0–F6), `standarization/LESSONS_LEARNED_STANDARD.md`
(L1–L8), `standarization/MOTION_STANDARD.md` §Motion kit (v3.135.0).
**State at writing:** origin/main `2d1f84428` (v3.135.1 + finance data). Every count below was measured on that tree on
2026-12-18 with the command beside it.

---

## 1. Goals and non-goals

| # | goal | measured now | target |
|---|---|---|---|
| G1 | No structured data a reader cannot see (G-3) | `node tools/test-faq-visible.mjs`: **77 pages, 263 hidden questions** | 0, gate blocking |
| G2 | `llms-full.txt` usable by an answer engine (G-4) | 5,821,590 B, one file | every part ≤ 400 KB, an index, freshness gate |
| G3 | IndexNow without a human (G-5) | manual `tools/indexnow-submit.py` after each push; 3 workflows, none submits | a push to main submits the changed public URLs |
| G4 | SEO audit without false warnings (G-7) | `tools/audit-seo.py:72-74` warns on titles over 60 characters; 88 sitemap pages flagged; ledger row 21 withdrew the rule | 0 warnings that the ledger has withdrawn |
| G5 | DC AI page weight known (G-6) | ledger row 8: 1,358 KB raw / 375 KB gzip (old) | re-measured with a method; a budget proposed |
| G6 | Motion kit used where it serves a purpose | 0 live pages use `js/rz-motion-kit.js` | M1 withdrawn by its own gate (no export has a phase to report); M2–M4 decided 2026-12-19: none adopted. The kit stays on `motion-lab.html` until a page has a purpose for one transition |

**Non-goals:** changing any engine; restyling pages; the owner actions S-1, S-2, S-5 (only the owner can do them);
anything under the peer-owned files listed in the session rules.

---

## 2. Phases

Order = dependency order. Each phase is one release with its own gate, red first.

### Q1 — FAQ: visible or removed (F2, G-3) · owner decision D-XDEF-1 FIRST

`documentation/product-transformation/DECISIONS.md:100` is still **PROPOSED**:
- **A** remove each hidden question from the JSON-LD; drop the FAQPage block when none is left; nothing visible changes.
- **B** render the questions as a visible FAQ section per page, after an accuracy review of every answer.

| | A remove | B render |
|---|---|---|
| work | script, 77 pages, minutes | 263 answers reviewed for accuracy (owner rule "harus sangat accurate"), then a renderer |
| risk | loses FAQ rich-result eligibility (Google limited FAQ rich results to authority sites in 2023, so little is lost) | an unreviewed answer published as visible copy |
| recommendation | **A**, then B page by page only where a FAQ helps the reader | |

**Build (either answer):**
- `tools/test-faq-visible.mjs` gains `--fix` (A: strip hidden questions; B: insert the section between generator markers
  `<!-- rz-faq:start -->` / `<!-- rz-faq:end -->`, `<details>` per question, text from the JSON-LD, no JS).
- Gate moves from report mode to blocking in `tools/ship-gate.sh`.
- **Laws:** F1 hidden questions = 0 over the sitemap; F2 every remaining FAQPage block parses; F3 (B only) the section
  passes axe and has no horizontal scroll at 390 px; F4 `--fix` is idempotent (second run changes 0 bytes).
- **Red:** today 263.
- **Who:** me, after the owner answers.

### Q2 — split `llms-full.txt` (F3, G-4)

- `tools/build-llms-txt.py` writes `llms-full.txt` as an **index** (≤ 40 KB: one line per part, with size and the
  section it covers) plus `llms/full-<section>.txt` parts, each ≤ 400 KB. Sections follow the builder's existing
  `categorize()` (articles, calculators, manuals, engines, …); a section over 400 KB is cut into `-1`, `-2` on page
  boundaries, never mid-page.
- `--check` compares every part and the index with a fresh build (generator freshness, L-lesson "assert freshness").
- `llms.txt` links the index; `robots.txt` unchanged (the files must stay crawlable).
- **Laws:** L1 every part ≤ 400 KB; L2 the parts' concatenated page bodies = the old single file's page bodies
  (no page lost, none duplicated: same set of page URLs, same byte count ± headers); L3 `--check` exit 1 after
  editing one source page, exit 0 after rebuild; L4 the index lists every part and nothing else.
- **Red:** L1 fails today (5.8 MB).
- **Who:** subagent A, in its own worktree, no git add/commit; I review, gate and ship.

### Q3 — IndexNow on push (F4, G-5)

- New `.github/workflows/indexnow.yml`: on push to `main` touching `**/*.html` or `sitemap.xml`; checks out with
  `fetch-depth: 2`; runs `python3 tools/indexnow-submit.py --since ${{ github.event.before }}`.
- The key: the public key file `<key>.txt` already sits at the site root (IndexNow verifies ownership by fetching it).
  The script reads `.indexnow-key`; in CI it must derive the key from the root `*.txt` key file instead, so no secret
  is added to the repository or to GitHub secrets.
- Guard: if the push is a finance-data-only commit (`data/fin/**`), the HTML filter yields 0 URLs and the step exits 0.
- **Laws:** I1 `--dry-run` in CI mode prints the same URL list as locally for the same range; I2 the workflow YAML
  parses and names only `contents: read` permission; I3 a run with 0 changed pages exits 0 without a request.
- **Proof after merge:** the Actions log of the release push shows "Submitted N URLs" with N = changed public pages.
- **Who:** subagent B (code + dry-run proof); I push and read the Action log.

### Q4 — SEO audit title rule (F5, G-7)

- `tools/audit-seo.py`: replace "LONG (> 60)" with the ledger rule: warn only if the subject (title text before the
  first ` | ` or ` — `) is over 60 characters, i.e. the cut would eat the subject. Keep "SHORT (< 30)".
- **Laws:** T1 0 warnings on pages whose subject ≤ 60; T2 a planted title with a 70-character subject warns;
  T3 the ledger row 21 cites the new rule.
- **Red:** 88 warnings today.
- **Who:** subagent B.

### Q5 — DC AI page weight, measured (F6, G-6)

- `datahallAI.html` and its scripts belong to the DC AI peer session. **Offered to that peer** with the measurement
  spec: raw and gzip bytes of the HTML and of each first-party script it loads; Lighthouse-style LCP/TBT at 390 px
  from three runs on one free port; which inline blocks are the largest. Output: ledger row 8 updated with date and
  method, and a budget proposal.
- **Who:** peer (their files); I review the ledger row.

### M1 — PDF export buttons show progress (motion kit, first adoption)

**Gate result (animate skill §1/§2):** occasional action (an export), purpose = **feedback** (the export takes
seconds and today the button gives no sign of work). Passes.

- **Measured:** `grep -lE 'Export PDF|Download PDF' *.html` = 50 pages, 107 hits. Implementations differ per page;
  step 1 inventories them (which builder: `window.print`, jsPDF, html2canvas, a shared helper) and groups them.
- Only a builder that reports **real steps** (e.g. page n of m rendered) drives `RZMotionKit.progress(btn, n/m)`.
  A builder with no steps gets the busy state without a number (`progress(btn, 'busy')` → new indeterminate mode:
  the bar sweeps on a `linear` CSS animation, transform only, stopped under reduced motion). **No invented
  percentage.**
- Done state "Ready" for 1.4 s, then the label returns. Errors return the label and announce the error
  (`role=status` live region).
- Adoption is per group, behind `data-rz-progress` on the existing button; no markup restyle.
- **Laws:** P1 on each group's sample page, clicking export sets `aria-busy=true` within one frame and clears it on
  completion; P2 a stepped builder's bar ends at scaleX 1 and never goes back; P3 an indeterminate builder never
  shows a percent; P4 reduced motion: no sweep; P5 0 page errors, the PDF still downloads (download event seen).
- **Who:** me.

### M2–M4 — further adoption: decided 2026-12-19, none adopted

| phase | transition | candidate pages (measured) | purpose | decision (2026-12-19) |
|---|---|---|---|---|
| M2 | slider thumb tilt (9) | 43 pages with 121 `type="range"`; top carbon-footprint 15, roi-calculator 8 | none beyond feel; native ranges are accessible and familiar | **not adopted**: replacing native ranges on calculators risks input accuracy for no purpose |
| M3 | segmented pill (4) | 69 pages with `role="tablist"` | spatial consistency (where the selection went) | **not adopted**: tabs are switched tens of times per visit (MOTION frequency gate: near-imperceptible or nothing); the instant switch already shows where the selection went, and 69 different tab markups would each need their own wiring |
| M4 | menu from click point (7) | 40 pages with `aria-haspopup` | spatial consistency | **not adopted**: the only shared menu is the mega menu, a panel as wide as the bar; an origin at the click point has nothing to grow from, and the bar is opened many times per visit |
| — | toggle (1), hold (2), skeleton (5), search (8), heart (10) | 1 switch, 0 destructive holds, 2 skeleton pages, 7 search inputs, no save feature | — | keep in the lab until a page needs them |
| — | magnetic (3) | — | rejected pattern 4 | lab only |

---

## 3. Delegation (owner: "Task2 lain leverage yg lain kerjakan")

| work | who | where | rules |
|---|---|---|---|
| Q2 | subagent A | `~/.cache/wt-q2` (detached at origin/main) | edits only `tools/build-llms-txt.py`, generated `llms*`; no git add/commit; stops after 2 failed proofs; reports laws with output lines |
| Q3 + Q4 | subagent B | `~/.cache/wt-q34` | edits only `.github/workflows/indexnow.yml`, `tools/indexnow-submit.py`, `tools/audit-seo.py`, ledger row 21; same rules; **no request to api.indexnow.org** (dry-run only) |
| Q5 | DC AI peer session | their tree | message with the spec above |
| Q1 | me, after D-XDEF-1 | | |
| M1 | me | `~/.cache/wt-audit` | |
| review, gates, commits, pushes, live checks | me | | subagent output is another model's; every law re-run by me before it ships |

Release order: Q4+Q3 (small, independent) → Q2 → M1 → Q1. Each release: version bump, CHANGELOG, changelog.html, sw,
tokens on my assets, ship-gate subset, push, live curl, IndexNow, R197 line, this PRD's phase note.

---

## 4. Risks

| risk | guard |
|---|---|
| Peer sessions push between my build and my push | fetch before commit; rebuild version/token files by script on top of the new origin |
| Splitting llms-full drops pages silently | law L2 compares the page-URL sets old vs new |
| The IndexNow workflow submits on every finance-data commit | path filter `**/*.html`, `sitemap.xml`; 0 URLs → no request |
| PDF builders differ, and a shared wrapper breaks one | adoption per group; P5 checks the download on one sample per group |
| FAQ answers rendered without review | Q1-B is gated on an accuracy review; recommendation A |

## 5. Phase notes

- 2026-12-18: PRD written; Q2, Q3+Q4 delegated; Q5 offered to the DC AI peer; Q1 waits on D-XDEF-1.
- 2026-12-18: owner chose D-XDEF-1 = A. **v3.136.0** ships Q1 (263 hidden questions removed, X7.2 blocking), Q3
  (IndexNow workflow) and Q4 (title subject rule, 52 → 4). Q5 shipped by the DC AI peer as **v3.135.2** (CLS
  0.218 → 0.010 at 390 px; ledger row 8 re-measured with method and budget). Q2 built by subagent A; it turned
  `tools/crawler_audit.py` and `tools/test-telemetry-discovery.mjs` red (both read page URLs from the old single
  file), so it ships next as v3.137.0 with those readers moved to the parts and `build-llms-full.py` retired.
- 2026-12-18: **v3.137.0** ships Q2 (index 3,340 B + 27 parts, max 398,424 B; 213/213 URLs; readers moved). Remaining: M1 (PDF export progress), M2–M4 on owner word.
- 2026-12-18: **M1 withdrawn by its own gate.** The premise "the export takes seconds" was wrong. Inventory: 50 pages
  with an Export/Download PDF button, about 40 different handlers. Read, not assumed: the calculators
  (`pue-calculator.html:1406` `exportPDF`) open a window and build the HTML synchronously, and the shared shell
  `js/rz-pdf-export.js:228-240` builds synchronously and calls `print()` 600 ms after the new tab is already on
  screen. No export has a working phase the button could report, so a progress bar would be an invented
  percentage (§M1 rule) and fails the animate gate (no purpose). The button→progress transition stays in the lab
  until a page has real long work (for example a server render). Next motion work needs M2–M4 owner word.
- 2026-12-19: **M2–M4 decided, none adopted.** The owner handed the choice back ("Continue you decide. Yg terbaik
  pokoknya"). Each was judged by the MOTION_STANDARD frequency and purpose gates: M2 has no purpose and risks input
  accuracy; M3 sits on a control used tens of times per visit, where the standard allows near-imperceptible motion
  or none; M4 has no small trigger-anchored menu to apply to. G6 closes as "no adoption with a purpose"; the kit and
  its gate (`tools/test-rz-motion-kit.mjs`) stay on `motion-lab.html`.
