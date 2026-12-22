#!/usr/bin/env node
/**
 * test-learning-paths.mjs — PRD-Q17 learning paths gate (laws L1-L8, §20.4).
 *
 *   node tools/test-learning-paths.mjs --strict              every law (ship gate)
 *   node tools/test-learning-paths.mjs --law L3              one law
 *   node tools/test-learning-paths.mjs --compute [--write]   run every exercise on the live tier advisor in a browser and
 *                                                            print (or write data/paths/computed.json) — the only writer
 *   node tools/test-learning-paths.mjs --self-test           planted fixtures in a scratch tree; each must go red
 *   --base https://resistancezero.com                        L3/L4 against a deployed site instead of the tree
 *
 *   L1 every accepted path validates (V1-V12: ids, anchors, terms, tool, select defaults, incident mode, no typed numbers)
 *   L2 every requiresEdges item is an accepted Q1 edge, and learning-paths.html equals a fresh build (--check)
 *   L3 every value the page states equals a fresh browser run of the calculator: defaults, the #rzs= share link AND the
 *      select route agree, signed out and with a premium session, identical over 3 reloads of the defaults
 *   L4 end-to-end on the page: tick read + terms, type the stated answer, Check -> "Matches the calculator: X.", wrong and
 *      non-numeric answers, reload keeps Done, non-root counts 3 steps, root (test seam) counts 4, Reset clears
 *   L5 no gamification words, progress bars, rings or animation on the page, the module or the computed DOM
 *   L6 no explain-DB title contains "(("
 *   L7 every incident link sits in a row reading "Root access" and auth.js isRootOnlyHref() locks it
 *   L8 390/1440 x dark/light: no side scroll, axe 0 serious (planted line caught), 16 px inputs on phones, radius <= 4,
 *      Plex/JetBrains fonts; title, description, canonical, JSON-LD ItemList, og:image; listed in sitemap.xml and llms.txt
 */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import http from 'node:http'; import vm from 'node:vm';
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = process.argv.slice(2); const opt = (k) => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : null; };
const ONLY = opt('--law'), BASE = opt('--base');
const ALL = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'];
const PAGE = 'learning-paths.html', CALC = 'tier-advisor.html';
const BANNED = ['badge', 'level', 'streak', 'points', 'xp', 'trophy', 'unlock', 'confetti', 'novice', 'master'];
const rd = (root, p) => { try { return fs.readFileSync(path.join(root, p), 'utf8'); } catch { return ''; } };
const paths = (root) => fs.existsSync(path.join(root, 'data/paths')) ? fs.readdirSync(path.join(root, 'data/paths'))
  .filter((f) => f.endsWith('.json') && !['path.schema.json', 'computed.json'].includes(f))
  .map((f) => JSON.parse(rd(root, 'data/paths/' + f))).filter((p) => p.status === 'accepted') : [];
const builder = (root, ...args) => spawnSync('python3', [path.join(ROOT, 'tools/build-learning-paths.py'), '--root', root, ...args], { encoding: 'utf8' });

/* ── static server on port 0 (never a fixed port: a peer's tree may hold it) ───────────────────────────────────── */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function serve(root) {
  const srv = http.createServer((q, s) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0].split('#')[0]));
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}/` })));
}
async function browser() { const { default: p } = await import('puppeteer'); return p.launch({ headless: 'new', args: ['--no-sandbox'] }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PREMIUM = JSON.stringify({ email: 'gate@example.invalid', expires: '2099-12-31T00:00:00Z', tier: 'pro', role: 'pro' });

/* ── the calculator run: read selectors once the page has computed and the values hold still ──────────────────────── */
async function readCalc(b, url, sels, { premium = false, set = null } = {}) {
  const p = await b.newPage();
  try {
    await p.evaluateOnNewDocument((prem) => { try { localStorage.setItem('rz_cookie_consent', 'declined'); if (prem) localStorage.setItem('rz_premium_session', prem); else localStorage.removeItem('rz_premium_session'); } catch (e) { /* */ } }, premium ? PREMIUM : null);
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto(url, { waitUntil: 'load', timeout: 60000 });
    await p.waitForFunction(() => { const e = document.getElementById('powerVal'); return e && e.textContent.trim() !== '—'; }, { timeout: 20000 });
    if (set) await p.evaluate((chs) => { for (const c of chs) { const s = document.getElementById(c.input); s.value = c.to; s.dispatchEvent(new Event('change', { bubbles: true })); } }, set);
    let last = null, same = 0;
    for (let i = 0; i < 40 && same < 4; i++) {
      await sleep(250);
      const now = JSON.stringify(await p.evaluate((ss) => ss.map((s) => (document.querySelector(s) || {}).textContent || null).map((t) => t && t.trim()), sels));
      same = now === last ? same + 1 : 0; last = now;
    }
    const vals = JSON.parse(last);
    return Object.fromEntries(sels.map((s, i) => [s, vals[i]]));
  } finally { await p.close(); }
}
const linkFor = (ex, change) => CALC + '#rzs=' + Buffer.from(JSON.stringify({ v: 1, calc: ex.calc, inputs: Object.fromEntries(change.map((c) => [c.input, { t: c.t, v: c.to }])) })).toString('base64url');
const hasP2 = (root) => /js\/rz-scenario\.js/.test(rd(root, CALC)) && /function readLink/.test(rd(root, 'js/rz-scenario.js'));

async function compute(root, base, b) {
  const out = {}, errs = [];
  const ps = paths(root);
  const allSels = [...new Set(ps.flatMap((p) => p.steps[2].expect.map((r) => r.selector)))];
  for (const premium of [false, true]) {
    const tag = premium ? 'premium' : 'signed out';
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await readCalc(b, base + CALC, allSels, { premium }));
    if (runs.some((r) => JSON.stringify(r) !== JSON.stringify(runs[0]))) errs.push(`defaults differ over 3 reloads (${tag}): ${runs.map((r) => JSON.stringify(r)).join(' / ')}`);
    for (const p of ps) {
      const ex = p.steps[2]; const sels = ex.expect.map((r) => r.selector); const fsels = (ex.followUp?.read || []).map((r) => r.selector);
      const before = Object.fromEntries(sels.map((s) => [s, runs[0][s]]));
      const viaSet = await readCalc(b, base + CALC, sels, { premium, set: ex.change });
      let after = viaSet;
      if (hasP2(root)) {
        const viaLink = await readCalc(b, base + linkFor(ex, ex.change), sels, { premium });
        if (JSON.stringify(viaLink) !== JSON.stringify(viaSet)) errs.push(`${p.id} share link gives ${JSON.stringify(viaLink)}, the select gives ${JSON.stringify(viaSet)} (${tag})`);
        after = viaLink;
      }
      const followUp = fsels.length ? await readCalc(b, base + CALC, fsels, { premium, set: ex.followUp.change }) : {};
      for (const [k, v] of Object.entries({ ...before, ...after, ...followUp })) if (v == null || v === '' || v === '—') errs.push(`${p.id} ${k} unreadable (${tag})`);
      const ans = ex.answer.selector;
      if (before[ans] === after[ans]) errs.push(`${p.id} the change does not move ${ans} (${before[ans]}) (${tag})`);
      const rec = { before, after, followUp };
      if (!premium) out[p.id] = rec;
      else if (JSON.stringify(rec) !== JSON.stringify(out[p.id])) errs.push(`${p.id} premium session gives ${JSON.stringify(rec)}, signed out ${JSON.stringify(out[p.id])}`);
    }
  }
  return { paths: out, errs };
}

/* ── laws ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
const LAWS = {
  L1(root) {
    if (!paths(root).length) return { errs: ['no paths'] };
    const r = builder(root, 'validate');
    const errs = (r.stdout + r.stderr).split('\n').filter((l) => l.startsWith('FAIL ')).map((l) => l.slice(5));
    if (r.status !== 0 && !errs.length) errs.push((r.stdout + r.stderr).trim().split('\n').pop());
    return { errs, ok: `${paths(root).length} accepted path(s) validate (V1-V12)` };
  },
  L2(root) {
    const out = [];
    let rel; try { rel = JSON.parse(rd(root, 'data/relations.json')); } catch { return { errs: ['Q1 relation file missing'] }; }
    const acc = new Set(rel.edges.filter((e) => e.status === 'accepted').map((e) => e.from + '>' + e.to));
    for (const p of paths(root)) for (const e of p.requiresEdges) if (!acc.has(e.from + '>' + e.to)) out.push(`${p.id} edge ${e.from} -> ${e.to} not accepted`);
    if (!fs.existsSync(path.join(root, PAGE))) out.push(`${PAGE} missing`);
    else { const c = builder(root, '--check'); if (c.status !== 0) out.push((c.stdout + c.stderr).trim().split('\n').pop()); }
    return { errs: out, ok: `every required Q1 edge accepted; ${PAGE} equals a fresh build` };
  },
  async L3(root, ctx) {
    if (!paths(root).length) return { errs: ['no paths'] };
    const { paths: got, errs } = await compute(root, ctx.base, ctx.b);
    const stored = JSON.parse(rd(root, 'data/paths/computed.json') || '{"paths":{}}').paths;
    for (const [id, v] of Object.entries(got)) for (const part of ['before', 'after', 'followUp']) for (const [s, live] of Object.entries(v[part]))
      if ((stored[id]?.[part] || {})[s] !== live) errs.push(`${id} ${part} ${s} block ${(stored[id]?.[part] || {})[s]} live ${live}`);
    const block = (rd(root, PAGE).match(/<script type="application\/json" id="rz-paths-data">([\s\S]*?)<\/script>/) || [])[1];
    const data = block ? JSON.parse(block.replace(/<\\\//g, '</')) : { paths: [] };
    for (const p of paths(root)) {
      const d = data.paths.find((x) => x.id === p.id); const live = got[p.id]?.after[p.steps[2].answer.selector];
      if (!d) errs.push(`${p.id} not in the page data block`); else if (d.answer.accept !== live) errs.push(`${p.id} page accepts ${d.answer.accept}, the calculator gives ${live}`);
    }
    return { errs, ok: `${Object.keys(got).length} exercise(s): page answers equal a fresh calculator run (share link = select route, signed out = premium, 3 reloads identical)` };
  },
  async L4(root, ctx) {
    if (!fs.existsSync(path.join(root, PAGE))) return { errs: [`${PAGE} missing`] };
    const out = []; const ps = paths(root);
    const block = (rd(root, PAGE).match(/<script type="application\/json" id="rz-paths-data">([\s\S]*?)<\/script>/) || [])[1];
    const data = JSON.parse((block || '{"paths":[]}').replace(/<\\\//g, '</'));
    const p = await ctx.b.newPage();
    try {
      await p.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* */ } });
      await p.setViewport({ width: 1440, height: 900 });
      await p.goto(ctx.base + PAGE, { waitUntil: 'load' }); await p.evaluate(() => localStorage.removeItem('rz_paths_v1')); await p.reload({ waitUntil: 'load' });
      await p.waitForFunction(() => window.RZPaths && document.querySelector('.lp-path input[data-done]:not([disabled])'), { timeout: 10000 });
      const line = (id) => p.$eval(`#${id} [data-line]`, (e) => e.textContent.trim());
      for (const d of data.paths) {
        const id = d.id;
        if ((await line(id)) !== '0 of 3 steps done · the incident needs root access') out.push(`${id} start line "${await line(id)}"`);
        if (await p.$eval(`#${id} [data-step="incident"] input`, (e) => !e.closest('label').hidden && getComputedStyle(e.closest('label')).display !== 'none')) out.push(`${id} incident checkbox shown to non-root`);
        await p.evaluate((i) => { document.getElementById(i).open = true; }, id);
        await p.click(`#${id} input[data-done="read"]`); await p.click(`#${id} input[data-done="terms"]`);
        await p.click(`#${id} [data-reveal]`);
        if (await p.$eval(`#${id} [data-step="exercise"] [data-state]`, (e) => e.textContent) !== 'Not done') out.push(`${id} Show the answer marked the step Done`);
        for (const [val, want] of [['fifty', 'Enter a number.'], [String(Number(d.answer.accept) + 7), `The calculator gives ${d.answer.accept} for this change. Check that only ${d.inputLabel} changed and every other input is at its default.`], [` ${d.answer.accept},0 `, `Matches the calculator: ${d.answer.accept}.`]]) {
          await p.$eval(`#ans-${id}`, (e) => { e.value = ''; }); await p.type(`#ans-${id}`, val); await p.keyboard.press('Enter'); await sleep(80);
          const got = await p.$eval(`#${id} .lp-result`, (e) => e.textContent.trim());
          if (got !== want) out.push(`${id} answer "${val}" -> "${got}", want "${want}"`);
        }
        if ((await line(id)) !== '3 of 3 steps done · the incident needs root access') out.push(`${id} after three steps "${await line(id)}"`);
        if (await p.$eval(`#${id} .lp-explain`, (e) => e.hidden)) out.push(`${id} explanation hidden after a match`);
      }
      await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.RZPaths && document.querySelector('.lp-path input[data-done]:not([disabled])'));
      for (const d of data.paths) {
        const states = await p.$$eval(`#${d.id} [data-state]`, (es) => es.map((e) => e.textContent));
        if (states.slice(0, 3).join() !== 'Done,Done,Done') out.push(`${d.id} after reload ${states.join(',')}`);
      }
      // root: test seam (root needs a Supabase-proven session; the module listens for rz-auth-change)
      await p.evaluate(() => { const a = window._rzAuth || {}; try { a.isRootSession = () => true; } catch (e) { /* */ } if (window._rzAuth?.isRootSession?.() !== true) window._rzAuth = Object.assign({}, a, { isRootSession: () => true }); document.dispatchEvent(new CustomEvent('rz-auth-change')); });
      const id0 = data.paths[0]?.id;
      if (id0) {
        await p.evaluate((i) => { document.getElementById(i).open = true; }, id0);
        if ((await line(id0)) !== '3 of 4 steps done') out.push(`${id0} root line "${await line(id0)}"`);
        await p.click(`#${id0} input[data-done="incident"]`);
        if ((await line(id0)) !== '4 of 4 steps done') out.push(`${id0} root after incident "${await line(id0)}"`);
        const href = await p.$eval(`#${id0} [data-step="incident"] a`, (a) => a.getAttribute('href'));
        const [slug, mode] = href.replace(/^incident-/, '').split('.html#');
        if (!new RegExp(`<details class="fm-row[^"]*" id="${mode}"`).test(rd(root, `incident-${slug}.html`))) out.push(`${href} does not land on <details class="fm-row" id="${mode}">`);
        await p.click(`#${id0} .lp-reset`); await p.click(`#${id0} [data-clear]`);
        if ((await line(id0)) !== '0 of 4 steps done') out.push(`${id0} after Reset "${await line(id0)}"`);
      }
      const rec = await p.evaluate(() => localStorage.getItem('rz_paths_v1') || '');
      if (/@|email|name/i.test(rec)) out.push('progress record holds personal data');
      if (rec.length > 8192) out.push(`progress record ${rec.length} B > 8 KB`);
    } finally { await p.close(); }
    return { errs: out, ok: `${ps.length} path(s) run end to end: checks, reload, non-root 3 steps, root 4 steps, Reset` };
  },
  async L5(root, ctx) {
    const out = [];
    if (!rd(root, PAGE)) return { errs: [`${PAGE} missing`] };
    // the feature's own text: <main> as text (tags, class names and the site chrome out) and the module's strings;
    // term definitions are explain-DB data ("a four-level rating", "single points of failure"), not a reward system
    const main = (rd(root, PAGE).match(/<main[\s\S]*?<\/main>/) || [''])[0].replace(/<dl class="lp-terms">[\s\S]*?<\/dl>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    const src = main + '\n' + (rd(root, 'js/rz-paths.js').match(/'[^'\n]*'/g) || []).join(' ');
    const words = (t) => BANNED.filter((w) => new RegExp(`\\b${w}s?\\b`, 'i').test(t));
    for (const w of words(src.replace(/<!--[\s\S]*?-->/g, ''))) out.push(`word '${w}' in the source`);
    const p = await ctx.b.newPage();
    try {
      await p.goto(ctx.base + PAGE, { waitUntil: 'load' }); await p.waitForFunction(() => window.RZPaths, { timeout: 10000 });
      await p.evaluate(() => { for (const d of document.querySelectorAll('.lp-path')) { d.open = true; for (const c of d.querySelectorAll('input[data-done]')) if (!c.closest('label').hidden) c.click(); } });
      const m = await p.evaluate(() => {
        const main = document.querySelector('main'); const c = main.cloneNode(true); c.querySelectorAll('.lp-terms').forEach((x) => x.remove()); const r = { text: c.textContent, bars: main.querySelectorAll('progress, meter, [role=progressbar], svg circle').length, anim: [] };
        for (const el of main.querySelectorAll('*')) { const cs = getComputedStyle(el); if (cs.animationName !== 'none') r.anim.push(el.tagName + ' animation'); const tp = cs.transitionProperty.split(',').map((x) => x.trim()).filter((x) => x !== 'none' && !/color/.test(x)); if (tp.length && cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) r.anim.push(el.tagName + '.' + el.className + ' transition ' + tp.join('/')); }
        return r;
      });
      for (const w of words(m.text)) out.push(`word '${w}' rendered`);
      if (m.bars) out.push(`${m.bars} progress bar/meter/ring element(s)`);
      if (m.anim.length) out.push('motion: ' + [...new Set(m.anim)].slice(0, 3).join(', '));
    } finally { await p.close(); }
    return { errs: out, ok: 'no gamification words, progress bars, rings or motion beyond colour' };
  },
  L6(root) {
    const src = rd(root, 'js/rz-explain-db.js'); const m = src.match(/window\.RZ_EXPLAIN_DB\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
    if (!m) return { errs: ['js/rz-explain-db.js unreadable'] };
    const E = JSON.parse(m[1]).entries; const bad = Object.entries(E).filter(([, e]) => /\(\(/.test(e.t || ''));
    return { errs: bad.length ? [`${bad.length} titles contain '((', first '${bad[0][0]}'`] : [], ok: `${Object.keys(E).length} explain-DB titles, none with '(('` };
  },
  L7(root) {
    const html = rd(root, PAGE); if (!html) return { errs: [`${PAGE} missing`] };
    const src = rd(root, 'auth.js');
    const grab = (name) => { const m = src.match(new RegExp(`function ${name}\\s*\\([^)]*\\)\\s*\\{`)); if (!m) return ''; let i = m.index + m[0].length, d = 1; while (d && i < src.length) { if (src[i] === '{') d++; else if (src[i] === '}') d--; i++; } return src.slice(m.index, i); };
    const ctx = { window: { location: { href: 'https://resistancezero.com/' } }, URL }; vm.createContext(ctx);
    vm.runInContext((src.match(/var ROOT_ONLY_PATHS = \[[\s\S]*?\];/) || [''])[0] + grab('normalizePathFromHref') + grab('isRootOnlyHref') + ';this.f=isRootOnlyHref;', ctx);
    const out = []; let n = 0;
    for (const li of html.matchAll(/<li class="lp-step"[^>]*data-kind="incident"[\s\S]*?<\/li>/g)) {
      const href = (li[0].match(/href="(incident-[^"]+)"/) || [])[1]; n++;
      if (!href) { out.push('incident step without a link'); continue; }
      if (!li[0].includes('Root access')) out.push(`no "Root access" on ${href}`);
      if (!ctx.f || !ctx.f(href.split('#')[0])) out.push(`matcher ${href.split('#')[0]}`);
    }
    if (!n) out.push('no incident step');
    return { errs: out, ok: `${n} incident step(s) read "Root access"; isRootOnlyHref locks each` };
  },
  async L8(root, ctx) {
    const html = rd(root, PAGE); if (!html) return { errs: [`${PAGE} missing`] };
    const out = [];
    const need = [[/<title>[^<]{10,}<\/title>/, 'title'], [/<meta name="description" content="[^"]{50,}"/, 'meta description'], [/<link rel="canonical" href="https:\/\/resistancezero\.com\/learning-paths\.html">/, 'canonical'], [/"@type": "ItemList"/, 'JSON-LD ItemList'], [/<meta property="og:image" content="https:\/\/resistancezero\.com\/assets\/og\/learning-paths\.webp">/, 'og:image card']];
    for (const [re, what] of need) if (!re.test(html)) out.push(`no ${what}`);
    if (!rd(root, 'sitemap.xml').includes('/learning-paths.html')) out.push('not in sitemap.xml');
    if (!rd(root, 'llms.txt').includes('learning-paths.html')) out.push('not in llms.txt');
    const AXE = fs.readFileSync(path.join(ROOT, 'tools/vendor/axe.min.js'), 'utf8');
    for (const w of [390, 1440]) for (const theme of ['dark', 'light']) {
      const p = await ctx.b.newPage();
      try {
        await p.evaluateOnNewDocument((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* */ } }, theme);
        await p.setViewport({ width: w, height: 900, isMobile: w < 800, hasTouch: w < 800 });
        await p.goto(ctx.base + PAGE + '#' + (paths(root)[0]?.id || ''), { waitUntil: 'load' }); await sleep(900);
        const m = await p.evaluate(() => {
          const r = { side: document.documentElement.scrollWidth - innerWidth, small: [], radius: [], fonts: new Set(), target: [] };
          for (const d of document.querySelectorAll('.lp-path')) d.open = true;
          for (const el of document.querySelectorAll('main *')) {
            const cs = getComputedStyle(el); if (!el.getClientRects().length) continue;
            if (parseFloat(cs.borderTopLeftRadius) > 4 && !el.matches('.navbar *')) r.radius.push(el.tagName + '.' + el.className);
            if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) r.fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
          }
          if (innerWidth < 800) {
            for (const i of document.querySelectorAll('.lp-ex input')) if (parseFloat(getComputedStyle(i).fontSize) < 16) r.small.push(i.id);
            for (const b of document.querySelectorAll('.lp-path button, .lp-btn, .lp-box')) { const h = b.getBoundingClientRect().height; if (h && h < 43.5) r.target.push((b.className || b.tagName) + ' ' + Math.round(h)); }
          }
          r.fonts = [...r.fonts]; return r;
        });
        const e = [];
        if (m.side > 1) e.push(`side scroll ${m.side}px`);
        if (m.small.length) e.push('inputs under 16 px ' + m.small.join(','));
        if (m.target.length) e.push('targets under 44 px ' + [...new Set(m.target)].slice(0, 3).join(', '));
        if (m.radius.length) e.push('radius > 4 px ' + [...new Set(m.radius)].slice(0, 2).join(', '));
        const bad = m.fonts.filter((f) => !/^(IBM Plex Sans|JetBrains Mono|IBM Plex Mono)$/.test(f)); if (bad.length) e.push('fonts ' + bad.join(', '));
        await p.evaluate(AXE);
        const planted = await p.evaluate(async () => { const el = document.createElement('p'); el.id = 'lp-plant'; el.textContent = 'planted low contrast line'; el.style.cssText = 'color:#777;background:#808080'; document.querySelector('main').appendChild(el); const r = await axe.run({ include: [['#lp-plant']] }, { resultTypes: ['violations'] }); el.remove(); return r.violations.some((v) => v.id === 'color-contrast'); });
        if (!planted) e.push('axe missed the planted line');
        const ax = await p.evaluate(async () => (await axe.run({ include: [['main']] }, { resultTypes: ['violations'] })).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id + ' ' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
        if (ax.length) e.push('axe ' + ax.join('; '));
        if (e.length) out.push(`${w}px ${theme}: ${e.join('; ')}`);
      } finally { await p.close(); }
    }
    return { errs: out, ok: 'metadata, sitemap and llms listed; 390/1440 x dark/light clean (side scroll, axe, 16 px inputs, 44 px targets, radius, fonts)' };
  },
};

async function runLaws(root, laws, base) {
  const needB = laws.some((l) => ['L3', 'L4', 'L5', 'L8'].includes(l));
  const s = base ? null : needB ? await serve(root) : null; const b = needB ? await browser() : null;
  const ctx = { b, base: base ? base.replace(/\/?$/, '/') : s?.base };
  const res = [];
  try { for (const l of laws) { try { res.push([l, await LAWS[l](root, ctx)]); } catch (e) { res.push([l, { errs: [String(e.message || e).split('\n')[0]] }]); } } } finally { if (b) await b.close(); if (s) s.srv.close(); }
  return res;
}

/* ── self-test: planted fixtures in a scratch tree of symlinks (never the repo) ────────────────────────────────────── */
function scratch() {
  const d = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'lp-gate-'));
  for (const f of fs.readdirSync(ROOT)) { if (['.git', 'node_modules', 'data'].includes(f)) continue; fs.symlinkSync(path.join(ROOT, f), path.join(d, f)); }
  fs.mkdirSync(path.join(d, 'data'));
  for (const f of fs.readdirSync(path.join(ROOT, 'data'))) if (f !== 'paths') fs.symlinkSync(path.join(ROOT, 'data', f), path.join(d, 'data', f));
  fs.cpSync(path.join(ROOT, 'data/paths'), path.join(d, 'data/paths'), { recursive: true });
  return d;
}
const own = (d, p, fn) => { const f = path.join(d, p); const s = fs.readFileSync(f, 'utf8'); fs.rmSync(f); fs.writeFileSync(f, fn(s)); };
const editPath = (d, id, fn) => own(d, `data/paths/${id}.json`, (s) => JSON.stringify(fn(JSON.parse(s)), null, 2));
const FIXTURES = {
  'l1-bad-anchor': ['L1', 'V3', (d) => editPath(d, 'power-ups-redundancy', (p) => { p.steps[0].anchor = 'no-such-anchor'; return p; })],
  'l1-typed-number': ['L1', 'V11', (d) => editPath(d, 'cooling-redundancy', (p) => { p.steps[2].explain += ' The composite is 54.'; return p; })],
  'l1-wrong-default': ['L1', 'V6', (d) => editPath(d, 'battery-room-fire', (p) => { p.steps[2].change[0].from = 'wet'; return p; })],
  'l2-unaccepted-edge': ['L2', 'not accepted', (d) => editPath(d, 'power-ups-redundancy', (p) => { p.requiresEdges[1].to = 'incident:dyn-mirai-ddos-2016'; return p; })],
  'l2-hand-edit': ['L2', 'STALE', (d) => own(d, PAGE, (s) => s.replace('I have read this section', 'I read it'))],
  'l3-stale-block': ['L3', 'battery-room-fire after #physicalVal', (d) => own(d, 'data/paths/computed.json', (s) => { const c = JSON.parse(s); c.paths['battery-room-fire'].after['#physicalVal'] = String(Number(c.paths['battery-room-fire'].after['#physicalVal']) + 3); return JSON.stringify(c); })],
  'l5-badge': ['L5', "word 'badge'", (d) => own(d, PAGE, (s) => s.replace('<p class="lp-intro">', '<p class="lp-intro">Badge unlocked. '))],
  'l7-no-root-word': ['L7', 'no "Root access"', (d) => own(d, PAGE, (s) => s.replace('<span class="lp-access">Root access</span>', ''))],
  'l7-old-matcher': ['L7', 'matcher', (d) => own(d, 'auth.js', (s) => s.replace(/\n[^\n]*p\.charAt\(p\.length - 1\) === '-'[^\n]*/, ''))],
  'l8-unlisted': ['L8', 'not in sitemap.xml', (d) => own(d, 'sitemap.xml', (s) => s.replace(/<url>\s*<loc>https:\/\/resistancezero\.com\/learning-paths\.html<\/loc>[\s\S]*?<\/url>/, ''))],
};

async function main() {
  if (A.includes('--compute')) {
    const s = BASE ? null : await serve(ROOT); const b = await browser();
    try {
      const { paths: got, errs } = await compute(ROOT, BASE ? BASE.replace(/\/?$/, '/') : s.base, b);
      if (errs.length) { errs.forEach((e) => console.log('FAIL ' + e)); process.exit(1); }
      const out = { schema: 'rz-learning-path-computed/1', page: CALC, note: 'written by node tools/test-learning-paths.mjs --compute --write from a browser run of the calculator; never hand-edit', paths: got };
      if (A.includes('--write')) { fs.writeFileSync(path.join(ROOT, 'data/paths/computed.json'), JSON.stringify(out, null, 2) + '\n'); console.log(`wrote data/paths/computed.json (${Object.keys(got).length} path(s))`); }
      else console.log(JSON.stringify(out, null, 2));
    } finally { await b.close(); if (s) s.srv.close(); }
    return;
  }
  if (A.includes('--self-test')) {
    let miss = 0;
    for (const [name, [law, expect, plant]] of Object.entries(FIXTURES)) {
      const d = scratch();
      try { plant(d); const [[, r]] = await runLaws(d, [law]); const hit = r.errs.find((e) => e.includes(expect));
        console.log(hit ? `RED (as planted) ${name} → ${law} FAIL ${hit}` : `NOT RED ${name} → ${law}: ${r.errs.join('; ') || 'PASS'}`); if (!hit) miss++;
      } finally { fs.rmSync(d, { recursive: true, force: true }); }
    }
    console.log(miss ? `FAIL self-test — ${miss} fixture(s) did not go red` : `PASS self-test — ${Object.keys(FIXTURES).length}/${Object.keys(FIXTURES).length} planted fixtures red`);
    process.exit(miss ? 1 : 0);
  }
  const laws = ONLY ? [ONLY] : ALL;
  let fails = 0;
  for (const [l, r] of await runLaws(ROOT, laws, BASE)) {
    if (r.errs.length) { fails++; for (const e of r.errs.slice(0, 12)) console.log(`${l} FAIL ${e}`); } else console.log(`${l} PASS ${r.ok}`);
  }
  console.log(fails ? `FAIL test-learning-paths — ${fails} law(s)` : `PASS test-learning-paths — ${laws.length} law(s)`);
  process.exit(fails ? 1 : 0);
}
main();
