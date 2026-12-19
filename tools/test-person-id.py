#!/usr/bin/env python3
"""Every JSON-LD Person node for the site author carries the one entity @id (SEO ledger row 13).

Search engines merge author signals only when every page names the same entity. Before 2026-12-19,
3 Person nodes carried `@id` https://resistancezero.com/#person and 296 on 188 pages carried none,
so each page declared a fresh, anonymous "Bagus Dwi Permana".

    python3 tools/test-person-id.py            # exit 1 on any author Person node without the @id
    python3 tools/test-person-id.py --apply    # insert the @id in place (text edit, formatting kept)

Rules
  P1  every Person node whose name is the author has "@id": "https://resistancezero.com/#person"
  P2  no Person node carries a different @id under the author's name
  P3  every ld+json block still parses after --apply (checked on every run)
  P4  every linkedin.com/in/ link on a page or in a generator names the one profile (bagus-dwi-permana-ba90b092)
Pages: every tracked *.html outside node_modules, tools/ and Apps/.
"""
import glob
import json
import os
import re
import sys

AUTHOR = 'Bagus Dwi Permana'
PID = 'https://resistancezero.com/#person'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LD_RE = re.compile(r'(<script[^>]*application/ld\+json[^>]*>)(.*?)(</script>)', re.S)
TYPE_RE = re.compile(r'"@type"\s*:\s*"Person"')
LINKEDIN = 'bagus-dwi-permana-ba90b092'
LI_RE = re.compile(r'linkedin\.com/in/([A-Za-z0-9_-]+)')


def pages():
    os.chdir(ROOT)
    for p in sorted(glob.glob('**/*.html', recursive=True)):
        if p.startswith(('node_modules', 'tools/', 'Apps/')):
            continue
        yield p


def persons(o, out):
    if isinstance(o, dict):
        t = o.get('@type')
        if t == 'Person' or (isinstance(t, list) and 'Person' in t):
            out.append(o)
        for v in o.values():
            persons(v, out)
    elif isinstance(o, list):
        for v in o:
            persons(v, out)
    return out


def fix_block(body):
    """Insert the @id before each author Person "@type" that has none. Returns new body."""
    data = json.loads(body)
    if not any(n.get('name') == AUTHOR and not n.get('@id') for n in persons(data, [])):
        return body
    out, last = [], 0
    for m in TYPE_RE.finditer(body):
        # The node's own keys sit between this "@type" and the next unbalanced "}" — check name there.
        depth, i = 0, m.end()
        while i < len(body):
            c = body[i]
            if c in '{[':
                depth += 1
            elif c in '}]':
                if depth == 0:
                    break
                depth -= 1
            i += 1
        # Scan backwards to the node's opening brace for keys written before "@type".
        depth, j = 0, m.start() - 1
        while j >= 0:
            c = body[j]
            if c in '}]':
                depth += 1
            elif c in '{[':
                if depth == 0:
                    break
                depth -= 1
            j -= 1
        node = body[j:i + 1]
        if '"@id"' in node or ('"' + AUTHOR + '"') not in node:
            continue
        out.append(body[last:m.start()])
        out.append('"@id": "' + PID + '", ')
        last = m.start()
    out.append(body[last:])
    return ''.join(out)


def main():
    apply = '--apply' in sys.argv
    missing, wrong, bad, changed = [], [], [], 0
    for p in pages():
        src = open(p, encoding='utf-8').read()
        new = src
        if apply:
            new = LD_RE.sub(lambda m: m.group(1) + fix_block(m.group(2)) + m.group(3)
                            if TYPE_RE.search(m.group(2)) else m.group(0), src)
            if new != src:
                open(p, 'w', encoding='utf-8').write(new)
                changed += 1
        for m in LD_RE.finditer(new):
            try:
                data = json.loads(m.group(2))
            except ValueError as e:
                bad.append('%s: %s' % (p, e))
                continue
            for n in persons(data, []):
                if n.get('name') != AUTHOR:
                    continue
                if not n.get('@id'):
                    missing.append(p)
                elif n['@id'] != PID:
                    wrong.append('%s: %s' % (p, n['@id']))
    # P4: one LinkedIn profile. Before 2026-12-19 five slugs were published; four were vanity slugs added by later
    # sweeps. The real one carries LinkedIn's assigned suffix and has been on the homepage since 2026-02-07.
    slugs = {}
    for p in list(pages()) + sorted(glob.glob('tools/*.py')) + sorted(glob.glob('tools/*.mjs')):
        for s in LI_RE.findall(open(p, encoding='utf-8', errors='ignore').read()):
            if s != LINKEDIN:
                slugs.setdefault(s, []).append(p)
    wrong += ['%s: linkedin.com/in/%s (%d files)' % (v[0], k, len(v)) for k, v in sorted(slugs.items())]
    if apply:
        print('applied: %d pages changed' % changed)
    print('P1 author Person nodes without @id: %d (%d pages)' % (len(missing), len(set(missing))))
    print('P2/P4 author nodes with another @id, or another LinkedIn slug: %d' % len(wrong))
    print('P3 ld+json blocks that do not parse: %d' % len(bad))
    for line in (sorted(set(missing))[:10] + wrong[:10] + bad[:10]):
        print('  ' + line)
    ok = not (missing or wrong or bad)
    print('RESULT ' + ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
