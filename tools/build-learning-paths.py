#!/usr/bin/env python3
"""build-learning-paths.py — PRD-Q17 learning paths: data/paths/*.json -> learning-paths.html (generator-owned blocks).

  (none)      dry run: validate every path (V1-V12) and print one line per path
  validate    same, exit 1 on any error
  --apply     validate, render the page blocks between <!--rz-paths:start--> / <!--rz-paths:end--> and
              <!--rz-paths-ld:start--> / <!--rz-paths-ld:end--> in learning-paths.html
  --check     exit 1 when learning-paths.html differs from a fresh render (wired in test-generator-freshness.py)

No number is typed in a path file or here (V7). The values come from data/paths/computed.json, which only
`node tools/test-learning-paths.mjs --compute --write` writes, from the live tier advisor in a real browser; L3
recomputes them at every gate run and fails when this file or the page is stale.
Exit codes: 0 ok, 1 invalid or stale, 2 the Q1 relation file is missing or unreadable.
"""
import glob
import html
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import relations_lib as RL  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = "learning-paths.html"
START, END = "<!--rz-paths:start-->", "<!--rz-paths:end-->"
LD_START, LD_END = "<!--rz-paths-ld:start-->", "<!--rz-paths-ld:end-->"
SCHEMA, COMPUTED_SCHEMA = "rz-learning-path/1", "rz-learning-path-computed/1"
SITE_URL = "https://resistancezero.com/"
PH = re.compile(r"\{(before|after|followUp):(#[A-Za-z][A-Za-z0-9_-]*)\}")
NAMES = re.compile(r"2\(N\+1\)|N\+\d|\b\dN\b|\bTier I{1,3}V?\+?|\bFM-\d\d\b|\bW\d\d\b|\bA\d\b")
NUMBER = re.compile(r"(?<![A-Za-z])\d+(?:[.,]\d+)?")
STEP_IDS = ["read", "terms", "exercise", "incident"]
TOP_KEYS = {"schema", "id", "version", "status", "decidedBy", "decidedOn", "request", "title", "summary", "minutes", "steps", "requiresEdges"}


class PathError(Exception):
    pass


def esc(s):
    return html.escape(str(s), quote=True)


def read(root, rel):
    p = os.path.join(root, rel)
    return open(p, encoding="utf-8").read() if os.path.exists(p) else ""


def load_paths(root):
    out = []
    for f in sorted(glob.glob(os.path.join(root, "data/paths/*.json"))):
        b = os.path.basename(f)
        if b in ("path.schema.json", "computed.json"):
            continue
        txt = open(f, encoding="utf-8").read()
        try:
            out.append((b, len(txt.encode("utf-8")), json.loads(txt)))
        except json.JSONDecodeError as e:
            raise PathError(f"{b}: malformed JSON line {e.lineno}: {e.msg}")
    return out


def load_computed(root):
    txt = read(root, "data/paths/computed.json")
    if not txt:
        return {}
    c = json.loads(txt)
    if c.get("schema") != COMPUTED_SCHEMA:
        raise PathError(f"computed.json: schema {c.get('schema')!r}")
    return c.get("paths", {})


def select_options(page_html, input_id):
    """(default value, {value: label}) of <select id=input_id> on the calculator page."""
    m = re.search(r'<select[^>]*\bid="%s"[^>]*>(.*?)</select>' % re.escape(input_id), page_html, re.S)
    if not m:
        return None, {}
    opts = re.findall(r'<option\s+value="([^"]*)"([^>]*)>([^<]*)', m.group(1))
    default = next((v for v, attrs, _ in opts if re.search(r"\bselected\b", attrs)), opts[0][0] if opts else None)
    return default, {v: html.unescape(t.strip()) for v, _, t in opts}


def text_numbers(s):
    """Literal numbers left in prose once placeholders and names (N+1, 2N, Tier III, FM-03) are removed (V11)."""
    return NUMBER.findall(NAMES.sub(" ", PH.sub(" ", s or "")))


def validate_path(fname, size, p, site, rel, root):
    errs = []
    e = errs.append
    pid = p.get("id", "?")
    if p.get("schema") != SCHEMA:
        e(f"V1 {fname}: schema {p.get('schema')!r}")
    if set(p) - TOP_KEYS:
        e(f"V1 {fname}: unknown key(s) {sorted(set(p) - TOP_KEYS)}")
    if fname != f"{pid}.json":
        e(f"V2 {fname}: id {pid!r} is not the file name")
    if size > 8192:
        e(f"V12 {fname}: {size} bytes > 8,192")
    if p.get("status") == "accepted" and not (p.get("decidedBy") in ("owner", "delegate") and p.get("decidedOn") and re.match(r"^R\d{3,4}$", p.get("request") or "")):
        e(f"V1 {fname}: accepted without a decision record (decidedBy, decidedOn, request)")
    steps = p.get("steps") or []
    if [s.get("id") for s in steps] != STEP_IDS:
        e(f"V1 {fname}: steps must be {STEP_IDS}")
        return errs
    rd, tm, ex, inc = steps
    art = site.articles.get(rd.get("article"))
    if not art:
        e(f"V3 {fname}: article {rd.get('article')!r} not in data/journal.json")
    elif f'id="{rd.get("anchor")}"' not in read(root, art["url"]):
        e(f"V3 {fname}: no id=\"{rd.get('anchor')}\" in {art['url']}")
    for k in tm.get("terms") or []:
        if k not in site.terms:
            e(f"V4 {fname}: term {k!r} not in js/rz-explain-db.js")
    tool = next((t for t in rel["nodes"]["tools"] if t["id"] == ex.get("tool")), None)
    calc_html = read(root, tool["url"]) if tool else ""
    if not tool or tool.get("access") != "public":
        e(f"V5 {fname}: tool {ex.get('tool')!r} is not a public tool in data/relations.json")
    elif f'data-rz-calc="{ex.get("calc")}"' not in calc_html:
        e(f"V5 {fname}: {tool['url']} has no data-rz-calc=\"{ex.get('calc')}\"")
    for ch in (ex.get("change") or []) + ((ex.get("followUp") or {}).get("change") or []):
        default, opts = select_options(calc_html, ch.get("input"))
        if default is None:
            e(f"V6 {fname}: no <select id=\"{ch.get('input')}\"> on the calculator")
            continue
        if ch.get("to") not in opts:
            e(f"V6 {fname}: {ch.get('input')} has no option {ch.get('to')!r}")
        elif opts[ch["to"]] != ch.get("toLabel"):
            e(f"V6 {fname}: {ch.get('input')} option {ch['to']!r} reads {opts[ch['to']]!r}, the path says {ch.get('toLabel')!r}")
        if ch.get("from") != default:
            e(f"V6 {fname}: {ch.get('input')} default is {default!r}, the path says {ch.get('from')!r}")
    sels = {r["selector"] for r in ex.get("expect") or []}
    fsels = {r["selector"] for r in (ex.get("followUp") or {}).get("read") or []}
    for s in sels | fsels:
        if f'id="{s[1:]}"' not in calc_html:
            e(f"V7 {fname}: selector {s} not on the calculator")
    ans = ex.get("answer") or {}
    if ans.get("selector") not in sels:
        e(f"V8 {fname}: answer selector {ans.get('selector')!r} is not one of expect[]")
    for which, s in PH.findall(" ".join([ex.get("question", ""), ex.get("explain", "")])):
        if s not in (fsels if which == "followUp" else sels):
            e(f"V7 {fname}: placeholder {{{which}:{s}}} reads a selector the path does not compute")
    for field in ("question", "explain"):
        nums = text_numbers(ex.get(field))
        if nums:
            e(f"V11 {fname}: literal number(s) {nums} in {field}; use a placeholder")
    d = site.dossiers.get(inc.get("slug"))
    if not d:
        e(f"V9 {fname}: incident {inc.get('slug')!r} not in data/incidents/")
    elif inc.get("mode") not in [m.get("id") for m in (d.get("fmea") or {}).get("modes") or []]:
        e(f"V9 {fname}: {inc.get('slug')} has no FMEA mode {inc.get('mode')}")
    acc = {(x["from"], x["to"]) for x in RL.accepted_edges(rel)}
    for r in p.get("requiresEdges") or []:
        if (r["from"], r["to"]) not in acc:
            e(f"V10 {fname}: Q1 edge {r['from']} -> {r['to']} is not accepted")
    return errs


def validate_all(root=ROOT):
    """(accepted paths, errors, site, rel). Raises SystemExit(2) when the Q1 file is missing."""
    try:
        rel = RL.load(root=root)
    except (OSError, RL.RelationsError) as ex:
        print(f"Q1 relation file missing: paths cannot be published ({ex})")
        raise SystemExit(2)
    site = RL.Site(root)
    paths, errs = load_paths(root), []
    for fname, size, p in paths:
        errs += validate_path(fname, size, p, site, rel, root)
    return [p for _, _, p in paths if p.get("status") == "accepted"], errs, site, rel


def fill(text, vals):
    def sub(m):
        v = (vals.get(m.group(1)) or {}).get(m.group(2))
        if v is None:
            raise PathError(f"computed.json has no {m.group(1)} value for {m.group(2)}")
        return v
    return PH.sub(sub, text or "")


def share_link(root, ex):
    """P2 #rzs= link when the calculator loads js/rz-scenario.js and that file defines readLink (PRD-Q17 §11.5)."""
    import base64
    page = read(root, ex["tool"] + ".html")
    if "js/rz-scenario.js" not in page or "function readLink" not in read(root, "js/rz-scenario.js"):
        return None
    payload = {"v": 1, "calc": ex["calc"], "inputs": {c["input"]: {"t": c["t"], "v": c["to"]} for c in ex["change"]}}
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return ex["tool"] + ".html#rzs=" + base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def render_path(p, vals, site, root, data):
    rd, tm, ex, inc = p["steps"]
    pid = esc(p["id"])
    art = site.articles[rd["article"]]
    d = site.dossiers[inc["slug"]]
    mode = next(m for m in d["fmea"]["modes"] if m["id"] == inc["mode"])
    ans_sel = ex["answer"]["selector"]
    answer = vals["after"][ans_sel]
    chg = ex["change"][0]
    data["paths"].append({"id": p["id"], "version": p["version"], "steps": STEP_IDS,
                          "answer": {"accept": answer, "decimals": ex["answer"]["decimals"]},
                          "inputLabel": chg["label"]})
    link = share_link(root, ex)
    terms = "".join(
        f'\n          <div class="lp-term"><dt>{esc(site.terms[k]["t"])}</dt><dd>{esc(site.terms[k]["d"])}'
        + (f' <a href="{esc(site.terms[k]["link"])}">Glossary entry</a>' if (site.terms[k].get("link") or "").startswith("glossary.html#") else "")
        + "</dd></div>" for k in tm["terms"])
    calc_url = esc(ex["tool"] + ".html")
    applied = (f'\n          <a class="lp-btn" href="{esc(link)}" target="_blank" rel="noopener">Open it with {esc(chg["label"])} = {esc(chg["toLabel"])}</a>'
               if link else "")
    box = lambda step, text: f'<label class="lp-box"><input type="checkbox" data-done="{step}" disabled> {text}</label>'
    state = '<span class="lp-state" data-state>Not done</span>'
    return f'''
<details class="lp-path" id="{pid}" data-path="{pid}" data-version="{p["version"]}">
  <summary><h2>{esc(p["title"])}</h2><span class="lp-line" data-line aria-live="polite">0 of 3 steps done · the incident needs root access</span></summary>
  <p class="lp-sum">{esc(p["summary"])} <span class="lp-min">{len(STEP_IDS)} steps · about {p["minutes"]} minutes</span></p>
  <ol class="lp-steps">
    <li class="lp-step" data-step="read" data-kind="article">
      <span class="lp-k">Read</span>
      <div class="lp-body">
        <p class="lp-title">{esc(art["title"])}</p>
        <p class="lp-sub">{esc(rd["label"])} · <a href="{esc(art["url"])}#{esc(rd["anchor"])}">Open the article section</a></p>
        {box("read", "I have read this section")}
      </div>{state}
    </li>
    <li class="lp-step" data-step="terms" data-kind="terms">
      <span class="lp-k">Terms</span>
      <div class="lp-body">
        <dl class="lp-terms">{terms}
        </dl>
        {box("terms", "I have read these terms")}
      </div>{state}
    </li>
    <li class="lp-step" data-step="exercise" data-kind="exercise">
      <span class="lp-k">Exercise</span>
      <div class="lp-body">
        <p class="lp-q">{esc(fill(ex["question"], vals))}</p>
        <p class="lp-acts"><a class="lp-btn" href="{calc_url}" target="_blank" rel="noopener">Open the tier advisor</a>{applied}</p>
        <form class="lp-ex" novalidate data-ex="{pid}">
          <label for="ans-{pid}">{esc(ex["answer"]["label"])}</label>
          <span class="lp-row"><input id="ans-{pid}" name="ans" inputmode="decimal" autocomplete="off" disabled>
          <button type="submit" class="lp-check" disabled>Check</button><button type="button" class="lp-reveal" data-reveal disabled>Show the answer</button></span>
          <p class="lp-result" role="status"></p>
          <p class="lp-explain" hidden>{esc(fill(ex.get("explain", ""), vals))}</p>
        </form>
      </div>{state}
    </li>
    <li class="lp-step" data-step="incident" data-kind="incident" data-access="root">
      <span class="lp-k">Incident</span>
      <div class="lp-body">
        <p class="lp-title"><a href="incident-{esc(inc["slug"])}.html#{esc(inc["mode"])}">{esc(RL.incident_label(d))}</a> <span class="lp-access">{RL.ACCESS_WORD}</span></p>
        <p class="lp-sub">{esc(inc["mode"])} · {esc(mode["item"])}</p>
        {box("incident", "I have read this case")}
      </div>{state}
    </li>
  </ol>
  <p class="lp-foot"><button type="button" class="lp-reset" disabled>Reset this path</button><span class="lp-confirm" hidden>Clear progress for this path? <button type="button" data-clear>Clear</button> <button type="button" data-keep>Keep</button></span></p>
</details>'''


def render(root=ROOT):
    paths, errs, site, _rel = validate_all(root)
    if errs:
        raise PathError("\n".join(errs))
    computed = load_computed(root)
    data = {"v": 1, "paths": []}
    blocks = []
    for p in paths:
        vals = computed.get(p["id"])
        if not vals:
            raise PathError(f"computed.json has no values for {p['id']}: run node tools/test-learning-paths.mjs --compute --write")
        blocks.append(render_path(p, vals, site, root, data))
    js = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    body = f'\n<script type="application/json" id="rz-paths-data">{js}</script>' + "".join(blocks) + "\n"
    items = [{"@type": "ListItem", "position": i + 1, "item": {
        "@type": "LearningResource", "name": p["title"], "description": p["summary"],
        "url": f"{SITE_URL}{PAGE}#{p['id']}", "timeRequired": f"PT{p['minutes']}M", "learningResourceType": "learning path",
        "isAccessibleForFree": True}} for i, p in enumerate(paths)]
    ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList", "name": "Learning paths", "itemListElement": items},
                    ensure_ascii=False, indent=1).replace("</", "<\\/")
    return body, f'\n<script type="application/ld+json">\n{ld}\n</script>\n', paths


def splice(src, start, end, inner):
    if src.count(start) != 1 or src.count(end) != 1 or src.index(end) < src.index(start):
        raise PathError(f"{PAGE}: marker pair {start} / {end} missing or broken")
    return src[:src.index(start) + len(start)] + inner + src[src.index(end):]


def main(argv):
    root = ROOT
    if "--root" in argv:
        root = os.path.abspath(argv[argv.index("--root") + 1])
    try:
        if "--apply" in argv or "--check" in argv:
            body, ld, paths = render(root)
            page = os.path.join(root, PAGE)
            src = open(page, encoding="utf-8").read()
            out = splice(splice(src, START, END, body), LD_START, LD_END, ld)
            if "--check" in argv:
                if out != src:
                    print(f"[build-learning-paths] STALE — {PAGE} differs from a fresh render; run --apply")
                    return 1
                print(f"[build-learning-paths] CURRENT — {len(paths)} path(s)")
                return 0
            if out != src:
                open(page, "w", encoding="utf-8").write(out)
            print(f"[build-learning-paths] wrote {PAGE if out != src else 'nothing'} — {len(paths)} path(s)")
            return 0
        paths, errs, _s, _r = validate_all(root)
        for e in errs:
            print("FAIL " + e)
        print(f"[build-learning-paths] {len(paths)} accepted path(s), {len(errs)} error(s)")
        return 1 if errs else 0
    except PathError as ex:
        print(f"[build-learning-paths] FAIL {ex}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
