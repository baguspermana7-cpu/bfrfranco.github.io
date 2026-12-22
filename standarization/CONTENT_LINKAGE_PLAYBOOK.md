# Content Linkage Playbook & Handoff

> **Mandate (user, 2026-05-18):** *"jika ada keterkaitan begini, tidak hanya
> ini, tapi untuk semuanya — anda harus ingat di suatu document (changelog /
> standarization) dan di memory. Anggap ini playbook dan handoff agar tidak
> terlewat jika ada article atau improvement baru."*
>
> Root cause this prevents: `insights.html` "Latest Publications" was stale
> at article-13 while articles 14–27 existed — a cross-page linkage was
> missed because no checklist enforced it.

**Read this at the START and the END of any content/feature task.** If you
add or change anything in the left column, you MUST update everything in the
right column in the SAME change. Verify, then tick it in the CHANGELOG entry.

---

## 1. New / updated ARTICLE (`article-N.html`, geopolitics, FF series)

### Editorial consistency gate (2026-09-08)

- A title or topic correction includes search keywords, landing/sibling labels, section-search titles, social metadata and generated LLM maps, not only the H1.
- Publication dates must agree with the article's supported publication record. Do not stamp today's date to hide disagreement. Search reading times may mirror a displayed estimate; do not silently calculate a different rate from widget-heavy page text.
- Run `python3 tools/sync-article-series.py` and `python3 tools/test-article-series.py` after changing the publication inventory. Counts and Prev/Next links must include the former final article and independent FF/geopolitics series.
- Baked-in infographic/cover counts are rendered consumers too. If an obsolete image cannot be corrected safely, remove it from active display and use a verified semantic summary or count-free existing artwork; retain the source asset without presenting it as current evidence.
- After source changes run the sitemap/LLM builders and `python3 tools/crawler_audit.py --strict`, then refresh `search-sections.json`. A source-only pass is not visual acceptance.

| Touch | Update (same commit) |
|---|---|
| **Production pipeline** | Follow `standarization/ARTICLE_PRODUCTION_STANDARD.md` (v3.24.1): research dossier → prose fragments → calculators with tests → engine figures → assembler → siblings → gates. The rows below are what the pipeline touches. |
| `data/journal.json` + hub/landing grids | `tools/build-journal.py`: add the page to `TOPIC_OF` (one topic) / `SERIES_OF`, raise `PAGES`, then `python3 tools/build-journal.py --apply` — the hub (`articles.html`) and the three landings are GENERATED from it; never hand-edit their card grids. `--check` is in `test-generator-freshness.py`. |
| Series navigation | `python3 tools/sync-article-series.py --apply` (counts on every sibling, the previous article's Next links) then `python3 tools/test-article-series.py`. The new page carries `<span>Latest Article</span>` in its `.article-nav` for the next sync. |
| OG card | `python3 tools/build-og-images.py --apply` (renders from the page title + first content image; never a hand-made card) then `python3 tools/test-og-card-freshness.py`. |
| Staging | `git add article-N.html` BEFORE the sitemap/llms builders — the crawler inventory only lists tracked files. |
| `insights.html` | "Latest Publications" feed — prepend newest with **real** `datePublished` (read from the article's JSON-LD/meta — never fabricate dates), real `<title>`, correct `feed-category` (`engineering` / `global` / `future-forward`). Keep ~8 most-recent. |
| `articles.html` | Article index/grid card + count. |
| Series landing | `future-forward.html` (FF-n) or `geopolitics.html` (geopolitics-n) — add the entry + update series counts/stats (no `0 / New` placeholders). |
| `glossary.html` | ≥5 new terms with backlinks (existing glossary mandate — `TOOLTIP_STANDARD.md`). |
| `sitemap.xml` | `python3 tools/build-sitemap.py --apply`. |
| `search-index.json` | `python3 tools/build-search-index.py --apply` (P14, v3.38.0): every public root page gets an entry from its own title/description/keywords; curated entries (articles) are kept. Freshness-gated. A public page also loads `js/rz-command-palette.js` (`test-search-palette.mjs` S2). |
| `llms.txt` / `llms-full.txt` | `python3 tools/build-llms-txt.py --apply` + `build-llms-full.py --apply`. |
| `standarization/Indexing gconsole/top-urls-request-indexing.txt` | Add the new URL. |
| Related-articles | Cross-link from 2–3 sibling articles. |
| `Article/Post Draft/Article <N>/` | 5 platform drafts named `A<N>-x-post-1.md`, `A<N>-linkedin.md`, `A<N>-mastodon-1.md`, `A<N>-medium.md`, `A<N>-facebook.md` (FF: `Future Forward <N> - <title>/FF<N>-…`, geopolitics: `Geopolitics <N> - <title>/G<N>-…`), written from the page's own numbers; every resistancezero.com link carries `?utm_source=<platform>&utm_medium=social&utm_campaign=a<N>` (Medium: `utm_medium=syndication` + the line "Publish via medium.com/p/import (sets the canonical)"). GATE: `python3 tools/audit-post-drafts.py --strict` (journal family strict since v3.24.1; `--fix-utm` tags older drafts). `feedback_post_draft_mandate`, owner 2026-10-17: "Ensure all article have that". |
| **Relations** (PRD-Q01) | `python3 tools/build-relations.py propose --scope article-N`, decide or exempt (`decide … --request R<nnn>` / `exempt article:article-N --kind tool …`), then `--apply`; `node tools/test-relations.mjs --strict --phase 0` (phase 1: every article needs a Tool row or an exemption). Never hand-write a related-links block. See `standarization/RELATIONS_STANDARD.md`. |

## 2. New / updated CALCULATOR or TOOL

| Touch | Update |
|---|---|
| `tools.html`, `datacenter-solutions.html` | Add the tool card. |
| `insights.html` | "Reports & Trackers" card if analytical. |
| `rz-ops-p7x3k9m.html` | 3-tier feature-flag row (`rz-feature-flags.js`). |
| sitemap / search-index / llms / top-urls | As §1. |
| `standarization/UI_FEATURES_STANDARD.md` | Document the new pattern. |
| Post Draft folder | 5 platform MDs. |
| **Relations** (PRD-Q01) | A page with `section.tool-ref`: `build-relations.py seed-tools`, curate its `keywords` and `incidentCategories` in `data/relations.json`, then `propose --scope tool:<id>` and decide; `--apply` adds the `rz-related` section after `.tool-ref`. |

## 2.5 NEW KNOWLEDGE LABS topic page (Network Hub / standards lab / concept page)

> Added v1.36.x — per `KNOWLEDGE_LABS_STANDARD.md` (2026-05-24) and
> `POST_DRAFT_STANDARD.md` (2026-05-24).

| Touch | Update |
|---|---|
| `datacenter-solutions.html` Knowledge Labs section | Add or update the card. |
| `network-visualization-hub.html` (for Network Hub topics) | Flip the card status from `PHASE X` → `LIVE`. |
| `js/network-anim/topics/<slug>.js` (Network Hub only) | Topic module with `_timbre` per Appendix E. |
| `js/network-anim/topics/<slug>.js` audit | `python3 tools/audit-network-anim.py --strict` MUST pass (palette / banned-CSS / timbre fields / variation budget / pairwise-within-lane anti-monotony). |
| `tools/test-network-anim-determinism.py` | Must pass for Network Hub topics (`seek(N) ≡ reset() + seek(N)`). |
| `js/rz-feature-flags.js` | `network-<slug>` `page-access` entry (public-tier default). |
| `sitemap.xml`, `llms.txt` | Regenerate from the shared recursive crawler inventory; nested routes are no longer maintained by hand. Run the crawler strict audit and all three builder freshness checks. |
| OG image | `python3 tools/build-og-images.py --apply` (use `--force` for regeneration). |
| `Article/Post Draft/<Topic Name>/` | At minimum: `linkedin.md`, `x-post-1.md`, `mastodon-1.md`. |

## 2.6 NEW / updated MAINTENANCE TOOL or CDU ↔ FMECA integration

> Added v1.50.x (2026-06-27). A maintenance-oriented tool (or any page with a
> maintenance/fault aspect) must be cross-wired to the AI-maintenance/FMECA layer
> + the spares engine + the interactive sourced-chart system — not stand alone.

| Touch | Update |
|---|---|
| Tool/page with a maintenance aspect | Add a "Maintenance intelligence" card/row linking to `ai-engineering-maintenance.html` (FMECA-KG) + `spares-readiness-calculator.html`. (Both are plain links — the spares calc reads only financial query params.) |
| Fault scenarios / symptom tables | Tag with the matching **FMECA fault ID** from `docs/research/csv/faults.csv` (e.g. liquid-cooling **F11.1–F11.5**) + link to `ai-engineering-maintenance.html#sec-knowledge-base`. CDU map: leak→F11.3, pump-fail→F11.2, clog→F11.5. |
| `docs/research/csv/` | If a new asset family / fault mode is added, regenerate the FMECA seed files + bump the count cited on `ai-engineering-maintenance.html` (coordinate — that file is parallel-session-owned). |
| Interactive charts | Number-driven maintenance pages carry ≥1 `data-rz-chart` (rz-article-chart.js) with `source`+`basisTag`; dataset in `data/<slug>/` with `source`/`basis_tag` columns; **must pass `node tools/audit-article-charts.mjs --strict`** (`ARTICLE_DATAVIZ_STANDARD.md`). |
| Obsidian second-brain | Add/refresh the suite note in `Apps/second brain/obsidian-knowledge-vault/` + the web-graph nodes/edges in `Apps/second brain/index.html`. |

## 2.7 New / updated SCADA, BMS or DCIM operator cockpit

| Touch | Update (same release) |
|---|---|
| Current KPI, state, topology or threshold | Canonical engine/model authority, raw first paint, timed runtime update and every duplicated callout/sidebar/tooltip/path consumer. Missing authority fails closed. |
| Hall/site selector or reconciliation | Physical ownership and meter scope; an allocation or planning study is never labeled measured/current telemetry. |
| Shared JS/CSS cockpit component | Cache token on every adopting page, owning standard, adversarial browser regression and reduced-motion/light/dark behavior. |
| PRD, Manual or Generate Design | Public document parity, selectable document type, table of contents/references and current-versus-study naming. |
| UI/UX or responsive layout | `docs/design/` intent/reference, Puppeteer screenshots at 390/768/1440/1920, zero overlap, no document horizontal overflow and proof that the last control is reachable. |
| Durable handoff | `CONVENTIONAL_DC_OPERATIONS_STANDARD.md`, `CHANGELOG.md`, Obsidian mirror, bug tracker and cross-CLI path+revision note. |

## 2.8 New / updated INCIDENT DOSSIER (`data/incidents/<slug>.json`)

| Touch | What |
|---|---|
| **Generated pages** | `python3 tools/build-incidents.py --apply` writes the dossier page, the hub, `dc-incident-patterns.html`, `dc-incident-subsystems.html` and `data/incidents/_patterns.json` (PRD-Q18). Never edit any of them by hand. |
| **Subsystem** | Every FMEA mode carries `subsystem` (one of `SUBSYSTEMS` in `tools/incidents_fmea.py`, QA standard writer rule 8); the FMEA gate refuses a mode without one. |
| **Labels** | A new category id needs a `CATEGORY_LABEL` entry in `tools/build-incidents.py` first; the build raises otherwise. |
| **Figures** | `node tools/build-incident-diagrams.mjs --apply` for the failure chain and fishbone. |
| **Gates** | `python3 tools/build-incidents.py --check`, `python3 tools/test-incidents-fmea.py --strict --require-all`, `node tools/test-incident-patterns.mjs --strict`, `node tools/test-fmea-sim.mjs --strict`. |
| **Discovery** | None: the library is root-only and noindex (not in sitemap, llms or search). |
| **Relations** (PRD-Q01) | The dossier `#related` section (Article and Tool rows) is generated by `build-incidents.py` from accepted edges in `data/relations.json`; propose with `build-relations.py propose`, never hand-write it. |

## 2.9 Calculator, article section, explain term or incident FMEA used by a LEARNING PATH (PRD-Q17)

- A change to `tier-advisor.html` scoring, a renamed article anchor, a removed explain-DB key or a renumbered FMEA mode
  can break a path. Run `node tools/test-learning-paths.mjs --strict`; on an L3 failure run
  `node tools/test-learning-paths.mjs --compute --write` then `python3 tools/build-learning-paths.py --apply`.
- A new path follows `standarization/LEARNING_PATHS_STANDARD.md` §Adding a path, and needs its Q1 edges accepted.

## 3. EVERY shipped change (always — no exceptions)

1. `js/rz-version.js` — bump semver **and** `RZ_VERSION_DATE` (today's date).
2. `CHANGELOG.md` — entry quoting the user's request; then
   `python3 tools/build-changelog-html.py --apply`.
3. `python3 tools/sync-sw-version.py`.
   Engine bump (`js/conv-engine.js` / `js/dcai-engine.js` `meta.version`): also
   `node tools/build-engine-versions.mjs --apply` then `node tools/test-asset-cache-tokens.mjs --fix js/rz-engine-versions.js <engine>`.
   The 9 cockpits read their pin from `js/rz-engine-versions.js` (P16, v3.37.0); never type a version into a page.
4. Pre-push gates ALL green: `audit-script-tags.py --strict`,
   `audit-js-syntax.py --strict`, `audit-version-stamp.py --strict`,
   `audit-mobile-responsive.py --strict`.
5. Update the relevant `standarization/*.md` doc.
6. Update memory: the session file + `MEMORY.md` one-line index.
7. `git push origin main`, then
   `python3 tools/indexnow-submit.py --since HEAD~1`.

## 4. Cross-page invariants (must always hold)

- **Changelog is easter-egg-only**: reachable ONLY via the footer version
  stamp (`script.js injectVersionStamp()` → `changelog.html`; standalone
  pages use `<span class="version-stamp"><a href="changelog.html">`). It is
  **never** a nav-menu `<li>` item. (Removed from index/articles/tools nav
  2026-05-18 v1.20.8.)
- Default theme = **DAY/light** (v1.19.1); only an explicit toggle picks dark.
- Diagram/SVG: `viewBox` + `preserveAspectRatio`, 0 px overflow @390px,
  0 line/text overlap.
- DC-dashboard tab in `datahallAI.html` is excluded from the redesign —
  keep byte-identical unless the owner un-excludes it.
- Sub-agent claims are NEVER trusted unverified — re-run gates + browser +
  byte-diff yourself.

## 5. Handoff

This file + `~/.claude/.../memory/` is the handoff. A new session/agent
picking up content or feature work reads §1–§4 first. When a linkage class
not listed here is discovered, ADD it here in the same change (this doc is
itself under the §3 "every change" rule).

- **New/edited glossary term or calculator parameter** → run `python3 tools/build-explain-db.py` (regenerates js/rz-explain-db.js) + `node tools/test-explain-db.mjs`; curated parameter explanations live in `tools/explain-extra.json`.
