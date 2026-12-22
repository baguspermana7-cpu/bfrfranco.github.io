"""Shared incident-dossier rules (PRD-Q09 owns this module and the field `sourcing.state`, coordinator decision D12).

Stage 1 (2026-11-13, for PRD-Q03 RV12): the dossier state only.
Stage 2 (2026-12-22, PRD-Q09 Phase A, v3.145.0): `sourcing.state` is written into every dossier (T-2); the publisher
registry `data/incidents/_publishers.json` (§10.3) and the FR-5 rules (resolve_publisher, primary_refs, official_ok)
live here once, and the builder, the gate and PRD-Q03/Q18 import them. V1–V5, V8 and V15 are implemented; the
verification record (V6, V7, V9) and `incidents_verify.py` land with T-5.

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


def checks(dossier: dict, registry: dict) -> list:
    """Failure lines for V1–V5, V8 and V15 (Phase A subset; the record checks land with T-5)."""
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
    return out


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
