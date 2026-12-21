"""Incident pattern analytics across the dossier library (PRD-Q18 v1).

One generated, root-only page `dc-incident-patterns.html` and its data file `data/incidents/_patterns.json`, both
written by `tools/build-incidents.py`. Every figure is a count of the library's own records; every count is the length
of a stored list of mode or dossier references, so a count can never disagree with the rows behind it.

    aggregate(incidents, labels) -> dict      schema rz-incident-patterns/1 (PRD-Q18 §10.3)
    render_page(agg, incidents)  -> str       body HTML for page_shell
    CSS, SCRIPT                               page CSS and the drill-down opener

Seed versus researched is not decided here: `tools/lib/incident_rules.is_seed` (PRD-Q09 owns the rule).
Gate: `node tools/test-incident-patterns.mjs --strict` (laws L1-L8, independent recount in Node).
"""
import html
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import incident_rules  # noqa: E402
from incidents_fmea import validate_fmea  # noqa: E402

SCHEMA = "rz-incident-patterns/1"
SEED_RULE = "PRD-Q09 sourcing.state == 'seed' (tools/lib/incident_rules.is_seed)"
# Bands follow the D rubric anchors (tools/incidents_fmea.py RUBRIC["D"]); an in-between score falls with the anchor
# below it, except 7, which sits with 6 because 8 is the first "after impact" anchor.
BANDS = [
    {"id": "d1-5", "min": 1, "max": 5, "label": "before impact"},
    {"id": "d6-7", "min": 6, "max": 7, "label": "at onset"},
    {"id": "d8", "min": 8, "max": 8, "label": "after impact, internal monitoring"},
    {"id": "d9-10", "min": 9, "max": 10, "label": "through customers, or not at all"},
]
MIN_N_FOR_PERCENT = 10
BUDGET_BYTES = 65536


def esc(s):
    return html.escape(str(s), quote=True)


def band_of(d):
    for b in BANDS:
        if b["min"] <= d <= b["max"]:
            return b["id"]
    raise ValueError(f"D score {d!r} outside 1-10")


def _pm(inc):
    return bool((inc.get("sourcing") or {}).get("officialPostmortem") or inc.get("officialPostmortem"))


def _op(inc):
    return inc.get("operatorShort") or inc.get("operator") or ""


def _split():
    return {"verified": [], "seed": []}


def aggregate(incidents, labels):
    """Every figure on the page. `incidents` must already be in magnitude order (the builder's sort)."""
    valid, excluded = [], []
    for x in incidents:
        (excluded if validate_fmea(x) else valid).append(x)
    rank = {x["slug"]: i for i, x in enumerate(valid)}
    seed = {x["slug"]: incident_rules.is_seed(x) for x in valid}
    side = lambda slug: "seed" if seed[slug] else "verified"  # noqa: E731

    cats, total, pm_all = {}, {b["id"]: _split() for b in BANDS}, _split()
    ops, pairs, years = {}, {}, {}
    sample = {"dossiers": len(valid), "verified": 0, "seed": 0, "modes": 0, "modesVerified": 0, "modesSeed": 0,
              "excluded": sorted(x["slug"] for x in excluded)}
    for x in valid:
        slug, s = x["slug"], side(x["slug"])
        sample[s] += 1
        clist = []
        for c in x.get("category") or []:
            if c not in clist:
                clist.append(c)
        for c in clist:
            if c not in labels:
                raise ValueError(f"category {c!r} on {slug} has no label in CATEGORY_LABEL")
            rec = cats.setdefault(c, {"id": c, "label": labels[c], "dossiers": _split(),
                                      "cells": {b["id"]: _split() for b in BANDS}, "postmortem": _split()})
            rec["dossiers"][s].append(slug)
            if _pm(x):
                rec["postmortem"][s].append(slug)
        if _pm(x):
            pm_all[s].append(slug)
        for m in x["fmea"]["modes"]:
            ref = f'{slug}#{m["id"]}'
            b = band_of(m["D"])
            total[b][s].append(ref)
            sample["modes"] += 1
            sample["modesSeed" if s == "seed" else "modesVerified"] += 1
            for c in clist:
                cats[c]["cells"][b][s].append(ref)
        ops.setdefault(_op(x), _split())[s].append(slug)
        for i, a in enumerate(sorted(clist)):
            for bb in sorted(clist)[i + 1:]:
                pairs.setdefault((a, bb), _split())[s].append(slug)
        years.setdefault(str(x.get("date", ""))[:4], _split())[s].append(slug)

    def n(sp):
        return len(sp["verified"]) + len(sp["seed"])

    def mode_key(ref):
        slug, fm = ref.split("#")
        return (rank[slug], fm)

    for rec in cats.values():
        for sp in rec["cells"].values():
            for k in sp:
                sp[k].sort(key=mode_key)
    for sp in total.values():
        for k in sp:
            sp[k].sort(key=mode_key)

    agg = {
        "schema": SCHEMA,
        "seedRule": SEED_RULE,
        "bands": BANDS,
        "sample": sample,
        "categories": sorted(cats.values(), key=lambda r: (-len(r["dossiers"]["verified"]), -n(r["dossiers"]), r["id"])),
        "total": {"cells": total},
        "postmortem": pm_all,
        "operators": sorted(({"name": k, **v} for k, v in ops.items() if n(v) >= 2),
                            key=lambda r: (-len(r["verified"]), -n(r), r["name"])),
        "pairs": sorted(({"a": a, "b": b, **v} for (a, b), v in pairs.items() if n(v) >= 2),
                        key=lambda r: (-len(r["verified"]), -n(r), r["a"], r["b"])),
        "years": [{"year": y, **years[y]} for y in sorted(years)],
    }
    return agg


# ── render ──────────────────────────────────────────────────────────────────────────────────────────────────────────

def _pl(k, word):
    return f"{k} {word}" if k == 1 else f"{k} {word}s"


def _cnt(sp):
    return len(sp["verified"]), len(sp["seed"])


def _seed_small(k):
    return f'<small class="pt-seed">+{k} seed</small>' if k else ""


def render_page(agg, incidents):
    by_slug = {x["slug"]: x for x in incidents}
    s = agg["sample"]
    bl = {b["id"]: b for b in agg["bands"]}

    def short(slug):
        x = by_slug[slug]
        return f'{_op(x)} {str(x.get("date", ""))[:4]}'.strip()

    def band_head(b):
        lo, hi = b["min"], b["max"]
        return f'D {lo}' if lo == hi else f'D {lo}–{hi}'

    sample = (
        f'<p class="pt-sample" data-dossiers="{s["dossiers"]}" data-verified="{s["verified"]}" data-seed="{s["seed"]}"'
        f' data-modes="{s["modes"]}" data-modes-verified="{s["modesVerified"]}" data-modes-seed="{s["modesSeed"]}">'
        f'{s["dossiers"]} dossiers: {s["verified"]} researched in depth, {s["seed"]} seed dossiers still waiting for'
        f' research. {s["modes"]} failure modes: {s["modesVerified"]} from researched dossiers, {s["modesSeed"]} from'
        f' seeds. Main figures count researched dossiers only; seed counts appear beside them as "+n seed". This is a'
        f' curated library of major, publicly reported incidents, not a random sample: the counts describe this library,'
        f' not how often these failures happen in the industry. Percentages appear only where a group holds at least'
        f' {MIN_N_FOR_PERCENT}.</p>')

    # Matrix
    head = "".join(f'<th scope="col"><span class="pt-bh">{band_head(b)}</span><span class="pt-bl">{esc(b["label"])}</span></th>'
                   for b in agg["bands"])
    rows = []
    for c in agg["categories"]:
        dv, ds = _cnt(c["dossiers"])
        cells = []
        allv = alls = 0
        for b in agg["bands"]:
            v, k = _cnt(c["cells"][b["id"]])
            allv += v
            alls += k
            lab = f'{v} {c["label"]} modes, {band_head(b)} {b["label"]}, {k} more in seed dossiers'
            if v + k:
                cells.append(f'<td data-band="{esc(band_head(b) + " · " + b["label"])}"><a href="#c-{c["id"]}-{b["id"]}" data-cell="c-{c["id"]}-{b["id"]}" data-count="{v}"'
                             f' data-seed="{k}" aria-label="{esc(lab)}">{v}{_seed_small(k)}</a></td>')
            else:
                cells.append(f'<td data-band="{esc(band_head(b) + " · " + b["label"])}" data-cell="c-{c["id"]}-{b["id"]}"'
                             f' data-count="0" data-seed="0">0</td>')
        late = sum(len(c["cells"][b]["verified"]) for b in ("d8", "d9-10"))
        share = (f'<span class="pt-share" data-n="{allv}">{round(100 * late / allv)}% after impact</span>'
                 if allv >= MIN_N_FOR_PERCENT else "")
        rows.append(
            f'<tr data-cat="{c["id"]}"><th scope="row"><span class="pt-cl">{esc(c["label"])}</span>'
            f'<span class="pt-cd"><span data-count="{dv}" data-dossiers="{c["id"]}">{dv}</span> {"dossier" if dv == 1 else "dossiers"}'
            f'{" " + _seed_small(ds) if ds else ""}</span>{share}</th>{"".join(cells)}'
            f'<td class="pt-all" data-band="All" data-count="{allv}" data-seed="{alls}"><span>{allv}{_seed_small(alls)}</span></td></tr>')
    tv = tk = 0
    tcells = []
    for b in agg["bands"]:
        v, k = _cnt(agg["total"]["cells"][b["id"]])
        tv += v
        tk += k
        tcells.append(f'<td data-band="{esc(band_head(b) + " · " + b["label"])}" data-cell="total-{b["id"]}" data-count="{v}" data-seed="{k}"><span>{v}{_seed_small(k)}</span></td>')
    foot = (f'<tr data-cat="_all"><th scope="row">All categories (each mode once)</th>{"".join(tcells)}'
            f'<td class="pt-all" data-band="All" data-count="{tv}" data-seed="{tk}"><span>{tv}{_seed_small(tk)}</span></td></tr>')
    matrix = (
        '<section id="matrix"><h2>Where detection sat, by category</h2>'
        '<div class="table-wrap pt-wrap"><table class="pt-matrix"><caption>Failure modes by incident category and by where'
        ' detection sat. Researched dossiers; seed dossiers beside as "+n seed". Open a count for the modes behind it.</caption>'
        f'<thead><tr><th scope="col">Category</th>{head}<th scope="col">All</th></tr></thead>'
        f'<tbody>{"".join(rows)}</tbody><tfoot>{foot}</tfoot></table></div>'
        '<p class="pt-note">Detection scores are this library\'s retrospective FMEA scores (rubric in the'
        ' <a href="dc-incidents.html#fmea-corpus">FMEA section</a>), not figures published by the operators. A dossier'
        ' that lists two categories counts in both rows.</p></section>')

    # Drill-down
    lists = []
    for c in agg["categories"]:
        dv, ds = _cnt(c["dossiers"])
        mv = sum(len(c["cells"][b["id"]]["verified"]) for b in agg["bands"])
        ms = sum(len(c["cells"][b["id"]]["seed"]) for b in agg["bands"])
        parts = []
        for b in agg["bands"]:
            sp = c["cells"][b["id"]]
            v, k = _cnt(sp)
            if not v + k:
                continue
            nd = len({r.split("#")[0] for r in sp["verified"]})
            items = []
            for side in ("verified", "seed"):
                for ref in sp[side]:
                    slug, fm = ref.split("#")
                    mode = next(m for m in by_slug[slug]["fmea"]["modes"] if m["id"] == fm)
                    # the dossier's own short label (<= 30 chars) keeps 600+ rows inside the 200 KB page budget
                    # (PRD-Q18 §15); the link opens the full failure mode
                    items.append(f'<li{" data-seed-item" if side == "seed" else ""}>'
                                 f'<a href="incident-{esc(slug)}.html#{esc(fm)}"><b>{esc(short(slug))} · {esc(fm)}</b>'
                                 f' · {esc(mode.get("short") or mode["failureMode"])}</a>'
                                 f'{" · seed" if side == "seed" else ""}</li>')
            parts.append(
                f'<h3 id="c-{c["id"]}-{b["id"]}" tabindex="-1">{esc(c["label"])} · {band_head(b)} · {esc(b["label"])}'
                f' — {_pl(v, "mode")} in {_pl(nd, "dossier")}</h3>'
                f'<ol class="pt-list" data-list="c-{c["id"]}-{b["id"]}" data-count="{v}" data-seed="{k}">{"".join(items)}</ol>')
        lists.append(
            f'<details class="pt-cat" id="c-{c["id"]}"><summary>{esc(c["label"])} — {_pl(mv, "mode")} in'
            f' {_pl(dv, "dossier")}{f" (+{ms} in {ds} seed)" if ds else ""}</summary>{"".join(parts)}</details>')
    drill = f'<section id="lists"><h2>Failure modes behind each count</h2>{"".join(lists)}</section>'

    # Postmortem
    pmv, pms = _cnt(agg["postmortem"])
    without, ver_without = s["dossiers"] - pmv - pms, s["verified"] - pmv
    pm_rows = []
    for c in agg["categories"]:
        dv, ds = _cnt(c["dossiers"])
        pv, ps = _cnt(c["postmortem"])
        pm_rows.append(
            f'<tr data-cat="{c["id"]}"><th scope="row">{esc(c["label"])}</th>'
            f'<td data-count="{dv}" data-seed="{ds}">{dv}{_seed_small(ds)}</td>'
            f'<td data-count="{pv}" data-seed="{ps}">{pv}{_seed_small(ps)}</td>'
            f'<td data-count="{dv - pv}" data-seed="{ds - ps}">{dv - pv}{_seed_small(ds - ps)}</td></tr>')
    pm = (
        '<section id="postmortem"><h2>Official postmortems by category</h2>'
        f'<p class="pt-pm-s" data-without="{without}" data-total="{s["dossiers"]}" data-ver-without="{ver_without}"'
        f' data-ver-total="{s["verified"]}">{without} of {s["dossiers"]} dossiers have no official postmortem'
        f' ({ver_without} of {s["verified"]} researched).</p>'
        '<div class="table-wrap"><table class="pt-pm"><caption>Dossiers per category with and without an official'
        ' postmortem. Researched dossiers; seed dossiers beside.</caption><thead><tr><th scope="col">Category</th>'
        '<th scope="col">Dossiers</th><th scope="col">With an official postmortem</th><th scope="col">Without</th>'
        f'</tr></thead><tbody>{"".join(pm_rows)}</tbody></table></div></section>')

    def dossier_links(sp):
        out = []
        for side in ("verified", "seed"):
            for slug in sp[side]:
                out.append(f'<a href="incident-{esc(slug)}.html" data-slug="{esc(slug)}"'
                           f'{" data-seed-item" if side == "seed" else ""}>{esc(short(slug))}'
                           f'{" · seed" if side == "seed" else ""}</a>')
        return ", ".join(out)

    op_items = "".join(
        f'<li data-op="{esc(o["name"])}" data-count="{len(o["verified"])}" data-seed="{len(o["seed"])}">'
        f'<span class="pt-k">{esc(o["name"])}</span><span class="pt-n">{len(o["verified"])}{_seed_small(len(o["seed"]))}</span>'
        f'<span class="pt-links">{dossier_links(o)}</span></li>' for o in agg["operators"])
    ops = ('<section id="operators"><h2>Operators with two or more dossiers</h2>'
           f'<ul class="pt-rows">{op_items or "<li>None yet.</li>"}</ul></section>')

    lab = {c["id"]: c["label"] for c in agg["categories"]}
    pair_items = "".join(
        f'<li data-pair="{p["a"]}+{p["b"]}" data-count="{len(p["verified"])}" data-seed="{len(p["seed"])}">'
        f'<span class="pt-k">{esc(lab[p["a"]])} + {esc(lab[p["b"]])}</span>'
        f'<span class="pt-n">{len(p["verified"])}{_seed_small(len(p["seed"]))}</span>'
        f'<span class="pt-links">{dossier_links(p)}</span></li>' for p in agg["pairs"])
    pairs = ('<section id="pairs"><h2>Categories listed together</h2><p class="pt-note">Pairs of categories that two or'
             ' more dossiers list together.</p>'
             f'<ul class="pt-rows">{pair_items or "<li>None yet.</li>"}</ul></section>')

    yr_rows = "".join(
        f'<tr data-year="{y["year"]}"><th scope="row">{esc(y["year"])}</th>'
        f'<td data-count="{len(y["verified"])}">{len(y["verified"])}</td><td data-seed="{len(y["seed"])}">{len(y["seed"])}</td></tr>'
        for y in agg["years"])
    years = ('<section id="years"><h2>Dossiers by year</h2><div class="table-wrap"><table class="pt-years">'
             '<caption>Dossiers by the year of the incident.</caption><thead><tr><th scope="col">Year</th>'
             f'<th scope="col">Researched</th><th scope="col">Seed</th></tr></thead><tbody>{yr_rows}</tbody></table></div>'
             '</section>')

    exc = s["excluded"]
    method = (
        '<section id="method"><h2>How these counts are made</h2><ul class="pt-method">'
        '<li><b>Seed dossier:</b> written from the first public reports and still waiting for research'
        ' (<code>sourcing.state</code>, PRD-Q09). Seed figures are shown beside the researched ones, never added in.</li>'
        '<li><b>Categories:</b> every category a dossier lists counts, so one dossier can sit in two rows. The total row'
        ' counts each failure mode once. The hub\'s FMEA table uses the first category only.</li>'
        '<li><b>Detection bands</b> follow the FMEA rubric anchors: D 1–5 before impact (anchors 1, 2, 4), D 6–7 at onset'
        ' (anchor 6; 7 sits with it because 8 is the first after-impact anchor), D 8 after impact by internal monitoring,'
        ' D 9–10 through customers or not at all. The rubric is in the'
        ' <a href="dc-incidents.html#fmea-corpus">FMEA section</a>.</li>'
        f'<li><b>Percentages</b> appear only where a group holds at least {MIN_N_FOR_PERCENT} researched modes.</li>'
        + (f'<li data-excluded="{len(exc)}">{len(exc)} dossier(s) excluded: their FMEA did not validate.</li>' if exc else "")
        + '<li>Counts generated by <code>tools/build-incidents.py</code> from <code>data/incidents/*.json</code>; the same'
        ' figures are in <a href="data/incidents/_patterns.json">_patterns.json</a>.</li></ul></section>')

    if not s["dossiers"]:
        return ('<a class="backlink" href="dc-incidents.html">← Library</a><h1>Incident patterns across the library</h1>'
                '<p>No dossier has a valid FMEA yet.</p>')
    return f"""        <a class="backlink" href="dc-incidents.html">← Library</a>
        <div class="eyebrow">Root-only · Generated from the dossiers</div>
        <h1>Incident patterns across the library</h1>
        {sample}
        {matrix}
        {drill}
        {pm}
        {ops}
        {pairs}
        {years}
        {method}
"""


CSS = r"""
    .pt-sample { color:var(--text-body); max-width:78ch; }
    .pt-wrap { overflow-x:auto; }
    .pt-matrix, .pt-pm, .pt-years { width:100%; border-collapse:collapse; font-size:0.9rem; }
    .pt-matrix caption, .pt-pm caption, .pt-years caption { text-align:left; color:var(--muted); font-size:0.8rem; padding:0 0 0.4rem; }
    .pt-matrix th, .pt-matrix td, .pt-pm th, .pt-pm td, .pt-years th, .pt-years td {
      border-bottom:1px solid var(--line); padding:0.5rem 0.6rem; text-align:left; vertical-align:top; }
    .pt-matrix thead th, .pt-pm thead th, .pt-years thead th { font-weight:600; color:var(--text-strong); font-size:0.8rem; }
    .pt-bh { display:block; font-family:'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; }
    .pt-bl { display:block; font-weight:400; color:var(--muted); }
    .pt-matrix td, .pt-pm td, .pt-years td { font-family:'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; color:var(--text-strong); }
    .pt-matrix td a { color:var(--text-strong); text-decoration:underline; text-decoration-color:var(--line);
      text-underline-offset:3px; transition-property:text-decoration-color; transition-duration:var(--rz-dur-fast,150ms); }
    .pt-matrix td a:hover { text-decoration-color:var(--text-strong); }
    .pt-seed { display:block; color:var(--muted); font-size:0.76rem; }
    .pt-cl { display:block; color:var(--text-strong); font-weight:600; }
    .pt-cd, .pt-share { display:block; color:var(--muted); font-size:0.78rem; font-weight:400; }
    .pt-cd .pt-seed { display:inline; }
    .pt-matrix tfoot th, .pt-matrix tfoot td { border-top:1px solid var(--text-body); font-weight:600; }
    .pt-all { border-left:1px solid var(--line); }
    .pt-note { color:var(--muted); font-size:0.84rem; max-width:78ch; }
    .pt-cat { border-top:1px solid var(--line); }
    .pt-cat:last-of-type { border-bottom:1px solid var(--line); }
    .pt-cat > summary { cursor:pointer; padding:0.6rem 0; color:var(--text-strong); font-weight:600; }
    .pt-cat h3 { font-size:0.92rem; color:var(--text-strong); margin:0.8rem 0 0.3rem; scroll-margin-top:4.5rem; }
    .pt-cat h3:focus { outline:none; }
    .pt-cat h3:focus-visible, .pt-cat h3:target { outline:2px solid var(--amber); outline-offset:2px; }
    .pt-list { margin:0 0 0.8rem; padding-left:1.4rem; font-size:0.88rem; color:var(--muted); }
    .pt-list li { padding:0.15rem 0; }
    .pt-list a { color:var(--text-body); }
    .pt-list b { font-family:'JetBrains Mono',monospace; font-size:0.8rem; font-weight:500; color:var(--text-strong); }
    .pt-pm-s { color:var(--text-body); }
    .pt-rows { list-style:none; margin:0; padding:0; border-top:1px solid var(--line); }
    .pt-rows li { display:grid; grid-template-columns:minmax(9rem,14rem) 4.5rem minmax(0,1fr); gap:0.8rem; padding:0.5rem 0;
      border-bottom:1px solid var(--line); align-items:baseline; font-size:0.9rem; }
    .pt-k { color:var(--text-strong); font-weight:600; }
    .pt-n { font-family:'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; color:var(--text-strong); }
    .pt-n .pt-seed { display:inline; margin-left:0.3rem; }
    .pt-links { color:var(--muted); }
    .pt-links a { color:var(--text-body); }
    .pt-method { color:var(--text-body); font-size:0.9rem; max-width:78ch; padding-left:1.2rem; }
    .pt-method li { margin:0.3rem 0; }
    .pt-method code { font-family:'JetBrains Mono',monospace; font-size:0.84em; }
    .pt-years { max-width:26rem; }
    @media (max-width:640px){
      .pt-matrix thead { display:none; }
      .pt-matrix caption { display:block; width:100%; }
      .pt-matrix, .pt-matrix tbody, .pt-matrix tfoot, .pt-matrix tr { display:block; width:100%; }
      .pt-matrix tr { border-bottom:1px solid var(--line); padding:0.5rem 0; }
      .pt-matrix th, .pt-matrix td { display:flex; justify-content:space-between; gap:0.8rem; border:0; padding:0.15rem 0; }
      .pt-matrix th { display:block; }
      .pt-matrix td::before { content:attr(data-band); color:var(--muted); font-family:'IBM Plex Sans',sans-serif; font-size:0.8rem; }
      .pt-matrix td a, .pt-matrix td { text-align:right; }
      .pt-seed { display:inline; margin-left:0.3rem; }
      .pt-all { border-left:0; }
      .pt-rows li { grid-template-columns:1fr auto; }
      .pt-links { grid-column:1 / -1; }
    }
"""

# Opens the <details> that holds the target list and moves focus to its heading. Works without it: the anchor jumps,
# the reader opens the disclosure.
SCRIPT = r"""<script>
(function(){
  function open(){
    var id=location.hash.slice(1); if(!/^c-[a-z0-9-]+$/.test(id))return;
    var h=document.getElementById(id); if(!h)return;
    var d=h.closest('details'); if(d)d.open=true;
    if(h.tagName==='H3')h.focus({preventScroll:false});
  }
  window.addEventListener('hashchange',open); document.addEventListener('DOMContentLoaded',open);
})();
</script>"""
