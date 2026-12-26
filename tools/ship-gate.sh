#!/usr/bin/env bash
# tools/ship-gate.sh — run the full per-ship gate sequence per CLAUDE.md.
# Authored v1.35.2. Exit 0 = green (safe to push), 1 = a gate failed.
#
# Usage:
#   bash tools/ship-gate.sh                    # standard gates (no probe)
#   bash tools/ship-gate.sh --probe            # also run accuracy probe (file:// mode)
#   bash tools/ship-gate.sh --probe-http       # probe against a running dev server
#   RZ_PROBE_BASE=http://127.0.0.1:8090 bash tools/ship-gate.sh --probe-http
#
# The probe is opt-in here because it requires Node + puppeteer (~30-60 s).
# file:// mode works with no server but is ~25 % slower; --probe-http needs
# a running `python3 -m http.server PORT` first (defaults to 8090).
#
# Owner can wire to a git pre-push hook if desired:
#   echo 'bash tools/ship-gate.sh --probe' > .git/hooks/pre-push
#   chmod +x .git/hooks/pre-push

set -u
fail=0
runs=0

# Sharding: RZ_GATE_SHARD=i/n runs every n-th gate starting at i, so two shards can run at once on two browser lanes
#   rz-lane -l 1 -- env RZ_GATE_SHARD=1/2 bash tools/ship-gate.sh --probe
#   rz-lane -l 2 -- env RZ_GATE_SHARD=2/2 bash tools/ship-gate.sh --probe
# Resume: RZ_GATE_FROM=N skips gates numbered below N (a run killed by its timeout continues where it stopped;
#   the ship evidence is then the first log for gates < N plus this one).
# Gate numbers stay global. Shard 1 also runs the non-gate checks and the probe. A tree ships only when EVERY shard passed.
shard="${RZ_GATE_SHARD:-}"
shard_i=1; shard_n=1
if [ -n "$shard" ]; then
  shard_i="${shard%/*}"; shard_n="${shard#*/}"
  case "$shard_i/$shard_n" in *[!0-9/]*|/*|*/) echo "RZ_GATE_SHARD must be i/n, got '$shard'"; exit 2;; esac
  if [ "$shard_i" -lt 1 ] || [ "$shard_i" -gt "$shard_n" ]; then echo "RZ_GATE_SHARD $shard: i must be 1..n"; exit 2; fi
  echo "shard $shard_i of $shard_n"
fi
skipped=0

gate() {
  local name="$1"; shift
  runs=$((runs+1))
  if [ $(( (runs - 1) % shard_n )) -ne $(( shard_i - 1 )) ]; then skipped=$((skipped+1)); return 0; fi
  if [ -n "${RZ_GATE_FROM:-}" ] && [ "$runs" -lt "$RZ_GATE_FROM" ]; then skipped=$((skipped+1)); return 0; fi   # resume after a killed run; the earlier gates' PASS lives in that run's log
  if [ -n "${RZ_GATE_LIST:-}" ]; then echo "GATE [$runs] $name"; return 0; fi   # list mode: name only, nothing runs
  echo
  echo "── [$runs] $name ──"
  if "$@"; then
    echo "   ✓ PASS"
  else
    echo "   ✗ FAIL"
    fail=$((fail+1))
  fi
}

# 1-4: hard audit gates
gate "audit-script-tags --strict" python3 tools/audit-script-tags.py --strict
gate "audit-js-syntax --strict"   python3 tools/audit-js-syntax.py --strict
gate "audit-published-datasets"    python3 tools/audit-published-datasets.py
gate "audit-version-stamp --strict" python3 tools/audit-version-stamp.py --strict
gate "audit-mobile-responsive --strict" python3 tools/audit-mobile-responsive.py --strict

# 5-6: engine acceptance suites
gate "datahall engine — 57/57 doc-21 examples" node tools/test-datahall-calc.mjs
# The diagram engine measures text before it draws, places labels by search, and routes
# connectors around boxes. Both gates are DOM-free, so they cost milliseconds and run
# before the Chromium audits rather than alongside them.
# The geometry survey only measures the pages it names. This asserts that list is still
# complete, from the filesystem, so a new cockpit cannot escape measurement by being absent
# — absence reads exactly like clean.
# Article figures are built, not hand-maintained. --check fails if a figure in the HTML has
# drifted from its definition, and the builder audits its own geometry before writing.
gate "article diagrams — figures current, and free of collisions" node tools/build-article-diagrams.mjs --check
# --check proves the figures the builder OWNS are current; it cannot see a diagram it does not own.
# This enumerates every article from the filesystem and fails on any block diagram still drawn by hand
# (owner, 2026-10-12: every article diagram through the engine, with IEC symbols).
gate "article diagrams — no block diagram drawn by hand in any article" node tools/test-article-diagrams-engine.mjs
gate "site-root paths — 404 and the search palette resolve from the site root at any depth" node tools/test-site-root-paths.mjs
gate "diagram survey coverage — every cockpit measured, declared, or excused" node tools/test-diagram-survey-coverage.mjs
gate "diagram engine — metrics, placement, routing, facade" node tools/test-rz-diagram-engine.mjs
gate "Conventional sequence palette — SP1-SP3: every colour of the sequence figure resolves on chiller, fuel and EPMS in both themes, the lit step in the modal accent" node tools/test-conv-sequence-palette.mjs
gate "LTC workbench — standards arithmetic + page frame" node tools/test-ltc-workbench.mjs
gate "LTC plant model — energy balance, 100 MW hand checks, faults, practitioner claims recomputed" node tools/test-ltc-plant.mjs
gate "LTC diagram connectors — leave and enter blocks perpendicular, never along a border" node tools/test-rzd-ports.mjs
gate "CSS structure — no rule silently discarded" node tools/audit-css-structure.mjs
gate "motion — toast and sheet move the way the standard says" node tools/test-rz-motion.mjs --strict
gate "motion kit — ten transitions by real input, springs stop at rest, reduced motion, touch (v3.135.0)" node tools/test-rz-motion-kit.mjs
gate "flatten ratchet — washes and card stripes may fall, never rise" node tools/test-flatten-ratchet.mjs --strict
gate "incident pages — generated pages match the builder" python3 tools/build-incidents.py --check
gate "incident corpus — provenance and structure on every dossier" node tools/test-incidents-corpus.mjs
gate "incident FMEA — grounded, scored with reasons, rendered" python3 tools/test-incidents-fmea.py --strict --require-all
gate "incident FMEA simulator — live, consistent with the builder, hub agrees" node tools/test-fmea-sim.mjs --strict
gate "incident response by role — quoted from the record, playbook cites a basis, rendered" python3 tools/test-incidents-response.py --strict --require-all
gate "incident reproduce — owner-accepted links decode to baseline + set, validated, rendered (Q03)" python3 tools/test-incidents-reproduce.py
gate "incident reproduce — each link restores the calculator and shows the gap, section clean at 390/1440 (Q03)" node tools/test-incidents-reproduce.mjs
gate "incident figures — drawn by the diagram engine, zero warnings, file current" node tools/build-incident-diagrams.mjs --check
gate "incident verification — state visible, official means official, primary sources, queue decided, build order current (PRD-Q09)" node tools/test-incident-verification.mjs --strict --phase A
gate "incident verify CLI + record kind — U1-U10, U14: state forms, vocabulary, publisher resolution, brief/check, the stamp refuses and writes nothing, F15 round trip (PRD-Q09 T-5)" python3 tools/test-incidents-verify.py
gate "incident patterns — every count equals a recount, links to its modes, sample stated, seeds flagged (PRD-Q18)" node tools/test-incident-patterns.mjs --strict
gate "relations — accepted links render on both ends, resolve, and are static; every article has a Tool row or an exemption; dossier rows say Root access and auth.js locks them (PRD-Q01, phase 2)" node tools/test-relations.mjs --strict
gate "relations — data rules, proposal rules, decisions and splicing (PRD-Q01 unit U1-U19)" python3 tools/test-relations-lib.py
gate "diagram engine — adoption ratchet (hand-authored geometry may fall, never rise)" node tools/test-diagram-engine-adoption.mjs
gate "diagram engine — one real diagram renders with zero collisions" node tools/demo-rz-diagram.mjs
gate "DC AI GB300 engine — identities, balance, cliff, perturbation" node tools/test-dcai-engine.mjs
gate "DC AI GB300 parameter registry — schema, staleness, provenance, wiring" node tools/test-dcai-parameter-registry.mjs
gate "DC AI basis map — DH_BASIS ids resolve, every bo() field mapped, adapter at parity" node tools/test-dcai-basis-map.mjs
gate "DC AI traceability coverage — every drawn, inspector and modal number hooked or declared (hook-aware, settled)" node tools/test-dcai-coverage.mjs --strict --settle=9000 --modals
gate "DC AI basis hooks — marks well-formed, a real click per diagram opens the inspector" node tools/test-dcai-basis-hooks.mjs
gate "DC AI HMI payloads — every class hooked-at-parity or declared, deterministic, scenario states, Rule 2 static scan" node --test tools/test-datahall-ai-hmi-payloads.mjs
gate "DC AI replay core (P05) — provider seam byte-identical when off, CSV/JSON parsers, sample-and-hold, strict dash, inert source" node --test tools/test-datahall-ai-replay.mjs
gate "DC AI replay in the browser (P05) — file to mapping to scrubber: file values at 3 positions, unmapped dash, no network, exit deep-equal, axe, 390 px" node tools/test-datahall-ai-replay-runtime.mjs
gate "DC AI equipment inspector — click=inspector, Open HMI=modal lifecycle, pinned-tick determinism, ladder, Rule 2 counter" node tools/test-datahall-ai-inspector-runtime.mjs --strict-rule2
gate "conv engine — 26/26 DoD identities"      node tools/test-conv-calc.mjs
gate "CDU engine — worked examples"            node tools/test-cdu-calc.mjs
gate "Fire engine — worked examples"           node tools/test-fire-calc.mjs

# DC operator workspaces: semantic state, current/study separation, and post-tick parity.
gate "DC AI alarms — query and first-out" node tools/test-datahall-ai-alarm-query.mjs
gate "DC AI rack density — GB300 baseline, GB200 retired reference" node --test tools/test-datahall-ai-rack-density.mjs
gate "DC AI engine pin — page pins == engine version (fails closed otherwise)" node tools/test-dcai-engine-version-pin.mjs
gate "DC AI page — zero retired GB200 numerals" node tools/test-datahall-ai-no-retired-literals.mjs
gate "DC AI CDU — 9 running / 12 installed" node tools/test-datahall-ai-cdu-basis.mjs
gate "DC AI electrical — topology" node tools/test-datahall-ai-electrical-topology.mjs
gate "DC AI electrical — visual projection" node tools/test-datahall-ai-electrical-visual-map.mjs
gate "DC AI hall plan — micro-interaction contract" node tools/test-datahall-ai-hall-interact.mjs
gate "DC AI electrical — four-second live parity" node tools/test-datahall-ai-electrical-live.mjs
gate "DC AI fire — FACP cause and effect" node tools/test-datahall-ai-fire-cause-effect.mjs
gate "DC AI fire workstation — inventory formula, isolation refusals, two-means rule, records, expiry, purity" node --test tools/test-datahall-ai-fire-points.mjs
gate "DC AI fire workstation — runtime: scoped sub-tabs, isolate via inspector, impairment banner + strip, C&E block, persistence" node tools/test-datahall-ai-fire-runtime.mjs
gate "DC AI HMI drawings — H0 ratchet, H1 paint, H2 library, H4 names, H5 text budget, H6 fit 1440/390, H13 first open, F1-F9 fire sheet, F10-F14 interlocks DH-F-103, F15-F18 zone map DH-F-104 (R128-R134, R143)" node tools/test-dh-drawings.mjs
gate "DC AI living plant (A1) — Cooling & Piping state colour, motion bound to pump speed, standby, pump-failure perturbation, Thermal/Flat, reduced motion, off-screen pause" node tools/test-dh-vfx.mjs
gate "DC AI point limits (B1) — every band sourced, relative to the engine setpoint, ordered, design point normal" node tools/test-dcai-points.mjs
gate "DC AI setpoints in the inspector (PRD-SETPOINT-SIM P5-P7) — D0 core = engine, D2 no typed setpoint, D1/D4/D5/D7-D9 block, what-if and cliff at 390/1440 x both themes, D10 sequences of operations, D11 the sequence block takes the inspector's type and groups thousands" node tools/test-dcai-setpoints.mjs
gate "DC AI Data Hall tab (B5a) — compact KPI grid on a phone, hall selector one line and reachable, one severity word, title contrast, no sideways scroll" node tools/test-dh-hall.mjs
gate "DC AI Data Hall 2D / 3D / Drawing (PRD-DATAHALL-BMS-ISO F4 + PRD-DCAI-HALL-DEPTH A1) — 2D default at every width, engine counts drawn in 3D, grey normal + green lamp, planted alarm red, equal height and 30 deg, rack HMI on a click, switch stored, sizes hold through a resize" node tools/test-dcai-hall-iso.mjs
gate "DC AI hall views (PRD-DCAI-HALL-DEPTH Amendment 1, phases A1–A4 + G1 laws) — floor to scale from the engine geometry, 2D rotors at the engine fan and pump speed (standby, reduced motion, Drawing and other tabs still), Show as table lists all 585 units with the engine operating point (standby 0), 2D · 3D · Drawing switch, lens bar + seen legend, hollow standby lamps = engine standby, 3D slab/body/top tones in both themes, 2D default, old key removed, selection and mode kept across a switch with no hall re-run, whole hall on the first screen below the tab bar, nothing covers it, no tag overlap, deterministic floor" node tools/test-dcai-hall-views.mjs --only=V1,V2,V3,F1,F2,D1,L1,S0,T1,A1,M1,M2,G1,G2,S1,I1,M3,I2,I3,U1,P2
gate "DC AI flag opens its alarms (PRD-DCAI-HALL-DEPTH Amendment 4, phase A5c) — every floor flag is a focusable button naming its alarm point; activating it opens Alarms and Events on the active alarms of the hall at that point, count = the flag records (54 PUMP-1, 1 LEAK-Z07 ROPE) at 1440 and 390, also after a scenario round trip (a cleared alarm is not active twice)" node tools/test-dcai-flag-list.mjs
gate "DC AI floor selection (PRD-DCAI-HALL-DEPTH Amendment 5, phase A5d) — the unit opened by click or Enter stays selected after its HMI closes, ink 2 px ring around it, held across Thermal and 2D/3D, Enter opens the HMI, Escape clears; Conventional datahall keeps its accent ring" node tools/test-dcai-select.mjs
gate "DC AI stale lamps (PRD-DCAI-HALL-DEPTH Amendment 6, phase A5e) — under a replay without samples every running CDU and fan-wall unit with a missing reading shows the dotted stale lamp, tooltip and table say no sample, strip Stale = that count, legend lists stale, and no HMI of any class prints null or NaN" node tools/test-dcai-stale.mjs
gate "DC AI floor lenses (PRD-DCAI-HALL-DEPTH Amendment 7, phase A6a) — Cooling draws TCS headers and a branch pair per row pair at the engine dash period, Thermal draws the aisle stations at their readings, Power the busway at its loading, row tags speak the lens, hall chips equal the engine" node tools/test-dcai-floor-lens.mjs
gate "DC AI air side, valves and four points per aisle (PRD-DCAI-HALL-DEPTH Amendment 8, A8a A8b A8d) — modelled valve bars equal the engine, rotors turn in 2D and 3D at the unit speed, fan-wall and CDU tooltips name return air and the valve, 4 stations per aisle with RH and dew point, one warmest-point ring per pair, one tooltip per rack, a warm point repaints only its racks, 3D rotors on every running cell, pipes overhead in 3D, still off screen (A8c)" node tools/test-dcai-air-stations.mjs
gate "DC AI no service corridor (PRD-DCAI-HALL-DEPTH Amendment 9) — no corridor text on the floor or the Drawing view, the CDU line 1 m from the row ends, TCS headers in the row-end aisle" node tools/test-dcai-no-corridor.mjs
gate "DC AI visible at rest (PRD-DCAI-HALL-DEPTH Amendment 10) — Thermal at rest, 80 printed readings, air and liquid operating lines on the floor, a warm point turns its aisle warn, one reading per pair on a phone, building at 1.0x, DH-A-101 tags a row apart" node tools/test-dcai-visible-at-rest.mjs
gate "DC AI text floor (10 tabs, 1440 and 390) — no visible HTML text under 8.5 px, no sideways scroll on a phone; KPI units, metric labels, table heads and status chips were 8 px" node tools/test-dcai-text-floor.mjs
gate "DC AI inspector under dialog (1440 and 390) — an equipment dialog opened from the inspector is on top of it and of the cockpit bar, no control is cut off, the drawing is 300 px or wider on a phone, the results panel folds and unfolds, the sheet toolbar needs no sideways scroll and its Find list is readable" node tools/test-dcai-inspector-under-modal.mjs
gate "DC AI alarm filters on a phone — at 390, 600 and 768 the filter fold is closed, the active tab is in the strip, the first alarm record is on the first screen, the fold counts the filters in use, desktop keeps all 14 filters open, fire filters have one width" node tools/test-dcai-alarm-filters-phone.mjs
gate "DC AI station alarms (PRD-DCAI-HALL-DEPTH A8e SA2/SA3) — a cold point above 27 °C raises one flag on the station and one INLET alarm record (critical above 30 °C) that Alarms and Events lists; it clears with the reading; a stale point raises nothing" node tools/test-dcai-station-alarms.mjs
gate "DC AI dashboard state colour (PRD-DCAI-HALL-DEPTH Amendment 12 DS1-DS4) — the Alarms tile is the status bar count with its state colour; callout and KPI values carry no identity colour" node tools/test-dcai-dash-state-colour.mjs
gate "DC AI dashboard rails (PRD-DCAI-HALL-DEPTH Amendment 13 RS1-RS4) — safety words on both rails come from the fire workstation with a state colour, a release is critical at every stage, other rail values are neutral" node tools/test-dcai-dash-rails-state.mjs
gate "DC AI drawing coverage (PRD-DCAI-HALL-DEPTH Amendment 14 LA1, LA2, RL) — every drawing on a tab is in the collision register, 0 label collisions, rail label and value apart" node tools/test-dcai-drawing-coverage.mjs
gate "DC AI hall tiles on entry (PRD-DCAI-HALL-DEPTH Amendment 15 HT1-HT3) — GPU%, ΔT and W/GPU are filled 300 ms after the Data Hall tab opens, ΔT equals the engine" node tools/test-dcai-hall-tiles-entry.mjs
gate "DC AI basis cells filled (PRD-DCAI-HALL-DEPTH Amendment 16 BF1-BF4 EP1-EP3) — every basis cell shows its engine value, nothing fills late on any tab, no painted box is empty" node tools/test-dcai-basis-cells-filled.mjs
gate "DC AI telemetry spine tooltips (PRD-DCAI-HALL-DEPTH Amendment 17 TS1-TS6) — one figure per rail row, the rest in its tooltip, no cell wraps" node tools/test-dcai-spine-tooltips.mjs
gate "DC AI no empty area (PRD-DCAI-HALL-DEPTH Amendments 18-19 NE1-NE11) — balanced spec columns, one card per subject, continued cards titled, the dashboard fills the viewport" node tools/test-dcai-no-empty-area.mjs
gate "DC AI line clear (PRD-DCAI-HALL-DEPTH Amendment 20 LC1-LC6) — no drawn line through a word on any DC AI sheet; Conventional sheets unchanged" node tools/test-dcai-line-clear.mjs
gate "DC AI spec values (PRD-DCAI-HALL-DEPTH Amendment 21 SV1-SV6) — label column fits its words, a wrapped value reads left-aligned, the evidence dot never wraps alone" node tools/test-dcai-spec-values.mjs
gate "Second Brain (handlers, buttons 390/1440, SRI pins, graph+vault)" node tools/test-second-brain.mjs
gate "gate copy — the sign-in prompt names the account the page needs (root / educator or root / pro)" node tools/test-gate-copy.mjs
gate "DC AI dashboard photo chips (UIUX ledger DCAI-L17) — at 1440, 768, 390 and 360 px no two chips overlap, every chip is inside the photo and shows its whole value; a chip without a state is not red" node tools/test-dcai-dash-callouts.mjs
gate "DC AI light theme contrast (UIUX ledger DCAI-L18) — light theme at 1440 and 390 px, each of the 10 tabs scrolled to its end with every fold open: no HTML text on a solid surface under 4.5:1 (3:1 large)" node tools/test-dcai-light-contrast.mjs
gate "DC AI dark theme contrast (UIUX ledger DCAI-L19) — dark theme at 1440 and 390 px, all rendered text of each of the 10 tabs, every fold open: no HTML text on a solid surface under 4.5:1 (3:1 large)" node tools/test-dcai-light-contrast.mjs --theme=dark
gate "DC AI drawing text contrast (UIUX ledger DCAI-L21) — every svg label in the HMI drawings of the 10 tabs, both themes, against the pixels painted under it, and the dashboard photo callouts at 1440 and 390 px: 4.5:1 (3:1 large)" node tools/test-hmi-text-contrast.mjs --only=dc-ai
gate "DC AI page does not move while it loads (PRD-DCAI-HALL-DEPTH Amendment 23, UIUX ledger DCAI-L37) — tool row and brief cells present during a held parse, header and brief in place after load, CLS under 0.05 at 390 and 1440 px signed out" node tools/test-dcai-load-shift.mjs
gate "DC AI page weight no-growth ratchet (SEO ledger row 8): document <= 1,400,000 B raw, first-party scripts <= 700,000 B gzip" node tools/test-dcai-page-weight.mjs
gate "DC AI page weight gate fixtures" node tools/test-dcai-page-weight.mjs --self-test
gate "DC AI and Conventional cockpit public PRD and Manual links cover no visible control while locked (PRD-DCAI-HALL-DEPTH Amendment 24, UIUX ledger DCAI-L38) — 390, 800, 1100 and 1440 px, reachable, clear of the sign-in dialog" node tools/test-public-links-clear.mjs
gate "Conventional HMI drawing text contrast (UIUX ledger DCAI-L21) — every svg label on chiller, water, fuel, fire and EPMS, against the pixels painted under it: 4.5:1 (3:1 large)" node tools/test-hmi-text-contrast.mjs --only=chiller-plant,water-system,fuel-system,fire-system,epms
gate "DC AI dark theme inspector and dialog contrast (UIUX ledger DCAI-L21) — inspector of every equipment class on its six tabs, then the dialog it offers, at 1440 and 390 px: no HTML text under 4.5:1 (3:1 large); the opened item is in view" node tools/test-dcai-dialog-contrast.mjs --theme=dark
gate "DC AI light theme inspector and dialog contrast (UIUX ledger DCAI-L21) — inspector of every equipment class on its six tabs, then the dialog it offers, at 1440 and 390 px: no HTML text under 4.5:1 (3:1 large); the opened item is in view" node tools/test-dcai-dialog-contrast.mjs --theme=light
gate "DC AI unit operating point (PRD-DCAI-HALL-DEPTH A3, engine 1.7.0) — fan-wall airflow and fan speed by the fan law, CDU load and pump speed against the published flow, N+1 standby as an authored count, every key registered" node tools/test-dcai-unit-ops.mjs
gate "Cockpit quiet (PRD-COCKPIT-QUIET Q0) — the drawing starts in the first screen, <= 25 words above it, no value said twice, no developer prose, no empty box; the 7 Conventional pages join when Q1 ships" node tools/test-cockpit-quiet.mjs --only=chiller-plant,water-system,fire-system,fuel-system,EPMS_Telemetry,ict,cdu-mini-bms,datahallAI,dc-conventional
gate "DC AI operator truth — one state model, no state without evidence, flow only with evidence, quality on values, alarm badge without colour, reduced motion (O1-O5, O8; BMS master prompt)" node tools/test-dh-operator.mjs
gate "DC AI operator UI — markup contract" node tools/test-datahall-ai-operator-ui.mjs
gate "DC AI operator UI — runtime contract" node tools/test-datahall-ai-operator-runtime.mjs
# "EPMS — ATS-to-rack source colour" (tools/test-epms-ats-rack-color.mjs) retired in phase E5 of PRD-CONV-EQUIPMENT-TRUTH:
# the legacy LV drawing whose rack ATS legs it coloured is gone; E-S-102 (gate below) feeds every rack by its A and B cords.
gate "Conventional snapshot binding — no phantom keys, strips follow the engine" node tools/test-conv-snapshot-binding.mjs
# The parameter registry is the single source of truth for what every Conventional number IS,
# where it came from, and what moves it. Dependency edges are MEASURED (the engine is recomputed
# once per authored input) rather than declared, so "everything is wired" is a fact, not a claim.
gate "Conventional parameter registry — schema, staleness, provenance, measured wiring" node tools/test-conv-parameter-registry.mjs
# STRICT since v1.134.24 — the flip condition written here when this started at ~24 % has been met:
# every number rendered on all 8 cockpits either resolves to a registry parameter or sits in a region
# DECLARED as authored page basis with a written reason. 189 / 189 traced, 831 declared.
# The denominator is rendered text, NOT element ids, because ~390 of the numbers on these pages carry
# no id at all (chiller P&ID text nodes, ict link-table cells, hand-written KPI cells) — an id-keyed
# gate would report 100 % while missing two thirds of the screen.
# It fails on the FIRST untraced number now, which is the point: reaching 100 % is worth little if the
# next unbound literal can walk back in unnoticed.
gate "Conventional coverage — every rendered number traced to the registry" node tools/test-conv-coverage.mjs --strict
# The shared basis drawer renders the registry rather than restating provenance by hand. This
# asserts every data-basis-param resolves, the modules actually load, the hooks are keyboard
# controls, and the drawer's number agrees with the number in the row it explains.
gate "Conventional basis drawer — hooks resolve, explanations match their KPI" node tools/test-conv-basis-drawer.mjs
# GLOSSARY WIRING. Two surfaces that must stay separate: the basis drawer on the value cell says
# where THIS NUMBER came from, the tooltip on the label says what the TERM means. The mapping is
# generated from the registry's explainKey, never hand-authored on a page. This gate found four
# dead keys on its first run — rz-explain.js skips an unknown key in silence, so a tooltip that
# never appears looks exactly like one nobody asked for.
gate "Conventional glossary wiring — explainKeys resolve and reach the page" node tools/test-conv-explain-wiring.mjs

# Hall selection: a REAL scope swap on the page that draws one hall, and an honest view label on
# the pages whose plant is central. Both directions are asserted — a cosmetic selector and an
# invented per-hall split are both failures.
gate "Conventional hall scope — datahall re-scopes, central plants do not" node tools/test-conv-hall-scope.mjs
# Every declared formula is EVALUATED against the engine's published values. The registry has
# carried a `formula` field since v1.134.1 and it was prose — a formula could describe a
# calculation the code had stopped performing and nothing would notice. Dependency EDGES are
# measured by perturbing the engine; the ARITHMETIC on those edges is verified here.
gate "Conventional formulas — declared arithmetic actually holds" node tools/test-conv-formula.mjs
# STRICT since v1.134.6. This ran advisory while the pages carried ~484 measured findings
# (chiller-plant 27-48 label collisions + 16-18 clipped, EPMS 12-13 collisions, fire 2 clipped
# + 46px tablet overflow, water 336px tablet overflow). Every one of those is now paid:
# collisions 0, clipped 0, degenerate 0, document overflow 0, across 4 diagrams x 4 viewports
# x 2 themes. The flip condition documented here has been met, so the gate is armed — a new
# label that lands on another one, or an element drawn outside its viewBox, now fails the ship.
gate "Conventional geometry — collisions, clipping, arrangement" node tools/test-conv-geometry.mjs
gate "Conventional text budget — no prose at rest, words within budget, drawings reachable" node tools/test-conv-text-budget.mjs
gate "Conventional declutter — first-screen words, provenance in a tooltip, quiet text in its host tooltip, duplicates hidden (DC1-DC5)" node tools/test-conv-declutter.mjs
gate "Conventional equipment inside — one click opens the drawn inside of a machine, keyboard, focus return; no inside = inspector (IN1)" node tools/test-conv-equipment-inside.mjs
gate "Conventional point truth — one point, one value: CHW pump speed/current/head equal in tooltip, inspector and modal (TR1)" node tools/test-conv-point-truth.mjs
gate "Conventional chiller cycle — R-134a two-stage cycle from NIST rows: second-source data, energy closure, physical states, independent solver, perturbations (CY0-CY5)" node --test tools/test-conv-chiller-cycle.mjs
gate "Conventional P-h chart — the chiller modal draws the running unit's cycle from the engine: points on their axes, table, keyboard, standby none (PH1-PH6)" node tools/test-conv-ph-chart.mjs
gate "Conventional equipment insides P3 — CDW / secondary CHW pump, tower cell, CRAH drawn from the engine: hand-checked pump power and airflow, one click opens each, values = read(), no overlap, readings agree (P3-1..P3-6)" node tools/test-conv-internals-p3.mjs
gate "Conventional equipment insides P4a — power and distribution transformers and the UPS on EPMS from the page's own solve: engine 2.6.0 EU 548/2014 losses and UPS loss = their sources, UPS loss booked at the rectifier with totals unchanged, one click opens each, values = read() = the sheet, no overlap (EL0..EL6)" node tools/test-conv-internals-p4.mjs
gate "Conventional equipment insides P4b — every breaker and protection relay on EPMS opens its inside from the page's own solve: 129 breakers and 28 relays map, engine rows = the engine, LSIG settings only behind an LSIG relay, select-before-operate from the modal footer, TCC above the modal owns Escape, no overlap (EB0..EB8)" node tools/test-conv-internals-p4b.mjs
gate "Conventional HMI sheets — no text struck by a pipe, a zone border or a foreign body or outline; the text halo is the sheet ground (W3, C1-C10, U5)" node tools/test-conv-sheet-text-clear.mjs
gate "Conventional UPS efficiency basis — UE1-UE3: the 96 % is one value at every load and the Tech Spec says so, with the engine per-system load (E-L3)" node tools/test-conv-ups-eff-basis.mjs
gate "Conventional Tech Spec split — TS1-TS2: buildTechSpecHtml is a 7-line list of 20 section builders (each at most 200 lines), all three document types render with a consistent table index (C-A14)" node tools/test-conv-techspec-split.mjs
gate "Conventional every symbol — E1-E3: every tagged symbol on the five wired sheets opens the inspector (title names the drawing tag) or the equipment modal, 0 page errors, the docked inspector covers no control at 1440 (D1, D2, D10)" node tools/test-conv-every-symbol.mjs
gate "Conventional chiller units — CU1-CU6: temperatures carry a degree sign in SI and IP, differences are K / °F, every loop-dialog value traced or marked SIM, secondary supply >= primary CHWS (D9)" node tools/test-conv-chiller-units.mjs
gate "Conventional CDU P&ID (cdu-mini-bms, 5 types) — no text over text, no text struck by a pipe, signal or outline, none outside the frame (X1-X3)" node tools/test-cdu-pid-text-clear.mjs
gate "Conventional equipment insides (11 classes: chiller, pumps, CRAH, tower, genset, transformers, breaker, relay, UPS) — ink-box text: no text over text, no text struck by a pipe, signal or symbol outline, none outside the frame (N1-N3)" node tools/test-conv-internals-text-clear.mjs
gate "Conventional HMI sheets (fire, chiller, water, fuel, EPMS) — ink-box text: no text over text, no text struck by any drawn line incl. stroke width, signal and key-interlock links, bubble letters inside their circle, none outside the frame (K1-K3)" node tools/test-conv-sheet-ink-clear.mjs
gate "Conventional HMI sheets — flow, values and states follow evidence and quality; cmd/fb apart; marks without colour; every asset opens (W4 B1-B6)" node tools/test-conv-bms-truth.mjs
gate "Conventional HMI sheets — alarm reaches its mark <= 250 ms, motion stops off screen; frame budgets reported (W4 B7)" node tools/test-conv-sheet-perf.mjs
# v3.66.0 — PRD-CONV-LIVING-PLANT P0: the depth layer. One payload builder, one equipment modal, a ratchet on what a
# click opens. Before it: chiller opened 4 of 29 symbols and 38 of 40 fire/fuel inspectors held <= 2 rows.
gate "Conventional payloads — every symbol class: 6 tabs with content, basis rows resolve and equal the registry, rest SIM/declared, deterministic" node --test tools/test-conv-payloads.mjs
gate "Conventional equipment modal — open, focus trap, inert page, Esc, focus return, no timers left, traced cells (390 + 1440)" node tools/test-conv-equipment-modal.mjs
gate "Conventional depth ratchet — symbols open, inspector depth, engine-hooked cells (tools/conv-depth-thresholds.json)" node tools/test-conv-depth.mjs
gate "Conventional CDU trace (PRD-CONV-CDU-MINI-TRACE) — cdu-mini numbers all declared, tiles SIM-marked, bands sourced, every tag opens, card readable, phone pan kept (C1-C8)" node tools/test-cdu-mini-trace.mjs
gate "Conventional modals — no modal repeats the sheet it was opened from (owner C10)" node tools/test-conv-modal-no-self-repeat.mjs
gate "Conventional equipment internals — chiller model = engine 2.4.0, energy balance on displayed values, standby still, PRD §5.1 catalogue, no typed digit, red proofs" node --test tools/test-conv-internals-core.mjs
gate "Conventional equipment internals in the modal — CH-01 inside drawn (not a clone), blocks select, values = model, navigator 01→08 standby still, fleet 10/7, Thermal, reduced motion, text clear (1440 + 390)" node tools/test-conv-internals-render.mjs
gate "Conventional quantity truth — CH-M-101 trains/pumps/CRAH banks and CH-M-102 towers/CDW pumps = CONV_CALC.getFleet (also under a stubbed fleet), Σ tower rejection within 0.5 %, each chiller opens its own unit, text ≥ 11 px no overlap (1440 + 390, both themes)" node tools/test-conv-quantity-truth.mjs
# PRD-CONV-EQUIPMENT-TRUTH F2/F5 (fuel truth): FU-M-101 drew GEN-A/B/C with GEN-B "RUNNING 43.5 MW" in NORMAL, every fill
# valve closed and a 455 L day tank (1.8 min of burn), no alarm; the engine has 8 sets per hall, 32 site, all standby.
gate "Conventional fuel truth — FU-M-101 per hall: 8 sets + day tanks from getFleet, site 32, standby in normal, utility-loss split = hall load, day tank per set burn + fill + LO alarm, modal per unit, text >= 11 px (1440 + 390)" node tools/test-conv-fuel-truth.mjs
# v3.67.0 (PRD-CONV-LIVING-PLANT P1/P2) — line colour and motion are bound to the process: a line is painted by its own
# flow state, the dash period follows flow, a rotor follows speed, no-flow lines never move. Before it every pipe on the
# four P&ID sheets was the same grey in every condition. The trend modal reads one deterministic history per point.
gate "Conventional VFX core — state grammar, standby, flow speed, rotor, thermal ramp, deterministic" node --test tools/test-conv-vfx-core.mjs
gate "Conventional history — deterministic series per point, stats, limits, CSV" node --test tools/test-conv-history.mjs
# PRD-CONV-POINT-STATUS-TREND T0/T1 — every number shows its state and opens its trend: one limits registry
# (data/conv-limits.curated.json -> data/conv-parameters.json limits), RZPointStatus (ISA-18.2 deadband), the trend's
# 1H/8H/1D/7D/30D ranges, bands, state header, stats and phone sheet; the coverage ratchet keeps unclassified numbers falling.
gate "Conventional point status core — classify thresholds + deadband, limits registry rows, normal past >= 99 % (P-6), planted defects" node --test tools/test-conv-point-status-core.mjs
gate "Conventional trend ranges — open click/Enter/tap, 1H..30D window + stats, last point = page value, header state, bands = registry, keys 1-5, Esc, 390 sheet, contrast" node tools/test-conv-trend-ranges.mjs
gate "Conventional control registry — C1-C16: setpoint vs reference, sources, pv bound on a page, browser twin fresh, modal class, page control numbers value(), NFPA 20 switch spacing + fuel band agreement" node tools/test-control-registry.mjs
gate "Conventional typed control numbers — T1 ratchet 0 on the conv pages (fire, fuel, cdu-mini read the registry), T3 the page follows a changed registry number" node tools/test-typed-control-numbers.mjs --browser
gate "Conventional inspector wrap — W1 no word or tag split across lines when it fits its box, W2 the title clear of the close button (water PIC-301, fuel LIC-A1, 390 + 1440)" node tools/test-inspector-wrap.mjs
gate "Conventional sequences — Q1-Q5: chiller, CHW secondary pump, tower cell and CRAH modes with entry/actions/exit, graph closed, no typed threshold, assumed delays listed, scenario walk, twin fresh" node tools/test-sequences.mjs
gate "Conventional setpoints shown — S2 tooltip = registry, S3 trend SP line, S4 modal Setpoints & limits, S5 what-if = Node recompute, S7 sequence walk, S9 no page errors" node tools/test-setpoint-sim.mjs
gate "Conventional point coverage — ratchet: unclassified numbers on the 9 cockpits only fall (tools/conv-point-coverage-baseline.json)" node tools/test-conv-point-coverage.mjs
gate "Conventional points database — conv_points migration in the local postgres:16: parity with RZConvHistory 50 x 2000 min, rollup, retention, RLS + audit_log, RPC table choice, idempotent cron" node tools/test-conv-points-sql.mjs
gate "Conventional TCC curves — IEC 60255 families, transformer damage/inrush, cable withstand, coordination" node --test tools/test-conv-tcc.mjs
gate "Conventional SLD topology — energisation from breaker states, bus balance" node --test tools/test-conv-sld-topology.mjs
gate "Conventional HV/MV basis — 150/20/0.4 kV ratings, fault levels, N-1 loading, graded TMS cross-checked with tcc.js" node --test tools/test-conv-electrical-hvmv.mjs
gate "Conventional floor PDU (E18) — smallest 2N PDU count per stream per hall, loading within the NEC 80 % rule, rows and racks per PDU" node tools/test-conv-pdu-keys.mjs
gate "Conventional plant internals — chiller cycle (R-134a fit), pump fleet, tower cells, CRAH per unit, fleet tables: energy/flow balances, headroom >= 0, red proofs" node --test tools/test-conv-plant-internals.mjs
gate "Conventional pump speed (PRD-CONV-OPS-DEPTH 01 P1, engine 2.7.0) — 35 pumps at the speed where pump curve meets system curve, Hz = 50 x n, primary homologous, secondary 98.7 % at 90 kPa and monotone in the setpoint, fan Hz" node tools/test-conv-pump-speed.mjs
gate "Conventional pump power at the operating head (PRD-CONV-OPS-DEPTH 01 Amendment E1, engine 2.10.0) — kWe = rho g q H_op / eta with H_op on the system curve, secondary fleet kWe rises with the DP setpoint, design point unchanged, fleet hydraulic independent of pump count, the setpoint what-if equals the solve, site.pue untouched" node tools/test-conv-pump-affinity.mjs
gate "Conventional plant valves (PRD-CONV-OPS-DEPTH 01 P3, engine 2.8.0) — PICV = coil flow share, DP bypass only below the minimum evaporator flow (Q_bp = Q_min - Q_load), decoupler 0, tower 3-way holds ECWT over wet bulb 0-30 C, Kv at the static lift" node tools/test-conv-plant-valves.mjs
gate "Conventional plant rotors (PRD-CONV-OPS-DEPTH 01 P2) — tower fan rotor on every cell, spinning only while running; period = 100 / engine speed; rotors on their own 10 Hz layer (no 3 Hz wagon wheel); reduced motion still" node tools/test-conv-plant-rotors.mjs
gate "Conventional E-S-101 model — normal state, model builder, engine flows, bus balance, interlock truth table, N-1 tie transfer, coordinated chain" node --test tools/test-conv-epms-model.mjs
gate "Conventional E-S-101 single-line — default view, 150 kV tags, ANSI relays, engine labels, flows, interlocks in the UI, section loss + tie, TCC modal (1440 + 390)" node tools/test-conv-epms-sld.mjs
gate "Conventional E-S-102 LV distribution — no legacy drawing, gensets per hall = getFleet, select-before-operate, status follows the solve, every device opens its modal, fit legibility, F21 F23 F24, planted defects red (1440 + 390)" node tools/test-conv-epms-lv.mjs
gate "Conventional VFX + trend on the chiller plant — state colour, flow speed, rotor, thermal, reduced motion, trend modal (390 + 1440)" node tools/test-conv-vfx-trend.mjs
gate "Conventional VFX on fire, fuel, water — view bar, line states, standby, running colour + motion, trend from the inspector" node tools/test-conv-vfx-sheets.mjs
gate "Conventional cockpit bar — one 48 px bar, same slot positions on 9 pages, bare login, primary CTA lift/ring/win label/plane loop, More at 390, contrast, keyboard" node tools/test-conv-shell.mjs
gate "Conventional air section core — no airflow no motion, speed follows airflow, colour is temperature, deterministic" node --test tools/test-conv-air-section.mjs
gate "Conventional data hall air path — one-number row strip + row panel, Plan / Air path views, section readings = plan and engine, bound motion, reduced motion" node tools/test-conv-datahall-air.mjs
gate "Conventional data hall space — the hall gets the screen (SP1-SP10)" node tools/test-conv-datahall-space.mjs
gate "Conventional data hall inspector (PRD-CONV-DATAHALL-INSPECTOR) — cabinets and CRAH units open six tabs, every cell traced, engine CRAH fan/valve/duty, drill alarm, keyboard, 390 fit (I1-I7)" node tools/test-conv-datahall-inspector.mjs
gate "Shared inspector follows the page theme (PRD-INSPECTOR-LIGHT) — light panel on light cockpits, dark on dark-only, axe 0 on six tabs and basis mode, state hue kept, dark pinned, setpoint block (L1-L6)" node tools/test-inspector-light.mjs
gate "Conventional motion — state marks, pointer dialogs, press, panel swaps, arrival, reduced motion (MO1-MO7)" node tools/test-conv-motion.mjs
gate "Conventional live plant — moving flow, medium colour, current, data-hall air, ict traffic, speed from the process (LV0-LV8)" node tools/test-conv-live.mjs
gate "Conventional floor plan module — fixture FL/FX laws" node tools/test-conv-floor-plan.mjs
gate "Conventional floor plan on datahall.html — FL laws on the real page" node tools/test-conv-floor-plan.mjs --target=datahall.html
gate "Conventional network modal core — device classes, connections, firewall default deny, gateway links, nothing invented" node --test tools/test-conv-net-modal.mjs
gate "ICT network — every block opens its modal, connections = drawing, metered links = register, keyboard, scenario, 390 px" node tools/test-conv-ict-modal.mjs
# v3.21.9 — the reveal gate existed but was never wired, so it went stale for five releases (it
# still expected four floor views after the building became six levels). Every building level must
# open its own floor plan.
gate "DC AI building levels — every level is its own drill-down" node tools/test-cockpit-reveal.mjs
gate "Conventional study — reconciled four-hall basis" node --test tools/test-conv-design-basis.mjs
gate "Conventional alarms — common historian workspace" node --test tools/test-conv-alarm-workspace.mjs
gate "Conventional alarms — modal runtime and accessibility" node tools/test-conv-alarm-runtime.mjs
gate "Conventional cooling/water — operator UI" node --test tools/test-conv-cooling-water-ui.mjs
gate "Conventional fire/fuel — operator consequences" node --test tools/test-conv-fire-fuel-operator.mjs
# audit F2 / rz-ops hardening (v3.57.1, v3.57.7) and the Finance Terminal gateway (v3.58.4): CLAUDE.md lists these as
# mandatory and gate [107] failed on origin/main because none was wired (same lines as the pending v3.59 branch)
gate "rz-ops access — forged session / non-root sees the login, only tier=root sees the console, no injected markup, 390 px" node tools/test-rz-ops-access.mjs
gate "rz-ops theme — embedded apps follow the console theme, AA contrast both themes, measured health, no violet (w5)" node tools/test-rz-ops-theme.mjs
gate "Feature overrides + educator role from Supabase, never the visitor's localStorage (audit F2)" node tools/test-feature-overrides.mjs
gate "FIN Fair Value (fin-fairvalue.js, PRD-FIN-FAIR-VALUE V1-V13) — the video's Black-Scholes numbers, DCF / residual income / DDM / EPV closed forms, implied growth and ROE round trips, Merton residuals, statement class, provenance + no advice word, ETF look-through, the daily rank (deterministic, sector cap, hysteresis, eligibility) and the scoreboard arithmetic" node tools/test-fin-fairvalue.mjs
gate "Finance Today (Apps/finance-terminal/today.html) — the page shows the STORED list of data/fin/latest.json, ETF toggle, range bars placed by the numbers with a text twin, four states (failed + Retry, kept copy with its date, old list, fresh), 390/1440 x dark/light" node tools/test-fin-today.mjs
gate "Finance value pages (Apps/finance-terminal/value.html, method.html) — a stock page equals the stored models, range and reasons, its 12-month spread equals the engine, a bank says why DCF and EPV do not fit, an ETF lists its stored holdings with links, an unknown ticker gets one sentence, the universe lists every valued name with search, sort and filter, the statements table equals data/fin/st, Today links each ticker and opens a stored list, the method page equals the engine data; 390/1440 x dark/light" node tools/test-fin-value.mjs
gate "Finance record (Apps/finance-terminal/record.html) — scoreboard at 1/5/21/63 days, every stored list and the growth of 1 against SPY equal FINFairValue.models.daily.scoreboard on hand prices; a horizon not reached says so, never 0; an older file without per-list rows gives a sentence; Stocks/ETFs toggle; Today links to it; 390/1440 x dark/light" node tools/test-fin-record.mjs
gate "Finance Terminal — market data only through the gateway, no CORS proxy, no fake zero (v3.58.4)" node tools/test-finance-terminal-data.mjs
gate "Conventional dashboard — complete authority and Design Studio" node tools/test-conv-dashboard-authority.mjs
gate "Conventional Design Studio — document selection, scope, and export" node tools/test-conv-design-studio-browser.mjs
gate "Conventional ICT and EPMS — complete authority fail-close" node tools/test-conv-secondary-authority.mjs
gate "Conventional data hall — complete authority fan-out" node tools/test-datahall-authority.mjs
gate "Conventional fire — complete authority fan-out" node tools/test-fire-system-runtime-authority.mjs
gate "Conventional fire basis — FB1-FB6: header within the 12.1 bar component rating, motor carries rated and 150 % shaft power, jockey below one sprinkler, reserve sized on demand, no pump literals or authored states, cards in a browser" node tools/test-conv-fire-basis.mjs --browser
gate "Conventional sheet source — SB1-SB3 + AB1-AB3 + MR1: every conventional drawing names its own builder and the conventional engine, never DC AI; the pre-action release is a double interlock with no abort or countdown and no water before the valve trips; the call point raises the alarm and releases nothing" node tools/test-conv-sheet-source.mjs --browser
gate "Conventional water balance — WB1-WB6: tower evaporation carries the rejected heat, make-up = evaporation + blowdown + drift on circulating flow, WUE derived from the make-up and printed identically on both pages, no typed Tech Spec number beside an engine key" node tools/test-conv-water-balance.mjs --browser
gate "Conventional chiller flow + COP — CF1-CF5: each chiller loop runs the flow its own duty needs (= its primary pump), chiller COP divides the compressors and plant COP the whole plant input, both printed as named pairs" node tools/test-conv-chiller-flow-cop.mjs --browser
gate "Conventional hall air envelope — EV1-EV5: the engine derives the dew point and classes the hall air against ASHRAE A1 (recommended / allowable / outside); the dc-conventional alarm summary counts that class, the RH callout says hall, no retired 40-60 % or 20-80 % band is called recommended" node tools/test-conv-env-envelope.mjs --browser
gate "Conventional data hall drill — DR1-DR5: no die roll and no timer start an excursion; the Drill button runs a deterministic one, a hall switch cancels it (C-A4, C-A5)" node tools/test-conv-dh-drill.mjs --browser
gate "Conventional fuel and water truth — FW1-FW5: UST alarms and trend read the engine thresholds over the whole tank; water Simulation Mode rolls the deterministic daily shape; one writer of the fuel render cell (C-A1, C-A2, C-A3, C-A12)" node tools/test-conv-fuel-water-truth.mjs --browser
gate "Conventional inlet plane — IP1-IP3: the white-space temperature is the rack inlet the thermal chain derives (25.4 C), not an authored 22.4; one meaning on every page (E-H4)" node tools/test-conv-inlet-plane.mjs --browser
gate "Conventional non-IT breakdown — NB1-NB3: the Tech Spec itemises UPS + mechanical plant from the engine and names the not-itemised remainder, never calls the PUE residual cooling; no literal entities; paper stays white (E-M1)" node tools/test-conv-nonit-breakdown.mjs --browser
gate "Conventional CRAH installed — CI1-CI4: the installed air handlers are fixed by the design hall load (N+1, 78), running follows the load, datahall draws the installed fleet and Maint counts no standby (E-H2)" node tools/test-conv-crah-installed.mjs --browser
gate "Conventional ICT access — IA1-IA3: the access layer shows the logical groups of the governed study, invents no physical switch count, prints no rack count above the positions, and the PUE comes from the engine (E-H7, E-L1)" node tools/test-conv-ict-access.mjs --browser
gate "Conventional day tank — DT1-DT3: one engine day-tank basis (hours of rated burn per set) on the fuel cockpit and the Tech Spec; the bulk level is never called a day-tank level (E-L4)" node tools/test-conv-day-tank.mjs --browser
gate "Conventional fuel basis — FB1-FB7: the bulk tank is back-solved from a worked example, no surface calls 48 h a sourced target, every autonomy names its load (E-L5, E-M4)" node tools/test-conv-fuel-basis.mjs --browser
gate "Conventional basis entry — BE1-BE3: page-local basis records open in the shared drawer shell, no keydown listener leak, focus in and back (C-A8)" node tools/test-conv-basis-entry.mjs --browser
gate "HMI sheet destroy — HS1-HS2: a destroyed RZHmiSheet lets go of its drawing (observers + media-query listener), 0 detached sheets after 12 mounts (C-A10)" node tools/test-hmi-sheet-destroy.mjs
gate "Cockpit light-theme gate — LG1-LG3: the instrument register styles the sign-in gate in dark theme only; 10 cockpits signed out x 2 themes x 2 widths, axe contrast 0 (U1)" node tools/test-cockpit-light-gate.mjs
gate "AI data hall — complete model/calculation authority" node tools/test-datahall-ai-authority.mjs
gate "SCADA cockpit — authorized audit evidence contract" node tools/test-cockpit-audit-state.mjs
gate "SCADA cockpit — responsive operator regressions" node tools/test-operator-cockpit-regressions.mjs
gate "Conventional data hall — operator engineering" node --test tools/test-datahall-operator-engineering.mjs
gate "Conventional data hall/ICT — runtime state" node --test tools/test-ict-datahall-operator-runtime.mjs
gate "Conventional ICT — operator architecture" node --test tools/test-ict-operator-architecture.mjs
gate "DC Design Studio — shared workflow" node tools/test-rz-design-studio.mjs
gate "Dark coverage — fail-closed confirmation verdict" node --test tools/test-dark-coverage-verdict.mjs
gate "accessibility — zero critical or serious axe violations, both themes" node tools/audit-a11y.mjs --strict

# Public telemetry documentation is a shipped cockpit contract, not an optional audit.
gate "telemetry docs — structure, contract links, and sourced-manual preservation" node tools/test-telemetry-docs.mjs
gate "Conventional linked manuals and PRD — current authority parity" node tools/test-conv-document-parity.mjs
gate "telemetry docs — generated discovery parity" node tools/test-telemetry-discovery.mjs
gate "telemetry docs — browser, a11y, mobile, and gate safety" node tools/test-telemetry-e2e.mjs

# Harness documentation is release state: public-safety and generated links must not drift.
# ANTI-VIBECODE — STRICT since v1.135.0. The flip condition written here has been met.
# History, because it is the point: the standard claimed from 2026-08-23 that this was wired as
# --strict. It was not wired at all — the exit code was forced to 0 — so the hard-banned tokens
# went unenforced for the whole period, which is how the shared auth component shipped Anthropic
# purple on every page of the site. The stated blocker was that ~102 pages used #A78BFA as a
# semantic marker with no named token to move to; v1.134.21 chose --rz-restricted and swept all
# 106 files to zero. The last two findings (glassmorphism on .metric-card / .oe-card / .case-card
# in both stylesheets) were fixed in v1.135.0, so there is nothing left to defer behind.
# A monitor that is read as a gate is worse than no gate: it is a green light nobody earned.
gate "anti-vibecode — hard-banned design tokens" node tools/audit-vibecode.mjs --strict
# v3.22.1 — the audit's own fixture suite was never in this file: four fixtures sat red for months
# (seeded 8px against a `> 8` ceiling) and nobody saw, the fourth instance of "a gate that exists but
# is not wired". §A27–34 (the tells the owner found on the hub) are proven RED→GREEN here.
gate "anti-vibecode fixtures — every detector RED on its seed, GREEN on the register" node --test tools/test-audit-vibecode.mjs
# PRD-P22: the RENDERED scale. Computed font-size / spacing / radius at 1440 px against data/design-scale.json (generated
# from design.md); a ratchet per page (tools/editorial-render-ratchet.json) that may only fall. A NEW page fails until it is
# recorded: node tools/audit-editorial-render.mjs --add-new --page=<page>.
gate "Render scale (P22) — fixture: 3 planted = 3 reported, on-scale twin 0, skip rules, +1 element = +1 on a real page, every page in the ratchet" node tools/test-audit-editorial-render.mjs
gate "Render scale (P22) — no page rises above its ratchet of off-scale computed values (278 pages, 1440 px)" node tools/audit-editorial-render.mjs
# auth.js injects its own stylesheet from a JS array, which audit-vibecode cannot read (static CSS only).
# This reads the same array the browser gets, hover states included, and keeps the plaintext
# manual-account path retired (v3.19.1).
gate "auth surface — login UI on the design system, no plaintext accounts" node tools/test-auth-surface.mjs
gate "data-fill gradients — a bar takes one flat colour" node tools/test-data-fill-gradients.mjs
gate "rendered precision — no raw float reaches a panel" node tools/test-dcai-rendered-precision.mjs
gate "flow animation — cycles close, states styled, reduced motion reaches SMIL" node tools/test-dcai-flow-animation.mjs
gate "shared PDF export — one shell, partial exports say so" node tools/test-rz-pdf-export.mjs
gate "voltage chain — a transformer steps one level" node tools/test-dcai-voltage-chain.mjs
gate "HV switchyard — the 150/20 kV step is drawn where the voltage changes" node tools/test-dcai-hv-switchyard.mjs
gate "roof + chiller hall — the drawing carries the plant the engine sizes" node tools/test-dcai-roof-plan.mjs
# §D UX LAWS: only the mechanizable subset (#6 loading affordance on async surfaces).
# The other 15 laws are human design review — this gate does not and cannot decide them.
gate "ux-laws — §D mechanizable subset" node tools/audit-ux-laws.mjs --strict
# COVERAGE. The design gates walk the filesystem; the sitemap is what the site publishes.
# One added SKIP entry silently drops a live page out of every design gate, and a page
# missing from the sitemap is never indexed. Both directions are asserted here.
gate "audit coverage — sitemap/robots vs audit scope" node --test tools/test-audit-coverage.mjs
# LEGIBILITY. Rendered label height across every page: a label below the floor is not small text,
# it is texture that looks like information. 848 findings on the first run, all from one root
# cause — the incident timelines' viewBox grew with the event count while max-width squeezed them
# into the column, so the more an incident had to say the smaller it printed. Now zero.
gate "site legibility — no unreadable SVG labels, no clipped text" node tools/audit-legibility.mjs --strict

# ---------------------------------------------------------------------------
# The six render audits CLAUDE.md has listed under "Audit before push" since
# v1.49.8 — and which this gate did not run until 2026-09-20. Running them by
# hand works exactly as long as somebody remembers; test-gate-wiring.mjs below
# now asserts the two lists agree, so this cannot drift apart again silently.
#
# dark-coverage is the one that earns the 356 s it costs: CLAUDE.md's own
# history records the white-body-in-dark-mode defect shipping THREE separate
# times in one session, because a rule with no [data-theme="dark"] override is
# invisible until someone opens the page in the other theme.
# page-gates is the cheapest insurance here (1 s): it caught root-gated LTC labs
# staying locked for root in v1.99.x.
# ---------------------------------------------------------------------------
gate "dark coverage — no white body or content block in dark mode, both themes" node tools/audit-dark-coverage.mjs --strict
gate "responsive layout — no real mobile/tablet overflow, tables inside the column" node tools/audit-responsive-layout.mjs --strict
gate "article charts — every chart carries a source and a basisTag" node tools/audit-article-charts.mjs --strict
gate "hero images — every hero page loads the blur-letterbox fitter" node tools/audit-hero-images.mjs --strict
gate "page access gates — every gated page enforces its tier and wires its login" node tools/audit-page-gates.mjs --strict
gate "interactions — palette, living diagrams, scrolly and reading polish under real input" node tools/audit-interactions.mjs --strict

# An audit that exists but is not wired is a habit, not a gate. This asserts
# every command in CLAUDE.md's "Audit before push" block is invoked above, or is
# named with a reason for being out. Its parsers are proven on synthetic input
# separately, because the whole check rests on them.
gate "gate wiring — every mandatory audit is actually in this file" node tools/test-gate-wiring.mjs
gate "gate wiring parsers — a tool named in a comment is not a gate" node tools/test-gate-wiring-parsers.mjs
gate "agent harness standard — privacy and release parity" node tools/test-agent-harness-standard.mjs
# MIN-TWIN FRESHNESS. index.html is one of two pages that load auth.min.js instead of auth.js,
# so a stale twin means the HOMEPAGE runs old auth code while every other page runs the fixed
# one — silently. That shipped twice: once caught by hand in v1.126.x, and again by v1.134.20,
# where the twin still carried the Anthropic purple the same release had just removed from the
# source. terser -c -m is byte-reproducible for every twin here, so the check is exact.
gate "index portrait — right face per theme, whole photo, sharp at every dpr" node tools/test-index-profile-photo.mjs
gate "asset cache tokens — a token changes when its file does" node tools/test-asset-cache-tokens.mjs
gate "share bar — every bar becomes visible, no page shares another page's URL" node tools/test-share-bar.mjs
gate "tool register — refit calculators: one accent, no tiles/pills/floats, behaviour kept, signed-in phone fits" node tools/test-tool-register.mjs --page=capex-calculator.html,pue-calculator.html,fire-calculator.html,opex-calculator.html,roi-calculator.html,tier-advisor.html,carbon-footprint.html,tia-942-checklist.html,tco-calculator.html,cx-calculator.html,fire-checklist.html,rfs-readiness-workbench.html,spares-readiness-calculator.html,cdu-hub.html,compare-air-vs-liquid-cooling.html,compare-raised-floor-vs-slab.html,pln-sumatra-grid.html,network-visualization-hub.html,ai-engineering-maintenance.html
gate "pillar fire safety — links resolve, every dataset row tabled, no filler, incidents and figures present" node tools/test-pillar-fire.mjs
gate "cache tokens normalised — one asset, one token, adopted from the site not the clock" node tools/normalize-cache-tokens.mjs
gate "min-twin freshness — no page runs a stale minified build" node tools/audit-min-twins.mjs --strict
gate "OG card freshness — every card matches a fresh render of its generator" python3 tools/test-og-card-freshness.py
gate "journal family — data = meta, grids generated, structure, filter in a browser, layers" node tools/test-journal.mjs
gate "post drafts — five platforms + UTM links on every journal page" python3 tools/audit-post-drafts.py --strict
gate "article series navigation — counts and Prev/Next current" python3 tools/test-article-series.py
gate "article 29 LLM calculators — worked examples, sources, monotonicity" node tools/test-llm-calc.mjs
gate "article 30 agent calculators — worked examples, compounding reliability, budgets" node tools/test-agent-calc.mjs
gate "Second Brain graph — every journal page has a node, no dead URL or orphan" python3 "Apps/second brain/sync-graph.py" --strict
gate "generator freshness — every generated artefact matches a fresh build" python3 tools/test-generator-freshness.py
gate "RZEngine — worked examples, data invariants, provenance; tracker + manual + PUE pages read the engine" node tools/test-rz-engine.mjs
gate "RZEngine ESM build — dist/rz-engine.mjs fresh, same surface + data, every worked-example call replays deep-equal (P19)" node tools/test-engine-esm.mjs
gate "TIA-942 manual — every count and the worked score follow the checklist items" node tools/test-tia942-manual.mjs
gate "standards claims — no page prints a claim already proven wrong (IEEE 519 row, NFPA 2001 time, ASHRAE RH, Uptime Tier figures, GWP basis)" node tools/test-standard-claims.mjs
gate "hub tools render — TIA checklist draws, every PLN plant on the map, fire checklist keeps ticks, tracker + PUE read the engine" node tools/test-hub-tools.mjs
gate "learning paths — every path validates, page = fresh build, stated answers = a fresh tier-advisor run (share link = select, signed out = premium), end to end, no gamification, incident rows locked, 390/1440 both themes (PRD-Q17)" node tools/test-learning-paths.mjs --strict
gate "Cx plan core — level math, gates, tags, totals are pure functions of the plan" node tools/test-cx-plan-core.mjs
gate "Cx calendar — work-day shifts, baseline fields, witness slot float, clamped overrides" node tools/test-cx-calendar.mjs
gate "Cx io — CSV round-trip, cell hygiene, duplicate ids, release rows" node tools/test-cx-io.mjs
gate "Cx assets — every equipment family is a shaped, bounded, deterministic geometry" node tools/test-cx-assets.mjs
gate "Cx campus basis — the 3D plant's counts, CDUs, flows and callout text follow the engine's site basis; light palette" node tools/test-cx-campus-basis.mjs
gate "Cx glb library — Blender export matches a regenerated build byte for byte, footprints, shades" node tools/test-cx-glb.mjs --regen
gate "Cx records (Tier 3 slice) — PRD v1.0 invariants on the demo record set, overlay on the plan, register import reasons" node tools/test-cx-records.mjs
gate "Cx record workspace (P06) — every write through the laws: R1–R7, R11 refuse, R8–R10, R13 flag (13 fixtures), referenced delete refused, export→import deep-equal, quarantine, 2 MB cap" node tools/test-cx-workspace.mjs
gate "Cx record workspace UI (P06) — Demo read-only, new set from a register, R4/R8 refused in the dialog, issue CRUD, undo, reload, two tabs, 390 px both themes" node tools/test-cx-workspace-ui.mjs
gate "Cx schedule export (P12) — MS Project XML + ICS: 65 tasks, links + lags restate the plan dates, escaping, RFC 5545 folding, DOMParser round-trip equals the plan, disabled without a start date" node tools/test-cx-export-schedule.mjs
gate "DCMOC Cx plan bridge — same plan and status as the site module, store clamps/persists/5 scenarios (needs dcmoc/node_modules)" node tools/test-dcmoc-cx-plan.mjs
gate "Reliability vs NIST e-Handbook — series, parallel, r-of-n parity; N+1 = k of k+1, 2N = two systems of k (engine + DCMOC chain)" node tools/test-reliability-reference.mjs
gate "CAPEX vs Uptime TUI3011B — CRF and annualized capital by asset life; one calibration: the city $/W at the basis spec, site = DCMOC on and off the basis" node tools/test-capex-reference.mjs
gate "PUE vs Data Center Metrics Task Force v2 — Table 2 source weights, categories 0-3, Appendix A cases A and B, refusals with a reason" node tools/test-pue-reference.mjs
gate "PUE calculator Measured mode — opens on Estimate, page = engine for typed inputs, reasons for refused inputs, Add energy type, sensitivity panel stays with the estimate, 390/1440 both themes axe 0 (R125)" node tools/test-pue-measured.mjs
gate "R121 homepage motion — Lenis on fine pointer only, reduced motion = 0 tweens, no-JS final state, settled after scroll, nothing pinned, CLS, no flash" node tools/test-index-motion.mjs
gate "Cx Analysis — plan editor, schematic, 3D campus with the glb library and callouts, Tier 1.5 calendar, both themes" node tools/test-cx-analysis.mjs
gate "Cx gradient (K34) — owner gradient surfaces lit, no gradient text, hero text AA over the gradient at 1440/390 both themes" node tools/test-cx-gradient.mjs
gate "Cx issues — register, gate readiness from the handbook items, overlay on the plan" node tools/test-cx-issues.mjs
gate "Cx detail (K29) — every schematic block opens its own one-line / P&ID with the L1-L5 ladder; gates equal statusAt; 390 px fits" node tools/test-cx-detail.mjs
gate "Cx campus motion (K27) — one eased camera move per focus, fading neighbours, staggered fan-out, picked family lit; reduced motion instant" node tools/test-cx-campus-motion.mjs
gate "Cx program breakdown (K28) — treegrid five deep under the plan editor, every row = RZCxTree, parent-only edit carries, weight/exclude re-share with ghost rows, persists, grid fits its panel at 1440 and 390 px, one-line rows, accent include, button-height import labels (K13/K14)" node tools/test-cx-tree-ui.mjs
gate "Explorable figures — hover lights the edges, tap opens the panel, keys walk; spacing law on fire pillar + article 30" node tools/test-figure-interact.mjs
gate "Manuals (K26) — every manual link resolves, each manual links its tool, every manual has an index card; drift list monitored" python3 tools/audit-manuals.py --strict
gate "Manual contents (K26) — every long manual has an On-this-page rail (1440) or disclosure (390) from its own headings; links land under the bar; current section marked" node tools/test-manual-toc.mjs
gate "Saved-scenario Open routes — every calculator id opens its own page; unknown ids never navigate (X2)" node tools/test-scenario-open-routes.mjs
gate "Calculator inline handlers — every onclick on the 11 calculators calls a function that exists (X3)" node tools/test-calc-onclick-handlers.mjs
gate "Calculator registry — data/calculators.json pages, fields and result selectors match the 11 rendered calculators (F1)" node tools/test-calculator-registry.mjs
gate "Calculator basis (P10) — 40 headline results on 6 calculators hooked, registry = fresh render at defaults, inputs measured, drawer by keyboard" node tools/test-calc-parameter-registry.mjs
gate "Conventional basis titles (all pages) — a hover title that names an evidence class (ASSUMED, DERIVED ...) names the class its parameter record carries; chiller-plant specific power was ASSUMED, registry DERIVED" node tools/test-basis-title-evidence.mjs
gate "Conventional text floor (9 pages, 1440 and 390) — no visible HTML text under 8.5 px, no sideways scroll on a phone; dashboard callout labels, fire status spans and CDU tile text were 8 px" node tools/test-conv-text-floor.mjs
gate "Conventional text contrast (9 pages, 1440 and 390, each theme a page has) — axe colour-contrast: 0 text under AA; ICT had 32 muted labels at 3.3 to 4.0:1; landing photo chips computed (CC4)" node tools/test-conv-contrast.mjs
gate "Conventional ICT — drawing words clear of links" node tools/test-conv-ict-text-clear.mjs --scenarios
gate "Ask about this page (P21) — answers only from registry records + manual sections, every citation resolves, 20 hits / 10 honest misses / held-out, gated values withheld, text-only render, 15 pages" node tools/test-explain-ask.mjs
gate "Embedded compute — hidden-iframe loop: fixture 2x, queue of one, refusals, timeout, real calculator, ?embed flag (F2)" node tools/test-embed-compute.mjs
gate "Article embeds (P20A) — 9 calculators compact, every shown input moves its result, auto-height no inner scroll, P02 open link, cross-origin parent refused, 8 s fallback, 3 articles CLS <= 0.02 both themes" node tools/test-embed-article.mjs
gate "datahallAI global map analyser (P09 FR-P09-1) — program/hoisted/implicit/window globals proven on known code; cross-block uses listed" node tools/test-report-datahall-globals.mjs
gate "datahallAI tab loader (P09 FR-P09-2) — ordered load, single flight, cached success, retried failure, rz:tab-ready / rz:tab-error in a real browser" node tools/test-datahall-tab-loader.mjs
gate "Reader journey (W6-1) — project, capex, roi, compare, pack, share link and offline reopen in one browser session" node tools/test-journey-w6.mjs
gate "Console sweep (W6-3) — every page that loads a P-series module (list derived from script tags) opens with 0 page errors" node tools/test-console-sweep-p.mjs
gate "Responsive sweep (W6-2) — every page that loads a P-series module, 360–1440 px, both themes: no sideways scroll, P surfaces inside the viewport" node tools/test-responsive-sweep-p.mjs
gate "TIA theme toggle (PX X2, 0b gap) — toggle stores and applies; dark set before first paint" node tools/test-tia-theme.mjs
gate "Scenario share links — #rzs= round trip on 11 calculators, schema parity, login-field filter, corrupted link, precedence (P02)" node tools/test-scenario-share-links.mjs
gate "Register CSS — every page that declares data-rz-register loads a stylesheet carrying that register (P23)" node tools/test-register-css.mjs
gate "Seeded uncertainty — no unseeded draws on the 11 calculators, page LCGs = engine sim.rng, 7 bands identical across fresh loads with their seed printed (P08)" node tools/test-seeded-uncertainty.mjs
gate "Service worker precache — every PRE_CACHE_URLS path on disk, per-URL precache reports failures, kill switch, offline page, vendored Chart.js bytes (P25)" node tools/test-sw-precache.mjs
gate "Offline calculators — 11 calculators visited once, network gone (origin refused + DevTools offline): reload, recompute, Chart.js built (P25)" node tools/test-offline-calculators.mjs
gate "Search + palette — every public page indexed and loading the palette, 10/10 fixed queries top-3, palette opens styled with working page actions on 5 families (P14)" node tools/test-search-palette.mjs
gate "Activity log — own-rows history table with empty/error/retry states, one event per Open/Copy/Delete/PDF, action+meta allowlists, signed-out silence (P15)" node tools/test-activity-log.mjs
gate "Facility project core — ranges, CRUD, quarantine, blocked storage, registry formats, publish/stale, overrides, export/import, 256 KB cap (P01)" node tools/test-project-core.mjs
gate "Facility project in the browser — create from page, apply + MW conversion, CAPEX into ROI, trusted override + Reset, stale, scenario precedence, kill switch, account listing, no iframe/embed writes, 390 px (P01)" node tools/test-project-ui.mjs
gate "Compare core — number parse, deltas, tone, input diff, CSV (BOM, formula-safe), tray (P03)" node tools/test-compare-core.mjs
gate "Compare in the browser — recomputed equals the page, A vs A zero, one-input attribution on capex/roi/tco, failed case, CSV, account multi-select, 390 px (P03)" node tools/test-compare-ui.mjs
gate "Manual links — every calculator input group links to an existing manual anchor, banner + Back, hostile from= ignored, embed, 390 px (P17)" node tools/test-manual-links.mjs
gate "Project pack core — project/clamp/override/default/select/missing field, consumes + stale, status, register escaping, no mutation (P04)" node tools/test-pack-core.mjs
gate "Project pack in the browser — printed CAPEX numbers = what the page shows (sign-in-masked values stay masked), charts as images, register sources, not-run note, no writes, failed section, Print + Open, blocked tab, cancel, 390 px (P04)" node tools/test-pack-ui.mjs
gate "Data dates — every engine source has a refresh policy and a parseable date, fixed-clock staleness, min twin, tracker + tco dates and the stale flag (P26A)" node tools/test-asof.mjs
gate "Location values — engine country value wins, ASSUMED source line per value, page-only rows say legacy, tariff conflicts listed (P11)" node tools/test-locations.mjs
gate "Location render — carbon, opex and tco show the engine's energy price for the same code; source lines in both themes; fits 390 px (P11)" node tools/test-locations-ui.mjs
gate "Hand-off contract — spares validates every link value against one contract (registry = module), lists what it ignored, Tier Advisor sends the contract URL; 390 px both themes (P13 A)" node tools/test-handoff-contract.mjs
gate "Hand-off RFS → Cx — an open readiness gap becomes one Cx issue (\"(RFS)\", back-link), duplicates refused, 7-day expiry, refused items kept; 390 px both themes (P13 B)" node tools/test-handoff-cx.mjs
gate "Sensitivity — fixture exact per factor kind, pue/roi/carbon every factor equals the page recompute, inputs untouched, tia top gain equals ticking it (P07)" node tools/test-sensitivity.mjs
gate "Tornado correctness — tco = page swing via tcoCore, cx rows = page totals, spares heatmap centre = module, tier weights = score, capex/opex = MC driver (P07)" node tools/test-tornado-correctness.mjs
gate "Sustainability page (K25) — generator-fresh, worked example recomputed, citations and FAQ JSON-LD consistent" python3 tools/test-pillar-sustainability.py
gate "WAN traffic study — every printed figure follows from the view's own inputs" node tools/test-dcai-wan-study.mjs
gate "security zone ladder — SL-T never drops inward, life safety is monitor-only" node tools/test-dcai-security-zones.mjs
gate "deferred panels — the nine hidden panels do not paint before first paint" node tools/test-dcai-deferred-panels.mjs
gate "public brief — the gated cockpit still says something true to a reader who cannot enter" node tools/test-dcai-public-brief.mjs
gate "commercial surface — no newsletter capture, no paid tier, no e-mail collection" node tools/test-no-commercial-surface.mjs
gate "page metadata — every published page is visible to a search or answer engine" node tools/test-page-metadata.mjs
gate "meta description fit — every published description finishes inside the display cut" node tools/test-meta-description-fit.mjs
gate "mobile nav — one hamburger per navbar, and it opens the menu" node tools/test-mobile-nav.mjs
# Site chrome (PRD_SITE_CHROME, owner 2026-11-17 "navbar position, theme button nggak konsisten"): every root page
# rendered at 1440 and 390 — bar sticky at its kind's height, one theme button in its slot, the stored theme at first
# paint. A RATCHET until the last family is refitted: tools/site-chrome-baseline.json may fall, a rise fails.
gate "site chrome — one bar position and one theme button on every page (ratchet, CH1-CH9)" node tools/test-site-chrome.mjs
gate "site chrome — every refitted page is what the sweep tool produces" python3 tools/sweep-site-chrome.py --check
gate "nav float — floating translucent site bar + mega menu on every site page (F1-F10)" node tools/test-nav-float.mjs
gate "nav float — data/nav-menu.json and the nested ?v= hashes are what the builder produces" node tools/build-nav-menu.mjs --check
gate "nav tap targets — no navigation link under 24px at 390px (WCAG 2.5.8)" node tools/test-tap-targets.mjs
gate "mobile form controls — 16px text fields, or iOS zooms the viewport" node tools/test-mobile-forms.mjs
# CACHE-KEY DRIFT is the min-twin bug's sibling: one shared asset requested under two `?v=`
# tokens sits in two cache entries, so a fix reaches a page only if that page's own token moved.
# Reporting only — `--apply` converges on the NEWEST token. The predecessor of this tool parsed no
# arguments and hardcoded an old token, so running it walked 294 tokens across 155 files BACKWARDS.
gate "cache-key drift — one shared asset, one token" python3 tools/normalize-cache-bust.py
gate "cache-bust normalizer — reports without writing, never picks an older token" python3 tools/test-normalize-cache-bust.py
# ENGINE VERSION PINS. Every Conventional cockpit fails CLOSED on an engine it does not
# recognise — correct behaviour, and the reason bumping the engine 2.0.0 -> 2.1.0 in v1.134.23
# blanked all eight at once: no page threw, nothing logged, the authority check just returned
# false and nineteen unrelated gates timed out waiting for elements that were never drawn.
gate "engine version pins — pages read the generated js/rz-engine-versions.js, which equals the engines they load (P16)" node tools/test-conv-engine-version-pins.mjs
# THE HALL PLAN says what it draws. Three owner rejections in a row were the same class of defect
# and no gate saw any of them: the mimic renders, the engine tests pass, the numbers are traceable,
# and the drawing still puts the CDUs on the wrong wall, animates nothing out of them, prints one
# temperature for a twenty-row hall and leaves the CRAH banks unlabelled. Run against the build the
# owner rejected it reports 7 broken contracts; against the fix, none.
gate "data hall plan — equipment, counts and flow are on the drawing" node tools/test-datahall-ai-hall-plan.mjs



# 3.27.0 — glossary register + LTC lab laws. The LTC browser gates read a served tree: start one on 8166 for them
# and stop it by its own PID (never by pattern).
gate "glossary — cards on the register, every term filed under its own letter" python3 tools/test-glossary.py
# v3.35.3: a fixed 8166 was already served by another session's tree (~/.cache/rz-k28); the bind failed silently and
# the homepage/LTC gates read THAT tree (v3.35.2 CSS) — they must read this one. Take a free port, then prove the
# server answers with this tree's own rz-version.js before any gate uses it.
ltc_srv_pid=""
LTC_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
python3 -m http.server "$LTC_PORT" --bind 127.0.0.1 >/dev/null 2>&1 & ltc_srv_pid=$!
LTC_BASE="http://127.0.0.1:$LTC_PORT"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if python3 -c 'import sys,urllib.request; sys.exit(0 if urllib.request.urlopen(sys.argv[1]+"/js/rz-version.js",timeout=2).read()==open("js/rz-version.js","rb").read() else 1)' "$LTC_BASE" 2>/dev/null; then break; fi
  sleep 0.5
done
gate "served tree is this tree — $LTC_BASE answers with this checkout's js/rz-version.js" \
  python3 -c 'import sys,urllib.request; sys.exit(0 if urllib.request.urlopen(sys.argv[1]+"/js/rz-version.js",timeout=5).read()==open("js/rz-version.js","rb").read() else 1)' "$LTC_BASE"
gate "LTC lab golden — 12 scenarios x 28 rendered outputs identical to the fixture" \
  env RZ_BASE=$LTC_BASE timeout 600 node tools/test-ltc-lab-golden.mjs
gate "LTC lab step thread — S1-S36: every shown figure follows the plant model, chrome on the register" \
  env RZ_BASE=$LTC_BASE timeout 900 node tools/test-ltc-lab-steps.mjs
# v3.30.4: the whole tree read 0 in both themes (215 pages), so the scan is strict: one tell in either theme fails the
# gate. tools/test-slop-precision.mjs serves its own fixture and proves the circle/hairline exemptions and that
# --strict exits 1 on a dirty page (the fixture is not in the tree, so the source audits never read it).
gate "Cx program tree — five deep, exact allocation of programPlan, handbook shares (128 laws)" \
  timeout 120 node tools/test-cx-tree.mjs
gate "R098-R104 homepage depth + 60/30/10 — blue as light, measured bars, AA, one accent, aligned, bar motion, tier rhythm, two hues, entrance choreography, contrast measurable under the light, light scene (D1-D16)" \
  env RZ_BASE=$LTC_BASE timeout 300 node tools/test-index-depth.mjs
gate "R079 homepage — employer cards flip on a click (3D, mid-turn, keyboard), capsule nav + Contact pill, footer wordmark, ids kept (27 laws)" \
  env RZ_BASE=$LTC_BASE timeout 300 node tools/test-index-r079.mjs
gate "R106-R108 homepage polish — card-bottom glow (measurable), physical employer flip, light drift, copy feedback, row hover (G1-G3, F1-F3, M5-M8)" \
  env RZ_BASE=$LTC_BASE timeout 400 node tools/test-index-micro.mjs
gate "R079 footer wordmark — outlined glyphs match a fresh build" \
  "$HOME/.venvs/pdfkit/bin/python" tools/build-wordmark.py --check
gate "slop render scan precision — circle and hairline exempt, --strict fails a dirty page" \
  timeout 300 node tools/test-slop-precision.mjs
gate "slop render scan — 14 computed tells per page, light AND dark, STRICT (any tell fails)" \
  env RZ_BASE=$LTC_BASE timeout 2400 node tools/audit-slop-render.mjs --strict
[ -n "$ltc_srv_pid" ] && kill "$ltc_srv_pid" 2>/dev/null

# X-DEFECTS + Q06 laws (v3.41.0): crawler suite, owner-decision CLI, defect law runner (X7.2 report mode), secret gate,
# FAQ fixture self-test, provenance laws already green (L2/L4 join when Q06 T-14/T-15 land).
gate "crawler SEO suite — 36 tests (X7.1)" python3 tools/test-crawler-seo.py
gate "site hygiene — every reachable page: local links resolve, CDN scripts carry SRI, in sitemap or noindex, _blank has noopener (audit 2026-12-16)" \
  bash -c "python3 tools/test-site-hygiene.py --self-test && python3 tools/test-site-hygiene.py"
gate "owner_decisions CLI — 8 laws" python3 tools/test-owner-decisions.py
gate "X-DEFECTS laws — X7.1 X7.2 X12.1a X18.1 X19.1 blocking (X7.2 since v3.136.0, D-XDEF-1 = A)" \
  node tools/test-x-defects.mjs --strict --blocking X7.1,X7.2,X12.1a,X18.1,X19.1
gate "secret gate — no hit outside the baseline (X1.2a) + self-test" \
  bash -c "node tools/test-no-client-secrets.mjs --law X1.2a && node tools/test-no-client-secrets.mjs --self-test"
gate "FAQ visibility gate fixtures incl. --fix (X7.2 blocking above)" node tools/test-faq-visible.mjs --self-test
gate "IndexNow workflow W1-W6 (SEO ledger row 23)" node tools/test-indexnow-workflow.mjs
gate "IndexNow workflow gate fixtures" node tools/test-indexnow-workflow.mjs --self-test
gate "caption register — a caption argument is prose, not mono (UIUX ledger row 10)" python3 tools/test-caption-register.py
gate "author entity — every Person node carries #person (SEO ledger row 13)" python3 tools/test-person-id.py
gate "dateModified agrees with the visible Updated stamp (SEO ledger row 18)" python3 tools/test-date-modified.py
gate "provenance — L1-L5 + unit U1-U14 (PRD-Q06; L2 and L4 blocking since 2026-12-19)" node tools/test-provenance.mjs
gate "elec voltage — W1-W8 bus voltage under load (PRD-ELECTRICAL-BMS E19 core)" node tools/test-elec-voltage.mjs
# E6 (3D view: counts, lamp = one-line symbol state) and E7 (phone legibility) joined in v3.102.0
gate "electrical BMS — E1-E7 + E10-E19: fit, state grammar, breakers, relays, 3D view, phone, bus voltages, EPMS + DC AI" \
  node tools/test-electrical-bms.mjs --only=E1,E2,E3,E4,E5,E6,E7,E10,E11,E12,E14,E15,E16,E17,E18,E19

# Engine-files byte-identical guard (locked since v1.32.x accuracy review)
echo
runs=$((runs+1))
echo "── [$runs] engine files byte-identical guard ──"
engine_diff=$(git diff HEAD -- js/datahall-model.js js/datahall-calculations.js js/conv-engine.js | wc -l)
[ "$shard_i" -ne 1 ] && engine_diff=skip
if [ "$engine_diff" = skip ]; then :
elif [ "$engine_diff" -eq 0 ]; then
  echo "   ✓ PASS — engine files unchanged"
else
  echo "   ✗ FAIL — engine files have $engine_diff lines of unstaged diff"
  echo "   (BMS Shell adoption rule of engagement: engines stay byte-identical."
  echo "    If this change is intentional, REVIEW with owner before pushing.)"
  fail=$((fail+1))
fi

# 8: optional accuracy probe (file:// or http://)
probe_arg="${1:-}"
[ "$shard_i" -ne 1 ] && probe_arg=""
[ "$shard_i" -eq 1 ] && shard_n=1   # the probe belongs to shard 1 whatever its number
case "$probe_arg" in
  --probe)
    gate "probe-accuracy-validation — 82/82 (file://)" \
      bash -c "RZ_BASE=file timeout 180 node tools/probe-accuracy-validation.mjs > /tmp/_probe.log 2>&1 || (cat /tmp/_probe.log; exit 1)"
    ;;
  --probe-http)
    base="${RZ_PROBE_BASE:-http://127.0.0.1:8090}"
    # Pre-flight: HTTP server must be reachable, else --probe-http would just timeout.
    if ! curl -s -o /dev/null -w "%{http_code}" "${base}/datahallAI.html" | grep -q "^200$"; then
      runs=$((runs+1))
      echo
      echo "── [$runs] probe-accuracy-validation (HTTP) ──"
      echo "   ✗ FAIL — dev server not reachable at ${base}"
      echo "   Start one first:  python3 -m http.server 8090 --directory \$(pwd)"
      fail=$((fail+1))
    else
      gate "probe-accuracy-validation — 82/82 (HTTP ${base})" \
        bash -c "RZ_BASE='${base}' timeout 180 node tools/probe-accuracy-validation.mjs > /tmp/_probe.log 2>&1 || (cat /tmp/_probe.log; exit 1)"
    fi
    ;;
esac

echo
echo "────────────────────────────────────────"
if [ -n "$shard" ]; then
  if [ $fail -eq 0 ]; then echo "✓ SHARD $shard_i/$shard_n: ALL $((runs - skipped)) OF ITS GATES PASS ($skipped belong to other shards) — every shard must pass"; exit 0
  else echo "✗ SHARD $shard_i/$shard_n: $fail / $((runs - skipped)) GATES FAILED"; exit 1; fi
fi
if [ $fail -eq 0 ]; then
  echo "✓ ALL $runs GATES PASS — safe to push"
  exit 0
else
  echo "✗ $fail / $runs GATES FAILED — investigate before pushing"
  exit 1
fi
