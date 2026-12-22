# Learning paths standard (PRD-Q17, v3.144.0)

A learning path takes one idea through four steps, always in this order:
**read** (one article section) → **terms** (explain-DB entries) → **exercise** (one calculator change with a stated
answer) → **incident** (one FMEA mode of a dossier, root only).

## Files and who writes them

| file | writer | never |
|---|---|---|
| `data/paths/<id>.json` (schema `rz-learning-path/1`, `path.schema.json`) | a person, then a decision record (`decidedBy`, `decidedOn`, `request`) | a number in `question` or `explain` (V11): use `{before:#sel}`, `{after:#sel}`, `{followUp:#sel}` |
| `data/paths/computed.json` | ONLY `node tools/test-learning-paths.mjs --compute --write` (browser run of the calculator) | hand edits |
| `learning-paths.html` between `<!--rz-paths:start-->`/`<!--rz-paths:end-->` and `<!--rz-paths-ld:start/end-->` | ONLY `python3 tools/build-learning-paths.py --apply` | hand edits (L2 fails) |
| `js/rz-paths.js` (`window.RZPaths`) | code | network calls, analytics, Supabase |

## Rules

1. **Every stated answer comes from the calculator's own code**, computed in a browser with defaults plus the path's
   change. The share link (`#rzs=`) and the select route must agree; signed-out and premium must agree.
2. **Change a calculator → re-run `--compute --write` and `--apply`.** L3 fails otherwise; that is the point.
3. **The incident step is root only.** Its row reads "Root access" (`relations_lib.ACCESS_WORD`) and
   `auth.js isRootOnlyHref` must lock the link. Non-root progress counts 3 steps; root counts 4.
4. **Every path needs its Q1 edges accepted** (`requiresEdges`, V10) — article → tool and tool → incident.
5. **State is words, never a reward system.** "Done" / "Not done", "n of m steps done". No badges, levels, points,
   streaks, bars, rings or motion beyond colour (L5).
6. **Progress is device-only** (`localStorage rz_paths_v1`, no personal data, ≤ 8 KB) until PRD-Q12 decides sync.
7. Inputs are 16 px on phones, targets 44 px, radius ≤ 4 px, Plex/JetBrains fonts (L8).

## Adding a path

1. Write `data/paths/<id>.json` (copy an existing one), `status: "accepted"` only with a decision record.
2. `python3 tools/build-learning-paths.py validate` → 0 errors.
3. `node tools/test-learning-paths.mjs --compute --write` (lane browser).
4. `python3 tools/build-learning-paths.py --apply`, then `node tools/test-learning-paths.mjs --strict`.

Gate: `node tools/test-learning-paths.mjs --strict` (ship gate) and `--self-test` (10 planted fixtures must go red).
