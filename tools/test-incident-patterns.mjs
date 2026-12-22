#!/usr/bin/env node
/* test-incident-patterns — the incident pattern page (PRD-Q18 v1) counts what the dossiers say.
 *
 *   node tools/test-incident-patterns.mjs --strict          all laws (L8 browser part needs puppeteer: run in rz-lane)
 *   node tools/test-incident-patterns.mjs --law L3          one law
 *   node tools/test-incident-patterns.mjs --static          L1-L7 + the static half of L8 (no browser)
 *   node tools/test-incident-patterns.mjs --plant <name>    one planted violation in memory; the named law must fail
 *   node tools/test-incident-patterns.mjs --self-test       every plant, each must fail its law (red proof)
 *
 * Laws (PRD-Q18 §20.4; every expected value is computed here from data/incidents/*.json, none is typed):
 *   L1 _patterns.json equals an independent recount in every list (category x band, totals, postmortem, operators,
 *      pairs, years, sample). Seed membership and FMEA validity come from the one owner of each rule
 *      (tools/lib/incident_rules.is_seed, incidents_fmea.validate_fmea), asked once through python.
 *   L2 every number on dc-incident-patterns.html equals the JSON; the hub table reads "Primary category" + caption.
 *   L3 each non-zero cell links to a list holding exactly its researched + seed items; each item's
 *      incident-<slug>.html#FM-nn exists as <details class="fm-row" id="FM-nn">.
 *   L4 the sample sentence carries the recount and "not a random sample"; every % sits on data-n >= 10.
 *   L5 no seed slug in a researched list; every seed item ends "· seed".
 *   L6 (a) noindex, nofollow, body locked, root gate, enforceTierFeatureAccess('dc-incidents'); not in sitemap, llms,
 *      llms parts or search index. (b) REPORT only until PRD-Q01 FR-13: isRootOnlyHref('/dc-incident-patterns.html').
 *   L7 build-incidents --check reports dossiers + 4 outputs (hub, two pattern views, _patterns.json).
 *   Phase 2 (D-Q18-2) runs the same laws on the subsystem view dc-incident-subsystems.html: L1 recounts the
 *   subsystem x band cells from each mode's `subsystem` (one value from incidents_fmea.SUBSYSTEMS) and requires the
 *   rows to add up to the total; L2-L6 and L8 read that page as they read the category page.
 *   L8 no raw category id as a chip or row label on the hub, any dossier or the page; at 390 and 1440 in both themes
 *      no sideways scroll, axe 0 serious/critical (a planted low-contrast line is caught first), no transition-property
 *      all, radius <= 4 px, fonts IBM Plex Sans / JetBrains Mono.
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
const PAGE = 'dc-incident-patterns.html';
const SUBPAGE = 'dc-incident-subsystems.html';
const JSONF = 'data/incidents/_patterns.json';

const PLANTS = {
  'l1-shifted-score': 'L1', 'l2-wrong-cell': 'L2', 'l3-dropped-item': 'L3', 'l4-small-percent': 'L4',
  'l5-seed-counted': 'L5', 'l6-no-gate': 'L6', 'l7-missing-output': 'L7', 'l8-raw-chip': 'L8',
  'l1-moved-subsystem': 'L1', 'l2-sub-cell': 'L2', 'l3-sub-dropped-item': 'L3', 'l6-sub-no-gate': 'L6',
  'l3-shared-label': 'L3',
};

if (argv.includes('--self-test')) {
  let bad = 0;
  for (const [name, law] of Object.entries(PLANTS)) {
    let out = '', code = 0;
    try {
      out = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--plant', name, '--law', law, '--static'],
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { out = String(e.stdout || ''); code = e.status; }
    const line = out.split('\n').find((l) => l.startsWith(law + ' FAIL')) || '';
    const ok = code === 1 && line;
    if (!ok) bad++;
    console.log(`${ok ? 'red ok ' : 'NOT RED'} ${name.padEnd(18)} ${line || out.trim().split('\n').pop()}`);
  }
  console.log(bad ? `SELF-TEST FAIL — ${bad} plant(s) did not turn their law red` : 'SELF-TEST PASS — every plant turned its law red');
  process.exit(bad ? 1 : 0);
}

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const results = [];
const law = (id, ok, msg) => {
  if (ONLY && id !== ONLY) return;
  results.push({ id, ok, msg });
  console.log(`${id} ${ok ? 'PASS' : 'FAIL'} ${msg}`);
};
const report = (id, ok, msg) => { if (!ONLY || id === ONLY) console.log(`REPORT ${id} ${ok ? 'PASS' : 'FAIL'} ${msg}`); };

// ── data ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const files = fs.readdirSync(path.join(ROOT, 'data/incidents')).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort();
const dossiers = files.map((f) => JSON.parse(read('data/incidents/' + f)));
// The two rules this page does not own, asked from their owners in one python call.
const rules = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json, glob, os
sys.path.insert(0, 'tools'); sys.path.insert(0, 'tools/lib')
import incident_rules, incidents_fmea
out = {"seed": [], "invalid": [], "subsystems": list(incidents_fmea.SUBSYSTEMS)}
for f in sorted(glob.glob('data/incidents/*.json')):
    if os.path.basename(f).startswith('_'): continue
    d = json.load(open(f, encoding='utf-8'))
    if incident_rules.is_seed(d): out["seed"].append(d["slug"])
    if incidents_fmea.validate_fmea(d): out["invalid"].append(d["slug"])
print(json.dumps(out))`], { cwd: ROOT, encoding: 'utf8' }));
const SEED = new Set(rules.seed);
const INVALID = new Set(rules.invalid);
const SUBS = new Set(rules.subsystems);

if (PLANT === 'l1-shifted-score') {   // one researched mode at D 9 moved to D 8 after the file was built
  outer: for (const d of dossiers) {
    if (SEED.has(d.slug)) continue;
    for (const m of d.fmea.modes) if (m.D === 9) { m.D = 8; break outer; }
  }
}

if (PLANT === 'l1-moved-subsystem') {   // one researched mode filed under another subsystem after the file was built
  outer: for (const d of dossiers) {
    if (SEED.has(d.slug)) continue;
    for (const m of d.fmea.modes) if (m.subsystem === 'cooling') { m.subsystem = 'distribution'; break outer; }
  }
}

// ── independent recount (PRD-Q18 Appendix A1 rules) ─────────────────────────────────────────────────────────────────
const BANDS = [['d1-5', 1, 5], ['d6-7', 6, 7], ['d8', 8, 8], ['d9-10', 9, 10]];
const band = (D) => { const b = BANDS.find(([, lo, hi]) => D >= lo && D <= hi); if (!b) throw new Error('D ' + D); return b[0]; };
const split = () => ({ verified: [], seed: [] });
const valid = dossiers.filter((d) => !INVALID.has(d.slug));
const R = { cats: {}, subs: {}, total: Object.fromEntries(BANDS.map(([b]) => [b, split()])), pm: split(), ops: {}, pairs: {}, years: {},
  sample: { dossiers: valid.length, verified: 0, seed: 0, modes: 0, modesVerified: 0, modesSeed: 0 } };
for (const d of valid) {
  const s = SEED.has(d.slug) ? 'seed' : 'verified';
  R.sample[s]++;
  const cats = [...new Set(d.category || [])];
  const pm = !!((d.sourcing || {}).officialPostmortem || d.officialPostmortem);
  if (pm) R.pm[s].push(d.slug);
  for (const c of cats) {
    R.cats[c] ??= { dossiers: split(), cells: Object.fromEntries(BANDS.map(([b]) => [b, split()])), postmortem: split() };
    R.cats[c].dossiers[s].push(d.slug);
    if (pm) R.cats[c].postmortem[s].push(d.slug);
  }
  for (const m of d.fmea.modes) {
    const ref = `${d.slug}#${m.id}`, b = band(m.D);
    R.total[b][s].push(ref);
    R.sample.modes++; R.sample[s === 'seed' ? 'modesSeed' : 'modesVerified']++;
    for (const c of cats) R.cats[c].cells[b][s].push(ref);
    R.subs[m.subsystem] ??= Object.fromEntries(BANDS.map(([bb]) => [bb, split()]));
    R.subs[m.subsystem][b][s].push(ref);
  }
  const op = d.operatorShort || d.operator || '';
  (R.ops[op] ??= split())[s].push(d.slug);
  const sc = [...cats].sort();
  for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) (R.pairs[sc[i] + '+' + sc[j]] ??= split())[s].push(d.slug);
  (R.years[String(d.date || '').slice(0, 4)] ??= split())[s].push(d.slug);
}
const n = (sp) => sp.verified.length + sp.seed.length;
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const sameSplit = (a, b) => !!a && !!b && same(a.verified, b.verified) && same(a.seed, b.seed);

// ── artefacts ───────────────────────────────────────────────────────────────────────────────────────────────────────
let J = null, page = '', hub = '';
try { J = JSON.parse(read(JSONF)); } catch { /* reported by L1 */ }
// schema 2: cells hold indexes into J.modes; resolve them once so every law below reads "slug#FM-nn"
const derefErr = [];
if (J) {
  const M = J.modes || [];
  const res = (cells) => Object.fromEntries(Object.entries(cells || {}).map(([b, sp]) => [b, Object.fromEntries(
    Object.entries(sp).map(([k, arr]) => [k, arr.map((i) => (Number.isInteger(i) && M[i] !== undefined ? M[i] : (derefErr.push(`bad index ${i}`), '?')))]))]));
  for (const c of J.categories || []) c.cells = res(c.cells);
  for (const r of J.subsystems || []) r.cells = res(r.cells);
  if (J.total) J.total.cells = res(J.total.cells);
}
try { page = read(PAGE); } catch { /* reported by L2 */ }
let spage = '';
try { spage = read(SUBPAGE); } catch { /* reported by L2 */ }
if (PLANT === 'l2-sub-cell') spage = spage.replace(/(data-cell="s-[a-z0-9-]+-d8" data-count=")(\d+)/, (m, a, v) => a + (Number(v) + 1));
if (PLANT === 'l3-sub-dropped-item') spage = spage.replace(/(<ol class="pt-list"[^>]*>)<li[^>]*>.*?<\/li>/, '$1');
if (PLANT === 'l3-shared-label') page = page.replace(/<b>Azure (Feb|Aug) 2023 · /g, '<b>Azure 2023 · ');
if (PLANT === 'l6-sub-no-gate') spage = spage.replace('noindex, nofollow', 'index, follow');
hub = read('dc-incidents.html');
if (PLANT === 'l2-wrong-cell') page = page.replace(/(data-cell="c-[a-z0-9-]+-d8" data-count=")(\d+)/, (m, a, v) => a + (Number(v) + 1));
if (PLANT === 'l3-dropped-item') page = page.replace(/(<ol class="pt-list"[^>]*>)<li[^>]*>.*?<\/li>/, '$1');
if (PLANT === 'l4-small-percent') page = page.replace('</h1>', '</h1><span class="pt-share" data-n="6">50% after impact</span>');
if (PLANT === 'l5-seed-counted' && J) {
  const c = J.categories.find((x) => x.dossiers.seed.length);
  if (c) c.dossiers.verified.push(c.dossiers.seed[0]);
}
if (PLANT === 'l6-no-gate') page = page.replace('noindex, nofollow', 'index, follow').replace('<body class="locked">', '<body>');
if (PLANT === 'l8-raw-chip') hub = hub.replace('</h1>', '</h1><span class="chip amber">config-error</span>');

// L1 recount
(() => {
  if (!J) return law('L1', false, `${JSONF} missing or not JSON`);
  const errs = [];
  if (J.schema !== 'rz-incident-patterns/2') errs.push(`schema ${J.schema}`);
  errs.push(...derefErr.slice(0, 2));
  const allRefs = valid.flatMap((d) => d.fmea.modes.map((m) => `${d.slug}#${m.id}`));
  if (!same(allRefs, J.modes || []) || new Set(J.modes).size !== (J.modes || []).length) errs.push(`modes list ${(J.modes || []).length}≠${allRefs.length} modes, each once`);
  for (const d of valid) for (const m of d.fmea.modes) if (!SUBS.has(m.subsystem)) errs.push(`${d.slug}#${m.id} subsystem ${m.subsystem} not in the list`);
  const js = Object.fromEntries((J.subsystems || []).map((r) => [r.id, r]));
  for (const id of new Set([...Object.keys(R.subs), ...Object.keys(js)])) {
    const r = R.subs[id], j = js[id];
    if (!r || !j) { errs.push(`subsystem ${id} ${r ? 'missing in file' : 'not in data'}`); continue; }
    for (const [b] of BANDS) if (!sameSplit(r[b], j.cells[b])) errs.push(`subsystem ${id} ${b} ${n(r[b])}≠${n(j.cells[b])}`);
  }
  for (const [b] of BANDS) {
    const sum = Object.values(R.subs).reduce((a, r) => a + n(r[b]), 0);
    if (sum !== n(R.total[b])) errs.push(`subsystem rows add to ${sum} in ${b}, total ${n(R.total[b])}`);
  }
  const cover = new Set();
  for (const b of J.bands || []) for (let d = b.min; d <= b.max; d++) { if (cover.has(d)) errs.push(`band overlap at D ${d}`); cover.add(d); }
  if (cover.size !== 10) errs.push(`bands cover ${cover.size} of 10 scores`);
  for (const k of ['dossiers', 'verified', 'seed', 'modes', 'modesVerified', 'modesSeed'])
    if (J.sample[k] !== R.sample[k]) errs.push(`sample.${k} ${R.sample[k]}≠${J.sample[k]}`);
  const jc = Object.fromEntries((J.categories || []).map((c) => [c.id, c]));
  for (const id of new Set([...Object.keys(R.cats), ...Object.keys(jc)])) {
    const r = R.cats[id], j = jc[id];
    if (!r || !j) { errs.push(`category ${id} ${r ? 'missing in file' : 'not in data'}`); continue; }
    if (!sameSplit(r.dossiers, j.dossiers)) errs.push(`${id} dossiers ${n(r.dossiers)}≠${n(j.dossiers)}`);
    if (!sameSplit(r.postmortem, j.postmortem)) errs.push(`${id} postmortem ${n(r.postmortem)}≠${n(j.postmortem)}`);
    for (const [b] of BANDS) if (!sameSplit(r.cells[b], j.cells[b]))
      errs.push(`${id} ${b} ${r.cells[b].verified.length}+${r.cells[b].seed.length}≠${j.cells[b].verified.length}+${j.cells[b].seed.length}`);
  }
  for (const [b] of BANDS) if (!sameSplit(R.total[b], J.total.cells[b])) errs.push(`total ${b} ${n(R.total[b])}≠${n(J.total.cells[b])}`);
  if (!sameSplit(R.pm, J.postmortem)) errs.push(`postmortem ${n(R.pm)}≠${n(J.postmortem)}`);
  const want = (obj) => Object.entries(obj).filter(([, v]) => n(v) >= 2);
  const jo = Object.fromEntries((J.operators || []).map((o) => [o.name, o]));
  const ro = want(R.ops);
  if (ro.length !== Object.keys(jo).length) errs.push(`operators ${ro.length}≠${Object.keys(jo).length}`);
  for (const [k, v] of ro) if (!sameSplit(v, jo[k])) errs.push(`operator ${k}`);
  const jp = Object.fromEntries((J.pairs || []).map((p) => [p.a + '+' + p.b, p]));
  const rp = want(R.pairs);
  if (rp.length !== Object.keys(jp).length) errs.push(`pairs ${rp.length}≠${Object.keys(jp).length}`);
  for (const [k, v] of rp) if (!sameSplit(v, jp[k])) errs.push(`pair ${k}`);
  const jy = Object.fromEntries((J.years || []).map((y) => [y.year, y]));
  for (const [k, v] of Object.entries(R.years)) if (!sameSplit(v, jy[k])) errs.push(`year ${k}`);
  if (Object.keys(jy).length !== Object.keys(R.years).length) errs.push('year set');
  const bytes = Buffer.byteLength(read(JSONF));
  if (bytes > 65536) errs.push(`file ${bytes} bytes > 65536`);
  law('L1', !errs.length, errs.length ? errs.slice(0, 6).join('; ') : `${Object.keys(R.cats).length} categories and ${Object.keys(R.subs).length} subsystems × 4 bands (subsystems add up to the total), ${J.modes.length} modes once, postmortem, ${ro.length} operators, ${rp.length} pairs, ${Object.keys(R.years).length} years equal the recount (${bytes} bytes)`);
})();

// L2 page numbers
(() => {
  if (!page || !J) return law('L2', false, `${PAGE} or ${JSONF} missing`);
  const errs = [];
  const cellsOnPage = [...page.matchAll(/data-cell="([a-z0-9-]+)" data-count="(\d+)" data-seed="(\d+)"/g)];
  const jc = Object.fromEntries(J.categories.map((c) => [c.id, c]));
  let seen = 0;
  for (const [, id, v, k] of cellsOnPage) {
    seen++;
    let sp;
    if (id.startsWith('total-')) sp = J.total.cells[id.slice(6)];
    else { const m = id.match(/^c-(.+)-(d1-5|d6-7|d8|d9-10)$/); sp = m && jc[m[1]] && jc[m[1]].cells[m[2]]; }
    if (!sp) { errs.push(`cell ${id} not in json`); continue; }
    if (Number(v) !== sp.verified.length || Number(k) !== sp.seed.length) errs.push(`cell ${id} page ${v}+${k} json ${sp.verified.length}+${sp.seed.length}`);
  }
  const want = J.categories.length * 4 + 4;
  if (seen !== want) errs.push(`${seen} matrix cells, expected ${want}`);
  const s = J.sample;
  const sm = page.match(/class="pt-sample" data-dossiers="(\d+)" data-verified="(\d+)" data-seed="(\d+)" data-modes="(\d+)" data-modes-verified="(\d+)" data-modes-seed="(\d+)"/);
  if (!sm || [s.dossiers, s.verified, s.seed, s.modes, s.modesVerified, s.modesSeed].some((x, i) => Number(sm[i + 1]) !== x)) errs.push('sample attributes ≠ json');
  const pmv = J.postmortem.verified.length, pms = J.postmortem.seed.length;
  const without = s.dossiers - pmv - pms, vw = s.verified - pmv;
  if (!page.includes(`${without} of ${s.dossiers} dossiers have no official postmortem (${vw} of ${s.verified} researched).`)) errs.push('postmortem sentence ≠ json');
  for (const c of J.categories) {
    const row = page.match(new RegExp(`<table class="pt-pm">[\\s\\S]*?<tr data-cat="${c.id}">([\\s\\S]*?)</tr>`));
    const nums = row ? [...row[1].matchAll(/data-count="(\d+)" data-seed="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
    const dv = c.dossiers.verified.length, ds = c.dossiers.seed.length, pv = c.postmortem.verified.length, ps = c.postmortem.seed.length;
    if (JSON.stringify(nums) !== JSON.stringify([[dv, ds], [pv, ps], [dv - pv, ds - ps]])) errs.push(`postmortem row ${c.id}`);
  }
  for (const o of J.operators) if (!page.includes(`data-op="${o.name.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-count="${o.verified.length}" data-seed="${o.seed.length}"`)) errs.push(`operator ${o.name}`);
  for (const p of J.pairs) if (!page.includes(`data-pair="${p.a}+${p.b}" data-count="${p.verified.length}" data-seed="${p.seed.length}"`)) errs.push(`pair ${p.a}+${p.b}`);
  for (const y of J.years) if (!page.includes(`data-year="${y.year}"><th scope="row">${y.year}</th><td data-count="${y.verified.length}">${y.verified.length}</td><td data-seed="${y.seed.length}">`)) errs.push(`year ${y.year}`);
  if (!/<table class="fc-tbl"><thead><tr><th scope="col">Primary category<\/th>/.test(hub)) errs.push('hub table header is not "Primary category"');
  if (!/id="fc-primary-cap"[^>]*>Each incident counted once, under the first category it lists[\s\S]{0,300}href="dc-incident-patterns\.html"/.test(hub)) errs.push('hub caption or its link missing');
  if (!hub.includes('<a href="dc-incident-patterns.html">Patterns</a>')) errs.push('hub nav has no Patterns link');
  const pb = Buffer.byteLength(page);
  if (pb > 200 * 1024) errs.push(`page ${pb} bytes > 200 KB budget (PRD-Q18 §15)`);
  // subsystem view
  let sseen = 0;
  if (!spage) errs.push(`${SUBPAGE} missing`);
  const js = Object.fromEntries((J.subsystems || []).map((r) => [r.id, r]));
  for (const [, id, v, k] of spage.matchAll(/data-cell="([a-z0-9-]+)" data-count="(\d+)" data-seed="(\d+)"/g)) {
    sseen++;
    let sp;
    if (id.startsWith('stotal-')) sp = J.total.cells[id.slice(7)];
    else { const m = id.match(/^s-(.+)-(d1-5|d6-7|d8|d9-10)$/); sp = m && js[m[1]] && js[m[1]].cells[m[2]]; }
    if (!sp) { errs.push(`subsystem cell ${id} not in json`); continue; }
    if (Number(v) !== sp.verified.length || Number(k) !== sp.seed.length) errs.push(`subsystem cell ${id} page ${v}+${k} json ${sp.verified.length}+${sp.seed.length}`);
  }
  if (spage && sseen !== (J.subsystems || []).length * 4 + 4) errs.push(`${sseen} subsystem cells, expected ${(J.subsystems || []).length * 4 + 4}`);
  const ssm = spage.match(/class="pt-sample" data-dossiers="(\d+)" data-verified="(\d+)" data-seed="(\d+)" data-modes="(\d+)" data-modes-verified="(\d+)" data-modes-seed="(\d+)"/);
  if (spage && (!ssm || [s.dossiers, s.verified, s.seed, s.modes, s.modesVerified, s.modesSeed].some((x, i) => Number(ssm[i + 1]) !== x))) errs.push('subsystem sample attributes ≠ json');
  for (const [f, h, cur] of [[PAGE, page, 'dc-incident-patterns.html'], [SUBPAGE, spage, 'dc-incident-subsystems.html']]) {
    const nav = (h.match(/<nav class="pt-tabs"[^>]*>([\s\S]*?)<\/nav>/) || [])[1] || '';
    if (!nav.includes(`<a href="${cur}" aria-current="page">`) || !nav.includes('dc-incident-patterns.html') || !nav.includes('dc-incident-subsystems.html')) errs.push(`${f}: view tabs missing or wrong current`);
  }
  const sb = Buffer.byteLength(spage);
  if (sb > 200 * 1024) errs.push(`${SUBPAGE} ${sb} bytes > 200 KB budget`);
  law('L2', !errs.length, errs.length ? errs.slice(0, 6).join('; ') : `${seen} + ${sseen} matrix cells (category + subsystem view), samples, tabs, postmortem sentence + ${J.categories.length} rows, ${J.operators.length} operators, ${J.pairs.length} pairs, ${J.years.length} years equal the json; hub header, caption, nav`);
})();

// L3 drill-down, on both views
const drill = (page, errs) => {
  const lists = Object.fromEntries([...page.matchAll(/<ol class="pt-list" data-list="([a-z0-9-]+)" data-count="(\d+)" data-seed="(\d+)">([\s\S]*?)<\/ol>/g)]
    .map((m) => [m[1], { v: Number(m[2]), k: Number(m[3]), items: [...m[4].matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((x) => x[0]) }]));
  const heads = new Set([...page.matchAll(/<h3 id="([a-z0-9-]+)"/g)].map((m) => m[1]));
  let links = 0, items = 0;
  for (const [, href, v, k] of page.matchAll(/<a href="#([cs]-[a-z0-9-]+)" data-cell="[a-z0-9-]+" data-count="(\d+)" data-seed="(\d+)"/g)) {
    links++;
    const L = lists[href];
    if (!L || !heads.has(href)) { errs.push(`cell links #${href}, no such list`); continue; }
    if (L.items.length !== Number(v) + Number(k)) errs.push(`list ${href} has ${L.items.length} items, cell says ${Number(v) + Number(k)}`);
  }
  const zeroLinked = [...page.matchAll(/<a href="#[cs]-[a-z0-9-]+" data-cell="[a-z0-9-]+" data-count="0" data-seed="0"/g)].length;
  if (zeroLinked) errs.push(`${zeroLinked} zero cells carry a link`);
  const cache = {};
  const anchors = (slug) => (cache[slug] ??= (() => {
    try { return new Set([...read(`incident-${slug}.html`).matchAll(/<details class="fm-row"[^>]*\bid="(FM-\d+)"/g)].map((m) => m[1])); }
    catch { return null; }
  })());
  for (const L of Object.values(lists)) for (const li of L.items) {
    items++;
    const m = li.match(/href="incident-([a-z0-9-]+)\.html#(FM-\d+)"/);
    if (!m) { errs.push('list item without a dossier link'); continue; }
    const a = anchors(m[1]);
    if (!a) errs.push(`incident-${m[1]}.html missing`);
    else if (!a.has(m[2])) errs.push(`incident-${m[1]}.html has no <details class="fm-row" id="${m[2]}">`);
  }
  for (const [, slug] of page.matchAll(/href="incident-([a-z0-9-]+)\.html"/g)) if (!anchors(slug)) errs.push(`incident-${slug}.html missing`);
  // a row label names one dossier: two dossiers must never read the same "Operator Year"
  const owner = {};
  for (const [, slug, label] of page.matchAll(/<a href="incident-([a-z0-9-]+)\.html#FM-\d+"><b>(.+?) · FM-\d+<\/b>/g)) {
    if (owner[label] && owner[label] !== slug) errs.push(`label "${label}" names ${owner[label]} and ${slug}`);
    owner[label] = slug;
  }
  return [links, items];
};
(() => {
  if (!page || !spage) return law('L3', false, `${PAGE} or ${SUBPAGE} missing`);
  const errs = [], es = [];
  const [links, items] = drill(page, errs);
  const [sl, si] = drill(spage, es);
  errs.push(...es.map((e) => `${SUBPAGE}: ${e}`));
  if (!links || !sl) errs.push('a view has no cell link');
  law('L3', !errs.length, errs.length ? errs.slice(0, 6).join('; ') : `${links} + ${sl} cell links → lists of exactly their size; ${items} + ${si} items open an existing FM row`);
})();

// L4 sample and the >= 10 rule
(() => {
  if (!page) return law('L4', false, `${PAGE} missing`);
  const errs = [];
  const s = R.sample;
  const sent = `${s.dossiers} dossiers: ${s.verified} researched in depth, ${s.seed} seed dossiers still waiting for research. ${s.modes} failure modes: ${s.modesVerified} from researched dossiers, ${s.modesSeed} from seeds.`;
  if (!page.includes(sent)) errs.push('sample sentence ≠ recount');
  const ssent = `${s.modes} failure modes from ${s.dossiers} dossiers: ${s.modesVerified} from the ${s.verified} researched in depth, ${s.modesSeed} from ${s.seed} seed dossiers.`;
  if (!spage.includes(ssent)) errs.push(`${SUBPAGE} sample sentence ≠ recount`);
  let pct = 0;
  for (const [f, h] of [[PAGE, page], [SUBPAGE, spage]]) {
  if (!h.includes('not a random sample')) errs.push(`${f}: "not a random sample" missing`);
  // quoted dossier text in the drill-down lists is not a figure of this page
  const body = h.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<ol class="pt-list"[\s\S]*?<\/ol>/g, ' ');
  const text = body.replace(/<[^>]+>/g, ' ');
  const np = (text.match(/\d\s*%/g) || []).length;
  pct += np;
  const ok = [...body.matchAll(/data-n="(\d+)"[^>]*>[^<]*\d\s*%/g)];
  for (const m of ok) if (Number(m[1]) < 10) errs.push(`${f}: percentage on n=${m[1]} (<10)`);
  if (ok.length !== np) errs.push(`${f}: ${np - ok.length} percentage(s) without data-n`);
  }
  law('L4', !errs.length, errs.length ? errs.join('; ') : `both sample sentences equal the recount; ${pct} percentages, each on n ≥ 10`);
})();

// L5 seeds flagged
(() => {
  if (!J || !page) return law('L5', false, 'json or page missing');
  const errs = [];
  const walk = (sp, where) => {
    for (const ref of sp.verified) { const slug = ref.split('#')[0]; if (SEED.has(slug)) errs.push(`seed slug ${slug} in verified list (${where})`); }
    for (const ref of sp.seed) { const slug = ref.split('#')[0]; if (!SEED.has(slug)) errs.push(`researched slug ${slug} in seed list (${where})`); }
  };
  for (const c of J.categories) { walk(c.dossiers, c.id); walk(c.postmortem, c.id + ' pm'); for (const b in c.cells) walk(c.cells[b], `${c.id} ${b}`); }
  for (const b in J.total.cells) walk(J.total.cells[b], 'total ' + b);
  for (const r of J.subsystems || []) for (const b in r.cells) walk(r.cells[b], `${r.id} ${b}`);
  [...J.operators, ...J.pairs, ...J.years].forEach((x) => walk(x, 'list'));
  walk(J.postmortem, 'postmortem');
  for (const h of [page, spage]) {
    for (const m of h.matchAll(/<li data-seed-item>([\s\S]*?)<\/li>/g)) if (!/· seed$/.test(m[1].replace(/<[^>]+>/g, '').trim())) errs.push('seed item without "· seed"');
    for (const m of h.matchAll(/<li><a href="incident-([a-z0-9-]+)\.html#/g)) if (SEED.has(m[1])) errs.push(`seed ${m[1]} listed as researched`);
    const bad = [...h.matchAll(/data-count="\d+" data-seed="(\d+)"[^>]*>(?:<span>)?\d+(<small class="pt-seed">\+(\d+) seed<\/small>)?/g)].filter((m) => Number(m[1]) !== Number(m[3] || 0));
    if (bad.length) errs.push(`${bad.length} seed count(s) not shown as "+n seed"`);
  }
  law('L5', !errs.length, errs.length ? errs.slice(0, 4).join('; ') : `${SEED.size} seed dossiers never in a researched list; every seed item and count flagged`);
})();

// L6 gating and discovery
(() => {
  if (!page || !spage) return law('L6', false, `${PAGE} or ${SUBPAGE} missing`);
  const errs = [];
  for (const [f, h] of [[PAGE, page], [SUBPAGE, spage]]) {
    if (!h.includes('<meta name="robots" content="noindex, nofollow">')) errs.push(`${f}: noindex missing`);
    if (!h.includes('<body class="locked">')) errs.push(`${f}: body not locked`);
    if (!h.includes('class="root-gate"')) errs.push(`${f}: root gate card missing`);
    if (!h.includes("enforceTierFeatureAccess('dc-incidents')")) errs.push(`${f}: enforceTierFeatureAccess('dc-incidents') missing`);
  }
  const disc = ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'search-index.json',
    ...fs.readdirSync(path.join(ROOT, 'llms')).filter((f) => f.endsWith('.txt')).map((f) => 'llms/' + f)];
  for (const f of disc) for (const pg of ['dc-incident-patterns', 'dc-incident-subsystems']) if (read(f).includes(pg)) errs.push(`${f} lists ${pg}`);
  law('L6', !errs.length, errs.length ? errs.join('; ') : `both views noindex, locked, root gate, dc-incidents access; absent from ${disc.length} discovery files`);
  const auth = read('auth.js');
  const listed = auth.includes('dc-incident-patterns') && auth.includes('dc-incident-subsystems');
  law('L6b', listed, `link lock: ROOT_ONLY_PATHS in auth.js lists both pattern views: ${listed} (blocking since PRD-Q01 FR-13, v3.143.0)`);
})();

// L7 output count
(() => {
  if (ONLY && ONLY !== 'L7') return;
  const want = files.length + 4;
  let out = '';
  try {
    out = execFileSync('python3', ['tools/build-incidents.py', '--check'], { cwd: ROOT, encoding: 'utf8',
      env: { ...process.env, ...(PLANT === 'l7-missing-output' ? { RZ_Q18_PLANT_DROP_JSON: '1' } : {}) } });
  } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
  const m = out.match(/all (\d+) generated pages/);
  const got = m ? Number(m[1]) : null;
  law('L7', got === want, got === want ? `builder current with ${got} outputs (${files.length} dossiers + 4)`
    : `expected ${want} outputs (${files.length} dossiers + 4), builder has ${got ?? 'none'}: ${out.trim().split('\n')[0]}`);
})();

// L8 labels (static) + render (browser)
const L8errs = [];
(() => {
  if (ONLY && ONLY !== 'L8') return;
  const raw = new Set(dossiers.flatMap((d) => d.category || []));
  const pages = { 'dc-incidents.html': hub, [PAGE]: page, [SUBPAGE]: spage };
  for (const d of dossiers) { try { pages[`incident-${d.slug}.html`] = read(`incident-${d.slug}.html`); } catch { /* L3 */ } }
  const hit = [];
  for (const [f, h] of Object.entries(pages)) {
    const texts = [...h.matchAll(/<span class="chip[^"]*">([^<]+)<\/span>/g), ...h.matchAll(/<th scope="row">([^<]+)<\/th>/g),
      ...h.matchAll(/<span class="pt-cl">([^<]+)<\/span>/g)].map((m) => m[1].trim());
    if (texts.some((t) => raw.has(t) && t === t.toLowerCase())) hit.push(f);
  }
  if (hit.length) L8errs.push(`raw category ids on ${hit.length} page(s): ${hit.slice(0, 3).join(', ')}`);
  const rawSub = [...spage.matchAll(/<span class="pt-cl">([^<]+)<\/span>/g)].map((m) => m[1].trim()).filter((t) => SUBS.has(t));
  if (rawSub.length) L8errs.push(`raw subsystem ids as row labels on ${SUBPAGE}: ${rawSub.slice(0, 3).join(', ')}`);
})();

if (!(ONLY && ONLY !== 'L8') && !STATIC && !L8errs.length) {
  const { default: puppeteer } = await import('puppeteer');
  const AXE = read('tools/vendor/axe.min.js');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  try {
    for (const PG of [PAGE, SUBPAGE]) for (const w of [390, 1440]) for (const theme of ['dark', 'light']) {
      const p = await browser.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      await p.evaluateOnNewDocument((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* */ } }, theme);
      await p.setViewport({ width: w, height: 900, isMobile: w < 800, hasTouch: w < 800 });
      await p.goto('file://' + path.join(ROOT, PG), { waitUntil: 'load', timeout: 45000 });
      await p.waitForFunction(() => document.getElementById('rzModalOverlay') || document.readyState === 'complete', { timeout: 5000 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1200));   // auth.js decides the gate first
      await p.evaluate(() => { const o = document.getElementById('rzModalOverlay'); if (o) o.remove(); document.body.classList.remove('locked'); new MutationObserver(() => { if (document.body.classList.contains('locked')) document.body.classList.remove('locked'); const m = document.getElementById('rzModalOverlay'); if (m) m.remove(); }).observe(document.body, { attributes: true, childList: true }); document.querySelectorAll('details.pt-cat').forEach((d) => { d.open = true; }); });
      await new Promise((r) => setTimeout(r, 300));
      const m = await p.evaluate(() => {
        const out = { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, all: 0, radius: [], fonts: new Set() };
        for (const el of document.querySelectorAll('main *')) {
          const cs = getComputedStyle(el);
          if (cs.transitionProperty.split(',').map((x) => x.trim()).includes('all') && cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) out.all++;
          const r = parseFloat(cs.borderTopLeftRadius);
          if (r > 4 && el.offsetParent) out.radius.push(el.tagName + '.' + el.className);
          if (el.offsetParent && el.textContent.trim()) out.fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
        }
        out.fonts = [...out.fonts];
        return out;
      });
      await p.evaluate(AXE);
      // red proof first: a planted low-contrast line must be caught
      const planted = await p.evaluate(async () => {
        const el = document.createElement('p'); el.id = 'pt-plant'; el.textContent = 'planted low contrast line';
        el.style.cssText = 'color:#777;background:#808080'; document.querySelector('main').appendChild(el);
        const r = await axe.run({ include: [['#pt-plant']] }, { resultTypes: ['violations'] });
        el.remove();
        return r.violations.some((v) => v.id === 'color-contrast');
      });
      const ax = await p.evaluate(async () => (await axe.run({ include: [['main']] }, { resultTypes: ['violations'] })).violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id + ' ' + v.nodes.length));
      const badFonts = m.fonts.filter((f) => !/^(IBM Plex Sans|JetBrains Mono|IBM Plex Mono)$/.test(f));
      const e = [];
      if (m.sw > m.cw) e.push(`page ${m.sw}/${m.cw}`);
      if (!planted) e.push('axe missed the planted line');
      if (ax.length) e.push('axe ' + ax.join(', '));
      if (m.all) e.push(`${m.all} transition-property all`);
      if (m.radius.length) e.push(`radius > 4 px on ${m.radius.slice(0, 2).join(', ')}`);
      if (badFonts.length) e.push('fonts ' + badFonts.join(', '));
      if (errs.length) e.push('page errors ' + errs.length);
      if (e.length) L8errs.push(`${PG} ${w}px ${theme}: ${e.join('; ')}`);
      await p.close();
    }
    // drill-down: a cell click opens its list and focuses the heading, on both views
    for (const PG of [PAGE, SUBPAGE]) {
    const p = await browser.newPage();
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto('file://' + path.join(ROOT, PG), { waitUntil: 'load', timeout: 45000 });
    await new Promise((r) => setTimeout(r, 1200));
    await p.evaluate(() => { const o = document.getElementById('rzModalOverlay'); if (o) o.remove(); document.body.classList.remove('locked'); new MutationObserver(() => { if (document.body.classList.contains('locked')) document.body.classList.remove('locked'); const m = document.getElementById('rzModalOverlay'); if (m) m.remove(); }).observe(document.body, { attributes: true, childList: true }); });
    const d = await p.evaluate(async () => {
      const a = document.querySelector('.pt-matrix td a'); if (!a) return 'no cell link';
      const id = a.getAttribute('href').slice(1); a.click();
      await new Promise((r) => setTimeout(r, 200));
      const h = document.getElementById(id);
      return h && h.closest('details').open && document.activeElement === h ? '' : `cell #${id}: details open ${!!(h && h.closest('details').open)}, focus on ${document.activeElement && document.activeElement.id}`;
    });
    if (d) L8errs.push(`${PG} drill-down: ` + d);
    await p.close();
    }
  } finally { await browser.close(); }
}
if (!(ONLY && ONLY !== 'L8')) law('L8', !L8errs.length, L8errs.length ? L8errs.slice(0, 5).join(' | ') : `all categories and subsystems labelled on hub, ${dossiers.length} dossiers and both views${STATIC ? ' (browser part skipped: --static)' : '; both views at 390/1440 × dark/light: no side scroll, axe 0 (plant caught), no transition all, radius ≤ 4, Plex/JetBrains; cell opens its list'}`);

const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `FAIL test-incident-patterns — ${failed.length} law(s): ${failed.map((r) => r.id).join(', ')}` : `PASS test-incident-patterns — ${results.length} law(s)`);
process.exit(failed.length ? 1 : 0);
