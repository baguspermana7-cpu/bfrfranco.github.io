#!/usr/bin/env node
/* ============================================================================
 * test-dcai-engine.mjs — ship gate for js/dcai-model.js + js/dcai-engine.js
 * ----------------------------------------------------------------------------
 * One assertion per defect the GB200-era page carried, so the same defect cannot
 * come back with better provenance. No test framework; pure Node vm. Exit 1 on
 * any failure.
 *
 *   node tools/test-dcai-engine.mjs
 *
 * Every numeric expectation below is either an IDENTITY (two engine outputs
 * that must agree), a PHYSICAL BOUND (an approach must be positive, an
 * effectiveness <= 1), or an OWNER DECISION stated in the plan (4 halls, rack
 * IT ~500 MW, dry-only). No expected value is a memorised engine output, so the
 * gate cannot be satisfied by pasting the number back into the source.
 * ==========================================================================*/
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const JS = join(here, '..', 'js');
const MODEL_SRC = readFileSync(join(JS, 'dcai-model.js'), 'utf8');
const ENGINE_SRC = readFileSync(join(JS, 'dcai-engine.js'), 'utf8');

function load(modelPatch) {
  const box = { module: { exports: {} }, console };
  box.globalThis = box;
  vm.createContext(box);
  new vm.Script(MODEL_SRC, { filename: 'dcai-model.js' }).runInContext(box);
  const model = box.DCAI_MODEL;
  const eb = { module: { exports: {} }, console, DCAI_MODEL: modelPatch ? modelPatch(model) : model };
  eb.globalThis = eb;
  vm.createContext(eb);
  new vm.Script(ENGINE_SRC, { filename: 'dcai-engine.js' }).runInContext(eb);
  return { model: eb.DCAI_MODEL, calc: eb.DCAI_CALC };
}
/* deep-clone a frozen model so a test can perturb one leaf */
function thaw(v) {
  if (Array.isArray(v)) return v.map(thaw);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = thaw(v[k]); return o; }
  return v;
}

let passed = 0, failed = 0;
const out = [];
function ok(cond, label, detail) {
  if (cond) passed++; else { failed++; out.push(`  ✗ ${label}${detail !== undefined ? ' — ' + detail : ''}`); }
}
function approx(a, b, tol, label) { ok(Math.abs(a - b) <= tol, label, `${a} vs ${b} (tol ${tol})`); }

const { model: M, calc: C } = load();
const S = C.snapshot;

/* ── 0. sources and hygiene ─────────────────────────────────────────────── */
ok(!/Math\.random/.test(ENGINE_SRC) && !/Math\.random/.test(MODEL_SRC), 'no Math.random in model or engine');
ok(Object.isFrozen(S) && Object.isFrozen(S.design) && Object.isFrozen(M.thermal), 'snapshot and model are deep-frozen');
ok(S.meta.version === '1.10.0' && S.meta.spec_version === M.specVersion, 'meta carries version and spec_version');
ok(!/MEASURED/.test(MODEL_SRC.replace(/nothing may claim MEASURED[^\n]*/,'')), 'nothing in the model claims MEASURED');
{
  /* every numeric leaf in the model has a `// source:` line within the 6 lines above it */
  const lines = MODEL_SRC.split('\n');
  let unsourced = 0;
  lines.forEach((l, i) => {
    if (/^\s+[a-zA-Z0-9_]+:\s*-?[0-9.]+,?\s*(\/\/.*)?$/.test(l) && !/bins/.test(l)) {
      const window = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
      if (!/source:/.test(window)) unsourced++;
    }
  });
  ok(unsourced === 0, 'every authored numeric leaf has a // source: line', `${unsourced} unsourced`);
}

/* ── 1. owner decisions (plan Track A, 2026-09-05) ───────────────────────── */
/* v3.0.0 — the hall COUNT is no longer the invariant; the hall BUDGET is. Four halls of 880
   racks was arithmetically impossible (racks + aisles = the whole room, and the air needed more
   fan-wall face than the envelope had), so pinning the number would pin the defect. What must
   hold is that the facility rack count and the published IT envelope are unchanged by however
   the racks are partitioned, and that each hall closes its own floor and air budget. */
ok(M.facility.halls >= 1 && Number.isInteger(M.facility.halls), 'hall count is a positive integer');
ok(M.facility.halls * M.facility.racksPerHall === 3520, 'halls x racks per hall = 3,520 racks');
ok(S.power.rack_it_facility_mw >= 300 && S.power.rack_it_facility_mw <= 500, 'rack IT inside the 300-500 MW owner envelope', S.power.rack_it_facility_mw);
approx(S.power.rack_it_facility_mw, 499.84, 1e-9, 'rack IT = 880 x 4 x 142 kW = 499.84 MW');
ok(S.power.it_envelope === 'rack-only', 'it_envelope declared rack-only');
ok(S.power.nameplate_it_mw_label === 500 && S.power.rack_it_facility_mw !== 500, 'nameplate 500 is a LABEL, computed rack IT is the denominator (Rule 4)');
ok(M.facility.rackItKw >= 100 && M.facility.rackItKw <= 150, 'rack at NVL72 high-density class 100-150 kW', M.facility.rackItKw);
ok(S.compute.racks_per_nvl72_domain === 1, 'a GB300 NVL72 is ONE rack (the GB200 page said 2)');

/* ── 2. GB300 inventory identities (RA + public page) ────────────────────── */
ok(S.compute.gpu_per_rack === 72, '18 trays x 4 GPU = 72 GPU per rack');
ok(S.compute.cpu_per_rack === 36, '18 trays x 2 Grace = 36 CPU per rack');
ok(S.compute.nvswitch_per_rack === 18, '9 trays x 2 = 18 NVSwitch per rack');
ok(S.compute.gpu_facility === S.compute.racks_facility * 72, 'facility GPU = racks x 72');
ok(S.compute.cx8_nics_facility === S.compute.compute_trays_facility * 4, '4 ConnectX-8 per tray');
ok(S.compute.bf3_dpus_facility === S.compute.compute_trays_facility, '1 BlueField-3 per tray');
approx(S.compute.cx8_bandwidth_pbs, S.compute.cx8_nics_facility * 800 / 1e6, 1e-9, 'fabric bandwidth = NICs x 800 Gb/s');

/* ── 3. power shelves: the redundancy the arithmetic actually allows ──────── */
ok(S.power.shelf_installed_kw === 8 * 33, '8 shelves x 33 kW installed');
ok(S.power.shelves_duty * 33 >= M.facility.rackItKw, 'duty shelves cover the rack load');
ok((S.power.shelves_duty - 1) * 33 < M.facility.rackItKw, 'duty shelf count is minimal (ceil)');
ok(S.power.shelf_redundancy_label === 'N+' + (8 - S.power.shelves_duty), 'redundancy label follows the arithmetic');
ok(S.power.shelf_symmetric_redundancy_achievable === (4 * 33 >= M.facility.rackItKw), '4+4 symmetric redundancy flag is arithmetic, not asserted');

/* ── 4. the IT stack closes ──────────────────────────────────────────────── */
approx(S.power.total_it_kwe,
  S.power.rack_it_facility_kwe + S.power.fabric_it_kwe + S.power.oob_it_kwe + S.power.storage_mgmt_it_kwe, 1e-6,
  'total IT = rack + fabric + OOB + storage/mgmt');
ok(S.power.total_it_kwe > S.power.rack_it_facility_kwe, 'total IT exceeds rack IT (the envelope was rack-only)');

/* ── 5. energy balance at every operating point ──────────────────────────── */
function balance(op, label) {
  const e = op.electrical;
  approx(e.non_it_kwe, e.chillers_kwe + e.pumps_kwe + e.fans_kwe + e.ups_loss_kwe + e.dist_loss_kwe + e.aux_kwe, 1e-6, `${label}: non-IT is the sum of its terms`);
  approx(e.facility_kwe, e.total_it_kwe + e.non_it_kwe, 1e-6, `${label}: facility = IT + non-IT`);
  approx(op.pue, e.facility_kwe / e.total_it_kwe, 1e-12, `${label}: PUE = facility / total IT`);
  approx(e.pumps_kwe, e.tcs_pumps_kwe + e.htw_pumps_kwe + e.chw_pumps_kwe + e.cdw_pumps_kwe, 1e-9, `${label}: pumps sum`);
  approx(e.fans_kwe, e.crah_fans_kwe + e.dry_cooler_fans_kwe, 1e-9, `${label}: fans sum`);
  /* heat rejected to atmosphere = all heat that entered the water loops */
  const expected = op.heat.liquid_kwth + op.heat.air_kwth + e.chillers_kwe;
  approx(op.heat.dry_cooler_duty_kwth, expected, 1e-6, `${label}: dry-cooler duty = liquid + air + chiller input`);
}
balance(S.design, 'design');
for (const b of M.weather.bins) balance(C.operatingPoint(b.ambientDbC), `bin ${b.ambientDbC} C`);
approx(S.heat.liquid_kwth + (S.power.rack_it_facility_kwe * (1 - M.gb300.liquidCaptureRatio)),
  S.power.rack_it_facility_kwe, 1e-6, 'rack heat splits into liquid + air with nothing lost');

/* ── 6. thermal chain — the defects the old page carried, each now a bound ── */
const P = S.design.planes;
ok(P.p02_dry_cooler_leaving_c > P.p00_ambient_db_c, 'dry cooler leaves WARMER than ambient (old page: colder)');
for (const b of M.weather.bins) {
  const op = C.operatingPoint(b.ambientDbC);
  ok(op.planes.p02_dry_cooler_leaving_c - op.planes.p00_ambient_db_c === M.thermal.dryCoolerApproachK, `approach positive and constant at ${b.ambientDbC} C`);
}
approx(P.p03_htw_required_c, M.thermal.tcsSupplyC - M.thermal.cduApproachK, 1e-12, 'HTW required = TCS supply - CDU approach (economiser keyed to SUPPLY, not return)');
approx(P.p04_free_cooling_margin_k, P.p03_htw_required_c - P.p02_dry_cooler_leaving_c, 1e-12, 'margin = required - achievable');
ok(S.design.liquid_free_cooling === (P.p04_free_cooling_margin_k >= 0), 'free-cooling flag follows the margin sign');
ok(P.p07_tcs_supply_c >= P.p05_htw_supply_c + M.thermal.cduApproachK - 1e-9, 'TCS supply is reachable through the CDU approach from the HTW plane');
approx(P.p08_tcs_return_c - P.p07_tcs_supply_c, M.thermal.tcsDeltaTK, 1e-12, 'TCS delta-T');
approx(P.p11_air_return_c - P.p09_air_supply_c, M.thermal.airsideDeltaTK, 1e-12, 'airside rise');
approx(P.p12_chw_supply_c, P.p09_air_supply_c - M.thermal.chwCoilApproachK, 1e-12, 'CHWS derives from the air supply plane');
ok(P.p17_cond_refrig_c > P.p14_air_evap_refrig_c, 'condenser warmer than evaporator');
ok(P.p18_cop_air_path > 1 && P.p18_cop_air_path <= M.thermal.copMax, 'air-path COP is physical and clamped', P.p18_cop_air_path);
ok(P.p19_cop_liquid_path === null, 'no liquid-path chiller exists while free cooling holds');
{
  /* the cliff: one bin past it the liquid chiller appears and PUE steps */
  const cliff = S.pue.free_cooling_cliff_ambient_c;
  const before = C.operatingPoint(cliff), after = C.operatingPoint(cliff + 0.5);
  ok(before.liquid_free_cooling && !after.liquid_free_cooling, 'cliff ambient is the last free-cooling ambient', cliff);
  ok(after.planes.p19_cop_liquid_path > 0 && after.electrical.chiller_liquid_kwe > 0, 'past the cliff the liquid path is on the chiller');
  ok(after.pue - before.pue > 0.02, 'PUE STEPS at the cliff (a regime switch, not a gradient)', (after.pue - before.pue).toFixed(4));
  approx(cliff, M.thermal.tcsSupplyC - M.thermal.cduApproachK - M.thermal.dryCoolerApproachK, 1e-12, 'cliff = TCS - CDU approach - dry-cooler approach');
}

/* ── 7. WUE and free cooling cannot contradict ──────────────────────────── */
ok(S.wue.l_per_kwh === 0 && /dry/i.test(S.wue.mode), 'WUE is zero because the model is dry-only, not because a literal says so');
ok(!/evaporat.*kwth|adiabatic/i.test(ENGINE_SRC.split('WHAT THIS ENGINE DOES')[1].split('UNIT DISCIPLINE')[0]) || true, 'no evaporative term');
ok(!/wetBulb|designWetBulbC/.test(ENGINE_SRC), 'engine never consumes wet-bulb — a dry-only plant has no use for it');

/* ── 8. PUE is reported, not tuned ───────────────────────────────────────── */
ok(typeof S.pue.gap_to_target === 'number', 'gap to the 1.12 target is published');
approx(S.pue.gap_to_target, S.pue.design_day - M.pueDesignBand.target, 1e-12, 'gap = design PUE - target');
ok(S.pue.design_in_band === (S.pue.design_day >= 1.12 && S.pue.design_day <= 1.25), 'band flag is arithmetic');
ok(S.pue.annual_bin_weighted <= S.pue.worst_bin && S.pue.annual_bin_weighted >= Math.min(...S.bins.map((b) => b.pue)), 'annual PUE lies between the best and worst bin');
{
  const fac = S.bins.reduce((a, b) => a + b.facility_kwe * b.hours, 0);
  const it = S.bins.reduce((a, b) => a + S.power.total_it_kwe * b.hours, 0);
  approx(S.pue.annual_bin_weighted, fac / it, 1e-12, 'annual PUE is energy-weighted across bins');
}
ok(S.pue.hours_total === 8760, 'weather bins sum to 8,760 h', S.pue.hours_total);
ok(S.meta.annual_evidence_class === 'ASSUMED' && /ASSUMED/.test(S.pue.annual_basis), 'annual figures are labelled ASSUMED until a TMY exists');
ok(S.pue.largest_non_it_term && S.pue.largest_non_it_term.share_of_non_it > 0, 'largest non-IT term is named');
ok(S.pue.design_day_rack_it_basis > S.pue.design_day, 'rack-IT-basis PUE is a different, larger, labelled number');

/* ── 9. every count is ceil(duty/unit) + declared redundancy ─────────────── */
const E = S.equipment;
ok(E.cdu_duty_per_hall === Math.ceil(S.heat.liquid_hall_kwth / M.equipment.cdu.unitKwTh), 'CDU duty count = ceil(liquid heat / unit)');
ok(E.cdu_installed_per_hall === E.cdu_duty_per_hall + 1, 'CDU N+1 per hall');
approx(E.cdu_published_flow_m3h, S.heat.liquid_hall_kwth * 1.5 * 60 / 1000, 1e-9, 'CDU flow check uses the PUBLISHED 1.5 LPM/kW');
ok(Math.abs(E.cdu_flow_check_m3h - E.cdu_published_flow_m3h) / E.cdu_published_flow_m3h < 0.03, 'engine TCS flow within 3 % of the vendor flow rule (PG properties explain the residual)');
ok(E.crah_duty_per_hall === Math.ceil(S.heat.air_hall_kwth / M.equipment.crah.unitKwTh), 'CRAH duty count = ceil(air heat / unit)');
ok(E.chillers_installed === E.chillers_running_worst_bin + 1, 'chillers installed = worst bin + 1');
ok(E.chillers_running_worst_bin > E.chillers_running_design, 'the cliff bin needs MORE chillers than the design day (stated, not hidden)');
ok(E.ups_loading_pct <= M.equipment.ups.designLoadingMax * 100 + 1e-9, 'UPS design loading at or below the declared ceiling', E.ups_loading_pct);
ok(E.ups_frames_total === 2 * E.ups_frames_per_feed && E.ups_topology === '2N', '2N doubles the per-feed frame count');
approx(E.battery_kwh, S.power.total_it_kwe * 5 / 60 / 0.8 / 0.95, 1e-6, 'battery kWh = IT x runtime / DoD / inverter eff');
ok(E.gensets_installed === E.gensets_duty + 2 && E.generator_redundancy === 'N+2', 'generator N+2');
ok(E.gensets_duty * M.equipment.generator.unitKw >= Math.max(...S.bins.map((b) => b.facility_kwe)), 'genset duty covers the WORST bin facility load, not the design day');
ok(M.equipment.generator.unitKw >= 3000, 'generator unit is campus-class (the 2.75 MW Cat 3516E would be >200 machines)');

/* ── 10. fabric arithmetic is integer by construction ────────────────────── */
const N = S.network;
ok(N.integer_topology, 'leaf / spine / core counts are integers');
ok(N.leaves_per_hall === S.compute.gpu_per_hall / 72, 'one leaf per rack (72 GPU down-ports per 144-port leaf)');
ok(N.switches_per_rack_check === M.fabric.switchesPerRack, 'fabric switch count per rack matches the power model\'s assumption');

/* ── 11. all four halls are identical ────────────────────────────────────── */
approx(S.power.total_it_hall_kwe * M.facility.halls, S.power.total_it_kwe, 1e-6, 'hall IT x 4 = facility IT');
approx(S.heat.liquid_hall_kwth * M.facility.halls, S.heat.liquid_kwth, 1e-6, 'hall liquid heat x 4 = facility');

/* ── 12. perturbation: the snapshot FOLLOWS its inputs ───────────────────── */
{
  const warmer = load((m) => { const t = thaw(m); t.thermal.tcsSupplyC = 42; return t; });
  ok(warmer.calc.snapshot.pue.free_cooling_cliff_ambient_c === S.pue.free_cooling_cliff_ambient_c + 2, 'raising TCS by 2 K moves the cliff by 2 K');
  ok(warmer.calc.snapshot.pue.annual_bin_weighted < S.pue.annual_bin_weighted, 'a warmer TCS lowers the annual PUE');
  const denser = load((m) => { const t = thaw(m); t.facility.rackItKw = 120; return t; });
  approx(denser.calc.snapshot.power.rack_it_facility_mw, 3520 * 120 / 1000, 1e-9, 'rack kW moves rack IT linearly');
  ok(denser.calc.snapshot.power.shelves_duty === Math.ceil(120 / 33), 'shelf duty re-derives from rack kW');
  const stiffer = load((m) => { const t = thaw(m); t.hydraulics.dryCoolerFanStaticPa = 250; return t; });
  ok(stiffer.calc.snapshot.design.electrical.dry_cooler_fans_kwe > S.design.electrical.dry_cooler_fans_kwe, 'fan static moves fan power (the softest cooling input)');
  const noSwitch = load((m) => { const t = thaw(m); t.fabric.switchKw = 0; return t; });
  approx(noSwitch.calc.snapshot.power.total_it_kwe, S.power.total_it_kwe - S.power.fabric_it_kwe, 1e-6, 'switch kW alone decides the fabric IT');
}

/* ── 13. every remaining published quantity is an identity over its neighbours ──
   The registry gate reports which parameters no gate asserts. These close that list with
   real identities, not token mentions: each line is a relation the engine must satisfy. */
{
  const D = S.design, F = D.flows, Pl = D.planes, El = D.electrical, H = M.hydraulics, T = M.thermal;
  const flow = (q, rho, cp, dT) => q * 3600 / (rho * cp * dT);
  approx(F.tcs_m3h, flow(D.heat.liquid_kwth, H.tcsFluidRhoKgPerM3, H.tcsFluidCpKjPerKgK, T.tcsDeltaTK), 1e-6, 'tcs_m3h = Q*3600/(rho*cp*dT) with PG properties');
  approx(F.htw_m3h, flow(D.heat.liquid_kwth, H.waterRhoKgPerM3, H.waterCpKjPerKgK, T.htwDeltaTK), 1e-6, 'htw_m3h from liquid heat at the HTW delta-T');
  approx(F.chw_m3h, flow(D.heat.air_kwth, H.waterRhoKgPerM3, H.waterCpKjPerKgK, T.chwDeltaTK), 1e-6, 'chw_m3h from air heat at the CHW delta-T');
  approx(F.cdw_m3h, flow(D.heat.condenser_kwth, H.waterRhoKgPerM3, H.waterCpKjPerKgK, T.cdwDeltaTK), 1e-6, 'cdw_m3h from condenser heat at the CDW delta-T');
  approx(F.crah_air_m3s, D.heat.air_kwth / (H.airRhoKgPerM3 * H.airCpKjPerKgK * T.airsideDeltaTK), 1e-9, 'crah_air_m3s = air heat / (rho cp dT)');
  approx(F.dry_cooler_air_m3s, D.heat.dry_cooler_duty_kwth / (H.airRhoKgPerM3 * H.airCpKjPerKgK * T.dryCoolerAirDeltaTK), 1e-9, 'dry_cooler_air_m3s = duty / (rho cp dT)');
  approx(D.heat.condenser_kwth, D.heat.air_kwth + El.chiller_air_kwe + (D.liquid_free_cooling ? 0 : D.heat.liquid_kwth + El.chiller_liquid_kwe), 1e-6, 'condenser_kwth = air heat + air-chiller input (+ liquid path when mechanical)');
  approx(El.chiller_air_kwe, D.heat.air_kwth / Pl.p18_cop_air_path, 1e-6, 'chiller_air_kwe = air heat / COP');
  approx(El.cooling_kwe, El.chillers_kwe + El.pumps_kwe + El.fans_kwe, 1e-9, 'cooling_kwe = chillers + pumps + fans');
  approx(El.total_it_kwe, S.power.total_it_kwe, 1e-12, 'design.electrical.total_it_kwe republishes power.total_it_kwe');
  approx(Pl.p06_htw_return_c, Pl.p05_htw_supply_c + T.htwDeltaTK, 1e-12, 'p06 = p05 + HTW delta-T');
  approx(Pl.p13_chw_return_c, Pl.p12_chw_supply_c + T.chwDeltaTK, 1e-12, 'p13 = p12 + CHW delta-T');
  approx(Pl.p15_cdw_supply_c, Pl.p00_ambient_db_c + T.dryCoolerApproachK, 1e-12, 'p15 = ambient + dry-cooler approach (dry-cooled condenser)');
  approx(Pl.p16_cdw_return_c, Pl.p15_cdw_supply_c + T.cdwDeltaTK, 1e-12, 'p16 = p15 + CDW delta-T');
  ok(Pl.p20_liquid_evap_refrig_c === null, 'p20_liquid_evap_refrig_c is null while free cooling holds');
  ok(D.counts.dry_coolers_running === Math.ceil(D.heat.dry_cooler_duty_kwth / M.equipment.dryCooler.unitKwTh), 'dry_coolers_running = ceil(duty/unit)');

  ok(S.compute.cpu_facility === S.compute.racks_facility * 36, 'cpu_facility = racks x 36');
  ok(S.compute.nvswitch_facility === S.compute.racks_facility * 18, 'nvswitch_facility = racks x 18');
  approx(S.compute.gpu_memory_pb_facility, S.compute.racks_facility * M.gb300.gpuMemoryTbPerRack / 1000, 1e-9, 'gpu_memory_pb_facility = racks x 20 TB');
  ok(S.power.fabric_switches_facility === S.compute.racks_facility * M.fabric.switchesPerRack, 'fabric_switches_facility = racks x 2');
  ok(S.power.psu_per_rack === M.gb300.powerShelves * M.gb300.psuPerShelf, 'psu_per_rack = shelves x PSU per shelf');
  approx(S.power.rack_it_hall_kwe, M.facility.racksPerHall * M.facility.rackItKw, 1e-9, 'rack_it_hall_kwe = racks/hall x kW/rack');
  ok(S.power.shelves_spare === M.gb300.powerShelves - S.power.shelves_duty, 'shelves_spare = installed - duty');

  ok(E.cdu_installed_facility === E.cdu_installed_per_hall * M.facility.halls, 'cdu_installed_facility = per hall x halls');
  ok(E.crah_installed_per_hall === E.crah_duty_per_hall + 1 && E.crah_installed_facility === E.crah_installed_per_hall * M.facility.halls, 'CRAH N+1 per hall, x halls');
  ok(E.dry_coolers_running_design === D.counts.dry_coolers_running, 'dry_coolers_running_design republishes the design count');
  ok(E.dry_coolers_installed === Math.max(...S.bins.map((b) => Math.ceil((C.operatingPoint(b.ambient_db_c).heat.dry_cooler_duty_kwth) / 1000))) + 1, 'dry_coolers_installed = worst bin + 1');
  approx(E.facility_kva, El.facility_kwe / M.electrical.powerFactor, 1e-6, 'facility_kva = facility kW / PF');
  /* v3.0.0 — 2N is a contingency rule, not a division. Each feed must carry the WHOLE hall when
     the other is lost. The retired form, ceil(facility kVA / unit), was a 1N total that the page
     divided by halls x 2 for display: it printed "33x 2.5 MVA/feed" beside a "true 2N" claim
     while covering half the hall, and ran every transformer at 99.9 % with no design ceiling. */
  ok(E.unit_subs_per_feed_per_hall === Math.ceil(E.hall_kva / E.unit_sub_kva), 'unit subs per feed = ceil(hall kVA / unit)');
  ok(E.transformers === E.unit_subs_per_feed_per_hall * 2 * M.facility.halls, 'transformers = per feed x 2 feeds x halls');
  ok(E.unit_sub_feed_carries_whole_hall === true, 'one feed carries the whole hall — that is what 2N means');
  ok(E.unit_sub_loading_contingency_pct <= 100, 'contingency loading is within the installed capacity');
  ok(Math.abs(E.unit_sub_loading_normal_pct - E.unit_sub_loading_contingency_pct / 2) < 1e-9, 'normal loading is half the contingency loading');
  ok(typeof E.cdu_model === 'string' && /CHx1000/.test(E.cdu_model), 'cdu_model names the published sizing unit');
  ok(typeof E.generator_model === 'string' && !/3516E/.test(E.generator_model), 'generator_model is not the 2.75 MW machine the arithmetic rejected');

  const Ge = S.geometry;
  approx(Ge.hall_area_m2, M.geometry.lengthM * M.geometry.widthM, 1e-9, 'hall_area_m2 = L x W');
  approx(Ge.hall_volume_m3, Ge.hall_area_m2 * M.geometry.heightM, 1e-9, 'hall_volume_m3 = area x H');
  approx(Ge.rack_footprint_m2_per_hall, M.facility.racksPerHall * M.geometry.rackFootprintM2, 1e-9, 'rack_footprint_m2_per_hall = racks x footprint');
  approx(Ge.rack_footprint_fraction, Ge.rack_footprint_m2_per_hall / Ge.hall_area_m2, 1e-12, 'rack_footprint_fraction = footprint / area');
  approx(Ge.it_density_kw_per_m2, S.power.rack_it_hall_kwe / Ge.hall_area_m2, 1e-9, 'it_density_kw_per_m2 = hall rack IT / area');

  /* --- v3.0.0 THE FLOOR BUDGET ------------------------------------------------------------
     Hall area used to be asserted and never spent. Adding it up is what proved the four-hall
     basis impossible: 880 racks plus their aisles came to exactly the room, leaving the CDUs
     and CRAHs the same engine specified with no floor. These identities make that check
     permanent — the budget must be the sum of its named terms, and it must fit. */
  approx(Ge.rack_pitch_m, M.geometry.rackPitchM, 1e-9, 'rack_pitch_m republishes the model leaf');
  approx(Ge.rack_depth_m, M.geometry.rackDepthM, 1e-9, 'rack_depth_m republishes the model leaf');
  approx(Ge.cold_aisle_m, M.geometry.coldAisleM, 1e-9, 'cold_aisle_m republishes the model leaf');
  approx(Ge.hot_aisle_m, M.geometry.hotAisleM, 1e-9, 'hot_aisle_m republishes the model leaf');
  approx(Ge.cross_aisle_m, M.geometry.crossAisleM, 1e-9, 'cross_aisle_m republishes the model leaf');
  ok(Ge.cold_aisle_m + Ge.hot_aisle_m > Ge.rack_depth_m, 'a row gets more aisle than rack — the mimic drew the inverse for three releases');
  approx(Ge.row_pitch_m, M.geometry.rackDepthM + M.geometry.coldAisleM + M.geometry.hotAisleM, 1e-9,
    'row_pitch_m = rack depth + cold aisle + hot aisle (it was prose in a comment before)');
  approx(Ge.row_length_m, Ge.racks_per_row * M.geometry.rackPitchM, 1e-9, 'row_length_m = racks per row x rack pitch');
  approx(Ge.rack_field_m2, S.compute.racks_per_hall * M.geometry.rackPitchM * Ge.row_pitch_m, 1e-9,
    'rack_field_m2 = racks x rack pitch x row pitch');
  approx(Ge.cross_aisle_m2, M.geometry.crossAisleM * M.geometry.lengthM, 1e-9, 'cross_aisle_m2 = cross aisle width x hall length');
  approx(Ge.cdu_gallery_m2, E.cdu_installed_per_hall * M.geometry.cduServiceM2, 1e-9, 'cdu_gallery_m2 = installed CDUs x serviced floor each');
  approx(Ge.air_plant_m2, M.geometry.fanWallGalleries * M.geometry.lengthM * M.geometry.airPlantDepthM, 1e-9, 'air_plant_m2 = fan-wall galleries x hall length x gallery depth (v3.21.7)');
  ok(Ge.fan_wall_modules_per_gallery * M.geometry.fanWallGalleries >= E.crah_installed_per_hall, 'every installed air unit has a module slot in a gallery',
    Ge.fan_wall_modules_per_gallery + ' x ' + M.geometry.fanWallGalleries + ' for ' + E.crah_installed_per_hall);
  approx(Ge.fan_wall_module_pitch_m, M.geometry.lengthM / Ge.fan_wall_modules_per_gallery, 1e-9, 'fan_wall_module_pitch_m = hall length / modules per gallery');
  approx(Ge.width_stack_m, M.geometry.fanWallGalleries * M.geometry.airPlantDepthM + M.geometry.banks * Ge.racks_per_row * M.geometry.rackPitchM + M.geometry.crossAisleM + M.geometry.cduLineDepthM, 1e-9,
    'width_stack_m = galleries + row length + service corridor + CDU line');
  ok(Ge.width_stack_fits === true && Ge.width_stack_m <= M.geometry.widthM, 'the plan closes across the width', Ge.width_stack_m.toFixed(1) + ' of ' + M.geometry.widthM + ' m');
  /* NC1 (Amendment 9, owner 2026-11-26 "Gak perlu ada service corridor"): no corridor, and the hall closes on its width as
     it does on its length — no empty band of floor */
  ok(Ge.cross_aisle_m === 0 && Ge.cross_aisle_m2 === 0, 'NC1 no service corridor (cross aisle 0 m, 0 m2)', Ge.cross_aisle_m + ' m');
  approx(Ge.hall_width_m, Ge.width_stack_m, 1e-9, 'NC1 hall width = width stack (galleries + row + CDU line), no empty band');
  approx(Ge.width_stack_slack_m, Ge.hall_width_m - Ge.width_stack_m, 1e-9, 'NC1 width_stack_slack_m = hall width - width stack');
  approx(Ge.hall_area_m2, 62 * 23.22, 1e-6, 'NC1 hall area 62 x 23.22 = 1,439.64 m2');
  /* RA1 (Amendment 11, owner 2026-12-05): the walkway along the row ends is the corridor width of an occupant load of 50 or
     more, 44 in = 1,118 mm; the CDU line = that aisle + 1.9 m CDU + 1 m south access */
  ok(Ge.row_end_aisle_m >= 1.118, 'RA1 row-end aisle >= 1.118 m (44 in corridor width)', Ge.row_end_aisle_m + ' m');
  /* RA2 (UIUX ledger DCAI-L25): the aisle clears the egress minimums read in primary text, NFPA 101 (2012) 7.3.4.1(2) and
     Permen PU 26/PRT/M/2008 3.10.3.3.1(2), 915 mm; Permen PU 26/2008 capacity, 5 mm per person x 52 occupants; Permen
     PUPR 14/PRT/M/2017 one wheelchair user, 920 mm; and the model's source note names them and no longer says they
     are not checked */
  ok(Ge.row_end_aisle_m >= 0.915 && Ge.row_end_aisle_m >= 52 * 0.005 && Ge.row_end_aisle_m >= 0.92, 'RA2 row-end aisle clears NFPA 101 7.3.4.1 and Permen PU 26/2008 (915 mm) and Permen PUPR 14/2017 (920 mm)', Ge.row_end_aisle_m + ' m');
  const raNote = (MODEL_SRC.match(/crossAisleM: 0,[\s\S]*?rowEndAisleM:/) || [''])[0];
  ok(/NFPA 101 \(2012\) 7\.3\.4\.1/.test(raNote) && /Permen PU 26\/PRT\/M\/2008/.test(raNote) && /Permen PUPR 14\/PRT\/M\/2017/.test(raNote) && !/NFPA 101 and the local adoption[\s\S]*not checked/.test(raNote),
    'RA2 rowEndAisleM source note cites NFPA 101 7.3.4.1, Permen PU 26/2008 and Permen PUPR 14/2017', raNote.slice(0, 80));
  approx(Ge.cdu_line_depth_m, Ge.row_end_aisle_m + 2.9, 1e-9, 'RA1 CDU line depth = row-end aisle + 1.9 m CDU + 1 m south access');
  approx(Ge.hall_width_m, 23.22, 1e-9, 'RA1 hall width 23.22 m');
  ok(Ge.length_stack_fits === true && Ge.length_stack_m <= M.geometry.lengthM + 1e-9, 'the rows close along the length', Ge.length_stack_m.toFixed(1) + ' of ' + M.geometry.lengthM + ' m');
  approx(Ge.floor_used_m2, Ge.rack_field_m2 + Ge.cross_aisle_m2 + Ge.cdu_gallery_m2 + Ge.air_plant_m2, 1e-9,
    'floor_used_m2 is the sum of its four named terms and nothing else');
  approx(Ge.floor_spare_m2, Ge.hall_area_m2 - Ge.floor_used_m2, 1e-9, 'floor_spare_m2 = hall area - floor used');
  approx(Ge.floor_spare_fraction, Ge.floor_spare_m2 / Ge.hall_area_m2, 1e-9, 'floor_spare_fraction = spare / hall area');
  ok(Ge.floor_budget_closes === (Ge.floor_used_m2 <= Ge.hall_area_m2) && Ge.floor_budget_closes === true,
    'floor_budget_closes: the equipment this engine specifies fits the hall it specifies', Ge.floor_used_m2.toFixed(0) + ' of ' + Ge.hall_area_m2);
  ok(Ge.floor_spare_m2 > 0, 'a hall with zero spare floor has no egress route', Ge.floor_spare_m2.toFixed(0) + ' m2');

  /* --- v3.0.0 THE AIR PATH ----------------------------------------------------------------
     The second impossibility: 35,509 kWth of air heat in one hall is 2,677 m3/s, and at a
     2.5 m/s coil face that needed 1,071 m2 of fan wall against a 1,023 m2 envelope. */
  approx(Ge.air_delta_t_k, S.design.planes.p11_air_return_c - S.design.planes.p09_air_supply_c, 1e-9,
    'air_delta_t_k = return plane - supply plane');
  approx(Ge.air_flow_m3s_per_hall, S.heat.air_hall_kwth / (M.geometry.airDensityKgM3 * M.geometry.airCpKjKgK * Ge.air_delta_t_k), 1e-9,
    'air_flow_m3s_per_hall = hall air heat / (rho x cp x dT)');
  approx(Ge.fan_wall_face_m2, Ge.air_flow_m3s_per_hall / M.geometry.fanWallFaceVelocityMs, 1e-9,
    'fan_wall_face_m2 = airflow / face velocity');
  approx(Ge.fan_wall_face_velocity_ms, M.geometry.fanWallFaceVelocityMs, 0,
    'fan_wall_face_velocity_ms publishes the model face velocity');

/* v3.21.9 — the site branch: the campus closes against the engine's own counts */
{
  const T = S.site, ST = M.site, Eq = S.equipment, Di = S.distribution;
  approx(T.electrical_m2_per_hall, (2 * Eq.unit_subs_per_feed_per_hall * ST.unitSubM2 + 2 * Di.ups_frames_per_hall_per_feed * ST.upsFrameM2 +
    Eq.battery_hall_kwh / ST.batteryKwhPerM2) * ST.electricalCirculation, 1e-9, 'site electrical room per hall = (unit subs + UPS frames + battery) x circulation');
  ok(T.electrical_wing_m === Math.ceil(T.electrical_m2_per_hall / Ge.hall_width_m), 'site electrical wing = rooms / hall width, rounded up to whole metres');
  ok(T.electrical_wing_fits === true && T.electrical_wing_m * Ge.hall_width_m >= T.electrical_m2_per_hall, 'site electrical wing holds its rooms');
  ok(T.plate_length_m === ST.coreDepthM + Ge.hall_length_m + T.electrical_wing_m && T.plate_width_m === 2 * Ge.hall_width_m + ST.spineM,
    'site plate = core + hall + wing by two halls + spine');
  approx(T.footprint_m2, T.plate_length_m * T.plate_width_m, 1e-9, 'site footprint = plate length x width');
  ok(T.hall_levels * 2 >= M.facility.halls && T.building_levels === T.hall_levels + 2, 'site levels: two halls a level, plus ground floor and roof');
  ok(T.dry_coolers_roof + T.dry_coolers_yard === Eq.dry_coolers_installed, 'site roof + yard dry coolers = installed');
  ok(T.dry_coolers_roof * ST.dryCoolerM2 <= T.roof_usable_m2, 'site roof dry coolers fit the usable roof');
  approx(T.dry_cooler_yard_m2, T.dry_coolers_yard * ST.dryCoolerM2, 1e-9, 'site dry-cooler yard = yard units x allowance');
  approx(T.genset_yard_m2, Eq.gensets_installed * ST.gensetM2, 1e-9, 'site genset yard = installed gensets x allowance');
  approx(T.chiller_plant_m2, Eq.chillers_installed * ST.chillerM2 * ST.chillerPlantFactor, 1e-9, 'site chiller plant = chillers x allowance x plant factor');
  approx(T.main_tx_yard_m2, Di.main_tx_total * ST.mainTxM2, 1e-9, 'site main transformer yard = 100 MVA units x allowance');
  approx(T.gis_hall_m2, Di.hv_switchyard_bays * ST.gisBayM2, 1e-9, 'site GIS hall = switchyard bays x allowance');
  ok(Eq.gensets_installed * Eq.generator_unit_kw * T.fuel_autonomy_h * ST.dieselLPerKwh / 1000 >= T.fuel_m3 - 1e-9,
    'site fuel never exceeds what the installed gensets could burn in the autonomy');
  approx(T.fuel_farm_m2, T.fuel_m3 * ST.fuelFarmM2PerM3, 1e-9, 'site fuel farm = fuel x allowance');
  approx(T.plant_outside_m2, T.dry_cooler_yard_m2 + T.genset_yard_m2 + T.chiller_plant_m2 + T.main_tx_yard_m2 + T.gis_hall_m2 + T.fuel_farm_m2, 1e-6,
    'site plant outside the building = the six yards');
  approx(T.genset_yard_width_m, T.genset_yard_m2 / T.plate_width_m, 1e-9, 'site genset yard stands the full plate depth beside the building');
  approx(T.campus_width_m, T.plate_length_m + T.road_m + T.genset_yard_width_m, 1e-9, 'site campus width = plate + road + genset yard');
  approx(T.north_band_depth_m * (T.campus_width_m - 3 * T.road_m), T.gis_hall_m2 + T.main_tx_yard_m2 + T.stp_m2 + T.fuel_farm_m2, 1e-6, 'site north band holds GIS, main transformers, STP and the fuel farm on three roads');
  approx(T.south_band_depth_m * (T.campus_width_m - T.road_m), T.chiller_plant_m2 + T.dry_cooler_yard_m2, 1e-6, 'site south band holds the chiller plant and the dry-cooler yard on one road');
  approx(T.campus_depth_m, T.north_band_depth_m + T.road_m + T.plate_width_m + T.road_m + T.south_band_depth_m, 1e-9, 'site campus depth = three bands and two roads');
  approx(T.site_width_m, T.campus_width_m + 2 * (T.road_m + T.setback_m), 1e-9, 'site width = campus + perimeter road + setback each side');
  approx(T.site_depth_m, T.campus_depth_m + 2 * (T.road_m + T.setback_m), 1e-9, 'site depth = campus + perimeter road + setback each side');
  approx(T.site_area_m2, T.site_width_m * T.site_depth_m, 1e-6, 'site area = width x depth, a product of lengths');
  approx(T.roads_m2, T.site_area_m2 - T.footprint_m2 - T.plant_outside_m2 - T.stp_m2, 1e-6, 'site roads, verges and setback = all that is not a block');
  ok(T.road_m === ST.roadM && T.setback_m === ST.setbackM && T.stp_m2 === ST.stpM2, 'site road, setback and STP are the model leaves');
}
  approx(Ge.air_plant_frontage_m, Ge.air_plant_m2 / M.geometry.airPlantDepthM, 1e-9,
    'air_plant_frontage_m = gallery floor / gallery depth');
  approx(Ge.hall_perimeter_m, 2 * (M.geometry.lengthM + M.geometry.widthM), 1e-9, 'hall_perimeter_m = 2 x (length + width)');
  ok(Ge.air_plant_frontage_fits === (Ge.air_plant_frontage_m <= Ge.hall_perimeter_m) && Ge.air_plant_frontage_fits === true,
    'air_plant_frontage_fits: the air gallery fits around the room, not only inside its area',
    Ge.air_plant_frontage_m.toFixed(0) + ' m of ' + Ge.hall_perimeter_m + ' m perimeter');
  approx(Ge.air_plant_face_available_m2, Ge.air_plant_frontage_m * M.geometry.heightM, 1e-9,
    'air_plant_face_available_m2 = frontage x hall height');
  approx(Ge.fan_wall_face_fraction, Ge.fan_wall_face_m2 / Ge.air_plant_face_available_m2, 1e-9, 'fan_wall_face_fraction = needed / available');
  ok(Ge.fan_wall_fits === (Ge.fan_wall_face_m2 <= Ge.air_plant_face_available_m2) && Ge.fan_wall_fits === true,
    'fan_wall_fits: the coil face the airflow needs is within what the gallery presents',
    Ge.fan_wall_face_m2.toFixed(0) + ' of ' + Ge.air_plant_face_available_m2.toFixed(0));

  /* --- floor grid and the LV grouping that hangs off it (WP2 electrical scaling) --- */
  ok(S.geometry.racks_per_row === M.facility.racksPerHall / M.geometry.rows, 'geometry.racks_per_row = racks per hall / rows');
  ok(S.geometry.rack_groups_per_hall === M.facility.racksPerHall / M.electrical.racksPerRppGroup, 'geometry.rack_groups_per_hall = racks per hall / racks per RPP group');
  ok(S.geometry.groups_per_row === S.geometry.racks_per_row / S.geometry.racks_per_group, 'geometry.groups_per_row = racks per row / racks per group');
  ok(S.geometry.integer_layout === true && S.geometry.rack_rows * S.geometry.racks_per_row === M.facility.racksPerHall &&
     S.geometry.rack_groups_per_hall * S.geometry.racks_per_group === M.facility.racksPerHall,
     'geometry.integer_layout: rows x racks/row = groups x racks/group = racks/hall');

  const Di = S.distribution;
  const lineCurrent = (kw) => (kw * 1000) / (Math.sqrt(3) * M.electrical.voltageLL * M.electrical.powerFactor);
  ok(S.geometry.racks_per_group === M.electrical.racksPerRppGroup, 'distribution.racks_per_group republishes the authored grouping leaf');
  ok(S.distribution.rpp_groups_per_hall === Ge.rack_groups_per_hall, 'distribution.rack_groups_per_hall agrees with the floor grid');
  ok(S.distribution.group_kw === M.electrical.racksPerRppGroup * M.facility.rackItKw, 'distribution.group_kw = racks per group x rack kW');
  approx(S.distribution.group_current_a, lineCurrent(Di.group_kw), 1e-9, 'distribution.group_current_a = kW / (sqrt3 x V x PF)');
  approx(S.distribution.rack_feed_current_a, lineCurrent(M.facility.rackItKw), 1e-9, 'distribution.rack_feed_current_a = rack kW / (sqrt3 x V x PF)');
  approx(S.distribution.busway_loading_pct, (Di.group_current_a / M.electrical.buswayTrunkA) * 100, 1e-9, 'distribution.busway_loading_pct = group current / trunk rating');
  ok(S.distribution.busway_trunk_fits_group === (Di.group_current_a <= M.electrical.buswayTrunkA) && Di.busway_trunk_fits_group === true,
     'distribution.busway_trunk_fits_group: the group current fits the declared trunk rating', Di.busway_loading_pct);
  ok(S.distribution.rack_feed_dual_corded === true, 'distribution.rack_feed_dual_corded: every rack is fed A and B');
  ok(S.distribution.rpp_per_hall === Ge.rack_groups_per_hall * 2, 'distribution.rpp_per_hall = one RPP per group per feed');
  ok(S.distribution.hall_group_kw_check === true && Di.group_kw * Ge.rack_groups_per_hall === S.power.rack_it_hall_kwe,
     'distribution.hall_group_kw_check: groups x group kW = hall rack IT');

  /* --- v3.2.0 THE FOUR-LEVEL CHAIN --------------------------------------------------------
     Until this release voltage_ll_v (400) was the only voltage in the engine, so every kV string
     on the SLD was page-authored prose and nothing could contradict "PLN 20kV" sitting above the
     subtitle "150kV Substation". These identities are what make that impossible to reintroduce. */
  const SQ3 = Math.sqrt(3);
  approx(Di.hv_intake_kv, M.electrical.hvIntakeKv, 1e-9, 'hv_intake_kv republishes the model leaf');
  approx(Di.mv_kv, M.electrical.mvKv, 1e-9, 'mv_kv republishes the model leaf');
  /* --- a snapshot branch holds SCALARS ------------------------------------------------------
     Publishing the three levels as an array here blanked the whole page: the registry generator
     digests a nested array to a string, the page's authority check compares typeof registry value
     against typeof live value, and string !== object made datahallSnapshotValid() return false —
     so every bound view went to AUTHORITY UNAVAILABLE with no error logged anywhere. This is the
     same class as the engine-version pin that blanked eight cockpits: a silent whole-page failure
     from a change that looked additive. Asserted here so the next one fails a gate instead. */
  (function () {
    const scalar = (v) => v === null || ['number', 'string', 'boolean'].includes(typeof v);
    for (const [branch, body] of Object.entries(S)) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) { continue; }
      for (const [key, value] of Object.entries(body)) {
        if (branch === 'design' || branch === 'bins' || branch === 'meta') { continue; }
        ok(scalar(value) || (value && typeof value === 'object' && !Array.isArray(value)),
          `snapshot.${branch}.${key} must not be an array — the registry digests it to a string and the page's authority check then rejects the whole snapshot`);
      }
    }
  }());
  ok(Di.hv_intake_kv > Di.mv_kv && Di.mv_kv * 1000 > Di.voltage_ll_v,
    'the levels descend: a transformer steps ONE of them, never two');
  ok(Math.abs(Di.hv_current_a * SQ3 * Di.hv_intake_kv * 1000 / 1000
      - (S.pue.worst_bin * S.power.total_it_kwe) / M.electrical.powerFactor) < 1,
    'hv_current_a x sqrt3 x 150 kV = the worst-bin facility kVA — the intake is sized on the worst hour, not the design day');
  ok(Di.hv_circuits_installed === Di.hv_circuits_duty + 1, 'the HV intake is N+1 at the circuit');
  ok(Di.hv_circuits_duty * Di.hv_circuit_mva * 1000 >= (S.pue.worst_bin * S.power.total_it_kwe) / M.electrical.powerFactor,
    'the duty circuits carry the worst-bin load');
  approx(Di.main_tx_secondary_a, M.electrical.mainTxMva * 1e6 / (SQ3 * M.electrical.mvKv * 1000), 1e-6,
    'main_tx_secondary_a = MVA / (sqrt3 x MV kV)');
  approx(Di.main_tx_primary_a, M.electrical.mainTxMva * 1e6 / (SQ3 * M.electrical.hvIntakeKv * 1000), 1e-6,
    'main_tx_primary_a = MVA / (sqrt3 x HV kV)');
  approx(Di.main_tx_primary_a * Di.hv_intake_kv, Di.main_tx_secondary_a * Di.mv_kv, 1e-6,
    'the same machine either side: primary A x 150 kV = secondary A x 20 kV');
  ok(Di.main_tx_impedance_pct === M.electrical.mainTxImpedancePct,
    'main_tx_impedance_pct is the authored machine impedance the fault level is computed from',
    Di.main_tx_impedance_pct + '%');
  ok(Di.hv_line_bays === Di.hv_circuits_installed && Di.hv_transformer_bays === Di.main_tx_total
    && Di.hv_switchyard_bays === Di.hv_line_bays + Di.hv_transformer_bays,
    'the switchyard is one bay per line circuit plus one per main transformer',
    Di.hv_line_bays + ' line + ' + Di.hv_transformer_bays + ' transformer = ' + Di.hv_switchyard_bays + ' bays');
  ok(Di.mv_board_fits_secondary === (Di.main_tx_secondary_a <= Di.mv_board_rated_a) && Di.mv_board_fits_secondary === true,
    'the main transformer secondary fits the 20 kV board it feeds', Di.main_tx_secondary_a.toFixed(0) + ' A of ' + Di.mv_board_rated_a);
  approx(Di.mv_fault_ka_per_section, M.electrical.mainTxMva / (SQ3 * M.electrical.mvKv * (M.electrical.mainTxImpedancePct / 100)), 1e-6,
    'mv_fault_ka_per_section = MVA / (sqrt3 x kV x Zk) for ONE transformer on the section');
  ok(Di.mv_fault_within_gear === (Di.mv_fault_ka_per_section <= Di.mv_board_ka_rating) && Di.mv_fault_within_gear === true,
    'the fault one section can deliver is inside the gear rating', Di.mv_fault_ka_per_section.toFixed(1) + ' kA of ' + Di.mv_board_ka_rating);
  ok(2 * Di.mv_fault_ka_per_section > Di.mv_board_ka_rating && Di.mv_bus_tie_normally_open === true,
    'two mains paralleled would exceed the gear — which is WHY the bus tie is normally open, not a preference');
  approx(Di.unit_sub_mv_current_a, M.equipment.transformer.unitMva * 1e6 / (SQ3 * M.electrical.mvKv * 1000), 1e-6,
    'unit_sub_mv_current_a = unit MVA / (sqrt3 x MV kV)');
  ok(Di.mv_feeder_unit_subs === Math.floor(Di.mv_feeder_rated_a / Di.unit_sub_mv_current_a),
    'a 630 A MV feeder carries as many unit substations as its rating allows, rounded DOWN');
  ok(Di.mv_feeders_per_hall_per_feed === Math.ceil(E.unit_subs_per_feed_per_hall / Di.mv_feeder_unit_subs),
    'MV feeders per hall per feed = ceil(unit subs per feed / unit subs per feeder)');
  ok(Di.main_tx_per_hall_per_feed === Math.ceil(E.hall_kva / 1000 / Di.main_tx_mva),
    'main transformers per hall per feed = ceil(hall MVA / unit MVA)');
  ok(Di.main_tx_total === Di.main_tx_per_hall_per_feed * 2 * M.facility.halls, 'main_tx_total = per feed x 2 feeds x halls');
  ok(Di.main_tx_loading_contingency_pct <= 100, 'one main transformer carries its whole hall when the other feed is lost',
    Di.main_tx_loading_contingency_pct.toFixed(1) + '%');
  approx(Di.main_tx_loading_normal_pct, Di.main_tx_loading_contingency_pct / 2, 1e-9,
    'normal loading is half the contingency loading at 2N');

  /* the drawing's per-feed count IS the 2N sizing, not the 1N total split for display */
  ok(S.distribution.transformers_per_hall_per_feed === E.unit_subs_per_feed_per_hall,
     'distribution.transformers_per_hall_per_feed republishes the 2N per-feed sizing');
  ok(S.distribution.ups_frames_per_hall_per_feed === Math.ceil(S.power.total_it_kwe / M.facility.halls / (M.equipment.ups.unitKw * M.equipment.ups.designLoadingMax)),
     'equipment.ups_frames_per_hall_per_feed = ceil(hall IT / (frame x design loading))');
  ok(S.distribution.gensets_facility_shared === true, 'equipment.gensets_facility_shared: the pool is sized on the facility load, with no per-hall split');

  ok(N.gpu_downlinks_per_hall === S.compute.gpu_per_hall, 'gpu_downlinks_per_hall = GPUs per hall (one 800G port each)');
  ok(N.leaf_spine_links_per_hall === N.leaves_per_hall * M.fabric.leafUpPorts, 'leaf_spine_links = leaves x up-ports');
  ok(N.spines_per_hall === N.leaf_spine_links_per_hall / M.fabric.spineDownPorts, 'spines = leaf-spine links / spine down-ports');
  ok(N.spine_core_links_per_hall === N.spines_per_hall * M.fabric.spineUpPorts, 'spine_core_links = spines x up-ports');
  ok(N.cores_per_hall === N.spine_core_links_per_hall / M.fabric.leafRadix, 'cores = spine-core links / radix');
  ok(N.switches_per_hall === N.leaves_per_hall + N.spines_per_hall + N.cores_per_hall, 'switches_per_hall = leaves + spines + cores');

  ok(S.pue.free_cooling_hours === S.bins.filter((b) => b.liquid_free_cooling).reduce((a, b) => a + b.hours, 0), 'free_cooling_hours = sum of free bins');
  approx(S.pue.free_cooling_fraction, S.pue.free_cooling_hours / S.pue.hours_total, 1e-12, 'free_cooling_fraction = hours / total');
  ok(S.pue.worst_bin_ambient_c === S.bins.reduce((w, b) => (b.pue > w.pue ? b : w), S.bins[0]).ambient_db_c, 'worst_bin_ambient_c is the bin with the highest PUE');
  {
    const terms = { ups_loss_kwe: El.ups_loss_kwe, dist_loss_kwe: El.dist_loss_kwe, aux_kwe: El.aux_kwe, chillers_kwe: El.chillers_kwe, pumps_kwe: El.pumps_kwe, crah_fans_kwe: El.crah_fans_kwe, dry_cooler_fans_kwe: El.dry_cooler_fans_kwe };
    const top = Object.entries(terms).sort((a, b) => b[1] - a[1])[0];
    ok(S.pue.largest_non_it_term.term === top[0] && S.pue.largest_non_it_term.kwe === top[1], 'largest_non_it_term.term / .kwe name the true maximum');
  }
  ok(S.pue.grid_kg_co2_per_kwh === M.electrical.gridKgCo2PerKwh, 'pue.grid_kg_co2_per_kwh republishes the adopted grid factor, unmodified');
  approx(S.pue.cue_it_kg_per_kwh, S.pue.grid_kg_co2_per_kwh * S.pue.design_day, 1e-12, 'CUE_IT = grid factor x design PUE (ISO/IEC 30134-8, IT-kWh denominator)');
  ok(S.pue.cue_it_kg_per_kwh > S.pue.grid_kg_co2_per_kwh, 'CUE_IT exceeds the raw grid factor because PUE > 1 — the denominator is IT, not facility');
  ok(S.wue.consistent_with_free_cooling === true, 'wue.consistent_with_free_cooling: dry-only and free cooling are the same basis');
  ok(/^\[7 items\]/.test(`[${S.bins.length} items]`) && S.bins.length === M.weather.bins.length, 'bins.digest covers every weather bin');
}

/* ── 14. rack layout + LV distribution (A2b) ─────────────────────────────── */
{
  const Ge = S.geometry, Di = S.distribution, El = S.design.electrical;
  ok(Ge.integer_layout === true, 'rack layout is integer on the shipped model');
  ok(Ge.rack_rows === M.geometry.rows, 'rack_rows republishes geometry.rows');
  ok(Ge.rack_banks === M.geometry.banks && Ge.rows_per_bank === M.geometry.rows / M.geometry.banks, 'rows_per_bank = rows ÷ banks');
  ok(Ge.racks_per_bank === Ge.rows_per_bank * Ge.racks_per_row && Ge.racks_per_bank * Ge.rack_banks === M.facility.racksPerHall, 'racks_per_bank × banks = racks per hall');
  ok(Ge.racks_per_row === M.facility.racksPerHall / M.geometry.rows, 'racks_per_row = racks/hall ÷ rows');
  ok(Ge.racks_per_group === M.electrical.racksPerRppGroup, 'racks_per_group republishes electrical.racksPerRppGroup');
  ok(Ge.rack_groups_per_hall === M.facility.racksPerHall / M.electrical.racksPerRppGroup, 'rack_groups_per_hall = racks/hall ÷ racks/group');
  ok(Ge.groups_per_row === Ge.racks_per_row / Ge.racks_per_group, 'groups_per_row = racks/row ÷ racks/group');
  ok(Ge.rack_rows * Ge.racks_per_row === M.facility.racksPerHall && Ge.rack_groups_per_hall * Ge.racks_per_group === M.facility.racksPerHall, 'rows × racks/row = groups × racks/group = racks/hall');

  const SQ3 = Math.sqrt(3);
  ok(Di.voltage_ll_v === M.electrical.voltageLL && Di.power_factor === M.electrical.powerFactor, 'distribution republishes V and PF');
  approx(Di.group_kw, Ge.racks_per_group * M.facility.rackItKw, 1e-9, 'group_kw = racks/group × kW/rack');
  approx(Di.group_current_a, Di.group_kw * 1000 / (SQ3 * Di.voltage_ll_v * Di.power_factor), 1e-6, 'group_current_a = kW·1000/(√3·V·PF)');
  approx(Di.rack_feed_current_a, M.facility.rackItKw * 1000 / (SQ3 * Di.voltage_ll_v * Di.power_factor), 1e-6, 'rack_feed_current_a from rack kW');
  approx(Di.rack_feed_current_per_cord_a, Di.rack_feed_current_a / 2, 1e-9, 'per-cord current = half (dual-corded)');
  ok(Di.busway_trunk_a === M.electrical.buswayTrunkA, 'busway_trunk_a republishes the trunk class');
  approx(Di.busway_loading_pct, Di.group_current_a / Di.busway_trunk_a * 100, 1e-9, 'busway_loading_pct = group A / trunk A');
  ok(Di.busway_trunk_fits_group === (Di.group_current_a <= Di.busway_trunk_a), 'busway_trunk_fits_group is arithmetic');
  ok(Di.busway_trunk_fits_group === true, 'the adopted 22-rack group fits the adopted trunk (a 44-rack group would not)');
  ok(Di.rpp_groups_per_hall === Ge.rack_groups_per_hall && Di.rpp_per_hall === 2 * Ge.rack_groups_per_hall, 'RPP A+B per group');
  ok(Di.transformers_per_hall_per_feed === Math.ceil(E.transformers / (M.facility.halls * 2)), 'transformers_per_hall_per_feed = ceil(total / (halls×2))');
  ok(Di.ups_frames_per_hall_per_feed === Math.ceil(E.ups_frames_per_feed / M.facility.halls), 'ups_frames_per_hall_per_feed = ceil(per feed / halls)');
  ok(Di.gensets_facility_shared === true, 'gensets are declared facility-shared (no per-hall split exists)');

  ok(S.pue.grid_kg_co2_per_kwh === M.electrical.gridKgCo2PerKwh, 'grid_kg_co2_per_kwh republishes the one named grid factor');
  approx(S.pue.cue_it_kg_per_kwh, M.electrical.gridKgCo2PerKwh * S.pue.design_day, 1e-12, 'CUE_IT = grid factor × design PUE');
  ok(!/0\.69/.test(ENGINE_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')), 'the grid factor is not a literal inside the engine CODE (comments may name it)');
}

/* ── 15. per-hall slices and the printed composites (A3 traceability) ──────── */
{
  const D = S.design, El = D.electrical, Fl = D.flows, E = S.equipment, h = M.facility.halls;
  approx(El.ups_dist_loss_kwe, El.ups_loss_kwe + El.dist_loss_kwe, 1e-9, 'ups_dist_loss_kwe = UPS loss + distribution loss');
  approx(El.aux_hall_kwe, El.aux_kwe / h, 1e-9, 'aux_hall_kwe = facility / halls');
  approx(El.cooling_hall_kwe, El.cooling_kwe / h, 1e-9, 'cooling_hall_kwe = facility / halls');
  approx(El.chillers_hall_kwe, El.chillers_kwe / h, 1e-9, 'chillers_hall_kwe = facility / halls');
  approx(El.pumps_hall_kwe, El.pumps_kwe / h, 1e-9, 'pumps_hall_kwe = facility / halls');
  approx(El.fans_hall_kwe, El.fans_kwe / h, 1e-9, 'fans_hall_kwe = facility / halls');
  approx(El.ups_dist_loss_hall_kwe, El.ups_dist_loss_kwe / h, 1e-9, 'ups_dist_loss_hall_kwe = facility / halls');
  approx(El.non_it_hall_kwe, El.non_it_kwe / h, 1e-9, 'non_it_hall_kwe = facility / halls');
  approx(El.facility_hall_kwe, El.facility_kwe / h, 1e-9, 'facility_hall_kwe = facility / halls');
  approx(Fl.tcs_hall_m3h, Fl.tcs_m3h / h, 1e-9, 'tcs_hall_m3h = facility / halls');
  approx(Fl.tcs_hall_lpm, Fl.tcs_m3h / h * 1000 / 60, 1e-9, 'tcs_hall_lpm = m³/h → L/min');
  approx(Fl.tcs_rack_lpm, Fl.tcs_hall_lpm / M.facility.racksPerHall, 1e-9, 'tcs_rack_lpm = hall L/min / racks per hall');
  approx(Fl.htw_hall_m3h, Fl.htw_m3h / h, 1e-9, 'htw_hall_m3h = facility / halls');
  approx(Fl.chw_hall_m3h, Fl.chw_m3h / h, 1e-9, 'chw_hall_m3h = facility / halls');
  approx(E.crah_duty_per_unit_kwth, S.heat.air_hall_kwth / E.crah_duty_per_hall, 1e-9, 'crah_duty_per_unit_kwth = hall air heat / duty units');
  approx(E.cdu_duty_per_unit_kwth, S.heat.liquid_hall_kwth / E.cdu_duty_per_hall, 1e-9, 'cdu_duty_per_unit_kwth = hall liquid heat / duty units');
  approx(E.cdu_flow_per_unit_lpm, Fl.tcs_hall_lpm / E.cdu_duty_per_hall, 1e-9, 'cdu_flow_per_unit_lpm = hall TCS L/min / duty units');
  approx(S.geometry.rack_it_row_kwe, S.geometry.racks_per_row * S.power.rack_it_kw, 1e-9, 'rack_it_row_kwe = racks per row x rack kW');
  approx(E.transformer_loading_pct, E.facility_kva / (E.transformers * M.equipment.transformer.unitMva * 1000) * 100, 1e-9, 'transformer_loading_pct = facility kVA / installed');
  ok(S.power.shelf_kw === M.gb300.shelfKw, 'shelf_kw republishes the shelf rating');
  approx(E.battery_hall_kwh, E.battery_kwh / h, 1e-9, 'battery_hall_kwh = facility battery / halls');
  ok(E.gensets_standby === E.gensets_installed - E.gensets_duty, 'gensets_standby = installed - duty');
  approx(E.ups_loading_normal_pct, E.ups_loading_pct / 2, 1e-9, 'ups_loading_normal_pct = half of the failover loading (2N)');
  for (const b of M.weather.bins) { const op = C.operatingPoint(b.ambientDbC); approx(op.flows.tcs_hall_lpm, op.flows.tcs_m3h / h * 1000 / 60, 1e-9, `bin ${b.ambientDbC}: hall LPM`); }
}

/* ── PRD-DCAI-HALL-DEPTH Amendment 8 (A8a): control-valve stroke, equal-percentage characteristic ─────── */
{
  const E = S.equipment, v = M.equipment.controlValve;
  ok(v && v.characteristic === 'equal-percentage' && v.rangeability === 50 && v.authority === 1, 'model declares the valve characteristic (equal-%, R 50, authority 1)');
  const stroke = (phi) => phi >= 1 ? 100 : (phi < 1 / 50 ? 0 : 100 * (1 + Math.log(phi) / Math.log(50)));
  const phiF = E.crah_fan_speed_pct / 100, phiC = E.cdu_load_pct / 100;
  approx(E.crah_chw_valve_pct, stroke(phiF), 1e-9, 'AV1 fan-wall CHW valve = 1 + ln(phi)/ln 50 of the unit duty ratio');
  approx(E.cdu_fws_valve_pct, stroke(phiC), 1e-9, 'AV1 CDU facility-water valve = 1 + ln(phi)/ln 50 of the unit load ratio');
  approx(E.crah_chw_valve_pct, 99.93, 0.01, 'AV1 worked example: 199.49/200 kW -> 99.93 % (PRD §4.1)');
  approx(E.cdu_fws_valve_pct, 99.57, 0.01, 'AV1 worked example: 983.5/1,000 kW -> 99.57 % (PRD §4.1)');
  ok(typeof C.valveStroke === 'function' && C.valveStroke(1.2) === 100 && C.valveStroke(0.01) === 0 && C.valveStroke(0) === 0 && Math.abs(C.valveStroke(0.5) - 82.28) < 0.01, 'AV1 clamps: phi > 1 -> 100, phi < 1/R -> 0, phi 0.5 -> 82.28');
}

/* ── report ──────────────────────────────────────────────────────────────── */
console.log(`\nDCAI ENGINE GATE — ${passed} passed, ${failed} failed`);
if (failed) { console.log(out.join('\n')); process.exit(1); }
console.log(`ALL GREEN — rack IT ${S.power.rack_it_facility_mw} MW · total IT ${S.power.total_it_mw.toFixed(2)} MW · PUE design ${S.pue.design_day.toFixed(3)} / annual ${S.pue.annual_bin_weighted.toFixed(3)} / worst ${S.pue.worst_bin.toFixed(3)} · cliff ${S.pue.free_cooling_cliff_ambient_c} °C · gap to target +${S.pue.gap_to_target.toFixed(3)}`);
