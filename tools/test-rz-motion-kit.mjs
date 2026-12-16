#!/usr/bin/env node
/**
 * test-rz-motion-kit.mjs — js/rz-motion-kit.js on motion-lab.html (owner 2026-12-17, MOTION_STANDARD §Motion kit).
 * Every law reads a COMPUTED value from a real browser after real input, never a class name.
 *  K0 Node: the spring presets come from (duration, bounce); the progress bar never overshoots; the segmented
 *     leading edge settles before the trailing edge
 *  K1 toggle: click moves the knob to the far end; mid-travel it is stretched (scaleX > 1.04); keyboard = instant
 *  K2 hold: released at 40 % it drains to empty within 400 ms and does NOT confirm; held 1.5 s it confirms
 *  K3 magnetic: a mouse near the button leans it 0 < d <= 6 px; away → back to 0; touch device → never moves
 *  K4 segmented: moving right, after 60 ms the right (leading) edge has travelled further than the left one
 *  K5 skeleton: reveal → every real part ends at its own box, skeleton hidden
 *  K6 progress: bar scale follows the value and ends at 1 on done; label hidden while busy
 *  K7 menu: transform-origin = the click point (±1 px); Escape closes and returns focus; keyboard open = no transition
 *  K8 search: clip opens to the full field and focus is in the input; Escape closes and clears
 *  K9 slider: a fast drag tilts the thumb (|deg| > 3); at rest the tilt returns to 0; arrow key changes the value, no tilt
 *  K10 heart: level rises to full; the wave amplitude decays to 0 and the rAF loop stops (activeCount 0)
 *  K11 budget: the kit's per-frame work stays under 4 ms; no idle animation frames after everything rests
 *  K12 reduced motion: toggle never stretches, slider never tilts, heart never sloshes, menu instant
 *  K13 static: no `transition: all`, no scale(0), no ease-in, only transform/opacity/clip-path/colour/radius transitions
 *  K14 0 page errors; 390 px: no sideways scroll
 * Run: node tools/test-rz-motion-kit.mjs     (RZ_MK_FILE=<path> checks K13 on another copy, for a planted defect)
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'x.js'));
const fails = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) fails.push(m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* K0 — Node */
const kit = require(join(ROOT, 'js/rz-motion-kit.js'));
for (const [n, c] of Object.entries(kit.SPRING)) ok(c.k > 0 && c.c > 0 && c.c < 2 * Math.sqrt(c.k) * 1.0001, `K0 ${n}: damping ratio must be <= 1 (got k ${c.k} c ${c.c})`);
ok(Math.max(...kit.simulate(kit.SPRING.bar, 0, 1, 2)) <= 1.0001, 'K0 progress spring overshoots 1');
const settle = (c) => { const q = kit.simulate(c, 0, 1, 3); return q.findIndex((v, j) => q.slice(j).every((x) => Math.abs(x - 1) < 0.01)); };
ok(settle(kit.SPRING.lead) < settle(kit.SPRING.trail), 'K0 leading edge does not settle before the trailing edge');

/* K13 — static */
const src = readFileSync(process.env.RZ_MK_FILE || join(ROOT, 'js/rz-motion-kit.js'), 'utf8');
ok(!/transition\s*:\s*all/i.test(src), 'K13 transition: all');
ok(!/scale\(0\)/.test(src), 'K13 scale(0) entrance');
ok(!/ease-in[^-]|ease-in'|ease-in"/.test(src.replace(/ease-in-out/g, '')), 'K13 ease-in on UI');
for (const m of src.matchAll(/transition(?:-property)?\s*:\s*([^;}'"]+)/g)) {
  const parts = []; let depth = 0, cur = '';
  for (const ch of m[1]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  for (const part of parts) {
    const prop = part.trim().split(/\s+/)[0];
    if (!prop || prop === 'none' || /^var\(|^\d/.test(prop)) continue;
    ok(['transform', 'opacity', 'clip-path', 'color', 'background-color', 'border-color', 'border-radius', 'visibility'].includes(prop), `K13 transition on ${prop}`);
  }
}

/* browser */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = createServer((req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!p.startsWith(ROOT) || !existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const BASE = `http://127.0.0.1:${srv.address().port}`;
const puppeteer = require('puppeteer');
/* headless Chrome reports hover:none / pointer:coarse unless told otherwise (memory feedback_headless_hover_none) */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'] });
const touchBrowser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function open(W, { reduced = false, touch = false } = {}) {
  const p = await (touch ? touchBrowser : browser).newPage(); p.errs = [];
  await p.setViewport({ width: W, height: W < 500 ? 844 : 900, isMobile: touch, hasTouch: touch });
  if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.setRequestInterception(true);
  p.on('request', (r) => (r.url().startsWith(BASE) ? r.continue() : r.abort()));
  await p.goto(BASE + '/motion-lab.html', { waitUntil: 'load' });
  await p.waitForFunction(() => window.RZMotionKit && document.getElementById('rz-motion-kit-css'));
  return p;
}
const center = async (p, sel) => {
  await p.$eval(sel, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(30);
  const b = await (await p.$(sel)).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
};
const mat = (p, sel) => p.$eval(sel, (e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return { tx: m.m41, ty: m.m42, a: m.a, d: m.d, deg: Math.atan2(m.b, m.a) * 180 / Math.PI }; });
const restAll = (p) => p.waitForFunction(() => RZMotionKit.activeCount() === 0, { timeout: 4000 }).then(() => true, () => false);

for (const W of [1440, 390]) {
  const p = await open(W);
  const tag = `@${W}`;
  /* K1 */
  const t = await center(p, '#t1');
  await p.mouse.click(t.x, t.y); await wait(90);
  const mid = await mat(p, '#t1 .rzm-knob');
  ok(mid.a > 1.04, `K1${tag} knob not stretched mid-travel (scaleX ${mid.a.toFixed(3)})`);
  await restAll(p);
  const end = await mat(p, '#t1 .rzm-knob');
  const travel = await p.$eval('#t1', (e) => e.clientWidth - e.querySelector('.rzm-knob').offsetWidth - 6);
  ok(Math.abs(end.tx - travel) < 0.5 && Math.abs(end.a - 1) < 0.01, `K1${tag} knob rest ${end.tx.toFixed(1)} vs ${travel}, scale ${end.a}`);
  ok(await p.$eval('#t1', (e) => e.getAttribute('aria-checked')) === 'true', `K1${tag} aria-checked`);
  await p.focus('#t1'); await p.keyboard.press('Space');
  const kb = await mat(p, '#t1 .rzm-knob');
  ok(Math.abs(kb.tx) < 0.5 && await p.evaluate(() => RZMotionKit.activeCount()) === 0, `K1${tag} keyboard toggle not instant`);

  /* K2 */
  const h = await center(p, '#h1');
  await p.mouse.move(h.x, h.y); await p.mouse.down(); await wait(600); await p.mouse.up();
  await wait(400);
  const drained = await p.$eval('#h1 .rzm-hold-fill', (e) => getComputedStyle(e).clipPath);
  ok(/inset\(0(px)? 100%/.test(drained), `K2${tag} not drained after release: ${drained}`);
  ok(!(await p.$eval('#h1', (e) => e.hasAttribute('data-confirmed'))), `K2${tag} confirmed on an early release`);
  await p.mouse.down(); await wait(1650);
  ok(await p.$eval('#h1', (e) => e.hasAttribute('data-confirmed')), `K2${tag} did not confirm after 1.5 s`);
  await p.mouse.up();

  /* K4 */
  await p.$eval('#s1 [data-value=day]', (e) => e.click());
  await restAll(p);
  const before = await p.$eval('#s1 .rzm-seg-ind', (e) => getComputedStyle(e).clipPath);
  const sb = await center(p, '#s1 [data-value=month]');
  await p.mouse.click(sb.x, sb.y); await wait(60);
  const during = await p.$eval('#s1 .rzm-seg-ind', (e) => getComputedStyle(e).clipPath);
  const nums = (s) => (s.match(/inset\(([^)]*)\)/)[1].split(/\s+/).filter((x) => /px$/.test(x)).map(parseFloat));
  const [r0, l0] = [nums(before)[1], nums(before)[3]], [r1, l1] = [nums(during)[1], nums(during)[3]];
  ok((r0 - r1) > (l1 - l0) + 2, `K4${tag} leading (right) edge moved ${(r0 - r1).toFixed(1)} px, trailing ${(l1 - l0).toFixed(1)} px`);
  await restAll(p);

  /* K5 */
  await p.click('#k1b'); await wait(700);
  const k5 = await p.evaluate(() => [...document.querySelectorAll('#k1 [data-rz-skel-id]')].map((e) => new DOMMatrix(getComputedStyle(e).transform).isIdentity && e.getAnimations().length === 0));
  ok(k5.length === 4 && k5.every(Boolean), `K5${tag} real parts not at rest: ${k5}`);
  ok(await p.$eval('#k1 .rzm-skels', (e) => getComputedStyle(e).visibility) === 'hidden', `K5${tag} skeleton still visible`);

  /* K6 */
  await p.click('#p1'); await wait(700);
  const busy = await p.evaluate(() => ({ s: new DOMMatrix(getComputedStyle(document.querySelector('#p1 .rzm-bar')).transform).a, lab: +getComputedStyle(document.querySelector('#p1 .rzm-label')).opacity, st: document.getElementById('p1').getAttribute('data-state') }));
  ok(busy.st === 'busy' && busy.s > 0.05 && busy.s < 0.6 && busy.lab < 0.05, `K6${tag} busy state ${JSON.stringify(busy)}`);
  await p.waitForFunction(() => document.getElementById('p1').getAttribute('data-state') === 'done', { timeout: 5000 }).catch(() => {});
  await wait(700);
  const doneS = await p.$eval('#p1 .rzm-bar', (e) => new DOMMatrix(getComputedStyle(e).transform).a);
  ok(Math.abs(doneS - 1) < 0.01, `K6${tag} bar at done = ${doneS}`);

  /* K7 */
  const mt = await center(p, '#mt1');
  const cx = mt.b.x + 20, cy = mt.b.y + 10;
  await p.mouse.click(cx, cy); await wait(30);
  const org = await p.evaluate(() => { const m = document.getElementById('menu1'), r = m.getBoundingClientRect(), o = getComputedStyle(m).transformOrigin.split(' ').map(parseFloat); return { ox: r.left + o[0], oy: r.top + o[1], open: m.hasAttribute('data-open'), dur: getComputedStyle(m).transitionDuration }; });
  ok(org.open && Math.abs(org.ox - cx) <= 1.5, `K7${tag} origin x ${org.ox.toFixed(1)} vs click ${cx.toFixed(1)}`);
  ok(Math.abs(org.oy - Math.max(cy, (await p.$eval('#menu1', (e) => e.getBoundingClientRect().top)))) <= 1.5, `K7${tag} origin y ${org.oy.toFixed(1)} vs click ${cy.toFixed(1)} (clamped to the menu)`);
  await wait(250);
  await p.focus('#menu1 [role=menuitem]'); await p.keyboard.press('Escape'); await wait(200);
  ok(await p.$eval('#menu1', (e) => e.hidden) && await p.evaluate(() => document.activeElement.id) === 'mt1', `K7${tag} Escape did not close and return focus`);
  await p.focus('#mt1'); await p.keyboard.press('Enter'); await wait(20);
  const kbm = await p.$eval('#menu1', (e) => ({ d: getComputedStyle(e).transitionDuration, f: document.activeElement.getAttribute('role') }));
  ok(/^0s/.test(kbm.d) && kbm.f === 'menuitem', `K7${tag} keyboard open should be instant with focus in the menu: ${JSON.stringify(kbm)}`);
  await p.keyboard.press('Escape');

  /* K8 */
  const qb = await center(p, '#q1 .rzm-search-btn');
  await p.mouse.click(qb.x, qb.y); await wait(320);
  const q = await p.evaluate(() => ({ clip: getComputedStyle(document.querySelector('#q1 input')).clipPath, f: document.activeElement === document.querySelector('#q1 input') }));
  ok(/inset\(0(px)?( 0(px)?)?( round|\))/.test(q.clip) && q.f, `K8${tag} search not open/focused: ${JSON.stringify(q)}`);
  await p.keyboard.type('crah'); await wait(50);
  ok(await p.$$eval('#q1l li', (l) => l.filter((x) => !x.hidden).length) === 1, `K8${tag} filter`);
  await p.keyboard.press('Escape'); await wait(260);
  ok(!(await p.$eval('#q1', (e) => e.hasAttribute('data-open'))) && await p.$eval('#q1 input', (e) => e.value) === '', `K8${tag} Escape did not clear and close`);

  /* K9 */
  const sl = await center(p, '#sl1');
  await p.mouse.move(sl.b.x + 30, sl.y); await p.mouse.down();
  let maxTilt = 0;
  for (let i = 1; i <= 8; i++) { await p.mouse.move(sl.b.x + 30 + i * (sl.b.width - 60) / 8, sl.y); await wait(16); maxTilt = Math.max(maxTilt, Math.abs((await mat(p, '#sl1 .rzm-thumb')).deg)); }
  await p.mouse.up();
  ok(maxTilt > 3, `K9${tag} thumb did not tilt on a fast drag (max ${maxTilt.toFixed(2)}°)`);
  await restAll(p);
  ok(Math.abs((await mat(p, '#sl1 .rzm-thumb')).deg) < 0.05, `K9${tag} tilt did not return to 0`);
  const v0 = await p.$eval('#sl1', (e) => +e.getAttribute('aria-valuenow'));
  await p.focus('#sl1'); await p.keyboard.press('ArrowLeft');
  ok(await p.$eval('#sl1', (e) => +e.getAttribute('aria-valuenow')) === v0 - 0.5 && Math.abs((await mat(p, '#sl1 .rzm-thumb')).deg) < 0.05, `K9${tag} arrow key`);

  /* K10 + K11 */
  const hz = await center(p, '#hz');
  await p.evaluate(() => { RZMotionKit.stats.maxStepMs = 0; });
  await p.mouse.click(hz.x, hz.y); await wait(150);
  const amp1 = await p.$eval('#hz .rzm-wave', (e) => new DOMMatrix(getComputedStyle(e).transform).d);
  ok(amp1 > 0.2, `K10${tag} no slosh right after the click (amp ${amp1})`);
  ok(await restAll(p), `K10${tag} rAF loop never stopped`);
  const lvl = await p.$eval('#hz .rzm-liquid', (e) => new DOMMatrix(getComputedStyle(e).transform).f);
  const amp2 = await p.$eval('#hz .rzm-wave', (e) => new DOMMatrix(getComputedStyle(e).transform).d);
  ok(Math.abs(lvl) < 0.5 && amp2 < 0.01, `K10${tag} level ${lvl} amp ${amp2} at rest`);
  const stepMs = await p.evaluate(() => RZMotionKit.stats.maxStepMs);
  ok(stepMs < 4, `K11${tag} per-frame kit work ${stepMs.toFixed(2)} ms`);
  const f0 = await p.evaluate(() => RZMotionKit.stats.frames); await wait(500);
  ok(await p.evaluate(() => RZMotionKit.stats.frames) === f0, `K11${tag} frames keep running while idle`);

  /* K3 (mouse, desktop only; touch below) */
  if (W === 1440) {
    const m = await center(p, '#m1');
    await p.mouse.move(m.b.x + m.b.width + 10, m.y); await wait(500);
    const lean = await mat(p, '#m1'); const d = Math.hypot(lean.tx, lean.ty);
    ok(d > 0.5 && d <= 6.01, `K3 lean ${d.toFixed(2)} px`);
    await p.mouse.move(5, 5); await restAll(p);
    const back = await mat(p, '#m1');
    ok(Math.hypot(back.tx, back.ty) < 0.05, 'K3 did not return to 0');
  }
  /* K14 */
  ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `K14${tag} sideways scroll`);
  ok(p.errs.length === 0, `K14${tag} page errors: ${p.errs.join(' | ')}`);
  await p.close();
}

/* K3 touch: a coarse pointer never moves the button */
{
  const p = await open(390, { touch: true });
  ok(await p.evaluate(() => !matchMedia('(hover: hover) and (pointer: fine)').matches), 'K3 touch page reports a fine pointer: the check would prove nothing');
  const m = await center(p, '#m1');
  await p.touchscreen.tap(m.x + 20, m.y); await wait(300);
  const t = await mat(p, '#m1');
  ok(Math.hypot(t.tx, t.ty) < 0.01, 'K3 touch moved the magnetic button');
  await p.close();
}

/* K12 reduced motion */
{
  const p = await open(1440, { reduced: true });
  const t = await center(p, '#t1'); await p.mouse.click(t.x, t.y); await wait(16);
  const k = await mat(p, '#t1 .rzm-knob');
  ok(Math.abs(k.a - 1) < 0.001, 'K12 toggle stretched with reduced motion');
  const sl = await center(p, '#sl1'); await p.mouse.move(sl.b.x + 20, sl.y); await p.mouse.down();
  let tilt = 0; for (let i = 1; i <= 6; i++) { await p.mouse.move(sl.b.x + 20 + i * 60, sl.y); await wait(16); tilt = Math.max(tilt, Math.abs((await mat(p, '#sl1 .rzm-thumb')).deg)); }
  await p.mouse.up();
  ok(tilt < 0.05, `K12 slider tilted with reduced motion (${tilt.toFixed(2)}°)`);
  const hz = await center(p, '#hz'); await p.mouse.click(hz.x, hz.y); await wait(60);
  ok(!(await p.$eval('#hz', (e) => e.hasAttribute('data-sloshing'))) && await p.$eval('#hz .rzm-wave', (e) => new DOMMatrix(getComputedStyle(e).transform).d) < 0.01, 'K12 heart sloshed with reduced motion');
  const mt = await center(p, '#mt1'); await p.mouse.click(mt.x, mt.y); await wait(10);
  ok(/^0s/.test(await p.$eval('#menu1', (e) => getComputedStyle(e).transitionDuration)) || await p.$eval('#menu1', (e) => getComputedStyle(e).transitionProperty) === 'opacity', 'K12 menu scales with reduced motion');
  ok(p.errs.length === 0, `K14 reduced: page errors ${p.errs.join(' | ')}`);
  await p.close();
}

await browser.close(); await touchBrowser.close(); srv.close();
if (fails.length) { console.log(`FAIL test-rz-motion-kit — ${fails.length} of ${checks} checks`); fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log(`PASS test-rz-motion-kit — ${checks} checks: ten transitions by real input at 1440 and 390, springs at rest stop the loop, reduced motion, touch, static rules`);
