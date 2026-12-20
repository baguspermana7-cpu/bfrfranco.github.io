#!/usr/bin/env python3
"""test-site-hygiene.py — site-wide laws from the 2026-12-16 full audit (standarization/LESSONS_LEARNED_STANDARD.md).

Every page a visitor can reach (tracked *.html outside the robots-Disallowed folders) is checked, not a registry
of pages: the audit found a footer link that a registry-scoped gate could not see.

  H1 every local href/src on a reachable page resolves to a file in the tree (no 404 from our own links)
  H2 every external <script src> carries integrity= and crossorigin= (supply chain), except dynamic loaders listed
     in DYNAMIC_LOADERS, whose files change by design and cannot be pinned
  H3 every reachable page is either in sitemap.xml or says noindex, or is listed in INDEX_EXEMPT with a reason
     (no page is crawlable by accident)
  H4 every target="_blank" link carries rel noopener or noreferrer
  H5 no page that says noindex is listed in sitemap.xml (a contradiction engines resolve their own way); added
     2026-12-20 with the decisions on FULL_AUDIT G-8 (embed gallery noindex) and G-10 / SEO ledger row 12

Run:  python3 tools/test-site-hygiene.py            (exit 1 on any failure)
      python3 tools/test-site-hygiene.py --self-test (each law must fail on a planted defect)
"""
import os
import re
import subprocess
import sys
from urllib.parse import unquote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DYNAMIC_LOADERS = {"www.googletagmanager.com": "gtag.js is served per property and changes without a version"}
INDEX_EXEMPT = {
    "404.html": "error page, served for missing paths",
    "google1b98e0817bd5aa88.html": "Search Console verification file",
    "changelog.html": "public release log; crawlable on purpose, not promoted in the sitemap",
}
SKIP_SCHEMES = ("http:", "https:", "//", "mailto:", "tel:", "javascript:", "data:", "blob:", "#")


def disallowed():
    txt = open(os.path.join(ROOT, "robots.txt"), encoding="utf-8").read()
    return sorted(set(re.findall(r"^Disallow:\s*(\S+)", txt, re.M)))


def reachable_pages():
    out = subprocess.run(["git", "-C", ROOT, "ls-files", "*.html"], capture_output=True, text=True, check=True).stdout
    dis = disallowed()
    return [f for f in out.split("\n") if f and not any(("/" + f).startswith(d) for d in dis)]


def tracked_files():
    out = subprocess.run(["git", "-C", ROOT, "ls-files"], capture_output=True, text=True, check=True).stdout
    return set(out.split("\n"))


def sitemap_paths():
    xml = open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
    paths = set()
    for loc in re.findall(r"<loc>([^<]+)</loc>", xml):
        p = unquote(urlparse(loc).path).lstrip("/")
        paths.add(p + "index.html" if p == "" or p.endswith("/") else p)
    return paths


def strip_scripts(src):
    return re.sub(r"<script\b(?![^>]*\bsrc=)[^>]*>.*?</script>", "", src, flags=re.S | re.I)


def check(pages, read, tracked, smap):
    fails = {"H1": [], "H2": [], "H3": [], "H4": [], "H5": []}
    for f in pages:
        src = read(f)
        markup = strip_scripts(src)
        base = os.path.dirname(f)
        for attr, ref in re.findall(r"(?<![\w-])(href|src)=[\"']([^\"']+)[\"']", markup):
            if ref.startswith(SKIP_SCHEMES) or "${" in ref or "{{" in ref or "'+" in ref or "+'" in ref:
                continue
            path = unquote(ref.split("#")[0].split("?")[0])
            if not path:
                continue
            tgt = path.lstrip("/") if path.startswith("/") else os.path.normpath(os.path.join(base, path))
            if tgt.endswith("/") or tgt in (".", ""):
                tgt = os.path.join(tgt, "index.html").lstrip("./") if tgt not in (".", "") else "index.html"
            if tgt not in tracked and os.path.join(tgt, "index.html") not in tracked:
                fails["H1"].append(f"{f}: {attr}={ref}")
        for m in re.finditer(r"<script\b([^>]*)\bsrc=[\"']((?:https?:)?//([^/\"']+)[^\"']*)[\"']([^>]*)>", src, re.I):
            attrs, host = m.group(1) + m.group(4), m.group(3)
            if host in DYNAMIC_LOADERS:
                continue
            if "integrity=" not in attrs or "crossorigin" not in attrs:
                fails["H2"].append(f"{f}: {m.group(2)}")
        head = src[: src.find("</head>")] if "</head>" in src else src[:20000]
        robots = re.search(r"<meta[^>]+name=[\"']robots[\"'][^>]*>", head, re.I)
        noindex = bool(robots and "noindex" in robots.group(0).lower())
        refresh = bool(re.search(r"http-equiv=[\"']refresh", head, re.I))
        if not (f in smap or noindex or refresh or f in INDEX_EXEMPT):
            fails["H3"].append(f"{f}: not in sitemap.xml and not noindex")
        if noindex and f in smap:
            fails["H5"].append(f"{f}: says noindex but is listed in sitemap.xml")
        for a in re.findall(r"<a\b[^>]*target=[\"']_blank[\"'][^>]*>", markup, re.I):
            if not re.search(r"rel=[\"'][^\"']*(noopener|noreferrer)", a, re.I):
                fails["H4"].append(f"{f}: {a[:120]}")
    return fails


def self_test():
    tracked = {"a.html", "b.html", "manual/x.html"}
    smap = {"a.html"}
    planted = {
        "H1": '<a href="manual/missing.html">m</a><button data-src="plant">p</button>',
        "H2": '<script src="https://cdn.jsdelivr.net/npm/x@1/x.js"></script>',
        "H3": "",
        "H4": '<a href="https://example.org" target="_blank">x</a>',
        "H5": "",
    }
    ok = True
    for law, body in planted.items():
        page = "b.html" if law == "H3" else "a.html"
        head = '<meta name="robots" content="noindex">' if law == "H5" else ""
        fails = check([page], lambda f, b=body, h=head: "<html><head>" + h + "</head><body>" + b + "</body></html>", tracked, smap)
        hit = bool(fails[law])
        print(f"  self-test {law}: {'RED on planted defect' if hit else 'DID NOT FAIL'}")
        ok &= hit
    clean = check(["a.html"], lambda f: '<html><head></head><body><a href="manual/x.html" target="_blank" rel="noopener">m</a><button data-src="plant">p</button>'
                  '<script src="https://cdn.jsdelivr.net/npm/x@1/x.js" integrity="sha384-x" crossorigin="anonymous"></script>'
                  "</body></html>", tracked, smap)
    clean_ok = not any(clean.values())
    print(f"  self-test clean page: {'GREEN' if clean_ok else 'FALSE FAIL ' + str(clean)}")
    return ok and clean_ok


def main():
    if "--self-test" in sys.argv:
        sys.exit(0 if self_test() else 1)
    pages = reachable_pages()
    cache = {}

    def read(f):
        if f not in cache:
            cache[f] = open(os.path.join(ROOT, f), encoding="utf-8", errors="replace").read()
        return cache[f]

    fails = check(pages, read, tracked_files(), sitemap_paths())
    names = {"H1": "local links resolve", "H2": "external scripts pinned with SRI",
             "H3": "every reachable page is in the sitemap or noindex", "H4": "target=_blank carries noopener",
             "H5": "no noindex page is listed in the sitemap"}
    bad = 0
    for law, items in fails.items():
        print(f"{'PASS' if not items else 'FAIL'} {law} {names[law]}" + (f" — {len(items)}" if items else ""))
        for i in items[:25]:
            print("    " + i)
        bad += len(items)
    print(f"{'PASS' if not bad else 'FAIL'} test-site-hygiene — {len(pages)} reachable pages")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
