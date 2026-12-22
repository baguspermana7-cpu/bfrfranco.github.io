#!/usr/bin/env python3
"""test-relations-lib.py — PRD-Q01 unit tests U1-U19 for tools/relations_lib.py and tools/build-relations.py.

Plain asserts against the real repo inventory (journal, dossiers, explain DB, tool pages) with in-memory relation
files; CLI refusals run against a scratch tree of symlinks so the real data/relations.json is never touched.
Exit 1 on the first failing group, naming it.
"""
import copy
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import relations_lib as RL  # noqa: E402

ROOT = RL.ROOT
_spec = importlib.util.spec_from_file_location("build_relations", os.path.join(HERE, "build-relations.py"))
BR = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(BR)

SITE = RL.Site(ROOT)
REAL = RL.load()
RESULTS = []


def case(name):
    def deco(fn):
        try:
            fn()
            RESULTS.append((name, True, ""))
        except AssertionError as e:
            RESULTS.append((name, False, str(e) or "assertion failed"))
        except Exception as e:  # noqa: BLE001 — a crash is a failure of that case, named
            RESULTS.append((name, False, f"{type(e).__name__}: {e}"))
        return fn
    return deco


def base():
    r = RL.skeleton()
    r["nodes"]["tools"] = copy.deepcopy(REAL["nodes"]["tools"])
    return r


Q7 = "Two Tier III data centers, both validated against the same topology standard"


def edge(i, frm, to, status="proposed", **kw):
    e = {"id": f"rel-{i:04d}", "from": frm, "to": to, "kind": RL.parse_node(to)[0], "status": status,
         "proposedBy": "test", "proposedOn": "2026-12-22", "evidence": [{"page": "article-7.html", "quote": Q7}]}
    if status != "proposed":
        e.update(decidedBy="owner", decidedOn="2026-12-22", request="R198")
    e.update(kw)
    return e


def errs_of(rel):
    return RL.validate(rel, site=SITE, root=ROOT)[0]


def has(errs, prefix):
    return any(e.startswith(prefix) for e in errs)


@case("U1 skeleton and the committed file validate with 0 errors")
def _():
    assert errs_of(base()) == [], errs_of(base())
    assert errs_of(REAL) == [], errs_of(REAL)[:3]
    assert len(REAL["nodes"]["tools"]) == 32 and "cx-calculator" not in {t["id"] for t in REAL["nodes"]["tools"]}


@case("U2 V1 unknown schema; malformed JSON names line and column")
def _():
    r = base(); r["schema"] = "rz-relations/0"
    assert has(errs_of(r), "V1")
    d = tempfile.mkdtemp(dir=os.path.expanduser("~/.cache"))
    try:
        p = os.path.join(d, "r.json"); open(p, "w").write('{"schema": "rz-relations/1",\n "edges": [}')
        try:
            RL.load(p); assert False, "malformed JSON loaded"
        except RL.RelationsError as e:
            assert "line 2" in str(e), str(e)
    finally:
        shutil.rmtree(d)


@case("U3 V2 duplicate id")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor"), edge(1, "article:article-7", "tool:pue-calculator")]
    assert has(errs_of(r), "V2")


@case("U4 V3 bad node ref; V4 unknown node")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "page:x")]
    assert has(errs_of(r), "V3")
    r["edges"] = [edge(1, "article:article-999", "tool:tier-advisor"), edge(2, "article:article-7", "incident:no-such"),
                  edge(3, "article:article-7", "term:no-such-term")]
    assert sum(e.startswith("V4") for e in errs_of(r)) == 3, errs_of(r)


@case("U5 V5 pair not allowed; kind must equal the target kind")
def _():
    r = base(); r["edges"] = [edge(1, "tool:tier-advisor", "article:article-7")]
    assert has(errs_of(r), "V5")
    e = edge(2, "article:article-7", "tool:tier-advisor"); e["kind"] = "term"; r["edges"] = [e]
    assert has(errs_of(r), "V5")


@case("U6 V6 duplicate pair across statuses; V7 bad status")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor"),
                              edge(2, "article:article-7", "tool:tier-advisor", status="rejected")]
    assert has(errs_of(r), "V6")
    r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", status="maybe")]
    assert has(errs_of(r), "V7")


@case("U7 V8 decision without a record; V9 proposed record carrying a decision; V10 why text; V11 quote length")
def _():
    e = edge(1, "article:article-7", "tool:tier-advisor", status="accepted"); del e["request"]
    r = base(); r["edges"] = [e]; assert has(errs_of(r), "V8")
    e = edge(1, "article:article-7", "tool:tier-advisor", status="accepted", decidedBy="someone"); r["edges"] = [e]
    assert has(errs_of(r), "V8")
    e = edge(1, "article:article-7", "tool:tier-advisor"); e["decidedBy"] = "owner"; r["edges"] = [e]
    assert has(errs_of(r), "V9")
    for bad in ("x" * 91, "Great tool!", "line\nbreak", "tool ✅"):
        r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", why=bad)]
        assert has(errs_of(r), "V10"), bad
    e = edge(1, "article:article-7", "tool:tier-advisor"); e["evidence"] = [{"page": "article-7.html", "quote": "short"}]
    r["edges"] = [e]; assert has(errs_of(r), "V11")


@case("U8 V12 caps; V13 registry (url, excluded peer page, access, category)")
def _():
    r = base()
    tools = ["tier-advisor", "pue-calculator", "capex-calculator", "opex-calculator"]
    r["edges"] = [edge(i, "article:article-7", "tool:" + t, status="accepted") for i, t in enumerate(tools, 1)]
    assert has(errs_of(r), "V12")
    r = base(); r["nodes"]["tools"][0]["url"] = "wrong.html"; assert has(errs_of(r), "V13")
    r = base(); r["nodes"]["tools"].append(dict(r["nodes"]["tools"][1], id="cx-calculator", url="cx-calculator.html"))
    assert any("excluded" in e for e in errs_of(r))
    r = base(); r["nodes"]["tools"][1]["access"] = "root"; assert any("access" in e for e in errs_of(r))
    r = base(); r["nodes"]["tools"][1]["incidentCategories"] = ["volcano"]; assert has(errs_of(r), "V13")


@case("U9 A2T: 'NFPA 2001' x2 + 'clean agent' x1 scores 3x2 + 2x1 = 8, quote holds the keyword")
def _():
    r = base()
    for t in r["nodes"]["tools"]:
        t["keywords"] = ["NFPA 2001", "clean agent"] if t["id"] == "fire-calculator" else ["zzzz-none"]
    text = ("The room is protected under NFPA 2001. A clean agent discharge needs a tight room. "
            "We sized it again to NFPA 2001 after the change.")
    got = BR.propose_a2t(r, SITE, "article-7", text)
    assert got and got[0][0] == "tool:fire-calculator", got
    assert "score=8" in got[0][1], got[0][1]
    assert "NFPA 2001" in got[0][2][0]["quote"]
    assert BR.propose_a2t(r, SITE, "article-7", "Nothing to see here at all, only prose.") == []


@case("U10 A2I: a site code proposes its dossier; the operator name alone never does")
def _():
    r = base()
    got = BR.propose_a2i(r, SITE, "article-7", "The LD8 outage in London showed what one UPS can do to two feeds.")
    assert any(to == "incident:equinix-ld8-london-ups-2020" and "A2I-a" in why for to, why, _ in got), got
    assert BR.propose_a2i(r, SITE, "article-7", "Equinix grew revenue again this year across its campuses.") == []


@case("U11 T2I needs a shared category and a keyword in an FMEA text; A2W drops a term found in >18 articles")
def _():
    t = {"id": "fire-calculator", "keywords": ["suppression"], "incidentCategories": ["fire"]}
    got = BR.propose_t2i(base(), SITE, t)
    for to, why, ev in got:
        d = SITE.dossiers[to.split(":")[1]]
        assert "fire" in d["category"], to
        assert RL.evidence_holds(SITE, ev[0]), ev
    assert BR.propose_t2i(base(), SITE, dict(t, incidentCategories=[])) == []
    key = next(k for k, e in SITE.terms.items() if e.get("link") and e["t"].lower() == "2n redundancy") if any(
        e.get("t", "").lower() == "2n redundancy" for e in SITE.terms.values()) else next(k for k, e in SITE.terms.items() if e.get("link"))
    name = SITE.terms[key]["t"]
    ids = sorted(SITE.articles)
    texts = {a: (f"{name} matters. {name} again." if i < 19 else "plain words only here") for i, a in enumerate(ids)}
    res = BR.propose_a2w_all(base(), SITE, texts)
    assert not any(to == "term:" + key for rows in res.values() for to, _, _ in rows), "generic term proposed"
    texts = {a: (f"{name} matters. {name} again." if i < 3 else "plain words only here") for i, a in enumerate(ids)}
    res = BR.propose_a2w_all(base(), SITE, texts)
    assert sum(any(to == "term:" + key for to, _, _ in rows) for rows in res.values()) == 3
    assert all(len(v) <= 8 for v in res.values())


def scratch_tree(rel):
    """Symlinked copy of what the CLI reads; data/relations.json is a real file."""
    d = tempfile.mkdtemp(prefix="rel-u-", dir=os.path.expanduser("~/.cache"))
    os.makedirs(os.path.join(d, "data")); os.makedirs(os.path.join(d, "js")); os.makedirs(os.path.join(d, "tools"))
    os.makedirs(os.path.join(d, "css"))
    for rel_p in ("data/journal.json", "data/incidents", "js/rz-explain-db.js", "js/rz-feature-flags.js", "auth.js",
                  "glossary.html", "tools/build-incidents.py", "css/rz-related.css"):
        os.symlink(os.path.join(ROOT, rel_p), os.path.join(d, rel_p))
    for f in os.listdir(ROOT):
        if f.endswith(".html") and not os.path.exists(os.path.join(d, f)):
            os.symlink(os.path.join(ROOT, f), os.path.join(d, f))
    RL.save(rel, path=os.path.join(d, RL.REL_PATH))
    return d


def cli(d, *args):
    p = subprocess.run([sys.executable, os.path.join(HERE, "build-relations.py"), "--root", d, *args],
                       capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def sha(d):
    return hashlib.sha256(open(os.path.join(d, RL.REL_PATH), "rb").read()).hexdigest()


@case("U12 decide refuses without --request (exit 2), on drifted evidence (exit 1), and leaves the file byte-identical")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor"),
                              edge(2, "article:article-7", "tool:pue-calculator",
                                   evidence=[{"page": "article-7.html", "quote": "this sentence is not in the article at all"}])]
    d = scratch_tree(r)
    try:
        h = sha(d)
        code, out = cli(d, "decide", "--accept", "rel-0001", "--by", "owner")
        assert code == 2 and sha(d) == h, (code, out)
        code, out = cli(d, "decide", "--accept", "rel-0002", "--by", "owner", "--request", "R198")
        assert code == 1 and "no longer verbatim" in out and sha(d) == h, (code, out)
        code, out = cli(d, "decide", "--accept", "rel-0009", "--by", "owner", "--request", "R198")
        assert code == 1 and sha(d) == h, (code, out)
        code, out = cli(d, "decide", "--accept", "rel-0001", "--by", "owner", "--request", "R198")
        assert code == 0, out
        got = RL.load(os.path.join(d, RL.REL_PATH))["edges"][0]
        assert got["status"] == "accepted" and got["request"] == "R198" and got["decidedBy"] == "owner"
    finally:
        shutil.rmtree(d)


@case("U13 renderers escape every text they print")
def _():
    r = base()
    r["nodes"]["tools"][0]["label"] = 'Evil <script>alert(1)</script> "x"'
    tid = r["nodes"]["tools"][0]["id"]
    r["edges"] = [edge(1, "article:article-7", "tool:" + tid, status="accepted", why="a <b>bold</b> & claim")]
    html_out = RL.render_article_block(r, "article-7", site=SITE)
    assert "<script>" not in html_out and "&lt;script&gt;" in html_out and "&lt;b&gt;" in html_out and "&amp;" in html_out


@case("U14 contract: readers see accepted edges only; schema is rz-relations/1")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", status="accepted"),
                              edge(2, "article:article-7", "tool:pue-calculator"),
                              edge(3, "article:article-7", "tool:capex-calculator", status="rejected")]
    assert [e["id"] for e in RL.accepted_edges(r)] == ["rel-0001"]
    assert RL.SCHEMA == "rz-relations/1" and REAL["schema"] == RL.SCHEMA
    rows = RL.edges_for_page(r, "tool:tier-advisor")
    assert [e["id"] for e in rows["article"]] == ["rel-0001"]


@case("U15 retire only an accepted edge; an exemption contradicting an accepted edge is V14")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor")]
    d = scratch_tree(r)
    try:
        h = sha(d)
        code, out = cli(d, "retire", "rel-0001", "--request", "R198", "--reason", "test")
        assert code == 1 and sha(d) == h, (code, out)
    finally:
        shutil.rmtree(d)
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", status="accepted")]
    r["exemptions"] = [{"node": "article:article-7", "kind": "tool", "reason": "no tool models this topic",
                        "decidedBy": "owner", "decidedOn": "2026-12-22", "request": "R198"}]
    assert has(errs_of(r), "V14")


@case("U16 a decider other than owner/delegate is refused (exit 2)")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor")]
    d = scratch_tree(r)
    try:
        h = sha(d)
        code, out = cli(d, "decide", "--accept", "rel-0001", "--by", "session", "--request", "R198")
        assert code == 2 and sha(d) == h, (code, out)
    finally:
        shutil.rmtree(d)


@case("U17 pending-review: recorded, removed by the first accept, V15 when it contradicts the data")
def _():
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor")]
    d = scratch_tree(r)
    try:
        code, out = cli(d, "pending", "--scope", "all", "--reason", "awaiting a decision in a test")
        assert code == 0, out
        n0 = len(RL.load(os.path.join(d, RL.REL_PATH))["pendingReview"])
        assert n0 == 36 + 32 + len(SITE.dossiers), n0
        code, out = cli(d, "decide", "--accept", "rel-0001", "--by", "delegate", "--request", "R198")
        assert code == 0, out
        pend = {p["node"] for p in RL.load(os.path.join(d, RL.REL_PATH))["pendingReview"]}
        assert "article:article-7" not in pend and "tool:tier-advisor" not in pend and len(pend) == n0 - 2
    finally:
        shutil.rmtree(d)
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", status="accepted")]
    r["pendingReview"] = [{"node": "tool:tier-advisor", "status": "pending-review", "recordedOn": "2026-12-22",
                           "reason": "awaiting a decision in a test"}]
    assert has(errs_of(r), "V15")


@case("U18 splice: idempotent, one marker pair, broken or doubled markers refused, strip removes the block")
def _():
    src = open(os.path.join(ROOT, "tier-advisor.html"), encoding="utf-8").read()
    r = base(); r["edges"] = [edge(1, "article:article-7", "tool:tier-advisor", status="accepted")]
    blk = RL.render_tool_block(r, "tier-advisor", site=SITE, eyebrow_n=RL.tool_eyebrow_n(src))
    assert "03 / Related" in blk and 'class="tool-ref"' not in blk
    once = RL.splice_tool(src, blk, RL.css_link("t"), "tier-advisor.html")
    twice = RL.splice_tool(once, blk, RL.css_link("t"), "tier-advisor.html")
    assert once == twice and once.count(RL.TOOL_START) == 1 and once.count('data-rz-rel="1"') == 1
    assert once.index(RL.TOOL_START) > once.index('<section class="tool-ref"')
    broken = once.replace(RL.TOOL_END, "", 1)
    try:
        RL.splice_tool(broken, blk, "", "tier-advisor.html"); assert False, "split markers accepted"
    except RL.RelationsError as e:
        assert "marker pair broken" in str(e)
    doubled = once.replace(RL.TOOL_END, RL.TOOL_END + RL.TOOL_START + RL.TOOL_END, 1)
    try:
        RL.splice_tool(doubled, blk, "", "tier-advisor.html"); assert False, "doubled markers accepted"
    except RL.RelationsError:
        pass
    art = open(os.path.join(ROOT, "article-7.html"), encoding="utf-8").read()
    ab = RL.render_article_block(r, "article-7", site=SITE)
    spliced = RL.splice_article(art, ab, RL.css_link("t"), "article-7.html")
    stripped = RL.strip_generated(spliced)
    assert RL.ART_START not in stripped and "rz-related.css" not in stripped and 'data-rz-rel' not in stripped


@case("U19 head CSS: a new marker pair lands before the site chrome block (sweep-site-chrome rule 6), else before </head>")
def _u19():
    chrome = '    <link rel="stylesheet" href="css/rz-chrome.css?v=1">\n    <script src="js/rz-chrome.js?v=1" defer></script>\n'
    src = "<html><head><title>x</title>\n" + chrome + "</head><body></body></html>"
    out = RL.splice_head_css(src, RL.css_link("t"), "x.html")
    assert out.index(RL.CSS_START) < out.index("css/rz-chrome.css"), "related CSS placed after the chrome block"
    assert out.count(RL.CSS_START) == 1 and RL.splice_head_css(out, RL.css_link("t"), "x.html") == out
    bare = RL.splice_head_css("<head><title>x</title></head>", RL.css_link("t"), "y.html")
    assert bare.index(RL.CSS_START) < bare.index("</head>")


def main():
    bad = [r for r in RESULTS if not r[1]]
    for name, ok, msg in RESULTS:
        print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" — {msg}"))
    print(f"{'FAIL' if bad else 'PASS'} test-relations-lib — {len(RESULTS) - len(bad)}/{len(RESULTS)}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
