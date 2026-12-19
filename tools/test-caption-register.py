#!/usr/bin/env python3
"""A figure caption's argument is set in prose type, never the mono instrument register (UIUX ledger row 10).

On editorial pages every <figcaption> renders in IBM Plex Mono (css/rz-article-dark.css). That register is for a
label, a reading or a source line. A caption that argues is split by tools/build-article-diagrams.mjs
captionMarkup() into .rz-figcaption-lead (mono) + .rz-figcaption-note (prose).

    python3 tools/test-caption-register.py            # exit 1 on a finding
    python3 tools/test-caption-register.py --plant    # adds one 300-character mono caption in memory; must fail

Rules (pages with data-rz-register="editorial"; <script> bodies ignored)
  C1  a .rz-figcaption whose text is over 140 characters carries the lead/note split
  C2  a plain <figcaption> (no rz-figcaption class) is at most 250 characters: past that it is an argument in mono
      (2026-12-19: longest plain caption 214, a chart source line; median 118)
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAP_RE = re.compile(r'<figcaption([^>]*)>(.*?)</figcaption>', re.S)
SPLIT_MAX, PLAIN_MAX = 140, 250


def text(fragment):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', fragment)).strip()


def check(page, src, out):
    body = re.sub(r'<script\b.*?</script>', '', src, flags=re.S)
    for m in CAP_RE.finditer(body):
        attrs, inner = m.group(1), m.group(2)
        n = len(text(inner))
        if 'rz-figcaption' in attrs:
            if n > SPLIT_MAX and 'rz-figcaption-note' not in inner:
                out.append('C1 %s: .rz-figcaption of %d characters has no lead/note split' % (page, n))
        elif n > PLAIN_MAX:
            out.append('C2 %s: plain figcaption of %d characters renders as mono argument: "%s…"'
                       % (page, n, text(inner)[:60]))


def main():
    os.chdir(ROOT)
    findings, pages = [], 0
    for p in sorted(glob.glob('**/*.html', recursive=True)):
        if p.startswith(('node_modules', 'tools/', 'Apps/')):
            continue
        src = open(p, encoding='utf-8', errors='ignore').read()
        if 'data-rz-register="editorial"' not in src:
            continue
        pages += 1
        if '--plant' in sys.argv and pages == 1:
            src += '<figcaption>' + ('An argument set in the instrument register. ' * 7) + '</figcaption>'
        check(p, src, findings)
    print('caption register: %d editorial pages, %d finding(s)' % (pages, len(findings)))
    for f in findings:
        print('  ' + f)
    print('RESULT ' + ('FAIL' if findings else 'PASS'))
    return 1 if findings else 0


if __name__ == '__main__':
    sys.exit(main())
