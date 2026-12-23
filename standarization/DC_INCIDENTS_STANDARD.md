# DC Incidents Standard (Root-Gated Post-Incident Case Library)

> Single source: `data/incidents/<slug>.json` (one dossier per incident, provenance-mandatory) → `tools/build-incidents.py --apply` renders `dc-incidents.html` (ranked hub) + `incident-<slug>.html` (one per incident, **root-level, not a subfolder** — avoids `../` path + gate-skip issues). NEVER hand-edit the generated HTML; edit the JSON or the generator and rebuild.

## Core principle: every fact cites a public source, primary wherever one exists

The library is engineering education, not journalism. Each dossier reconstructs a major data-center / cloud incident with a full **SOE** (sequence of events) → **root cause** → **contributing factors** → **COE** (correction of errors) → **lessons learnt** → **improvements** → **technical deep-dive**, and **every material claim carries provenance**. Summaries are original and substantially shorter than their sources; short attributed excerpts are provenance only, never a reproduction of the source. No fabricated cause or number — where an authoritative body published no root cause, the dossier says so plainly rather than invent one.

## Ranking is a transparent composite, not an opinion

`_score` = magnitude composite, each sub-score 0–10 in `magnitude{}`:

`blastRadius 0.35 · users 0.25 · financial 0.20 · duration 0.20`

The hub ranks strictly by `_score` and shows the weighting in the disclaimer. Sub-scores are sourced in `magnitude.note`. A rival "importance" number is never computed elsewhere.

## Dossier schema (`data/incidents/<slug>.json`)

`slug · title · operator · dcName · location{city,country,az,lat?,lng?} · date · durationMin · category[] · severity{} · brief · magnitude{usersScore,financialScore,durationScore,blastRadiusScore,note} · sequenceOfEvents[{t,phase,event,source}] · metrics[{label,value,source}] · rootCause · contributingFactors[] · coe[{action,owner,status}] · lessonsLearnt[] · improvements[] · comprehensiveAnalysis[{heading,body}] · technicalDeepDive · references[{title,url,type,quote,accessed}] · sourcing{officialPostmortem} · lastUpdated`

- **category** vocabulary (drives filters + domain colour): facility = `power · cooling · fire · flood`; network/logical = `network · software · human`; plus `supply` (supply-chain). `_domain()` maps category → facility|logical.
- **SOE phases**: `TRIGGER · DETECTION · MITIGATION · IMPACT · CASCADE · RECOVERY · RESTORED` (rendered as thin phase chips + a phased timeline SVG).

## Provenance gate — `tools/test-incidents-corpus.mjs`

- `references[] >= 2`; every ref has `url + type + title`; **non-official refs must carry a `quote`**.
- Official-ref types (the only ones that satisfy an official claim): **`{official-postmortem, regulatory, vendor-status}`**. `official`/`court` from research must be normalised into these on ingest (`_TYPE_MAP` in `_ingest_rca.py` and `_ingest_deep.py`).
- **Reference type vocabulary (FR-4, v3.146.0):** `official-postmortem · regulatory · vendor-status · party-statement · press · news · analysis · encyclopedia · forum · aggregator · other`; anything else fails V2. `party-statement` = an affected party's or the operator's own statement that is not an incident report (LINX on Equinix LD8, Microsoft's blog on CrowdStrike): primary, never official. A third party's write-up is `analysis` (Cloudflare on someone else's outage), not `vendor-status`. Index, documentation and certificate pages are `other`. On ingest `official-statement`/`statement`/`press-release`/`vendor` become `party-statement`.
- **Hub word (D-Q09-10, v3.146.0).** A dossier whose `officialPostmortem` is true reads **Official record** (row, filter chip, metabar "with an official record", hero footer), because a regulator's record or the operator's status log counts as well as a post-mortem. False reads **Press-sourced**.
- **Mirrors.** A copy of the operator's own document hosted elsewhere carries `mirror: true`, `publisher: <registry id>` and a `mirrorNote` saying what it is a copy of and how that was checked (a YouTube video is Microsoft's when the oEmbed author is a Microsoft channel). Never mark a mirror you have not read or traced.
- `sourcing.officialPostmortem === true` requires **≥1 official-type ref** actually present — the flag can never outrun the evidence.
- Non-empty SOE / COE / lessons / improvements; magnitude sub-scores in 0–10. `_`-prefixed files (master list, cluster, chunks) are skipped.

## Verification state and source integrity (PRD-Q09 Phase A, v3.145.0) — `tools/lib/incident_rules.py`

- **State.** Every dossier stores `sourcing.state` ∈ `seed | legacy | verified`, owned by PRD-Q09 (decision D12) and kept equal to the record (V15): `seed` ⇔ `lastVerified` is `YYYY-MM-DD (seed — pending deep research)`; `verified` ⇔ `sourcing.verification.date` = `lastVerified`; else `legacy`. Only the `incident-verification` record (T-5, not yet shipped) moves a dossier out of `seed`.
- **Shown, not buried.** Under the title and chips, before the section nav: `Seed — sources pending · drafted {date} · {n} sources, {p} primary` (+ the seed note), `Last verified {date} · …`, or `Verified {date} · … · every event and figure cites its source`. `n` = references; `p` = references of a primary type (`official-postmortem`, `regulatory`, `vendor-status`, `party-statement`) whose publisher passes the rule below. The hub marks each seed row and counts seeds in its metabar. No page claims its facts come from post-incident reports.
- **Publisher rule (FR-5).** `data/incidents/_publishers.json` (`rz-incident-publishers/1`) says who runs each domain. `official-postmortem` / `vendor-status` must resolve to an organisation named in `operatorShort`; `regulatory` to an authority; `party-statement` to any registered entity. `officialPostmortem` must equal "an official-typed reference passes". Additions are reviewed changes whose commit names the document that shows who runs the domain. Phase A reports violations (L2, L3); the corrections (Appendix C, T-4) ship next.
- **Markers.** `sequenceOfEvents[i].refs` / `metrics[j].refs` (0-based) render `[k]` links to `#ref-k`; an out-of-range index stops the build. Reference items carry `id="ref-k"` and a `[k]` number.
- **Build order.** `tools/incidents_build_order.py --apply` writes `data/incidents/_build-order.json` from the master list: R1 confirmed primary publisher, R2 facility category, R3 newest; duplicates are marked in the list (`covered-duplicate` + `builtAs`, `duplicate-of`, `excluded` + `reason`). `tools/_incidents_next_batch.py N` reads that file; there is no hand-kept skip set.
- **Map.** Every dossier needs an `INCIDENT_COORDS` entry; the builder raises on a missing one. New dossiers also need `python3 tools/build-incidents-vectors.py` (chunks + `_cluster.json`).
- **Verifying a dossier (T-5, v3.146.0).** `python3 tools/incidents_verify.py brief <slug>` prints the worksheet: references with their resolved publisher, every event and metric, root-cause sentences, severity, master-list leads, open queue items, checklist §12.2. `check <slug>|--all` runs V1–V15 and exits 1 naming each failure. Only the stamp moves a dossier to `verified`: `python3 tools/owner_decisions.py record incident-verification <slug> --request R<nnn> --set reviewer=<who> --set checked=n --set corrected=n --set struck=n [--set primary-refs=i,j] [--set restamp=1]`. It refuses and writes nothing unless every event and metric carries `refs`, no `source` holds a process note, and the other checks pass. It writes only `sourcing.state/verification/lastVerified` and drops `referenceCount`. Gate `tools/test-incidents-verify.py`.
- **Writers.** Dossier JSON is `json.dumps(d, indent=1, ensure_ascii=False) + "\n"` (both ingest writers append the newline).

## Gating — root-only module

- `js/rz-feature-flags.js`: `'dc-incidents'` `page-access` `{free:false,demo:false,pro:false,root:true}`.
- Each page: inline `enforceTierFeatureAccess('dc-incidents')` + `<body class="locked">` + `.root-gate` overlay + `#rootLoginBtn` (the audit-page-gates idiom; gate `tools/audit-page-gates.mjs`). `.locked` **blurs** `.wrap` (keeps layout size — Leaflet still initialises). The `.root-gate` over it is a flat graphite scrim `rgba(10,11,13,.86)` with no `backdrop-filter` (2026-12-19, UIUX ledger N-2026-11-20; `tools/test-nav-float.mjs` F3 counts it).
- `auth.js`: `ROOT_ONLY_PATHS += '/dc-incidents.html','/incident-'`. `'/dc-incident-patterns.html'` and `'/dc-incident-subsystems.html'` joined in v3.143.0 (`tools/test-incident-patterns.mjs` L6b, now blocking). An entry ending in `-` is a file-name prefix, so `isRootOnlyHref()` locks every `/incident-*.html` link (PRD-Q01 FR-13, D-Q01-3; before v3.143.0 the prefix matched only `/incident-/…` folders and no dossier link was locked). A relation row that links a dossier always carries the words "Root access" (`tools/test-relations.mjs` L6; AC7: a signed-out click opens the root prompt and the URL stays).
- **Excluded from public sitemap / llms.txt / search index**; `<meta robots="noindex,nofollow">`; **no IndexNow ping** on gated ships. The library must not leak into SEO.

## Visualizations (inline SVG + one real map, theme-aware, no runtime charting lib)

Per incident (v3.18): **failure chain** and **fishbone**, both drawn at build time by the RZ diagram engine through `tools/build-incident-diagrams.mjs` (IEC 60617 / ISA-5.1 glyphs from `js/rz-eng-symbols.js`, zero engine warnings, a one-column chain variant swapped in under 640 px, scale floor 0.8 so 11-unit type stays above 8.5 px) · **magnitude radar** · **phased SOE list** with role tags · **response matrix** (role × detect/contain/recover). The old generic cascade box (`Trigger → operator → services`) and the clipped SOE dot strip were removed as filler: neither said anything the chips and the list did not. Hub: **magnitude bars** · **category bars** · **risk map** (blast × duration quadrant) · **semantic map** (vector-index 2D projection). All labelled, scaled, legended (no bare floating dots): operator abbreviations (`op_abbrev()`), 0–10 axis ticks, quadrant framing, deterministic jitter + per-side label de-collision, domain colour legend, clickable dots → dossier.

**Geographic map** ("Where these happened"): real **Leaflet 1.9.4 + CARTO dark tiles** (same stack as `dc-market-tracker.html`), lazy-loaded via `page_shell(head_extra=LEAFLET_HEAD)` (hub only — incident pages stay lib-free). Markers plotted from `INCIDENT_COORDS` (slug→[lat,lng]; global logical failures anchored to the operator's origin region) with md5 jitter for co-located sites; domain-coloured, magnitude radius, dark popups linking to each dossier; `invalidateSize()` on reveal via IntersectionObserver (renders correctly behind the gate blur).

## Page structure (v3.18)

Sticky section nav (Summary · Timeline · Response · FMEA · Causes · Actions · Sources — seven, Miller), scroll-spy with a 2px amber underline, `scroll-margin-top` so a jump never lands under the navbar. Summary leads with the brief and a six-field fact sheet; long material is progressive disclosure — the root cause shows whole sentences up to ~480 characters with the full narrative one click away, comprehensive analysis and the technical deep-dive sit in `<details>`. COE is a table (action · owner · status), never bullets with chips.

## Incident patterns (PRD-Q18 v1, v3.139.0) — `tools/incidents_patterns.py`

`dc-incident-patterns.html` and `data/incidents/_patterns.json`, both generated by `build-incidents.py` (in its
`--check`). Root-only and noindex like the hub, reached from the hub nav "Patterns" and the FMEA table caption.
- **Matrix:** failure modes by incident category × where detection sat. Bands follow the D rubric anchors:
  D 1–5 before impact, D 6–7 at onset (7 sits with 6), D 8 after impact by internal monitoring, D 9–10 through
  customers or not at all. Every category a dossier lists counts (one dossier can sit in two rows); the total row counts
  each mode once.
- **Seed versus researched** comes from `tools/lib/incident_rules.is_seed` (PRD-Q09 owns it). Main figures count
  researched dossiers; seeds show beside as "+n seed", never added in.
- **Every count is a list length.** The JSON stores the mode or dossier references; each non-zero cell links to a list
  of exactly that many rows, each opening its dossier at `#FM-nn`. Rows use the mode's own `short` label (page budget
  200 KB).
- **Sample statement** on the page: a curated library, not a random sample. Percentages only where a group holds at
  least 10 researched modes.
- **Also on the page:** official postmortems by category, operators with two or more dossiers, categories listed
  together, dossiers by year, method.
- **Budgets:** page ≤ 200 KB, JSON ≤ 64 KB (the builder refuses a larger JSON). Both measured at 50 dossiers:
  173 KB and 52 KB.
- Every category id in use needs a label in `CATEGORY_LABEL`; the builder raises on an unlabelled category.
- **Subsystem view (Phase 2, v3.140.0):** `dc-incident-subsystems.html`, the same matrix with one row per subsystem
  (`fmea.modes[].subsystem`, one of the 17 ids in `incidents_fmea.SUBSYSTEMS`). One value per mode, so the rows add up
  to the total. Its own page because the second set of drill-down lists would take the category page past its 200 KB
  budget; the two views link each other ("By category / By subsystem"). In `_patterns.json` (schema
  `rz-incident-patterns/2`) every cell holds indexes into one `modes` list, which keeps both views at 38 KB.

## Response by role (v3.18) — `tools/incidents_response.py`

Owner: *"sampai level action misal first responder ngapain, on scene commander dll semua roles terlihat."* Two layers, kept apart because they make different claims:

- **Recorded** (`response.recorded[]`) — what a role did, as the sources tell it. Each entry points at a SOE index and carries a quote that must be a VERBATIM substring of that entry. If the record does not say who acted, nothing is recorded. A declared role with no recorded action is shown as **silent** — across the first 17 dossiers no source shows an incident commander acting once; that is the finding, not a gap to fill.
- **Playbook** (`fmea.modes[].playbook[]`) — analyst guidance per failure mode, by phase (prevent / detect / contain / recover), ≥4 actions from ≥3 roles covering detect, contain and recover, each citing a named practice from `BASIS` (NIMS/ICS, NFPA 1561/75/76/72/855/70E/110, EN 50110-1, ASHRAE TC 9.9, Uptime OS, ISO 22301, ISO/IEC 27035, NIST SP 800-61/800-34, SRE incident management, ITIL 4, change management) or the dossier's own COE / improvement / lesson / factor. No clause numbers — an unverified clause is a factual claim.

Role vocabulary is fixed (16 keys in `ROLES`); `response.roles` says who each was in that incident. Rendered: a matrix of roles seen acting × phase, a vertical role list with recorded / playbook per role, a "Who acts" block in every FMEA row, role tags on the SOE list; the hub adds the library-wide table (dossiers, seen acting, recorded, playbook, silent) and who is first on the record at detection. Gate: `tools/test-incidents-response.py --strict --require-all`. Authoring brief for agents: verbatim-quote rule, ≥3 recorded, playbook floors, fishbone causes must be causes, never effects.

## Tooltips — RZExplain glossary

`linkify()` wraps the first occurrence of each known term in prose as a `data-explain` span (page-level `_used` dedupe); `js/rz-explain.js` `wire()` adds `.rzx-trigger` (subtle dotted underline, **not** neon). DC-outage glossary lives in `tools/explain-extra-batch-incidents.json` (glob `explain-extra-batch*.json` → `tools/build-explain-db.py`; gate `tools/test-explain-db.mjs` forbids cross-key duplicate aliases). GOTCHA: never put `data-explain-scan` on `<main>` — it caches an empty alias index before the DB loads; the inline init polls for `window.RZ_EXPLAIN_DB` instead.

## Vector-index preservation (research is never lost)

`tools/build-incidents-vectors.py` chunks every dossier by section → ollama `nomic-embed-text` (768-dim) → `data/incidents/incidents-chunks.jsonl` (**durable, git-committed** — the index rebuilds from this even with no embeddings) + `incidents-vectors.npz` (gitignored, regenerable, incremental by content-hash) + `_cluster.json` (per-incident mean embedding → 2D PCA/SVD, feeds the semantic map). Lock-free semantic search: `python3 tools/incidents-search.py "<query>"`.

## Research pipeline — multi-agent official-RCA program

Deep RCA is produced by a **Workflow** (Opus agents, `WebSearch`/`WebFetch`), reusable script args = `seeds[{slug,title,operator,dcName,date,location,hint}]`. Per incident, a 3-stage pipeline:

1. **CRAWL** — hunt the authoritative post-incident document(s) (vendor PIR, regulator/government, fire/police authority, court filing) and extract verbatim RCA fragments + short quotes.
2. **ASSEMBLE** — reconstruct a detailed causal narrative (trigger → mechanism → why safeguards failed → escalation → recovery) as a 5-whys chain, every claim mapped to a quote.
3. **VERIFY** — adversarial fact-check against the quotes; strike any unsupported claim; emit the final source-grounded fields; set `officialPostmortem` **only** on a genuine official/regulatory/court/vendor document.

Ingest via `tools/_ingest_rca.py <results.json> --apply` (reads the workflow `result` array — the task output file is a DICT with a `result` key, not a bare array): replaces `rootCause`/`technicalDeepDive`/`contributingFactors` when longer, merges `approvedSources` (dedup-by-url, `_TYPE_MAP` normalisation, upgrades a duplicate ref's type on an official match), and flips `officialPostmortem` only when an accepted-type ref backs it. `--sources-only` mode keeps an existing deep narrative and merely merges sources + appends an attributed **"Official confirmation"** paragraph (use when the finalize agent lacks the current narrative). Where a primary official document is genuinely unretrievable or the cause is disputed/unpublished, the dossier stays honestly `false` (e.g. Red Sea cable cuts, BA-2017 — UK Find Case Law confirms no judgment exists).

## Editorial palette — no neon, no AI-design-slop

Forest-green + warm-ivory, theme-aware via CSS vars. Dark-theme accents are **desaturated** (green `#6aa588` sage, gold `#c9a559`, red `#cf9384`) — never bright mint/neon. SOE timestamps use `--muted` (quiet grey mono), not the accent. Display serif Fraunces + IBM Plex Sans body + JetBrains Mono labels. Thin-line, evidence-class instrumentation character; no gradients / glassmorphism / glow.

## Guardrails (baked in)

Short attributed provenance quotes only (copyright — the assembled narrative is original + substantially shorter). No personal-data compilation on private individuals. LinkedIn / X public-only (auth-walled content is not bypassed). No fabricated RCA / numbers; screening/uncertainty is chipped and disclosed.

## Gates (all must pass before ship)

`tools/test-incidents-corpus.mjs` (provenance + structure) · `tools/test-incident-verification.mjs --strict --phase A` (PRD-Q09 state, build order, map completeness, render; L2–L4 report until phase C; `--self-test`) · `tools/test-incident-patterns.mjs --strict` (patterns page: recount, drill-down, sample, seeds, gating, labels, render; `--self-test` plants one violation per law) · `tools/test-incidents-response.py` (role layer) · `tools/build-incident-diagrams.mjs --check` (engine figures) · `tools/audit-page-gates.mjs` (root-gate UI) · `tools/audit-script-tags.py` (no unescaped `</script>`) · `tools/audit-version-stamp.py` · dark-coverage / responsive (no horizontal overflow at 360px). Ship: version bump `js/rz-version.js` + CHANGELOG entry + `tools/build-changelog-html.py --apply`, run from repo root; gated ships skip IndexNow.

See [ARTICLE_DATAVIZ_STANDARD.md](ARTICLE_DATAVIZ_STANDARD.md), [EXPLAIN_ENGINE_STANDARD.md](EXPLAIN_ENGINE_STANDARD.md), [AUTH_STANDARD.md](AUTH_STANDARD.md), [DARK_MODE_STANDARD.md](DARK_MODE_STANDARD.md), [CONTENT_TAXONOMY_STANDARD.md](CONTENT_TAXONOMY_STANDARD.md).
