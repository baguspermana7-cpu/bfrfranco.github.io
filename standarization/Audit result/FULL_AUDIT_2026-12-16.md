# Full audit — SEO, GEO, crawl coverage and security (2026-12-16, site v3.133.6 → v3.134.0)

Owner, 2026-12-16: "Full audit seo, geo dll. Kasih rekomendasi improvement and need to do. Audit security juga full.
Lalu buat plan fix and put as lesson learnt standarization agar tidak mengulang kesalahannya" and "Cek map robot
jgn ada page, engine dll yg miss".

**Method.** Static measurement of the tree at `origin/main` 8de4001d7 plus live probes of https://resistancezero.com.
Every count below was re-proved by a second method before it was written down (LESSONS_LEARNED_STANDARD L6).
Nothing here is a Lighthouse or Search Console figure. Lessons are in `standarization/LESSONS_LEARNED_STANDARD.md`;
SEO rows that stay open also live in `SEO_AUDIT_LEDGER.md`.

## 1. Coverage: is any page or engine missing? (owner question)

| check | result | evidence |
|---|---|---|
| Reachable pages (tracked `*.html` outside robots `Disallow`) | **308** | `git ls-files '*.html'` minus 11 Disallow prefixes |
| …in `sitemap.xml` | 213 | `build-sitemap.py --check`: current, 213 URLs |
| …`noindex` on purpose | 84 | 50 incident pages, LTC labs, account/compare/dashboard, plan-*, rz-* mock-ups, privacy, terms |
| …neither (crawlable by accident) | **11 → 0** | 3 embed widgets + 4 email-signature fragments fixed in v3.134.0; 404, Search Console file, changelog, embed gallery exempt with a written reason |
| Sitemap URL with no file, noindex, robots-blocked or a different canonical | 0 | own inventory script |
| Sitemap URLs missing from `llms.txt` | 0 | `build-llms-txt.py --check` current |
| Engines (`js/*engine*.js`) without an indexed page | 0 of 6 | conv 18 indexed pages, dcai 5, fire 3, cdu 1, network-anim 112, engine-versions 9 |
| Technical manuals (`manual/*.html`, 43) not in the sitemap | 0 | |
| Calculators whose input groups lack a manual link | 0 of 11 | `test-manual-links.mjs` 204 checks |
| Broken local links on reachable pages | **2 → 0** | `tier-advisor.html` → `manual/tier-advisor.html` (live 404); `ai-engineering-maintenance.html` → `docs/research/csv/` (live 404, GitHub Pages serves no folder listing) |
| Titles duplicated / pages without one `<h1>` / images without `alt` / pages without `lang` | 0 / 0 / 0 / 0 | 213 sitemap pages |
| `lastmod` older than the page's last commit | 0 | `git log -1 --format=%cs` per page |
| robots.txt allows the AI crawlers | yes | 15 named agents share the main group |

## 2. Findings

Severity: HIGH = exploitable or public harm now; MEDIUM = real weakness, limited reach; LOW = hygiene.
Status: FIXED (v3.134.0, with the gate that keeps it fixed) · OPEN (engineering) · OWNER (an action only the owner
can take) · DECISION (owner choice).

### Security

| id | sev | finding | evidence | action | status |
|---|---|---|---|---|---|
| S-1 | MEDIUM | A Firebase Web API key sits in two public files, both served live | secret gate baseline: 3 hits (google-api-key ×2, generic-secret-assignment ×1, the same key) in `standarization/SUPABASE_FIREBASE_SETUP.md` and `audit-reports/F-tech-debt.md`; both URLs answer 200; baseline opened 2026-11-11 (35 days) | A Firebase web key identifies the project and is not a secret by design; the risk is an unrestricted key. Owner: Google Cloud console → Credentials → restrict the key to HTTP referrer `resistancezero.com/*` and to the Firebase APIs used (or rotate it). Then I remove the literal from both docs and the baseline goes empty (law X1.2b). | OWNER (OA-3) |
| S-2 | MEDIUM | No security headers at all; plain HTTP is served | live `curl -I`: no `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; `http://resistancezero.com/` → `200 OK` (ledger row 14, open since 2026-09-20) | Owner: GitHub → Settings → Pages → Enforce HTTPS (fixes the redirect; re-check HSTS after). GitHub Pages cannot send custom headers; CSP / frame-ancestors need a proxy in front (Cloudflare), an owner decision. A `<meta>` CSP is not proposed: 1.2 MB of inline script would need `unsafe-inline`, which defeats it. | OWNER + DECISION |
| S-3 | MEDIUM | Homepage loaded 4 third-party scripts with no integrity check | `index.html`: gsap 3.15.0 (3 files) and lenis 1.3.27 from jsDelivr without `integrity=`; a compromised CDN file would run on the homepage | sha384 computed twice per file (stable), `integrity` + `crossorigin="anonymous"` added; browser run at 1440/390: 4 × 200, `gsap`/`ScrollTrigger`/`SplitText`/`Lenis` defined, 0 errors | FIXED, gate H2 |
| S-4 | LOW | robots.txt is read as protection; it is not | `standarization/` (108 files), `tools/` (630), `documentation/` (139), `audit-reports/` (14), `Article/` (847), `Automation/` (16), `Data/` (5) all answer 200 | The repository is public, so these files were public anyway; the rule is that nothing secret enters the tree (L1). No change. | rule L1 |
| S-5 | LOW | Page gates are client-side | `auth.js` decides root/pro in the browser; a gated page's HTML is downloadable by anyone (e.g. `rz-ops-p7x3k9m.html`, 514 KB) | Treat page gates as UX. Data protection lives in Supabase RLS. Owner: run the Supabase dashboard Security Advisor once and send me the list (I do not use the project keys). | OWNER |
| S-6 | LOW | Two `target="_blank"` links without `rel` | `setup-supabase.html:128,138` | `rel="noopener noreferrer"` | FIXED, gate H4 |
| S-7 | LOW | Internal working pages are published | `plan-*.html` (5), `rz-*` mock-ups and labs (11), `index1.html`, `planb.html`: noindex but public | Move them under a Disallowed folder or delete them; owner choice because links may exist in notes | DECIDED 2026-12-20 (owner handed decisions over): keep them published and noindex; deleting or moving could break links in the owner's notes. `test-site-hygiene.py` H3 keeps every one noindex, H5 keeps every noindex page out of the sitemap. v3.138.11 |
| — | — | Checked and clean | 0 private keys / `.env` / databases tracked; `/.git/config` and `/.env` → 404; secret gate X1.2a 0 hits outside the baseline; owner e-mail on pages is the published contact | — | — |

### SEO and GEO

| id | sev | finding | evidence | action | status |
|---|---|---|---|---|---|
| G-1 | MEDIUM | Two links from our own pages returned 404 | see §1 | relinked to `manual/tier.html` and to the CSV folder on GitHub | FIXED, gate H1 |
| G-2 | LOW | Seven pages were crawlable by accident | 3 `embed/*-widget.html` without noindex; 4 `assets/email-signature*.html` fragments (no `<head>`, owner's e-mail) | `noindex` on the widgets; `Disallow: /assets/email-signature` in both robots groups | FIXED, gate H3 |
| G-3 | MEDIUM | FAQ structured data the reader cannot see | 30 articles carry FAQPage JSON-LD: **113 questions, 13 visible** (first 50 characters of the question found outside `<script>`); ledger row 11; `test-faq-visible.mjs` runs in report mode only | Render the FAQ visibly from the same JSON (one renderer), then switch X7.2 to blocking. Google requires structured data to match visible content. | FIXED v3.136.0 (D-XDEF-1 = A: 263 hidden questions removed on 77 pages; X7.2 blocking) |
| G-4 | LOW | `llms-full.txt` is 5.82 MB | live 200, 5,821,590 B (ledger row 20, 2.87 MB in September) | split per section ≤ 400 KB with an index | FIXED v3.137.0 (index 3,340 B + 27 parts ≤ 398,424 B) |
| G-5 | LOW | IndexNow is manual | `.github/workflows/`: deploy-gateway, fin-daily, supabase-keepalive; none submits | workflow on push to main | FIXED v3.136.0 (`.github/workflows/indexnow.yml`) |
| G-6 | MEDIUM | `datahallAI.html` is heavy | 1,358 KB raw / 375 KB gzip (ledger row 8) | unchanged plan in ledger row 8 | OPEN |
| G-7 | LOW | `audit-seo.py` still flags titles over 60 characters | 88 sitemap pages over 65 characters; the ledger withdrew that rule (row 21) | change the rule to "subject survives the ~60-character cut" | FIXED v3.136.0 (subject rule; title warnings 52 → 4) |
| G-8 | — | Embed gallery says `index, follow` but the sitemap builder skips `embed/` | `embed/index.html` | Owner: index it (add to sitemap) or noindex it | DECIDED 2026-12-20: noindex, follow. The gallery holds three widgets (thin), and the SEO, responsive and version audits all skip `embed/`; indexing a page no audit covers is the worse half. INDEX_EXEMPT entry removed, so H3 now holds it. v3.138.11 |
| G-9 | — | Finance Terminal is out of search | 6 pages under robots-Disallowed `/Apps/`; 5 carry noindex, `index.html` does not | Recommend keeping it out of search (financial pages are judged harder, and the suite is educational); add noindex to `index.html` for consistency | DECIDED 2026-12-20 as recommended: `Apps/finance-terminal/index.html` carries `noindex` like its five siblings. v3.138.11 |
| G-10 | — | Incident library out of search | 50 incident pages noindex (ledger row 12) | unchanged: owner decision | DECIDED 2026-12-20: status quo. The library is a root-gated product since v1.120.0 (d291ee100); a search result a visitor cannot read is worse than none. Held by `build-incidents.py --check` (the template emits noindex) and H5. v3.138.11 |
| G-11 | LOW | Glossary schema covers 20 of 449 terms; author entity partly unified | ledger rows 19, 13 | unchanged | CLOSED for the glossary (ledger row 19, 2026-12-18: 449/449 terms); author `@id` on every Person node v3.138.4 (2026-12-19, `test-person-id.py`); LinkedIn slugs (5 published) = owner |
| W-1 | — | WITHDRAWN: "5 descriptions shorter than 70 characters" | the scan regex stopped at the apostrophe in `data center's`; all 5 read 124–149 characters | none | withdrawn |
| W-2 | — | WITHDRAWN: "4 more broken links" | `data-src="plant"` matched as `src=`; the gate now requires a boundary that excludes `-` and a self-test plants it | none | withdrawn |

## 3. Plan

| phase | what | who | done when |
|---|---|---|---|
| **F0** (v3.134.0, this release) | S-3, S-6, G-1, G-2 fixed; `tools/test-site-hygiene.py` (H1–H4) in the ship gate; this report; `LESSONS_LEARNED_STANDARD.md`; ledger re-measured | me | gate green, red on the old tree (15 failures: H1 2, H2 4, H3 7, H4 2), homepage browser run 0 errors |
| **F1** owner actions | restrict or rotate the Firebase key (S-1); Enforce HTTPS (S-2); Supabase Security Advisor list (S-5); decisions S-7, G-8, G-9, G-10, headers proxy | owner | each answer recorded here; then I remove the key literals and empty the baseline |
| **F2** | visible FAQ from the JSON-LD on 30 articles; X7.2 blocking | me | 113/113 visible, gate red first |
| **F3** | `llms-full.txt` split + freshness gate | me | every part ≤ 400 KB, index current |
| **F4** | IndexNow workflow | me | a push submits the changed URLs (Action log) |
| **F5** | `audit-seo.py` title rule | me | 0 false title warnings |
| **F6** | datahallAI weight (ledger row 8) | me | needs a new measurement first, as the ledger says |

## 4. Re-measure

```bash
python3 tools/test-site-hygiene.py --self-test && python3 tools/test-site-hygiene.py   # H1–H4
python3 tools/build-sitemap.py --check && python3 tools/build-llms-txt.py --check
python3 tools/test-crawler-seo.py && node tools/test-page-metadata.mjs
node tools/test-no-client-secrets.mjs --law X1.2a     # X1.2b stays red until S-1 closes
node tools/test-faq-visible.mjs                        # G-3 (report mode)
curl -sI http://resistancezero.com/ | head -1          # S-2: wants 301
```
