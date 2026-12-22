"""relations_lib — PRD-Q01: one relation file that links articles, tools, incidents and terms.

`data/relations.json` (schema rz-relations/1) holds every link as an edge with a status, an evidence quote and a
decision record. This module loads and validates it (rules V1-V15, PRD-Q01 §10.3), derives the labels, renders the
static blocks for the three page families and splices them between generator-owned marker pairs. Standard library
only. Writers: tools/build-relations.py (articles, tool pages) and tools/build-incidents.py (dossier #related).

Decisions (DECISIONS.md D-Q01-2, decided 2026-12-22): an edge is accepted either by the owner naming its id in chat
(`decidedBy: "owner"`) or by the main session under the owner's standing delegation (R198 "Kmu yg putuskan",
`decidedBy: "delegate"`); both carry the request id, and a delegated decision is listed in the release note so the
owner can retire it by id.
"""
import glob
import hashlib
import html
import json
import os
import re
import unicodedata
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = "rz-relations/1"
REL_PATH = "data/relations.json"
CSS_ASSET = "css/rz-related.css"

KINDS = ("article", "tool", "incident", "term")
PAIRS = {("article", "tool"), ("article", "incident"), ("article", "term"), ("tool", "incident")}
CAPS = {("article", "tool"): 3, ("article", "incident"): 3, ("article", "term"): 8, ("tool", "incident"): 6}
STATUSES = ("proposed", "accepted", "rejected", "retired")
DECIDERS = ("owner", "delegate")
DECISION_FIELDS = ("decidedBy", "decidedOn", "request")
NODE_RE = re.compile(r"^(article|tool|incident|term):([A-Za-z0-9-]{1,80})$")
ID_RE = re.compile(r"^rel-[0-9]{4}$")
REQ_RE = re.compile(r"^R[0-9]{3,4}$")  # DECISIONS.md: one request-id pattern everywhere (D15)
EXCLUDED_TOOLS = {"cx-calculator": "peer-owned page (PRD-Q01 §5.2); joins only after the peer session agrees"}

ART_START, ART_END = "<!-- rz:related -->", "<!-- /rz:related -->"
TOOL_START, TOOL_END = "<!-- rz-related:start -->", "<!-- rz-related:end -->"
CSS_START, CSS_END = "<!-- rz:related-css -->", "<!-- /rz:related-css -->"
ACCESS_WORD = "Root access"


class RelationsError(Exception):
    """A build-stopping problem with a page or the file; the message names it."""


def E(s):
    return html.escape(str(s), quote=True)


def today():
    return date.today().isoformat()


# ── file ───────────────────────────────────────────────────────────────────────────────────────────────────────────

def skeleton():
    return {"schema": SCHEMA, "nodes": {"tools": []}, "edges": [], "exemptions": [], "pendingReview": []}


def load(path=None, root=ROOT):
    p = path or os.path.join(root, REL_PATH)
    with open(p, encoding="utf-8") as fh:
        txt = fh.read()
    try:
        rel = json.loads(txt)
    except json.JSONDecodeError as e:
        raise RelationsError(f"{p}: malformed JSON at line {e.lineno} column {e.colno}: {e.msg}")
    if not isinstance(rel, dict) or rel.get("schema") != SCHEMA:
        raise RelationsError(f"V1 unknown schema {rel.get('schema') if isinstance(rel, dict) else None!r}")
    return rel


def dumps(rel):
    out = dict(rel)
    out["nodes"] = {"tools": sorted(rel["nodes"]["tools"], key=lambda t: t["id"])}
    out["edges"] = sorted(rel["edges"], key=lambda e: e["id"])
    return json.dumps(out, ensure_ascii=False, indent=1) + "\n"


def save(rel, path=None, root=ROOT):
    """Atomic: temp file + os.replace."""
    p = path or os.path.join(root, REL_PATH)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(dumps(rel))
    os.replace(tmp, p)


def next_id(rel):
    n = max([int(e["id"][4:]) for e in rel["edges"] if ID_RE.match(e.get("id", ""))] or [0])
    return f"rel-{n + 1:04d}"


def parse_node(ref):
    m = NODE_RE.match(ref or "")
    return (m.group(1), m.group(2)) if m else (None, None)


# ── site inventory (the nodes an edge may name) ────────────────────────────────────────────────────────────────────

class Site:
    """Everything the rules and renderers read from the repo, read once."""

    def __init__(self, root=ROOT):
        self.root = root
        j = json.load(open(os.path.join(root, "data/journal.json"), encoding="utf-8"))
        self.articles = {a["id"]: a for a in j["articles"]}
        self.dossiers = {}
        for f in sorted(glob.glob(os.path.join(root, "data/incidents/*.json"))):
            b = os.path.basename(f)
            if b.startswith("_"):
                continue
            d = json.load(open(f, encoding="utf-8"))
            self.dossiers[d.get("slug") or b[:-5]] = d
        self.terms = self._explain_db()
        self.anchors = set(re.findall(r'id="(term-[^"]+)"', self._read("glossary.html")))
        self.root_paths = self._root_only_paths()
        self.flags = self._read("js/rz-feature-flags.js")

    def _read(self, rel):
        p = os.path.join(self.root, rel)
        return open(p, encoding="utf-8").read() if os.path.exists(p) else ""

    def _explain_db(self):
        src = self._read("js/rz-explain-db.js")
        m = re.search(r"window\.RZ_EXPLAIN_DB\s*=\s*(\{.*\})\s*;?\s*$", src, re.S)
        return json.loads(m.group(1))["entries"] if m else {}

    def _root_only_paths(self):
        m = re.search(r"var ROOT_ONLY_PATHS = \[(.*?)\];", self._read("auth.js"), re.S)
        return re.findall(r"'([^']+)'", m.group(1)) if m else []

    def page_access(self, key):
        """public | pro | root from the page-access feature of js/rz-feature-flags.js and auth.js ROOT_ONLY_PATHS."""
        path = "/" + key + ".html"
        for p in self.root_paths:
            if path == p or path.startswith(p + "/") or (p.endswith("-") and path.startswith(p)):
                return "root"
        m = re.search(r"'" + re.escape(key) + r"'\s*:\s*\{(.*?)\n  \}", self.flags, re.S)
        if m:
            pa = re.search(r"'page-access'\s*:\s*\{([^}]*)\}", m.group(1))
            if pa:
                v = dict(re.findall(r"(free|demo|pro|root)\s*:\s*(true|false)", pa.group(1)))
                if v.get("free") == "true":
                    return "public"
                if v.get("pro") == "true":
                    return "pro"
                return "root"
        return "public"

    def incident_access(self):
        return self.page_access("dc-incidents")

    def exists(self, kind, ident, rel=None):
        if kind == "article":
            return ident in self.articles
        if kind == "incident":
            return ident in self.dossiers
        if kind == "term":
            return bool(self.terms.get(ident, {}).get("link"))
        if kind == "tool":
            tools = {t["id"] for t in (rel or {}).get("nodes", {}).get("tools", [])}
            return ident in tools and os.path.exists(os.path.join(self.root, ident + ".html"))
        return False


# ── labels and urls ────────────────────────────────────────────────────────────────────────────────────────────────

def incident_label(d):
    title = re.sub(r"\s*\([^()]*\)\s*$", "", d.get("title") or "").strip()
    year = (d.get("date") or "")[:4]
    if not title:
        title = (d.get("operatorShort") or d.get("operator") or d.get("slug") or "").strip()
    return f"{title}, {year}" if year and year not in title else title


def node_label(site, rel, ref):
    kind, ident = parse_node(ref)
    if kind == "article":
        return site.articles[ident]["title"]
    if kind == "tool":
        return next(t["label"] for t in rel["nodes"]["tools"] if t["id"] == ident)
    if kind == "incident":
        return incident_label(site.dossiers[ident])
    if kind == "term":
        return site.terms[ident]["t"]
    raise RelationsError(f"V3 bad node ref {ref!r}")


def node_url(site, rel, ref):
    kind, ident = parse_node(ref)
    if kind == "article":
        return site.articles[ident]["url"]
    if kind == "tool":
        return next(t["url"] for t in rel["nodes"]["tools"] if t["id"] == ident)
    if kind == "incident":
        return f"incident-{ident}.html"
    if kind == "term":
        return site.terms[ident]["link"]
    raise RelationsError(f"V3 bad node ref {ref!r}")


# ── validation (V1-V15) ────────────────────────────────────────────────────────────────────────────────────────────

def _why_ok(s):
    return len(s) <= 90 and "\n" not in s and "!" not in s and not any(unicodedata.category(c) == "So" for c in s)


def validate(rel, *, site=None, root=ROOT, check_files=True):
    """(errors, warnings). Errors are prefixed with their rule id."""
    errs, warns = [], []
    if rel.get("schema") != SCHEMA:
        return [f"V1 unknown schema {rel.get('schema')!r}"], warns
    site = site or Site(root)
    seen_ids, seen_pairs = set(), {}
    accepted_from = {}
    for e in rel.get("edges", []):
        eid = e.get("id", "?")
        if not ID_RE.match(eid) or eid in seen_ids:
            errs.append(f"V2 duplicate id {eid}" if eid in seen_ids else f"V2 bad id {eid}")
        seen_ids.add(eid)
        fk, fi = parse_node(e.get("from"))
        tk, ti = parse_node(e.get("to"))
        if not fk or not tk:
            errs.append(f"V3 bad node ref {eid} {e.get('from')!r} -> {e.get('to')!r}")
            continue
        for k, i, ref in ((fk, fi, e["from"]), (tk, ti, e["to"])):
            if not site.exists(k, i, rel):
                errs.append(f"V4 unknown node {eid} {ref}")
        if (fk, tk) not in PAIRS or e.get("kind") != tk:
            errs.append(f"V5 pair not allowed {eid} {fk}->{tk} kind={e.get('kind')!r}")
        pair = (e["from"], e["to"])
        if pair in seen_pairs:
            errs.append(f"V6 duplicate pair {eid} = {seen_pairs[pair]} {pair[0]} -> {pair[1]}")
        seen_pairs[pair] = eid
        st = e.get("status")
        if st not in STATUSES:
            errs.append(f"V7 bad status {eid} {st!r}")
            continue
        has_dec = [f for f in DECISION_FIELDS if f in e]
        if st == "proposed" and has_dec:
            errs.append(f"V9 proposed record carries a decision {eid} {','.join(has_dec)}")
        if st != "proposed" and (e.get("decidedBy") not in DECIDERS or not e.get("decidedOn")
                                 or not REQ_RE.match(e.get("request") or "")):
            errs.append(f"V8 decision without owner record {eid}")
        if "why" in e and not _why_ok(e["why"]):
            errs.append(f"V10 why text {eid}")
        ev = e.get("evidence") or []
        if not ev or any(not (20 <= len(x.get("quote", "")) <= 200) for x in ev):
            errs.append(f"V11 evidence {eid} needs >=1 quote of 20-200 chars")
        if st == "accepted":
            accepted_from.setdefault((e["from"], tk), []).append(eid)
            if check_files:
                for x in ev:
                    if not evidence_holds(site, x):
                        warns.append(f"W1 evidence no longer verbatim {eid}")
    for (frm, tk), ids in accepted_from.items():
        cap = CAPS.get((parse_node(frm)[0], tk))
        if cap and len(ids) > cap:
            errs.append(f"V12 over cap {frm} {tk} {len(ids)} > {cap} ({','.join(ids)})")
    errs += _validate_tools(rel, site, check_files)
    acc_nodes = set()
    for e in rel.get("edges", []):
        if e.get("status") == "accepted":
            acc_nodes.update((e.get("from"), e.get("to")))
    ex_nodes = set()
    for x in rel.get("exemptions", []):
        k, i = parse_node(x.get("node"))
        if not k or not site.exists(k, i, rel):
            errs.append(f"V14 exemption names an unknown node {x.get('node')!r}")
        if x.get("decidedBy") not in DECIDERS or not REQ_RE.match(x.get("request") or "") or not x.get("decidedOn"):
            errs.append(f"V8 decision without owner record exemption {x.get('node')}")
        if not (10 <= len(x.get("reason", "")) <= 140):
            errs.append(f"V14 exemption reason length {x.get('node')}")
        if any(e.get("status") == "accepted" and e.get("from") == x.get("node") and e.get("kind") == x.get("kind")
               for e in rel.get("edges", [])):
            errs.append(f"V14 exemption contradicts an accepted edge {x.get('node')}")
        ex_nodes.add(x.get("node"))
    seen_pending = set()
    for p in rel.get("pendingReview", []):
        n = p.get("node")
        k, i = parse_node(n)
        bad = (n in seen_pending or not k or not site.exists(k, i, rel) or n in acc_nodes or n in ex_nodes
               or p.get("status") != "pending-review" or not (10 <= len(p.get("reason", "")) <= 140))
        if bad:
            errs.append(f"V15 pending record contradicts the data {n}")
        seen_pending.add(n)
    return errs, warns


def _validate_tools(rel, site, check_files):
    errs, ids = [], set()
    for t in rel.get("nodes", {}).get("tools", []):
        tid = t.get("id", "?")
        if tid in ids:
            errs.append(f"V13 registry duplicate tool {tid}")
        ids.add(tid)
        if tid in EXCLUDED_TOOLS:
            errs.append(f"V13 registry {tid} is excluded: {EXCLUDED_TOOLS[tid]}")
        if t.get("url") != tid + ".html":
            errs.append(f"V13 registry {tid} url {t.get('url')!r} != id + .html")
        if not (2 <= len(t.get("label", "")) <= 80) or not t.get("keywords"):
            errs.append(f"V13 registry {tid} needs a label and >=1 keyword")
        bad_cat = [c for c in t.get("incidentCategories", []) if c not in _category_keys(site.root)]
        if bad_cat:
            errs.append(f"V13 registry {tid} unknown incident categories {bad_cat}")
        if check_files:
            page = os.path.join(site.root, t.get("url", ""))
            if not os.path.exists(page) or '<section class="tool-ref"' not in open(page, encoding="utf-8").read():
                errs.append(f"V13 registry {tid} page has no section.tool-ref")
            elif t.get("access") != site.page_access(tid):
                errs.append(f"V13 registry {tid} access {t.get('access')!r} != site gate {site.page_access(tid)!r}")
    return errs


_CATS = {}


def _category_keys(root):
    if root not in _CATS:
        src = open(os.path.join(root, "tools/build-incidents.py"), encoding="utf-8").read()
        m = re.search(r"^CATEGORY_LABEL = \{(.*?)^\}", src, re.S | re.M)
        _CATS[root] = set(re.findall(r'"([a-z-]+)"\s*:', m.group(1))) if m else set()
    return _CATS[root]


# ── visible text and evidence ──────────────────────────────────────────────────────────────────────────────────────

def visible_text(page_html):
    """PRD-Q01 FR-3: body up to .related-articles; scripts, styles, nav, navbar header, footer and generated blocks
    removed; tags stripped; entities decoded; whitespace collapsed."""
    s = page_html
    i = s.find("<body")
    if i >= 0:
        s = s[i:]
    j = s.find('<div class="related-articles"')
    if j >= 0:
        s = s[:j]
    for a, b in ((ART_START, ART_END), (TOOL_START, TOOL_END)):
        s = re.sub(re.escape(a) + r".*?" + re.escape(b), " ", s, flags=re.S)
    s = re.sub(r"<(script|style|nav|footer)\b.*?</\1\s*>", " ", s, flags=re.S | re.I)
    s = re.sub(r"<header\b[^>]*class=\"[^\"]*navbar[^\"]*\"[^>]*>.*?</header\s*>", " ", s, flags=re.S | re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def _dossier_field(d, field):
    cur = d
    for part in re.findall(r"[^.\[\]]+|\[\d+\]", field):
        if part.startswith("["):
            idx = int(part[1:-1])
            if not isinstance(cur, list) or idx >= len(cur):
                return None
            cur = cur[idx]
        else:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(part)
    return cur if isinstance(cur, str) else None


_TEXT_CACHE = {}


def page_text(site, page):
    key = (site.root, page)
    if key not in _TEXT_CACHE:
        p = os.path.join(site.root, page)
        _TEXT_CACHE[key] = visible_text(open(p, encoding="utf-8").read()) if os.path.exists(p) else ""
    return _TEXT_CACHE[key]


def evidence_holds(site, ev):
    q = ev.get("quote", "")
    if ev.get("page"):
        return q in page_text(site, ev["page"])
    if ev.get("dossier"):
        d = site.dossiers.get(ev["dossier"])
        val = _dossier_field(d, ev.get("field", "")) if d else None
        return bool(val) and q in val
    return False


# ── queries ────────────────────────────────────────────────────────────────────────────────────────────────────────

def accepted_edges(rel):
    return [e for e in rel["edges"] if e.get("status") == "accepted"]


def edges_for_page(rel, node):
    """Rows a page shows: its own outgoing edges by kind, plus derived reverse rows (article on tool pages and
    dossiers, tool on dossiers)."""
    out = {"tool": [], "incident": [], "term": [], "article": []}
    for e in accepted_edges(rel):
        if e["from"] == node:
            out[e["kind"]].append(e)
        elif e["to"] == node:
            out[parse_node(e["from"])[0]].append(e)
    return out


# ── renderers (PRD-Q01 §9.3) ───────────────────────────────────────────────────────────────────────────────────────

def _row(kind_word, kind_attr, href, label, edge_id, why=None, access=False, indent="    "):
    why_html = f'\n{indent}    <span class="rz-rel-why">{E(why)}</span>' if why else ""
    acc = f'\n{indent}  <span class="rz-rel-access">{ACCESS_WORD}</span>' if access else ""
    return (f'{indent}<li class="rz-rel-row" data-kind="{kind_attr}">\n'
            f'{indent}  <span class="rz-rel-k">{kind_word}</span>\n'
            f'{indent}  <span class="rz-rel-body">\n'
            f'{indent}    <a class="rz-rel-a" href="{E(href)}" data-edge="{E(edge_id)}">{E(label)}</a>{why_html}\n'
            f'{indent}  </span>{acc}\n'
            f'{indent}</li>\n')


def _terms_row(site, rel, edges, indent="    "):
    links = ", ".join(f'<a href="{E(node_url(site, rel, e["to"]))}" data-edge="{E(e["id"])}">'
                      f'{E(node_label(site, rel, e["to"]))}</a>' for e in edges)
    return (f'{indent}<li class="rz-rel-row" data-kind="terms">\n'
            f'{indent}  <span class="rz-rel-k">Terms</span>\n'
            f'{indent}  <span class="rz-rel-body rz-rel-terms">{links}</span>\n'
            f'{indent}</li>\n')


def _join_words(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def _by_id(edges):
    return sorted(edges, key=lambda e: e["id"])


def render_article_block(rel, article_id, *, site):
    rows = edges_for_page(rel, "article:" + article_id)
    tools, incs, terms = _by_id(rows["tool"]), _by_id(rows["incident"]), _by_id(rows["term"])
    if not (tools or incs or terms):
        return ""
    words = [w for w, r in (("tools", tools), ("incidents", incs), ("terms", terms)) if r]
    head = "Related " + _join_words(words)
    root_inc = site.incident_access() == "root"
    body = "".join(_row("Tool", "tool", node_url(site, rel, e["to"]), node_label(site, rel, e["to"]), e["id"], e.get("why"))
                   for e in tools)
    body += "".join(_row("Incident", "incident", node_url(site, rel, e["to"]), node_label(site, rel, e["to"]), e["id"],
                         e.get("why"), access=root_inc) for e in incs)
    if terms:
        body += _terms_row(site, rel, terms)
    return (f'<section class="rz-rel" data-rz-rel="1" aria-label="{E(head)}">\n'
            f'  <h3 class="rz-rel-h">{E(head)}</h3>\n'
            f'  <ul class="rz-rel-list">\n{body}  </ul>\n'
            f'</section>\n')


def _articles_newest_first(site, edges):
    return sorted(edges, key=lambda e: (site.articles[parse_node(e["from"])[1]].get("date", ""), e["id"]), reverse=True)


def render_tool_block(rel, tool_id, *, site, eyebrow_n=None):
    rows = edges_for_page(rel, "tool:" + tool_id)
    arts = _articles_newest_first(site, rows["article"])
    incs = _by_id(rows["incident"])
    if not (arts or incs):
        return ""
    head = ("Articles and incidents that use this tool" if arts and incs
            else "Articles that use this tool" if arts else "Incidents that involve this tool")
    root_inc = site.incident_access() == "root"
    ind = "        "
    body = "".join(_row("Article", "article", node_url(site, rel, e["from"]), node_label(site, rel, e["from"]), e["id"],
                        indent=ind) for e in arts)
    body += "".join(_row("Incident", "incident", node_url(site, rel, e["to"]), node_label(site, rel, e["to"]), e["id"],
                         e.get("why"), access=root_inc, indent=ind) for e in incs)
    brow = f'{eyebrow_n:02d} / Related' if eyebrow_n else "Related"
    return (f'<section class="rz-related rz-rel rz-rel--tool" data-rz-rel="1" aria-labelledby="rz-rel-h">\n'
            f'    <div class="wrap"><p class="eyebrow">{brow}</p><h2 id="rz-rel-h" class="rz-rel-h">{E(head)}</h2>\n'
            f'      <ul class="rz-rel-list">\n{body}      </ul></div>\n'
            f'</section>\n')


def render_incident_block(rel, slug, *, site):
    rows = edges_for_page(rel, "incident:" + slug)
    arts = _articles_newest_first(site, rows["article"])
    tools = _by_id(rows["tool"])
    if not (arts or tools):
        return ""
    body = "".join(_row("Article", "article", node_url(site, rel, e["from"]), node_label(site, rel, e["from"]), e["id"])
                   for e in arts)
    body += "".join(_row("Tool", "tool", node_url(site, rel, e["from"]), node_label(site, rel, e["from"]), e["id"])
                    for e in tools)
    return (f'<section class="inc-sec rz-rel rz-rel--inc" id="related" aria-labelledby="h-related" data-rz-rel="1">'
            f'<h2 id="h-related">Related articles and tools</h2>\n'
            f'  <ul class="rz-rel-list">\n{body}  </ul>\n'
            f'</section>\n')


# ── splicing (generator-owned marker pairs) ────────────────────────────────────────────────────────────────────────

def css_token(root=ROOT):
    """The token the site already serves for css/rz-related.css when its hash matches, else YYYYMMDD-<sha8>."""
    with open(os.path.join(root, CSS_ASSET), "rb") as fh:
        want = hashlib.sha256(fh.read()).hexdigest()[:8]
    pat = re.compile(re.escape(CSS_ASSET) + r"\?v=([0-9A-Za-z_.-]+)")
    counts = {}
    for page in glob.glob(os.path.join(root, "*.html")):
        for tok in pat.findall(open(page, encoding="utf-8", errors="ignore").read()):
            if tok.split("-")[-1] == want:
                counts[tok] = counts.get(tok, 0) + 1
    return max(sorted(counts), key=counts.get) if counts else f"{date.today():%Y%m%d}-{want}"


def css_link(token):
    return f'<link rel="stylesheet" href="{CSS_ASSET}?v={token}">'


def _replace_pair(src, start, end, inner, page):
    a = src.count(start)
    b = src.count(end)
    if a != b or a > 1:
        raise RelationsError(f"FR-10 marker pair broken {page}: {a} x {start} / {b} x {end}")
    if a == 0:
        return None
    i = src.index(start) + len(start)
    j = src.index(end)
    if j < i:
        raise RelationsError(f"FR-10 marker pair broken {page}: end before start")
    return src[:i] + inner + src[j:]


def splice_head_css(src, link, page):
    inner = link
    out = _replace_pair(src, CSS_START, CSS_END, inner, page)
    if out is not None:
        return out
    k = src.find("</head>")
    if k < 0:
        raise RelationsError(f"{page}: no </head>")
    # sweep-site-chrome rule 6: the chrome CSS/JS stay last in <head>, so a new pair goes before them.
    c = src.rfind('<link rel="stylesheet" href="css/rz-chrome.css', 0, k)
    if c >= 0:
        k = src.rfind("\n", 0, c) + 1
    return src[:k] + f"{CSS_START}{inner}{CSS_END}\n" + src[k:]


def splice_article(src, block, link, page):
    inner = ("\n" + block) if block else ""
    out = _replace_pair(src, ART_START, ART_END, inner, page)
    if out is None:
        k = src.find('<div class="related-articles">')
        if k < 0:
            raise RelationsError(f"FR-9 {page}: no <div class=\"related-articles\"> to place the relation block before")
        line_start = src.rfind("\n", 0, k) + 1
        indent = src[line_start:k] if src[line_start:k].strip() == "" else ""
        out = src[:k] + f"{ART_START}{inner}{ART_END}\n{indent}" + src[k:]
    return splice_head_css(out, link if block else "", page)


def _section_end(src, start):
    """Index just past the </section> closing the <section ...> opening at `start` (tag matching, nested aware)."""
    depth, pos = 0, start
    tag = re.compile(r"<(/?)section\b[^>]*>", re.I)
    for m in tag.finditer(src, start):
        depth += -1 if m.group(1) else 1
        pos = m.end()
        if depth == 0:
            return pos
    raise RelationsError("unbalanced <section> after tool-ref")


def tool_eyebrow_n(src):
    m = re.search(r'<section class="tool-ref"[^>]*>.*?<p class="eyebrow"[^>]*>\s*(\d{2})\s*/', src, re.S)
    return int(m.group(1)) + 1 if m else None


def splice_tool(src, block, link, page):
    inner = ("\n" + block) if block else ""
    out = _replace_pair(src, TOOL_START, TOOL_END, inner, page)
    if out is None:
        k = src.find('<section class="tool-ref"')
        if k < 0:
            raise RelationsError(f"FR-10 {page}: no section.tool-ref and no marker pair")
        e = _section_end(src, k)
        out = src[:e] + f"\n{TOOL_START}{inner}{TOOL_END}" + src[e:]
    return splice_head_css(out, link if block else "", page)


def strip_generated(s):
    """FR-14: remove generated relation blocks (and their head CSS link) from a copied shell."""
    for a, b in ((ART_START, ART_END), (CSS_START, CSS_END)):
        s = re.sub(r"[ \t]*" + re.escape(a) + r".*?" + re.escape(b) + r"\n?", "", s, flags=re.S)
    return s
