# Relations standard (PRD-Q01)

One committed file, `data/relations.json` (schema `rz-relations/1`), holds every link between a journal article, a tool
page, an incident dossier and a glossary term. Each link is an edge with a status, a verbatim evidence quote and a
decision record. The build writes static HTML on both ends of every accepted edge, so readers and crawlers without
JavaScript see the same rows. No runtime script, backend or database is involved.

PRD: `documentation/product-transformation/02-prds/PRD-Q01/PRD.md`. Decisions: D-Q01-1, D-Q01-2 and D-Q01-3 in
`documentation/product-transformation/DECISIONS.md`.

## 1. What links what

| From | To | Row key on the `from` page | Reverse row (derived, never stored) | Cap per `from` |
|---|---|---|---|---|
| article | tool | Tool | Article, on the tool page | 3 |
| article | incident | Incident (with "Root access") | Article, on the dossier `#related` | 3 |
| article | term | Terms (one row, comma-separated) | none: glossary pages get no reverse rows | 8 |
| tool | incident | Incident (with "Root access") | Tool, on the dossier `#related` | 6 |

- Tool nodes are the 32 pages that carry `section.tool-ref`.
- `cx-calculator.html` is excluded. It is a peer-owned page and joins only after the peer session agrees; V13 refuses it.

## 2. Lifecycle of an edge

`proposed` → `accepted` | `rejected`, then `accepted` → `retired`. Records are never deleted. A rejected pair is never
proposed again.

1. **Propose.** Run `python3 tools/build-relations.py propose --scope all` (or `--scope article-N`). There are four
   deterministic rules:

   | Rule | Proposes | Matching |
   |---|---|---|
   | A2T | article → tool | registry keywords; weight 3 for a standard id, 2 for a phrase, 1 for a word; score ≥ 4 |
   | A2I | article → incident | a site code that mixes letters and digits (SBG2, LD8, us-east-1) scores 10; operator name and city within ±200 chars score 6; operator, year and a failure word within ±200 chars score 3 |
   | T2I | tool → incident | a shared category, and a tool keyword in an FMEA text |
   | A2W | article → term | ≥ 2 hits; a term found in more than 18 articles is dropped as generic |

   - Two rules never propose. A capitalised word does not, because the v3.141.0 dry run proposed "Virginia", "Active"
     and "Search". An operator name alone does not either.
2. **Review.** Run `report --status proposed --format md`. It prints id, ends, rule and score, evidence quote, and
   whether the target is a seed dossier.
3. **Decide.** Run `decide --accept <ids> --reject <ids> --by owner|delegate --request R<nnn>`.
   - The decider is either the owner naming ids in chat (`owner`) or the main session under the owner's recorded
     delegation (`delegate`; D-Q01-2, R198).
   - Before writing, `decide` re-checks each evidence quote verbatim. If any check fails, it writes nothing.
   - Every delegated decision is listed in the release note, so the owner can `retire` any of them by id.
4. **Render.** Run `--apply`. It writes article and tool-page blocks between the marker pairs.
   - Dossier blocks come from `python3 tools/build-incidents.py --apply`, which imports `relations_lib` and adds
     `#related` and its nav entry only when the dossier has accepted edges.
5. **Bookkeeping.** `pending --scope all --reason "..."` records every in-scope page that has no block and no exemption
   as `pending-review`.
   - The record is removed by the page's first accepted edge, or by `exempt`.
   - `exempt article:<id> --kind tool --reason "..." --request R<nnn>` records "no tool models this article".

## 3. HTML contract (generator-owned; never hand-edit inside a marker pair)

| Page | Markers | Root element |
|---|---|---|
| article | `<!-- rz:related -->…<!-- /rz:related -->`, immediately before `<div class="related-articles">` | `section.rz-rel[data-rz-rel="1"]`, `h3` heading (kept out of the TOC and of `search-sections.json`) |
| tool page | `<!-- rz-related:start -->…<!-- rz-related:end -->`, after the `</section>` of the first `section.tool-ref` | `section.rz-related.rz-rel.rz-rel--tool`; never class `tool-ref`; eyebrow `NN+1 / Related` |
| dossier | none (built whole by `build-incidents.py`) | `section.inc-sec.rz-rel.rz-rel--inc#related` |
| head (articles and tool pages) | `<!-- rz:related-css -->…<!-- /rz:related-css -->` before the site chrome `<link>` to `css/rz-chrome.css` (chrome stays last in `<head>`, `sweep-site-chrome.py --check`), else before `</head>` | `<link>` to `css/rz-related.css` only when a block renders |

- Rows are `li.rz-rel-row[data-kind]` holding `a[data-edge="rel-NNNN"]`.
- The same edge id appears on both page ends.
- All text is HTML-escaped.
- `tools/assemble-article.py` strips an inherited block and CSS link from the shell article (FR-14).

## 4. Styling (`css/rz-related.css`, ≤ 2,048 B)

- One file serves the article, tool and dossier registers through token fallback chains.
- Visual rules: 1 px hairlines, mono 11 px keys, sans 16 px links, the access word as plain text, 44 px row links on
  phones.
- The file carries none of these:
  - transition (except `transition:none`, which cancels a page rule), transform, animation;
  - box-shadow, gradient, backdrop-filter;
  - a radius above 4 px;
  - a border-left wider than 1 px.

  L8 checks this statically and on the render.

## 5. Gates

| Command | What it proves |
|---|---|
| `python3 tools/test-relations-lib.py` | U1–U19: rules V1–V15, the four proposal rules, decisions refused with the file left byte-identical, escaping, splicing and stripping; U19 places a new head CSS pair before the chrome block. Red proof: three mutations (escaping off, caps off, append instead of replace) fail U8, U13 and U18 |
| `node tools/test-relations.mjs --strict` (ship gate since v3.143.0) | every law. L6: each dossier row reads "Root access" and `isRootOnlyHref()` from `auth.js` locks it. `--phase 0` runs L2 L3 L5 L7 L8 L9 on the real tree. L8 renders `tools/fixtures/relations/render-fixture*.html` (generated every run, gitignored) at 390/1440 in both themes with axe |
| `RZ_REL_PLANT=relock` / `RZ_REL_PLANT=hidden node tools/test-relations.mjs --law L8` | L8 render plants (v3.146.13). L8 reads a gated page as root would: the unlock (no modal, no `body.locked`) is held by a MutationObserver for the life of the page, because `auth.js` can re-lock asynchronously and `body.tool.locked .ex-locked {display:none}` then hides the block (the 1-in-~100 "axe missed the planted line" flake). `relock` re-adds `locked` after the unlock and must stay green; `hidden` sets the block `display:none` and must go red with "relation block not drawn" |
| `node tools/test-relations.mjs --self-test` | 11 planted fixtures, built in a scratch tree of symlinks under `~/.cache` and never in the repo; each must go red with its named line |
| `node tools/test-relations.mjs --law L4 --live` | after a push: the live HTML carries every accepted row |
| `python3 tools/build-relations.py --check` | freshness (in `tools/test-generator-freshness.py`) |

The gate phase follows the shipped phase:

| Phase | Laws |
|---|---|
| 0 | tooling and empty markers |
| 1 | adds L1 (every article has a Tool row or an exemption) and L4 |
| 2 (shipped v3.143.0) | `auth.js` matcher (D-Q01-3); all laws, L6 included. L8 also renders two pages with an Incident row and two dossiers |

## 6. Rules

1. Never hand-write a related-links block on an article, tool page or dossier; add an edge and run `--apply`.
2. A new article: `build-journal.py --apply`, then `build-relations.py propose --scope article-N`, then decide or exempt,
   then `--apply`, in the same release (CONTENT_LINKAGE_PLAYBOOK §1).
3. A new tool page with `section.tool-ref`: run `seed-tools`, curate its keywords and incident categories, then
   `propose --scope tool:<id>`.
4. A renamed page: `retire` its edges, then propose again (ids are stable identifiers).
5. Only `accepted` edges render. Q17 and any other reader checks `schema` and reads accepted edges only.
