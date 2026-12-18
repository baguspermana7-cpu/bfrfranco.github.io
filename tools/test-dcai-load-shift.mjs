#!/usr/bin/env node
/* The DC AI page does not move under a visitor while it loads (PRD-DCAI-HALL-DEPTH Amendment 23).
 *
 *   node tools/test-dcai-load-shift.mjs [--json]
 *
 * Measured 2026-12-18 on v3.135.1 (signed out, 4x CPU): CLS 0.218 at 390 px and 0.056 at 1440 px. Two causes:
 * the tool row was built by hmi-v2.js at the end of the 1.4 MB document, so the legacy two-row header painted
 * first and then collapsed by 47 px, moving the whole public brief; and the brief's eight figure cells were filled
 * at DOMContentLoaded, so the text under them dropped by 183-245 px.
 *
 * LS1  held parse: the server sends the document up to the end of the brief's links and holds the rest. While it
 *      waits (what a visitor sees while the page still loads), the header already carries the tool row
 *      (data-dh2, .dh2-toolrow, the legacy rows hidden) and the brief grid holds its 8 cells.
 * LS2  after the rest arrives and the page settles, the header height and the brief's later text sit where they
 *      were during the hold (within 1 px).
 * LS3  real load at 4x CPU, signed out: summed layout shift (no input) < 0.05 at 390 x 844 and 1440 x 900
 *      (Core Web Vitals "good" is 0.1).
 * LS4  the tool row holds, in order, the telemetry banner slot, the spacer, the Ask slot, Replay and the Docs menu;
 *      the Docs menu holds the basis-of-design and FAQ triggers; 0 page errors on every path.
 * Exit 0 pass, 1 fail.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer';

const ROOT = process.cwd();
const PAGE = 'datahallAI.html';
const JSON_OUT = process.argv.includes('--json');
const HOLD_MARK = '<p class="rz-brief-eyebrow" style="margin-top:1rem">Why the cockpit itself is gated';
const MIME = Object.freeze({ '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' });

let release = null;
const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice(1));
    const full = resolve(ROOT, path);
    if (full !== ROOT && !full.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    let body;
    try { body = await readFile(full); } catch { res.writeHead(404).end(); return; }
    const held = new URL(req.url, 'http://localhost').searchParams.has('hold');
    if (path === PAGE && held) {
        const html = body.toString('utf8');
        const at = html.indexOf(HOLD_MARK);
        if (at < 0) { res.writeHead(500).end('hold mark missing'); return; }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        /* the parser waits for more bytes and paints what it has; padding past Chrome's first-chunk sniff threshold */
        res.write(html.slice(0, at) + '\n<!--' + ' '.repeat(2048) + '-->\n');
        await new Promise((a) => { release = a; });
        res.end(html.slice(at));
        return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream' }).end(body);
});
await new Promise((a) => server.listen(0, '127.0.0.1', a));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const failures = [];
const results = [];
const note = (ok, law, msg) => { results.push({ law, ok, msg }); if (!ok) failures.push(`${law} ${msg}`); };
const sleep = (ms) => new Promise((a) => setTimeout(a, ms));
const VIEWS = [{ w: 390, h: 844 }, { w: 1440, h: 900 }];

async function tabAt({ w, h }) {
    const tab = await browser.newPage();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
    await tab.setViewport({ width: w, height: h, isMobile: w < 800, hasTouch: w < 800, deviceScaleFactor: 1 });
    await tab.evaluateOnNewDocument(() => {
        try { localStorage.setItem('rz_cookie_consent', 'declined'); } catch (e) { /* opaque origin */ }
        window.__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; })
            .observe({ type: 'layout-shift', buffered: true });
    });
    return { tab, errors };
}

const shape = () => {
    const hdr = document.querySelector('header.hdr');
    const grid = document.getElementById('rzBriefGrid');
    const links = document.querySelector('.rz-brief-links');
    const legacy = hdr ? [...hdr.querySelectorAll(':scope > .hdr-main, :scope > .hdr-r')] : [];
    return {
        dh2: !!(hdr && hdr.getAttribute('data-dh2')),
        row: !!(hdr && hdr.querySelector(':scope > .dh2-toolrow')),
        legacyHidden: legacy.length > 0 && legacy.every((n) => n.hidden || getComputedStyle(n).display === 'none'),
        hdrH: hdr ? Math.round(hdr.getBoundingClientRect().height) : -1,
        cells: grid ? grid.querySelectorAll('.rz-brief-fig').length : -1,
        linksY: links ? Math.round(links.getBoundingClientRect().top + window.scrollY) : -1,
    };
};

for (const v of VIEWS) {
    const tag = `${v.w}px`;
    /* LS1 + LS2: held parse */
    {
        const { tab, errors } = await tabAt(v);
        release = null;
        const nav = tab.goto(`${base}/${PAGE}?hold=1`, { waitUntil: 'load', timeout: 180000 });
        let held = null;
        for (let i = 0; i < 120 && !held; i++) {
            await sleep(250);
            if (!release) continue;
            try {
                const s = await tab.evaluate(shape);
                if (s.linksY > 0) { await sleep(500); held = await tab.evaluate(shape); }
            } catch { /* context not ready yet */ }
        }
        note(!!held, 'LS1', `${tag} the held document painted the brief (${held ? 'yes' : 'no'})`);
        if (held) {
            note(held.dh2 && held.row && held.legacyHidden, 'LS1', `${tag} while the rest loads the header carries the tool row (data-dh2 ${held.dh2}, row ${held.row}, legacy rows hidden ${held.legacyHidden})`);
            note(held.cells === 8, 'LS1', `${tag} while the rest loads the brief grid holds 8 cells (has ${held.cells})`);
        }
        if (release) release();
        await nav;
        await sleep(3000);
        const after = await tab.evaluate(shape);
        if (held) {
            note(Math.abs(after.hdrH - held.hdrH) <= 1, 'LS2', `${tag} header height held ${held.hdrH} px, loaded ${after.hdrH} px`);
            note(Math.abs(after.linksY - held.linksY) <= 1, 'LS2', `${tag} brief links at y ${held.linksY} px held, ${after.linksY} px loaded`);
        }
        note(errors.length === 0, 'LS4', `${tag} held load: ${errors.length} page errors ${errors.slice(0, 2).join(' | ')}`);
        await tab.close();
    }
    /* LS3 + LS4: real load at 4x CPU */
    {
        const { tab, errors } = await tabAt(v);
        const cdp = await tab.createCDPSession();
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await tab.goto(`${base}/${PAGE}`, { waitUntil: 'load', timeout: 180000 });
        await sleep(5000);
        const cls = await tab.evaluate(() => window.__cls);
        note(cls < 0.05, 'LS3', `${tag} CLS ${cls.toFixed(3)} (limit < 0.05)`);
        const row = await tab.evaluate(() => {
            const r = document.querySelector('header.hdr > .dh2-toolrow');
            if (!r) return null;
            const kids = [...r.children].map((n) => (n.matches('[data-rz-telemetry-banner-slot]') ? 'banner'
                : n.classList.contains('dh2-sp') ? 'sp' : n.matches('[data-rz-ask-slot]') ? 'ask'
                : n.id === 'rzReplayTrig' ? 'replay' : n.matches('details.dh2-docs') ? 'docs' : n.tagName));
            const menu = [...r.querySelectorAll('details.dh2-docs .dh2-menu > *')].map((n) => n.id);
            return { kids: kids.join(','), menu: menu.join(',') };
        });
        note(!!row && row.kids === 'banner,sp,ask,replay,docs', 'LS4', `${tag} tool row order ${row ? row.kids : 'missing'}`);
        note(!!row && row.menu === 'bodTrig,faqTrig', 'LS4', `${tag} Docs menu ${row ? row.menu : 'missing'}`);
        note(errors.length === 0, 'LS4', `${tag} load: ${errors.length} page errors ${errors.slice(0, 2).join(' | ')}`);
        await tab.close();
    }
}

await browser.close();
server.close();
if (JSON_OUT) console.log(JSON.stringify({ failures, results }, null, 2));
else {
    for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.law} ${r.msg}`);
    console.log(failures.length ? `test-dcai-load-shift: FAIL ${failures.length} of ${results.length}` : `test-dcai-load-shift: PASS (LS1-LS4) ${results.length} checks`);
}
process.exit(failures.length ? 1 : 0);
