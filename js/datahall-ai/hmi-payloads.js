/* ============================================================================
 * hmi-payloads.js — ONE DOM-free source for every number an equipment HMI prints
 * ----------------------------------------------------------------------------
 * Track A §A5 (v2.2.0). The right-side inspector (tier 1) and the deep HMI mimic
 * (tier 2) both render the payload this module builds, so the two tiers cannot
 * disagree, and the numbers are assertable in Node before a browser ever loads.
 *
 * A payload row is a Point:
 *   { point, label, value, text, unit, quality: published|derived|simulated|state|label|authored,
 *     basis?: '<registry id>'      // ONLY when the value IS the registry value (parity enforced here)
 *     declared?: '<reason ≥ 40>'   // everything else says what it is
 *     state?, anchor?, band? }
 *
 * Sources, in order of preference:
 *   E  engine value through the page adapter (DHE field → registry id via DH_BASIS)   → basis
 *   P  engine plane design.planes.<key>                                                → basis
 *   S  simulated reading around an engine plane or a declared rating (sim-telemetry) → declared
 *   ST state from a scenario engine (electrical topology / cooling scenario table)     → declared
 *   D  page-authored specification or an identity over marked parameters              → declared
 * No Math.random anywhere; no value is computed that the engine publishes.
 *
 * ES5, zero-build, window.RZDatahallAIHmiPayloads + module.exports. Fails closed:
 * a missing snapshot, an unmapped field or a basis row off the registry value throws
 * in Node and returns { unavailable:true, reason } in the browser.
 * ==========================================================================*/
(function (root) {
  'use strict';

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function grp(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmt(v, digits) {
    if (!finite(v)) { return '—'; }
    var d = finite(digits) ? digits : (Math.abs(v) >= 100 ? 0 : 1);
    if (d === 0) { return grp(v); }
    var t = v.toFixed(d);
    var parts = t.split('.');
    return (Math.abs(v) >= 1000 ? grp(Number(parts[0])) : parts[0]) + '.' + parts[1];
  }
  function pad2(n) { return String(n).padStart ? String(n).padStart(2, '0') : ('0' + n).slice(-2); }
  /* 'DH-' + two digits: 'DH-0' + hall printed DH-010 from hall 10 */
  function hallTag(n) { return 'DH-' + pad2(n); }
  /* a tray ref ('14', 'CT-14', 'NS-3') → its number; anything without a positive integer → 1 */
  /* the tray number of an id: 'CT-14' and 'R07-CT-14' give 14 (the number after the tray kind, else the last one) */
  function trayNo(id) { var t = String(id), m = /(?:CT|NS)[- ]?(\d+)/i.exec(t) || /(\d+)\D*$/.exec(t), n = m ? Number(m[1]) : 1; return n >= 1 ? n : 1; }

  var TOL = 1e-6;
  function parity(value, rec) {
    if (!finite(value) || !rec || !finite(rec.value)) { return false; }
    return Math.abs(value - rec.value) <= TOL * Math.max(1, Math.abs(rec.value));
  }

  /* ------------------------------------------------------------------------
   * Cooling scenarios — deterministic states the coin-flips used to invent.
   * Selected by #coolingScenario on the page; 'normal' when absent.
   * ---------------------------------------------------------------------- */
  var COOLING_SCENARIOS = deepFreeze({
    normal: { label: 'Normal — all cooling duty on line', cduPumpFault: null, chillerTripped: null, leakWetZones: [], stpBlowerDuty: 1 },
    'cdu-pump-fail': { label: 'CDU pump 1 failure — standby pump takes duty', cduPumpFault: 1, chillerTripped: null, leakWetZones: [], stpBlowerDuty: 1 },
    'chiller-trip': { label: 'Chiller CH-03 trip — standby chiller starts', cduPumpFault: null, chillerTripped: 3, leakWetZones: [], stpBlowerDuty: 1 },
    'leak-z07': { label: 'Leak detected — zone 7 rope wet', cduPumpFault: null, chillerTripped: null, leakWetZones: [7], stpBlowerDuty: 2 }
  });

  /* PRD-SETPOINT-SIM §C P5: a controller's setpoint is read from the control registry (js/rz-control-points.js,
     window.RZControlPoints), never typed here. SP(id) = the registry value; SPT(id) = value + unit as the page prints it.
     Without the twin (it loads before this file) the page throws, as for any other missing registry. */
  function SPROW(id) {
    var C = (typeof window !== 'undefined' ? window : globalThis).RZControlPoints, r = null;
    /* Node (tests, tools): the twin is a module there */
    if (!C && typeof require === 'function') { try { C = require('../rz-control-points.js').RZControlPoints; } catch (e) { C = null; } }
    if (C && C.forClass) { var cls = String(id).split('/')[0]; C.forClass('dcai:' + cls).forEach(function (x) { if (x.id === 'dcai.' + id) r = x; }); }
    if (!r) { throw new Error('hmi-payloads: control registry has no setpoint dcai.' + id); }
    return r;
  }
  function SP(id) { return SPROW(id).value; }
  function SPT(id) { var r = SPROW(id); return String(r.value) + (r.unit ? (r.unit === '%' ? ' %' : ' ' + r.unit) : ''); }

  /* ------------------------------------------------------------------------
   * Builder
   * ---------------------------------------------------------------------- */
  function Builder(ctx, classId, id, meta) {
    this.ctx = ctx; this.classId = classId; this.id = String(id); this.meta = meta;
    this.hall = finite(ctx.hall) ? ctx.hall : 1;
    this.tabs = { live: [], capacity: [], deps: { upstream: [], downstream: [], edges: [] }, alarms: [], trend: null, maint: [] };
    this.index = {};
    this.counts = { published: 0, derived: 0, simulated: 0, state: 0, label: 0, authored: 0 };
    this.title = meta.label + ' ' + this.id;
    this.statusChip = { label: 'NORMAL', state: 'normal' };
    this.related = [];
    this.openHmi = null;
    this.custom = [];
  }
  Builder.prototype.push = function (tab, pt) {
    if (pt.basis && pt.declared) { throw new Error('hmi-payloads: a point carries basis OR declared, never both: ' + pt.point); }
    if (!pt.basis && (!pt.declared || pt.declared.length < 40)) { throw new Error('hmi-payloads: undeclared point ' + this.classId + ':' + pt.point); }
    if (pt.value !== null && typeof pt.value === 'number' && !isFinite(pt.value)) { throw new Error('hmi-payloads: NaN in ' + pt.point); }
    var frozen = deepFreeze(pt);
    this.tabs[tab].push(frozen); this.index[pt.point] = frozen;
    this.counts[pt.quality] = (this.counts[pt.quality] || 0) + 1;
    return frozen;
  };
  /* engine adapter value */
  Builder.prototype.E = function (tab, point, label, field, unit, o) {
    o = o || {};
    var ctx = this.ctx, id = ctx.basisMap[field];
    if (!id) { throw new Error('hmi-payloads: DH_BASIS has no id for adapter field ' + field); }
    var rec = ctx.registryIndex.get(id);
    if (!rec) { throw new Error('hmi-payloads: registry has no record for ' + id); }
    var raw = ctx.adapter[field];
    var value = finite(raw) ? raw : (typeof raw === 'string' ? raw : null);
    if (finite(value) && !o.identity && !parity(value, rec)) {
      /* the adapter rounds some fields — accept the rounded twin only when it round-trips at the printed precision */
      var d = finite(o.digits) ? o.digits : 2;
      if (Math.abs(Number(value.toFixed(d)) - Number(rec.value.toFixed(d))) > Math.pow(10, -d) * 1.01) {
        throw new Error('hmi-payloads: adapter ' + field + '=' + value + ' is not registry ' + id + '=' + rec.value);
      }
    }
    var text = typeof value === 'string' ? value : (o.text || fmt(value, o.digits));
    var quality = rec.evidenceClass === 'PUBLISHED' || rec.evidenceClass === 'STANDARD' || rec.evidenceClass === 'VENDOR' ? 'published'
      : rec.evidenceClass === 'LABEL' ? 'label' : 'derived';
    return this.push(tab, { point: point, label: label, value: value, text: text, unit: unit || rec.unit || '', quality: quality, basis: id, params: o.also && o.also.length ? o.also.map(function (f) { return ctx.basisMap[f] || f; }) : null });
  };
  /* engine plane */
  Builder.prototype.P = function (tab, point, label, key, unit, o) {
    o = o || {};
    var ctx = this.ctx, id = 'design.planes.' + key;
    var rec = ctx.registryIndex.get(id);
    if (!rec) { throw new Error('hmi-payloads: registry has no plane ' + id); }
    var planes = ctx.snapshot && ctx.snapshot.design && ctx.snapshot.design.planes;
    var value = planes && finite(planes[key]) ? planes[key] : rec.value;
    return this.push(tab, { point: point, label: label, value: value, text: fmt(value, finite(o.digits) ? o.digits : 1), unit: unit || '°C', quality: 'derived', basis: id });
  };
  /* simulated around an anchor: {field}|{plane}|{value,text} */
  Builder.prototype.S = function (tab, point, label, anchor, band, unit, o) {
    o = o || {};
    var ctx = this.ctx, anchorValue = null, anchorId = null, anchorText = null;
    if (anchor && anchor.field) { anchorValue = ctx.adapter[anchor.field]; anchorId = ctx.basisMap[anchor.field] || null; }
    else if (anchor && anchor.plane) { anchorId = 'design.planes.' + anchor.plane; var pl = ctx.snapshot.design.planes[anchor.plane]; anchorValue = pl; }
    else if (anchor && finite(anchor.value)) { anchorValue = anchor.value; anchorText = anchor.text || (anchor.value + (unit ? ' ' + unit : '')); }
    var offset = finite(o.offset) ? o.offset : 0, scale = finite(o.scale) ? o.scale : 1;
    var p = ctx.sim.point({ id: this.classId + ':' + this.id + ':' + this.hall, point: point, anchor: finite(anchorValue) ? anchorValue * scale + offset : null, band: band, tick: ctx.tick, period: o.period, digits: finite(o.digits) ? o.digits : 1, min: o.min, max: o.max });
    var reason = ctx.sim.declare({ point: point, anchorId: anchorId, anchorText: anchorText || (finite(offset) && offset !== 0 ? 'offset ' + offset : null) || anchorText, band: band, unit: unit });
    /* PRD-P05: a replayed reading says so — the recorded file at the scrubber time, or "—" when the file has no sample */
    if (p.quality === 'replay') {
      var info = ctx.sim.providerInfo ? ctx.sim.providerInfo() : null;
      reason = 'replay: ' + point + (p.missing ? ' has no sample in ' : ' read from ') + 'the recorded file ' + ((info && info.source) || '(unnamed)') + ' at the scrubber time, sample-and-hold, never uploaded (PRD-P05)';
    }
    return this.push(tab, { point: point, label: label, value: p.value, text: p.text, unit: unit || '', quality: p.quality === 'replay' ? 'replay' : 'simulated', declared: reason, anchor: anchorId || anchorText, band: band });
  };
  /* page-authored constant or an identity over marked parameters */
  Builder.prototype.D = function (tab, point, label, text, reason, value) {
    return this.push(tab, { point: point, label: label, value: finite(value) ? value : null, text: String(text), unit: '', quality: 'authored', declared: reason });
  };
  /* scenario state */
  Builder.prototype.ST = function (tab, point, label, state, reason) {
    var text = String(state).toUpperCase();
    return this.push(tab, { point: point, label: label, value: null, text: text, unit: '', quality: 'state', state: String(state).toLowerCase(), declared: reason });
  };
  Builder.prototype.L = function (tab, point, label, text) {
    return this.push(tab, { point: point, label: label, value: null, text: String(text), unit: '', quality: 'label', declared: 'a name or nameplate label used as text, never a denominator (Track A §A5)' });
  };
  Builder.prototype.alarm = function (a) {
    var ctx = this.ctx;
    this.tabs.alarms.push(deepFreeze({
      tag: a.tag, point: a.point, location: a.location || hallTag(this.hall), system: a.system || this.meta.system || 'cooling',
      severity: a.severity || 'high', lifecycle: a.lifecycle || 'active_unack', kind: 'discrete', quality: 'simulated',
      event: a.event || 'alarm', action: a.action || 'acknowledge', scenario: a.scenario || ctx.scenarioId || 'normal',
      operator: 'DC AI operator', message: a.message, previousState: a.previousState || 'normal', currentState: a.currentState || 'alarm'
    }));
  };
  Builder.prototype.trend = function (point, label, unit, anchor, band, o) {
    o = o || {};
    if (this.ctx.noTrend) {   // a drawing read (hmi-v2 sheets): 30 simulated samples x 440 racks per tick were a third of a repaint; the inspector's own context builds the trend
      this.tabs.trend = deepFreeze({ point: point, label: label, unit: unit || '', series: [], anchor: null, band: band, declared: 'trend not built for a drawing read; the equipment inspector builds it' });
      return this;
    }
    var ctx = this.ctx, anchorValue = anchor && anchor.field ? ctx.adapter[anchor.field] : anchor && anchor.plane ? ctx.snapshot.design.planes[anchor.plane] : anchor && anchor.value;
    var anchorId = anchor && anchor.field ? ctx.basisMap[anchor.field] : anchor && anchor.plane ? 'design.planes.' + anchor.plane : null;
    var series = ctx.sim.series({ id: this.classId + ':' + this.id + ':' + this.hall, point: point, anchor: finite(anchorValue) ? anchorValue : null, band: band, tick: ctx.tick, n: o.n || 30, digits: finite(o.digits) ? o.digits : 1 });
    this.tabs.trend = deepFreeze({ point: point, label: label, unit: unit || '', series: series, anchor: anchorId || (finite(anchorValue) ? anchorValue : null), band: band,
      declared: 'simulated history of ' + point + ' around ' + (anchorId || 'the page-authored ' + anchorValue + (unit ? ' ' + unit : '')) + ' ±' + band + ', same seed and tick law as the live value (Track A §A5)' });
  };
  Builder.prototype.dep = function (dir, id, label) { this.tabs.deps[dir].push(deepFreeze({ id: id, label: label })); };
  Builder.prototype.edge = function (id) { this.tabs.deps.edges.push(id); };
  Builder.prototype.chip = function (label, state) { this.statusChip = { label: label, state: state }; };
  Builder.prototype.tier2 = function (opener, args) { this.openHmi = { opener: opener, args: args }; };
  /* a named page action beyond "Open equipment HMI" (v2.3.0): resolved at click time against window.RZDatahallAIInspectorActions */
  Builder.prototype.action = function (id, label, handler, args, o) {
    o = o || {};
    this.custom.push(deepFreeze({ id: id, label: label, handler: handler, args: args || [], tone: o.tone || 'default', disabled: !!o.disabled, title: o.title || null }));
  };

  Builder.prototype.build = function () {
    var self = this, index = this.index, ctx = this.ctx;
    var payload = {
      classId: this.classId, id: this.id, hall: this.hall, title: this.title, kind: this.meta.kind, label: this.meta.label,
      statusChip: this.statusChip, tabs: this.tabs,
      actions: { openHmi: this.openHmi, related: this.related, custom: this.custom },
      provenance: {
        engineVersion: ctx.snapshot && ctx.snapshot.meta ? ctx.snapshot.meta.version : null,
        registryVersion: ctx.registryVersion || null,
        scenarioId: ctx.scenarioId || 'normal', coolingScenarioId: ctx.coolingScenarioId || 'normal', tick: ctx.tick,
        counts: this.counts
      },
      get: function (p) { return index[p] || null; },
      v: function (p) { var r = index[p]; return r ? r.text : '—'; },
      n: function (p) { var r = index[p]; return r && finite(r.value) ? r.value : null; },
      state: function (p) { var r = index[p]; return r ? r.state || null : null; },
      opt: function (p) {
        var r = index[p];
        if (!r) { return { declared: 'point ' + p + ' is not published by the payload for ' + self.classId + ' (Track A §A5)' }; }
        if (r.basis) { return r.params ? { basis: r.basis, params: r.params } : { basis: r.basis }; }
        return { declared: r.declared };
      },
      /* a composite string that prints several points: hooked only when EVERY point is registry-backed */
      optAll: function (ps) {
        var rows = ps.map(function (p) { return index[p] || null; });
        if (rows.length && rows.every(function (r) { return r && r.basis; })) {
          var ids = []; rows.forEach(function (r) { if (ids.indexOf(r.basis) < 0) { ids.push(r.basis); } (r.params || []).forEach(function (q) { if (ids.indexOf(q) < 0) { ids.push(q); } }); });
          return ids.length > 1 ? { basis: ids[0], params: ids.slice(1) } : { basis: ids[0] };
        }
        var reasons = rows.map(function (r, i) { return r ? (r.basis ? r.point + ' = registry ' + r.basis : r.declared) : 'point ' + ps[i] + ' not published'; });
        return { declared: 'composite of ' + ps.join(', ') + ': ' + reasons.join(' | ') + ' (Track A §A5)' };
      }
    };
    return deepFreeze(payload);
  };

  /* ------------------------------------------------------------------------
   * Shared fragments
   * ---------------------------------------------------------------------- */
  function electricalState(ctx, key, fallback) {
    var st = ctx.scenario && ctx.scenario.state;
    if (!st) { return fallback; }
    if (key.indexOf('SRC-') === 0) { return st.sources && st.sources[key] ? st.sources[key].state : fallback; }
    if (key.indexOf('UPS-') === 0) { return st.ups && st.ups[key] ? st.ups[key] : fallback; }
    if (key.indexOf('ATS-') === 0) { return st.ats && st.ats[key] ? st.ats[key].state : fallback; }
    if (key.indexOf('BUSWAY-') === 0) { return st.busways && st.busways[key] ? st.busways[key] : fallback; }
    if (key.indexOf('BR-') === 0) { return st.breakers && st.breakers[key] ? st.breakers[key] : fallback; }
    return fallback;
  }
  function edgeState(ctx, edgeId) {
    var edges = ctx.scenario && ctx.scenario.edges;
    if (!edges) { return 'energized'; }
    for (var i = 0; i < edges.length; i++) { if (edges[i].id === edgeId) { return edges[i].semanticState; } }
    return 'unmapped';
  }
  function feedEdgeState(ctx, feed, kind) {
    /* the first edge whose id mentions the feed and the kind (TX-A, UPS-A, BUSWAY-A …) */
    var edges = ctx.scenario && ctx.scenario.edges;
    if (!edges) { return 'energized'; }
    var needle = kind + '-' + feed;
    for (var i = 0; i < edges.length; i++) { if (edges[i].id.indexOf(needle) >= 0) { return edges[i].semanticState; } }
    return 'energized';
  }
  var SCEN_REASON = 'state from the electrical scenario engine (RZDatahallAIElectrical.evaluateScenario) — never a die roll (Track A §A5)';
  var COOL_REASON = 'state from the deterministic cooling scenario table (COOLING_SCENARIOS) — never a die roll (Track A §A5)';
  var IDENT = function (ids) { return 'an identity over marked parameters (' + ids + '), printed for the operator; not itself a registry value (Track A §A5)'; };
  var SPEC = function (what) { return what + ' is a page-authored equipment specification, not an engine quantity (Track A §A5)'; };

  function coolingScenario(ctx) { return COOLING_SCENARIOS[ctx.coolingScenarioId] || COOLING_SCENARIOS.normal; }

  /* ------------------------------------------------------------------------
   * Class definitions
   * ---------------------------------------------------------------------- */
  var CLASSES = {};
  function def(classId, meta, build) { CLASSES[classId] = { classId: classId, kind: meta.kind, label: meta.label, system: meta.system, tier2: meta.tier2 || null, build: build }; }

  function num(id) { var n = parseInt(String(id).replace(/\D/g, ''), 10); return isFinite(n) ? n : 1; }
  def('cdu', { kind: 'engine', label: 'CDU', system: 'cooling', tier2: 'cdu' }, function (b, ctx, id) {
    var n = num(id), cs = coolingScenario(ctx), A = ctx.adapter;
    b.title = 'CDU-' + pad2(n) + ' — ' + hallTag(b.hall);
    b.P('live', 'htw_supply_c', 'HTW supply', 'p05_htw_supply_c');
    b.P('live', 'htw_return_c', 'HTW return', 'p06_htw_return_c');
    b.P('live', 'tcs_supply_c', 'TCS supply', 'p07_tcs_supply_c');
    b.P('live', 'tcs_return_c', 'TCS return', 'p08_tcs_return_c');
    var running = A.cduRunning, isStandby = finite(running) && n > running;
    /* v3.21.0 — a standby CDU moves no water and carries no heat. It printed the duty unit's 983 kWth and
       1,483 L/min, so the standby unit read as a third of a megawatt of capacity in use. */
    var SB = 'standby unit: isolated and idle until a duty CDU trips (equipment.cdu_duty_per_hall)';
    if (isStandby) {
      b.D('live', 'flow_lpm', 'TCS flow', '0 L/min', SB, 0);
      b.D('live', 'duty_kwth', 'Heat transferred', '0 kWth', SB, 0);
      b.D('live', 'pump_rpm', 'Pump speed', '0 rpm', SB, 0);
      b.D('live', 'pump_amps', 'Pump current', '0.0 A', SB, 0);
    } else {
      b.E('live', 'flow_lpm', 'TCS flow', 'cduFlowPerUnitLpm', 'L/min', { digits: 0 });
      b.E('live', 'duty_kwth', 'Heat transferred', 'cduDutyPerUnit', 'kWth', { digits: 0 });
      /* D8: the engine's pump speed % over the 1,450 rpm pump nameplate (declared), so this HMI, its DH-M-103 rotor
         (rpm / 1,450) and the floor rotor all turn at one speed; it was a simulated 1,450 rpm +/- 40.
         It stays a telemetry point (VFD feedback, +/- 5 rpm around the engine), so a replay with no sample prints '—'. */
      b.S('live', 'pump_rpm', 'Pump speed', { field: 'cduPumpPct' }, 5, 'rpm', { digits: 0, scale: 14.5 });
      b.S('live', 'pump_amps', 'Pump current', { value: 42, text: '42 A nameplate' }, 3, 'A', { digits: 1 });
    }
    b.S('live', 'dp_bar', 'Differential pressure', { value: 1.8, text: '1.8 bar design ΔP' }, 0.25, 'bar', { digits: 2 });
    /* Amendment 8 (A8a): was a typed 70 % 'design opening'; now the facility-water valve's modelled stroke from the
       unit's load ratio (engine 1.8.0, equal-percentage, R 50), as a telemetry point (position feedback +/- 0.3 %, a
       replayed BMS file overrides it); a standby CDU's valve is shut */
    if (isStandby) b.D('live', 'valve_pct', 'Control valve', '0 %', 'standby unit: facility-water valve shut until a duty CDU trips (equipment.cdu_standby_per_hall)', 0);
    else b.S('live', 'valve_pct', 'Control valve', { field: 'cduValvePct' }, 0.3, '%', { digits: 1, min: 0, max: 100 });
    var p1 = isStandby ? 'stby' : (cs.cduPumpFault === 1 ? 'fault' : 'run'), p2 = isStandby ? 'stby' : 'run', p3 = isStandby ? 'stby' : (cs.cduPumpFault === 1 ? 'run' : 'stby');
    b.ST('live', 'pump_state_1', 'Pump 1', p1, COOL_REASON); b.ST('live', 'pump_state_2', 'Pump 2', p2, COOL_REASON); b.ST('live', 'pump_state_3', 'Pump 3', p3, COOL_REASON);
    b.chip(isStandby ? 'STANDBY' : (p1 === 'fault' ? 'DEGRADED' : 'RUN'), isStandby ? 'standby' : (p1 === 'fault' ? 'fault' : 'normal'));
    b.E('capacity', 'unit_kwth', 'Unit rating', 'cduRating', 'kWth', { digits: 0 });
    b.E('capacity', 'duty_per_hall', 'Duty units per hall', 'cduRunning', '', { digits: 0 });
    b.E('capacity', 'installed_per_hall', 'Installed per hall', 'cduInstalled', '', { digits: 0 });
    b.E('capacity', 'liquid_hall_kwth', 'Hall liquid heat', 'liquidHeat', 'kWth', { digits: 0 });
    b.D('capacity', 'approach_k', 'CDU approach', fmt(A.cduApproachK, 1) + ' K', 'CDU approach is the PUBLISHED CoolIT CHx1000 approach (model leaf thermal.cduApproachK), printed as authored (Track A §A5)', A.cduApproachK);
    b.dep('upstream', 'fws-pump-station:dh' + pad2(b.hall), 'HTW pump station'); b.dep('downstream', 'tcs-manifold:dh' + pad2(b.hall), 'TCS manifold');
    if (p1 === 'fault') { b.alarm({ tag: 'CDU-' + pad2(n), point: 'PUMP-1', severity: 'high', message: 'CDU pump 1 fault — standby pump 3 running', system: 'cooling' }); }
    b.trend('dp_bar', 'Differential pressure', 'bar', { value: 1.8 }, 0.25, { digits: 2 });
    b.S('maint', 'strainer_dp', 'Strainer ΔP', { value: 0.2, text: '0.2 bar clean strainer' }, 0.08, 'bar', { digits: 2, min: 0 });
    b.S('maint', 'expansion_level', 'Expansion vessel level', { value: 55, text: '55 % fill' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.S('maint', 'run_hours', 'Run hours', { value: 6200, text: '6,200 h since commissioning' }, 200, 'h', { digits: 0, period: 400 });
    b.tier2('cdu', [n]);
  });

  def('chiller', { kind: 'engine', label: 'Chiller', system: 'cooling', tier2: 'chiller' }, function (b, ctx, id) {
    var n = num(id), cs = coolingScenario(ctx), A = ctx.adapter;
    b.title = 'CH-' + pad2(n) + ' — facility plant';
    b.P('live', 'chw_supply_c', 'CHW supply', 'p12_chw_supply_c'); b.P('live', 'chw_return_c', 'CHW return', 'p13_chw_return_c');
    b.P('live', 'cdw_supply_c', 'CDW in', 'p15_cdw_supply_c'); b.P('live', 'cdw_return_c', 'CDW out', 'p16_cdw_return_c');
    b.P('live', 'cop', 'COP (derived from the lift)', 'p18_cop_air_path', '', { digits: 2 });
    b.P('live', 'evap_refrig_c', 'Evaporating refrigerant', 'p14_air_evap_refrig_c'); b.P('live', 'cond_refrig_c', 'Condensing refrigerant', 'p17_cond_refrig_c');
    var tripped = cs.chillerTripped === n, running = A.chillersRunning, isStandby = finite(running) && n > running && !(cs.chillerTripped && n === running + 1);
    var st = tripped ? 'trip' : isStandby ? 'stby' : 'run';
    b.ST('live', 'unit_state', 'Unit', st, COOL_REASON);
    b.chip(st === 'trip' ? 'TRIPPED' : st === 'stby' ? 'STANDBY' : 'RUN', st === 'trip' ? 'fault' : st === 'stby' ? 'standby' : 'normal');
    b.S('live', 'vfd_pct', 'Compressor VFD', { value: 82, text: '82 % design point' }, 6, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'bearing_c', 'Bearing temperature', { value: 48, text: '48 °C magnetic-bearing class' }, 3, '°C');
    b.S('live', 'oil_bar', 'Lube oil pressure', { value: 3.2, text: '3.2 bar nominal' }, 0.2, 'bar', { digits: 2 });
    b.E('capacity', 'unit_kwth', 'Unit duty', 'chillerRating', 'kWth', { digits: 0 });
    b.E('capacity', 'running_design', 'Running at design day', 'chillersRunning', '', { digits: 0 });
    b.E('capacity', 'running_worst', 'Running at worst bin', 'chillersWorst', '', { digits: 0 });
    b.E('capacity', 'installed', 'Installed', 'chillersInstalled', '', { digits: 0 });
    b.E('capacity', 'chw_flow_hall', 'CHW flow per hall', 'chwFlowM3h', 'm³/h', { digits: 0 });
    var kwTon = finite(A.pb_chiller) && finite(A.airHeat) && A.airHeat > 0 ? A.pb_chiller / (A.airHeat / 3.517) : null;
    b.D('capacity', 'kw_ton', 'Plant kW/ton (air path)', kwTon == null ? '—' : kwTon.toFixed(2), IDENT('design.electrical.chillers_hall_kwe over heat.air_hall_kwth in tons'), kwTon);
    b.dep('upstream', 'dry-cooler:1', 'Dry-cooler field (CDW)'); b.dep('downstream', 'crah:1', 'CRAH coils (CHW)');
    if (tripped) { b.alarm({ tag: 'CH-' + pad2(n), point: 'TRIP', severity: 'critical', message: 'Chiller trip — standby unit started', system: 'cooling' }); }
    b.trend('bearing_c', 'Bearing temperature', '°C', { value: 48 }, 3);
    b.S('maint', 'run_hours', 'Run hours', { value: 18000, text: '18,000 h class' }, 400, 'h', { digits: 0, period: 400 });
    b.S('maint', 'starts', 'Starts', { value: 240, text: '240 starts class' }, 10, '', { digits: 0, period: 400 });
    b.tier2('chiller', [n]);
  });

  def('dry-cooler', { kind: 'engine', label: 'Dry cooler bank', system: 'cooling', tier2: 'dryCooler' }, function (b, ctx, id) {
    var n = num(id), A = ctx.adapter;
    b.title = 'DC-' + pad2(n) + ' — facility field';
    b.P('live', 'ambient_c', 'Ambient DB', 'p00_ambient_db_c'); b.P('live', 'leaving_c', 'Fluid leaving', 'p02_dry_cooler_leaving_c');
    b.P('live', 'cdw_supply_c', 'CDW to chillers', 'p15_cdw_supply_c'); b.P('live', 'cdw_return_c', 'CDW from chillers', 'p16_cdw_return_c');
    b.S('live', 'fan_pct', 'Fan speed', { value: 78, text: '78 % design speed' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'motor_c', 'Fan motor temperature', { value: 62, text: '62 °C class F winding' }, 4, '°C');
    var running = A.dryCoolersRunning, st = finite(running) && n > running ? 'stby' : 'run';
    b.ST('live', 'bank_state', 'Bank', st, COOL_REASON); b.chip(st === 'run' ? 'RUN' : 'STANDBY', st === 'run' ? 'normal' : 'standby');
    b.E('capacity', 'unit_kwth', 'Unit heat rejection', 'dryCoolerRating', 'kWth', { digits: 0 });
    b.E('capacity', 'running', 'Running at design', 'dryCoolersRunning', '', { digits: 0 });
    b.E('capacity', 'installed', 'Installed', 'dryCoolersInstalled', '', { digits: 0 });
    var unitFans = finite(A.pbF_dryCoolerFans) && finite(running) && running > 0 ? A.pbF_dryCoolerFans / running : null;
    b.D('capacity', 'unit_fans_kwe', 'Fan power per running unit', unitFans == null ? '—' : fmt(unitFans, 0) + ' kWe', IDENT('design.electrical.dry_cooler_fans_kwe over equipment.dry_coolers_running_design'), unitFans);
    var kwTon = unitFans != null && finite(A.dryCoolerRating) && A.dryCoolerRating > 0 ? unitFans / (A.dryCoolerRating / 3.517) : null;
    b.D('capacity', 'kw_ton', 'Unit kW/ton (fans over rejection)', kwTon == null ? '—' : kwTon.toFixed(2), IDENT('design.electrical.dry_cooler_fans_kwe over equipment.dry_coolers_running_design, over equipment.dry_cooler_unit_kwth in tons'), kwTon);
    var unitFlow = finite(A.cdwFlowFacilityM3h) && finite(running) && running > 0 ? A.cdwFlowFacilityM3h / running : null;
    b.D('capacity', 'unit_flow_m3h', 'CDW flow per running unit', unitFlow == null ? '—' : fmt(unitFlow, 0) + ' m³/h', IDENT('design.flows.cdw_m3h over equipment.dry_coolers_running_design'), unitFlow);
    b.D('capacity', 'approach_k', 'Dry-cooler approach', fmt(A.dryCoolerApproachK, 1) + ' K', 'dry-cooler approach is the PUBLISHED unit approach (model leaf thermal.dryCoolerApproachK), printed as authored (Track A §A5)', A.dryCoolerApproachK);
    b.dep('upstream', 'chiller:1', 'Chiller condensers'); b.dep('downstream', 'cw-pump-station:1', 'CDW pump station');
    b.trend('fan_pct', 'Fan speed', '%', { value: 78 }, 8, { digits: 0 });
    b.S('maint', 'coil_dp', 'Coil air-side ΔP', { value: 60, text: '60 Pa clean coil' }, 12, 'Pa', { digits: 0, min: 0 });
    b.tier2('dryCooler', [n]);
  });

  def('cw-pump-station', { kind: 'engine', label: 'CDW pump station', system: 'cooling', tier2: 'eq' }, function (b, ctx) {
    b.title = 'CDW pump station — facility';
    b.E('live', 'cdw_flow', 'CDW flow', 'cdwFlowFacilityM3h', 'm³/h', { digits: 0 });
    b.P('live', 'cdw_supply_c', 'Supply', 'p15_cdw_supply_c'); b.P('live', 'cdw_return_c', 'Return', 'p16_cdw_return_c');
    b.S('live', 'head_bar', 'Discharge head', { value: 4.5, text: '4.5 bar design head' }, 0.3, 'bar', { digits: 2 });
    b.S('live', 'vib_mms', 'Vibration', { value: 2.1, text: '2.1 mm/s ISO 10816 zone A' }, 0.4, 'mm/s', { digits: 2, min: 0 });
    b.ST('live', 'p1', 'P-CW-1', 'run', COOL_REASON); b.ST('live', 'p2', 'P-CW-2', 'run', COOL_REASON); b.ST('live', 'p3', 'P-CW-3', 'stby', COOL_REASON);
    b.E('capacity', 'pumps_kwe', 'CDW pump power', 'pbF_pumps', 'kWe', { digits: 0, also: [] });
    b.dep('upstream', 'dry-cooler:1', 'Dry-cooler field'); b.dep('downstream', 'chiller:1', 'Chiller condensers');
    b.trend('head_bar', 'Discharge head', 'bar', { value: 4.5 }, 0.3, { digits: 2 });
    b.S('maint', 'bearing_c', 'Bearing DE', { value: 55, text: '55 °C class' }, 4, '°C');
    b.tier2('eq', ['CW Pump Station']);
  });

  def('fws-pump-station', { kind: 'engine', label: 'HTW pump station', system: 'cooling', tier2: 'eq' }, function (b, ctx) {
    b.title = 'HTW (facility water) pump station — ' + hallTag(b.hall);
    b.E('live', 'htw_flow', 'HTW flow per hall', 'htwFlowM3h', 'm³/h', { digits: 0 });
    b.P('live', 'htw_supply_c', 'Supply', 'p05_htw_supply_c'); b.P('live', 'htw_return_c', 'Return', 'p06_htw_return_c');
    b.S('live', 'head_bar', 'Discharge head', { value: 3.8, text: '3.8 bar design head' }, 0.3, 'bar', { digits: 2 });
    b.S('live', 'vfd_hz', 'VFD frequency', { value: 47, text: '47 Hz design point' }, 2, 'Hz', { digits: 1, max: 50 });
    b.ST('live', 'p1', 'P-HTW-1', 'run', COOL_REASON); b.ST('live', 'p2', 'P-HTW-2', 'run', COOL_REASON); b.ST('live', 'p3', 'P-HTW-3', 'stby', COOL_REASON);
    b.dep('upstream', 'chiller:1', 'Chiller plant / dry-cooler field'); b.dep('downstream', 'cdu:1', 'Row CDUs');
    b.trend('head_bar', 'Discharge head', 'bar', { value: 3.8 }, 0.3, { digits: 2 });
    b.S('maint', 'expansion_level', 'Expansion tank level', { value: 60, text: '60 % fill' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.tier2('eq', ['FWS Pump Station']);
  });

  def('tcs-manifold', { kind: 'engine', label: 'TCS manifold', system: 'cooling', tier2: 'eq' }, function (b, ctx) {
    b.title = 'TCS manifold — ' + hallTag(b.hall);
    b.P('live', 'tcs_supply_c', 'TCS supply', 'p07_tcs_supply_c'); b.P('live', 'tcs_return_c', 'TCS return', 'p08_tcs_return_c');
    b.E('live', 'tcs_flow_hall', 'Hall TCS flow', 'tcsFlowTotal', 'L/min', { digits: 0 });
    b.E('live', 'tcs_flow_rack', 'Per rack', 'tcsFlowRackLpm', 'L/min', { digits: 0 });
    b.E('live', 'rack_kw', 'Rack IT', 'kwPerRack', 'kW', { digits: 0 });
    b.S('live', 'manifold_dp', 'Manifold ΔP', { value: 0.9, text: '0.9 bar design ΔP' }, 0.1, 'bar', { digits: 2 });
    b.E('capacity', 'racks_per_hall', 'Racks served', 'racksPerHall', '', { digits: 0 });
    b.E('capacity', 'rows', 'Rows', 'rackRows', '', { digits: 0 });
    var A2 = ctx.adapter, gFlow = finite(A2.tcsFlowTotal) && finite(A2.rackGroups) && A2.rackGroups > 0 ? A2.tcsFlowTotal / A2.rackGroups : null;
    b.D('capacity', 'group_flow_lpm', 'Flow per RPP group', gFlow == null ? '—' : fmt(gFlow, 0) + ' L/min', IDENT('design.flows.tcs_hall_lpm over geometry.rack_groups_per_hall'), gFlow);
    b.dep('upstream', 'cdu:1', 'Row CDUs'); b.dep('downstream', 'rack-manifold:1', 'Rack manifolds');
    b.trend('manifold_dp', 'Manifold ΔP', 'bar', { value: 0.9 }, 0.1, { digits: 2 });
    b.D('maint', 'filter', 'Branch filter', '25 µm per branch', SPEC('branch filtration rating'));
    b.tier2('eq', ['TCS Manifold']);
  });

  def('chem', { kind: 'authored', label: 'Chemical dosing', system: 'cooling', tier2: 'eq' }, function (b) {
    b.title = 'Water treatment — chemical dosing';
    b.S('live', 'ph', 'pH', { value: SP('chem/ph'), text: SP('chem/ph') + ' pH setpoint (window 8.2–8.8)' }, 0.2, '', { digits: 2 });
    b.S('live', 'conductivity', 'Conductivity', { value: SP('chem/conductivity'), text: SPT('chem/conductivity') + ' control setpoint' }, 60, 'µS/cm', { digits: 0 });
    b.S('live', 'orp', 'ORP', { value: 450, text: '450 mV biocide control' }, 30, 'mV', { digits: 0 });
    b.S('live', 'inhibitor_ppm', 'Inhibitor', { value: 120, text: '120 ppm inhibitor residual' }, 12, 'ppm', { digits: 0 });
    b.ST('live', 'dose_pump', 'Dosing pump', 'run', COOL_REASON);
    b.D('capacity', 'products', 'Products', 'NALCO 7330 biocide + 3DT177 inhibitor', SPEC('water-treatment chemistry'));
    b.D('capacity', 'dose_rate', 'Dose rate', '0.5 + 0.2 L/h', SPEC('dosing rate'));
    b.dep('downstream', 'fws-pump-station:dh01', 'HTW loop');
    b.trend('ph', 'pH', '', { value: 8.5 }, 0.2, { digits: 2 });
    b.S('maint', 'tank_level', 'Chemical tank level', { value: 65, text: '65 % fill' }, 10, '%', { digits: 0, min: 0, max: 100 });
    b.tier2('eq', ['Chemical Dosing']);
  });

  def('crah', { kind: 'engine', label: 'CRAH', system: 'cooling', tier2: 'crah' }, function (b, ctx, id) {
    var n = num(id), A = ctx.adapter;
    b.title = 'CRAH-' + String(id) + ' — ' + hallTag(b.hall);
    b.P('live', 'chw_supply_c', 'CHW in', 'p12_chw_supply_c'); b.P('live', 'chw_return_c', 'CHW out', 'p13_chw_return_c');
    b.P('live', 'air_supply_c', 'Supply air', 'p09_air_supply_c'); b.P('live', 'air_return_c', 'Return air', 'p11_air_return_c');
    var running = A.crahActive, st = finite(running) && n > running ? 'stby' : 'run';
    /* v3.21.0 — a standby CRAH carries no duty and turns no fan; it printed the duty unit's figures. */
    if (st === 'stby') {
      var SBC = 'standby unit: fans stopped and CHW valve shut until a duty CRAH trips (equipment.crah_duty_per_hall)';
      b.D('live', 'duty_kwth', 'Unit duty', '0 kWth', SBC, 0);
      b.D('live', 'fan_pct', 'Fan speed', '0 %', SBC, 0);
      b.D('live', 'valve_pct', 'CHW valve', '0 %', SBC, 0);
    } else {
      b.E('live', 'duty_kwth', 'Unit duty', 'crahPerUnit', 'kWth', { digits: 0 });
      /* v3.104.0 (PRD-DCAI-HALL-DEPTH Amendment 3 D8): the engine's fan speed (fan law: unit airflow / rated airflow), the
         same number the floor's rotor turns at (a telemetry point: +/- 0.5 % around it, '—' under a replay with no sample);
         it was a simulated 75 % +/- 8 that contradicted the floor */
      b.S('live', 'fan_pct', 'Fan speed', { field: 'crahFanPct' }, 0.5, '%', { digits: 1, min: 0, max: 100 });
      /* Amendment 8 (A8a): the coil valve's stroke from the unit's duty ratio (engine 1.8.0, equal-percentage, R 50) */
      b.S('live', 'valve_pct', 'CHW valve', { field: 'crahValvePct' }, 0.3, '%', { digits: 1, min: 0, max: 100 });
    }
    b.S('live', 'supply_rh', 'Supply RH', { value: SP('crah/supply_rh'), text: SP('crah/supply_rh') + ' % RH setpoint' }, 5, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'unit_state', 'Unit', st, COOL_REASON); b.chip(st === 'run' ? 'RUN' : 'STANDBY', st === 'run' ? 'normal' : 'standby');
    b.E('capacity', 'unit_kwth', 'Unit rating', 'crahRating', 'kWth', { digits: 0 });
    b.E('capacity', 'duty_per_hall', 'Duty units per hall', 'crahActive', '', { digits: 0 });
    b.E('capacity', 'installed_per_hall', 'Installed per hall', 'crahInstalled', '', { digits: 0 });
    b.E('capacity', 'air_hall_kwth', 'Hall air heat', 'airHeat', 'kWth', { digits: 0 });
    /* D8: airflow per running unit is the engine's duty share (equipment.crah_airflow_unit_m3h), with the module rating
       beside it; the design-flow share over installed units (a different basis) printed a second number under one label */
    b.E('capacity', 'unit_air_m3h', 'Airflow per unit', 'crahAirUnitM3h', 'm³/h', { digits: 0 });
    b.E('capacity', 'rated_air_m3h', 'Rated airflow', 'crahRatedAirM3h', 'm³/h', { digits: 0 });
    var airPer = ctx.snapshot.design && ctx.snapshot.design.flows && finite(ctx.snapshot.design.flows.crah_air_m3s) && finite(A.crahInstalled) && finite(A.halls) && A.crahInstalled > 0 ? ctx.snapshot.design.flows.crah_air_m3s / (A.crahInstalled * A.halls) * 3600 : null;
    b.D('capacity', 'design_air_m3h', 'Design airflow share (installed)', airPer == null ? '—' : fmt(airPer, 0) + ' m³/h', IDENT('design.flows.crah_air_m3s over equipment.crah_installed_facility'), airPer);
    b.dep('upstream', 'chiller:1', 'Chiller plant (CHW)'); b.dep('downstream', 'room:dh' + pad2(b.hall), 'Hall air path');
    b.trend('fan_pct', 'Fan speed', '%', { field: 'crahFanPct' }, 0.5, { digits: 1 });
    b.S('maint', 'filter_dp', 'Filter ΔP', { value: 120, text: '120 Pa clean filter' }, 25, 'Pa', { digits: 0, min: 0 });
    b.tier2('crah', [String(id)]);
  });

  def('fws-piping', { kind: 'engine', label: 'HTW piping', system: 'cooling', tier2: 'corr' }, function (b, ctx) {
    b.title = 'HTW piping — ' + hallTag(b.hall);
    b.E('live', 'htw_flow', 'Hall flow', 'htwFlowM3h', 'm³/h', { digits: 0 });
    b.P('live', 'htw_supply_c', 'Supply', 'p05_htw_supply_c'); b.P('live', 'htw_return_c', 'Return', 'p06_htw_return_c');
    b.S('live', 'pressure_bar', 'Header pressure', { value: 2.1, text: '2.1 bar header design' }, 0.2, 'bar', { digits: 2 });
    b.ST('live', 'isolation_valves', 'Isolation valves', 'open', COOL_REASON);
    b.D('capacity', 'pipe', 'Header', 'DN250 CS A106 Sch40, 50 mm PIR insulation', SPEC('piping material, size and insulation'));
    b.dep('upstream', 'fws-pump-station:dh' + pad2(b.hall), 'HTW pump station'); b.dep('downstream', 'cdu:1', 'Row CDUs');
    b.trend('pressure_bar', 'Header pressure', 'bar', { value: 2.1 }, 0.2, { digits: 2 });
    b.tier2('corr', ['fws']);
  });

  def('leak', { kind: 'scenario', label: 'Leak detection', system: 'cooling', tier2: 'corr' }, function (b, ctx) {
    var cs = coolingScenario(ctx), wet = cs.leakWetZones;
    b.title = 'Leak detection — ' + hallTag(b.hall);
    var i;
    for (i = 1; i <= 24; i++) { b.ST('live', 'zone_' + i, 'Zone ' + pad2(i), wet.indexOf(i) >= 0 ? 'wet' : 'dry', COOL_REASON); }
    b.chip(wet.length ? 'LEAK' : 'DRY', wet.length ? 'fault' : 'normal');
    b.D('capacity', 'rope', 'Sensing rope', '800 m all piping runs', SPEC('leak-detection rope length'));
    b.D('capacity', 'points', 'Point sensors', '180 probes at QD connections', SPEC('point-sensor count'));
    b.S('maint', 'loop_kohm', 'Loop resistance', { value: 1.2, text: '1.2 kΩ healthy loop' }, 0.3, 'kΩ', { digits: 2, min: 0 });
    for (i = 0; i < wet.length; i++) { b.alarm({ tag: 'LEAK-Z' + pad2(wet[i]), point: 'ROPE', severity: 'critical', message: 'Rope wet in zone ' + wet[i] + ' — isolate branch, CDU auto-shutoff armed', system: 'cooling', currentState: 'wet', previousState: 'dry' }); }
    b.dep('upstream', 'fws-piping:dh' + pad2(b.hall), 'HTW piping'); b.dep('downstream', 'cdu:1', 'Row CDUs (auto shut-off)');
    b.trend('loop_kohm', 'Loop resistance', 'kΩ', { value: 1.2 }, 0.3, { digits: 2 });
    b.tier2('corr', ['leak']);
  });

  def('cable-tray', { kind: 'authored', label: 'Cable tray', system: 'electrical', tier2: 'corr' }, function (b) {
    b.title = 'Overhead cable trays — ' + hallTag(b.hall);
    b.D('capacity', 'fill_power', 'Power tray fill', '65 % of NEC 392 limit', SPEC('design tray fill (page-authored, not simulated)'), 65);
    b.D('capacity', 'fill_fiber', 'Fibre tray fill', '40 %', SPEC('design tray fill'), 40);
    b.D('capacity', 'fill_cu', 'Copper tray fill', '52 %', SPEC('design tray fill'), 52);
    b.D('capacity', 'widths', 'Tray widths', 'power 300 mm · fibre 450 mm · copper 300 mm', SPEC('cable-tray widths'));
    b.S('live', 'tray_c', 'Tray temperature', { value: 32, text: '32 °C hot-aisle ceiling ambient' }, 3, '°C');
    b.ST('live', 'compliance', 'NEC 392 fill check', 'ok', 'compliance is the comparison of the declared design fills with the declared limit, not a measurement (Track A §A5)');
    b.trend('tray_c', 'Tray temperature', '°C', { value: 32 }, 3);
    b.tier2('corr', ['cable']);
  });

  /* rack sub-blocks */
  function rackCommon(b, ctx) {
    b.E('capacity', 'rack_kw', 'Rack IT', 'kwPerRack', 'kW', { digits: 0 });
    b.E('capacity', 'feed_a', 'Rack feed current', 'rackFeedA', 'A', { digits: 0 });
    b.E('capacity', 'gpu_per_rack', 'GPUs', 'gpuPerRack', '', { digits: 0 });
    var racks = ctx.scenario && ctx.scenario.racks, key = racks ? Object.keys(racks)[0] : null, r = key ? racks[key] : null;
    b.ST('live', 'feed_a_state', 'Feed A', r ? (r.feedA && r.feedA.available ? 'energized' : 'de-energized') : 'energized', SCEN_REASON);
    b.ST('live', 'feed_b_state', 'Feed B', r ? (r.feedB && r.feedB.available ? 'energized' : 'de-energized') : 'energized', SCEN_REASON);
    b.chip(r && r.redundancyState ? r.redundancyState : '2N', r && r.redundancyState === '2N' ? 'normal' : 'standby');
  }
  def('rack-psu', { kind: 'engine', label: 'Rack power shelves', system: 'electrical', tier2: 'rack' }, function (b, ctx) {
    b.title = 'Power shelves — GB300 NVL72 rack';
    b.E('live', 'shelf_kw', 'Shelf rating', 'shelfKw', 'kW', { digits: 0 });
    b.E('live', 'shelves_duty', 'Shelves in duty', 'shelvesDuty', '', { digits: 0 });
    b.E('live', 'shelves_spare', 'Spare shelves', 'shelvesSpare', '', { digits: 0 });
    b.E('live', 'installed_kw', 'Installed', 'shelfInstalledKw', 'kW', { digits: 0 });
    b.S('live', 'psu_out_w', 'Shelf output', { field: 'shelfKw' }, 1.5, 'kW', { digits: 1, offset: -6 });
    b.S('live', 'vdc', 'DC bus', { value: 48, text: '48 VDC published shelf output' }, 0.6, 'V', { digits: 1 });
    rackCommon(b, ctx);
    b.dep('upstream', 'sld-busway:dh' + pad2(b.hall), 'Busway / RPP group'); b.dep('downstream', 'rack-busbar:1', '48 VDC bus bar');
    b.trend('vdc', 'DC bus', 'V', { value: 48 }, 0.6);
    b.S('maint', 'psu_c', 'PSU inlet temperature', { plane: 'p10_rack_inlet_c' }, 2, '°C');
    b.tier2('rack', ['psu']);
  });
  def('rack-ct', { kind: 'engine', label: 'Compute tray', system: 'compute', tier2: 'rack' }, function (b, ctx, id) {
    b.title = 'Compute trays — GB300 NVL72 rack';
    b.D('live', 'trays', 'Compute trays', String(ctx.adapter.computeTrays) + ' × 2U', 'compute trays per rack is the PUBLISHED GB300 NVL72 figure (model leaf gb300.computeTrays), a label not a derived quantity (Track A §A5)', ctx.adapter.computeTrays);
    b.E('live', 'gpu_per_rack', 'GPUs per rack', 'gpuPerRack', '', { digits: 0 });
    b.E('live', 'cpu_per_rack', 'Grace CPUs per rack', 'cpuPerRack', '', { digits: 0 });
    b.P('live', 'inlet_c', 'Cold-plate inlet (TCS supply)', 'p07_tcs_supply_c');
    b.S('live', 'gpu_c', 'GPU junction', { value: 62, text: '62 °C class at TCS 40 °C' }, 4, '°C');
    b.S('live', 'tray_w', 'Tray power', { field: 'kwPerRack' }, 0.3, 'kW', { digits: 2, offset: 0 });
    rackCommon(b, ctx);
    b.dep('upstream', 'rack-manifold:1', 'Rack manifold'); b.dep('downstream', 'rack-ns:1', 'NVSwitch trays');
    b.trend('gpu_c', 'GPU junction', '°C', { value: 62 }, 4);
    b.tier2('rack', ['ct', trayNo(id)]);
  });
  def('rack-ns', { kind: 'engine', label: 'NVSwitch tray', system: 'compute', tier2: 'rack' }, function (b, ctx, id) {
    b.title = 'NVSwitch trays — GB300 NVL72 rack';
    b.E('live', 'nvswitch_per_rack', 'NVSwitch chips per rack', 'nvswitchPerRack', '', { digits: 0 });
    b.E('live', 'domain_tbs', 'NVLink domain bandwidth', 'nvlinkDomainTBs', 'TB/s', { digits: 0 });
    b.S('live', 'util_pct', 'NVLink utilisation', { value: 80, text: '80 % training-load class' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'asic_c', 'ASIC temperature', { value: 58, text: '58 °C class' }, 3, '°C');
    rackCommon(b, ctx);
    b.dep('upstream', 'rack-ct:1', 'Compute trays'); b.dep('downstream', 'net-leaf:1', 'Leaf switches');
    b.trend('util_pct', 'NVLink utilisation', '%', { value: 80 }, 8, { digits: 0 });
    b.tier2('rack', ['ns', trayNo(id)]);
  });
  /* one rack of the hall plan (v2.4.0): R<row>-<position>, a row = one RPP group */
  def('rack-unit', { kind: 'engine', label: 'Rack', system: 'compute', tier2: 'rack' }, function (b, ctx, id) {
    var A = ctx.adapter, m = /^R(\d\d)-(\d\d)$/.exec(String(id)) || (String(id) === '1' || /^dh/i.test(String(id)) ? ['', '01', '01'] : null);
    if (!m) { throw new Error('hmi-payloads: rack-unit id must be R<row>-<pos>: ' + id); }
    var row = Number(m[1]), pos = Number(m[2]);
    var hp = hallTag(b.hall);
    b.title = 'Rack R' + m[1] + '-' + m[2] + ' — RG-' + m[1] + ' — ' + hp;
    b.E('live', 'it_kw', 'Design IT load', 'kwPerRack', 'kW', { digits: 0 });
    b.E('live', 'gpus', 'GPUs', 'gpuPerRack', '', { digits: 0 });
    b.E('live', 'feed_a', 'Rack feed', 'rackFeedA', 'A', { digits: 0 });
    b.E('live', 'tcs_lpm', 'TCS flow (row manifold)', 'tcsFlowRackLpm', 'L/min', { digits: 0 });
    b.P('live', 'tcs_in_c', 'TCS inlet', 'p07_tcs_supply_c'); b.P('live', 'tcs_out_c', 'TCS outlet', 'p08_tcs_return_c');
    b.S('live', 'gpu_util', 'GPU utilisation', { value: 92, text: '92 % training load' }, 5, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'inlet_air_c', 'Cold-aisle inlet', { plane: 'p10_rack_inlet_c' }, 0.8, '°C');
    var leak = coolingScenario(ctx).leakWetZones || [];
    b.ST('live', 'manifold', 'Rack manifold', leak.length && leak.indexOf(((row - 1) % 24) + 1) >= 0 ? 'wet' : 'dry', 'manifold leak state from the cooling scenario leak zones mapped onto the row (Track A §A2b/§A6)');
    b.E('capacity', 'racks_per_row', 'Racks in this row (RPP group)', 'racksPerRow', '', { digits: 0 });
    b.E('capacity', 'group_kw', 'Row / RPP group load', 'groupKw', 'kW', { digits: 0 });
    b.E('capacity', 'group_a', 'Row LV current', 'reqCurrentA', 'A', { digits: 0 });
    b.D('capacity', 'position', 'Position', 'row ' + row + ' of ' + (finite(A.rackRows) ? A.rackRows : '—') + ', position ' + pos + ' from the service corridor', 'plan position from the engine hall geometry (geometry.rack_rows, geometry.racks_per_row); a label (v3.21.7)');
    /* v3.21.7 — the CDUs stand in the CDU line at the row ends, a group under each containment pair (the
       hall plan's own distribution): pair p holds floor(n/pairs) units plus one of the remainder. */
    var pairsN = finite(A.rackRows) ? A.rackRows / 2 : null, pIdx = Math.floor((row - 1) / 2);
    var cduFirst = (finite(A.cduInstalled) && pairsN) ? pIdx * Math.floor(A.cduInstalled / pairsN) + Math.min(pIdx, A.cduInstalled % pairsN) + 1 : 1;
    b.dep('upstream', 'cdu:' + cduFirst, 'CDU line at the end of this row pair (TCS header)');
    b.dep('upstream', 'sld-busway:dh' + pad2(b.hall), 'Busway / RPP group RG-' + m[1]);
    var zPer = finite(A.rackRows) ? Math.ceil(A.rackRows / 4) : 5;   /* four rack-row fire zones Z05-Z08 across the rows */
    b.dep('upstream', 'fire-zone:' + hp + '-Z0' + Math.min(8, 5 + Math.floor((row - 1) / zPer)), 'Fire zone');
    b.dep('downstream', 'rack-manifold:1', 'Rack liquid manifold');
    b.trend('gpu_util', 'GPU utilisation', '%', { value: 92 }, 5, { digits: 0 });
    b.tier2('rack', ['unit', 'R' + m[1] + '-' + m[2]]);   /* v3.117.35: the rack's own dialog (it opened titled "DLC Manifold") */
  });
  def('rack-manifold', { kind: 'engine', label: 'Rack manifold', system: 'cooling', tier2: 'rack' }, function (b, ctx) {
    b.title = 'Rack liquid manifold — GB300 NVL72 rack';
    b.P('live', 'tcs_supply_c', 'TCS supply', 'p07_tcs_supply_c'); b.P('live', 'tcs_return_c', 'TCS return', 'p08_tcs_return_c');
    b.E('live', 'flow_lpm', 'Rack flow', 'tcsFlowRackLpm', 'L/min', { digits: 0 });
    b.S('live', 'dp_bar', 'Manifold ΔP', { value: 0.6, text: '0.6 bar design ΔP' }, 0.08, 'bar', { digits: 2 });
    b.ST('live', 'qd_state', 'Quick disconnects', 'coupled', COOL_REASON);
    b.ST('live', 'fill_pump', 'Fill / degas pump', coolingScenario(ctx).leakWetZones.length ? 'stby' : 'run', COOL_REASON);
    rackCommon(b, ctx);
    b.dep('upstream', 'tcs-manifold:dh' + pad2(b.hall), 'TCS manifold'); b.dep('downstream', 'rack-ct:1', 'Compute trays');
    b.trend('dp_bar', 'Manifold ΔP', 'bar', { value: 0.6 }, 0.08, { digits: 2 });
    b.tier2('rack', ['manifold']);
  });
  def('rack-busbar', { kind: 'engine', label: '48 VDC bus bar', system: 'electrical', tier2: 'rack' }, function (b, ctx) {
    b.title = '48 VDC bus bar — GB300 NVL72 rack';
    b.S('live', 'vdc', 'Bus voltage', { value: 48, text: '48 VDC published shelf output' }, 0.6, 'V', { digits: 1 });
    b.S('live', 'amps', 'Bus current', { field: 'kwPerRack' }, 60, 'A', { digits: 0, offset: 2958 - 142 });
    rackCommon(b, ctx);
    b.dep('upstream', 'rack-psu:1', 'Power shelves'); b.dep('downstream', 'rack-ct:1', 'Compute trays');
    b.trend('vdc', 'Bus voltage', 'V', { value: 48 }, 0.6);
    b.tier2('rack', ['busbar']);
  });
  def('rack-leak', { kind: 'scenario', label: 'Rack leak sensor', system: 'cooling', tier2: 'rack' }, function (b, ctx) {
    var cs = coolingScenario(ctx);
    b.title = 'Rack leak sensing — GB300 NVL72 rack';
    b.ST('live', 'rope', 'Rack rope', cs.leakWetZones.length ? 'wet' : 'dry', COOL_REASON);
    b.ST('live', 'qd_probe', 'QD point probe', 'dry', COOL_REASON);
    rackCommon(b, ctx);
    b.dep('upstream', 'leak:dh' + pad2(b.hall), 'Hall leak controller');
    b.S('maint', 'loop_kohm', 'Loop resistance', { value: 1.2, text: '1.2 kΩ healthy loop' }, 0.3, 'kΩ', { digits: 2, min: 0 });
    b.trend('loop_kohm', 'Loop resistance', 'kΩ', { value: 1.2 }, 0.3, { digits: 2 });
    b.tier2('rack', ['leak']);
  });
  def('rack-backplane', { kind: 'engine', label: 'NVLink backplane', system: 'compute', tier2: 'rack' }, function (b, ctx) {
    b.title = 'NVLink cable backplane — GB300 NVL72 rack';
    b.E('live', 'domain_tbs', 'Domain bandwidth', 'nvlinkDomainTBs', 'TB/s', { digits: 0 });
    b.D('live', 'cables', 'Cable cartridge', '~5,000 passive copper cables per rack', 'cable count is the PUBLISHED NVIDIA GB300 NVL72 cartridge figure used as a label (Track A §A5)');
    b.S('live', 'ber', 'Lane errors (post-FEC)', { value: 0, text: '0 errors/h healthy backplane' }, 0.4, '/h', { digits: 0, min: 0 });
    rackCommon(b, ctx);
    b.dep('upstream', 'rack-ns:1', 'NVSwitch trays'); b.dep('downstream', 'rack-ct:1', 'Compute trays');
    b.trend('ber', 'Lane errors', '/h', { value: 0 }, 0.4, { digits: 0 });
    b.tier2('rack', ['backplane']);
  });

  /* electrical SLD blocks (per hall, feed A/B where relevant) */
  function feedOf(id) { return String(id).toUpperCase().indexOf('B') >= 0 ? 'B' : 'A'; }
  def('sld-mv-sub', { kind: 'engine', label: 'MV substation', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'MV customer substation — ' + hallTag(b.hall);
    var sa = electricalState(ctx, 'SRC-UTILITY-A', 'online'), sb = electricalState(ctx, 'SRC-UTILITY-B', 'online'), sg = electricalState(ctx, 'SRC-GENSET-POOL', 'standby');
    b.ST('live', 'utility_a', 'Utility A', sa, SCEN_REASON); b.ST('live', 'utility_b', 'Utility B', sb, SCEN_REASON); b.ST('live', 'genset_pool', 'Generator pool', sg, SCEN_REASON);
    b.D('live', 'mv_kv', 'MV bus', '20 kV', SPEC('MV distribution voltage (20 kV)'), 20);
    b.S('live', 'bus_kv', 'Bus voltage', { value: 20, text: '20 kV MV distribution' }, 0.2, 'kV', { digits: 2 });
    b.S('live', 'frequency', 'Frequency', { value: 50, text: '50 Hz grid' }, 0.05, 'Hz', { digits: 2 });
    b.E('capacity', 'facility_kva', 'Facility apparent power', 'facilityKva', 'kVA', { digits: 0 });
    b.E('capacity', 'gensets_installed', 'Gensets installed', 'gensetFacNplus1', '', { digits: 0 });
    b.E('capacity', 'genset_kw', 'Genset unit rating', 'gensetKW', 'kW', { digits: 0 });
    b.D('capacity', 'gear', 'Switchgear', 'SM6 24 kV · 630 A / 25 kA', SPEC('MV switchgear ratings'));
    b.chip(sa === 'online' && sb === 'online' ? 'NORMAL' : 'DEGRADED', sa === 'online' && sb === 'online' ? 'normal' : 'standby');
    if (sa !== 'online') { b.alarm({ tag: 'MV-SUB', point: 'UTILITY-A', severity: 'critical', message: 'Utility A unavailable — ' + (sg === 'running' ? 'generator pool running' : 'generator pool ' + sg), system: 'electrical', currentState: sa }); }
    if (sb !== 'online') { b.alarm({ tag: 'MV-SUB', point: 'UTILITY-B', severity: 'critical', message: 'Utility B unavailable', system: 'electrical', currentState: sb }); }
    b.dep('upstream', 'sld-mv-sub:grid', 'PLN 150 kV grid'); b.dep('downstream', 'sld-rmu:dh' + pad2(b.hall), 'RMU-' + b.hall);
    b.trend('bus_kv', 'Bus voltage', 'kV', { value: 20 }, 0.2, { digits: 2 });
    b.S('maint', 'sf6_bar', 'SF6 pressure', { value: 1.5, text: '1.5 bar rated fill' }, 0.05, 'bar', { digits: 2 });
    b.tier2('mimic', ['mv-sub', b.hall]);
  });
  /* v3.7.0 — the 150/20 kV machine. It is the first transformer in the chain and it was the one
     piece of plant the drawing named without drawing: the SLD went from a 150 kV source box
     straight into 20 kV gear. Its state follows the HV edge the topology now carries, so a
     utility loss darkens the intake, the bus, the transformer and the board in that order. */
  def('sld-main-tx', { kind: 'engine', label: 'Main transformer', system: 'electrical', tier2: 'maintx' }, function (b, ctx) {
    var feed = String(b.id || '').slice(-1).toUpperCase() === 'B' ? 'B' : 'A';
    b.title = 'MAIN-TX-' + b.hall + feed + ' — 150/20 kV — ' + hallTag(b.hall);
    var state = feedEdgeState(ctx, feed, 'MAIN-TX');
    b.ST('live', 'feed', 'Feed ' + feed, state, SCEN_REASON);
    b.E('live', 'loading_normal_pct', 'Loading, both feeds', 'mainTxNormalPct', '%', { digits: 1 });
    b.E('live', 'loading_contingency_pct', 'Loading, one feed lost', 'mainTxContingencyPct', '%', { digits: 1 });
    b.E('capacity', 'unit_mva', 'Rating', 'mainTxMva', 'MVA', { digits: 0 });
    b.E('capacity', 'primary_kv', 'Primary', 'hvIntakeKv', 'kV', { digits: 0 });
    b.E('capacity', 'secondary_kv', 'Secondary', 'mvKv', 'kV', { digits: 0 });
    b.E('capacity', 'primary_a', 'Rated primary current', 'mainTxPrimaryA', 'A', { digits: 0 });
    b.E('capacity', 'secondary_a', 'Rated secondary current', 'mainTxSecondaryA', 'A', { digits: 0 });
    b.E('capacity', 'impedance_pct', 'Impedance', 'mainTxImpedancePct', '%', { digits: 0 });
    b.E('capacity', 'per_feed', 'Machines per feed per hall', 'mainTxPerFeedHall', '', { digits: 0 });
    b.E('capacity', 'total', 'Campus total', 'mainTxTotal', '', { digits: 0 });
    b.E('capacity', 'fault_ka', 'Fault it can deliver to one section', 'mvFaultKa', 'kA', { digits: 1 });
    b.D('capacity', 'group', 'Vector group', 'YNyn0 with a buried delta tertiary — the HV star point is earthed for the 150 kV effectively-earthed network', SPEC('transformer vector group'));
    b.S('live', 'winding_c', 'Winding temperature', { value: 78, text: '78 °C top-oil at design load' }, 7, '°C');
    b.S('maint', 'tap', 'OLTC tap position', { value: 0, text: 'tap 0 (±9 × 1.25 % on-load)' }, 0.6, '', { digits: 0 });
    b.chip(state === 'energized' ? 'ENERGIZED' : state === 'fault' ? 'FAULT' : 'DE-ENERGIZED', state === 'energized' ? 'normal' : state === 'fault' ? 'fault' : 'standby');
    if (state === 'fault') { b.alarm({ tag: 'MAIN-TX-' + b.hall + feed, point: 'PROT', severity: 'critical', message: 'Main transformer protection trip — the 20 kV section it feeds is dead', system: 'electrical', currentState: 'fault' }); }
    b.dep('upstream', 'sld-mv-sub:dh' + pad2(b.hall), '150 kV intake');
    b.dep('downstream', 'sld-rmu:dh' + pad2(b.hall), 'RMU-' + b.hall);
    b.trend('winding_c', 'Winding temperature', '°C', { value: 78 }, 7);
    b.tier2('maintx', [feed]);
  });
  /* v3.21.10 — the campus blocks on the site plan. The GIS hall, the genset yard and the fuel farm
     are plant the engine sizes (site branch) but had no inspector of their own: the GIS hall and
     the genset yard borrowed the 20 kV substation payload, the fuel farm had none. */
  def('site-gis', { kind: 'engine', label: '150 kV GIS hall', system: 'electrical' }, function (b, ctx) {
    b.title = '150 kV GIS switchyard — campus intake';
    var sa = electricalState(ctx, 'SRC-UTILITY-A', 'online'), sb = electricalState(ctx, 'SRC-UTILITY-B', 'online');
    b.ST('live', 'utility_a', 'Grid circuit A', sa, SCEN_REASON); b.ST('live', 'utility_b', 'Grid circuit B', sb, SCEN_REASON);
    b.E('live', 'hv_current_a', 'Intake current, worst bin', 'hvCurrentA', 'A', { digits: 0 });
    b.E('capacity', 'intake_kv', 'Intake voltage', 'hvIntakeKv', 'kV', { digits: 0 });
    b.E('capacity', 'circuits_duty', 'Grid circuits on duty', 'hvCircuitsDuty', '', { digits: 0 });
    b.E('capacity', 'circuits_installed', 'Grid circuits installed', 'hvCircuitsInstalled', '', { digits: 0 });
    b.E('capacity', 'circuit_mva', 'Thermal rating per circuit', 'hvCircuitMva', 'MVA', { digits: 0 });
    b.E('capacity', 'line_bays', 'Line bays', 'hvLineBays', '', { digits: 0 });
    b.E('capacity', 'tx_bays', 'Transformer bays', 'hvTxBays', '', { digits: 0 });
    b.E('capacity', 'bays', 'Bays in the switchyard', 'hvSwitchyardBays', '', { digits: 0 });
    b.E('capacity', 'hall_m2', 'GIS hall floor', 'gisHallM2', 'm²', { digits: 0 });
    b.S('maint', 'sf6_bar', 'SF6 density, worst compartment', { value: 6, text: '6 bar rated fill' }, 0.08, 'bar', { digits: 2 });
    var ok = sa === 'online' && sb === 'online';
    b.chip(ok ? 'NORMAL' : 'N-1', ok ? 'normal' : 'standby');
    if (!ok) { b.alarm({ tag: 'GIS', point: sa !== 'online' ? 'LINE-A' : 'LINE-B', severity: 'high', message: 'Grid circuit lost — the switchyard runs N-1 on the remaining circuits', system: 'electrical', currentState: sa !== 'online' ? sa : sb }); }
    b.dep('upstream', 'sld-mv-sub:grid', 'PLN 150 kV grid');
    b.dep('downstream', 'sld-main-tx:dh01a', 'Main transformers');
    b.trend('sf6_bar', 'SF6 density', 'bar', { value: 6 }, 0.08, { digits: 2 });
  });
  def('site-genset-yard', { kind: 'engine', label: 'Genset yard', system: 'electrical', tier2: 'genset' }, function (b, ctx) {
    b.title = 'Genset yard — 20 kV standby generation';
    var sg = electricalState(ctx, 'SRC-GENSET-POOL', 'standby');
    b.ST('live', 'pool', 'Generator pool', sg, SCEN_REASON);
    b.E('live', 'installed', 'Gensets installed', 'gensetFacNplus1', '', { digits: 0 });
    b.E('capacity', 'duty', 'Gensets on duty at the worst bin', 'gensetFacN', '', { digits: 0 });
    b.E('capacity', 'standby', 'Standby units', 'gensetStandby', '', { digits: 0 });
    b.E('capacity', 'unit_kw', 'Unit rating', 'gensetKW', 'kW', { digits: 0 });
    b.E('capacity', 'yard_m2', 'Yard area', 'gensetYardM2', 'm²', { digits: 0 });
    b.E('capacity', 'autonomy_h', 'Fuel autonomy at full load', 'fuelAutonomyH', 'h', { digits: 0 });
    b.S('maint', 'jacket_c', 'Jacket water, keep-warm', { value: SP('site-genset-yard/jacket_c'), text: SPT('site-genset-yard/jacket_c') + ' keep-warm setpoint' }, 1.5, '°C', { digits: 1 });
    b.chip(sg === 'running' ? 'RUNNING' : 'STANDBY', sg === 'running' ? 'normal' : 'standby');
    if (sg === 'running') { b.alarm({ tag: 'GEN-POOL', point: 'RUN', severity: 'high', message: 'Generator pool running — the campus is off the grid', system: 'electrical', currentState: sg }); }
    b.dep('upstream', 'site-fuel-farm:1', 'Fuel farm');
    b.dep('downstream', 'sld-mv-sub:dh01', '20 kV switchroom boards');
    b.trend('jacket_c', 'Jacket water', '°C', { value: 40 }, 1.5, { digits: 1 });
    b.tier2('genset', []);
  });
  def('site-fuel-farm', { kind: 'engine', label: 'Fuel farm', system: 'electrical' }, function (b, ctx) {
    b.title = 'Fuel farm — diesel bulk storage';
    var sg = electricalState(ctx, 'SRC-GENSET-POOL', 'standby');
    b.ST('live', 'pool', 'Generator pool', sg, SCEN_REASON);
    b.E('live', 'fuel_m3', 'Stored diesel', 'fuelM3', 'm³', { digits: 0 });
    b.E('capacity', 'autonomy_h', 'Autonomy at the worst-bin facility load', 'fuelAutonomyH', 'h', { digits: 0 });
    b.E('capacity', 'farm_m2', 'Farm area, bunded', 'fuelFarmM2', 'm²', { digits: 0 });
    b.S('live', 'level_pct', 'Tank level', { value: 95, text: '95 % normal fill' }, 1, '%', { digits: 1 });
    b.chip(sg === 'running' ? 'DRAWING' : 'FULL', sg === 'running' ? 'standby' : 'normal');
    b.dep('downstream', 'site-genset-yard:1', 'Genset yard');
    b.trend('level_pct', 'Tank level', '%', { value: 95 }, 1, { digits: 1 });
  });
  /* PRD-ELECTRICAL-BMS E15: a drawn item with no plant model of its own (disconnector, line breaker, VT, relay,
     off-sheet …). Its drawing tag and description come from the sheet (js/datahall-ai/hmi-sheets.js finish()), its
     state from the state the sheet paints; no value is invented — the rest says "not modelled". */
  var SLD_ITEM = 'drawing item of the electrical one-line (js/datahall-ai/hmi-sheets.js); the engine models no quantity of it (PRD-ELECTRICAL-BMS decision 7)';
  def('sld-item', { kind: 'engine', label: 'One-line item', system: 'electrical' }, function (b, ctx, id) {
    var R = (typeof window !== 'undefined' && window.RZDhSldItems) || {}, it = R[id] || { tag: String(id || ''), label: '', sheet: '' };
    b.title = it.tag + (it.label ? ' — ' + it.label : '');
    var g = typeof document !== 'undefined' && it.sheetId ? document.querySelector('.hmi-host[data-hmi-sheet="' + it.sheetId + '"] .hmi-node[data-node="' + it.node + '"]') : null;
    var st = g && g.getAttribute('data-state'); if (!st || st === 'na' || st === 'unknown') st = null;   // 'na' = the sheet paints no state for it
    b.ST('live', 'state', 'State on the sheet', st || 'not modelled', st ? SCEN_REASON : SLD_ITEM);
    b.D('live', 'drawing', 'Drawing', it.sheet || '—', SLD_ITEM);
    b.D('capacity', 'values', 'Measured values', 'not modelled', SLD_ITEM);
    b.chip(st ? String(st).toUpperCase() : 'NOT MODELLED', st === 'running' || st === 'closed' || st === 'energized' || st === 'normal' ? 'normal' : 'standby');
  });
  def('sld-rmu', { kind: 'engine', label: 'Ring main unit', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'RMU-' + b.hall + ' — ' + hallTag(b.hall);
    var ea = feedEdgeState(ctx, 'A', 'RMU'), eb = feedEdgeState(ctx, 'B', 'RMU');
    b.ST('live', 'feed_a', 'Feed A', ea, SCEN_REASON); b.ST('live', 'feed_b', 'Feed B', eb, SCEN_REASON); b.ST('live', 'tie', 'Bus tie', 'open', SCEN_REASON);
    b.E('live', 'group_kw', 'RPP group load', 'groupKw', 'kW', { digits: 0 });
    b.S('live', 'bus_kv', 'Bus voltage', { value: 20, text: '20 kV MV distribution' }, 0.2, 'kV', { digits: 2 });
    b.D('capacity', 'gear', 'Panel', 'RM6 24 kV, 3-panel, 630 A / 25 kA', SPEC('ring-main-unit ratings'));
    b.chip(ea === 'energized' && eb === 'energized' ? 'NORMAL' : 'DEGRADED', ea === 'energized' && eb === 'energized' ? 'normal' : 'standby');
    b.dep('upstream', 'sld-mv-sub:dh' + pad2(b.hall), 'MV substation'); b.dep('downstream', 'sld-tx:dh' + pad2(b.hall), 'TX-' + b.hall + 'A/B');
    b.trend('bus_kv', 'Bus voltage', 'kV', { value: 20 }, 0.2, { digits: 2 });
    b.S('maint', 'sf6_bar', 'SF6 pressure', { value: 1.5, text: '1.5 bar rated fill' }, 0.05, 'bar', { digits: 2 });
    b.tier2('mimic', ['rmu', b.hall]);
  });
  def('sld-tx', { kind: 'engine', label: 'Transformers', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'TX-' + b.hall + 'A/B — ' + hallTag(b.hall);
    var ea = feedEdgeState(ctx, 'A', 'TX'), eb = feedEdgeState(ctx, 'B', 'TX');
    b.ST('live', 'tx_a', 'TX-' + b.hall + 'A', ea, SCEN_REASON); b.ST('live', 'tx_b', 'TX-' + b.hall + 'B', eb, SCEN_REASON);
    b.E('live', 'loading_pct', 'Loading', 'txLoadPct', '%', { digits: 1 });
    b.E('live', 'voltage_ll', 'Secondary voltage', 'voltageLL', 'V', { digits: 0 });
    b.S('live', 'winding_c', 'Winding temperature', { value: 95, text: '95 °C class F at design load' }, 6, '°C');
    b.S('live', 'secondary_v', 'Secondary measured', { field: 'voltageLL' }, 3, 'V', { digits: 0 });
    b.E('capacity', 'unit_mva', 'Unit rating', 'txRatingMVA', 'MVA', { digits: 1 });
    b.E('capacity', 'per_feed', 'Units per feed per hall', 'txPerFeedHall', '', { digits: 0 });
    b.E('capacity', 'total', 'Campus total', 'txTotal', '', { digits: 0 });
    b.D('capacity', 'ratio', 'Ratio / impedance', '20/0.4 kV · Zk 6 % · Dyn11', SPEC('transformer ratio and impedance'));
    b.chip(ea === 'energized' && eb === 'energized' ? 'NORMAL' : 'DEGRADED', ea === 'energized' && eb === 'energized' ? 'normal' : ea === 'fault' || eb === 'fault' ? 'fault' : 'standby');
    if (ea === 'fault') { b.alarm({ tag: 'TX-' + b.hall + 'A', point: 'PROT', severity: 'critical', message: 'Transformer A protection trip', system: 'electrical', currentState: 'fault' }); }
    if (eb === 'fault') { b.alarm({ tag: 'TX-' + b.hall + 'B', point: 'PROT', severity: 'critical', message: 'Transformer B protection trip', system: 'electrical', currentState: 'fault' }); }
    b.dep('upstream', 'sld-rmu:dh' + pad2(b.hall), 'RMU-' + b.hall); b.dep('downstream', 'sld-msb:dh' + pad2(b.hall), 'MSB-' + b.hall + 'A/B');
    b.trend('winding_c', 'Winding temperature', '°C', { value: 95 }, 6);
    b.S('maint', 'tap', 'Tap position', { value: 0, text: 'tap 0 (±2.5 % × 2 OCTC)' }, 0.4, '', { digits: 0 });
    b.tier2('mimic', ['tx', b.hall]);
  });
  def('sld-msb', { kind: 'engine', label: 'Main switchboard', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'MSB-' + b.hall + 'A/B — ' + hallTag(b.hall);
    var ea = feedEdgeState(ctx, 'A', 'MSB'), eb = feedEdgeState(ctx, 'B', 'MSB');
    var ata = electricalState(ctx, 'ATS-A', 'normal'), atb = electricalState(ctx, 'ATS-B', 'normal');
    b.ST('live', 'msb_a', 'MSB-' + b.hall + 'A', ea, SCEN_REASON); b.ST('live', 'msb_b', 'MSB-' + b.hall + 'B', eb, SCEN_REASON);
    b.ST('live', 'ats_a', 'ATS A', ata, SCEN_REASON); b.ST('live', 'ats_b', 'ATS B', atb, SCEN_REASON);
    b.E('live', 'it_hall_kw', 'Hall IT load', 'itHall', 'kW', { digits: 0 });
    b.E('live', 'voltage_ll', 'Bus voltage', 'voltageLL', 'V', { digits: 0 });
    b.E('live', 'power_factor', 'Power factor', 'powerFactor', '', { digits: 2 });
    b.E('live', 'group_current', 'RPP group current', 'reqCurrentA', 'A', { digits: 0 });
    b.S('live', 'v_l1', 'L1 voltage', { field: 'voltageLL' }, 3, 'V', { digits: 0 });
    b.S('live', 'i_l1', 'L1 current', { field: 'reqCurrentA' }, 40, 'A', { digits: 0 });
    b.E('capacity', 'busway_a', 'Busway trunk', 'buswayA', 'A', { digits: 0 });
    b.D('capacity', 'form', 'Board', 'Form 4b, LV tie normally open', SPEC('switchboard form and tie configuration'));
    b.chip(ea === 'energized' && eb === 'energized' ? 'NORMAL' : 'DEGRADED', ea === 'energized' && eb === 'energized' ? 'normal' : 'standby');
    b.dep('upstream', 'sld-tx:dh' + pad2(b.hall), 'Transformers'); b.dep('downstream', 'sld-ups-a:dh' + pad2(b.hall), 'UPS-' + b.hall + 'A');
    b.trend('v_l1', 'L1 voltage', 'V', { field: 'voltageLL' }, 3, { digits: 0 });
    b.S('maint', 'thd_pct', 'Voltage THD', { value: 1.8, text: '1.8 % THDv class' }, 0.3, '%', { digits: 2, min: 0 });
    b.tier2('mimic', ['msb', b.hall]);
  });
  function upsClass(feed) {
    return function (b, ctx) {
      var key = 'UPS-' + feed, st = electricalState(ctx, key, 'online');
      b.title = 'UPS-' + b.hall + feed + ' — ' + hallTag(b.hall);
      var mode = st === 'online' ? 'online' : st === 'bypass' ? 'bypass' : st === 'maintenance' ? 'maintenance' : 'fault';
      b.ST('live', 'mode', 'Mode', mode, SCEN_REASON);
      b.E('live', 'load_pct', 'Loading (failover)', 'upsLoadPct', '%', { digits: 1 });
      b.E('live', 'load_normal_pct', 'Loading (normal, 2N share)', 'upsLoadNormalPct', '%', { digits: 1 });
      b.E('live', 'it_hall_kw', 'Protected load', 'itHall', 'kW', { digits: 0 });
      b.S('live', 'in_v', 'Input voltage', { field: 'voltageLL' }, 3, 'V', { digits: 0 });
      b.S('live', 'out_v', 'Output voltage', { field: 'voltageLL' }, 1, 'V', { digits: 0 });
      b.S('live', 'dc_bus_v', 'DC bus', { value: 480, text: '480 VDC battery bus class' }, 4, 'V', { digits: 0 });
      b.S('live', 'eff_pct', 'Efficiency', { value: 96.3, text: '96.3 % double-conversion class' }, 0.2, '%', { digits: 2 });
      b.E('capacity', 'frame_kw', 'Frame rating', 'upsRatingKW', 'kW', { digits: 0 });
      b.E('capacity', 'frames_per_feed', 'Frames per feed per hall', 'upsFramesPerFeedHall', '', { digits: 0 });
      b.E('capacity', 'battery_kwh', 'Battery energy per hall', 'batteryPerHall', 'kWh', { digits: 0 });
      b.chip(mode.toUpperCase(), mode === 'online' ? 'normal' : mode === 'bypass' ? 'standby' : 'fault');
      if (mode !== 'online') { b.alarm({ tag: key, point: 'MODE', severity: mode === 'bypass' ? 'high' : 'critical', message: 'UPS ' + feed + ' on ' + mode, system: 'electrical', currentState: mode, previousState: 'online' }); }
      b.dep('upstream', 'sld-msb:dh' + pad2(b.hall), 'MSB-' + b.hall + feed); b.dep('downstream', 'sld-busway:dh' + pad2(b.hall), 'Busway ' + feed);
      b.related.push('battery-' + feed.toLowerCase() + ':dh' + pad2(b.hall));
      b.trend('out_v', 'Output voltage', 'V', { field: 'voltageLL' }, 1, { digits: 0 });
      b.S('maint', 'fan_hours', 'Fan run hours', { value: 12000, text: '12,000 h class' }, 300, 'h', { digits: 0, period: 400 });
      b.tier2('mimic', ['ups-' + feed.toLowerCase(), b.hall]);
    };
  }
  def('sld-ups-a', { kind: 'engine', label: 'UPS A', system: 'electrical', tier2: 'mimic' }, upsClass('A'));
  def('sld-ups-b', { kind: 'engine', label: 'UPS B', system: 'electrical', tier2: 'mimic' }, upsClass('B'));
  function batteryClass(feed) {
    return function (b, ctx) {
      var st = electricalState(ctx, 'UPS-' + feed, 'online'), mode = st === 'online' ? 'float' : st === 'bypass' ? 'float' : 'discharge';
      b.title = 'BAT-' + b.hall + feed + ' — ' + hallTag(b.hall);
      b.ST('live', 'mode', 'Battery mode', mode, SCEN_REASON);
      b.E('live', 'energy_kwh', 'Energy per hall', 'batteryPerHall', 'kWh', { digits: 0 });
      b.S('live', 'soc_pct', 'State of charge', { value: 98, text: '98 % float' }, 1.5, '%', { digits: 0, max: 100 });
      b.S('live', 'dc_v', 'String voltage', { value: 480, text: '480 VDC class' }, 4, 'V', { digits: 0 });
      b.S('live', 'cell_c', 'Cell temperature', { value: 27, text: '27 °C battery room' }, 1.5, '°C');
      b.E('capacity', 'frame_kw', 'Supported frame', 'upsRatingKW', 'kW', { digits: 0 });
      b.D('capacity', 'autonomy', 'Autonomy', '10 min at rated load', SPEC('battery autonomy'));
      b.chip(mode.toUpperCase(), mode === 'float' ? 'normal' : 'fault');
      b.dep('upstream', 'sld-ups-' + feed.toLowerCase() + ':dh' + pad2(b.hall), 'UPS-' + b.hall + feed);
      b.trend('soc_pct', 'State of charge', '%', { value: 98 }, 1.5, { digits: 0 });
      b.S('maint', 'cycles', 'Cycles', { value: 120, text: '120 cycles class' }, 4, '', { digits: 0, period: 400 });
      b.tier2('bat', [feed, b.hall]);
    };
  }
  def('battery-a', { kind: 'engine', label: 'Battery A', system: 'electrical', tier2: 'bat' }, batteryClass('A'));
  def('battery-b', { kind: 'engine', label: 'Battery B', system: 'electrical', tier2: 'bat' }, batteryClass('B'));
  def('sld-busway', { kind: 'engine', label: 'Busway + RPP groups', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'BW-' + b.hall + 'A/B — ' + hallTag(b.hall);
    var ba = electricalState(ctx, 'BUSWAY-A', 'normal'), bb = electricalState(ctx, 'BUSWAY-B', 'normal');
    var ea = feedEdgeState(ctx, 'A', 'BUSWAY'), eb = feedEdgeState(ctx, 'B', 'BUSWAY');
    b.ST('live', 'bw_a', 'Busway A', ea, SCEN_REASON); b.ST('live', 'bw_b', 'Busway B', eb, SCEN_REASON);
    b.E('live', 'trunk_a', 'Trunk rating', 'buswayA', 'A', { digits: 0 });
    b.E('live', 'loading_pct', 'Trunk loading', 'buswayLoadPct', '%', { digits: 0 });
    b.E('live', 'group_current', 'Group current', 'reqCurrentA', 'A', { digits: 0 });
    b.S('live', 'i_a', 'Feed A current', { field: 'reqCurrentA' }, 40, 'A', { digits: 0 });
    b.S('live', 'temp_c', 'Busduct temperature', { value: 55, text: '55 °C class at rated load' }, 4, '°C');
    b.E('capacity', 'groups', 'RPP groups per feed', 'rackGroups', '', { digits: 0 });
    b.E('capacity', 'racks_per_group', 'Racks per group', 'racksPerGroup', '', { digits: 0 });
    b.E('capacity', 'group_kw', 'Group load', 'groupKw', 'kW', { digits: 0 });
    b.E('capacity', 'rpp_per_hall', 'RPP per hall', 'rppPerHall', '', { digits: 0 });
    b.chip(ea === 'energized' && eb === 'energized' ? 'NORMAL' : 'DEGRADED', ea === 'energized' && eb === 'energized' ? 'normal' : ea === 'fault' || eb === 'fault' ? 'fault' : 'standby');
    if (ea === 'fault' || ba === 'tripped') { b.alarm({ tag: 'BW-' + b.hall + 'A', point: 'FEEDER', severity: 'critical', message: 'Busway A feeder trip — racks on feed B only', system: 'electrical', currentState: 'fault' }); }
    b.dep('upstream', 'sld-ups-a:dh' + pad2(b.hall), 'UPS-' + b.hall + 'A/B'); b.dep('downstream', 'rack-psu:1', 'Rack power shelves');
    b.trend('i_a', 'Feed A current', 'A', { field: 'reqCurrentA' }, 40, { digits: 0 });
    b.S('maint', 'joint_c', 'Joint IR scan (max)', { value: 48, text: '48 °C class' }, 3, '°C');
    b.tier2('mimic', ['busway', b.hall]);
  });
  def('sld-rack-psu', { kind: 'engine', label: 'Rack power', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'Rack power — ' + hallTag(b.hall);
    b.E('live', 'racks', 'Racks', 'racksPerHall', '', { digits: 0 });
    b.E('live', 'rack_kw', 'Rack IT', 'kwPerRack', 'kW', { digits: 0 });
    b.E('live', 'feed_a', 'Rack feed current', 'rackFeedA', 'A', { digits: 0 });
    b.E('live', 'rack_it_hall', 'Rack IT per hall', 'rackItHallKw', 'kW', { digits: 0 });
    b.S('live', 'psu_c', 'PSU inlet', { plane: 'p10_rack_inlet_c' }, 2, '°C');
    rackCommon(b, ctx);
    b.dep('upstream', 'sld-busway:dh' + pad2(b.hall), 'Busway / RPP'); b.dep('downstream', 'rack-psu:1', 'Power shelves');
    b.trend('psu_c', 'PSU inlet', '°C', { plane: 'p10_rack_inlet_c' }, 2);
    b.tier2('mimic', ['rack-psu', b.hall]);
  });
  def('sld-cooling', { kind: 'engine', label: 'Cooling loads', system: 'electrical', tier2: 'mimic' }, function (b, ctx) {
    b.title = 'Cooling electrical loads — ' + hallTag(b.hall);
    b.E('live', 'cooling_kwe', 'Cooling kWe per hall', 'pb_cooling', 'kWe', { digits: 0 });
    b.E('live', 'chiller_kwe', 'Chillers', 'pb_chiller', 'kWe', { digits: 0 });
    b.E('live', 'pumps_kwe', 'Pumps', 'pb_pumps', 'kWe', { digits: 0 });
    b.E('live', 'fans_kwe', 'Fans', 'pb_fans', 'kWe', { digits: 0 });
    b.E('live', 'aux_kwe', 'Auxiliary', 'pb_aux', 'kWe', { digits: 0 });
    b.E('capacity', 'cdu_installed', 'CDUs per hall', 'cduInstalled', '', { digits: 0 });
    b.E('capacity', 'crah_installed', 'CRAHs per hall', 'crahInstalled', '', { digits: 0 });
    b.ST('live', 'feed', 'ATS-backed feed', 'energized', SCEN_REASON);
    b.dep('upstream', 'sld-msb:dh' + pad2(b.hall), 'MSB (ATS-backed section)'); b.dep('downstream', 'cdu:1', 'CDU pumps (UPS-fed)');
    b.trend('cooling_kwe', 'Cooling kWe', 'kWe', { field: 'pb_cooling' }, 0, { digits: 0 });
    b.tier2('mimic', ['cooling', b.hall]);
  });

  /* facility services */
  def('stp', { kind: 'authored', label: 'STP', system: 'civil', tier2: 'stp' }, function (b, ctx) {
    var cs = coolingScenario(ctx);
    b.title = 'Sewage treatment plant';
    b.S('live', 'inlet_m3h', 'Inlet flow', { value: 6, text: '6 m³/h design inflow' }, 1, 'm³/h', { digits: 1, min: 0 });
    b.S('live', 'ph', 'Inlet pH', { value: 7.2, text: '7.2 pH domestic effluent' }, 0.3, '', { digits: 2 });
    b.S('live', 'do_mgl', 'Aeration DO', { value: SP('stp/do_mgl'), text: SPT('stp/do_mgl') + ' aeration setpoint' }, 0.4, 'mg/L', { digits: 2, min: 0 });
    b.ST('live', 'blower_1', 'Blower 1', cs.stpBlowerDuty === 1 ? 'run' : 'stby', COOL_REASON); b.ST('live', 'blower_2', 'Blower 2', cs.stpBlowerDuty === 2 ? 'run' : 'stby', COOL_REASON);
    b.D('capacity', 'capacity', 'Design capacity', '50 m³/day SBR', SPEC('STP sizing'));
    b.trend('do_mgl', 'Aeration DO', 'mg/L', { value: 2.5 }, 0.4, { digits: 2 });
    b.S('maint', 'uv_pct', 'UV intensity', { value: 85, text: '85 % lamp output' }, 5, '%', { digits: 0, max: 100 });
    b.tier2('stp', []);
  });
  def('ahu', { kind: 'authored', label: 'AHU', system: 'hvac', tier2: 'ahu' }, function (b, ctx) {
    b.title = 'MMR air-handling unit';
    b.S('live', 'supply_c', 'Supply air', { value: SP('ahu/supply_c'), text: SPT('ahu/supply_c') + ' MMR supply setpoint' }, 1, '°C');
    b.S('live', 'return_c', 'Return air', { value: 25, text: '25 °C MMR return' }, 1, '°C');
    b.S('live', 'fan_pct', 'Fan speed', { value: 70, text: '70 % design speed' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'valve_pct', 'CHW valve', { value: 55, text: '55 % design opening' }, 10, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'unit_state', 'Unit', 'run', COOL_REASON);
    b.D('capacity', 'capacity', 'Capacity', '2 × 150 kW (Carrier 39HQ class)', SPEC('AHU sizing'));
    b.dep('upstream', 'chiller:1', 'CHW plant');
    b.trend('supply_c', 'Supply air', '°C', { value: 18 }, 1);
    b.S('maint', 'filter_dp', 'Filter ΔP', { value: 110, text: '110 Pa clean filter' }, 25, 'Pa', { digits: 0, min: 0 });
    b.tier2('ahu', []);
  });
  def('room', { kind: 'authored', label: 'Room', system: 'building', tier2: null }, function (b, ctx, id) {
    b.title = 'Room — ' + id;
    b.D('live', 'grid', 'Building plate', 'engine plate: core + hall + electrical wing by two halls + spine', 'the plate dimensions are engine outputs (site.plate_length_m, site.plate_width_m); the room zoning inside it is page-authored');
    b.S('live', 'temp_c', 'Room temperature', { value: SP('room/temp_c'), text: SPT('room/temp_c') + ' support-room setpoint' }, 1, '°C');
    b.S('live', 'rh_pct', 'Relative humidity', { value: SP('room/rh_pct'), text: SP('room/rh_pct') + ' % RH setpoint' }, 6, '%', { digits: 0 });
    b.trend('temp_c', 'Room temperature', '°C', { value: 24 }, 1);
  });
  def('roof-dry-cooler-bank', { kind: 'engine', label: 'Roof dry-cooler bank', system: 'cooling', tier2: 'dryCooler' }, CLASSES['dry-cooler'].build);

  /* network */
  function netCommon(b, ctx) {
    b.E('capacity', 'leaves', 'Leaf switches per hall', 'leavesPerHall', '', { digits: 0 });
    b.E('capacity', 'switches', 'Switches per hall', 'switchesPerHall', '', { digits: 0 });
    b.E('capacity', 'fabric_pbs', 'Fabric bandwidth (facility)', 'fabricPbs', 'Pb/s', { digits: 1 });
  }
  def('net-spine', { kind: 'engine', label: 'Spine switch', system: 'network', tier2: 'net' }, function (b, ctx, id) {
    b.title = 'Spine ' + id + ' — Quantum-X800 class';
    b.S('live', 'util_pct', 'Uplink utilisation', { value: 72, text: '72 % training-load class' }, 10, '%', { digits: 0, min: 0, max: 100 });
    b.S('live', 'link_gbps', 'Busiest port', { value: 780, text: '780 Gb/s on an 800G port' }, 15, 'Gb/s', { digits: 0, max: 800 });
    b.ST('live', 'links', 'Links', 'up', 'link state is declared all-up for the training fabric until the network redesign adds a fault table (Track A §A7)');
    b.D('capacity', 'radix', 'Radix', '64 × 800G ports', 'switch radix is the PUBLISHED Quantum-X800 Q3400 figure used as a label (Track A §A5)');
    netCommon(b, ctx);
    b.tier2('net', ['spine', String(id)]);
    b.dep('downstream', 'net-leaf:1', 'Leaf switches');
    b.trend('util_pct', 'Uplink utilisation', '%', { value: 72 }, 10, { digits: 0 });
    b.S('maint', 'optic_c', 'Optics temperature', { value: 52, text: '52 °C OSFP class' }, 3, '°C');
  });
  def('net-leaf', { kind: 'engine', label: 'Leaf switch', system: 'network', tier2: 'net' }, function (b, ctx, id) {
    b.title = 'Leaf ' + id + ' — rail-aligned';
    b.S('live', 'util_pct', 'Downlink utilisation', { value: 68, text: '68 % training-load class' }, 10, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'links', 'Links', 'up', 'link state is declared all-up for the training fabric until the network redesign adds a fault table (Track A §A7)');
    netCommon(b, ctx);
    b.tier2('net', ['leaf', String(id)]);
    b.dep('upstream', 'net-spine:1', 'Spines'); b.dep('downstream', 'rack-ns:1', 'Rack NIC rail');
    b.trend('util_pct', 'Downlink utilisation', '%', { value: 68 }, 10, { digits: 0 });
    b.S('maint', 'optic_c', 'Optics temperature', { value: 50, text: '50 °C OSFP class' }, 3, '°C');
  });
  def('net-domain', { kind: 'engine', label: 'NVLink domain', system: 'network', tier2: 'net' }, function (b, ctx, id) {
    b.title = 'NVLink domain (rack) ' + id;
    b.E('live', 'domain_tbs', 'Domain bandwidth', 'nvlinkDomainTBs', 'TB/s', { digits: 0 });
    b.E('live', 'gpu_per_rack', 'GPUs', 'gpuPerRack', '', { digits: 0 });
    b.S('live', 'util_pct', 'NVLink utilisation', { value: 82, text: '82 % all-reduce class' }, 8, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'links', 'Lanes', 'up', 'lane state is declared all-up until the network redesign adds a fault table (Track A §A7)');
    netCommon(b, ctx);
    b.tier2('net', ['domain', String(id)]);
    b.dep('upstream', 'net-leaf:1', 'Leaf rail'); b.dep('downstream', 'rack-ns:1', 'NVSwitch trays');
    b.trend('util_pct', 'NVLink utilisation', '%', { value: 82 }, 8, { digits: 0 });
  });
  def('net-oob', { kind: 'authored', label: 'OOB management', system: 'network', tier2: null }, function (b, ctx) {
    b.title = 'Out-of-band management';
    b.D('live', 'tor', 'ToR uplink', '25 GbE per rack pair', SPEC('OOB link speed'));
    b.D('live', 'bmc', 'BMC', '1 GbE per tray, Redfish', SPEC('BMC link'));
    b.S('live', 'cpu_pct', 'Controller CPU', { value: 22, text: '22 % idle-class management load' }, 6, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'reach', 'Reachability', 'up', 'declared all-reachable in the simulation (Track A §A7 network redesign pending)');
    netCommon(b, ctx);
    b.trend('cpu_pct', 'Controller CPU', '%', { value: 22 }, 6, { digits: 0 });
  });

  /* v2.13.0 §A7 — the three views the Network tab was split into. Core switches complete the
     three-tier fabric the engine already computes; WAN edge and security zones are page-authored
     architecture (no engine parameter exists for either) and every row says so. */
  var WAN_SPEC = 'corporate / DC-internet sizing is a page-authored traffic study for this campus — conv of dataset refresh, checkpoint replication, artifact distribution and ops telemetry; dcai-engine.js publishes compute and fabric quantities, never a WAN demand (Track A §A7)';
  var ZONE_SPEC = 'security zoning, conduit policy and SL-T targets are a page-authored IEC 62443 architecture for this campus; the engine publishes no security quantity (Track A §A7)';
  def('net-core', { kind: 'engine', label: 'Core switch', system: 'network', tier2: 'net' }, function (b, ctx, id) {
    b.title = 'Core ' + id + ' — tier-3 switch';
    b.E('live', 'cores', 'Core switches per hall', 'coresPerHall', '', { digits: 0 });
    b.S('live', 'util_pct', 'Uplink utilisation', { value: 58, text: '58 % training-load class' }, 10, '%', { digits: 0, min: 0, max: 100 });
    b.ST('live', 'links', 'Links', 'up', 'link state is declared all-up for the training fabric until a fault table exists (Track A §A7)');
    b.E('capacity', 'spine_core_links', 'Spine to core links', 'spineCoreLinks', '', { digits: 0 });
    b.E('capacity', 'radix', 'Leaf-class radix', 'leafRadix', 'ports', { digits: 0 });
    b.D('capacity', 'oversub', 'Tier-3 oversubscription', '2:1 (spine 96 down / 48 up)', 'the port split is an ADOPTED model leaf (fabric.spineDownPorts / spineUpPorts) with no registry id of its own (Track A §A7)');
    netCommon(b, ctx);
    b.tier2('net', ['core', String(id)]);
    b.dep('downstream', 'net-spine:1', 'Spine switches');
    b.trend('util_pct', 'Uplink utilisation', '%', { value: 58 }, 10, { digits: 0 });
  });
  def('net-wan', { kind: 'authored', label: 'WAN / internet edge', system: 'network', tier2: null }, function (b, ctx, id) {
    b.title = 'WAN edge — ' + (id || 'border');
    b.D('live', 'committed', 'Committed transit', '800 Gb/s (2 carriers, diverse entry)', WAN_SPEC);
    b.D('live', 'installed', 'Installed capacity', '4.8 Tb/s (6 × 800G)', WAN_SPEC);
    b.D('live', 'peak', 'Modelled peak demand', '576 Gb/s', WAN_SPEC);
    b.ST('live', 'state', 'Session state', 'up', 'BGP session state is declared established in the simulation (Track A §A7)');
    b.D('capacity', 'survivable', 'Single-carrier loss', '400 Gb/s committed survives — demand exceeds it, so peak sheds to the replication queue', WAN_SPEC);
    b.D('capacity', 'scrub', 'DDoS scrubbing', 'always-on, carrier-side', WAN_SPEC);
    /* no tier-2 (PRD-DCAI-LIVING-PLANT A0, owner C10): this item has no drawing of its own yet, and a modal never
       redraws the sheet the click came from — the click opens the inspector until the internal drawing lands (A2b) */
    b.trend('util_pct', 'Committed utilisation', '%', { value: 72 }, 6, { digits: 0 });
    b.D('maint', 'review', 'Contract review', 'demand model re-run per training-fleet change', WAN_SPEC);
  });
  /* A conduit of the IEC 62443 zoning (PRD-DCAI-LIVING-PLANT A0, owner C4 "kasih modal firewall … yang block-block
     itu"): every row is read from the page's own zoning model (ZONES[k].outb / enf / never) — the same strings the
     zone table prints. Nothing here is a firewall measurement; the page has none. */
  var ZONE_ORDER = ['Z-EXT', 'Z4', 'Z3', 'ZF', 'ZM', 'Z2', 'Z1', 'Z0'];
  function conduitOf(id) {
    var Z = root && root.ZONES, cid = String(id || '').toUpperCase(), hit = null;
    if (!Z) return null;
    ZONE_ORDER.forEach(function (k, i) { var z = Z[k], m = z && /^(C\d+)\s*·\s*([^·]+)(?:·\s*(.+))?$/.exec(z.outb || '');
      if (m && m[1] === cid && Z[ZONE_ORDER[i + 1]]) hit = { id: cid, from: k, to: ZONE_ORDER[i + 1], zf: z, zt: Z[ZONE_ORDER[i + 1]], protocol: m[2].trim(), rule: (m[3] || '').trim() }; });
    return hit;
  }
  def('net-conduit', { kind: 'authored', label: 'Zone conduit', system: 'network', tier2: 'conduit' }, function (b, ctx, id) {
    var c = conduitOf(id);
    b.title = 'Conduit ' + String(id || '').toUpperCase();
    if (!c) {   // no page zoning in reach (a Node test, or an id that is not a conduit): say what the class is, claim nothing else
      b.D('live', 'model', 'Zoning model', 'IEC 62443 zones and conduits', ZONE_SPEC);
      b.ST('live', 'state', 'Policy state', 'up', 'conduit policy is declared enforced in the simulation; no live firewall telemetry exists (Track A §A7)');
      b.tier2('conduit', [String(id || 'C1').toUpperCase()]);
      return;
    }
    b.title = 'Conduit ' + c.id + ' — ' + c.from + ' to ' + c.to;
    b.D('live', 'from', 'From zone', c.from + ' · ' + c.zf.name + ' (' + c.zf.slt + ')', ZONE_SPEC);
    b.D('live', 'to', 'To zone', c.to + ' · ' + c.zt.name + ' (' + c.zt.slt + ')', ZONE_SPEC);
    b.D('live', 'protocol', 'Allowed protocol', c.protocol, ZONE_SPEC);
    if (c.rule) b.D('live', 'rule', 'Direction and condition', c.rule, ZONE_SPEC);
    b.ST('live', 'state', 'Policy state', 'up', 'conduit policy is declared enforced in the simulation; no live firewall telemetry exists (Track A §A7)');
    b.D('capacity', 'enforcement', 'Enforcement point', c.zt.enf, ZONE_SPEC);
    b.D('capacity', 'refused_from', 'Refused from ' + c.from, c.zf.never, ZONE_SPEC);
    b.D('capacity', 'refused_to', 'Refused from ' + c.to, c.zt.never, ZONE_SPEC);
    b.D('maint', 'review', 'Conduit review', 'per architecture change; rule-base audit is out of scope here', ZONE_SPEC);
    b.dep('upstream', 'net-zone:' + c.from, c.from); b.dep('downstream', 'net-zone:' + c.to, c.to);
    b.tier2('conduit', [c.id]);
  });
  def('net-zone', { kind: 'authored', label: 'Security zone', system: 'network', tier2: null }, function (b, ctx, id) {
    b.title = 'Security zone ' + (id || '');
    b.D('live', 'model', 'Zoning model', 'IEC 62443 zones and conduits', ZONE_SPEC);
    b.ST('live', 'state', 'Policy state', 'up', 'conduit policy is declared enforced in the simulation; no live firewall telemetry exists (Track A §A7)');
    b.E('live', 'dpus', 'Host-boundary enforcement points', 'dpusFacility', '', { digits: 0 });
    b.D('capacity', 'slt', 'Target security level', 'SL-T per zone, drawn on the zone block', ZONE_SPEC);
    b.D('capacity', 'conduits', 'Conduits', 'every crossing is a named conduit with a protocol and a direction', ZONE_SPEC);
    b.D('maint', 'review', 'Zone review', 'per architecture change; SL-A verification is out of scope here', ZONE_SPEC);
  });

  /* fire */
  function fireState(ctx, zone) {
    var f = ctx.fire; if (!f) { return 'normal'; }
    if (f.zones && zone != null && f.zones[zone]) { return f.zones[zone].state || 'normal'; }
    if (f.zoneId && (zone == null || String(f.zoneId) === String(zone))) { return f.stage || 'alarm'; }
    return zone == null && f.stage ? f.stage : 'normal';
  }
  function firePointsApi() {
    if (root && root.RZDatahallAIFirePoints) { return root.RZDatahallAIFirePoints; }
    if (typeof require === 'function') { try { return require('./fire-points.js'); } catch (e) { return null; } }
    return null;
  }
  var INV_CACHE = { key: null, inv: null };
  function fireInventory(ctx) {
    var F = firePointsApi(); if (!F) { return null; }
    var A = ctx.adapter || {};
    var g = { halls: finite(A.halls) ? A.halls : 4, hallLengthM: A.hallLengthM, hallWidthM: A.hallWidthM, rackRows: A.rackRows, leakZonesPerHall: 24 };
    var key = JSON.stringify(g);
    if (INV_CACHE.key !== key) { INV_CACHE.key = key; INV_CACHE.inv = F.buildInventory(g); }
    return INV_CACHE.inv;
  }
  function hallPrefix(ctx, id) { var m = /^DH-(\d\d)/.exec(String(id)); return m ? 'DH-' + m[1] : 'DH-' + (ctx.hall < 10 ? '0' : '') + ctx.hall; }
  function firePointOf(ctx, id) { var f = ctx.fire; return f && f.points && f.points[id] ? f.points[id] : null; }
  var AGENT_LABEL_FALLBACK = 'clean-agent suppression — project selection pending (FK-5-1-12 candidate)';
  function agentLabel() { var F = firePointsApi(); return F && F.AGENT_LABEL ? F.AGENT_LABEL : AGENT_LABEL_FALLBACK; }
  var FIRE_REASON = 'state from the fire cause-and-effect engine (RZDatahallAIFireCauseEffect) for the selected event; normal when no event is set (Track A §A6)';
  var FIRE_SPEC = 'fire-protection design selections are page-authored to NFPA 72 / NFPA 2001 — the engine publishes no fire quantity (Track A §A6)';
  def('fire-facp', { kind: 'scenario', label: 'FACP', system: 'fire', tier2: 'facp' }, function (b, ctx, id) {
    var hp = hallPrefix(ctx, id);
    b.title = 'Fire alarm control panel ' + hp;
    b.ST('live', 'panel', 'Panel', fireState(ctx, null), FIRE_REASON);
    var fs = ctx.fire && ctx.fire.summary ? ctx.fire.summary : null;
    if (fs) {
      b.D('live', 'isolated', 'Isolated points (facility)', String(fs.disabled), 'count of isolated points in the training isolation register of this browser; operator input, not a field reading (Track A §A6)', fs.disabled);
      b.D('live', 'impaired_zones', 'Impaired zones', fs.impairedZones.length ? fs.impairedZones.join(', ') : 'none', 'zones below two independent detection means, derived from the isolation register by the two-means rule (Track A §A6)', fs.impairedZones.length);
      b.ST('live', 'fire_watch', 'Fire watch', fs.fireWatch ? 'active' : 'normal', 'fire watch is raised when a zone is impaired or an isolation expired unrestored (Track A §A6)');
      if (fs.fireWatch) { b.alarm({ severity: 'high', point: 'fire_watch', text: 'Fire watch required — ' + fs.impairedZones.length + ' impaired zone(s), ' + fs.expiredIsolations.length + ' expired isolation(s)', state: 'active' }); b.chip('FIRE WATCH', 'warning'); }
    }
    b.D('capacity', 'model', 'Panel', 'NFS2-3030 class, 640 points, 12 SLC loops', FIRE_SPEC);
    b.S('live', 'batt_v', 'Standby battery', { value: 26.8, text: '26.8 V float' }, 0.2, 'V', { digits: 1 });
    b.dep('downstream', 'fire-zone:' + hp + '-Z01', 'Detection zones');
    b.tier2('facp', [hp]);
    b.trend('batt_v', 'Standby battery', 'V', { value: 26.8 }, 0.2);
  });
  def('fire-vesda', { kind: 'scenario', label: 'VESDA', system: 'fire', tier2: null }, function (b, ctx, id) {
    var hp = hallPrefix(ctx, id), pid = /VD-\d/.test(String(id)) ? (/^DH-/.test(String(id)) ? String(id) : hp + '-' + id) : hp + '-VD-' + id;
    var fp = firePointOf(ctx, pid), inv = fireInventory(ctx), rec = inv ? inv.byId[pid] : null;
    b.title = 'Aspirating detector ' + pid.replace(/^DH-\d\d-/, '') + ' — ' + hp;
    b.S('live', 'obscuration', 'Obscuration', { value: 0.001, text: '0.001 %/m clean-air baseline' }, 0.0008, '%/m', { digits: 4, min: 0 });
    b.ST('live', 'stage', 'Stage', fp ? fp.state : fireState(ctx, null), FIRE_REASON);
    if (fp && fp.isolation) { b.chip(fp.isolation.expired ? 'EXPIRED' : 'ISOLATED', 'warning'); b.alarm({ severity: 'medium', point: 'isolation', text: 'Isolated by ' + fp.isolation.owner + ' — ' + fp.isolation.reason, state: 'inhibited' }); }
    b.D('capacity', 'sampling', 'Sampling', rec ? rec.ports + ' sampling ports over ' + rec.zoneIds.length + ' zones' : '~100 sample points per unit', FIRE_SPEC);
    if (rec) { b.related = rec.zoneIds.map(function (z) { return 'fire-zone:' + z; }); }
    b.dep('upstream', 'fire-facp:' + hp, 'FACP');
    b.trend('obscuration', 'Obscuration', '%/m', { value: 0.001 }, 0.0008, { digits: 4 });
  });
  def('fire-zone', { kind: 'scenario', label: 'Fire zone', system: 'fire', tier2: 'fire' }, function (b, ctx, id) {
    var inv = fireInventory(ctx), hp = hallPrefix(ctx, id);
    var zid = /^DH-\d\d-Z\d\d$/.test(String(id)) ? String(id) : hp + '-Z' + (String(id).length < 2 ? '0' : '') + String(id).replace(/^Z/i, '');
    var zone = inv ? inv.zoneById[zid] : null, zs = ctx.fire && ctx.fire.zones ? ctx.fire.zones[zid] : null;
    b.title = zone ? 'Zone ' + zid.replace(/^DH-\d\d-/, '') + ' ' + zone.name + ' — ' + hp : 'Fire zone ' + id;
    b.ST('live', 'state', 'Zone', zs ? zs.state : fireState(ctx, zid), FIRE_REASON);
    if (zone) {
      b.D('capacity', 'detection', 'Detection means', zone.means.length + ' independent: ' + zone.means.join(', ') + (zone.release ? ' · double-interlock clean-agent release' : ''), FIRE_SPEC, zone.means.length);
      b.D('capacity', 'area', 'Protected area', zone.areaM2 + ' m²', 'zone floor area: a share of the engine hall floor (geometry.hall_length_m × geometry.hall_width_m) or the stated ancillary-room area (Track A §A6)', zone.areaM2);
      if (zs) {
        b.D('live', 'means_available', 'Means available', zs.meansAvailable + ' of ' + zs.meansTotal, 'independent detection means not isolated, from the isolation register by the two-means rule (Track A §A6)', zs.meansAvailable);
        b.ST('live', 'impaired', 'Impairment', zs.impaired ? 'impaired' : 'protected', 'a release zone is IMPAIRED below two independent detection means (Track A §A6)');
        b.ST('live', 'release', 'Release', zs.releaseInhibited ? 'inhibited' : 'armed', 'clean-agent release is inhibited while the zone is impaired; armed otherwise (Track A §A6)');
        b.D('live', 'isolated', 'Isolated points', String(zs.isolatedCount), 'isolated points in this zone from the training isolation register (Track A §A6)', zs.isolatedCount);
        if (zs.impaired) { b.chip('IMPAIRED', 'critical'); b.alarm({ severity: 'high', point: 'impaired', text: 'Zone below two detection means — release inhibited, fire watch required', state: 'active' }); }
        else if (zs.isolatedCount) { b.chip(zs.isolatedCount + ' ISOLATED', 'warning'); }
      }
      b.related = inv.points.filter(function (p) { return p.zoneIds.indexOf(zid) >= 0; }).slice(0, 40).map(function (p) { return 'fire-point:' + p.id; });
      b.tier2('fire', [zid]);   // plain click: the zone's detection schematic (hmi-v2 opener 'fire'); Shift+click keeps the inspector
    } else {
      b.D('capacity', 'detection', 'Detection', 'photo + heat + aspirating, double-interlock release', FIRE_SPEC);
    }
    b.dep('upstream', 'fire-facp:' + hp, 'FACP'); b.dep('downstream', 'fire-cylinder-bank:' + hp, 'Agent cylinders');
    b.S('live', 'temp_c', 'Zone ceiling temperature', { plane: 'p11_air_return_c' }, 1, '°C');
    b.trend('temp_c', 'Ceiling temperature', '°C', { plane: 'p11_air_return_c' }, 1);
  });
  /* a fire interlock (DH-F-103 control module), id = the C&E output system: what the matrix makes it do, and its
     command in the C&E evaluation of the running training event — the run's own event and zone, elapsed seconds,
     runtime rows and release interlocks from the fire workstation. No event running = no command. */
  var ILK_NAME = { ahu_crah: 'AHU / CRAH engineered shutdown', smoke_control: 'Smoke dampers and enclosure isolation', access_control: 'Egress door release',
    elevator: 'Lift recall', zoned_epo: 'Zoned emergency power off', leak_control: 'Leak isolation valve', generator: 'Generator fire sequence', preaction: 'Pre-action valve',
    notification: 'Sounders and strobes', public_address: 'Voice evacuation', fire_brigade: 'Fire brigade link', noc_sms: 'NOC on-call escalation', cctv: 'CCTV bookmark',
    bms_event: 'BMS / DCIM event (monitor only)', clean_agent: 'Clean-agent release' };
  var ILK_REASON = 'command of this output in the cause-and-effect evaluation (RZDatahallAIFireCauseEffect.evaluateEvent) of the running training event; none when no event runs (Track A §A6)';
  var ILK_SPEC = 'cause-and-effect matrix rows (js/datahall-ai/fire-cause-effect.js BASE_ROWS): the immutable training matrix, not measurements (Track A §A6)';
  function interlockCommand(sys) {
    var CE = root && root.RZDatahallAIFireCauseEffect, W = root && root.RZDatahallAIFireWorkstation, ci = W && W.causeEffectInput ? W.causeEffectInput() : null;
    if (!CE || !ci || !ci.running || !ci.eventId || !ci.zoneId) { return null; }
    var ev = { eventId: ci.eventId, zoneId: ci.zoneId, elapsedSeconds: isFinite(ci.elapsedSeconds) ? ci.elapsedSeconds : 0 }, r;
    if (ci.runtimeRows) { ev.runtimeRows = ci.runtimeRows; } if (ci.interlocks) { ev.interlocks = ci.interlocks; }
    try { r = CE.evaluateEvent(ev); } catch (e) { return null; }
    var mine = function (c) { return c.system === sys; }, rowSys = {};
    CE.BASE_ROWS.forEach(function (row) { rowSys[row.id] = row.outputs.map(function (o) { return o.system; }); });
    return { eventId: ci.eventId, zoneId: ci.zoneId, elapsed: ev.elapsedSeconds, due: r.commands.filter(mine), pending: r.pending.filter(mine),
      blocked: r.blocked.filter(function (x) { return (rowSys[x.rowId] || []).indexOf(sys) >= 0; }) };
  }
  def('fire-output', { kind: 'scenario', label: 'Fire interlock', system: 'fire', tier2: null }, function (b, ctx, id) {
    var sys = String(id), CE = root && root.RZDatahallAIFireCauseEffect, hp = hallPrefix(ctx, id);
    b.title = 'Fire interlock — ' + (ILK_NAME[sys] || sys);
    var c = interlockCommand(sys), word = !c ? 'none' : c.blocked.length ? 'blocked' : c.due.length ? 'due' : c.pending.length ? 'pending' : 'none';
    b.ST('live', 'command', 'Command', word, ILK_REASON);
    b.L('live', 'event', 'Event', c ? c.eventId.replace(/_/g, ' ') + ' · ' + c.zoneId : 'none running');
    if (c) {
      c.due.forEach(function (x, i) { b.L('live', 'due_' + i, 'Due', x.action.replace(/_/g, ' ').toLowerCase() + ' · ' + (x.resolvedScope || x.scope)); });
      c.pending.forEach(function (x, i) { b.D('live', 'pending_' + i, 'Pending ' + x.action.replace(/_/g, ' ').toLowerCase(), 'T-' + Math.max(0, x.delaySeconds - c.elapsed) + ' s', 'engineered delay of the matrix row minus the elapsed training time (Track A §A6)', Math.max(0, x.delaySeconds - c.elapsed)); });
      c.blocked.forEach(function (x, i) { b.L('live', 'blocked_' + i, 'Blocked', x.reason); });
      if (c.blocked.length) { b.alarm({ severity: 'critical', point: 'command', text: 'Interlock command blocked — ' + c.blocked[0].reason, state: 'active' }); b.chip('BLOCKED', 'critical'); }
      else if (c.due.length) { b.chip('COMMANDED', 'warning'); }
    }
    if (CE && CE.BASE_ROWS) {
      var outs = []; CE.BASE_ROWS.forEach(function (row) { row.outputs.forEach(function (o) { if (o.system === sys) { outs.push({ row: row, o: o }); } }); });
      b.D('capacity', 'matrix_rows', 'Matrix rows driving it', String(outs.length), ILK_SPEC, outs.length);
      var acts = outs.map(function (x) { return x.o.action.replace(/_/g, ' ').toLowerCase(); }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      b.L('capacity', 'actions', 'Actions', acts.join(' · '));
      if (outs.length) { b.L('capacity', 'authority', 'Authority', outs[0].o.authority + ' · ' + outs[0].o.commandType); }
    }
    b.dep('upstream', 'fire-facp:' + hp, 'FACP');
  });
  def('fire-cylinder-bank', { kind: 'scenario', label: 'Agent cylinders', system: 'fire', tier2: null }, function (b, ctx, id) {
    var hp = hallPrefix(ctx, id), fs = ctx.fire && ctx.fire.summary ? ctx.fire.summary : null;
    b.title = 'Cylinder bank ' + hp + ' — ' + agentLabel();
    b.S('live', 'pressure_bar', 'Cylinder pressure', { value: 42, text: '42 bar charged' }, 0.5, 'bar', { digits: 1 });
    var rel = fs && fs.releaseInhibitedZones.length ? 'inhibited' : fs && /DISCHARGED|LOCKOUT/.test(fs.fire) ? 'discharged' : 'armed';
    b.ST('live', 'release', 'Release', rel, 'release state from the workstation snapshot: inhibited while any zone is impaired, discharged after a release run (Track A §A6)');
    b.D('capacity', 'agent', 'Agent', agentLabel() + ' — 4 × 180 L superpressurised cylinders (indicative); design concentration per NFPA 2001 for the selected agent is pending', FIRE_SPEC);
    b.dep('upstream', 'fire-zone:' + hp + '-Z01', 'Zones');
    b.trend('pressure_bar', 'Cylinder pressure', 'bar', { value: 42 }, 0.5);
  });
  def('fire-mcp', { kind: 'scenario', label: 'Manual call point', system: 'fire', tier2: null }, function (b, ctx, id) {
    var hp = hallPrefix(ctx, id), pid = /^DH-/.test(String(id)) ? String(id) : hp + '-MCP-' + id, fp = firePointOf(ctx, pid), inv = fireInventory(ctx), rec = inv ? inv.byId[pid] : null;
    b.title = (rec ? rec.label : 'Manual call point ' + id) + ' — ' + hp;
    b.ST('live', 'state', 'Call point', fp ? fp.state : 'normal', FIRE_REASON);
    b.S('live', 'loop_v', 'SLC loop voltage', { value: 24, text: '24 VDC addressable loop' }, 0.3, 'V', { digits: 1 });
    b.D('capacity', 'class', 'Device', 'addressable, life-safety point (never isolable)', FIRE_SPEC);
    b.action('isolate', 'Isolate…', 'fireIsolate', [pid], { tone: 'warn', disabled: true, title: 'life-safety point — never isolable' });
    b.dep('upstream', 'fire-facp:' + hp, 'FACP');
  });
  def('fire-epo', { kind: 'scenario', label: 'EPO', system: 'fire', tier2: null }, function (b, ctx, id) {
    var hp = hallPrefix(ctx, id), pid = /^DH-/.test(String(id)) ? String(id) : hp + '-Z09-EPO', fp = firePointOf(ctx, pid), inv = fireInventory(ctx), rec = inv ? inv.byId[pid] : null;
    b.title = (rec ? 'Zoned EPO ' + pid.replace(/^DH-\d\d-/, '') + ' ' + rec.room : 'Emergency power off') + ' — ' + hp;
    b.ST('live', 'state', 'EPO', fp ? fp.state : 'normal', FIRE_REASON);
    b.S('live', 'loop_v', 'Supervised loop', { value: 24, text: '24 VDC supervised loop' }, 0.3, 'V', { digits: 1 });
    b.D('capacity', 'scope', 'Scope', 'electrical-room feeds of the zone only (NFPA 75 §9.4); dual-confirm, logged activation — never a hall-wide IT trip', FIRE_SPEC);
    b.action('isolate', 'Isolate…', 'fireIsolate', [pid], { tone: 'warn', disabled: true, title: 'life-safety point — never isolable' });
    if (rec) { b.dep('upstream', 'fire-zone:' + rec.zoneId, 'Zone'); }
    b.dep('downstream', 'sld-msb:dh' + hp.slice(3), 'MSB feeds');
  });
  /* one addressable point of the workstation inventory (Track A §A6) */
  def('fire-point', { kind: 'scenario', label: 'Fire point', system: 'fire', tier2: null }, function (b, ctx, id) {
    var inv = fireInventory(ctx); if (!inv) { throw new Error('hmi-payloads: fire-points.js not loaded'); }
    var rec = inv.byId[id] || null;
    if (!rec) {
      /* a class probe (id '1' / 'dh01') resolves to the first point of that hall; a real unknown id fails closed */
      var hm = /^(?:dh0?(\d)|(\d))$/i.exec(String(id)), hn = hm ? Number(hm[1] || hm[2]) : NaN;
      if (isFinite(hn) && hn >= 1) { rec = inv.points.filter(function (p) { return p.hall === hn; })[0] || null; }
    }
    if (!rec) { throw new Error('hmi-payloads: unknown fire point ' + id); }
    var F = firePointsApi(), fp = firePointOf(ctx, rec.id), iso = fp ? fp.isolation : null, hp = 'DH-' + (rec.hall < 10 ? '0' : '') + rec.hall;
    b.title = rec.id.replace(/^DH-\d\d-/, '') + ' · ' + rec.label + ' — ' + hp;
    b.ST('live', 'state', 'Point', fp ? fp.state : 'normal', 'point state from the workstation snapshot: isolation register first, then the training scenario stage of its zone (Track A §A6)');
    b.ST('live', 'isolation', 'Isolation', iso ? (iso.expired ? 'expired' : 'isolated') : 'in-service', 'from the training isolation register of this browser (Track A §A6)');
    if (iso) {
      b.D('live', 'owner', 'Isolated by', iso.owner, F.declare('register')); b.D('live', 'reason', 'Reason', iso.reason, F.declare('register'));
      b.D('live', 'expires', 'Expires', iso.expiryId + ' from isolation (tick ' + iso.expiresAtTick + ')' + (iso.expired ? ' — EXPIRED, still isolated' : ''), F.declare('register'), iso.expiresAtTick);
      b.D('live', 'extensions', 'Extensions', iso.extensions + ' of ' + F.MAX_EXTENSIONS, F.declare('register'), iso.extensions);
      b.chip(iso.expired ? 'EXPIRED' : 'ISOLATED', iso.expired ? 'critical' : 'warning');
      b.alarm({ severity: iso.expired ? 'high' : 'medium', point: 'isolation', text: (iso.expired ? 'Isolation expired and not restored — ' : 'Isolated — ') + iso.owner + ': ' + iso.reason, state: iso.expired ? 'active' : 'inhibited' });
    }
    b.D('capacity', 'type', 'Type', rec.typeLabel || F.TYPES[rec.type].label + (rec.means ? ' · ' + F.MEANS[rec.means] : ''), F.declare('inventory'));
    b.D('capacity', 'address', 'Address', rec.loop + ' · ' + rec.address, F.declare('inventory'));
    b.D('capacity', 'room', 'Zone / room', (rec.zoneId ? rec.zoneId.replace(/^DH-\d\d-/, '') + ' ' : '') + rec.room, F.declare('inventory'));
    b.D('capacity', 'life_safety', 'Class', rec.lifeSafety ? 'life-safety point — never isolable' : 'isolable with owner, reason and expiry', F.declare('register'));
    b.S('live', 'loop_v', 'Loop voltage', { value: 24, text: '24 VDC addressable loop' }, 0.3, 'V', { digits: 1 });
    b.D('maint', 'last_test', 'Last functional test', rec.lastTestAt, F.declare('lastTest'));
    if (rec.zoneId) { b.dep('upstream', 'fire-zone:' + rec.zoneId, 'Zone ' + rec.zoneId.replace(/^DH-\d\d-/, '')); }
    b.dep('upstream', 'fire-facp:' + hp, 'FACP ' + hp);
    if (rec.isolable && !iso) { b.action('isolate', 'Isolate…', 'fireIsolate', [rec.id], { tone: 'warn' }); }
    else if (iso) { b.action('restore', 'Restore', 'fireRestore', [rec.id]); b.action('extend', 'Extend…', 'fireExtend', [rec.id], { disabled: iso.extensions >= F.MAX_EXTENSIONS, title: iso.extensions >= F.MAX_EXTENSIONS ? 'extension limit reached — restore and re-isolate' : null }); }
    else { b.action('isolate', 'Isolate…', 'fireIsolate', [rec.id], { tone: 'warn', disabled: true, title: 'life-safety point — never isolable' }); }
    b.trend('loop_v', 'Loop voltage', 'V', { value: 24 }, 0.3, { digits: 1 });
  });
  /* BMS */
  var BMS_SPEC = 'BMS point counts, protocol labels and controller ratings are page-authored architecture figures, not engine quantities (Track A §A5)';
  /* v2.14.0 §item-6 — the BMS tab had four clickable classes and a drawing whose servers, ring
     switches and application tiles carried no hook at all, so most of the architecture opened
     nothing. Every layer now has a class, and every class opens a tier-2 detail modal. */
  var BMS_MONITOR_ONLY = 'the BMS/DCIM layer on this cockpit is MONITOR-ONLY: it reads the facility, it issues no command. Control authority stays with the FACP, the PLC/DDC layer and the plant controllers themselves (Track A §A5)';
  function bmsClass(label, kind) {
    return function (b, ctx, id) {
      b.title = label + ' ' + id;
      b.S('live', 'cpu_pct', 'CPU', { value: 28, text: '28 % class' }, 8, '%', { digits: 0, min: 0, max: 100 });
      b.S('live', 'uptime_d', 'Uptime', { value: 180, text: '180 d since last restart' }, 0, 'd', { digits: 0 });
      b.ST('live', 'state', 'Node', 'up', 'node state is declared up in the simulation (Track A §A5)');
      b.D('capacity', 'protocols', 'Protocols', 'BACnet/IP · Modbus TCP · IEC 61850 · SNMP v3', BMS_SPEC);
      b.D('capacity', 'authority', 'Command authority', 'monitor-only — no write path from this cockpit', BMS_MONITOR_ONLY);
      b.trend('cpu_pct', 'CPU', '%', { value: 28 }, 8, { digits: 0 });
      if (kind !== 'app' && kind !== 'field') b.tier2('bms', [kind, String(id)]);   // an application or a field group has no drawing of its own yet (A0, C10): inspector
    };
  }
  def('bms-server', { kind: 'authored', label: 'BMS server', system: 'bms', tier2: 'bms' }, bmsClass('BMS server', 'server'));
  def('bms-controller', { kind: 'authored', label: 'DDC controller', system: 'bms', tier2: 'bms' }, bmsClass('Controller', 'controller'));
  def('bms-network', { kind: 'authored', label: 'BMS network', system: 'bms', tier2: 'bms' }, bmsClass('Network segment', 'network'));
  def('bms-gateway', { kind: 'authored', label: 'Protocol gateway', system: 'bms', tier2: 'bms' }, bmsClass('Gateway', 'gateway'));
  def('bms-field', { kind: 'authored', label: 'Field device group', system: 'bms', tier2: null }, bmsClass('Field group', 'field'));
  def('bms-ldc', { kind: 'authored', label: 'Local display controller', system: 'bms', tier2: 'bms' }, bmsClass('LDC', 'ldc'));
  def('bms-app', { kind: 'authored', label: 'Monitoring application', system: 'bms', tier2: null }, bmsClass('Application', 'app'));

  /* ------------------------------------------------------------------------
   * Public API
   * ---------------------------------------------------------------------- */
  function normalizeCtx(ctx) {
    if (!ctx || !ctx.snapshot) { throw new Error('hmi-payloads: ctx.snapshot (DCAI_CALC.snapshot) is required'); }
    if (!ctx.adapter) { throw new Error('hmi-payloads: ctx.adapter (DHE) is required'); }
    if (!ctx.basisMap) { throw new Error('hmi-payloads: ctx.basisMap (DH_BASIS) is required'); }
    if (!ctx.registryIndex || typeof ctx.registryIndex.get !== 'function') { throw new Error('hmi-payloads: ctx.registryIndex Map is required'); }
    var sim = ctx.sim || (root && root.RZDatahallAISimTelemetry) || (typeof require === 'function' ? require('./sim-telemetry.js') : null);
    if (!sim) { throw new Error('hmi-payloads: sim-telemetry.js is required'); }
    var out = {}; Object.keys(ctx).forEach(function (k) { out[k] = ctx[k]; });
    out.sim = sim;
    out.tick = finite(ctx.tick) ? Math.floor(ctx.tick) : sim.tickNow();
    out.scenarioId = ctx.scenario && ctx.scenario.scenarioId ? ctx.scenario.scenarioId : (ctx.scenarioId || 'normal');
    out.coolingScenarioId = ctx.cooling && ctx.cooling.scenarioId && COOLING_SCENARIOS[ctx.cooling.scenarioId] ? ctx.cooling.scenarioId : 'normal';
    return out;
  }
  /* Renderer manifests (js/datahall-ai/hmi-points.js): the extra points a deep mimic prints
     beyond the inspector's own rows, generated from the retired die rolls — each with an
     engine field / plane or a declared anchor and band. */
  function rendererPoints() {
    if (root && root.RZDatahallAIHmiPoints) { return root.RZDatahallAIHmiPoints; }
    if (typeof require === 'function') { try { return require('./hmi-points.js'); } catch (e) { return null; } }
    return null;
  }
  function applyManifest(b, ctx, classId, renderer) {
    var man = rendererPoints(); if (!man || !man[renderer]) { return; }
    man[renderer].forEach(function (sp) {
      if (b.index[sp.point]) { return; }
      var tab = sp.tab || 'maint';
      if (sp.kind === 'field') { b.E(tab, sp.point, sp.label, sp.field, sp.unit, { digits: sp.digits }); }
      else if (sp.kind === 'plane') { b.P(tab, sp.point, sp.label, sp.plane, sp.unit, { digits: sp.digits }); }
      else if (sp.kind === 'sim') {
        var anchor = sp.field ? { field: sp.field } : sp.plane ? { plane: sp.plane } : { value: sp.anchor, text: sp.anchorText || (sp.anchor + (sp.unit ? ' ' + sp.unit : '') + ' page-authored band') };
        b.S(tab, sp.point, sp.label, anchor, sp.band, sp.unit, { digits: sp.digits, min: sp.min, max: sp.max, period: sp.period, offset: sp.offset, scale: sp.scale });
      }
      else if (sp.kind === 'const') { b.D(tab, sp.point, sp.label, sp.text, sp.reason, sp.value); }
      else if (sp.kind === 'state') { b.ST(tab, sp.point, sp.label, sp.state, sp.reason); }
    });
  }
  function payload(classId, id, ctx, renderer) {
    var meta = CLASSES[classId];
    if (!meta) { throw new Error('hmi-payloads: unknown equipment class ' + classId); }
    var c = normalizeCtx(ctx);
    var b = new Builder(c, classId, id, meta);
    meta.build(b, c, id);
    if (renderer) { applyManifest(b, c, classId, renderer); }
    if (meta.tier2 === null && b.openHmi) { b.openHmi = null; }
    return b.build();
  }
  /* what a renderer gets when the authority is unavailable: every read is an em dash, every option declared */
  function stubPayload(classId, id, reason) {
    var why = 'engine authority unavailable — ' + (reason || 'no snapshot') + '; the HMI prints em dashes (Track A §A5)';
    return deepFreeze({ unavailable: true, classId: classId, id: String(id), reason: why, tabs: null,
      get: function () { return null; }, v: function () { return '—'; }, n: function () { return null; }, state: function () { return null; },
      opt: function () { return { declared: why }; }, optAll: function () { return { declared: why }; } });
  }
  function safePayload(classId, id, ctx, renderer) {
    try { return payload(classId, id, ctx, renderer); }
    catch (e) { return stubPayload(classId, id, e && e.message ? e.message : String(e)); }
  }
  /** the point names a class publishes, from a payload built on the given ctx */
  function points(classId, ctx) { var p = payload(classId, '1', ctx); return Object.keys(p.tabs).reduce(function (acc, t) { return acc.concat(Array.isArray(p.tabs[t]) ? p.tabs[t].map(function (r) { return r.point; }) : []); }, []); }
  function classList() { return Object.keys(CLASSES).map(function (k) { var m = CLASSES[k]; return { classId: k, kind: m.kind, label: m.label, system: m.system, tier2: m.tier2 }; }); }
  function buildContext(win, opts) {
    opts = opts || {};
    var auth = win.RZDatahallCurrentAuthority ? win.RZDatahallCurrentAuthority() : null;
    if (!auth || !auth.snapshot) { return null; }
    var reg = win.RZ_DCAI_PARAMETERS, idx = new Map();
    if (reg && reg.parameters) { reg.parameters.forEach(function (p) { idx.set(p.id, p); }); }
    var elec = win.RZDatahallAIElectrical, scenario = null;
    var sel = win.document && win.document.getElementById('electricalScenario');
    try { scenario = elec && !elec.unavailable ? elec.evaluateScenario(sel && sel.value ? sel.value : 'normal') : null; } catch (e) { scenario = null; }
    var cool = win.document && win.document.getElementById('coolingScenario');
    return {
      snapshot: auth.snapshot, adapter: win.DHE, basisMap: win.DH_BASIS, registryIndex: idx, registryVersion: reg ? reg.engineVersion : null,
      scenario: scenario, live: null, fire: opts.fire || (win.RZDatahallAIFireWorkstation && win.RZDatahallAIFireWorkstation.fireContext ? win.RZDatahallAIFireWorkstation.fireContext() : null), cooling: { scenarioId: cool && cool.value ? cool.value : 'normal' },
      tick: finite(opts.tick) ? opts.tick : undefined, hall: finite(opts.hall) ? opts.hall : 1, sim: win.RZDatahallAISimTelemetry, noTrend: !!opts.noTrend
    };
  }

  var API = { version: '2.15.0', CLASSES: Object.freeze(classList()), COOLING_SCENARIOS: COOLING_SCENARIOS, payload: payload, safePayload: safePayload, stubPayload: stubPayload, points: points, classList: classList, buildContext: buildContext };
  if (root) { root.RZDatahallAIHmiPayloads = API; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
