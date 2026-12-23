# ANTI-VIBECODE STANDARD — resistancezero.com must never look AI-generated

> Mandate (owner, 2026-08-23): the site must carry **none** of the 30 "vibecoded" tells. This doc
> codifies each into HARD-BANNED / RZ-SIGNATURE (deliberate, protected) / REQUIRED, plus the enforcement
> gate. Read before any visual/CSS work. Gate: `node tools/audit-vibecode.mjs --strict`.

## Why
Generic AI page-builders converge on the same look (Inter font, purple-black, dot-grid, glassmorphism,
radial orbs, emoji, 3-card rows, sparkle icons). resistancezero.com has a **deliberate industrial /
instrument aesthetic** (thin hairlines, oscilloscope tokens, considered type). Any drift toward the
generic set reads as "vibecoded" and must be removed.

## Current audit contract (2026-09-08, local work)

The owner renewed the whole-site requirement, explicitly naming article readability, containers,
whitespace, sitemap/robots and regression prevention. The historical monitor/flagship-only tables below
describe earlier releases, not current clearance. The baseline for this work was **273 monitored
file/rule findings across 172 files despite exit 0**.

- **Scope flip (v3.24.43, WI-WEB-ALLPAGES-001 AC2):** §A27–34 now GATE on every scanned file, not only the hub and journal families. The only files outside the gate are the named `EXEMPT` set in `tools/audit-vibecode.mjs`, each with a written reason: design artefacts (mockups, plans, galleries, demos, which the owner decides on; the R119 colour mock was one until the owner approved it on 2026-11-12 and its stylesheet became `css/rz-index-color.css`, which gates like any other file; the R121 motion mock `index-motion-mock.html` was one until the owner approved it on 2026-11-13 and its motion moved onto `index.html`), the homepage (`index.html`, `styles-index.css`, which change only through an owner-approved mockup), the paper document `article-9-paper.html`, and `css/rz-calc-editorial.css` (loaded only by `changelog.html` and a plan artefact, so no live page renders its serif). An `aurora-*` rule whose only declaration is `display: none` hides the mesh and does not count as the tell. Ownership is NOT a reason: a file another session owns gates like any other, so a regression on a clean refit page fails. Files with a finding today sit in `PENDING`, pinned per file AND per rule (e.g. `capex-calculator.html` → `aurora-navy`), so every other rule on that file still gates; an entry whose finding is gone fails the audit as `stale-exemption`, so the list can only shrink. Exempt findings are still printed, grouped by reason, and `summary.exempt` counts them; `summary.monitored` is 0. On the tree where the flip landed: 0 gating, 0 monitored, 71 exempt. A navy background injected into `404.html` exits 1 under the new scope and exited 0 under the old one.
- **Calculators (v3.24.36):** the refit tool pages are held to this standard by a RENDER gate, not a source scan. `tools/test-tool-register.mjs` checks the computed page in both themes at 1440 and 390 px. It bans stat-tile strips, fixed layers other than nav, toast and sheet, hero images and pills in the head, toolbars over six controls, a second hue on labels (red included), dashes, shadows, `transition: all`, logo tiles and non-amber/grey chart series. It also checks the page still behaves (T17) and fits a signed-in phone (T20). A page joins the gate's list (`tools/apply-tool-register.py` PAGES, read by the gate) when it is refit. *(Updated v3.28.2: cx, RFS, spares and the fire checklist, once listed here as pending, closed in v3.24.38; see `UIUX_AUDIT_LEDGER.md`.)*
- **Hub pages outside the calculators (v3.28.2):** the CDU checklist, comparison and selection guide, all ten
  `compare-*` pages and the three `infographic-*` pages carry the same tool shell and sit in the same gate (law first:
  each page was added to PAGES and the gate proven red on the old page, 30–152 failures, before the refit).
  Explorer pages (no inputs/toolbar/results) are generated, not hand-edited: `tools/refit-tool-shell.py --page <p>`
  with `tools/refit_shell/{explorer_pages,compare_pages,infographic_pages}.py`; `--check` must be a no-op. The rules
  those configs encode, for any page like them: a winner is a WORD in an Edge column (never a green fill or rail);
  accordions are open sections; donuts, gauges and coloured bars become a table with a grey bar (`--w`) and the figure
  in mono; counters and stat tiles become a fact list; an interactive part keeps its ids and shows its state as a
  word, never a colour; each emoji mark becomes a mono word (`+ ~ −`). Cockpits (`cdu-mini-bms`, EPMS, datahall,
  water, fire) keep their family chrome; only their chrome accent follows the register (instrument cyan stays inside
  the instruments, row 13).
- **LTC lab (v3.27.0 – v3.28.1):** `ltc-system-modelling-lab.html` is held by a render gate,
  `tools/test-ltc-lab-steps.mjs` (laws S1–S36 at 1440 and 390 px, each proven red on the previous tree or a
  mutation before it was trusted). What it enforces, and what any chart or report page on the site follows:
  one accent (amber) on chrome, tabs and nav links, no slate or navy fills; chart series in amber and the three
  greys `#5c6169` / `#8a8f98` / `#b3b7bd`; state colours grey, amber and fault red only, and a state is also a
  word; a chart legend is an HTML row under the chart, never a box inside an SVG that scales with it; a chart
  is drawn at its panel's width (no phone min-width that scrolls sideways) and its text renders at >= 10 px;
  status lines are words, not `key=value | …` strings; accordion titles are plain text; table figures stay on
  one line; generated reports (the legacy audit tables) use the same register (S35 fails any colour with
  chroma > 0.12 outside the amber and red bands) and draw no tiles (S36: no SVG rect with rx > 4,
  no boxed element rounded > 4 px, no tinted wash; a state is a coloured word, not a coloured box).
- **Render slop scan (v3.27.0, widened v3.30.0):** `tools/audit-slop-render.mjs` computes the tells from the
  rendered DOM per page, in light AND dark (`--themes light,dark` is the default): rail, pill, round, blur, lift,
  grad, plus from v3.30.0 gtext (§A27), tall (`transition: all`, §A23), shadow (§A11), serif (§A34), navy (§A33),
  marquee (§A30), tiles (§A28) and emoji (§A5). The v3.27.0 version read dark only and six tells, and passed
  index.html while it carried 80 of them (PRD §41 K19) — a tell the instrument cannot see is a tell the owner
  finds. It is wired into `tools/ship-gate.sh` and is `--strict` since v3.30.4, when all 215 sitemap pages read 0 in
  both themes: any tell in either theme fails the release. It does not replace this document's strict gate. Page-local sweeps:
  `tools/sweep-journal-register.py` (R1–R18, the journal family) and `tools/sweep-page-register.py` (P1–P7, any
  named page, by value not by token); both are idempotent and `--check`able.
  Exemptions are narrow and each is proven against the unfixed tree (`tools/test-slop-precision.mjs` serves its own fixture):
  a rail or pill is exempt only when the element itself carries a state class (`ok|warn|fault|alarm|trip|run|stop|
  state-*`), so a cockpit rail must name its state in a class set by the code that sets the state (v3.30.3); a circle
  (|w−h| ≤ 2 px and radius ≥ half the side, e.g. an ISA pump symbol) is not a pill, while a 30×30 box at r12 and a
  99 px capsule still count; a box-shadow whose every layer has blur 0, spread 0 and |x|,|y| ≤ 1 px is a drawn
  hairline (a sticky table column keeps its rule this way), not a shadow (v3.30.4).
  One owner-shape exemption (R079, v3.32.0): the owner asked for the homepage nav as one link capsule and for pill
  Contact/Correspondence buttons, with a reference shot (2026-11-07). An element that carries `data-rz-owner-shape`
  itself is not counted as `pill` or `round` — on `index.html` only; the same attribute on any other page still counts
  (`tools/test-slop-precision.mjs` proves both). The attribute is not a general escape hatch: a new use needs an owner
  request in `OWNER_REQUESTS.md` and its own line here. Hover movement on those pills is still a `lift`.
  One owner-gradient exemption (K34, v3.35.6): the owner asked for gradients on the Cx page ("Mainkan gradien. Yg
  sangat cantik", 2026-11-09). A surface that carries `data-rz-owner-gradient` itself is not counted as `grad` — on
  `cx-calculator.html` only; the same attribute elsewhere still counts and gradient TEXT (`gtext`) is never exempt
  (`tools/test-slop-precision.mjs` proves all three; `tools/test-tool-register.mjs` T3/T12 apply the same rule and never
  exempt a button, tab or logo). The gradients are light, not paint: a blue halo + amber
  counter-light on the hero and the Full-analysis call, a 1 px blue→amber rim (a pseudo-element) on the working
  panels, a sequential blue ramp on the schedule bars (`css/rz-cx-gradient.css`). **A panel that holds body text
  keeps a flat fill:** a gradient fill makes axe file every node in it as "incomplete", so the contrast gate goes
  blind — found in this release when a planted 1.7:1 line inside `#cxResults` passed; with flat fills it fails.
  Homepage owner-gradient exemption (R105, v3.35.7; owner "Mainkan gradien. Yg sangat cantik", 2026-11-09, sent to the
  homepage session, building on R101–R104 blue-as-light): on `/` and `/index.html` ONLY an empty, `aria-hidden` light
  layer carrying `data-rz-owner-gradient` (`.dp-light`) is exempt; the attribute on a box with content still counts, a
  plain gradient box still counts, gradient text never (exact path list `OWNER_GRADIENT_PATHS` in
  `tools/audit-slop-render.mjs`; `tools/test-slop-precision.mjs` proves all three on an index fixture). The light layer
  must be a real element, not a `::before`: axe files every text under an ancestor pseudo-element larger than a quarter
  of the text box as "incomplete" (`pseudoContent`), never as a failure — v3.35.5's section `::before` halo left the
  results, cases and contact text unmeasured (0/6 planted lines caught; 6/6 after; `tools/test-index-depth.mjs` D15).
  Homepage card-bottom glow (R107, v3.35.8; owner 2026-11-10 "gradien yg di versi awal yg gradien bawah jangn
  dihilangkan", answer "Glow bawah kartu lama"): result panel, case cards, contact panels and employer card faces carry a
  light rising from the bottom edge as an INSET `box-shadow` (blue, indigo, the orange accent on the third case card and
  the current employer); hover strengthens the light and never moves the card. Never as `::before/::after` or a gradient
  fill: both make axe file the text as incomplete. The v1.4.0 hero aurora (`.hero::before/::after`, a blurred
  `var(--card-bg)` fill) is removed for the same reason — it hid every employer card from the contrast gate (G3).
  Where a gradient fill does carry text, `tools/test-cx-gradient.mjs` measures every run against the worst
  background pixel under it (1440/390, both themes; red with the muted tier put back). 3D canvas unchanged (K16).
- **A gradient hides a contrast failure (v3.27.0):** axe cannot measure text over a gradient and files it
  as "incomplete", so the gate stays green. Flattening the glossary hero (a slop fix) exposed light-theme
  navbar links at 2.27:1. When a gradient or image background becomes a flat colour, run
  `node tools/audit-a11y.mjs --strict` on both themes before the full gate.
- Rails, resting shadows and decorative radii now participate in strict scanning across the declared
  source scope. The tool prints that scope and provides `--json` inventory and findings. It must never
  print “safe to push” from a static design scan.
- Respect functional boundaries: alarm-state rails, process geometry, circles, images, focus states,
  real controls, printed paper and the approved aurora are not disposable decoration. Any exemption
  needs a regression fixture and an identifiable reason, not a broad keyword that hides other rules.
- A source scan is not rendered evidence. Inline/runtime styles, generated assets, sub-apps, keyboard
  journeys, both themes and mobile/desktop states require separate checks. Palette coherence, generic
  grids, hype, invented experience and editorial quality also need human review; do not label an
  unimplemented heuristic an executable monitor.
- `tools/audit-site-render.mjs` records every tracked HTML path and requested theme/viewport row.
  `FILTERED`, `PENDING`, `UNVERIFIED`, unavailable resources and blocked authentication are not passes.
  A superseded probe report must not drive product changes after a false-positive detector is fixed.
- Editorial paragraphs are immediately readable. Suppress decorative heading numbering and drop caps;
  use readable ink, restrained surfaces, consistent container gutters and compact mobile contents.
- Surface classification samples actual browser colors, including modern color spaces and opaque dark
  gradient ancestors. Theme changes must reclassify without sampling an in-flight background transition.
  Preserve nested instrument surfaces rather than flattening every class named `card`.
- New safeguards: `tools/test-audit-vibecode.mjs`, `tools/test-editorial-reading.mjs`, and
  `tools/test-site-render-audit.mjs`. Browser fixtures are separately enabled by
  `RZ_RENDER_BROWSER_TEST=1 node --test tools/test-site-render-browser.mjs`.
- Review and measurement do not establish that the entire site is bug-free. Keep open findings in the
  task handoff until reproduced, repaired and re-tested. Do not publish while verification is incomplete.

## A. HARD-BANNED — never ship (audit-vibecode --strict fails on these)
| # | Sign | RZ rule / correct alternative |
|---|---|---|
| 1 | **Inter / Geist / Space Grotesk as PRIMARY font** | Base UI font = **`'IBM Plex Sans'`**; display = Fraunces; mono = JetBrains Mono. Inter/Geist/Space-Grotesk may NOT be the first family in any `font-family` stack. |
| 2 | Dot-grid pattern on `.hero-background` / any bg | Flat graphite surface. (The "soft radial washes" once offered here were withdrawn with the aurora, §A33.) |
| 3 | Anthropic-purple `#8B5CF6` as a pill/accent | Mint `#7DDDB4`; residual semantic uses must move to a named token, never the raw pill color. **Named tokens that exist for this (v1.134.21):** `--rz-restricted` (root-gated links; `#7A4800` light / `#FFAA00` dark) and `--oe-violet` (the violet slot of the eight-hue `.oe-*` categorical family; `#5B34C4` / `#C3B0FA`). Categorical uses elsewhere take the same re-chosen ramp `#C3B0FA` / `#7B4FE0`; brand surfaces take mint (`#A8ECCF` dark, `#146B4A` light — `#4FBF92` is 2.3:1 on white and must not be used as text). |
| 4 | Sparkle icons ✨ / wand / `fa-magic` as UI | Instrument icons (thin-line), never "AI sparkle". |
| 5 | Emojis as application icons/controls or in headings | Drawn/SVG or professional icon; text stays emoji-free. |
| 6 | Glassmorphism / liquid-glass (`backdrop-filter: blur` as decoration) | Opaque instrument surfaces + 1px hairline. |
| 7 | Radial "orbs" — decorative glowing circles in bg | (see RZ-SIGNATURE for the ALLOWED aurora hero; standalone orbs are banned) |
| 8 | Harsh / high-contrast gradients | Muted multi-stop washes only. |
| 9 | Rainbow coloring on text/accents | Single semantic hue per element. |
| 10 | Colored left-stripe callouts — **including the 2px "semantic rail" this row used to recommend** (owner 2026-10-17: "Itu banyak sekali ai design slop") | A graphite panel with ONE 1px hairline; the callout's title may carry the accent, the frame never does. Enforced on the rendered page by `test-journal.mjs` J5f and repaired by `registerSurfaces()`. |
| 11 | Drop-shadows as the primary card affordance | Hairline borders; shadows only subtle + purposeful. |
| 12 | Soft/large corner radius everywhere (pill-ish) | Restrained radii per the instrument scale. |
| 13 | Purple-and-black scheme | The register: graphite + ONE accent (signal amber); fault red only for a real fault state. Instrument cyan and oscilloscope green survive only inside cockpit instrument registers as STATE colours. |
| 14 | Neon colors | Muted instrument palette. |
| 15 | Basic/default pastel palette | The considered RZ palette only. |
| 16 | Bento grids as generic filler | Grid only when the content is genuinely a dashboard. |
| 17 | Terminal-window mock component (decorative) | Real output or a real embed, never a fake terminal. |
| 18 | Fake testimonials | None — the site is a personal + engineering site, no invented quotes. |
| 19 | "It's not X, it's Y" copy formula | Write plainly; no slop formula. |
| 20 | Sparkle/checkmark ✓ decorative bullet lists as the hero device | Real content; ✓ only in genuine feature/spec tables. |
| 21 | Lucide icon library as the dominant icon set | Font Awesome / the site's icon idiom already in use. |
| 22 | Pure white `#FFFFFF` full-page background | Off-white / token background; never raw `#fff` on `body`. |
| 23 | Animated arrows / bouncing CTAs | The Pixel-Rise scroll cue (subtle chevron) only. |
| 24 | Excessive hover animations | Restrained, purposeful transitions. |
| 25 | 3 feature cards in a row as the default hero | Layout follows content, not the 3-card template. |
| 26 | Exactly 3 pricing tiers template | N/A (no generic pricing table); if pricing appears it follows real plans. |
| 27 | **Gradient text** (`background-clip: text` over a gradient) | One colour per heading; a muted second clause is the only emphasis. Owner, 2026-10-15, on the hub H1. |
| 28 | **Glass by token** — `--glass-*` custom properties or `backdrop-filter` on a decorative block | Rule 6 by another name. Opaque panel + hairline. |
| 29 | **Stat-tile strip** — three or more sibling tiles with a big mono number each, outside a cockpit | One mono metabar line, or nothing. Rejected v3.11.15, again on the hub 2026-10-15. |
| 30 | **Hover lift** — `:hover { transform: translateY(-N) }` with N ≥ 2px on a decorative block, whether or not the transition is in the same rule | Border-colour or background change only. |
| 31 | **Keyword marquee / ticker** on any page | Carries no information (Occam, §D18). Removed from index v1.18.15; banned everywhere 2026-10-15. |
| 32 | **Neon green** `#00FF88` as an accent, flow colour, tag colour or status dot | Owner, 2026-10-15: *"masih ada hijau neon, itu ai design slop juga."* The hub register carries ONE accent (signal amber); state is amber or neutral. |
| 34 | **Serif display headline + mono-uppercase chrome everywhere** (Fraunces hero, tracked mono nav, buttons and captions) | Owner, 2026-10-15: *"font style itu juga sepertinya ai design slop"*. Hub register: headings are the body face (IBM Plex Sans 600, −.02em), nav and buttons sentence-case sans; mono is reserved for numbers, eyebrows, figure labels and tags. |
| 33 | **Aurora / blurred radial mesh** behind a hero, and the **blue-navy cast** of `#0a0e1a` | Owner, 2026-10-15: *"warna backgroundnya masih ai design slop"*. Hub register: neutral graphite `#0b0c0e` / `#121316` / `#191b1f`, no mesh. §B's aurora entry is WITHDRAWN for new work; index.html keeps it only until its own revamp lands. |
| 35 | **Chrome text over the drawing** — a cockpit that opens with a SIM banner, an explainer sentence, a ticker repeating the values drawn on the mimic, basis cards, a second legend, developer prose (`conv-engine.js …`, "x = …") and an empty framed toolbar before the drawing | Owner, 2026-11-21 (R182): *"tulisan2 yg over yg mana tidak berguna dan saya bisa lihat di mimic ui nya … Nggak perlu di tampilkan … dibuat hirarki yg di hide/expand"*. The drawing is the page: one state row (data mode + alarm state) and **Details ▾**, everything else one tap down (`SITE_CHROME_STANDARD.md` §9a, `HMI_DRAWING_STANDARD.md` §4e). Gate `tools/test-cockpit-quiet.mjs` (≤ 220 / 300 px, ≤ 25 words, 0 repeats, 0 dev prose, 0 empty boxes). |

## B. RZ SIGNATURE — deliberate design, PROTECTED (do NOT strip as "slop")
An over-eager de-slop pass must not remove these; they are the site's identity, not vibecode:
- ~~Aurora-mesh hero~~ — **withdrawn by the owner 2026-10-15 (§A33)**; listed here only so an old reader knows it was once protected. Multi-stop radial gradients drifting on 22s/28s loops (mint+gold+violet+blue+
  pink), CSS-only, honours reduced-motion. This is a canonical pattern (UI_FEATURES_STANDARD), NOT an
  "orb". Keep it.
- **Thin-line instrument hairlines** (0.6–1.4px tier-graded), oscilloscope tokens, editorial article
  register (`data-rz-register="editorial"`), IBM Plex Sans (headings AND body) + a mono face for numbers only.
  (Fraunces was withdrawn 2026-10-15, §A34; the oscilloscope tokens are state colours inside cockpits, never chrome.)
- **Semantic category colors** (e.g. a policy/legal icon) via named tokens.
- **Homepage 60/30/10 palette (owner K33 / R099 → R101, 2026-11-09).** ON `index.html` ONLY. The owner's reference
  (Midnight Black / Electric Blue / Sunset Orange, the "echo" page) never paints blue as a flat band, and the v3.35.0–3
  full-width `#2456E6` bands were rejected ("aneh birunya kyk nggk nyambung dg theme"; "contoh2 kn sdah saya kasih").
  So: graphite `#0B0C0E` (dark) / white (light) is the 60 and every section sits on it; blue is the 30 as LIGHT — a
  radial halo layer behind the results, case-study and contact panels, a blue rim on each panel's top edge, the data bars
  and one word of a title (`.dp-hl`); orange is the 10 (`#FF7A1A` dark, `#C2410C` light: the headline figure, its bar, the
  case figures, the flat CTA; a resting shadow on the CTA is a §A11 tell and the slop scan fails it). This is the one place a glow is allowed: a light source behind a panel,
  in the brand blue, never a coloured blob, aurora or neon edge (§A33 navy cast and the aurora ban stand everywhere else).
  It supersedes the one-amber rule (§A32) for the homepage; every other page keeps graphite + amber. Gate:
  `tools/test-index-depth.mjs` D1–D14 (since v3.50.0 D3/D7/D12/D16 hold the R119 page field: ink figures, blue only as light and bars, no section ground; D7 blue is light, not a band; D8 no old amber; D10 AA everywhere; D12 rhythm with
  About on the base and FAQ on a real tier; D13 only the blue family (hue 218–232°) and the accent inside those sections;
  D14 the entrance choreography).
- **Skeleton loaders** where real async loads occur (their PRESENCE is good — their ABSENCE is a tell).

### B-2026-11-19 — owner exception: the ONE primary CTA of the cockpit bar

Owner, 2026-11-18: "This button combo is looking a bit flat. We don't need the login button (or the like) to have an outline … the main CTA needs to have some more lift … add some indent shadow. On hover, give it a subtle glow with a conic gradient stroke … creating a bloom glow around it that's rotating … swap the text … to something that feels like a win … pastikan semua page di BMS button location sama posisi"; and "on hovering, change the text to something that feels like a win, and animate the send icon in a loop transition where the plane flies away and repeats".
Scope: exactly one element per page — the primary CTA in the cockpit bar (`.cv-bar .cv-cta`, `css/conv-shell.css`).
Allowed there and nowhere else: filled signal amber, an outer lift (y 1–2 px) plus inset top highlight and inset
bottom shade; on hover / focus a rotating conic-gradient ring as a pseudo-element outside the box with a blurred copy
as bloom (opacity ≤ 0.55, blur ≤ 12 px); a label swap to a win line; a paper-plane icon loop clipped to its box. The
button width is fixed to the wider label (nothing shifts). Every other rule of this standard still applies to every
other element, the bar included (Login bare, secondary buttons one hairline, no glow anywhere else).

### B-2026-11-20 — owner exception: the floating, translucent site bar and its mega menu

Owner, 2026-11-18: "Make it a floating navbar, rounded corner container, eight pixel padding. Give it a translucent
effect with background blur so that as content scrolls behind it, it starts to blur out, but we can still see and
read the content … elevate this with a mega menu, flush to the width of the entire nav itself … make the fourth column
a visual supporter for any highlighted menu item."
Scope: exactly the site bar (`.navbar[data-rz-bar]`, and `index.html`'s `.navbar[data-rz-float]`) and its one mega
panel (`css/rz-nav-float.css`, `js/rz-mega-menu.js`). Site kind only; an app page (the BMS cockpits) never gets it.
Allowed there and nowhere else: a 12 px radius, a soft two-layer shadow, a translucent fill (alpha 0.82) with
`backdrop-filter: blur(12–16 px)`. It is the ONE painted backdrop-filter on a page (§A blur and glass bans stand for
every other element). Labels hold 4.5:1 against the bar composited over white AND over the darkest page ink. Gate:
`tools/test-nav-float.mjs` F1–F10.
Other gates exempt exactly these elements and nothing inside them: `tools/test-tool-register.mjs` T3/T15 skip the
bar's and the panel's own backdrop-filter and shadow, and T18 does not read the menu's word links (`.rz-mm-top`) as
logo tiles (v3.146.2; before that the gate was red on every refit calculator). A blur or shadow on any other element
stays red (proven with a planted footer).

## C. REQUIRED (present = good; absence is itself a vibecode tell)
- **Terms of Service** (`terms.html`) and **Privacy Policy** (`privacy.html`) — must exist + be linked.
- **Real product demos** — live calculators / virtual labs / cockpits (not screenshots of a fake app).
- **Skeleton loaders** on genuinely async surfaces.

## D. UX LAWS — required BEHAVIOUR (owner mandate, 2026-09-08)

§A says what the site must never **look** like. This section says how it must **behave**. Every new or
changed surface is reviewed against these 19 laws (the owner's list named Postel twice; deduped).

| # | Law | Principle | RZ application |
|---|---|---|---|
| 1 | **Hick's** | More choices → slower decision | Cap what is visible at once. Cockpit tab bars stay within one row; calculators keep advanced parameters behind a disclosure instead of showing every field on load. |
| 2 | **Fitts's** | Big + near targets are faster to hit | Primary actions get real size and reach. Touch targets ≥44px (already gate-backed, `audit-mobile-responsive.py`). A primary action is never an icon-only 20px hit box. |
| 3 | **Jakob's** | Users expect your site to work like the others they use | Use the familiar pattern for a familiar job — Ctrl/Cmd+K palette, standard nav, breadcrumb, back-link. Never invent a novel control for a standard task. |
| 4 | **Proximity** | Things placed near each other read as one group | A KPI, its unit and its basis chip sit as one block. Separate groups with space first, borders second. |
| 5 | **Miller's** | ~7±2 items held in short-term memory | Chunk. Long spec tables get sub-headers; cockpit KPI rows group by system, not one flat wall. |
| 6 | **Doherty threshold** | Under ~400 ms feels instant | Anything slower shows a skeleton loader (§C), never a blank panel. Their ABSENCE is itself a tell. |
| 7 | **Von Restorff** | The one that differs is the one remembered | Exactly ONE primary accent per view. Distinction comes from the semantic token and hierarchy — never from neon (§A14) or rainbow (§A9). |
| 8 | **Minimize target distance** | Shorten travel between sequential actions | Controls used in sequence sit adjacent. A confirm sits next to the thing it confirms, not across the viewport. |
| 9 | **Serial position** | First and last items are remembered best | The first and last nav slots are reserved for the highest-value destinations; the same for list ordering. |
| 10 | **Peak-end** | An experience is judged by its peak and its ending | A calculator ends on a clear result + export, never on a dead state or a spinner. Fix the ending before polishing the middle. |
| 11 | **Zeigarnik** | Unfinished tasks stay on the mind | Multi-step flows show where the user is and what remains (step indicator / progress), so an interruption is recoverable. |
| 12 | **Pragnanz** | The eye resolves to the simplest orderly form | Consistent gutters, aligned grids, restrained radii (§A12). Visual noise is cognitive cost. |
| 13 | **Similarity** | Same appearance implies same function | One button family, one KPI treatment, site-wide. If two things look alike they must behave alike — and the reverse. |
| 14 | **Uniform connectedness** | Visually connected elements read as related | Group with a panel + 1px hairline (§A10/§A11) — never with a decorative wash or a coloured stripe. |
| 15 | **Tesler's** | Irreducible complexity must live somewhere | It lives in the system, not the user. The engine computes; a reader never hand-derives a number to use the page. |
| 16 | **Postel's** | Liberal in what you accept, conservative in what you emit | Calculator inputs tolerate messy formats; every output carries its unit and its basis. |
| 17 | **Parkinson's** | Work expands to fill the time allowed | Do not pad a flow with optional steps. Default to the shortest path that is still correct. |
| 18 | **Occam's razor** | The simplest adequate solution wins | If an element carries no information, delete it. This is the same instinct §A enforces visually. |
| 19 | **Pareto (80/20)** | ~80% of the effect comes from ~20% of causes | The most-used cockpits and calculators get the polish budget first. |

### Honest enforcement status
Consistent with the audit contract above: **do not label an unimplemented heuristic an executable monitor.**

- **Gate-backed today (each verified 2026-09-09, not assumed):** **#6** Doherty — `audit-ux-laws.mjs`
  (wired into `ship-gate.sh`) fails any page that performs a non-beacon async data load without a
  loading affordance, resolving shared-module loads to the CONSUMER page. Scope caveat: it gates the
  PRESENCE of the affordance, **not** the 400 ms threshold itself — that still needs a real render.
  Proven RED→GREEN by `tools/test-audit-ux-laws.mjs` (5 cases incl. a beacon false-positive guard);
  **#2** touch targets —
  `audit-mobile-responsive.py --strict` asserts `min-height: 44px` on `button|a.btn|[role="button"]`;
  **#12** radii — rule `large-radius`; **#14** rails and resting shadows — rules `colored-left-stripe`
  and `shadow-sole-affordance` (all three registered in `DECORATIVE_RULES`, `tools/audit-vibecode.mjs`).
  **#14 on cards, from the render (v3.12.3):** `tools/test-flatten-ratchet.mjs` counts every
  `-card` whose left border differs from its other borders AND carries visible alpha and real
  chroma — the 2px, inline-style and light-theme-only stripes the static rule (>= 3px in CSS text)
  cannot see. Ratcheted at 0 after removing 105. A coloured stripe is not an acceptable way to put
  STATE on a card either: the stat-tile component carries state as a 7px status dot, mapped by
  exact class token, never by substring.
- **Human design review only:** #1, #3, #4, #5, #7, #8, #9, #10, #11, #13, #15, #16, #17, #18, #19.
  These are review criteria for any visual/IA change — not something the static scan can decide. Claiming
  otherwise would be exactly the false-assurance this document warns against.
- **Gap CLOSED 2026-09-09.** An earlier revision of this section recorded #6 as unenforced — correctly
  at the time: nothing checked skeleton presence, and the only `skeleton` strings in the tool tree were
  `probe-finance-terminal.mjs` (which REJECTS a stuck skeleton — the opposite check, unwired) and an
  unrelated staffing phenotype in `test-rz-engine.mjs`. A sweep then found the SITE already complied
  (0 pages async-without-affordance; `js/pln-energy-dashboard.js` is the one async module and all three
  of its consumer pages carry one), so the gap was the missing gate, not missing skeletons. That gate
  now exists.
- **The violet family, finished** (v3.6.0, 2026-09-10). §A bans the Anthropic-default purple, and
  the ban had been applied to `#8b5cf6` only. Its neighbours were still live: **303 occurrences of
  `#6d28d9` / `#7c3aed` across 62 files.** This was not a design decision to make — it was a sweep
  someone had already started and not finished, and the tree said so: of twenty `--accent-purple`
  definitions, **fourteen were already `#64748b`**, and of the `terms.html` link colours 35 pages
  used the slate against 9 that used the violet. So the majority WAS the answer; the violets were
  stragglers. All 300 page-level occurrences now carry `#64748b`, and the two compare pages whose
  `--cmp-b` was violet take `#0e7490`, which `compare-fm200-vs-novec.html` already used for the same
  series.
  - **Ten dead patches went with them.** Rules of the shape
    `[data-theme="dark"] [style*="color: #6d28d9"] { color:#a5b4fc !important }` existed only to
    rescue the violet in dark mode. A blanket find-and-replace turns such a rule into a rule that
    repaints EVERY slate inline colour periwinkle — worse than what it replaced. When a colour
    sweep touches a value, look for the patches keyed on that value in the same pass.
  - **Left for the owner:** `css/rz-finance-suite.css` still carries `--fs-acc:#6d28d9` /
    `--fs-acc2:#7c3aed`. That file re-skins five app surfaces at once, and the value has a written
    AA rationale behind it. Replacing a design-system accent is a decision, not a straggler.
    **Closed in v3.6.1** — see below; the rationale turned out to be arithmetically wrong.

- **A colour is not a string** (v3.6.1, 2026-09-11). The v3.6.0 sweep above was still the same
  mistake it was fixing, one rung up: it chased the hexes it had a list of. The list was never the
  problem. **1,238 literals across the tree were in the banned hue band** after v3.6.0 shipped —
  `#a855f7`, `#4f46e5`, `#6366f1`, `#c4b5fd`, `#C3B0FA`, `#a5b4fc`, `#7B4FE0`, `#5b21b6`, `#4c1d95`,
  `#581c87`, `#e9d5ff`, `#f5f3ff`, every one of their `rgb()`/`rgba()` forms, and a token named
  `--prep-green` holding violet-800. A grep for `#8b5cf6` sees none of them.

  `tools/test-purple-family.mjs` reads the **hue**. Any literal landing in [238°, 310°] with enough
  saturation to be seen and enough lightness not to read as near-black is a finding, in `.html`,
  `.css` and `.js` alike. Indigo-600 is inside the band on purpose: 243° is where the family hides
  when someone says they have moved away from purple.

  Four exemptions, each naming meaning that a different hue would destroy — **ISA-18.2 / EEMUA 191
  alarm states** (shelved / suppressed / out-of-service / trouble live in the magenta-violet band by
  standard, so an operator cannot confuse them with an active alarm), **the aurora mesh** (named in
  CLAUDE.md as mint + gold + violet + blue + pink), **literal spectra** (a rainbow without its violet
  end is wrong about physics), and **published perceptually-uniform colormaps** (viridis starts at
  `#440154`; you may decline to use it, you may not edit its first stop).

  Three things the sweep taught that the hex lists never could:
  1. **A categorical palette stays distinguishable first and on-brand second.** Mapping every purple
     onto the cyan family gave `rz-engine.js` a six-colour palette with three cyans in it. Where a
     chart genuinely needs an eighth hue, it takes a real eighth hue (`#be185d`, 333°), not a fourth
     shade of the site accent. Where the extra colour was never carrying data — a sixth donut slice
     — it takes slate and stops pretending.
  2. **A hue can be information.** Pump drive in the LTC lab was five shades of violet against a
     teal liquid loop, which said "unrelated domain". It is a BRANCH of that loop, so it is now five
     lightness steps of the same teal: same family, different member.
  3. **The AA rationale was wrong.** The finance-suite comment said white on `#64748b` is "~3.9:1
     (fails AA)" and used that to mandate violet-700. Measured, it is **4.76:1**. The pinning was
     right for a different reason (no margin under semibold .82rem type) and cyan-800 gives 7.3:1,
     so the violet was carrying an argument that did not hold. A number in a comment is a claim;
     re-measure it before it justifies a colour.

- **The chip idiom, and an over-correction of mine reversed** (v3.6.0, 2026-09-10). Owner, on
  `article-27.html` in LIGHT mode: *"masih banyak ai design slop lihat itu kotak highlight biru,
  orange dll"*. They were right, and the rule above cut the wrong way here: when calibrating
  `editorial-translucent-wash` I exempted every `pill|badge` as "a different idiom", and that
  exemption is what let **default framework swatches** ride — `#dcfce7 #dbeafe #f0fdf4 #ecfdf5
  #fff7ed #fef3c7 #86efac #6ee7b7 #fdba74 #fcd34d`, one hue per category, filled. Fifty files
  carried them. **Narrowing a rule is only safe when the thing you exempt is defined by what it IS,
  not by what it is called.** "Badge" is a name; "filled with a utility-palette swatch" is a fact,
  and `framework-swatch` now gates on the fact.

  It survived because the sanctioned replacement — flat tint + 1px hairline + 2px rail — lived only
  in `css/rz-article-dark.css`, which needs `[data-theme="dark"][data-rz-register="editorial"]`.
  The complaint came from light mode, where the fix could never reach. **A standard that only
  applies in one theme is not a standard.**

  THE CHIP CONTRACT, now in `styles.css` §INSTRUMENT CHIPS: a category chip's job is IDENTITY, a
  duration or cost chip's job is MAGNITUDE. Drawing both as the same coloured pill tells the reader
  identity twice and magnitude never, and puts the message on hue — which fails in greyscale, in
  print, and for a colour-blind reader. So:
  - **identity → rail tag**: no fill, a 2px accent rail, mono uppercase, radius ≤2px;
  - **magnitude → scale tag**: hairline box, mono value, and a four-dot scale where the filled
    count IS the level. Verified by screenshotting the page under `grayscale(1)`: `IMMEDIATE ●○○○`
    through `3–10 YR ●●●●` all still read with the colour taken away.
  - the dots are drawn with a **blur-free `box-shadow`**, which is geometry, not elevation — the
    `shadow-sole-affordance` rule now says so rather than reporting a drawing as a decoration.
  - a control's ACTIVE state may still be filled (`.cat-pill`): a selected filter is an affordance,
    not a category sticker.
- **A rule that over-reports is NOT the safe direction** (v2.19.0, 2026-09-10). The render audit's
  `editorial-translucent-wash` matched any surface whose class contained `card|callout|…|pill|badge`
  and whose background alpha sat in .02–.5. That caught two things §A does not ban: the site's OWN
  replacement pattern — a flat tint **plus a 1px hairline**, which is what `.quote-callout` renders
  under `css/rz-article-dark.css` and what rejected-pattern #7 prescribes — and tinted instrument
  chips, which carry no card/panel/block token at all and were **1,332 of the 1,988 findings**. The
  rule now requires a card/panel/block/callout surface with **no** hairline. Same session, five
  `text-overflow` exemptions (closed `<details>`, marquee queues, authored ellipsis / line-clamp,
  off-canvas + 1×1 live regions, scroll-capable boxes) removed roughly half the remaining noise.
  **Every one was re-checked against the UNFIXED page** — the new probe still reports all 284
  findings on `git show HEAD:datahall.html`. An exemption that also silences the RED baseline is
  laundering, not calibration; that check is the price of narrowing any rule in this document.
- **A colour gate must read the GENERATOR, not only what a browser loads** (v3.10.8, 2026-09-20).
  The hue gate above scanned `*.html`, `*.css` and `*.js` — the three extensions a browser fetches.
  Four violets were never written in any of them. They were written by **Python generators that
  print the page**, and they had survived every hand sweep the site has run:

  | generator | what it painted | what the swept page beside it already said |
  |---|---|---|
  | `tools/build-changelog-html.py` | MAJOR filter chip `rgba(139,92,246)` / `#a78bfa`, a commit-link code chip in the same violet, nav links `#4f46e5` and `#7c3aed` | its own `TIER_COLOR` table says the MAJOR tier is amber; `index.html` and `articles.html` have carried `#64748b` on both nav links since the nav sweep |
  | `tools/generate-city-pages.py` | the same two nav links, two disclaimer rules | — |
  | `Apps/second brain/rebuild-codebase-graph.py` | root-gate login button and nav link at `#8b5cf6` | the shipped page beside it reads `#0e7490` |
  | `tools/build-og-images.py` | three social cards keyed to `#8b5cf6` | — |

  **`changelog.html` is a live page, and it kept its violet for the whole life of the gate —
  because the gate's SKIP_FILE list skips it for being generated.** Skipping an output is only
  honest if the gate reads the thing that writes it. Otherwise "generated" is a hiding place, and
  every hand sweep is undone by the next `--apply`.

  THE RULE, for this gate and every design gate after it:
  1. **Scan the generators.** Any file that emits markup or CSS is in scope, whatever its
     extension. `test-purple-family.mjs` now includes `*.py`.
  2. **Comment syntax is per-language.** The gate strips `//` comments so its own prose may name
     what it bans; it now strips Python `#` comments the same way. The test is the space: a `#`
     opening a comment is followed by whitespace, a `#` opening a colour literal by a hex digit
     inside quotes.
  3. **A generator is a page that has not rendered yet.** When a page is swept by hand, its
     generator is swept in the same commit, or the sweep has a half-life of one rebuild.
  4. **Source scanning cannot see pixels — so check FRESHNESS, not hue** (closed v3.10.11,
     `tools/test-og-card-freshness.py`). No text gate can read an image a generator paints. The
     obvious answer, scanning the rendered cards for the banned hue band, was tried and MEASURED,
     and it does not work: a pre-fix `pue-calculator.webp` whose only violet was a 4px accent rule
     carries **943 band pixels of 756,000**, while a clean `FF-1.webp` carrying a hero photograph
     carries **851**. WebP at quality 80 smears a flat 4px rule into ~750 distinct near-colours, so
     neither the total nor the longest same-colour run separates an accent from a photograph. Any
     threshold there either misses the accent or condemns the photo.

     The invariant that DOES hold is the one `audit-min-twins.mjs` already enforces for minified
     twins: **a derived artefact that no longer matches its source is stale.** Every card is
     re-rendered in memory through `build_og_image()`, re-encoded at the quality the builder would
     use, and compared per-pixel. On a clean tree 135 of 139 cards measure exactly 0.000 and a
     repeat render measures 0.000, so the 1.0-of-255 tolerance is toolchain insurance, not noise
     absorption. The pre-v3.10.8 violet card measures 33.6. Its first run found four genuinely
     stale hero cards nobody had noticed.

     **The general rule: when a generated artefact cannot be inspected for the property you care
     about, assert that it is a current rendering of the thing you CAN inspect.**

     That rule is not about colour, so it is applied to every generated artefact, not only the
     images (`tools/test-generator-freshness.py`, v3.10.14): sitemap, `llms.txt`, `llms-full.txt`,
     `search-sections.json`, `rz-explain-db.js` + `search-terms.json`, and the Search Console
     indexing list. It was written because the last of those had drifted **four months** in plain
     sight — generated 2026-05-14, listing 102 URLs where the sitemap publishes 180, still naming
     "GB200 NVL72 Live Operations", a title retired in v2.0.0. Three of those builders already had
     a `--check` mode; it was wired into no gate, and two more had no check mode at all. **A check
     nothing runs is a comment.**

     One design note that decides whether such a gate survives: the indexing list carries a
     generation DATE in its header, so a byte compare would report drift every single day and be
     switched off within a week. Its check compares the URL rows and their titles and ignores the
     header. **A check that cries wolf is a check that gets disabled** — compare the thing that
     must not drift, not the whole file.

- **Scope coverage is now ASSERTED, not assumed** (`tools/test-audit-coverage.mjs`, wired into
  `ship-gate.sh`). The design gates walk the filesystem with a SKIP list; the sitemap is what the site
  publishes. One added SKIP entry would silently drop a live page out of every design gate. The test
  proves, both directions: every sitemap URL resolves to a file and sits inside BOTH audit scopes
  (180/180 today), and no crawlable page is orphaned from the sitemap unless it is gated, `noindex` or a
  known utility (85 absent today — 75 gated/noindex, 10 utility, 0 unexplained). It also asserts every
  `robots.txt` group carries the identical `Disallow` set: robots groups do NOT inherit, so a rule added
  to one group and forgotten in another leaks that directory to whichever crawler owns the thinner group.

## Enforcement
`tools/audit-vibecode.mjs --strict` — static scan of HTML/CSS for the hard-banned tells with
context-awareness. **Wired into `tools/ship-gate.sh`** (product gate `audit-vibecode --strict`); exit 1
on any hard-banned finding. Detectors + precision rules (all learned from real false-positives during the
2026-08-23 sweep):
- **inter-primary-font** — `font-family: Inter|Geist|Space Grotesk` or a `family=` Google-Fonts link.
  Base font is now **IBM Plex Sans** everywhere (was Inter; datahallAI was Space Grotesk).
- **glass-decoration** — SELECTOR-AWARE: only DECORATIVE surfaces (card/panel/tile/bento/hero/badge/chip/
  widget) count; functional blur on nav/modal/overlay/gate/search/palette/sticky-header is standard UI and
  is NOT flagged. Resolves `backdrop-filter: var(--glass-blur)` indirection to its `blur(...)` definition
  so token-glass can't hide. Flags at ≥3 decorative surfaces. Fix = drop blur + opaque `--glass-bg` + keep
  the 1px `--glass-border` hairline (the prescribed "opaque instrument surface").
- **sparkle-emoji** — `✨🪄` (regex carries the `u` flag — WITHOUT it the surrogate pair 🪄 decays and the
  char-class false-matches the `\uD83E` high-surrogate shared by 🧪🧠🧬) or `fa-magic`/`fa-wand-magic`/`fa-sparkles`.
- **emoji-ui-icon** — decorative PICTOGRAPH emoji as UI icons/headings/badges → use a Font Awesome /
  thin-line icon. WHITELIST (kept, functional/data — not slop): 🔒🔓 lock (gated-feature affordance),
  ⚠ warn, ⚡ energy, ★☆⭐ rating, ✓✔✗✘✅❌ status, 🌐 global + regional-indicator FLAGS (country data),
  ⚑ flag marker, arrows (typographic). `u` flag mandatory. NB: `<i>` icons do NOT render inside
  `<option>` — strip the emoji there rather than swapping. Where a page lacks Font Awesome (e.g. cdu-hub),
  add the cdnjs FA stylesheet (already a site dependency) before swapping.
- **dot-grid-bg**, **anthropic-purple** (`#8b5cf6`), **lucide-icons**, plus REQUIRED terms.html/privacy.html.
- **HTML-entity decoding**: numeric entities (`&#128214;` / `&#x1F4D6;` = 📖) are decoded before scanning
  so an emoji authored as an entity is caught by the same char rules as a literal one. This gap was real —
  the `📖 Technical Manual` pill shipped as `&#128214;` on ~40 pages and a literal-only scan missed every
  one; a headless render (`document.body.innerText`) caught it. Verify emoji work with a real render, not
  just a static grep.
### Detector coverage — stated honestly (v1.135.0)

For most of this standard's life the tool implemented **7 of these 26 rules** while the document
claimed it was wired as `--strict`. It was not wired at all: `ship-gate.sh` ran it as
`node tools/audit-vibecode.mjs; true`, forcing the exit code to 0. Nineteen rules had no detector
and the seven that existed could not fail a build. That is how a card could carry an 8px radius, a
3px rail, a shadow doing the delineation and `transition: all` on the homepage while the gate
reported clean — and it is why the owner kept finding slop the tool had passed.

As of v1.135.2 the gate is **strict**, and coverage is:

| status | rules | count |
|---|---|---|
| **Gating detectors** | 1, 2, 3, 4, 5, 6, 7, 17, 18, 19, 21, 22, 23, 24, 26 | **15** |
| **Monitor + strict on the flagship surfaces** | 10, 11, 12 | 3 |
| Monitor-only — real signal, structural false positives | 8, 9, 14, 15 | 4 |
| Render-hosted (needs computed geometry, not text) | 20, 25 | 2 |
| **Un-gateable judgement calls — declared, not faked** | 13, 16 | 2 |

### §A27–34 detectors (v3.22.1) — strict on the hub family, MONITOR everywhere else

Eight detectors in `tools/audit-vibecode.mjs`, one per row 27–34 (`gradient-text`, `glass-token`,
`stat-strip`, `hover-lift`, `keyword-marquee`, `neon-green`, `aurora-navy`, `serif-display-chrome`).
Proven RED 8/8 on the v3.21.19 `datacenter-solutions.html` and GREEN on the v3.22.0 page; fixtures in
`tools/test-audit-vibecode.mjs` (now in `ship-gate.sh` — it never was, and four of its fixtures had
sat red for months). Scope: GATING on `HUB_STRICT` (the hub page, `css/rz-hub.css`, the hub/home scene
scripts, `index1.html`); MONITORED with a printed count everywhere else. Flip condition: a page goes
strict when its own row reads zero; a rule goes strict site-wide when its monitor row is empty.

Measured 2026-10-16 (monitor rows): aurora-navy 162 files (the site's `#0f172a` dark default IS the
navy cast) · serif-display-chrome 126 (the Fraunces font link on every page) · neon-green 109
(`#00FF88` 74, the instrument register's `#22F5A8`/`#00E07A` status greens among the rest — a cockpit's
NORMAL state colour is a semantic choice the owner decides, not a sweep) · hover-lift 58 · stat-strip
47 · gradient-text 23 · glass-token 11 · keyword-marquee 3. `neon-green` and `aurora-navy` match by
HUE BAND (neon: h 95–170°, s ≥ .9, l .4–.65; navy: h 205–250°, s ≥ .3, l ≤ .14), never by one hex —
banning `#8b5cf6` by string once left 1,238 same-hue literals live.

### Journal family strict + the fact-list rule (v3.23.0, 2026-10-17)

The journal hub (`articles.html`), the three series landings and every page on the editorial register (`article-*`,
`FF-*`, `geopolitics-*`, `css/rz-article-dark.css`, `js/rz-journal-filter.js`) joined strict scope (`JOURNAL_STRICT` in
`tools/audit-vibecode.mjs`). Getting the rows to zero took a sweep TOOL, not hand edits: `tools/sweep-journal-register.py`
rewrote 1,405 declarations on 35 pages by hue band (the same bands the detectors use) and is a no-op on the shipped tree
(`--check`, wired into `test-generator-freshness.py`). The before→after log is `standarization/Audit result/journal-sweep.md`.

Two detector changes, both because the eye found what the regex missed:
- **§A29 stat-strip** now counts tiles named `stat|stats|metric|kpi|evidence|figure|number` + `item|card|tile|box|block|cell`
  (article-26's `.pfas-evidence-card` hero strip had walked through), skips `<script>` bodies (a print/PDF template is a paper
  document, protected above), and skips tiles inside a parent marked `data-rz-fact-list`. That attribute is not an exemption
  by name: the register renders such a parent as ONE FACT PER ROW (mono number, label, sub-text, hairline — the "one mono
  metabar line, or nothing" alternative), and `tools/test-journal.mjs` J5d checks in a browser that the rows really are
  full-width. Content stays; the tile grid does not.
- **§A33 aurora** matches a class or id named `aurora-*`, not the word in prose or a chart title (Oklo Aurora is a reactor).

Rule for the next family: screenshot both themes at 390 + 1440, measure composited layers (CDP LayerTree; the blank-on-scroll
hub had 48, an article 17), inventory with `audit-vibecode --json`, sweep with a reproducible tool, widen the detector to what
the eye found, join strict scope, gate the structure, re-shoot.

### Computed, not source (v3.24.7, 2026-10-17)

The journal family passed every rule above in source — the v3.23.0 sweep, `audit-vibecode --strict`, a computed
check on a handful of hub selectors — while article 29 rendered on navy (styles.css `[data-theme=dark]
.article-content`, tables, inputs, related cards), with a 2px amber rail on every callout, a 4px light-blue bio rail,
a cyan floating contents button and a cyan glow card. The owner saw it in one look. A colour on the screen is the
product of three files (styles.css, the page's own `<style>` and tokens, the register), and no source scan sees the
product. Rules that follow:
- A "no slop" claim is checked on the RENDERED page: every element of every page in the family, both themes
  (`tools/test-journal.mjs` J5f: navy band, left rail ≥2px wider than the top border, saturated box-shadow,
  saturated non-amber fixed chrome; data marks — dots, bars, fills, swatches, ≤24px — are content and exempt).
- Where the sources are many, repair from the computed colour (`registerSurfaces()` in
  `js/rz-article-editorial.js`, inline `!important`, cleared and re-measured on every theme switch) and fix the
  sources over time; the gate measures the result either way.
- Prove the gate red on the previous stylesheet before trusting its green (J5f: 53 of 78 page×theme pairs red on
  v3.24.6), and look at a contact sheet before reporting.

### Monitor + strict scope (v1.135.2) — OBSOLETE, see the note below

> **Re-measured 2026-10-03 (v3.11.12): this carve-out no longer describes the tool, and the backlog
> it was built for is gone.**
>
> - **`STRICT_SCOPE` does not exist in `tools/audit-vibecode.mjs`.** Zero occurrences. Every finding
>   is pushed with `monitor: false`, so all three rules gate everywhere. The `monitored` channel in
>   the reporting code can only ever be reached by `active-owner-hold`.
> - **The baselines below are pre-sweep.** Rule 12 is recorded here at 1058 blocks / 169 files; the
>   tool today reports **zero**. That is not a dead rule — instrumenting the funnel showed 252,319
>   CSS blocks scanned, 56,633 passing the decorative vocabulary and **1,869 reaching the radius
>   test**, with none over its ceiling. The radius slop really was swept.
>
> Leaving a pre-sweep baseline in the standard is how a working gate gets mistaken for an unwired
> one: the UI/UX audit's first reading of "0 findings" was exactly that mistake, and it cost a
> funnel instrumentation to disprove. A baseline in a standard needs the date it was true.
>
> What changed in the tool at v3.11.12, and is now the live behaviour:
> - radius ceilings are **per register** — editorial ≤10px, instrument ≤3px, unscoped ≤8px
> - `FUNC_SEL` is matched against the **final compound**, not the whole selector string, so slop
>   nested under a nav/tab/drawer/form no longer disappears from all three decorative rules
> - a **capsule** is exempt as a shape, with a panel disqualified first (see
>   `standarization/UIUX_AUDIT_LEDGER.md` §Decisions recorded)
>
> Full ledger: `standarization/UIUX_AUDIT_LEDGER.md`.

#### Original text (kept for the record)


Rules 10, 11 and 12 carry a real backlog. Landing them strict site-wide would turn `main` red on
220 files, and the only available response would be to weaken or mute them — which is exactly how
this tool ended up wired as `; true`. So they **report everywhere and fail on `STRICT_SCOPE`**:
`index.html`, `styles.css`, `styles-index.css`. Those are what the owner is looking at, they are
top-three in every category the sweep measured, and a rule that gates somewhere real is a gate.
Each file family joins `STRICT_SCOPE` as it is swept; when a rule reaches zero the monitor set
loses it. Baselines measured on the tree before any edit:

| rule | at v1.135.2 | after the flagship sweep |
|---|---:|---:|
| 10 coloured left-stripe ≥3px | 259 blocks / 95 files | 253 / 93 — flagship clear |
| 11 shadow as the sole affordance | 131 blocks / 93 files | 20 / 13 — see below |
| 12 decorative radius ≥8px | 1058 blocks / 169 files | 1012 / 167 — flagship clear |

**Rule 11 fell from 93 files to 13 by getting more honest, not weaker.** Three exemptions, each
found by reading what it flagged:

1. **State blocks.** `.card:hover { box-shadow: … }` lists only what changes; the border is in the
   base rule. Nine of the rule's first fifteen flagship findings were correctly built cards being
   read one state at a time. The rule is about how a surface is delineated **at rest**.
2. **Circles.** A status dot's glow ring *is* its signal. "Cards are delineated by their border"
   is about cards; `border-radius: 50%` is a shape, not a rounded panel.
3. **Images.** A photograph, logo or avatar has no border to be delineated by. Asking one to grow
   a hairline is asking for a framed picture nobody wanted.

**Rule 23 was narrowed for the same reason.** A first cut matching any `arrow|cta|bounce` selector
flagged `.fp-arrow.active` on `fuel-system.html` — a P&ID flow indicator whose animation *is* the
reading, telling the operator the line is live. Deleting information from a process diagram to
satisfy a marketing-copy rule is not a win. It now matches a resting (never `:hover`) infinite
bounce/float on a call-to-action, and nothing else.

**The extractor had to be rewritten before any of this could run.** The obvious CSS-block regex
`/([^{}]+)\{([^{}]*)\}/g` is catastrophic on this tree: at a nested or unbalanced brace the inner
`[^{}]*\}` fails and the engine backtracks the outer `[^{}]+` one character at a time across the
preceding prose. Measured **10.3 seconds on a single 238 KB article**, and the whole-tree scan never
finished. The linear scanner does the same job in ~2 s across 420 files. It tracks enclosing
at-rules on a **stack** — a first cut kept one running `at` string and never cleared it, so every
block after a `@media print { … }` inherited "print" and was silently exempted. An exemption that
leaks forward is worse than none: it goes quiet exactly where a page has the most rules.

**Three findings that were the tool's fault, not the site's**, all fixed rather than muted: a print
stylesheet a page builds as a JS string legitimately paints white paper (rule 22 now strips
`<script>` before reading `<style>`, and skips any sheet declaring `@page`); the §B aurora-mesh hero
is named `aurora-*` everywhere and is exempt from the orb rule by that exact name; and the orb rule
itself had to stop requiring the card/panel vocabulary, because `.bg-orb` contains none of it.

**Two dead patterns removed while sweeping**, both previously rejected by the owner:
`.floating-side-card*` — 132 lines in `styles-index.css` for markup that lived only on
`articles.html`, which loads `styles.min.css` and therefore **rendered it entirely unstyled**; and
`.gradient-orb*` — the CSS half of cursor-tracking effect #47, whose JS was disabled in v1.135.0.

Rules 13 and 16 will never have a detector. "Purple-and-black *scheme*" is an aggregate palette
judgement, and "bento grid as generic filler" turns on whether the content is genuinely a
dashboard. A detector that guessed at either would report clean on the cases that matter, which is
worse than an honest gap. They are human-review items and this table says so.

**Rules 18 and 19 are shape guards, not truth checks.** No gate can know whether a quotation is
invented; the detector asserts only that the site carries no testimonial-shaped markup at all.
Rule 19 matches the specific slop formula, not every contrastive sentence — a lossy copy rule that
cries wolf gets muted and then protects nothing.

- **Two exemptions the rule needs to be usable** (both found by running it, v1.134.21):
  1. **Protected aurora.** A translucent stop INSIDE a `gradient()` is not a finding — §B
     protects the aurora-mesh hero and its palette legitimately includes a violet. A solid
     `#A78BFA` still fails, gradient or not. Without this the rule flagged the site's own
     signature on every page that loads the shared stylesheets.
  2. **Repairs are not offences.** `[style*="rgb(139, 92, 246)"] { color:… !important }`
     exists to repaint what a chart library injects inline. Naming a colour in a selector is
     not painting with it; flagging it pushes an author to delete the only thing keeping the
     colour off the page. Attribute selectors are stripped before the scan.
- **Documentation exemption**: `<code>`/`<pre>` prose is stripped before scanning (a changelog entry that
  quotes `#8b5cf6` while DESCRIBING its purge is not committing it). `changelog.html` (generated archive
  that quotes historical CSS as before/after illustration) is excluded from scope entirely — the ban is
  enforced on live-design surfaces, not the historical log.

### Rendered scale ratchet — P22 (v3.61.0, 2026-11-14)

The scale tables in `documentation/design.md` are now measured on the RENDER, not grepped from source.
`tools/build-design-scale.mjs` generates `data/design-scale.json` from design.md (spacing grid 4 px with
hairlines ≤ 2 px exempt; font steps 11/13/14/16/20/22/28/32/44/64 at 1440; radii 3 and 10 plus a 4 px
ceiling; tolerance 0.5 px) — a scale edited in design.md and not regenerated fails gate E3.
`tools/audit-editorial-render.mjs` walks every published page and counts computed values off that scale.
It skips what is not authored layout: SVG internals, iframes, icon fonts, hidden or zero-size boxes, `gap`
on a box that is not flex/grid, vertical margin on an inline box; a font is checked only on an element
that owns a text node; it waits for the DOM to settle (element count stable for two 250 ms polls, max 4 s).
The floating site bar itself (`.navbar[data-rz-bar]`, `.navbar[data-rz-float]`, the dated owner exception of
§B, 2026-11-18) is skipped for margin and radius only (v3.86.1). Its controls are still counted.

Enforcement is a RATCHET, not a zero target: `tools/editorial-render-ratchet.json` holds the measured
count for each of 278 pages and a page may only fall. A page that rises fails; `--tighten` lowers the
baseline after a sweep; a NEW published page must be added with `--add-new` (gate E5 fails on a page
missing from the ratchet). Laws E1–E5 in `tools/test-audit-editorial-render.mjs`: a planted fixture
reports exactly its 3 defects (font 17.3 px, column-gap 7 px, one corner radius 11 px), an on-scale
fixture reports 0, and adding one off-scale element to a real page raises it by exactly 1.
One page is compared differently: `changelog.html` is a log that gains an entry every release, so its
ratchet entry carries `"mode": "kinds"` and compares the number of distinct off-scale kinds
(`tag.class prop:value`, no id) instead of the total. A release that repeats a known rule passes; a new
off-scale rule still fails (laws E6–E7, mutation-proven). A baseline must be measured on the tree it
ships on: the first one was taken before the rebase onto v3.57.0 and four pages read low, so they were
re-based with the cause written in the ratchet's `about`.
