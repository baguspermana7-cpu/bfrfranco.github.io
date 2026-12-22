#!/usr/bin/env node
/* test-incident-verification — PRD-Q09: the incident library says how well each dossier is sourced.
 *
 *   node tools/test-incident-verification.mjs --strict --phase A   the ship-gate form (blocking laws per phase, §20.2)
 *   node tools/test-incident-verification.mjs --law L5              one law (always blocking)
 *   node tools/test-incident-verification.mjs --static              skip the browser half of L8
 *   node tools/test-incident-verification.mjs --plant <name>        one planted violation in memory; its law must fail
 *   node tools/test-incident-verification.mjs --self-test           every plant must fail its law (red proof)
 *
 * Laws (PRD-Q09 §20.4). Blocking from phase A: L1, L5, L6, L7, L8. Phase A runs L2-L4 in report mode
 * ("REPORT Ln PASS|FAIL …", never fails the gate) until their preconditions ship (T-4, T-13, T-14).
 *   L1 every dossier stores sourcing.state = the state its record implies (recomputed here, not by Python); every
 *      dossier page shows #verification before the section nav with the §9.6 copy for its state (n = references,
 *      p = the shared rules module's primary count); seeds carry the note; the hub marks every seed row and shows the
 *      seed count; no generated page says its facts come from post-incident reports.
 *   L2 reference types in the vocabulary; official/party types have a confirmed publisher; officialPostmortem = derived.
 *   L3 every non-seed dossier has a confirmed primary reference (or an accepted primarySearch).
 *   L4 every "Internal contradictions" queue item has a decision line and a status line; no referenceCount.
 *   L5 _build-order.json equals a recomputation done here in Node (independent of the Python generator); every
 *      master-list entry classified once; no candidate is built or marked; the next-batch helper proposes only
 *      candidates; no incident URL in the sitemap, llms files or search index.
 *   L6 every dossier has map coordinates, a _cluster.json point and chunks; the builder raises on a missing coordinate.
 *   L7 ship-gate.sh runs test-incidents-corpus.mjs and this gate; CLAUDE.md names both.
 *   L8 hub, one seed and one legacy dossier at 390/1440 × dark/light: state line visible above the nav, no sideways
 *      scroll, axe 0 serious/critical on the state line, seed note and hub seed marks (a planted low-contrast line is
 *      caught first), no transition-property all,
 *      radius <= 4 px and Plex/JetBrains fonts on the feature's elements (state line, note, seed word, metabar, refs; the
 *      Leaflet map keeps its own font), no layout shift inside #verification; #ref-1 as :target gets its outline.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const ONLY = opt('--law');
const PLANT = opt('--plant');
const STATIC = argv.includes('--static');
const PHASE = (opt('--phase') || 'A').toUpperCase();
const BLOCKING = { A: ['L1', 'L5', 'L6', 'L7', 'L8'], B: ['L1', 'L5', 'L6', 'L7', 'L8'], C: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'] }[PHASE];
if (!BLOCKING) { console.error('unknown --phase ' + PHASE); process.exit(2); }

const PLANTS = {
  'l1-no-state-line': 'L1', 'l1-state-mismatch': 'L1', 'l1-overclaim': 'L1', 'l1-wrong-count': 'L1',
  'l2-news-as-vendor': 'L2', 'l3-no-primary': 'L3', 'l4-undecided-item': 'L4',
  'l5-hand-edited-order': 'L5', 'l5-duplicate-candidate': 'L5', 'l6-no-coords': 'L6', 'l7-unwired': 'L7',
  'l8-transition-all': 'L8',
};

if (argv.includes('--self-test')) {
  let bad = 0;
  for (const [name, law] of Object.entries(PLANTS)) {
    let out = '', code = 0;
    const args = [fileURLToPath(import.meta.url), '--plant', name, '--law', law];
    if (law !== 'L8') args.push('--static');
    try { out = execFileSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { out = String(e.stdout || ''); code = e.status; }
    const line = out.split('\n').find((l) => l.startsWith(law + ' FAIL')) || '';
    const ok = code === 1 && line;
    if (!ok) bad++;
    console.log(`${ok ? 'RED ok ' : 'NOT RED'} ${name.padEnd(24)} ${line || '(law did not fail, exit ' + code + ')'}`);
  }
  console.log(bad ? `SELF-TEST FAIL ${bad} plant(s) not caught` : `SELF-TEST PASS ${Object.keys(PLANTS).length}/${Object.keys(PLANTS).length} plants turn their law red`);
  process.exit(bad ? 1 : 0);
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const DIR = 'data/incidents';
const dossiers = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .sort().map((f) => JSON.parse(read(`${DIR}/${f}`)));
const bySlug = Object.fromEntries(dossiers.map((d) => [d.slug, d]));
const dump = JSON.parse(execFileSync('python3', ['tools/lib/incident_rules.py', 'dump'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }));
const pages = Object.fromEntries(dossiers.map((d) => [d.slug, exists(`incident-${d.slug}.html`) ? read(`incident-${d.slug}.html`) : '']));
const S = {
  hub: read('dc-incidents.html'), pages, dump,
  master: JSON.parse(read(`${DIR}/_master-list.json`)),
  orderText: exists(`${DIR}/_build-order.json`) ? read(`${DIR}/_build-order.json`) : '',
  registry: JSON.parse(read(`${DIR}/_publishers.json`)),
  builder: read('tools/build-incidents.py'),
  cluster: JSON.parse(read(`${DIR}/_cluster.json`)).incidents.map((x) => x.slug),
  chunks: new Set(read(`${DIR}/incidents-chunks.jsonl`).split('\n').filter(Boolean).map((l) => JSON.parse(l).slug)),
  shipgate: read('tools/ship-gate.sh'), claude: read('CLAUDE.md'), queue: read(`${DIR}/_review-queue.md`),
  css: '',
};

/* ---- plants (in memory; each must turn its law red) ---- */
const SEED1 = dossiers.find((d) => /seed/i.test(d.sourcing.lastVerified)).slug;
const LEG1 = dossiers.find((d) => !/seed/i.test(d.sourcing.lastVerified)).slug;
if (PLANT === 'l1-no-state-line') S.pages[SEED1] = S.pages[SEED1].replace(/<div class="metabar inc-verif"[\s\S]*?<\/div>/, '');
if (PLANT === 'l1-state-mismatch') bySlug[LEG1].sourcing.state = 'seed';
if (PLANT === 'l1-overclaim') S.hub = S.hub.replace('Every fact cites a public source;', 'Every fact traces to a public post-incident report;');
if (PLANT === 'l1-wrong-count') S.pages[LEG1] = S.pages[LEG1].replace(/data-sources="(\d+)"/, (m, n) => `data-sources="${+n + 1}"`);
if (PLANT === 'l2-news-as-vendor') S.dump[LEG1].failures.push(`${LEG1} V3 references[0] vendor-status idcnova.com: host idcnova.com not in _publishers.json`);
if (PLANT === 'l3-no-primary') S.dump[LEG1].failures.push(`${LEG1} V5 no confirmed primary reference and no primarySearch`);
if (PLANT === 'l4-undecided-item') S.queue += '\n### Internal contradictions between fields or sources\n- **fixture-legacy** — planted item\n';
if (PLANT === 'l5-hand-edited-order') { const o = JSON.parse(S.orderText); [o.candidates[0].slug, o.candidates[1].slug] = [o.candidates[1].slug, o.candidates[0].slug]; S.orderText = JSON.stringify(o, null, 1) + '\n'; }
if (PLANT === 'l5-duplicate-candidate') { const e = S.master.incidents.find((x) => x.status === 'covered-duplicate'); delete e.status; }
if (PLANT === 'l6-no-coords') S.builder = S.builder.replace(new RegExp(`\\n\\s*"${LEG1}": \\[[^\\]]*\\],?`), '\n');
if (PLANT === 'l7-unwired') S.shipgate = S.shipgate.split('\n').filter((l) => !l.includes('test-incidents-corpus.mjs')).join('\n');
if (PLANT === 'l8-transition-all') S.css = '.inc-verif{transition:all .2s}';

let fails = 0;
const law = (id, ok, detail) => {
  if (ONLY && ONLY !== id) return;
  const blocking = ONLY ? true : BLOCKING.includes(id);
  if (blocking) { if (!ok) fails++; console.log(`${id} ${ok ? 'PASS' : 'FAIL'} ${detail}`); }
  else console.log(`REPORT ${id} ${ok ? 'PASS' : 'FAIL'} ${detail}`);
};
const want = (id) => !ONLY || ONLY === id;
const isSeedLv = (lv) => /^\d{4}-\d{2}-\d{2} \(seed — pending deep research\)$/.test(lv || '');
const derived = (d) => {
  const s = d.sourcing || {};
  if (/seed/i.test(s.lastVerified || '')) return 'seed';
  const v = s.verification;
  return v && v.date && v.date === s.lastVerified ? 'verified' : 'legacy';
};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const strip = (h) => h.replace(/<span class="sep">·<\/span>/g, ' · ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const OVERCLAIM = [/sourced from public post-incident reports/i, /traces? to a public post-incident report/i,
  /<b>Source<\/b> public post-incident reports/i, /traced to a public post-incident report/i];

/* ---- L1 ---- */
if (want('L1')) {
  const e = [];
  for (const d of dossiers) {
    const st = derived(d);
    if (d.sourcing.state !== st) e.push(`${d.slug} V15 sourcing.state '${d.sourcing.state}', expected '${st}'`);
    const h = S.pages[d.slug];
    const m = h.match(/<div class="metabar inc-verif" id="verification" data-state="([a-z]+)" data-sources="(\d+)" data-primary="(\d+)">([\s\S]*?)<\/div>/);
    if (!m) { e.push(`incident-${d.slug}.html: no #verification`); continue; }
    if (h.indexOf(m[0]) > h.indexOf('<nav class="inc-nav"')) e.push(`incident-${d.slug}.html: #verification after the section nav`);
    const n = (d.references || []).length, p = S.dump[d.slug].primaryCount, date = String(d.sourcing.lastVerified).slice(0, 10);
    const counts = `${plural(n, 'source')}, ${p} primary`;
    const copy = { seed: `Seed — sources pending · drafted ${date} · ${counts}`, legacy: `Last verified ${date} · ${counts}`,
      verified: `Verified ${date} · ${counts} · every event and figure cites its source` }[st];
    if (m[1] !== st || +m[2] !== n || +m[3] !== p || strip(m[4]) !== copy) e.push(`incident-${d.slug}.html: state line '${strip(m[4])}' (${m[1]}, ${m[2]}/${m[3]}), expected '${copy}'`);
    const note = h.includes('<p class="inc-seed-note" data-explain="">This dossier is a seed.');
    if ((st === 'seed') !== note) e.push(`incident-${d.slug}.html: seed note ${note ? 'on a non-seed' : 'missing'}`);
    if (OVERCLAIM.some((r) => r.test(h))) e.push(`incident-${d.slug}.html: overclaiming string`);
  }
  const seeds = dossiers.filter((d) => derived(d) === 'seed');
  const rows = [...S.hub.matchAll(/<tr class="itr" data-state="([a-z]+)"[^>]*onclick="location.href='incident-([^']+)\.html'">([\s\S]*?)<\/tr>/g)];
  const marked = rows.filter((r) => r[3].includes('<span class="st-seed">Seed — sources pending</span>')).map((r) => r[2]).sort();
  const seedSlugs = seeds.map((d) => d.slug).sort();
  if (rows.length !== dossiers.length) e.push(`hub rows ${rows.length}, dossiers ${dossiers.length}`);
  if (JSON.stringify(marked) !== JSON.stringify(seedSlugs)) e.push(`hub seed rows marked ${marked.length}, seeds ${seedSlugs.length}`);
  if (!S.hub.includes(`<b>${seeds.length}</b> seed, sources pending`)) e.push('hub metabar has no seed count');
  for (const r of OVERCLAIM) if (r.test(S.hub)) e.push(`dc-incidents.html: overclaiming string '${r.source.replace(/\\/g, '')}'`);
  law('L1', !e.length, e.length ? `${e.length} problem(s): ${e.slice(0, 4).join(' | ')}`
    : `${dossiers.length} dossiers carry sourcing.state = record (${seeds.length} seed, ${dossiers.length - seeds.length} legacy) and show the §9.6 state line before the nav; ${seeds.length} seed notes; hub marks ${marked.length} seed rows + count; 0 post-incident-report claims`);
}

/* ---- L2-L4 (report mode in phase A) ---- */
const fl = (v) => Object.values(S.dump).flatMap((x) => x.failures.filter((l) => l.split(' ')[1] === v));
if (want('L2')) {
  const v2 = fl('V2'), v3 = fl('V3'), v4 = fl('V4');
  const ok = !v2.length && !v3.length && !v4.length;
  law('L2', ok, ok ? 'vocabulary, publisher rule and derived flag hold on every dossier'
    : `${v3.length} references fail the publisher rule on ${new Set(v3.map((l) => l.split(' ')[0])).size} dossiers; ${v2.length} off-vocabulary types; officialPostmortem mismatch on ${v4.length} (${v4.slice(0, 3).map((l) => l.split(' ')[0]).join(', ')}…)`);
}
if (want('L3')) {
  const v5 = fl('V5').map((l) => l.split(' ')[0]);
  law('L3', !v5.length, v5.length ? `no confirmed primary (${v5.length}): ${v5.join(', ')}` : 'every non-seed dossier has a confirmed primary reference');
}
if (want('L4')) {
  const sec = (S.queue.split(/^### Internal contradictions between fields or sources$/m).slice(1).join('\n').split(/^##/m)[0]) || '';
  const items = sec.split(/^- /m).slice(1);
  const open = items.filter((it) => !(/^\s{2}- Decision R\d{3,4} \(\d{4}-\d{2}-\d{2}\): .+/m.test(it) && /^\s{2}- Status: (open|done v[\d.]+)/m.test(it))).length;
  const rc = fl('V8').length;
  law('L4', !open && !rc, open || rc ? `${open} items without a decision line; referenceCount present on ${rc} dossiers` : 'queue decided; no referenceCount');
}

/* ---- L5 build order, recomputed in Node ---- */
if (want('L5')) {
  const e = [];
  const reg = S.registry.entities;
  const hostPath = (u) => {
    let x; try { x = new URL(u); } catch { return ''; }
    let h = x.hostname.toLowerCase(); if (h.startsWith('www.')) h = h.slice(4);
    if (h === 'web.archive.org') { const m = u.match(/\/web\/[^/]+\/(https?:\/\/.+)$/); if (m) return hostPath(m[1]); }
    return h + x.pathname;
  };
  const resolve = (s) => { if (s.mirror && s.publisher) return reg[s.publisher] ? s.publisher : null; const hp = hostPath(s.url || ''); return Object.keys(reg).find((k) => reg[k].prefixes.some((p) => hp.startsWith(p))) || null; };
  const OFF = ['official-postmortem', 'regulatory', 'vendor-status'];
  const passes = (op, s) => {
    const k = resolve(s), en = k && reg[k];
    if (s.type === 'regulatory') return !!en && en.kind === 'authority';
    return !!en && en.kind === 'organisation' && en.names.some((n) => op.toLowerCase().includes(n.toLowerCase()));
  };
  const built = new Set(dossiers.map((d) => d.slug));
  const MARK = { 'covered-duplicate': 'coveredDuplicate', 'duplicate-of': 'duplicateOf', excluded: 'excluded' };
  const cov = { entries: S.master.incidents.length, built: 0, coveredDuplicate: 0, duplicateOf: 0, excluded: 0, candidates: 0 };
  const cands = [];
  for (const x of S.master.incidents) {
    if (MARK[x.status]) { cov[MARK[x.status]]++; continue; }
    if (built.has(x.slug)) { cov.built++; continue; }
    const basis = (x.candidateSources || []).filter((s) => OFF.includes(s.type) && passes(x.operator || '', s));
    cands.push({ slug: x.slug, date: x.date || '', r1: basis.length ? 1 : 0, r2: (x.category || []).some((c) => ['power', 'cooling', 'fire', 'flood'].includes(c)) ? 1 : 0, mag: x.magnitudeScore || 0 });
  }
  cands.sort((a, b) => (b.r1 - a.r1) || (b.r2 - a.r2) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || (b.mag - a.mag) || (a.slug < b.slug ? -1 : 1));
  cov.candidates = cands.length;
  let file = null; try { file = JSON.parse(S.orderText); } catch { e.push('_build-order.json missing or not JSON'); }
  if (file) {
    for (const k of Object.keys(cov)) if (file.coverage[k] !== cov[k]) e.push(`coverage.${k} ${file.coverage[k]}, recount ${cov[k]}`);
    const i = cands.findIndex((c, j) => !file.candidates[j] || file.candidates[j].slug !== c.slug || file.candidates[j].rank !== j + 1 || file.candidates[j].r1 !== c.r1 || file.candidates[j].r2 !== c.r2);
    if (i >= 0) e.push(`_build-order.json differs from recomputation at candidates[${i}].slug`);
    if (file.candidates.length !== cands.length) e.push(`candidates ${file.candidates.length}, recount ${cands.length}`);
    const sum = cov.built + cov.coveredDuplicate + cov.duplicateOf + cov.excluded + cov.candidates;
    if (sum !== cov.entries) e.push(`classes sum ${sum} != entries ${cov.entries}`);
    for (const c of file.candidates) if (built.has(c.slug)) e.push(`candidate ${c.slug} is built`);
  }
  // a known duplicate (same operator word, same date as a built dossier) must not be a candidate
  const builtKey = new Set(dossiers.map((d) => d.date + '|' + String(d.operator || '').split(/[\s(]/)[0].toLowerCase()));
  const dupCands = cands.filter((c) => { const x = S.master.incidents.find((y) => y.slug === c.slug); return builtKey.has(c.date + '|' + String(x.operator || '').split(/[\s(]/)[0].toLowerCase()); }).map((c) => c.slug);
  const allowed = new Set(['cloudflare-workers-kv-gcp-dependency-2025']);   // same day as GCP 2025-06-12, a different operator's incident (PRD §5.7)
  const realDup = dupCands.filter((s) => !allowed.has(s));
  if (realDup.length) e.push(`known duplicates among candidates: ${realDup.join(', ')}`);
  if (!PLANT) {
    const nb = JSON.parse(execFileSync('python3', ['tools/_incidents_next_batch.py', '100'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const cs = new Set(cands.map((c) => c.slug));
    const badNb = nb.filter((x) => !cs.has(x.slug)).map((x) => x.slug);
    if (badNb.length) e.push(`next-batch proposes non-candidates: ${badNb.slice(0, 3).join(', ')}`);
    if (nb.length && nb[0].slug !== cands[0].slug) e.push(`next-batch starts at ${nb[0].slug}, rank 1 is ${cands[0].slug}`);
  }
  const disc = ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'search-index.json',
    ...fs.readdirSync(path.join(ROOT, 'llms')).filter((f) => f.endsWith('.txt')).map((f) => 'llms/' + f)].filter(exists);
  const leak = disc.filter((f) => /incident-[a-z0-9-]+\.html|dc-incidents\.html/.test(read(f)));
  if (leak.length) e.push(`incident URL in ${leak.join(', ')}`);
  law('L5', !e.length, e.length ? e.slice(0, 4).join(' | ')
    : `_build-order.json = Node recount (${cov.entries} entries: ${cov.built} built, ${cov.coveredDuplicate} covered-duplicate, ${cov.duplicateOf} duplicate-of, ${cov.candidates} candidates; rank 1 ${cands[0].slug}); next-batch proposes only candidates; 0 incident URLs in ${disc.length} discovery files`);
}

/* ---- L6 ---- */
if (want('L6')) {
  const coords = new Set([...S.builder.matchAll(/^\s+"([a-z0-9-]+)": \[-?\d+(?:\.\d+)?, -?\d+(?:\.\d+)?\],?/gm)].map((m) => m[1]));
  const noC = dossiers.filter((d) => !coords.has(d.slug)).map((d) => d.slug);
  const noCl = dossiers.filter((d) => !S.cluster.includes(d.slug)).map((d) => d.slug);
  const noCh = dossiers.filter((d) => !S.chunks.has(d.slug)).map((d) => d.slug);
  const raises = /raise SystemExit\(f"no INCIDENT_COORDS for/.test(S.builder);
  const e = [];
  if (noC.length) e.push(`no coordinates: ${noC.join(', ')}`);
  if (noCl.length) e.push(`no _cluster.json point: ${noCl.join(', ')}`);
  if (noCh.length) e.push(`no chunks: ${noCh.join(', ')}`);
  if (!raises) e.push('builder skips a missing coordinate instead of raising');
  law('L6', !e.length, e.length ? e.join(' | ') : `${dossiers.length}/${dossiers.length} dossiers have coordinates, a cluster point and chunks; the builder raises on a missing coordinate`);
}

/* ---- L7 ---- */
if (want('L7')) {
  const e = [];
  const g = S.shipgate.split('\n').filter((l) => /^\s*gate /.test(l));
  if (!g.some((l) => l.includes('node tools/test-incidents-corpus.mjs'))) e.push('ship-gate.sh does not run test-incidents-corpus.mjs');
  if (!g.some((l) => /node tools\/test-incident-verification\.mjs --strict/.test(l))) e.push('ship-gate.sh does not run test-incident-verification.mjs --strict');
  if (!S.claude.includes('test-incidents-corpus.mjs')) e.push('CLAUDE.md does not name test-incidents-corpus.mjs');
  if (!S.claude.includes('test-incident-verification.mjs')) e.push('CLAUDE.md does not name test-incident-verification.mjs');
  law('L7', !e.length, e.length ? e.join(' | ') : 'ship-gate.sh runs the corpus gate and this gate; CLAUDE.md names both');
}

/* ---- L8 ---- */
if (want('L8')) {
  const e = [];
  if (!/\.inc-verif \{[^}]*\}/.test(S.builder)) e.push('no .inc-verif style in the builder: state line not built');
  else if (/\.inc-verif[^{]*\{[^}]*transition:\s*all/.test(S.builder + S.css)) e.push('transition-property all on .inc-verif');
  if (!STATIC && !e.length || (!STATIC && PLANT === 'l8-transition-all')) {
    const { default: puppeteer } = await import('puppeteer');
    const AXE = read('tools/vendor/axe.min.js');
    const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
    try {
      for (const PG of ['dc-incidents.html', `incident-${SEED1}.html`, `incident-${LEG1}.html`]) for (const w of [390, 1440]) for (const theme of ['dark', 'light']) {
        const p = await browser.newPage();
        const errs = [];
        p.on('pageerror', (x) => errs.push(x.message));
        await p.evaluateOnNewDocument((t) => {
          try { localStorage.setItem('theme', t); localStorage.setItem('rz_cookie_consent', 'declined'); } catch (x) { /* */ }
          window.__ls = 0; window.__fr = Infinity;
          // the web-font swap at load shifts the whole column once; count only shifts after fonts are ready
          try { document.fonts.ready.then(() => { window.__fr = performance.now(); }); } catch (x) { /* */ }
          try { new PerformanceObserver((l) => { for (const en of l.getEntries()) if (en.startTime > window.__fr) for (const s of en.sources || []) if (s.node && s.node.closest && s.node.closest('#verification')) window.__ls += en.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (x) { /* */ }
        }, theme);
        await p.setViewport({ width: w, height: 900, isMobile: w < 800, hasTouch: w < 800 });
        await p.goto('file://' + path.join(ROOT, PG), { waitUntil: 'load', timeout: 45000 });
        await new Promise((r) => setTimeout(r, 1200));
        await p.evaluate((css) => { const o = document.getElementById('rzModalOverlay'); if (o) o.remove(); document.body.classList.remove('locked'); new MutationObserver(() => { if (document.body.classList.contains('locked')) document.body.classList.remove('locked'); const m = document.getElementById('rzModalOverlay'); if (m) m.remove(); }).observe(document.body, { attributes: true, childList: true }); if (css) { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); } }, S.css);
        await new Promise((r) => setTimeout(r, 300));
        const m = await p.evaluate((isHub) => {
          const out = { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, all: [], radius: [], fonts: new Set() };
          for (const el of document.querySelectorAll('main *')) {
            const cs = getComputedStyle(el);
            if (cs.transitionProperty.split(',').map((x) => x.trim()).includes('all') && cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) out.all.push(el.className || el.tagName);
            if (parseFloat(cs.borderTopLeftRadius) > 4 && el.offsetParent && el.closest('.inc-verif, .inc-seed-note, .st-seed, .refs')) out.radius.push(el.className);
            if (el.offsetParent && el.textContent.trim() && el.closest('.inc-verif, .inc-seed-note, .st-seed, .refs, .metabar')) out.fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
          }
          out.fonts = [...out.fonts];
          if (!isHub) {
            const v = document.getElementById('verification'), nav = document.querySelector('.inc-nav');
            const r = v && v.getBoundingClientRect();
            out.verif = !!(v && r.height > 0 && r.width > 0 && getComputedStyle(v).visibility !== 'hidden' && r.right <= document.documentElement.clientWidth + 0.5);
            out.above = !!(v && nav && r.bottom <= nav.getBoundingClientRect().top + 0.5);
          } else out.seedWord = [...document.querySelectorAll('.st-seed')].filter((x) => x.getClientRects().length).length;
          out.ls = window.__ls;
          return out;
        }, PG === 'dc-incidents.html');
        await p.evaluate(AXE);
        const planted = await p.evaluate(async () => {
          const el = document.createElement('p'); el.id = 'iv-plant'; el.textContent = 'planted low contrast line';
          el.style.cssText = 'color:#777;background:#808080'; document.querySelector('main').appendChild(el);
          const r = await axe.run({ include: [['#iv-plant']] }, { resultTypes: ['violations'] });
          el.remove();
          return r.violations.some((v) => v.id === 'color-contrast');
        });
        const scope = PG === 'dc-incidents.html' ? ['.metabar', '.itr .st-seed'] : (PG.includes(SEED1) ? ['#verification', '.inc-seed-note'] : ['#verification']);
        const ax = await p.evaluate(async (sc) => (await axe.run({ include: sc.map((s) => [s]) }, { resultTypes: ['violations'] })).violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id + ' ' + v.nodes.length), scope);
        const out = [];
        if (m.sw > m.cw) out.push(`page ${m.sw}/${m.cw}`);
        if (!planted) out.push('axe missed the planted line');
        if (ax.length) out.push('axe ' + ax.join(', '));
        if (m.all.length) out.push(`transition-property all on ${m.all.slice(0, 2).join(', ')}`);
        if (m.radius.length) out.push(`radius > 4 px on ${m.radius.slice(0, 2).join(', ')}`);
        const badFonts = m.fonts.filter((f) => !/^(IBM Plex Sans|JetBrains Mono|IBM Plex Mono)$/.test(f));
        if (badFonts.length) out.push('fonts ' + badFonts.join(', '));
        if (PG !== 'dc-incidents.html' && !m.verif) out.push('state line not visible');
        if (PG !== 'dc-incidents.html' && !m.above) out.push('state line not above the nav');
        if (PG === 'dc-incidents.html' && !m.seedWord) out.push('no visible seed word');
        if (m.ls > 0) out.push(`layout shift ${m.ls.toFixed(3)} inside #verification`);
        if (errs.length) out.push('page errors ' + errs.length);
        if (out.length) e.push(`${PG} ${w}px ${theme}: ${out.join('; ')}`);
        await p.close();
      }
      // :target outline on a reference item (the marker's destination)
      const p = await browser.newPage();
      await p.setViewport({ width: 1440, height: 900 });
      await p.goto('file://' + path.join(ROOT, `incident-${LEG1}.html`) + '#ref-1', { waitUntil: 'load', timeout: 45000 });
      await new Promise((r) => setTimeout(r, 800));
      const o = await p.evaluate(() => { const li = document.getElementById('ref-1'); if (!li) return 'no #ref-1'; const cs = getComputedStyle(li); return cs.outlineStyle === 'solid' && parseFloat(cs.outlineWidth) >= 1 ? '' : `#ref-1 :target outline ${cs.outlineStyle} ${cs.outlineWidth}`; });
      if (o) e.push(o);
      await p.close();
    } finally { await browser.close(); }
  }
  const markers = dossiers.filter((d) => derived(d) === 'verified').length;
  law('L8', !e.length, e.length ? e.slice(0, 4).join(' | ')
    : `${STATIC ? 'static half only (--static)' : `hub, ${SEED1} (seed) and ${LEG1} (legacy) at 390/1440 × dark/light: state line visible above the nav, no side scroll, axe 0 (plant caught), no transition all, radius ≤ 4, Plex/JetBrains, 0 layout shift; #ref-1 :target outlined`}${markers ? '' : '; verified dossier: none yet'}`);
}

console.log(fails ? `INCIDENT VERIFICATION FAIL ${fails} blocking law(s) (phase ${PHASE})` : `INCIDENT VERIFICATION PASS (phase ${PHASE}; blocking ${ONLY || BLOCKING.join(' ')})`);
process.exit(fails ? 1 : 0);
