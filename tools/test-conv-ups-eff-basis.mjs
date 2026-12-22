#!/usr/bin/env node
/**
 * E-L3: the UPS efficiency is one value at every load, and the page says so.
 *
 *   UE1 the Tech Spec row prints the efficiency with "one value at every load", the per-system load from
 *       snapshot.electrical.ups_load_pct_normal, and "no part-load curve"; the old label "UPS efficiency (assumed)" is gone
 *   UE2 the registry row electrical.ups_efficiency still says no vendor curve has been supplied
 *   UE3 the engine publishes ups_load_pct_normal (the load the flat value is applied at)
 *
 * Run: node tools/test-conv-ups-eff-basis.mjs
 */
import { readFileSync } from 'node:fs';
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const page = readFileSync('dc-conventional.html', 'utf8');
const row = (page.match(/\['UPS efficiency[^\n]*?\],/) || [''])[0];
ok(/one value at every load/.test(row), 'UE1 the Tech Spec UPS efficiency row does not say it is one value at every load');
ok(/s\.electrical\.ups_load_pct_normal/.test(row), 'UE1 the row does not print the engine per-system UPS load');
ok(/no part-load curve/.test(row), 'UE1 the row does not say no part-load curve is supplied');
ok(!/UPS efficiency \(assumed\)/.test(page), 'UE1 the old label "UPS efficiency (assumed)" is still on the page');
const reg = JSON.parse(readFileSync('data/conv-parameters.curated.json', 'utf8'));
const list = Array.isArray(reg) ? reg : (reg.parameters || Object.values(reg));
const r = list.find((p) => (p.id || p.key) === 'electrical.ups_efficiency');
ok(r && /No vendor curve/i.test(JSON.stringify(r)), 'UE2 registry electrical.ups_efficiency no longer says no vendor curve was supplied');
ok(/ups_load_pct_normal\s*:/.test(readFileSync('js/conv-engine.js', 'utf8')), 'UE3 the engine no longer publishes ups_load_pct_normal');
if (fails.length) { console.log(`FAIL conv ups efficiency basis — ${fails.length} finding(s)`); fails.forEach((f) => console.log('  ' + f)); process.exit(1); }
console.log('PASS conv ups efficiency basis — UE1-UE3: one flat value, stated as flat, with the load it is applied at');
