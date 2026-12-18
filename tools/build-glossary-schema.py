#!/usr/bin/env python3
"""build-glossary-schema.py — glossary.html DefinedTermSet built from the visible terms (SEO ledger row 19).

Every visible term (<div class="term" id="term-…">) becomes one DefinedTerm:
  name          the <h3 class="term-name"> text without its (…) span
  alternateName the span text, parentheses stripped (when present)
  url           https://resistancezero.com/glossary.html#<id>
  description   the first sentence of the visible definition, copied verbatim (never a rewrite)

Laws (--check, also run by tools/test-generator-freshness.py):
  G1  each visible term appears exactly once, by url; no schema term without a visible anchor
  G2  each description is a verbatim prefix of its visible definition
  G3  the block on disk equals a fresh build (freshness)

  --apply   rewrite the block in glossary.html
  --check   exit 1 on any law failure (default)
"""
import argparse
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "glossary.html"
BASE = "https://resistancezero.com/glossary.html"
TERM_RE = re.compile(
    r'<div class="term" id="(term-[^"]+)"><h3 class="term-name">(.*?)</h3><p class="term-def">(.*?)</p>', re.S)
BLOCK_RE = re.compile(
    r'(    <!-- Structured Data - DefinedTermSet[^\n]*-->\n    <script type="application/ld\+json">\n)(.*?)(\n    </script>)',
    re.S)
ABBREV = ("e.g.", "i.e.", "approx.", "vs.", "etc.", "Fig.", "No.", "St.", "Inc.", "Ltd.", "cf.")
MIN_DESC = 40


def text(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def first_sentence(definition):
    """Shortest verbatim prefix ending a sentence that is at least MIN_DESC chars."""
    for m in re.finditer(r"[.!?](?=\s+[A-Z(\"'])", definition):
        end = m.end()
        head = definition[:end]
        if any(head.endswith(a) for a in ABBREV):
            continue
        if len(head) >= MIN_DESC:
            return head
    return definition


def visible_terms(page):
    out = []
    for m in TERM_RE.finditer(page):
        anchor, head, body = m.group(1), m.group(2), m.group(3)
        span = re.search(r'<span class="term-full">(.*?)</span>', head, re.S)
        name = text(re.sub(r'<span class="term-full">.*?</span>', "", head, flags=re.S))
        alt = text(span.group(1)).strip("() ").strip() if span else ""
        out.append({"id": anchor, "name": name, "alt": alt, "def": text(body)})
    return out


def build_block(terms):
    lines = ['    {', '        "@context": "https://schema.org",', '        "@type": "DefinedTermSet",',
             '        "name": "Data Center Glossary",', f'        "url": "{BASE}",', '        "hasDefinedTerm": [']
    rows = []
    for t in terms:
        node = {"@type": "DefinedTerm", "name": t["name"]}
        if t["alt"]:
            node["alternateName"] = t["alt"]
        node["url"] = f'{BASE}#{t["id"]}'
        node["description"] = first_sentence(t["def"])
        rows.append("            " + json.dumps(node, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/"))
    lines.append(",\n".join(rows))
    lines += ['        ]', '    }']
    return "\n".join(lines)


def check_laws(page, terms):
    fails = []
    m = BLOCK_RE.search(page)
    if not m:
        return ["G1 DefinedTermSet block not found"]
    try:
        data = json.loads(m.group(2))
    except json.JSONDecodeError as e:
        return [f"G1 DefinedTermSet block is not valid JSON: {e}"]
    nodes = data.get("hasDefinedTerm", [])
    by_url = {}
    for n in nodes:
        by_url.setdefault(n.get("url", ""), []).append(n)
    vis = {f'{BASE}#{t["id"]}': t for t in terms}
    missing = [u for u in vis if u not in by_url]
    dup = [u for u, v in by_url.items() if len(v) > 1]
    orphan = [n.get("name") for n in nodes if n.get("url") not in vis]
    if missing:
        fails.append(f"G1 {len(missing)} of {len(vis)} visible terms missing from the schema")
    if dup:
        fails.append(f"G1 {len(dup)} terms listed more than once")
    if orphan:
        fails.append(f"G1 {len(orphan)} schema terms have no visible anchor: {orphan[:5]}")
    drift = [n.get("name") for n in nodes
             if n.get("url") in vis and not vis[n["url"]]["def"].startswith(n.get("description", "\0"))]
    if drift:
        fails.append(f"G2 {len(drift)} descriptions are not a verbatim prefix of the visible definition: {drift[:5]}")
    if m.group(2) != build_block(terms):
        fails.append("G3 block differs from a fresh build (run --apply)")
    return fails


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    page = PAGE.read_text(encoding="utf-8")
    terms = visible_terms(page)
    if args.apply:
        m = BLOCK_RE.search(page)
        if not m:
            sys.exit("DefinedTermSet block not found")
        head = re.sub(r"\(.*?\)", f"({len(terms)} visible terms, built by tools/build-glossary-schema.py)", m.group(1), count=1)
        page = page[:m.start()] + head + build_block(terms) + m.group(3) + page[m.end():]
        PAGE.write_text(page, encoding="utf-8")
        print(f"applied: {len(terms)} DefinedTerm nodes")
    fails = check_laws(page, terms)
    for f in fails:
        print("FAIL " + f)
    print(f"RESULT FAIL ({len(fails)})" if fails else f"PASS glossary schema G1-G3 — {len(terms)} visible terms, all in the DefinedTermSet")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
