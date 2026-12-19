#!/usr/bin/env python3
"""A page's JSON-LD dateModified agrees with what the reader can see (SEO ledger row 18).

Google reads dateModified as "significantly updated" and expects the visible page to say the same. Before
2026-12-19 the tree had: articles 5-7 dated "modified" December 2025 by a commit made in February 2026,
while articles 5 and 6 visibly said "Updated Feb 2026"; geopolitics-1 "modified" by a dark-mode fix; article-26
expanded on 2026-06-24 with nothing visible saying so.

    python3 tools/test-date-modified.py            # exit 1 on a finding
    python3 tools/test-date-modified.py --plant    # one page in memory gets dateModified a year after publishing

Rules (every tracked *.html outside node_modules, tools/, Apps/; dates compared by year-month)
  R1  dateModified is not earlier than datePublished
  R2  dateModified is not earlier than any visible "Updated <date>" stamp on the page
  R3  a dateModified that differs from datePublished is shown: the page carries a visible "Updated <date>"
      stamp in the same month. Pages without datePublished are not checked by R1/R3.
"""
import glob
import html
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MONTHS = {m: i + 1 for i, m in enumerate(
    ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'])}
DM_RE = re.compile(r'"dateModified"\s*:\s*"(\d{4})-(\d{2})')
DP_RE = re.compile(r'"datePublished"\s*:\s*"(\d{4})-(\d{2})')
# "Updated Feb 2026", "Updated November 1, 2026", "updated 24 Jun 2026", "updated 2026-06"
STAMP_RE = re.compile(r'\bupdated\s*:?\s*(?:(\d{4})-(\d{2})|(?:\d{1,2}\s+)?([a-z]{3})[a-z]*\.?\s+(?:\d{1,2},?\s+)?(\d{4}))',
                      re.I)


def visible(src):
    body = re.sub(r'<(script|style)\b.*?</\1>', ' ', src, flags=re.S | re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', body)))


def stamps(text):
    out = []
    for m in STAMP_RE.finditer(text):
        if m.group(1):
            out.append((int(m.group(1)), int(m.group(2))))
        elif m.group(3) and m.group(3).lower() in MONTHS:
            out.append((int(m.group(4)), MONTHS[m.group(3).lower()]))
    return out


def check(page, src, out):
    dm = [(int(y), int(mo)) for y, mo in DM_RE.findall(src)]
    if not dm:
        return
    dp = [(int(y), int(mo)) for y, mo in DP_RE.findall(src)]
    seen = stamps(visible(src))
    mod = max(dm)
    fmt = lambda ym: '%04d-%02d' % ym
    if dp and mod < min(dp):
        out.append('R1 %s: dateModified %s is before datePublished %s' % (page, fmt(mod), fmt(min(dp))))
    if seen and mod < max(seen):
        out.append('R2 %s: dateModified %s is before the visible "Updated %s"' % (page, fmt(mod), fmt(max(seen))))
    if dp and mod != max(dp) and mod not in seen:
        out.append('R3 %s: dateModified %s differs from datePublished %s and no visible "Updated" stamp shows it'
                   % (page, fmt(mod), fmt(max(dp))))


def main():
    os.chdir(ROOT)
    findings, n = [], 0
    for p in sorted(glob.glob('**/*.html', recursive=True)):
        if p.startswith(('node_modules', 'tools/', 'Apps/')):
            continue
        src = open(p, encoding='utf-8', errors='ignore').read()
        if '"dateModified"' not in src:
            continue
        n += 1
        if '--plant' in sys.argv and n == 1:
            src = DM_RE.sub(lambda m: '"dateModified": "%d-%s' % (int(m.group(1)) + 1, m.group(2)), src)
        check(p, src, findings)
    print('dateModified: %d pages declare it, %d finding(s)' % (n, len(findings)))
    for f in findings:
        print('  ' + f)
    print('RESULT ' + ('FAIL' if findings else 'PASS'))
    return 1 if findings else 0


if __name__ == '__main__':
    sys.exit(main())
