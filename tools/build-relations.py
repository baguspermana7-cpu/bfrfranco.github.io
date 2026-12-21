#!/usr/bin/env python3
"""build-relations.py — PRD-Q01 relation file CLI (data/relations.json, schema rz-relations/1).

  --check                     validate + re-render every block in memory; exit 1 naming each stale page
  --apply                     validate; write article and tool-page blocks and their CSS links
  validate                    rules V1-V15 only
  seed-tools                  registry entries for tool-register pages not yet listed (never removes one)
  propose [--scope <node>|all] [--rules A2T,A2I,T2I,A2W]     append proposals (prints the count)
  report [--status S] [--scope <node>] [--format md|json] [--count]
  decide --accept ids --reject ids --by owner|delegate --request R<n>
  edit <id> --why "<text>"
  retire <id> --request R<n> --reason "<text>" [--by owner|delegate]
  exempt <node> --kind tool --reason "<text>" --request R<n> [--by owner|delegate]
  pending (<node> | --scope all) --reason "<text>"          bookkeeping: waiting for a decision (FR-8a)
  --render-fixture [--out DIR]                               article + tool page with fixture rows (L8 phase 0)
  fmt                                                        normalise formatting

Exit codes: 0 ok, 1 invalid / refused / stale (nothing written), 2 usage or IO.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import relations_lib as RL  # noqa: E402

ROOT = RL.ROOT
VERSION = "build-relations.py@1"


def die(code, msg):
    print(msg, file=sys.stderr)
    sys.exit(code)


def load_valid(root, *, strict=True):
    try:
        rel = RL.load(root=root)
    except FileNotFoundError:
        die(2, f"{RL.REL_PATH} missing")
    except RL.RelationsError as e:
        die(2, str(e))
    site = RL.Site(root)
    errs, warns = RL.validate(rel, site=site, root=root)
    for w in warns:
        print(w)
    if errs and strict:
        for e in errs:
            print(e, file=sys.stderr)
        die(1, f"{len(errs)} validation error(s); nothing written")
    return rel, site, errs


# ── render all pages (in memory) ───────────────────────────────────────────────────────────────────────────────────

def render_pages(rel, site, root):
    """{path: new_html} for every journal page and every registered tool page."""
    out = {}
    token = RL.css_token(root)
    link = RL.css_link(token)
    for aid, a in sorted(site.articles.items()):
        p = os.path.join(root, a["url"])
        src = open(p, encoding="utf-8").read()
        block = RL.render_article_block(rel, aid, site=site)
        out[a["url"]] = RL.splice_article(src, block, link, a["url"])
    for t in sorted(rel["nodes"]["tools"], key=lambda t: t["id"]):
        p = os.path.join(root, t["url"])
        src = open(p, encoding="utf-8").read()
        block = RL.render_tool_block(rel, t["id"], site=site, eyebrow_n=RL.tool_eyebrow_n(src))
        out[t["url"]] = RL.splice_tool(src, block, link, t["url"])
    return out


def cmd_apply(root, check):
    rel, site, _ = load_valid(root)
    try:
        pages = render_pages(rel, site, root)
    except RL.RelationsError as e:
        die(1, f"refused: {e}")
    stale = []
    for page, new in pages.items():
        p = os.path.join(root, page)
        if open(p, encoding="utf-8").read() != new:
            stale.append(page)
            if not check:
                tmp = p + ".tmp"
                with open(tmp, "w", encoding="utf-8") as fh:
                    fh.write(new)
                os.replace(tmp, p)
    if check:
        if stale:
            for s in stale:
                print(f"STALE {s}")
            die(1, f"[build-relations] {len(stale)} page(s) differ from a fresh render; run --apply")
        n_acc = len(RL.accepted_edges(rel))
        print(f"[build-relations] CURRENT — {len(pages)} pages, {n_acc} accepted edge(s), "
              f"{len(rel['pendingReview'])} pending-review, {len(rel['exemptions'])} exempt")
    else:
        print(f"[build-relations] wrote {len(stale)} of {len(pages)} pages")


# ── seed-tools ─────────────────────────────────────────────────────────────────────────────────────────────────────

STOP = set("the and for from with by of to a an in on at vs your its their one two own each".split())


def tool_seed(root, page):
    src = open(os.path.join(root, page), encoding="utf-8").read()
    m = re.search(r"<h1[^>]*>(.*?)</h1>", src, re.S)
    h1 = re.sub(r'<span class="muted">.*?</span>', "", m.group(1), flags=re.S) if m else ""
    label = re.sub(r"\s+", " ", RL.html.unescape(re.sub(r"<[^>]+>", " ", h1))).strip()
    label = label[:1].upper() + label[1:]
    return label


def cmd_seed_tools(root):
    rel, site, _ = load_valid(root, strict=False)
    have = {t["id"] for t in rel["nodes"]["tools"]}
    added = 0
    for f in sorted(os.listdir(root)):
        if not f.endswith(".html"):
            continue
        tid = f[:-5]
        if tid in have or tid in RL.EXCLUDED_TOOLS:
            continue
        src = open(os.path.join(root, f), encoding="utf-8", errors="ignore").read()
        if '<section class="tool-ref"' not in src:
            continue
        label = tool_seed(root, f)
        kw = [w for w in re.findall(r"[A-Za-z0-9+.-]{3,}", label.lower()) if w not in STOP][:6] or [tid]
        rel["nodes"]["tools"].append({"id": tid, "url": f, "label": label, "access": site.page_access(tid),
                                      "keywords": kw, "incidentCategories": []})
        added += 1
    RL.save(rel, path=os.path.join(root, RL.REL_PATH))
    print(f"seed-tools: {added} added, {len(rel['nodes']['tools'])} in the registry")


# ── propose ────────────────────────────────────────────────────────────────────────────────────────────────────────

STD_RE = re.compile(r"^(NFPA|IEC|IEEE|TIA|ASHRAE|ISO|UL|EN|BS)\b")
FAIL_WORDS = r"(?:outage|fire|failure|incident|blackout|offline)"
GENERIC = set("""Data Center Centre Datacenter Fire Outage Failure Power Cloud Global Network Region Regional Campus
Facility Facilities Building Hall Site Services Service Cooling Electrical Grid Incident Event Blackout Loss
January February March April May June July August September October November December Nationwide Multiple
Platform Systems System Storage Control Plane Zone Zones Availability Internet Web Online Database Cable Subsea""".split())


def wb(term):
    return re.compile(r"(?<![A-Za-z0-9])" + re.escape(term) + r"(?![A-Za-z0-9])", re.I)


def quote_at(text, pos, length):
    """A verbatim quote (20-200 chars) holding text[pos:pos+length]: its sentence when short enough, else a window
    trimmed to word bounds."""
    starts = [m.end() for m in re.finditer(r"[.!?]\s+", text[:pos])]
    s = starts[-1] if starts else 0
    m = re.search(r"[.!?](\s|$)", text[pos + length:])
    e = pos + length + (m.start() + 1 if m else len(text) - pos - length)
    if e - s > 200:
        s = max(s, pos - 90)
        e = min(e, s + 200)
        if pos + length > e:
            s, e = max(0, pos + length - 200), pos + length
        while s < pos and text[s - 1:s] not in ("", " "):
            s += 1
        while e > pos + length and text[e:e + 1] not in ("", " "):
            e -= 1
    q = text[s:e].strip()
    if len(q) < 20:
        q = text[max(0, pos - 30):pos + length + 30].strip()
    return q[:200]


def existing_pairs(rel):
    return {(e["from"], e["to"]) for e in rel["edges"]}


def propose_a2t(rel, site, aid, text):
    found = []
    for t in rel["nodes"]["tools"]:
        score, best = 0, None
        for kw in t["keywords"]:
            hits = list(wb(kw).finditer(text))
            if not hits:
                continue
            w = 3 if STD_RE.match(kw) else 2 if " " in kw.strip() else 1
            c = min(len(hits), 3) * w
            score += c
            if best is None or c > best[0]:
                best = (c, kw, hits[0])
        if score >= 4:
            q = quote_at(text, best[2].start(), best[2].end() - best[2].start())
            found.append((score, t["id"], best[1], q))
    found.sort(key=lambda x: (-x[0], x[1]))
    return [("tool:" + tid, f"rule=A2T score={s} keyword=\"{kw}\"", [{"page": site.articles[aid]["url"], "quote": q}])
            for s, tid, kw, q in found[:3]]


def site_tokens(d):
    """Rule A2I-a tokens: a site code from dcName or title that mixes letters and digits ("SBG2", "LD8",
    "us-east-1"). Capitalised words were tried first and proposed "Virginia", "Active" and "Search" (v3.141.0
    dry run), so a plain word never counts; a unit ("48V", "100kW") or a year never counts either."""
    toks = set()
    for src in (d.get("dcName") or "", re.sub(r"\([^)]*\)", "", d.get("title") or "")):
        for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9-]{2,}", src):
            if (re.search(r"\d", w) and re.search(r"[A-Za-z]", w) and not re.fullmatch(r"(19|20)\d\d", w)
                    and not re.fullmatch(r"\d+(?:[.,]\d+)?\s*-?(?:k?V|kW|MW|GW|kVA|MVA|Hz|m|km|GB|TB|x)", w, re.I)
                    and not re.fullmatch(r"\d+-(?:second|minute|hour|day|week|month|year)s?", w, re.I)):
                toks.add(w)
    return toks


def _near(text, a_re, b_re, span=200):
    for m in a_re.finditer(text):
        lo, hi = max(0, m.start() - span), m.end() + span
        n = b_re.search(text, lo, hi)
        if n:
            return m, n
    return None


def propose_a2i(rel, site, aid, text):
    found = []
    for slug, d in site.dossiers.items():
        ops = [o for o in {d.get("operatorShort"), d.get("operator")} if o and len(o) >= 3]
        op_re = re.compile("|".join(r"(?<![A-Za-z0-9])" + re.escape(o) + r"(?![A-Za-z0-9])" for o in ops), re.I) if ops else None
        best = None
        for tok in sorted(site_tokens(d)):
            m = re.search(r"(?<![A-Za-z0-9-])" + re.escape(tok) + r"(?![A-Za-z0-9-])", text, re.I)
            if m:
                best = (10, "a", m)
                break
        city = (d.get("location") or {}).get("city")
        if not best and op_re and city:
            hit = _near(text, op_re, wb(city))
            if hit:
                best = (6, "b", hit[0])
        year = (d.get("date") or "")[:4]
        if not best and op_re and year:
            for m in op_re.finditer(text):
                win = text[max(0, m.start() - 200):m.end() + 200]
                if re.search(r"(?<!\d)" + year + r"(?!\d)", win) and re.search(FAIL_WORDS, win, re.I):
                    best = (3, "c", m)
                    break
        if best:
            m = best[2]
            q = quote_at(text, m.start(), m.end() - m.start())
            seed = " seed=1" if "seed" in str((d.get("sourcing") or {}).get("lastVerified", "")) else ""
            found.append((best[0], slug, f"rule=A2I-{best[1]} score={best[0]}{seed}", q))
    found.sort(key=lambda x: (-x[0], x[1]))
    return [("incident:" + s, why, [{"page": site.articles[aid]["url"], "quote": q}]) for sc, s, why, q in found[:3]]


def propose_t2i(rel, site, tool):
    found = []
    cats = set(tool.get("incidentCategories") or [])
    if not cats:
        return []
    for slug, d in site.dossiers.items():
        if not cats & set(d.get("category") or []):
            continue
        matched, ev = set(), None
        for i, m in enumerate((d.get("fmea") or {}).get("modes") or []):
            for field in ("failureMode", "item"):
                val = m.get(field) or ""
                for kw in tool["keywords"]:
                    h = wb(kw).search(val)
                    if h:
                        matched.add(kw.lower())
                        if ev is None:
                            q = quote_at(val, h.start(), h.end() - h.start())
                            if q in val and len(q) >= 20:
                                ev = {"dossier": slug, "field": f"fmea.modes[{i}].{field}", "quote": q}
        if matched and ev:
            found.append((len(matched), slug, ev))
    found.sort(key=lambda x: (-x[0], x[1]))
    return [("incident:" + s, f"rule=T2I score={n}", [ev]) for n, s, ev in found[:6]]


def term_names(entry):
    names = [entry.get("t", "")] + list(entry.get("aliases") or [])
    return sorted({n for n in names if len(n) >= 4}, key=len, reverse=True)


def propose_a2w_all(rel, site, texts):
    """{aid: [(to, why, evidence)]} — needs every article's text for document frequency."""
    hits = {}
    for key, e in site.terms.items():
        if not e.get("link"):
            continue
        res = [wb(n) for n in term_names(e)]
        for aid, text in texts.items():
            n, first = 0, None
            for r in res:
                ms = list(r.finditer(text))
                n += len(ms)
                if ms and (first is None or ms[0].start() < first.start()):
                    first = ms[0]
            if n >= 2:
                hits.setdefault(key, {})[aid] = (n, first)
    df = {k: len(v) for k, v in hits.items()}
    out = {}
    for key, per in hits.items():
        if df[key] > 18:
            continue
        for aid, (n, m) in per.items():
            out.setdefault(aid, []).append((df[key], -n, key, m))
    res = {}
    for aid, rows in out.items():
        rows.sort()
        res[aid] = [("term:" + key, f"rule=A2W df={d} hits={-negn}",
                     [{"page": site.articles[aid]["url"], "quote": quote_at(texts[aid], m.start(), m.end() - m.start())}])
                    for d, negn, key, m in rows[:8]]
    return res


def cmd_propose(root, scope, rules):
    rel, site, _ = load_valid(root)
    rules = set((rules or "A2T,A2I,T2I,A2W").split(","))
    pairs = existing_pairs(rel)
    texts = {aid: RL.page_text(site, a["url"]) for aid, a in site.articles.items()}
    want = None if scope in (None, "all") else scope
    new = []

    def add(frm, to, why, ev):
        if (frm, to) in pairs:
            return
        ev = [x for x in ev if 20 <= len(x["quote"]) <= 200 and RL.evidence_holds(site, x)]
        if not ev:
            return
        pairs.add((frm, to))
        new.append({"id": None, "from": frm, "to": to, "kind": RL.parse_node(to)[0], "status": "proposed",
                    "proposedBy": f"{VERSION} {why}", "proposedOn": RL.today(), "evidence": ev})

    a2w = propose_a2w_all(rel, site, texts) if "A2W" in rules else {}
    for aid in sorted(site.articles):
        node = "article:" + aid
        if want and want != node and want != aid:
            continue
        if "A2T" in rules:
            for to, why, ev in propose_a2t(rel, site, aid, texts[aid]):
                add(node, to, why, ev)
        if "A2I" in rules:
            for to, why, ev in propose_a2i(rel, site, aid, texts[aid]):
                add(node, to, why, ev)
        for to, why, ev in a2w.get(aid, []):
            add(node, to, why, ev)
    if "T2I" in rules:
        for t in sorted(rel["nodes"]["tools"], key=lambda t: t["id"]):
            node = "tool:" + t["id"]
            if want and want != node:
                continue
            for to, why, ev in propose_t2i(rel, site, t):
                add(node, to, why, ev)
    for e in new:
        e["id"] = RL.next_id(rel)
        rel["edges"].append(e)
    errs, _ = RL.validate(rel, site=site, root=root)
    if errs:
        for e in errs:
            print(e, file=sys.stderr)
        die(1, "proposals would make the file invalid; nothing written")
    RL.save(rel, path=os.path.join(root, RL.REL_PATH))
    print(f"propose: {len(new)} new proposal(s)")


# ── report ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def cmd_report(root, status, scope, fmt, count):
    rel, site, _ = load_valid(root, strict=False)
    if status not in (None, "all") and status not in RL.STATUSES:
        die(2, f"unknown status {status!r}")
    rows = [e for e in rel["edges"] if status in (None, "all") or e["status"] == status]
    if scope:
        rows = [e for e in rows if scope in (e["from"], e["to"]) or e["from"].endswith(":" + scope)]

    def score(e):
        m = re.search(r"score=(\d+)|df=(\d+)", e.get("proposedBy", ""))
        return int(m.group(1) or -int(m.group(2))) if m else 0
    rows.sort(key=lambda e: (e["from"], -score(e), e["id"]))
    if count:
        print(len(rows))
        return
    if fmt == "json":
        print(json.dumps({"ok": True, "data": rows, "errors": []}, ensure_ascii=False, indent=1))
        return
    print("| id | from | to | rule/score | why | evidence quote | seed |")
    print("|---|---|---|---|---|---|---|")
    for e in rows:
        rule = e.get("proposedBy", "").replace(VERSION + " ", "")
        q = e["evidence"][0]["quote"].replace("|", "\\|")
        print(f"| {e['id']} | {e['from']} | {e['to']} | {rule} | {e.get('why', '')} | {q} | "
              f"{'yes' if 'seed=1' in rule else ''} |")


# ── decisions ──────────────────────────────────────────────────────────────────────────────────────────────────────

def _decider(by):
    if by not in RL.DECIDERS:
        die(2, "only the owner (or the main session under the owner's recorded delegation) decides relations")
    return by


def _request(req):
    if not req or not RL.REQ_RE.match(req):
        die(2, "--request R<nnn> is required")
    return req


def cmd_decide(root, accept, reject, by, request):
    by, request = _decider(by), _request(request)
    rel, site, _ = load_valid(root)
    ids_a = [i for i in (accept or "").split(",") if i]
    ids_r = [i for i in (reject or "").split(",") if i]
    if not ids_a and not ids_r:
        die(2, "nothing to decide")
    byid = {e["id"]: e for e in rel["edges"]}
    problems = []
    for i in ids_a + ids_r:
        if i not in byid:
            problems.append(f"{i}: no such edge")
        elif byid[i]["status"] != "proposed":
            problems.append(f"{i}: status is {byid[i]['status']}, not proposed")
    for i in ids_a:
        if i in byid and not all(RL.evidence_holds(site, x) for x in byid[i]["evidence"]):
            problems.append(f"{i}: evidence quote no longer verbatim")
    if problems:
        for p in problems:
            print(p, file=sys.stderr)
        die(1, "refused; nothing written")
    had = {n for e in rel["edges"] if e["status"] == "accepted" for n in (e["from"], e["to"])}
    for i, st in [(i, "accepted") for i in ids_a] + [(i, "rejected") for i in ids_r]:
        byid[i].update({"status": st, "decidedBy": by, "decidedOn": RL.today(), "request": request})
    gained = {n for i in ids_a for n in (byid[i]["from"], byid[i]["to"])} - had
    rel["pendingReview"] = [p for p in rel["pendingReview"] if p["node"] not in gained]
    errs, _ = RL.validate(rel, site=site, root=root)
    if errs:
        for e in errs:
            print(e, file=sys.stderr)
        die(1, "refused: the decision would make the file invalid; nothing written")
    RL.save(rel, path=os.path.join(root, RL.REL_PATH))
    for i in ids_a:
        print(f"accepted {i} {byid[i]['from']} -> {byid[i]['to']}")
    for i in ids_r:
        print(f"rejected {i} {byid[i]['from']} -> {byid[i]['to']}")


def _mutate(root, fn):
    rel, site, _ = load_valid(root)
    fn(rel, site)
    errs, _ = RL.validate(rel, site=site, root=root)
    if errs:
        for e in errs:
            print(e, file=sys.stderr)
        die(1, "refused; nothing written")
    RL.save(rel, path=os.path.join(root, RL.REL_PATH))


def cmd_edit(root, eid, why):
    def fn(rel, site):
        e = next((x for x in rel["edges"] if x["id"] == eid), None)
        if not e:
            die(1, f"{eid}: no such edge")
        e["why"] = why
    _mutate(root, fn)
    print(f"edited {eid}")


def cmd_retire(root, eid, request, reason, by):
    by, request = _decider(by), _request(request)

    def fn(rel, site):
        e = next((x for x in rel["edges"] if x["id"] == eid), None)
        if not e or e["status"] != "accepted":
            die(1, f"{eid}: only an accepted edge can be retired")
        e.update({"status": "retired", "retiredReason": reason[:140], "decidedBy": by, "decidedOn": RL.today(),
                  "request": request})
    _mutate(root, fn)
    print(f"retired {eid}")


def cmd_exempt(root, node, kind, reason, request, by):
    by, request = _decider(by), _request(request)

    def fn(rel, site):
        rel["exemptions"] = [x for x in rel["exemptions"] if not (x["node"] == node and x["kind"] == kind)]
        rel["exemptions"].append({"node": node, "kind": kind, "reason": reason, "decidedBy": by,
                                  "decidedOn": RL.today(), "request": request})
        rel["pendingReview"] = [p for p in rel["pendingReview"] if p["node"] != node]
    _mutate(root, fn)
    print(f"exempt {node} ({kind})")


def in_scope_nodes(rel, site):
    return (["article:" + a for a in sorted(site.articles)] + ["tool:" + t["id"] for t in sorted(rel["nodes"]["tools"], key=lambda t: t["id"])]
            + ["incident:" + s for s in sorted(site.dossiers)])


def cmd_pending(root, node, scope, reason):
    def fn(rel, site):
        acc = {n for e in rel["edges"] if e["status"] == "accepted" for n in (e["from"], e["to"])}
        ex = {x["node"] for x in rel["exemptions"]}
        have = {p["node"] for p in rel["pendingReview"]}
        targets = in_scope_nodes(rel, site) if scope == "all" else [node]
        n = 0
        for t in targets:
            if t in acc or t in ex or t in have:
                continue
            rel["pendingReview"].append({"node": t, "status": "pending-review", "recordedOn": RL.today(),
                                         "reason": reason})
            n += 1
        rel["pendingReview"].sort(key=lambda p: p["node"])
        print(f"pending: {n} recorded, {len(rel['pendingReview'])} in total")
    _mutate(root, fn)


# ── render fixture (L8 in phase 0) ─────────────────────────────────────────────────────────────────────────────────

def cmd_render_fixture(root, out_dir):
    rel, site, _ = load_valid(root)
    fx = json.loads(json.dumps(rel))
    fx["edges"] = []
    inc = sorted(site.dossiers)[0]
    terms = [k for k in sorted(site.terms) if site.terms[k].get("link")][:3]
    q = {"page": "article-7.html", "quote": "fixture evidence, never rendered as text"}
    rows = [("article:article-7", "tool:tier-advisor", "Classify a design against Tier III and IV topology"),
            ("article:article-7", "incident:" + inc, "Fixture incident row with the access word"),
            ] + [("article:article-7", "term:" + k, None) for k in terms]
    for i, (f, t, why) in enumerate(rows, 1):
        e = {"id": f"rel-{9000 + i:04d}", "from": f, "to": t, "kind": RL.parse_node(t)[0], "status": "accepted",
             "proposedBy": "fixture", "proposedOn": "2026-12-22", "evidence": [q], "decidedBy": "owner",
             "decidedOn": "2026-12-22", "request": "R000"}
        if why:
            e["why"] = why
        fx["edges"].append(e)
    link = RL.css_link(RL.css_token(root))
    out_dir = out_dir or os.path.join(root, "tools/fixtures/relations")
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.relpath(root, out_dir).replace(os.sep, "/") + "/"
    done = []
    for name, page, fn in (("render-fixture.html", "article-7.html",
                            lambda s: RL.splice_article(s, RL.render_article_block(fx, "article-7", site=site), link, "article-7.html")),
                           ("render-fixture-tool.html", "tier-advisor.html",
                            lambda s: RL.splice_tool(s, RL.render_tool_block(fx, "tier-advisor", site=site,
                                                                              eyebrow_n=RL.tool_eyebrow_n(s)), link, "tier-advisor.html"))):
        src = open(os.path.join(root, page), encoding="utf-8").read()
        html_out = fn(src).replace("<head>", f'<head>\n<base href="{base}">', 1)
        html_out = html_out.replace("<title>", "<title>[FIXTURE] ", 1)
        with open(os.path.join(out_dir, name), "w", encoding="utf-8") as fh:
            fh.write(html_out)
        done.append(name)
    print(f"render-fixture: {', '.join(done)} in {os.path.relpath(out_dir, root)}")


# ── main ───────────────────────────────────────────────────────────────────────────────────────────────────────────

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", nargs="?", default=None)
    ap.add_argument("arg", nargs="?", default=None)
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--render-fixture", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--scope")
    ap.add_argument("--rules")
    ap.add_argument("--status")
    ap.add_argument("--format", default="md", choices=("md", "json"))
    ap.add_argument("--count", action="store_true")
    ap.add_argument("--accept")
    ap.add_argument("--reject")
    ap.add_argument("--by")
    ap.add_argument("--request")
    ap.add_argument("--why")
    ap.add_argument("--reason")
    ap.add_argument("--kind", default="tool")
    a = ap.parse_args(argv)
    root = os.path.abspath(a.root)
    if a.check or a.apply:
        return cmd_apply(root, check=a.check)
    if a.render_fixture:
        return cmd_render_fixture(root, a.out)
    c = a.cmd
    if c == "validate":
        load_valid(root)
        print("validate: 0 errors")
    elif c == "seed-tools":
        cmd_seed_tools(root)
    elif c == "propose":
        cmd_propose(root, a.scope, a.rules)
    elif c == "report":
        cmd_report(root, a.status, a.scope, a.format, a.count)
    elif c == "decide":
        cmd_decide(root, a.accept, a.reject, a.by, a.request)
    elif c == "edit":
        if not a.arg or a.why is None:
            die(2, "edit <id> --why \"<text>\"")
        cmd_edit(root, a.arg, a.why)
    elif c == "retire":
        cmd_retire(root, a.arg, a.request, a.reason or "", a.by or "owner")
    elif c == "exempt":
        if not a.arg or not a.reason:
            die(2, "exempt <node> --kind tool --reason \"<text>\" --request R<n>")
        cmd_exempt(root, a.arg, a.kind, a.reason, a.request, a.by or "owner")
    elif c == "pending":
        if not a.reason or not (a.arg or a.scope == "all"):
            die(2, "pending (<node> | --scope all) --reason \"<text>\"")
        cmd_pending(root, a.arg, a.scope, a.reason)
    elif c == "fmt":
        rel = RL.load(root=root)
        RL.save(rel, path=os.path.join(root, RL.REL_PATH))
        print("fmt: done")
    else:
        ap.print_help()
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
