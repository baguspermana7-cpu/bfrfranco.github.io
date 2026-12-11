#!/usr/bin/env node
/* PRD-DCAI-HALL-DEPTH Amendment 18 — no empty area; one card per subject
   NE1  at 1440 x 900 and 1280 x 800: no empty rectangle >= 240 x 100 px inside any open spec grid
        (.dh-specwrap[open] > .gr, every tab) and no spec card with more than 24 px empty below its last row
   NE2  Electrical: no card title printed twice in the visible spec area of a sub-tab; Overview = the 9 subjects;
        DH-01 = its own 7 and none of the facility cards
   NE3  every figure of a removed duplicate is still printed by the kept card, equal to the engine
   NE4  DC Dashboard at 1440 x 900, 1920 x 1080, 1280 x 800: legal line ends <= 12 px above the scroll area's bottom;
        the rail's last card ends <= 12 px above the picture's bottom; callouts inside the picture
   NE5  Electrical head: the 2N-path summary and the events box are <= 12 px taller than their text
   NE6  Room Layout: the three budget boxes span their row (<= 12 px empty at the right)
   NE7  0 page errors
   Red on a63fa890f: Rack/Cooling/Electrical holes, 7 duplicate titles, 165 px dashboard band, 72 px boxes, 320 px.
   Amendment 19:
   NE8  a spec card that continues in the next column starts that part with a heading row carrying its title
        (tr.dh-cont); no heading row anywhere else (1440 x 900, 1280 x 800, every spec tab)
   NE9  DH-N-101: CORE-01..06 span >= 60 % of the sheet width; every text of the sheet inside its viewBox
   NE10 Alarms at 1440 and 1280: the filter buttons share the Search field's row; at 1024 and 390 they sit below it
   NE11 Fire point list at 1440: the five filters and three buttons share one row
   Red on 3a4d28f8c: 8 continued cards without a title, fabric 35 %, buttons on their own row, fire filters on 2 rows. */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { isSupabaseModule, signedInStorage, signedInSupabaseBody } from './lib/signed-in-supabase.mjs';
import { enterAuthorizedAuditState } from './lib/cockpit-audit-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ORIGIN = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const fails = []; let checks = 0;
const ok = (id, c, m) => { checks++; if (!c) fails.push(id + ' ' + m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OV_SUBJECTS = ['MV Customer Substation', 'MV & HV chain', 'Transformers', 'Generator Pool', 'UPS System', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];
const FACILITY_ONLY = ['MV & HV chain', 'Generator Pool', 'Distribution', 'Auxiliary Basis', 'Cooling Basis', 'Metering & SCADA'];

async function open(W, H) {
  const pg = await browser.newPage();
  pg.errors = []; pg.on('pageerror', (e) => pg.errors.push(e.message));
  await pg.setRequestInterception(true);
  pg.on('request', (r) => {
    if (isSupabaseModule(r.url())) return r.respond({ status: 200, contentType: 'text/javascript', body: signedInSupabaseBody({ email: 'educator@resistancezero.com', tier: 'pro', educator: true }) });
    return r.url().startsWith(ORIGIN) || r.url().startsWith('data:') ? r.continue() : r.abort();
  });
  await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await pg.evaluateOnNewDocument((entries) => {
    try {
      if (sessionStorage.getItem('__dcaiFlagSeeded')) return;
      sessionStorage.setItem('__dcaiFlagSeeded', '1');
      localStorage.clear();
      localStorage.setItem('theme', 'light'); localStorage.setItem('rz_cookie_consent', 'declined');
      entries.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (x) { /* no storage */ }
  }, signedInStorage({ email: 'educator@resistancezero.com', tier: 'pro', role: 'educator' }));
  await pg.goto(ORIGIN + 'datahallAI.html', { waitUntil: 'networkidle2', timeout: 90000 });
  await pg.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => {});
  await wait(800);
  await enterAuthorizedAuditState(pg, 'dc-ai');
  return pg;
}
const tab = (pg, t) => pg.evaluate(async (t) => { const b = document.querySelector(`#tabs [data-t="${t}"]`); if (b) b.click(); await new Promise((r) => setTimeout(r, 1800)); document.getElementById('main-content').scrollTop = 0; }, t);

/* NE1: holes inside each open, visible spec grid of the active panel */
const gridHoles = () => {
  const C = 20, out = [];
  for (const g of document.querySelectorAll('.pn.on .dh-specwrap[open] > .gr')) {
    if (!g.getClientRects().length) continue;
    const cards = [...g.querySelectorAll('.cd')].filter((c) => c.getClientRects().length);
    if (!cards.length) continue;
    const gr = g.getBoundingClientRect();
    const W = Math.floor(gr.width / C), H = Math.floor(gr.height / C);
    const occ = Array.from({ length: H }, () => new Uint8Array(W));
    for (const c of cards) for (const r of c.getClientRects()) {
      for (let y = Math.max(0, Math.floor((r.top - gr.top) / C)); y < Math.min(H, Math.ceil((r.bottom - gr.top) / C)); y++)
        for (let x = Math.max(0, Math.floor((r.left - gr.left) / C)); x < Math.min(W, Math.ceil((r.right - gr.left) / C)); x++) occ[y][x] = 1;
    }
    const h = new Array(W).fill(0); let best = null;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) h[x] = occ[y][x] ? 0 : h[x] + 1;
      const st = [];
      for (let x = 0; x <= W; x++) {
        const hh = x < W ? h[x] : 0; let s = x;
        while (st.length && st[st.length - 1][1] >= hh) { const [sx, sh] = st.pop(); const w = x - sx; if (sh * C >= 100 && w * C >= 240 && (!best || w * sh > best.w * best.h / C / C)) best = { w: w * C, h: sh * C, x: sx * C, y: (y - sh + 1) * C }; s = sx; }
        st.push([s, hh]);
      }
    }
    if (best) out.push(`#${g.id} ${best.w}x${best.h} hole at ${best.x},${best.y}`);
    for (const c of cards) {
      const rows = c.querySelectorAll('tr'); if (!rows.length) continue;
      /* a card may continue in the next column: measure the fragment that holds its last row */
      const lr = rows[rows.length - 1].getBoundingClientRect();
      const frag = [...c.getClientRects()].find((f) => lr.left >= f.left - 1 && lr.right <= f.right + 1 && lr.top >= f.top - 1 && lr.bottom <= f.bottom + 1) || c.getBoundingClientRect();
      const gap = frag.bottom - lr.bottom;
      if (gap > 24) out.push(`#${g.id} "${(c.querySelector('h4') || {}).textContent || '?'}" ${Math.round(gap)} px empty below its last row`);
    }
  }
  return out;
};

const contRows = () => {
  const out = [];
  for (const g of document.querySelectorAll('.pn.on .dh-specwrap[open] > .gr')) {
    for (const c of g.querySelectorAll('.cd')) {
      if (!c.getClientRects().length) continue;
      const title = ((c.querySelector('h4') || {}).textContent || '').trim();
      const rows = [...c.querySelectorAll('tr')].filter((r) => r.getClientRects().length);
      rows.forEach((r, i) => {
        const jump = i > 0 && Math.abs(r.getBoundingClientRect().left - rows[i - 1].getBoundingClientRect().left) > 40;
        const isCont = r.classList.contains('dh-cont');
        if (jump && !(isCont && r.textContent.trim() === title)) out.push(`"${title}" continues at row "${r.textContent.trim().slice(0, 30)}" with no title`);
        if (isCont && !jump) out.push(`"${title}" has a heading row that does not start a column`);
      });
    }
  }
  return out;
};

for (const [W, H] of [[1440, 900], [1280, 800]]) {
  const pg = await open(W, H);
  for (const t of ['over', 'rack', 'cool', 'elec', 'net', 'fire']) {
    await tab(pg, t);
    const holes = await pg.evaluate(gridHoles);
    ok('NE1', holes.length === 0, `${W}x${H} ${t}: ${holes.slice(0, 4).join(' | ')}`);
    const cont = await pg.evaluate(contRows);
    ok('NE8', cont.length === 0, `${W}x${H} ${t}: ${cont.length} continued card part(s): ${cont.slice(0, 4).join(' | ')}`);
    if (SHOTS && W === 1440 && ['rack', 'cool', 'elec'].includes(t)) {
      await pg.evaluate(() => { const g = document.querySelector('.pn.on .dh-specwrap[open] > .gr'); if (g) g.scrollIntoView({ block: 'start' }); });
      await wait(300); await pg.screenshot({ path: `${SHOTS}/ne-${t}-${W}.png` });
    }
  }
  if (W === 1440) {
    /* NE2 / NE3 / NE5 on the Electrical tab */
    await tab(pg, 'elec');
    const e = await pg.evaluate(async () => {
      const visTitles = () => [...document.querySelectorAll('#p-elec .cd')].filter((c) => c.getClientRects().length).map((c) => (c.querySelector('h4') || {}).textContent.trim());
      const card = (t) => [...document.querySelectorAll('#p-elec .cd')].find((c) => c.getClientRects().length && c.querySelector('h4') && c.querySelector('h4').textContent.trim() === t);
      const row = (t, l) => { const c = card(t); if (!c) return null; const tr = [...c.querySelectorAll('tr')].find((r) => r.cells[0] && r.cells[0].textContent.trim() === l); return tr ? tr.cells[1].textContent.trim() : null; };
      const D = window.DHE;
      const fit = (el) => { if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); let top = Infinity, bot = -Infinity; for (const k of el.children) { if (!k.getClientRects().length) continue; const kr = k.getBoundingClientRect(); top = Math.min(top, kr.top); bot = Math.max(bot, kr.bottom); } if (top === Infinity) { const rg = document.createRange(); rg.selectNodeContents(el); const kr = rg.getBoundingClientRect(); top = kr.top; bot = kr.bottom; } return Math.round(r.height - (bot - top) - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) - parseFloat(s.borderTopWidth) - parseFloat(s.borderBottomWidth)); };
      const ov = visTitles();
      const res = {
        ov,
        gen: { sharing: row('Generator Pool', 'Sharing'), ats: row('Generator Pool', 'ATS'), drawn: row('Generator Pool', 'Drawn'), banks: Math.ceil(D.gensetFacNplus1 / 8) },
        ups: { loading: row('UPS System', 'Loading'), pct: D.upsLoadPct.toFixed(1) + '%' },
        cool: { total: row('Cooling Basis', 'Total'), want: Math.round(D.pb_cooling).toLocaleString('en-US') },
        mv: { path: row('MV Customer Substation', '2N Path'), feeders: row('MV Customer Substation', 'Feeders') },
        slack: { summary: fit(document.getElementById('electricalPathSummary')), events: fit(document.getElementById('electricalTimeline') && document.getElementById('electricalTimeline').parentElement) },
      };
      const b = document.querySelector('#elecTabs [data-ep="dh01"]'); if (b) b.click(); await new Promise((r) => setTimeout(r, 1500));
      res.dh = visTitles();
      const o = document.querySelector('#elecTabs [data-ep="overview"]'); if (o) o.click(); await new Promise((r) => setTimeout(r, 400));
      return res;
    });
    const dupes = (a) => a.filter((t, i) => a.indexOf(t) !== i);
    ok('NE2', dupes(e.ov).length === 0, `Overview prints ${dupes(e.ov).length} titles twice: ${[...new Set(dupes(e.ov))].join(', ')}`);
    ok('NE2', OV_SUBJECTS.every((t) => e.ov.includes(t)) && e.ov.length === OV_SUBJECTS.length, `Overview cards ${e.ov.length} [${e.ov.join(' | ')}], want the 9 subjects`);
    ok('NE2', dupes(e.dh).length === 0, `DH-01 prints ${dupes(e.dh).length} titles twice: ${[...new Set(dupes(e.dh))].join(', ')}`);
    ok('NE2', e.dh.length === 7 && !e.dh.some((t) => FACILITY_ONLY.includes(t)), `DH-01 cards ${e.dh.length} [${e.dh.join(' | ')}], want its own 7 and no facility card`);
    ok('NE3', e.gen.sharing && /facility-shared pool/.test(e.gen.sharing), `Generator Pool Sharing row "${e.gen.sharing}"`);
    ok('NE3', e.gen.ats && /CB-Normal \+ CB-Emergency/.test(e.gen.ats), `Generator Pool ATS row "${e.gen.ats}"`);
    ok('NE3', e.gen.drawn && e.gen.drawn.includes('8 banks of ≈' + e.gen.banks), `Generator Pool Drawn row "${e.gen.drawn}", want 8 banks of ≈${e.gen.banks}`);
    ok('NE3', e.ups.loading && e.ups.loading.startsWith(e.ups.pct), `UPS System Loading row "${e.ups.loading}", want ${e.ups.pct}`);
    ok('NE3', e.cool.total && e.cool.total.includes(e.cool.want + ' kW'), `Cooling Basis Total row "${e.cool.total}", want ${e.cool.want} kW`);
    ok('NE3', e.mv.path && /independent A\+B/.test(e.mv.path), `MV Customer Substation 2N Path row "${e.mv.path}"`);
    ok('NE5', e.slack.summary != null && e.slack.summary <= 12, `2N-path summary box is ${e.slack.summary} px taller than its text`);
    ok('NE5', e.slack.events != null && e.slack.events <= 12, `events box is ${e.slack.events} px taller than its text`);
    /* NE9 compute fabric */
    await tab(pg, 'net');
    const f = await pg.evaluate(() => {
      const svg = document.getElementById('hmiNetSvg');
      if (!svg) return null;
      const vb = svg.viewBox.baseVal; const tx = [...svg.querySelectorAll('text')];
      const cores = tx.filter((t) => /^CORE-0[1-6]$/.test(t.textContent.trim())).map((t) => { const b = t.getBBox(); return b.x + b.width / 2; });
      const outside = tx.filter((t) => t.textContent.trim() && t.getClientRects().length).map((t) => ({ t: t.textContent.trim(), b: t.getBBox() })).filter((o) => o.b.x < vb.x - 1 || o.b.x + o.b.width > vb.x + vb.width + 1 || o.b.y < vb.y - 1 || o.b.y + o.b.height > vb.y + vb.height + 1).map((o) => o.t);
      return { n: cores.length, span: cores.length ? (Math.max(...cores) - Math.min(...cores)) / vb.width : 0, outside };
    });
    ok('NE9', f && f.n === 6 && f.span >= 0.6, `DH-N-101: ${f && f.n} cores drawn spanning ${f && Math.round(f.span * 100)} % of the sheet (want >= 60 %)`);
    ok('NE9', f && f.outside.length === 0, `DH-N-101: text outside the sheet: ${f && f.outside.slice(0, 4).join(' | ')}`);
    /* NE11 fire filters */
    await tab(pg, 'fire');
    const fr = await pg.evaluate(() => { const tb = document.querySelector('#fp-points .rz-ops-toolbar'); if (!tb) return null; const cs = [...tb.querySelectorAll('select, input, button')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); return { n: cs.length, top: Math.max(...cs.map((r) => r.top)), bot: Math.min(...cs.map((r) => r.bottom)) }; });
    ok('NE11', fr && fr.n === 8 && fr.top < fr.bot, `fire filters: ${fr && fr.n} controls, ${fr && fr.top < fr.bot ? 'one row' : 'more than one row'}`);
    /* NE6 */
    await tab(pg, 'over');
    const bud = await pg.evaluate(() => { const g = document.querySelector('[aria-labelledby="hallBudgetTitle"] .gr'); if (!g) return null; const gr = g.getBoundingClientRect(); const right = Math.max(...[...g.children].map((c) => c.getBoundingClientRect().right)); return Math.round(gr.right - right); });
    ok('NE6', bud != null && bud <= 12, `budget row leaves ${bud} px empty at the right`);
  }
  ok('NE7', pg.errors.length === 0, `${W}x${H}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}

/* NE4: the dashboard fills the viewport */
for (const [W, H] of [[1440, 900], [1920, 1080], [1280, 800]]) {
  const pg = await open(W, H);
  await tab(pg, 'dash'); await wait(2500);
  const d = await pg.evaluate(() => {
    const m = document.getElementById('main-content'); const mr = m.getBoundingClientRect();
    const bottom = mr.top + m.clientHeight - parseFloat(getComputedStyle(m).paddingBottom);
    const legal = [...m.children].filter((c) => c.getClientRects().length).pop();
    const img = document.querySelector('.ai-dashboard-image').getBoundingClientRect();
    const rail = document.querySelector('.ai-dashboard-rail'); const last = [...rail.children].filter((c) => c.getClientRects().length).pop();
    const outside = [...document.querySelectorAll('#dcCallouts > *')].filter((c) => c.getClientRects().length).filter((c) => { const r = c.getBoundingClientRect(); return r.left < img.left - 1 || r.right > img.right + 1 || r.top < img.top - 1 || r.bottom > img.bottom + 1; }).length;
    return { band: Math.round(bottom - legal.getBoundingClientRect().bottom), scroll: m.scrollHeight - m.clientHeight, rail: Math.round(img.bottom - last.getBoundingClientRect().bottom), outside, callouts: document.querySelectorAll('#dcCallouts > *').length };
  });
  ok('NE4', d.band <= 12 && d.scroll <= 2, `${W}x${H}: ${d.band} px empty band under the dashboard (scroll overflow ${d.scroll})`);
  ok('NE4', d.rail <= 12, `${W}x${H}: right rail ends ${d.rail} px above the picture's bottom`);
  ok('NE4', d.outside === 0, `${W}x${H}: ${d.outside} of ${d.callouts} callouts outside the picture`);
  console.log(`  · NE4 ${W}x${H}: band ${d.band} px, rail gap ${d.rail} px, callouts ${d.callouts}`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/ne-dash-${W}.png` });
  ok('NE7', pg.errors.length === 0, `dash ${W}x${H}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}

/* NE10: the alarm filter buttons fill the last filter row */
for (const [W, H, want] of [[1440, 900, 'same'], [1280, 800, 'same'], [1024, 800, 'below'], [390, 844, 'below']]) {
  const pg = await open(W, H);
  await tab(pg, 'alarms');
  const a = await pg.evaluate(() => { const act = document.querySelector('#alarmFilterForm .rz-ops-actions'); const txt = document.getElementById('alarmText'); if (!act || !txt) return null; return { act: Math.round(act.getBoundingClientRect().top), txt: Math.round(txt.closest('.rz-ops-field').getBoundingClientRect().top) }; });
  const same = a && Math.abs(a.act - a.txt) <= 2;
  ok('NE10', a && (want === 'same' ? same : a.act > a.txt + 2), `${W}x${H}: buttons at ${a && a.act}, Search field at ${a && a.txt} (want ${want})`);
  ok('NE7', pg.errors.length === 0, `alarms ${W}x${H}: page errors: ${pg.errors.slice(0, 2).join(' | ')}`);
  await pg.close();
}

await browser.close(); srv.close();
if (fails.length) { console.log(`FAIL DC AI no empty area — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log(`PASS DC AI no empty area — ${checks} checks`);
