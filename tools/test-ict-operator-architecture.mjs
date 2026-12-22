import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../ict.html', import.meta.url), 'utf8');
const manual = await readFile(new URL('../manual/ict.html', import.meta.url), 'utf8');

function includes(token, message) {
  assert.ok(html.includes(token), message);
}

assert.equal(
  html.includes('GBPS_PER_KW'),
  false,
  'network capacity must not be inferred from an IT-kW multiplier',
);
includes('var NETWORK_CAPACITY_BASIS', 'ICT must define an explicit authored network capacity basis');
for (const token of ['installedGbps', 'usableGbps', 'survivableGbps']) {
  includes(token, `ICT capacity basis is missing ${token}`);
}
includes('class="ict-arch"', 'ICT must expose an operator topology workspace (the layered architecture canvas)');
includes("archGlyph(nd", 'ICT architecture nodes must carry a network symbol, not a bare dot');
for (const layer of ['External / DCI', 'Edge / Core', 'Fabric / Access', 'Racks / Services']) {
  includes(layer, `ICT topology is missing the ${layer} layer`);
}
includes('N+1 survivable', 'ICT must label degraded survivable capacity explicitly');
includes('traffic scenario independent of IT power', 'ICT must disclose traffic and power as independent bases');
includes('js/conv-design-basis.js', 'ICT must load the governed four-hall study instead of duplicating it');
includes('var STUDY_ACCESS_GROUPS', 'ICT must derive study access groups from the governed rack basis');
includes('max 12 racks/group · physical switch topology pending', 'study grouping must expose its assumption and open design dependency');
includes("' rack positions · '", 'the Bases line must show installed rack positions and IT per position (E-L1)');
assert.equal(html.includes('rack-equivalents'), false, 'a rack-equivalent count (3,750 at 8 kW) exceeds the 2,000 positions and must not be shown (E-L1)');
assert.equal(html.includes('active racks @ 8 kW/rack'), false, 'ICT must not relabel rack-equivalent power as installed racks');
assert.equal(manual.includes('IT_kW × 0.00768'), false, 'manual must not restore a power-to-bandwidth heuristic');
assert.match(manual, /42 logical access groups per hall/);
assert.match(manual, /not a Tier certification result/);
assert.match(manual, /15\.0 kW of IT per position/);
assert.equal(/20 switches/.test(manual), false, 'manual must not restore the typed 20 access switches (E-H7)');

for (const id of [
  'alarm-filter-toggle', 'alarm-filter-panel', 'alarm-filter-from', 'alarm-filter-to',
  'alarm-filter-severity', 'alarm-filter-segment', 'alarm-filter-state',
  'alarm-filter-search', 'alarm-filter-apply', 'alarm-filter-reset', 'alarm-result-count',
]) {
  includes(`id="${id}"`, `ICT alarm query affordance is missing #${id}`);
}
includes('function applyAlarmFilters()', 'ICT alarm filter controls must drive deterministic filtering');
assert.doesNotMatch(
  html,
  /@media \(max-width: 1200px\)\s*\{\s*\.inspector\s*\{\s*display:\s*none/,
  'tablet hierarchy must not discard the inspector and alarm workspace',
);

console.log('PASS ICT operator architecture, authored capacity, alarm-query, and responsive contracts');
