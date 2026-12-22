#!/usr/bin/env python3
"""PRD-Q09 FR-12: the order in which unbuilt incidents get a dossier, computed from a stated rule.

Every `_master-list.json` entry is classified exactly once: built (a dossier exists under its slug),
covered-duplicate / duplicate-of / excluded (marked in the list), or candidate. Candidates are ranked by
  R1  a candidate source typed official-postmortem, regulatory or vendor-status whose URL belongs to a registered
      organisation named in the candidate's `operator`, or to a registered authority (FR-5 applied to candidates;
      the list's own officialPostmortem flag is copied as `listFlag`, never used);
  R2  a facility category (power, cooling, fire, flood: the systems the site's calculators model);
  R3  date, newest first; tie-break magnitudeScore desc, then slug asc.

  python3 tools/incidents_build_order.py            dry run: counts and the first 15
  python3 tools/incidents_build_order.py --apply    write data/incidents/_build-order.json
  python3 tools/incidents_build_order.py --check    exit 1 when the file differs from a fresh computation
  python3 tools/incidents_build_order.py --report   Markdown table of every candidate
"""
import argparse
import glob
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import incident_rules as R  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FACILITY = ["power", "cooling", "fire", "flood"]
MARKED = {"covered-duplicate": "coveredDuplicate", "duplicate-of": "duplicateOf", "excluded": "excluded"}


def _r1_basis(entry, reg):
    """Candidate sources that pass the publisher rule, with the candidate's operator standing in for operatorShort."""
    fake = {"operatorShort": entry.get("operator", "")}
    out, bad = [], []
    for s in entry.get("candidateSources") or []:
        if s.get("type") not in R.OFFICIAL_TYPES:
            continue
        ent = R.resolve_publisher(s.get("url", ""), s, reg)
        if R.ref_passes(fake, s, reg):
            out.append({"type": s["type"], "publisher": ent, "url": s.get("url", "")})
        else:
            host = R.host_path(s.get("url", "")).split("/")[0]
            bad.append({"slug": entry["slug"], "type": s["type"], "host": host,
                        "reason": ("host not registered" if not ent else
                                   ("host not registered as an authority" if s["type"] == "regulatory"
                                    else f"{ent} is not the operator"))})
    return out, bad


def compute(root=ROOT):
    ml = json.load(open(os.path.join(root, "data/incidents/_master-list.json"), encoding="utf-8"))
    reg = R.load_registry(os.path.join(root, "data/incidents/_publishers.json"))
    built = {os.path.basename(f)[:-5] for f in glob.glob(os.path.join(root, "data/incidents/*.json"))
             if not os.path.basename(f).startswith("_")}
    slugs = [e["slug"] for e in ml["incidents"]]
    if len(slugs) != len(set(slugs)):
        raise SystemExit("master list has a repeated slug")
    cov = {"entries": len(slugs), "built": 0, "coveredDuplicate": 0, "duplicateOf": 0, "excluded": 0, "candidates": 0}
    cands, unconfirmed = [], []
    for e in ml["incidents"]:
        st = e.get("status")
        if st in MARKED:
            if st == "covered-duplicate" and e.get("builtAs") not in built:
                raise SystemExit(f"{e['slug']}: builtAs {e.get('builtAs')!r} names no dossier")
            if st == "duplicate-of" and e.get("duplicateOf") not in slugs:
                raise SystemExit(f"{e['slug']}: duplicateOf {e.get('duplicateOf')!r} is not in the list")
            if st == "excluded" and not e.get("reason"):
                raise SystemExit(f"{e['slug']}: excluded without a reason")
            cov[MARKED[st]] += 1
            continue
        if st is not None:
            raise SystemExit(f"{e['slug']}: status {st!r} is not covered-duplicate, duplicate-of or excluded")
        if e["slug"] in built:
            cov["built"] += 1
            continue
        basis, bad = _r1_basis(e, reg)
        unconfirmed += bad
        cands.append({"slug": e["slug"], "date": e.get("date", ""), "category": e.get("category", []),
                      "r1": 1 if basis else 0, "r1Basis": basis,
                      "r2": 1 if set(e.get("category", [])) & set(FACILITY) else 0,
                      "magnitudeScore": e.get("magnitudeScore", 0), "listFlag": bool(e.get("officialPostmortem"))})
    cands.sort(key=lambda c: c["slug"])
    cands.sort(key=lambda c: c["magnitudeScore"] or 0, reverse=True)
    cands.sort(key=lambda c: c["date"], reverse=True)
    cands.sort(key=lambda c: (c["r1"], c["r2"]), reverse=True)
    for i, c in enumerate(cands, 1):
        c["rank"] = i
    cands = [{"rank": c["rank"], **{k: v for k, v in c.items() if k != "rank"}} for c in cands]
    cov["candidates"] = len(cands)
    cov["builtOutsideList"] = sorted(built - set(slugs) - {e.get("builtAs") for e in ml["incidents"]})
    return {
        "schema": "rz-incident-build-order/1",
        "inputs": {"masterGenerated": ml.get("generated"), "publishersSchema": reg["schema"]},
        "rule": {"order": ["R1 primary document with confirmed publisher", "R2 facility category",
                           "R3 date, newest first"],
                 "tieBreak": ["magnitudeScore desc", "slug asc"], "facility": FACILITY,
                 "officialTypes": list(R.OFFICIAL_TYPES)},
        "coverage": cov, "candidates": cands,
        "unconfirmedOfficialClaims": sorted(unconfirmed, key=lambda x: (x["slug"], x["host"])),
    }


def dumps(d):
    return json.dumps(d, indent=1, ensure_ascii=False) + "\n"


def _first_diff(a, b, path=""):
    if type(a) is not type(b):
        return path or "(root)"
    if isinstance(a, dict):
        for k in list(a) + [k for k in b if k not in a]:
            if k not in a or k not in b:
                return f"{path}.{k}".lstrip(".")
            r = _first_diff(a[k], b[k], f"{path}.{k}")
            if r:
                return r.lstrip(".")
        return None
    if isinstance(a, list):
        for i, (x, y) in enumerate(zip(a, b)):
            r = _first_diff(x, y, f"{path}[{i}]")
            if r:
                return r
        return None if len(a) == len(b) else f"{path} length {len(a)} vs {len(b)}"
    return None if a == b else path


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--apply", action="store_true")
    g.add_argument("--check", action="store_true")
    g.add_argument("--report", action="store_true")
    a = ap.parse_args()
    d = compute()
    out = os.path.join(ROOT, "data/incidents/_build-order.json")
    if a.apply:
        open(out, "w", encoding="utf-8").write(dumps(d))
        print(f"[build-order] wrote {len(d['candidates'])} candidates")
        return 0
    if a.check:
        if not os.path.exists(out):
            print("[build-order] STALE: _build-order.json missing")
            return 1
        cur = open(out, encoding="utf-8").read()
        if cur != dumps(d):
            print(f"[build-order] STALE: differs at {_first_diff(json.loads(cur), d) or 'bytes'}; run --apply")
            return 1
        print(f"[build-order] CURRENT ({len(d['candidates'])} candidates)")
        return 0
    if a.report:
        print("| Rank | Slug | Date | Categories | R1 basis | R2 | Magnitude | List flag |\n|---|---|---|---|---|---|---|---|")
        for c in d["candidates"]:
            b = ", ".join(f"{x['type']} ({x['publisher']})" for x in c["r1Basis"]) or "—"
            print(f"| {c['rank']} | `{c['slug']}` | {c['date']} | {', '.join(c['category'])} | {b} | {c['r2']} | "
                  f"{c['magnitudeScore']} | {str(c['listFlag']).lower()} |")
        print("\nUnconfirmed official claims:")
        for u in d["unconfirmedOfficialClaims"]:
            print(f"- `{u['slug']}` {u['type']} {u['host']}: {u['reason']}")
        return 0
    c = d["coverage"]
    print(f"[build-order] {c['entries']} entries: {c['built']} built, {c['coveredDuplicate']} covered-duplicate, "
          f"{c['duplicateOf']} duplicate-of, {c['excluded']} excluded, {c['candidates']} candidates; "
          f"{len(c['builtOutsideList'])} dossiers outside the list")
    for x in d["candidates"][:15]:
        print(f"  {x['rank']:>3} {x['slug']:<48} {x['date']} r1={x['r1']} r2={x['r2']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
