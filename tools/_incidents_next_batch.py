#!/usr/bin/env python3
"""Emit the next N incidents to research, in the rank order of data/incidents/_build-order.json (PRD-Q09 FR-12),
as a compact args array for the research Workflow. Usage:
  python3 tools/_incidents_next_batch.py [N]
The order and the duplicate handling come from tools/incidents_build_order.py; there is no hand-kept skip set
(PRD-Q09 F9: the old one named slugs that were not in the list and missed marked duplicates)."""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = int(sys.argv[1]) if len(sys.argv) > 1 else 5
order = json.load(open(os.path.join(ROOT, 'data/incidents/_build-order.json'), encoding='utf-8'))
master = {x['slug']: x for x in json.load(open(os.path.join(ROOT, 'data/incidents/_master-list.json'),
                                                encoding='utf-8'))['incidents']}
batch = []
for c in order['candidates'][:N]:
    x = master[c['slug']]
    basis = {b['url'] for b in c['r1Basis']}
    srcs = [s for s in x.get('candidateSources', []) if s.get('url') in basis]
    srcs += [s for s in x.get('candidateSources', []) if s.get('url') not in basis][:2]
    batch.append({
        'slug': x['slug'], 'title': x['title'], 'operator': x['operator'],
        'dcName': x.get('dcName', ''), 'location': x.get('location', {}),
        'date': x['date'], 'category': x.get('category', []),
        'brief': x['brief'], 'officialPostmortem': x['officialPostmortem'],
        'sources': srcs,
    })
cov = order['coverage']
done = cov['built'] + len(cov['builtOutsideList'])
sys.stderr.write(f"[next-batch] {len(batch)} incidents · {len(order['candidates']) - len(batch)} remain after · "
                 f"{done} done\n")
print(json.dumps(batch, ensure_ascii=False))
