#!/usr/bin/env node
/**
 * test-relations.mjs — PRD-Q01 gate: owner-accepted relations render on both ends, resolve, and are static.
 *
 *   node tools/test-relations.mjs --strict --phase 0        ship gate in phase 0 (L2 L3 L5 L7 L8 L9)
 *   node tools/test-relations.mjs --strict --phase 1        + L1 (L4 needs --live, run after the push)
 *   node tools/test-relations.mjs --strict                  every law, L6 included (phase 2)
 *   node tools/test-relations.mjs --law L4 --live [--base https://resistancezero.com]
 *   node tools/test-relations.mjs --law L2 --fixture l2-one-sided-edge     one planted violation (must exit 1)
 *   node tools/test-relations.mjs --self-test               every planted fixture must go red (exit 0 when all do)
 *   --static                                                skip the browser part of L8
 *
 * Laws (PRD-Q01 §20.4):
 *   L1 every journal page has >=1 accepted Tool row in its static HTML, or an owner exemption
 *   L2 every accepted page-to-page edge id is a data-edge on exactly its two pages (term edges: the article only)
 *   L3 every href in a relation block resolves to a committed file; every #term- anchor exists in glossary.html
 *   L4 pages with accepted rows show them without JavaScript, live
 *   L5 rendered edge ids = accepted edge ids, and each accepted edge carries its decision record
 *   L6 every dossier link in a block sits in a row reading "Root access", and auth.js isRootOnlyHref() matches it
 *   L7 every block equals a fresh render (build-relations.py --check; build-incidents.py --check)
 *   L8 coverage (block, pending-review or exempt on every in-scope page) + render at 390/1440 x dark/light:
 *      no overflow, axe 0 serious/critical (planted line caught first), no transition all, no transform, radius <= 4,
 *      Plex/JetBrains fonts; css/rz-related.css carries no forbidden property; no rz-rel id in search-sections.json
 *   L9 a second --apply writes 0 files; each page holds at most one marker pair and one [data-rz-rel] block
 * Fixtures are planted in a scratch tree of symlinks (~/.cache), never in the repo.
 * L8 render plants (env): RZ_REL_PLANT=relock (auth re-locks after the unlock: must stay green, the unlock is held),
 *   RZ_REL_PLANT=hidden (the block is display:none: must go red 'relation block not drawn').
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import { execFileSync, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const STRICT = argv.includes('--strict');
const STATIC = argv.includes('--static');
const LIVE = argv.includes('--live');
const SELF = argv.includes('--self-test');
const PHASE = opt('--phase');
const ONLY = opt('--law');
const FIXTURE = opt('--fixture');
const BASE = opt('--base') || 'https://resistancezero.com';
const PHASE_LAWS = { 0: ['L2', 'L3', 'L5', 'L7', 'L8', 'L9'], 1: ['L1', 'L2', 'L3', 'L4', 'L5', 'L7', 'L8', 'L9'] };
const ALL = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9'];

const rd = (root, p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (root, p) => fs.existsSync(path.join(root, p));

/* ── inventory ──────────────────────────────────────────────────────────────────────────────────────────────── */
function inventory(root) {
  const rel = JSON.parse(rd(root, 'data/relations.json'));
  const journal = JSON.parse(rd(root, 'data/journal.json')).articles;
  const dossiers = fs.readdirSync(path.join(root, 'data/incidents')).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => f.slice(0, -5));
  const pages = {};
  for (const a of journal) pages['article:' + a.id] = a.url;
  for (const t of rel.nodes.tools) pages['tool:' + t.id] = t.url;
  for (const s of dossiers) pages['incident:' + s] = `incident-${s}.html`;
  const accepted = rel.edges.filter((e) => e.status === 'accepted');
  return { rel, journal, dossiers, pages, accepted };
}
function blocks(html) { return [...html.matchAll(/<section\b[^>]*data-rz-rel="1"[^>]*>[\s\S]*?<\/section>/g)].map((m) => m[0]); }
function edgeIds(html) { return new Set(blocks(html).flatMap((b) => [...b.matchAll(/data-edge="(rel-\d{4})"/g)].map((m) => m[1]))); }
function expectedOn(inv, node) {
  const kind = node.split(':')[0];
  return new Set(inv.accepted.filter((e) => e.from === node || (e.to === node && kind !== 'term')).map((e) => e.id));
}

/* ── laws (each returns a list of failure strings) ──────────────────────────────────────────────────────────── */
const LAWS = {
  L1(root) {
    const inv = inventory(root); const out = [];
    const ex = new Set(inv.rel.exemptions.filter((x) => x.kind === 'tool').map((x) => x.node));
    for (const a of inv.journal) {
      const tool = blocks(rd(root, a.url)).some((b) => /data-kind="tool"/.test(b));
      if (!tool && !ex.has('article:' + a.id)) out.push(`${a.id} no Tool row and no exemption`);
    }
    return { errs: out, ok: `${inv.journal.length} journal pages: Tool row or exemption on each (${ex.size} exempt)` };
  },
  L2(root) {
    const inv = inventory(root); const out = []; let n = 0;
    for (const e of inv.accepted) {
      for (const end of [e.from, e.to]) {
        if (end.startsWith('term:')) continue;
        const page = inv.pages[end];
        if (!page || !exists(root, page)) { out.push(`${e.id} page for ${end} missing`); continue; }
        if (!edgeIds(rd(root, page)).has(e.id)) out.push(`${e.id} missing on ${page}`);
        else n++;
      }
    }
    return { errs: out, ok: `${inv.accepted.length} accepted edge(s), ${n} page end(s) carry their data-edge` };
  },
  L3(root) {
    const inv = inventory(root); const out = [];
    const anchors = new Set([...rd(root, 'glossary.html').matchAll(/id="(term-[^"]+)"/g)].map((m) => m[1]));
    let n = 0;
    for (const page of new Set(Object.values(inv.pages))) {
      if (!exists(root, page)) continue;
      for (const b of blocks(rd(root, page))) for (const m of b.matchAll(/href="([^"]*)"/g)) {
        n++;
        const [file, hash] = m[1].split('#');
        if (!/^[A-Za-z0-9-]+\.html$/.test(file) || !exists(root, file)) out.push(`dangling ${m[1]} in ${page}`);
        else if (file === 'glossary.html' && (!hash || !anchors.has(hash))) out.push(`anchor ${hash || '(none)'} in ${page}`);
      }
    }
    return { errs: out, ok: `${n} link(s) inside relation blocks resolve` };
  },
  async L4(root) {
    if (!LIVE) return { skip: 'needs --live (run after the push)' };
    const inv = inventory(root); const out = []; let ok = 0;
    const want = Object.entries(inv.pages).filter(([node]) => expectedOn(inv, node).size);
    for (const [node, page] of want) {
      const r = await fetch(`${BASE.replace(/\/$/, '')}/${page}?rel=${Date.now()}`).catch(() => null);
      const html = r && r.ok ? await r.text() : '';
      const got = edgeIds(html); const exp = expectedOn(inv, node);
      if ([...exp].every((id) => got.has(id))) ok++; else out.push(`${page} live lacks ${[...exp].filter((id) => !got.has(id)).join(',')}`);
    }
    if (out.length) out.unshift(`${ok}/${want.length}`);
    return { errs: out, ok: `${ok}/${want.length} pages show their rows live without JavaScript (${BASE})` };
  },
  L5(root) {
    const inv = inventory(root); const out = [];
    const acc = new Set(inv.accepted.map((e) => e.id));
    let rendered = 0;
    for (const [node, page] of Object.entries(inv.pages)) {
      if (!exists(root, page)) continue;
      const got = edgeIds(rd(root, page)); rendered += got.size;
      for (const id of got) if (!acc.has(id)) out.push(`unaccepted edge rendered ${id} on ${page}`);
      const exp = expectedOn(inv, node);
      for (const id of got) if (acc.has(id) && !exp.has(id)) out.push(`${id} rendered on ${page}, which is not one of its ends`);
    }
    for (const e of inv.accepted) if (!['owner', 'delegate'].includes(e.decidedBy) || !e.decidedOn || !/^R\d{2,4}$/.test(e.request || '')) out.push(`${e.id} no owner record`);
    return { errs: out, ok: `${rendered} rendered edge id(s), all accepted with a decision record` };
  },
  L6(root) {
    const inv = inventory(root); const out = [];
    const src = rd(root, 'auth.js');
    const grab = (name) => { const m = src.match(new RegExp(`function ${name}\\s*\\([^)]*\\)\\s*\\{`)); if (!m) return ''; let i = m.index + m[0].length, d = 1; while (d && i < src.length) { if (src[i] === '{') d++; else if (src[i] === '}') d--; i++; } return src.slice(m.index, i); };
    const paths = (src.match(/var ROOT_ONLY_PATHS = \[[\s\S]*?\];/) || [''])[0];
    const ctx = { window: { location: { origin: 'https://resistancezero.com', href: 'https://resistancezero.com/', pathname: '/' } }, location: { origin: 'https://resistancezero.com', href: 'https://resistancezero.com/', pathname: '/' }, URL };
    vm.createContext(ctx);
    vm.runInContext(paths + grab('normalizePathFromHref') + grab('isRootOnlyHref') + ';this.isRootOnlyHref=isRootOnlyHref;', ctx);
    const probe = ['incident-ovhcloud-sbg2-fire-2021.html'];
    let rows = 0;
    for (const page of new Set(Object.values(inv.pages))) {
      if (!exists(root, page)) continue;
      for (const b of blocks(rd(root, page))) for (const li of b.matchAll(/<li class="rz-rel-row"[\s\S]*?<\/li>/g)) {
        const m = li[0].match(/href="(incident-[^"]+\.html)"[^>]*data-edge="(rel-\d+)"/);
        if (!m) continue;
        rows++; probe.push(m[1]);
        if (!li[0].includes('Root access')) out.push(`no "Root access" ${m[2]} on ${page}`);
      }
    }
    for (const href of new Set(probe)) if (!ctx.isRootOnlyHref('/' + href)) out.push(`matcher ${href}`);
    return { errs: out, ok: `${rows} dossier row(s) read "Root access"; isRootOnlyHref matches dossier URLs` };
  },
  L7(root) {
    const out = [];
    const r = spawnSync('python3', [path.join(ROOT, 'tools/build-relations.py'), '--root', root, '--check'], { encoding: 'utf8' });
    if (r.status !== 0) out.push(...(r.stdout + r.stderr).split('\n').filter((l) => /^STALE|error|refused|V\d/.test(l)).map((l) => l.replace(/^STALE /, 'stale ')));
    if (r.status !== 0 && !out.length) out.push('build-relations --check exit ' + r.status);
    if (root === ROOT) {
      const b = spawnSync('python3', ['tools/build-incidents.py', '--check'], { cwd: ROOT, encoding: 'utf8' });
      if (b.status !== 0) out.push('build-incidents --check: ' + (b.stdout + b.stderr).trim().split('\n').pop());
    }
    return { errs: out, ok: 'every block equals a fresh render (articles, tool pages, dossiers)' };
  },
  async L8(root, fx) {
    const inv = inventory(root); const out = [];
    const covered = new Set([...inv.rel.pendingReview.map((p) => p.node), ...inv.rel.exemptions.map((x) => x.node)]);
    let withBlock = 0;
    for (const [node, page] of Object.entries(inv.pages)) {
      const has = exists(root, page) && blocks(rd(root, page)).length > 0;
      if (has) withBlock++;
      else if (!covered.has(node)) out.push(`uncovered ${node.split(':')[1]} (no block, not pending-review, not exempt)`);
    }
    const css = rd(root, 'css/rz-related.css').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [re, what] of [[/(?<![-\w])transition(-[a-z]+)?\s*:(?!\s*none\s*(!important\s*)?[;}])/, 'transition (other than none)'], [/(?<![-\w])transform\s*:/, 'transform'], [/(?<![-\w])animation(-[a-z]+)?\s*:/, 'animation'], [/box-shadow/, 'box-shadow'], [/gradient\(/, 'gradient'], [/backdrop-filter/, 'backdrop-filter'], [/border-left\s*:\s*([2-9]|\d{2,})px/, 'border-left > 1px']]) if (re.test(css)) out.push(`css/rz-related.css carries ${what}`);
    for (const m of css.matchAll(/border-radius\s*:\s*(\d+)px/g)) if (+m[1] > 4) out.push(`css/rz-related.css radius ${m[1]}px`);
    if (fs.statSync(path.join(root, 'css/rz-related.css')).size > 2048) out.push('css/rz-related.css over 2,048 B');
    if (exists(root, 'search-sections.json') && /rz-rel/.test(rd(root, 'search-sections.json'))) out.push('a relation heading reached search-sections.json');
    const targets = Object.values(inv.pages).filter((p) => exists(root, p) && blocks(rd(root, p)).length);
    const fixtures = fx || renderFixtures(root);
    const tools = new Set(inv.rel.nodes.tools.map((t) => t.url));
    // phase 2: two pages carrying an Incident row and two dossiers with #related join the render sample
    const withInc = targets.filter((p) => /data-kind="incident"/.test(rd(root, p))).slice(0, 2);
    const dossiers = fs.readdirSync(root).filter((f) => /^incident-.+\.html$/.test(f) && blocks(rd(root, f)).length).slice(0, 2);
    const render = [...new Set([...targets.filter((p) => !tools.has(p)).slice(0, 3), ...targets.filter((p) => tools.has(p)).slice(0, 3), ...withInc, ...dossiers, ...fixtures])];
    if (!STATIC) out.push(...await renderChecks(root, render));
    return { errs: out, ok: `coverage: ${withBlock} block(s), ${inv.rel.pendingReview.length} pending-review, ${inv.rel.exemptions.length} exempt; ${STATIC ? 'render skipped (--static)' : `render clean on ${render.length} page(s) (${render.map((p) => path.basename(p)).join(', ')}) at 390/1440 x dark/light`}` };
  },
  L9(root) {
    const inv = inventory(root); const out = [];
    for (const page of new Set(Object.values(inv.pages))) {
      if (!exists(root, page)) continue;
      const h = rd(root, page);
      const n = blocks(h).length;
      const pairs = Math.max((h.match(/<!-- rz:related -->/g) || []).length, (h.match(/<!-- rz-related:start -->/g) || []).length);
      if (n > 1) out.push(`${n} blocks on ${page}`);
      if (pairs > 1) out.push(`${pairs} marker pairs on ${page}`);
    }
    const s = scratch(root);
    try {
      const a = spawnSync('python3', [path.join(ROOT, 'tools/build-relations.py'), '--root', s, '--apply'], { encoding: 'utf8' });
      if (a.status !== 0) { out.push(`build refused ${(a.stdout + a.stderr).trim().split('\n').pop()}`); return { errs: out }; }
      const b = spawnSync('python3', [path.join(ROOT, 'tools/build-relations.py'), '--root', s, '--apply'], { encoding: 'utf8' });
      const m = (b.stdout || '').match(/wrote (\d+) of (\d+)/);
      if (!m || +m[1] !== 0) out.push(`second --apply wrote ${m ? m[1] : '?'} file(s)`);
      return { errs: out, ok: `second --apply wrote 0 of ${m ? m[2] : '?'} pages; <= 1 marker pair and block per page` };
    } finally { fs.rmSync(s, { recursive: true, force: true }); }
  },
};

/* ── browser part of L8 ─────────────────────────────────────────────────────────────────────────────────────── */
function renderFixtures(root) {
  const dir = path.join(root, 'tools/fixtures/relations');
  execFileSync('python3', [path.join(ROOT, 'tools/build-relations.py'), '--root', root, '--render-fixture', '--out', dir], { stdio: 'pipe' });
  return ['tools/fixtures/relations/render-fixture.html', 'tools/fixtures/relations/render-fixture-tool.html'];
}
async function renderChecks(root, pages) {
  const { default: puppeteer } = await import('puppeteer');
  const AXE = fs.readFileSync(path.join(ROOT, 'tools/vendor/axe.min.js'), 'utf8');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const out = [];
  try {
    for (const pg of pages) for (const w of [390, 1440]) for (const theme of ['dark', 'light']) {
      const p = await browser.newPage();
      await p.evaluateOnNewDocument((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* */ } }, theme);
      await p.setViewport({ width: w, height: 900, isMobile: w < 800, hasTouch: w < 800 });
      await p.goto('file://' + path.join(root, pg), { waitUntil: 'load', timeout: 60000 });
      await new Promise((r) => setTimeout(r, 900));
      /* Read the page as root would. auth.js may re-lock asynchronously after this point (1 in ~100 loads of
         ai-engineering-maintenance.html: body.tool.locked .ex-locked {display:none} hid the block, and axe then
         "missed the planted line"), so the unlock is held for the life of the page, not applied once. */
      await p.evaluate(() => {
        const free = () => { const o = document.getElementById('rzModalOverlay'); if (o) o.remove(); if (document.body.classList.contains('locked')) document.body.classList.remove('locked'); };
        free(); new MutationObserver(free).observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true });
      });
      /* RZ_REL_PLANT=relock: auth.js re-adds body.locked after the unlock (the async gate race seen 1 in ~100 loads) */
      if (process.env.RZ_REL_PLANT === 'hidden') await p.evaluate(() => { const x = document.querySelector('[data-rz-rel="1"]'); if (x) x.style.display = 'none'; });
      if (process.env.RZ_REL_PLANT === 'relock') { await p.evaluate(() => setTimeout(() => document.body.classList.add('locked'), 50)); await new Promise((r) => setTimeout(r, 200)); }
      const m = await p.evaluate(() => {
        const sec = [...document.querySelectorAll('[data-rz-rel="1"]')];
        const r = { n: sec.length, over: [], all: 0, tf: 0, radius: [], fonts: new Set(), small: [] };
        for (const s of sec) {
          if (s.scrollWidth > s.clientWidth + 1) r.over.push(s.scrollWidth + '/' + s.clientWidth);
          for (const el of [s, ...s.querySelectorAll('*')]) {
            const cs = getComputedStyle(el);
            if (cs.transitionProperty.split(',').map((x) => x.trim()).includes('all') && cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) r.all++;
            if (cs.transform && cs.transform !== 'none') r.tf++;
            if (parseFloat(cs.borderTopLeftRadius) > 4) r.radius.push(el.tagName.toLowerCase() + '.' + el.className);
            if (el.textContent.trim() && el.getClientRects().length) r.fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
          }
          if (innerWidth < 800) for (const a of s.querySelectorAll('.rz-rel-body > .rz-rel-a')) if (a.getBoundingClientRect().height < 43.5) r.small.push(Math.round(a.getBoundingClientRect().height));
        }
        r.fonts = [...r.fonts];
        r.drawn = sec.length > 0 && sec.every((x) => x.getClientRects().length > 0);
        return r;
      });
      const e = [];
      if (!m.n) e.push('no relation block');
      else if (!m.drawn) e.push('relation block not drawn (an ancestor is display:none)');
      if (m.over.length) e.push('overflow ' + m.over.join(','));
      if (m.all) e.push(`transition-property all on ${m.all}`);
      if (m.tf) e.push(`transform on ${m.tf}`);
      if (m.radius.length) e.push('radius > 4 px on ' + m.radius.slice(0, 2).join(', '));
      if (m.small.length) e.push('row link under 44 px on a phone: ' + m.small.slice(0, 3).join(','));
      const bad = m.fonts.filter((f) => !/^(IBM Plex Sans|JetBrains Mono|IBM Plex Mono)$/.test(f));
      if (bad.length) e.push('fonts ' + bad.join(', '));
      if (m.n) {
        await p.evaluate(AXE);
        const planted = await p.evaluate(async () => {
          const s = document.querySelector('[data-rz-rel="1"]');
          const el = document.createElement('p'); el.id = 'rel-plant'; el.textContent = 'planted low contrast line';
          el.style.cssText = 'color:#777;background:#808080'; s.appendChild(el);
          const r = await axe.run({ include: [['#rel-plant']] }, { resultTypes: ['violations'] });
          el.remove();
          return r.violations.some((v) => v.id === 'color-contrast');
        });
        if (!planted) e.push('axe missed the planted line');
        const ax = await p.evaluate(async () => (await axe.run({ include: [['[data-rz-rel="1"]']] }, { resultTypes: ['violations'] })).violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id + ' ' + v.nodes.length));
        if (ax.length) e.push('axe ' + ax.join(', '));
      }
      if (e.length) out.push(`register ${path.basename(pg)} ${w}px ${theme}: ${e.join('; ')}`);
      await p.close();
    }
  } finally { await browser.close(); }
  return out;
}

/* ── scratch trees and planted fixtures ─────────────────────────────────────────────────────────────────────── */
function scratch(root) {
  const d = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'rel-gate-'));
  for (const sub of ['data', 'js', 'tools', 'css', 'tools/fixtures', 'tools/fixtures/relations']) fs.mkdirSync(path.join(d, sub), { recursive: true });
  const link = (p) => { const src = path.join(root, p); if (fs.existsSync(src) && !fs.existsSync(path.join(d, p))) fs.symlinkSync(fs.realpathSync(src), path.join(d, p)); };
  for (const f of fs.readdirSync(path.join(root, 'data'))) if (f !== 'relations.json') link('data/' + f);
  for (const f of fs.readdirSync(path.join(root, 'js'))) link('js/' + f);
  for (const f of fs.readdirSync(path.join(root, 'css'))) link('css/' + f);
  for (const f of fs.readdirSync(path.join(root, 'tools'))) if (f !== 'fixtures') link('tools/' + f);
  for (const f of fs.readdirSync(root)) if (/\.(html|js|css|json|min\.js|min\.css|txt)$/.test(f) || ['assets', 'images', 'fonts'].includes(f)) link(f);
  fs.copyFileSync(path.join(root, 'data/relations.json'), path.join(d, 'data/relations.json'));
  return d;
}
const own = (d, p) => { const f = path.join(d, p); const s = fs.readFileSync(f, 'utf8'); fs.rmSync(f); fs.writeFileSync(f, s); return s; };
const put = (d, p, s) => { const f = path.join(d, p); fs.rmSync(f, { force: true }); fs.writeFileSync(f, s); };
// replace whatever sits between a marker pair (empty in phase 0, a block from phase 1 on)
const ART = /<!-- rz:related -->[\s\S]*?<!-- \/rz:related -->/, TOOL = /<!-- rz-related:start -->[\s\S]*?<!-- rz-related:end -->/;
const fill = (s, re, inner) => { if (!re.test(s)) throw new Error('fixture: marker pair not found'); return s.replace(re, (m) => m.slice(0, m.indexOf('-->') + 3) + inner + m.slice(m.lastIndexOf('<!--'))); };
const relOf = (d) => JSON.parse(fs.readFileSync(path.join(d, 'data/relations.json'), 'utf8'));
const saveRel = (d, r) => fs.writeFileSync(path.join(d, 'data/relations.json'), JSON.stringify(r, null, 1) + '\n');
const Q7 = 'Two Tier III data centers, both validated against the same topology standard';
const mk = (id, from, to, status = 'accepted', extra = {}) => Object.assign({ id, from, to, kind: to.split(':')[0], status, proposedBy: 'fixture', proposedOn: '2026-12-22', evidence: [{ page: 'article-7.html', quote: Q7 }] },
  status === 'proposed' ? {} : { decidedBy: 'owner', decidedOn: '2026-12-22', request: 'R198' }, extra);
const apply = (d) => spawnSync('python3', [path.join(ROOT, 'tools/build-relations.py'), '--root', d, '--apply'], { encoding: 'utf8' });
const clearPending = (r, nodes) => { r.pendingReview = r.pendingReview.filter((p) => !nodes.includes(p.node)); return r; };

const FIXTURES = {
  'l1-missing-tool-row': ['L1', 'article-7 no Tool row and no exemption', (d) => {
    const r = clearPending(relOf(d), ['article:article-7']); r.edges = [mk('rel-0001', 'article:article-7', 'term:2n')]; saveRel(d, r); apply(d); }],
  'l2-one-sided-edge': ['L2', 'rel-0001 missing on tier-advisor.html', (d) => {
    const r = clearPending(relOf(d), ['article:article-7', 'tool:tier-advisor']); r.edges = [mk('rel-0001', 'article:article-7', 'tool:tier-advisor')]; saveRel(d, r); apply(d);
    const s = own(d, 'tier-advisor.html'); put(d, 'tier-advisor.html', fill(s, TOOL, '')); }],
  'l3-dangling-href': ['L3', 'dangling no-such-page.html in article-7.html', (d) => {
    const s = own(d, 'article-7.html');
    put(d, 'article-7.html', fill(s, ART, '<section class="rz-rel" data-rz-rel="1"><ul><li class="rz-rel-row"><a href="no-such-page.html" data-edge="rel-0001">x</a> <a href="glossary.html#term-nope">y</a></li></ul></section>')); }],
  'l4-stale-live': ['L4', '0/2', null],
  'l5-unaccepted-rendered': ['L5', 'unaccepted edge rendered rel-0002', (d) => {
    const r = clearPending(relOf(d), ['article:article-7', 'tool:tier-advisor']); r.edges = [mk('rel-0002', 'article:article-7', 'tool:tier-advisor', 'proposed')]; saveRel(d, r);
    const s = own(d, 'article-7.html');
    put(d, 'article-7.html', fill(s, ART, '<section class="rz-rel" data-rz-rel="1"><ul><li class="rz-rel-row" data-kind="tool"><a href="tier-advisor.html" data-edge="rel-0002">Tier</a></li></ul></section>')); }],
  'l6-old-matcher': ['L6', 'matcher incident-ovhcloud-sbg2-fire-2021.html', (d) => {
    const s = own(d, 'article-7.html');
    put(d, 'article-7.html', fill(s, ART, '<section class="rz-rel" data-rz-rel="1"><ul><li class="rz-rel-row" data-kind="incident"><a class="rz-rel-a" href="incident-ovhcloud-sbg2-fire-2021.html" data-edge="rel-0004">OVH</a></li></ul></section>'));
    // plant the pre-v3.143.0 matcher: drop the file-name-prefix rule, so '/incident-' matches folders only
    const a = own(d, 'auth.js'); const prefix = /\n[^\n]*p\.charAt\(p\.length - 1\) === '-'[^\n]*/;
    if (!prefix.test(a)) throw new Error('fixture: prefix rule not found in auth.js');
    put(d, 'auth.js', a.replace(prefix, '')); }],
  'l7-hand-edit': ['L7', 'stale article-7.html', (d) => {
    const r = clearPending(relOf(d), ['article:article-7', 'tool:tier-advisor']); r.edges = [mk('rel-0001', 'article:article-7', 'tool:tier-advisor', 'accepted', { why: 'Classify a design against Tier III and IV topology' })]; saveRel(d, r); apply(d);
    const s = own(d, 'article-7.html'); put(d, 'article-7.html', s.replace('Classify a design against Tier III and IV topology', 'Hand-edited why line')); }],
  'l8-uncovered': ['L8', 'uncovered article-7 (no block, not pending-review, not exempt)', (d) => {
    const r = clearPending(relOf(d), ['article:article-7']); r.exemptions = r.exemptions.filter((x) => x.node !== 'article:article-7');
    r.edges = r.edges.filter((e) => e.from !== 'article:article-7' && e.to !== 'article:article-7'); saveRel(d, r);
    const s = own(d, 'article-7.html'); put(d, 'article-7.html', fill(s, ART, '')); }],
  'l8-render-bad': ['L8', 'register render-fixture-bad.html', (d) => {
    const fx = renderFixtures(d); const src = fs.readFileSync(path.join(d, fx[0]), 'utf8');
    const bad = src.replace('</head>', '<style>.rz-rel a{transition:all .2s}.rz-rel-row{border-radius:8px}</style></head>');
    fs.writeFileSync(path.join(d, 'tools/fixtures/relations/render-fixture-bad.html'), bad);
    return ['tools/fixtures/relations/render-fixture-bad.html']; }],
  'l9-double-block': ['L9', '2 blocks on tier-advisor.html', (d) => {
    const s = own(d, 'tier-advisor.html'); const b = '<section class="rz-related rz-rel rz-rel--tool" data-rz-rel="1"><ul></ul></section>';
    put(d, 'tier-advisor.html', fill(s, TOOL, b) + `\n${b}`); }],
  'l9-split-markers': ['L9', 'build refused', (d) => {
    const s = own(d, 'tier-advisor.html'); put(d, 'tier-advisor.html', s.replace('<!-- rz-related:end -->', '')); }],
};

async function runFixture(name) {
  const [law, expect, plant] = FIXTURES[name];
  if (name === 'l4-stale-live') {
    // the gate's own port-0 server plays "live": an accepted edge exists, the served page has no block
    const http = await import('http');
    const d = scratch(ROOT);
    const r = clearPending(relOf(d), ['article:article-7', 'tool:tier-advisor']); r.edges = [mk('rel-0001', 'article:article-7', 'tool:tier-advisor')]; saveRel(d, r);
    const srv = http.createServer((q, s) => { const f = path.join(d, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { s.writeHead(e ? 404 : 200); s.end(e ? '' : b); }); }).listen(0, '127.0.0.1');
    await new Promise((res) => srv.once('listening', res));
    try {
      // async child: a spawnSync would block this process, and with it the server the child fetches from
      const { spawn } = await import('child_process');
      const res = await new Promise((resolve) => {
        const c = spawn(process.execPath, [fileURLToPath(import.meta.url), '--law', 'L4', '--live', '--base', `http://127.0.0.1:${srv.address().port}`, '--root-override', d]);
        let o = ''; c.stdout.on('data', (b) => { o += b; }); c.stderr.on('data', (b) => { o += b; });
        c.on('close', (code) => resolve({ out: o, code }));
      });
      return { law, expect, out: res.out, code: res.code };
    } finally { srv.close(); fs.rmSync(d, { recursive: true, force: true }); }
  }
  const d = scratch(ROOT);
  try {
    const fx = plant(d);
    const res = await LAWS[law](d, Array.isArray(fx) ? fx : undefined);
    const out = (res.errs || []).map((x) => `${law} FAIL ${x}`).join('\n');
    return { law, expect, out, code: res.errs && res.errs.length ? 1 : 0 };
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

/* ── main ───────────────────────────────────────────────────────────────────────────────────────────────────── */
const ROOT_OVERRIDE = opt('--root-override');
if (SELF || FIXTURE) {
  const names = SELF ? Object.keys(FIXTURES) : [FIXTURE];
  let green = 0;
  for (const n of names) {
    if (!FIXTURES[n]) { console.error('unknown fixture ' + n); process.exit(2); }
    const r = await runFixture(n);
    const red = r.code !== 0 && r.out.includes(r.expect);
    console.log(`${red ? 'RED (as planted)' : 'NOT RED'} ${n} → ${r.law}: ${(r.out.split('\n').find((l) => l.includes(r.expect)) || r.out.split('\n')[0] || '(no output)').trim()}`);
    if (!red) green++;
  }
  if (SELF) { console.log(green ? `FAIL self-test — ${green} fixture(s) did not go red` : `PASS self-test — ${names.length}/${names.length} planted fixtures red`); process.exit(green ? 1 : 0); }
  process.exit(green ? 0 : 1);
}

const root = ROOT_OVERRIDE || ROOT;
const laws = ONLY ? [ONLY] : PHASE != null ? PHASE_LAWS[PHASE] : ALL;
if (!laws) { console.error('unknown --phase ' + PHASE); process.exit(2); }
let fails = 0;
for (const L of laws) {
  const r = await LAWS[L](root);
  if (r.skip) { console.log(`${L} SKIP ${r.skip}`); continue; }
  if (r.errs.length) { fails++; for (const e of r.errs.slice(0, 8)) console.log(`${L} FAIL ${e}`); if (r.errs.length > 8) console.log(`${L} FAIL … ${r.errs.length - 8} more`); }
  else console.log(`${L} PASS ${r.ok}`);
}
console.log(fails ? `FAIL test-relations — ${fails} law(s)` : `PASS test-relations — ${laws.length} law(s)${PHASE != null ? ` (phase ${PHASE})` : ''}`);
process.exit(fails && (STRICT || ONLY || ROOT_OVERRIDE) ? 1 : 0);
