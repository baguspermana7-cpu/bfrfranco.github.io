# Lessons learned — rules so a mistake is made once

Owner, 2026-12-16: "put as lesson learnt standarization agar tidak mengulang kesalahannya".

Each lesson names the mistake as it happened, the rule that prevents it, and the gate or routine that enforces the
rule. A lesson without enforcement is a wish: if a rule here has no gate, it says so and says what replaces one.
Add a lesson in the same release as the fix that taught it. Source of the first eight: the full audit of
2026-12-16 (`standarization/Audit result/FULL_AUDIT_2026-12-16.md`).

| id | what went wrong | rule | enforced by |
|---|---|---|---|
| L1 | Internal docs, tools and a Firebase key sat in robots-Disallowed folders that still answer 200; robots.txt was treated as a lock | robots.txt only asks crawlers to stay out. This repository and everything GitHub Pages serves are public. Nothing secret ever enters the tree, in any folder. | `test-no-client-secrets.mjs` X1.2a in the ship gate (11 patterns, all tracked text files); X1.2b red until the baseline is empty |
| L2 | `tier-advisor.html` linked a manual that does not exist while the manual-link gate passed 204 checks: it checks registry links, not the footer someone typed | A gate that iterates a registry proves the registry. For anything a visitor can reach (links, scripts, indexing), iterate the reachable pages themselves. | `test-site-hygiene.py` H1: every local href/src on every reachable page resolves |
| L3 | The homepage ran four CDN scripts with no integrity check | A third-party script is pinned to an exact version AND carries `integrity` + `crossorigin`. Only a loader that changes by design (gtag) is exempt, by name, with the reason. | H2 |
| L4 | Seven pages were crawlable by accident (widgets, e-mail signature fragments) | Every reachable page declares its intent: in the sitemap, `noindex`, or listed in `INDEX_EXEMPT` with a reason. A fragment without `<head>` goes under a robots `Disallow`. | H3 |
| L5 | An owner action (restrict the Firebase key) stayed open 35 days with every gate green | A baselined finding carries the date it opened. Every release report lists open owner actions with their age; past 30 days it is written first, not last. | routine (release report); no gate can make the owner act |
| L6 | Two audit "findings" were the scanner: an apostrophe cut a description regex, `data-src=` matched `src=` | Prove a count by a second method before it becomes a finding; a gate's self-test plants the near-miss that fooled it. | H1 self-test plants `data-src`; memory `feedback_a_count_is_not_a_finding` |
| L7 | The SEO ledger said "last updated 2026-11-14" while 144 releases shipped after it; its numbers were quoted as current | A ledger figure is quoted only after re-measuring it. A ledger older than 30 days is re-measured before any audit is reported. | routine; each ledger has a "How to re-measure" block |
| L8 | Fixed findings came back because no gate held them | Every fixed finding gets its gate in `tools/ship-gate.sh` in the same release; the gate must fail on the old tree first. | review rule; `test-site-hygiene.py` red on v3.133.6 (15 failures: H1 2, H2 4, H3 7, H4 2) before green |

## How to add a lesson

1. Write the mistake as it happened (file, count, date), not as a principle.
2. Write the rule in one or two sentences a reviewer can check.
3. Name the gate. If none can exist, say why and name the routine instead.
4. Ship it with the fix, and link the audit or incident that taught it.
