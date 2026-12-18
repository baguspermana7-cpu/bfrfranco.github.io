#!/usr/bin/env node
/* The public PRD and Manual links of a locked cockpit cover nothing a visitor can see (PRD-DCAI-HALL-DEPTH
 * Amendment 24, ledger DCAI-L38).
 *
 *   node tools/test-public-links-clear.mjs [--json]
 *
 * auth.js lifts PRD and Manual into a fixed layer above the sign-in gate, so a locked visitor can still open them.
 * When their slots sit in a closed More menu (bar width <= 1100 px) the links are parked in a row "just under the
 * bar". On datahallAI.html the tool row (Ask, Replay, Docs) is that row: measured 2026-12-18 on v3.135.2 the parked
 * PRD painted over Replay and Manual over Docs at 390, 800 and 1100 px.
 *
 * PL1  locked, at 390 / 800 / 1100 / 1440: no part of a lifted link lies over a control (button, link, summary, Ask
 *      slot) that is painted at that point when the link layer is set aside. Translucent dim layers are seen
 *      through; an opaque layer (the Conventional restricted overlay) hides what is under it.
 * PL2  locked: each link is inside the viewport, at least 44 x 44 px, the topmost element at its centre, and clear
 *      of the other link and of the sign-in dialog.
 * PL3  unlocked: the links leave the fixed layer (they return to the bar or its More menu).
 * PL4  0 page errors.
 * Exit 0 pass, 1 fail.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer';

const ROOT = process.cwd();
const PAGES = ['datahallAI.html', 'dc-conventional.html'];
const WIDTHS = [[390, 844], [800, 900], [1100, 900], [1440, 900]];
const JSON_OUT = process.argv.includes('--json');
const MIME = Object.freeze({ '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' });

const server = createServer(async (req, res) => {
    const full = resolve(ROOT, decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice(1)));
    if (full !== ROOT && !full.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream' }).end(await readFile(full)); }
    catch { res.writeHead(404).end(); }
});
await new Promise((a) => server.listen(0, '127.0.0.1', a));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const failures = [];
const results = [];
const note = (ok, law, msg) => { results.push({ law, ok, msg }); if (!ok) failures.push(`${law} ${msg}`); };
const sleep = (ms) => new Promise((a) => setTimeout(a, ms));

/* runs in the page: what each lifted link covers, and whether it can be reached */
const measure = () => {
    const CONTROL = 'button, a[href], summary, [role="button"], [role="menuitem"], [data-rz-ask-slot], input, select';
    const layer = document.querySelector('.rz-public-contract-layer');
    const links = [...document.querySelectorAll('a.rz-public-contract-link')];
    const lifted = links.filter((a) => layer && layer.contains(a));
    const alpha = (n) => { const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g); return !m ? 0 : m.length < 4 ? 1 : +m[3]; };
    const name = (n) => (n.id ? '#' + n.id : n.tagName.toLowerCase()) + ':' + (n.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 14);
    const covered = [];
    const prevVis = layer ? layer.style.visibility : '';
    if (layer) layer.style.visibility = 'hidden';
    /* the gate makes the header inert, and inert nodes drop out of hit-testing: lift it for the measurement only */
    const inert = [...document.querySelectorAll('[inert]')];
    inert.forEach((n) => n.removeAttribute('inert'));
    for (const a of lifted) {
        const r = a.getBoundingClientRect();
        const seen = new Set();
        for (let fx = 0.1; fx < 1; fx += 0.2) for (let fy = 0.2; fy < 1; fy += 0.3) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy;
            for (const n of document.elementsFromPoint(x, y)) {
                if (a.contains(n)) continue;
                const c = n.closest(CONTROL);
                if (c && c.getBoundingClientRect().width > 0) { if (!seen.has(c)) { seen.add(c); covered.push(`${a.textContent.trim()} over ${name(c)}`); } break; }
                if (alpha(n) >= 0.95) break;   /* an opaque surface hides whatever lies under it */
            }
        }
    }
    inert.forEach((n) => n.setAttribute('inert', ''));
    if (layer) layer.style.visibility = prevVis;
    const dialog = document.querySelector('#rzModalOverlay.show > *');
    const dr = dialog ? dialog.getBoundingClientRect() : null;
    const box = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    const overlap = (p, q) => p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 1 && p.bottom > q.top + 1;
    const reach = lifted.map((a) => {
        const r = a.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { t: a.textContent.trim(), box: box(r), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
            big: r.width >= 43.5 && r.height >= 43.5, top: !!top && a.contains(top), onDialog: !!dr && overlap(r, dr) };
    });
    const pair = lifted.length === 2 && overlap(lifted[0].getBoundingClientRect(), lifted[1].getBoundingClientRect());
    return { locked: document.body.classList.contains('locked'), total: links.length, lifted: lifted.length, covered, reach, pair };
};

for (const page of PAGES) for (const [w, h] of WIDTHS) {
    const tag = `${page} ${w}px`;
    const tab = await browser.newPage();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
    await tab.setViewport({ width: w, height: h, isMobile: w < 800, hasTouch: w < 800, deviceScaleFactor: 1 });
    await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* opaque origin */ } });
    await tab.goto(`${base}/${page}`, { waitUntil: 'load', timeout: 180000 });
    await sleep(3500);
    const m = await tab.evaluate(measure);
    note(m.locked && m.lifted === 2, 'PL1', `${tag} locked page lifts both links (locked ${m.locked}, lifted ${m.lifted} of ${m.total})`);
    note(m.covered.length === 0, 'PL1', `${tag} lifted links cover no visible control${m.covered.length ? ': ' + m.covered.join(', ') : ''}`);
    for (const r of m.reach) note(r.inView && r.big && r.top && !r.onDialog, 'PL2', `${tag} ${r.t} at ${r.box.join(',')} in view ${r.inView}, >= 44 px ${r.big}, topmost ${r.top}, clear of the dialog ${!r.onDialog}`);
    note(!m.pair, 'PL2', `${tag} PRD and Manual do not overlap each other`);
    await tab.evaluate(() => document.body.classList.remove('locked'));
    await sleep(800);
    const open = await tab.evaluate(() => [...document.querySelectorAll('a.rz-public-contract-link')].filter((a) => a.closest('.rz-public-contract-layer')).length);
    note(open === 0, 'PL3', `${tag} unlocked: ${open} links left in the fixed layer`);
    note(errors.length === 0, 'PL4', `${tag} ${errors.length} page errors ${errors.slice(0, 2).join(' | ')}`);
    await tab.close();
}

await browser.close();
server.close();
if (JSON_OUT) console.log(JSON.stringify({ failures, results }, null, 2));
else {
    for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.law} ${r.msg}`);
    console.log(failures.length ? `test-public-links-clear: FAIL ${failures.length} of ${results.length}` : `test-public-links-clear: PASS (PL1-PL4) ${results.length} checks`);
}
process.exit(failures.length ? 1 : 0);
