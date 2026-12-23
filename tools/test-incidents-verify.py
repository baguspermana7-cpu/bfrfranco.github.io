#!/usr/bin/env python3
"""PRD-Q09 unit tests U1–U10, U14 for tools/lib/incident_rules.py, tools/incidents_verify.py and the
`incident-verification` record kind of tools/owner_decisions.py.

  python3 tools/test-incidents-verify.py      exit 1 on any failure

The record tests (U8, U9) run in a temporary copy of the tools and data/incidents, never on the real tree.
"""
import copy
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "lib"))
import incident_rules as R  # noqa: E402

fails = []


def ok(name, cond, detail=""):
    print(("  ✓ " if cond else "  ✗ ") + name + ("" if cond else f"  — {detail}"))
    if not cond:
        fails.append(name)


def raises(fn):
    try:
        fn()
        return False
    except ValueError:
        return True


reg = R.load_registry()
base = json.load(open(os.path.join(ROOT, "data/incidents/aws-ebs-ec2-rds-us-east-1-2011.json"), encoding="utf-8"))

# U1 state for the three forms and a bad form
seed = copy.deepcopy(base); seed["sourcing"].update(lastVerified="2026-08-02 " + R.SEED_MARKER, state="seed")
leg = copy.deepcopy(base); leg["sourcing"].update(lastVerified="2026-08-01", state="legacy")
ver = copy.deepcopy(leg); ver["sourcing"].update(state="verified", verification={"date": "2026-08-01"})
bad = copy.deepcopy(leg); bad["sourcing"]["lastVerified"] = "Aug 2026"
ok("U1 seed / legacy / verified derive from the record", (R.state(seed), R.state(leg), R.state(ver)) == ("seed", "legacy", "verified"))
ok("U1 a bad lastVerified form fails V1", any(" V1 " in f for f in R.checks(bad, reg)))

# U2 vocabulary rejects `official`
v2 = copy.deepcopy(leg); v2["references"][0]["type"] = "official"
ok("U2 type 'official' fails V2", any(" V2 " in f for f in R.checks(v2, reg)))

# U3 publisher resolution: prefix, archive URL, mirror with publisher, unregistered host
ok("U3 prefix", R.resolve_publisher("https://aws.amazon.com/message/65648/", {}, reg) == "aws")
ok("U3 archive URL resolves to the archived page", R.resolve_publisher(
    "https://web.archive.org/web/20110430/https://aws.amazon.com/message/65648/", {}, reg) == "aws")
ok("U3 mirror with publisher", R.resolve_publisher("https://www.msxfaq.de/x.pdf", {"mirror": True, "publisher": "microsoft"}, reg) == "microsoft")
ok("U3 unregistered host", R.resolve_publisher("https://www.idcnova.com/news/x", {}, reg) is None)

# U4 derived officialPostmortem for regulatory, vendor-status, party-statement
def pm(t, url, op="AWS"):
    return R.official_ok({"operatorShort": op, "references": [{"type": t, "url": url}]}, reg)
ok("U4 regulatory on an authority counts", pm("regulatory", "https://www.korea.kr/briefing/x"))
ok("U4 vendor-status on the operator counts", pm("vendor-status", "https://health.aws.amazon.com/x") or pm("vendor-status", "https://aws.amazon.com/message/1"))
ok("U4 party-statement never counts", not pm("party-statement", "https://aws.amazon.com/message/1"))

# U5 escaped title in the marker label
spec = importlib.util.spec_from_file_location("bi", os.path.join(ROOT, "tools", "build-incidents.py"))
bi = importlib.util.module_from_spec(spec); spec.loader.exec_module(bi)
inc = {"slug": "x", "references": [{"title": '<img src=x onerror="alert(1)">'}]}
mk = bi._ref_marks(inc, {"refs": [0]}, "sequenceOfEvents", 0)
ok("U5 reference title is escaped in the marker label", "<img" not in mk and "&lt;img" in mk, mk)

# U6 brief lists every event and metric; U7 check names V6 on a missing refs
iv = importlib.util.spec_from_file_location("iv", os.path.join(ROOT, "tools", "incidents_verify.py"))
IV = importlib.util.module_from_spec(iv); iv.loader.exec_module(IV)
b = IV.brief(base)
n_ev, n_me = len(base.get("sequenceOfEvents") or []), len(base.get("metrics") or [])
ok("U6 brief lists every event and metric", all(f"sequenceOfEvents[{i}]" in b for i in range(n_ev))
   and all(f"metrics[{i}]" in b for i in range(n_me)), f"{n_ev} events {n_me} metrics")
u7 = copy.deepcopy(ver); u7["sourcing"]["lastVerified"] = "2026-08-01"
ok("U7 check names V6 on a missing refs", any(" V6 sequenceOfEvents[0]" in f for f in R.checks(u7, reg)))


# U8 / U9 in a temporary tree
def tree():
    t = tempfile.mkdtemp(prefix="q09-u8-")
    os.makedirs(os.path.join(t, "tools", "lib"))
    for f in ("tools/owner_decisions.py", "tools/lib/incident_rules.py", "tools/build-incidents.py"):
        shutil.copy(os.path.join(ROOT, f), os.path.join(t, f))
    shutil.copytree(os.path.join(ROOT, "data/incidents"), os.path.join(t, "data/incidents"),
                    ignore=shutil.ignore_patterns("*.npz"))
    os.makedirs(os.path.join(t, "documentation/product-transformation"))
    return t


def record(t, slug, *sets):
    cmd = [sys.executable, os.path.join(t, "tools/owner_decisions.py"), "record", "incident-verification", slug,
           "--request", "R198"] + [x for s in sets for x in ("--set", s)]
    r = subprocess.run(cmd, capture_output=True, text=True, env=dict(os.environ, OWNER_DECISIONS_PLUGINS=""))
    return r.returncode, r.stdout + r.stderr


SLUG = "aws-ebs-ec2-rds-us-east-1-2011"
t = tree()
try:
    p = os.path.join(t, "data/incidents", SLUG + ".json")
    before = open(p, "rb").read()
    code, out = record(t, SLUG, "reviewer=Owner", "checked=40", "corrected=0", "struck=0", "primary-refs=0")
    ok("U8 the record refuses on a failing check (no refs on events) and writes nothing",
       code == 1 and open(p, "rb").read() == before and f"refused: {SLUG}: {SLUG} V6" in out
       and "Traceback" not in out, f"exit {code}: {out[-200:]}")
    d = json.loads(before)
    d["sourcing"]["referenceCount"] = 4  # removed from every dossier in v3.146.0; plant it so U9 can fail
    for _, _, x in R._claims(d):
        x["refs"] = [0]
        x["source"] = "aws.amazon.com/message/65648"
    open(p, "w", encoding="utf-8").write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
    n = sum(1 for _ in R._claims(d))
    code, out = record(t, SLUG, "reviewer=Owner", f"checked={n}", "corrected=1", "struck=0", "primary-refs=0",
                       "date=2026-12-23")
    after = json.load(open(p, encoding="utf-8"))
    s = after["sourcing"]
    ok("U9 the record sets state verified, writes verification and removes referenceCount",
       code == 0 and s["state"] == "verified" and s["verification"]["reviewer"] == "Owner"
       and s["lastVerified"] == "2026-12-23" and "referenceCount" not in s and R.state(after) == "verified",
       f"exit {code}: {out[-300:]}")
    others = {k: v for k, v in after.items() if k != "sourcing"}
    ok("U9 nothing outside sourcing changed", others == {k: v for k, v in d.items() if k != "sourcing"})
    code, out = record(t, SLUG, "reviewer=Owner", f"checked={n}", "corrected=0", "struck=0", "primary-refs=0")
    ok("U9 a second record without restamp is refused", code != 0, f"exit {code}")
    code, out = record(t, SLUG, "reviewer=Owner", f"checked={n}", "corrected=0", "struck=0", "primary-refs=0",
                       "restamp=1", "date=2026-12-24")
    s = json.load(open(p, encoding="utf-8"))["sourcing"]
    ok("U9 restamp keeps the old record under previous[]", code == 0 and s["verification"]["date"] == "2026-12-24"
       and s["verification"]["previous"][0]["date"] == "2026-12-23", f"exit {code}: {out[-200:]}")
    code, out = record(t, "../etc", "reviewer=Owner", "checked=1", "corrected=0", "struck=0")
    ok("U8 a bad slug is refused", code != 0, f"exit {code}")
finally:
    shutil.rmtree(t, ignore_errors=True)

# U10 round trip keeps every untouched dossier byte-identical
diff = []
for d in R.load_dossiers():
    p = os.path.join(ROOT, "data/incidents", d["slug"] + ".json")
    if open(p, encoding="utf-8").read() != json.dumps(d, indent=1, ensure_ascii=False) + "\n":
        diff.append(d["slug"])
ok("U10 every dossier survives load + dump byte-identical (F15)", not diff, ", ".join(diff[:5]))

# U14 state() raises on each V15 mismatch; a missing field is a V15 check failure (delivery note deviation 2)
s1 = copy.deepcopy(leg); s1["sourcing"]["state"] = "seed"
s2 = copy.deepcopy(leg); s2["sourcing"]["state"] = "verified"
s3 = copy.deepcopy(leg); s3["sourcing"].pop("state")
ok("U14 seed without the marker raises", raises(lambda: R.state(s1)))
ok("U14 verified without a record raises", raises(lambda: R.state(s2)))
ok("U14 a missing field fails V15", any(" V15 " in f for f in R.checks(s3, reg)))

print(f"INCIDENTS VERIFY UNIT — {'PASS' if not fails else 'FAIL'} ({len(fails)} failed)")
sys.exit(1 if fails else 0)
