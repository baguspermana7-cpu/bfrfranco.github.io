"""Shared incident-dossier rules (PRD-Q09 owns this module and the field `sourcing.state`, coordinator decision D12).

Stage 1 (2026-11-13, for PRD-Q03 RV12): the dossier state only.
Stage 2 (2026-12-22, PRD-Q09 Phase A, v3.145.0): `sourcing.state` is written into every dossier (T-2); the publisher
registry `data/incidents/_publishers.json` (§10.3) and the FR-5 rules (resolve_publisher, primary_refs, official_ok)
live here once, and the builder, the gate and PRD-Q03/Q18 import them.
Stage 3 (2026-12-23, T-5, v3.146.0): V6, V7, V9, V12–V14 and the record kind `incident-verification` (RECORD_KINDS,
written only through `tools/owner_decisions.py record`); `tools/incidents_verify.py` prints the worksheet and the check.

CLI: python3 tools/lib/incident_rules.py dump [--root <dir>]   -> JSON {slug: {state, derived, primaryCount, ...}}
"""
import glob
import json
import os
import re
import sys
from urllib.parse import urlparse

STATES = ("seed", "legacy", "verified")
SEED_MARKER = "(seed — pending deep research)"
VOCAB = ("official-postmortem", "regulatory", "vendor-status", "party-statement", "press", "news", "analysis",
         "encyclopedia", "forum", "aggregator", "other")
OFFICIAL_TYPES = ("official-postmortem", "regulatory", "vendor-status")
PRIMARY_TYPES = OFFICIAL_TYPES + ("party-statement",)
_LV_RE = re.compile(r"^\d{4}-\d{2}-\d{2}( \(seed — pending deep research\))?$")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def derived_state(dossier: dict) -> str:
    """The state the record implies: seed marker, else a verification stamp, else legacy."""
    src = dossier.get("sourcing") or {}
    if "seed" in str(src.get("lastVerified", "")).lower():
        return "seed"
    ver = src.get("verification")
    if isinstance(ver, dict) and ver.get("date") and ver.get("date") == src.get("lastVerified"):
        return "verified"
    return "legacy"


def state(dossier: dict) -> str:
    """`sourcing.state` (Q09). Raises ValueError when it disagrees with the record (V15).
    A dossier without the field (pre-migration fixtures of other gates) falls back to the derived state;
    `checks()` reports the missing field as a V15 failure, so no real dossier can rely on the fallback."""
    s = (dossier.get("sourcing") or {}).get("state")
    if s is None:
        return derived_state(dossier)
    want = derived_state(dossier)
    if s != want:
        raise ValueError(f"sourcing.state of {dossier.get('slug')} is '{s}', expected '{want}'")
    return s


def is_seed(dossier: dict) -> bool:
    return state(dossier) == "seed"


def last_verified_date(dossier: dict) -> str:
    return str((dossier.get("sourcing") or {}).get("lastVerified", ""))[:10]


# ---- publisher registry (§10.3) ----------------------------------------------------------------------------

def load_registry(path: str = None) -> dict:
    path = path or os.path.join(ROOT, "data/incidents/_publishers.json")
    if not os.path.exists(path):
        raise ValueError("publisher registry missing")
    reg = json.load(open(path, encoding="utf-8"))
    errs = registry_errors(reg)
    if errs:
        raise ValueError("publisher registry invalid: " + "; ".join(errs))
    return reg


def registry_errors(reg: dict) -> list:
    """R1–R5."""
    errs, seen = [], {}
    if reg.get("schema") != "rz-incident-publishers/1":
        errs.append("R1 schema is not rz-incident-publishers/1")
    for k, e in (reg.get("entities") or {}).items():
        if not re.match(r"^[a-z0-9-]+$", k):
            errs.append(f"R2 id {k!r}")
        if e.get("kind") not in ("organisation", "authority"):
            errs.append(f"R3 {k} kind {e.get('kind')!r}")
        if not e.get("names") or not e.get("prefixes"):
            errs.append(f"R4 {k} needs a name and a prefix")
        for p in e.get("prefixes") or []:
            if p in seen:
                errs.append(f"R5 prefix {p} in {seen[p]} and {k}")
            seen[p] = k
    return errs


def host_path(url: str) -> str:
    """host + path, scheme and www. removed; web.archive.org/web/<ts>/<url> resolves to <url>."""
    p = urlparse(url or "")
    h = p.netloc.lower()
    h = h[4:] if h.startswith("www.") else h
    if h == "web.archive.org":
        m = re.search(r"/web/[^/]+/(https?://.+)$", url)
        if m:
            return host_path(m.group(1))
    return h + p.path


def resolve_publisher(url: str, ref: dict, registry: dict):
    if ref.get("mirror") and ref.get("publisher"):
        return ref["publisher"] if ref["publisher"] in registry["entities"] else None
    hp = host_path(url)
    for k, e in registry["entities"].items():
        if any(hp.startswith(p) for p in e["prefixes"]):
            return k
    return None


def ref_passes(dossier: dict, ref: dict, registry: dict) -> bool:
    """FR-5: does this reference's publisher support its type?"""
    t = ref.get("type")
    ent = resolve_publisher(ref.get("url", ""), ref, registry)
    e = registry["entities"].get(ent) if ent else None
    if t == "regulatory":
        return bool(e) and e["kind"] == "authority"
    if t in ("official-postmortem", "vendor-status"):
        op = str(dossier.get("operatorShort") or dossier.get("operator") or "").lower()
        return bool(e) and e["kind"] == "organisation" and any(n.lower() in op for n in e["names"])
    if t == "party-statement":
        return bool(e)
    return False


def primary_refs(dossier: dict, registry: dict) -> list:
    return [i for i, r in enumerate(dossier.get("references") or [])
            if r.get("type") in PRIMARY_TYPES and ref_passes(dossier, r, registry)]


def primary_count(dossier: dict, registry: dict) -> int:
    return len(primary_refs(dossier, registry))


def official_ok(dossier: dict, registry: dict) -> bool:
    return any(r.get("type") in OFFICIAL_TYPES and ref_passes(dossier, r, registry)
               for r in dossier.get("references") or [])


def checks(dossier: dict, registry: dict, ctx: dict = None) -> list:
    """Failure lines for V1–V9 and V12–V15 (§10.6). V6, V7 and V9 apply to Verified dossiers; V12 and V14 need
    `ctx` from load_ctx(). V10 and V11 run their own gates, so `incidents_verify.py check` reports them."""
    slug, out = dossier.get("slug", "?"), []
    src = dossier.get("sourcing") or {}
    lv = str(src.get("lastVerified", ""))
    if not _LV_RE.match(lv):
        out.append(f"{slug} V1 lastVerified '{lv}' is neither a date nor the seed marker")
    refs = dossier.get("references") or []
    for i, r in enumerate(refs):
        if r.get("type") not in VOCAB:
            out.append(f"{slug} V2 references[{i}] type '{r.get('type')}' not in the vocabulary")
        elif r.get("type") in PRIMARY_TYPES and not ref_passes(dossier, r, registry):
            h = host_path(r.get("url", "")).split("/")[0]
            ent = resolve_publisher(r.get("url", ""), r, registry)
            why = (f"host {h} not in _publishers.json" if not ent else
                   f"{ent} not registered for operator '{dossier.get('operatorShort', '')}'")
            out.append(f"{slug} V3 references[{i}] {r.get('type')} {h}: {why}")
    stored, derived = bool(src.get("officialPostmortem")), official_ok(dossier, registry)
    if stored != derived:
        out.append(f"{slug} V4 officialPostmortem {str(stored).lower()}, derived {str(derived).lower()}")
    if derived_state(dossier) != "seed" and not primary_refs(dossier, registry):
        ps = src.get("primarySearch") or {}
        if not (len(ps.get("routes") or []) >= 3 and ps.get("decision")):
            out.append(f"{slug} V5 no confirmed primary reference and no primarySearch")
    if "referenceCount" in src:
        out.append(f"{slug} V8 sourcing.referenceCount present")
    s, want = src.get("state"), derived_state(dossier)
    if s != want:
        out.append(f"{slug} V15 sourcing.state '{s}', expected '{want}'")
    if len(str(dossier.get("operatorShort") or "")) > 18:
        out.append(f"{slug} V13 operatorShort '{dossier.get('operatorShort')}' longer than 18 characters")
    if want == "verified":
        out += _verified_checks(dossier, registry)
    if ctx is not None:
        if slug not in ctx["coords"]:
            out.append(f"{slug} V12 no INCIDENT_COORDS entry")
        if slug not in ctx["cluster"]:
            out.append(f"{slug} V12 no _cluster.json point")
        if slug not in ctx["chunks"]:
            out.append(f"{slug} V12 no chunks in incidents-chunks.jsonl")
        for item in ctx["open_queue"].get(slug, []):
            out.append(f"{slug} V14 open queue item without a decision line: {item}")
    return out


# ---- V6, V7, V9 (Verified only), V12, V14 context -------------------------------------------------------------

PROCESS_NOTE_RE = re.compile(r"unverified|not re-verified|not verified|not re-fetched|could not be verified|"
                             r"not independently|crawl-cited|\(flagged\)|not fetch-verified|unconfirmed", re.I)
REQUEST_RE = re.compile(r"^R[0-9]{3,4}$")
METHOD = "primary-source check, one claim at a time (PRD-Q09 §12.2)"


def _claims(dossier: dict):
    for name in ("sequenceOfEvents", "metrics"):
        for i, x in enumerate(dossier.get(name) or []):
            yield name, i, x


def _verified_checks(dossier: dict, registry: dict) -> list:
    slug, out = dossier.get("slug", "?"), []
    n_refs = len(dossier.get("references") or [])
    for name, i, x in _claims(dossier):
        refs = x.get("refs")
        if not refs or any(not isinstance(k, int) or k < 0 or k >= n_refs for k in refs):
            out.append(f"{slug} V6 {name}[{i}] has no refs or an index outside references")
        if PROCESS_NOTE_RE.search(str(x.get("source", ""))):
            out.append(f"{slug} V7 {name}[{i}] source carries a process note")
    src = dossier.get("sourcing") or {}
    v = src.get("verification") or {}
    n_claims = sum(1 for _ in _claims(dossier))
    passing = set(primary_refs(dossier, registry))
    if v.get("date") != src.get("lastVerified"):
        out.append(f"{slug} V9 verification.date {v.get('date')} is not lastVerified {src.get('lastVerified')}")
    if v.get("method") != METHOD:
        out.append(f"{slug} V9 verification.method is not the stated method")
    if not str(v.get("reviewer", "")).strip():
        out.append(f"{slug} V9 verification.reviewer is empty")
    if not REQUEST_RE.match(str(v.get("request", ""))):
        out.append(f"{slug} V9 verification.request '{v.get('request')}' does not match R<nnn>")
    if int((v.get("claims") or {}).get("checked", -1)) < n_claims:
        out.append(f"{slug} V9 claims.checked below {n_claims} (events + metrics)")
    pr = v.get("primaryRefs") or []
    if not set(pr) <= passing:
        out.append(f"{slug} V9 primaryRefs {sorted(set(pr) - passing)} do not pass V3 with a primary type")
    if not pr and not (len((src.get("primarySearch") or {}).get("routes") or []) >= 3):
        out.append(f"{slug} V9 primaryRefs empty without an accepted primarySearch")
    return out


def _open_queue(text: str) -> dict:
    """Items under "Internal contradictions" without a decision line or with status open, by slug (§10.8)."""
    sec = re.split(r"^### Internal contradictions between fields or sources$", text, flags=re.M)
    if len(sec) < 2:
        return {}
    body = re.split(r"^##", sec[1], flags=re.M)[0]
    out = {}
    for item in re.split(r"^- ", body, flags=re.M)[1:]:
        m = re.match(r"\*\*([a-z0-9-]+)\*\*", item)
        if not m:
            continue
        decided = re.search(r"^  - Decision R[0-9]{3,4} ", item, re.M)
        done = re.search(r"^  - Status: done v", item, re.M)
        if not (decided and done):
            out.setdefault(m.group(1), []).append(" ".join(item.split())[:80])
    return out


def load_ctx(root: str = None) -> dict:
    root = root or ROOT
    d = os.path.join(root, "data/incidents")
    builder = open(os.path.join(root, "tools/build-incidents.py"), encoding="utf-8").read()
    block = builder.split("INCIDENT_COORDS = {", 1)[1].split("\n}", 1)[0]
    chunks = set()
    for line in open(os.path.join(d, "incidents-chunks.jsonl"), encoding="utf-8"):
        if line.strip():
            chunks.add(json.loads(line)["slug"])
    return {
        "coords": set(re.findall(r'^\s*"([a-z0-9-]+)":', block, re.M)),
        "cluster": {x["slug"] for x in json.load(open(os.path.join(d, "_cluster.json"), encoding="utf-8"))["incidents"]},
        "chunks": chunks,
        "open_queue": _open_queue(open(os.path.join(d, "_review-queue.md"), encoding="utf-8").read()),
    }


# ---- the incident-verification record (tools/owner_decisions.py record incident-verification <slug>) ------------

def _path(slug: str, root: str = None) -> str:
    if not re.match(r"^[a-z0-9-]+$", slug or ""):
        raise ValueError(f"bad slug {slug!r}")
    return os.path.join(root or ROOT, "data/incidents", slug + ".json")


def _rec_load(slug: str) -> dict:
    return json.load(open(_path(slug), encoding="utf-8"))


def _rec_save(slug: str, d: dict) -> None:
    p = _path(slug)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
    os.replace(tmp, p)


def _rec_precondition(slug: str) -> list:
    """`incidents_verify.py check <slug>` must pass on the record as it would be written; V6/V7 always apply here."""
    if not os.path.exists(_path(slug)):
        return [f"no dossier data/incidents/{slug}.json"]
    d = _rec_load(slug)
    reg = load_registry()
    probs = [f for f in checks(d, reg, ctx=load_ctx()) if f.split()[1] not in ("V8", "V9", "V15")]
    probs += [f for f in _verified_checks(d, reg) if f.split()[1] in ("V6", "V7")]
    return probs


def _rec_apply(before: dict, args: dict) -> dict:
    import copy
    import datetime
    d = copy.deepcopy(before)
    src = d.setdefault("sourcing", {})
    reviewer = str(args.get("reviewer", "")).strip()
    if not reviewer:
        raise ValueError("--set reviewer=<who> is required")
    try:
        counts = {k: int(args[k]) for k in ("checked", "corrected", "struck")}
    except (KeyError, ValueError):
        raise ValueError("--set checked=n --set corrected=n --set struck=n are required integers")
    date = args.get("date") or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date):
        raise ValueError(f"date {date!r} is not YYYY-MM-DD")
    old = src.get("verification")
    if old and str(args.get("restamp", "")).lower() not in ("1", "true", "yes"):
        raise ValueError("already verified; pass --set restamp=1 to replace the record")
    pr = [int(x) for x in str(args.get("primary-refs", args.get("primaryRefs", ""))).split(",") if x.strip()]
    rec = {"date": date, "method": METHOD, "reviewer": reviewer, "request": args["request"],
           "claims": counts, "primaryRefs": pr}
    if old:
        prev = old.pop("previous", [])
        rec["previous"] = prev + [old]
    src["verification"] = rec
    src["lastVerified"] = date
    src["state"] = "verified"
    src.pop("referenceCount", None)
    bad = [f for f in checks(d, load_registry()) if f.split()[1] in ("V6", "V7", "V9", "V15")]
    if bad:
        raise ValueError("record would fail: " + "; ".join(bad))
    return d


RECORD_KINDS = {
    "incident-verification": {"precondition": _rec_precondition, "apply": _rec_apply,
                              "load": _rec_load, "save": _rec_save},
}


def load_dossiers(root: str = None) -> list:
    root = root or ROOT
    out = []
    for f in sorted(glob.glob(os.path.join(root, "data/incidents/*.json"))):
        if not os.path.basename(f).startswith("_"):
            out.append(json.load(open(f, encoding="utf-8")))
    return out


def dump(root: str = None) -> dict:
    root = root or ROOT
    reg_path = os.path.join(root, "data/incidents/_publishers.json")
    reg = load_registry(reg_path if os.path.exists(reg_path) else None)
    out = {}
    for d in load_dossiers(root):
        out[d["slug"]] = {
            "state": (d.get("sourcing") or {}).get("state"), "derived": derived_state(d),
            "lastVerified": (d.get("sourcing") or {}).get("lastVerified"),
            "sources": len(d.get("references") or []), "primaryCount": primary_count(d, reg),
            "officialStored": bool((d.get("sourcing") or {}).get("officialPostmortem")),
            "officialDerived": official_ok(d, reg), "failures": checks(d, reg),
        }
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] != "dump":
        sys.exit("usage: incident_rules.py dump [--root <dir>]")
    r = a[a.index("--root") + 1] if "--root" in a else None
    print(json.dumps(dump(r), ensure_ascii=False, indent=1))
