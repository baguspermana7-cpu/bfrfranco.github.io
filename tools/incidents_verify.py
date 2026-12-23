#!/usr/bin/env python3
"""PRD-Q09 FR-7: read-only verification helpers for one incident dossier.

  python3 tools/incidents_verify.py brief <slug>          Markdown worksheet (§11.1): state, references with resolved
                                                          publishers, every event and metric, root-cause sentences,
                                                          severity, master-list leads, open queue items, checklist §12.2
  python3 tools/incidents_verify.py check <slug>|--all [--json] [--no-gates]
                                                          V1–V15 (§10.6); exit 0 pass, 1 fail, 2 bad input

Neither command writes. The stamp that moves a dossier to `verified` is the shared approval CLI:
  python3 tools/owner_decisions.py record incident-verification <slug> --request R<nnn> \\
      --set reviewer=<who> --set checked=n --set corrected=n --set struck=n [--set primary-refs=i,j] [--set restamp=1]
"""
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import incident_rules as R  # noqa: E402

ROOT = R.ROOT
CHECKLIST = [
    ("C-1", "`lastVerified` form; after the stamp it equals the verification date", "V1, V9"),
    ("C-2", "Every reference type in the vocabulary", "V2"),
    ("C-3", "Every official- or party-typed reference has a confirmed publisher (registry, or `publisher` with `mirror`)", "V3"),
    ("C-4", "`officialPostmortem` equals the derived value", "V4"),
    ("C-5", "At least 1 confirmed primary reference, or an accepted search record listing 3 or more routes", "V5"),
    ("C-6", "Every event and metric has `refs`", "V6"),
    ("C-7", "No research-process notes left in `source` strings", "V7"),
    ("C-8", "`referenceCount` removed", "V8"),
    ("C-9", "Corpus, FMEA and response gates pass; diagrams and builder `--check`", "V10, V11, ship gate"),
    ("C-10", "Coordinates, cluster point, chunks present", "V12"),
    ("C-11", "Every event, metric value, root-cause sentence and severity field read against its cited reference; "
             "mismatch corrected, unsupported claim struck or attributed; counts recorded", "human: verification.claims"),
    ("C-12", "Fields agree with each other; the slug's queue items answered", "human + V14"),
    ("C-13", "Each primary reference read in full (status page without the incident, documentation, certificate = other)", "human"),
]


def _cell(s):
    return " ".join(str(s if s is not None else "").split()).replace("|", "\\|")


def load(slug):
    if not re.match(r"^[a-z0-9-]+$", slug or ""):
        return None
    p = os.path.join(ROOT, "data/incidents", slug + ".json")
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None


def brief(d):
    reg, ctx = R.load_registry(), R.load_ctx()
    src = d.get("sourcing") or {}
    st = R.derived_state(d)
    o = [f"# Verification worksheet — {d['slug']}", "",
         f"## 1. State", f"- stored `{src.get('state')}`, derived `{st}`, lastVerified `{src.get('lastVerified')}`",
         f"- officialPostmortem stored `{bool(src.get('officialPostmortem'))}`, derived `{R.official_ok(d, reg)}`",
         f"- primary references passing V3: {R.primary_refs(d, reg) or 'none'}", "",
         "## 2. References", "| # | type | publisher | passes | title | quote |", "|---|---|---|---|---|---|"]
    for i, r in enumerate(d.get("references") or []):
        ent = R.resolve_publisher(r.get("url", ""), r, reg) or "UNREGISTERED"
        ok = "yes" if r.get("type") in R.PRIMARY_TYPES and R.ref_passes(d, r, reg) else (
            "no" if r.get("type") in R.PRIMARY_TYPES else "—")
        o.append(f"| {i} | {r.get('type')} | {ent}{' (mirror)' if r.get('mirror') else ''} | {ok} | "
                 f"{_cell(r.get('title'))} | {_cell(r.get('quote'))[:240]} |")
    o += ["", "## 3. Events and metrics", "| claim | text | source | refs |", "|---|---|---|---|"]
    for name, i, x in R._claims(d):
        text = x.get("event") if name == "sequenceOfEvents" else f"{x.get('label')}: {x.get('value')}"
        t = f" ({x.get('t')})" if x.get("t") else ""
        o.append(f"| {name}[{i}]{t} | {_cell(text)} | {_cell(x.get('source'))} | {x.get('refs', '—')} |")
    o += ["", "## 4. Root cause, sentence by sentence"]
    rc = d.get("rootCause") or ""
    rc = rc if isinstance(rc, str) else json.dumps(rc, ensure_ascii=False)
    o += [f"{k + 1}. {s.strip()}" for k, s in enumerate(re.split(r"(?<=\.) ", rc)) if s.strip()]
    o += ["", "## 5. Severity"]
    sev = d.get("severity") or {}
    o += [f"- `{k}`: {_cell(v)}" for k, v in (sev.items() if isinstance(sev, dict) else [("severity", sev)])]
    o += ["", "## 6. Master-list leads"]
    ml = json.load(open(os.path.join(ROOT, "data/incidents/_master-list.json"), encoding="utf-8"))["incidents"]
    leads = [e for e in ml if e["slug"] == d["slug"] or e.get("builtAs") == d["slug"]
             or (e.get("date") == d.get("date") and e.get("operator") and e.get("operator") == d.get("operator"))]
    for e in leads:
        o.append(f"- `{e['slug']}` ({e.get('status') or 'listed'})")
        o += [f"  - {s.get('type')}: {s.get('url')}" for s in e.get("candidateSources") or []]
    if not leads:
        o.append("- none")
    o += ["", "## 7. Open queue items"]
    o += [f"- {x}" for x in ctx["open_queue"].get(d["slug"], [])] or ["- none"]
    o += ["", "## 8. Checklist (PRD-Q09 §12.2)", "| # | check | enforced by |", "|---|---|---|"]
    o += [f"| {a} | {b} | {c} |" for a, b, c in CHECKLIST]
    return "\n".join(o) + "\n"


def _gate_lines(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    return r.returncode, (r.stdout + r.stderr).splitlines()


def check(dossiers, gates=True):
    reg, ctx = R.load_registry(), R.load_ctx()
    out = {d["slug"]: R.checks(d, reg, ctx=ctx) for d in dossiers}
    if gates:
        for v, cmd in (("V10", [sys.executable, "tools/test-incidents-fmea.py", "--strict", "--require-all"]),
                       ("V10", [sys.executable, "tools/test-incidents-response.py", "--strict", "--require-all"]),
                       ("V11", ["node", "tools/test-incidents-corpus.mjs"])):
            code, lines = _gate_lines(cmd)
            if code == 0:
                continue
            for slug in out:
                hit = [ln.strip() for ln in lines if slug in ln]
                out[slug] += [f"{slug} {v} {cmd[1]}: {h[:160]}" for h in hit[:3]]
    return out


def main(argv):
    if len(argv) < 2 or argv[0] not in ("brief", "check"):
        print(__doc__, file=sys.stderr)
        return 2
    cmd, rest = argv[0], argv[1:]
    if cmd == "brief":
        d = load(rest[0])
        if d is None:
            print(f"unknown slug {rest[0]!r}", file=sys.stderr)
            return 2
        sys.stdout.write(brief(d))
        return 0
    if "--all" in rest:
        ds = R.load_dossiers()
    else:
        d = load(rest[0])
        if d is None:
            print(f"unknown slug {rest[0]!r}", file=sys.stderr)
            return 2
        ds = [d]
    res = check(ds, gates="--no-gates" not in rest)
    if "--json" in rest:
        print(json.dumps(res, ensure_ascii=False, indent=1))
    else:
        for slug, fails in res.items():
            for f in fails:
                print(f)
        n = sum(len(f) for f in res.values())
        print(f"[incidents-verify] {len(res)} dossier(s), {n} failure(s)", file=sys.stderr)
    return 1 if any(res.values()) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
