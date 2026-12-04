/* DC AI operator workspaces. Pure data modules remain the source of truth. */
(function (root) {
  'use strict';

  var alarmApi = root.RZDataHallAlarmQuery;
  var densityApi = root.RZDataHallRackDensity;
  var electricalApi = root.RZDatahallAIElectrical;
  var electricalVisualApi = root.RZDatahallAIElectricalVisualMap;
  var fireApi = root.RZDatahallAIFireCauseEffect;
  var alarmEvents = alarmApi ? alarmApi.createFixture() : [];
  var alarmRows = [];
  var firstOutOnly = false;

  function byId(id) { return document.getElementById(id); }

  function clear(node) {
    if (!node) { return; }
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }

  function node(tag, className, value) {
    var item = document.createElement(tag);
    if (className) { item.className = className; }
    if (value !== undefined) { item.textContent = String(value); }
    return item;
  }

  function text(id, value) {
    var target = byId(id);
    if (target) { target.textContent = String(value); }
  }

  function formatNumber(value, digits) {
    return Number(value).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function localIso(id) {
    var value = byId(id).value;
    if (!value) { return null; }
    var parsed = new Date(value);
    if (isNaN(parsed.getTime())) { throw new Error('Invalid date in ' + id); }
    return parsed.toISOString();
  }

  function trimmed(id) {
    var target = byId(id);
    return target ? target.value.trim() : '';
  }

  function addFilter(filter, key, value) {
    if (!value) { return filter; }
    var next = {};
    Object.keys(filter).forEach(function (name) { next[name] = filter[name]; });
    next[key] = value;
    return next;
  }

  function savedFilter(view) {
    if (view === 'active') { return { lifecycle: ['active_unack', 'active_ack'] }; }
    if (view === 'critical-first-out') { return { severity: 'critical' }; }
    if (view === 'bad-quality') { return { quality: ['bad', 'stale'] }; }
    if (view === 'fire') { return { system: 'fire' }; }
    return {};
  }

  function buildAlarmFilter() {
    var filter = savedFilter(trimmed('alarmSavedView'));
    var point = trimmed('alarmPoint');
    var comparator = trimmed('alarmComparator');
    var value = trimmed('alarmValue');
    var previous = trimmed('alarmStateFrom');
    var current = trimmed('alarmStateTo');
    var discrete = {};
    var from = localIso('alarmFrom');
    var to = localIso('alarmTo');
    if (from) { filter = addFilter(filter, 'from', from); }
    if (to) { filter = addFilter(filter, 'to', to); }
    if (point) { filter = addFilter(filter, 'or', [{ tag: point }, { point: point }]); }
    filter = addFilter(filter, 'system', trimmed('alarmSystem'));
    filter = addFilter(filter, 'severity', trimmed('alarmSeverity'));
    filter = addFilter(filter, 'lifecycle', trimmed('alarmLifecycle'));
    filter = addFilter(filter, 'quality', trimmed('alarmQuality'));
    filter = addFilter(filter, 'event', trimmed('alarmEventType'));
    filter = addFilter(filter, 'action', trimmed('alarmAction'));
    filter = addFilter(filter, 'text', trimmed('alarmText'));
    if (comparator && value !== '') {
      filter = addFilter(filter, 'analog', { operator: comparator, value: Number(value) });
    }
    if (previous) { discrete.previous = previous; }
    if (current) { discrete.current = current; }
    if (Object.keys(discrete).length) { filter = addFilter(filter, 'discrete', discrete); }
    return filter;
  }

  function statusClass(severity) {
    if (severity === 'critical' || severity === 'high') { return 'rz-ops-status--critical'; }
    if (severity === 'medium' || severity === 'low') { return 'rz-ops-status--warning'; }
    return 'rz-ops-status--info';
  }

  function alarmValue(event) {
    if (event.kind === 'analog') { return formatNumber(event.value, 1) + ' ' + event.unit; }
    return event.previousState + ' → ' + event.currentState;
  }

  function appendCell(row, value, className) {
    var cell = node('td', className || '', value);
    row.appendChild(cell);
    return cell;
  }

  function showAlarmDetail(event) {
    var detail = byId('alarmDetail');
    var list = node('dl');
    var values = {
      'Record': event.id + ' / incident ' + event.incidentId,
      'Timestamp': event.timestamp,
      'Location': event.location,
      'Message': event.message,
      'Scenario': event.scenario,
      'Operator': event.operator,
      'Action': event.action,
      'Quality': event.quality
    };
    clear(detail);
    detail.appendChild(node('div', 'rz-ops-eyebrow', 'Record detail'));
    Object.keys(values).forEach(function (key) {
      list.appendChild(node('dt', '', key));
      list.appendChild(node('dd', '', values[key]));
    });
    detail.appendChild(list);
    detail.focus();
  }

  function alarmDetailButton(event, index) {
    var button = node('button', 'rz-ops-button rz-ops-button--compact', 'View details');
    button.type = 'button';
    button.setAttribute('data-alarm-index', index);
    button.setAttribute('aria-label', 'View details for ' + event.tag + ' ' + event.point);
    return button;
  }

  function renderAlarmRows(records, firstIds) {
    var body = byId('alarmResultsBody');
    clear(body);
    alarmRows = records.slice().reverse();
    alarmRows.forEach(function (event, index) {
      var row = node('tr');
      var badge = node('span', 'rz-ops-status ' + statusClass(event.severity), event.severity);
      row.setAttribute('aria-selected', 'false');
      appendCell(row, event.timestamp.replace('T', ' ').replace('.000Z', 'Z'));
      appendCell(row, firstIds[event.id] ? 'FIRST' : '—');
      appendCell(row, '').appendChild(badge);
      appendCell(row, event.tag + ' / ' + event.point);
      appendCell(row, event.system + ' / ' + event.location);
      appendCell(row, alarmValue(event));
      appendCell(row, event.lifecycle.replace(/_/g, ' '));
      appendCell(row, event.quality);
      appendCell(row, event.event + ' / ' + event.action);
      appendCell(row, '', 'rz-ops-actions-cell').appendChild(alarmDetailButton(event, index));
      body.appendChild(row);
    });
  }

  function renderAlarmSummary(records, firstOut) {
    var critical = records.filter(function (item) { return item.severity === 'critical'; }).length;
    var active = activeNow(records).length;
    var simulated = records.filter(function (item) { return item.quality === 'simulated'; }).length;
    text('alarmResultCount', records.length);
    text('alarmCriticalCount', critical);
    text('alarmActiveCount', active);
    text('alarmFirstOutCount', firstOut.length);
    text('alarmSimulatedCount', simulated);
  }

  function idLookup(ids) {
    var lookup = Object.create(null);
    ids.forEach(function (id) { lookup[id] = true; });
    return lookup;
  }

  /* Amendment 4 (A5c): the journal is append-only, so a cleared alarm keeps its old active_* record. An alarm is active
     only when its latest record for the same tag and point is active (ISA-18.2 state, not history). */
  function latestByPoint() {
    var last = {};
    alarmEvents.forEach(function (e) {
      var k = e.tag + '|' + e.point, o = typeof e.sequence === 'number' ? e.sequence : Date.parse(e.timestamp);
      if (!last[k] || o >= last[k].o) { last[k] = { o: o, id: e.id }; }
    });
    return last;
  }
  function activeNow(records) {
    var last = latestByPoint();
    return records.filter(function (e) { var l = last[e.tag + '|' + e.point]; return e.lifecycle.indexOf('active_') === 0 && l && l.id === e.id; });
  }

  function alarmQuerySnapshot(filter) {
    var result = alarmApi.query(alarmEvents, filter);
    var prepared = alarmApi.prepareExport(alarmEvents, filter, {
      format: 'csv', generatedAt: new Date().toISOString(), requestedBy: 'DC AI operator'
    });
    var firstIds = idLookup(prepared.metadata.firstOutIds);
    var firstOut = result.records.filter(function (item) { return firstIds[item.id]; });
    return { result: result, prepared: prepared, firstIds: firstIds, firstOut: firstOut };
  }

  function setAlarmQueryState(state) {
    var valid = state === 'ready';
    var form = byId('alarmFilterForm');
    var status = byId('alarmQueryStatus');
    var exportButton = byId('alarmExport');
    text('alarmQueryStatus', valid ? 'READY' : 'INVALID');
    form.setAttribute('data-query-state', state);
    form.setAttribute('aria-invalid', String(!valid));
    status.setAttribute('data-state', state);
    exportButton.disabled = !valid;
  }

  function renderAlarmError(error) {
    var detail = byId('alarmDetail');
    renderAlarmRows([], Object.create(null));
    renderAlarmSummary([], []);
    setAlarmQueryState('invalid');
    clear(detail);
    detail.appendChild(node('div', 'rz-ops-eyebrow', 'Filter error'));
    detail.appendChild(node('p', 'rz-ops-caption', error && error.message ? error.message : String(error)));
  }

  /* v2.3.0 (Track A §A6) — the Alarms workspace is also the fire isolation log: records are validated
     against the same schema as the fixture, appended, and the current query re-runs. Never mutates callers. */
  function appendAlarmEvents(records) {
    if (!alarmApi) { throw new Error('alarm workspace unavailable'); }
    var incoming = Array.isArray(records) ? records.slice() : [];
    if (!incoming.length) { return alarmEvents.length; }
    var known = Object.create(null);
    alarmEvents.forEach(function (e) { known[e.id] = true; });
    var fresh = incoming.filter(function (r) { return r && !known[r.id]; });
    if (!fresh.length) { return alarmEvents.length; }
    var next = alarmEvents.concat(fresh);
    var verdict = alarmApi.validateEvents(next);
    if (!verdict.valid) {
      throw new Error('alarm append rejected: ' + verdict.errors.map(function (e) { return (e.path || e.field || '') + ' ' + (e.code || e.message || ''); }).join('; '));
    }
    alarmEvents = next;
    if (byId('alarmResultsBody')) { runAlarmQuery(); }
    return alarmEvents.length;
  }

  function runAlarmQuery() {
    try {
      var filter = buildAlarmFilter();
      var snapshot = alarmQuerySnapshot(filter);
      var current = trimmed('alarmSavedView') === 'active';
      var all = current ? activeNow(snapshot.result.records) : snapshot.result.records;
      var records = firstOutOnly ? snapshot.firstOut : all;
      renderAlarmRows(records, snapshot.firstIds);
      renderAlarmSummary(all, snapshot.firstOut);
      setAlarmQueryState('ready');
    } catch (error) {
      renderAlarmError(error);
    }
    syncAlarmFold();
  }

  function rowActivation(event) {
    var button = event.target.closest('button[data-alarm-index]');
    var row;
    if (!button) { return; }
    row = button.closest('tr');
    Array.prototype.forEach.call(row.parentNode.children, function (item) { item.setAttribute('aria-selected', 'false'); });
    row.setAttribute('aria-selected', 'true');
    showAlarmDetail(alarmRows[Number(button.getAttribute('data-alarm-index'))]);
  }

  function csvCell(value) {
    var output = String(value === undefined ? '' : value);
    if (/^[\t\r\n ]*[=+\-@]/.test(output)) { output = "'" + output; }
    return '"' + output.replace(/"/g, '""') + '"';
  }

  function exportAlarmCsv() {
    try {
      var exportButton = byId('alarmExport');
      var snapshot;
      var prepared;
      var records;
      if (exportButton.disabled) { return; }
      snapshot = alarmQuerySnapshot(buildAlarmFilter());
      prepared = snapshot.prepared;
      records = firstOutOnly ? snapshot.firstOut : snapshot.result.records;
      var fields = prepared.metadata.fields;
      var lines = [fields.map(csvCell).join(',')];
      records.forEach(function (record) {
        lines.push(fields.map(function (field) { return csvCell(record[field]); }).join(','));
      });
      var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
      var link = node('a');
      link.href = url;
      link.download = prepared.metadata.fileName;
      link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    } catch (error) {
      text('alarmQueryStatus', 'EXPORT ERROR');
    }
  }

  /* v3.117.20: on a phone the alarm filters fold away so the records are on the first screen; the fold's summary
     says how many filters are in use. Wider than 800 px the fold is always open (its summary is not shown). */
  function syncAlarmFold() {
    var fold = byId('alarmFilterFold'), form = byId('alarmFilterForm');
    if (!fold || !form || !form.querySelectorAll) { return; }
    var used = 0, fields = form.querySelectorAll('.rz-ops-field input, .rz-ops-field select');
    for (var i = 0; i < fields.length; i++) { if (String(fields[i].value || '').trim()) { used++; } }
    var out = fold.querySelector('[data-fold-count]');
    if (out) { out.textContent = used + ' in use'; }
  }
  function wireAlarmFold() {
    var fold = byId('alarmFilterFold');
    if (!fold || typeof window.matchMedia !== 'function') { return; }
    var phone = window.matchMedia('(max-width: 800px)');   /* v3.117.37: was 480; an upright tablet folds too */
    fold.open = !phone.matches;
    var onChange = function (e) { if (!e.matches) { fold.open = true; } };
    if (phone.addEventListener) { phone.addEventListener('change', onChange); }
  }

  function wireAlarms() {
    if (!alarmApi || !byId('alarmFilterForm')) { return; }
    wireAlarmFold();
    byId('alarmFilterForm').addEventListener('submit', function (event) { event.preventDefault(); runAlarmQuery(); });
    byId('alarmFilterForm').addEventListener('reset', function () {
      setTimeout(function () { firstOutOnly = false; byId('alarmFirstOut').setAttribute('aria-pressed', 'false'); runAlarmQuery(); }, 0);
    });
    byId('alarmSavedView').addEventListener('change', function () {
      firstOutOnly = this.value === 'critical-first-out';
      byId('alarmFirstOut').setAttribute('aria-pressed', String(firstOutOnly));
      runAlarmQuery();
    });
    byId('alarmFirstOut').addEventListener('click', function () {
      firstOutOnly = !firstOutOnly;
      this.setAttribute('aria-pressed', String(firstOutOnly));
      runAlarmQuery();
    });
    byId('alarmExport').addEventListener('click', exportAlarmCsv);
    byId('alarmResultsBody').addEventListener('click', rowActivation);
    runAlarmQuery();
  }

  function platformRow(values) {
    var row = node('tr');
    values.forEach(function (value) { appendCell(row, value); });
    return row;
  }

  function renderDensity() {
    if (!densityApi || !byId('platformProfile')) { return; }
    var baseline = densityApi.getBaseline();
    var selected = byId('platformProfile').value;
    var study = selected === 'locked' ? null : densityApi.studyReference(selected);
    var body = byId('platformComparisonBody');
    clear(body);
    var baseRow = platformRow([
      baseline.architectureName + ' — locked', baseline.status,
      baseline.logicalDomainsPerHall + ' domains × ' + baseline.rackPositionsPerDomain + ' positions',
      formatNumber(baseline.rackPositionKW, 0), baseline.rackPositionsPerHall,
      formatNumber(baseline.itPerHallKW / 1000, 3), formatNumber(baseline.hallItDensityKWPerM2, 2)
    ]);
    /* A3 traceability: every engine number in the locked row carries its registry id */
    [null, null, 'compute.racks_per_hall', 'power.rack_it_kw', 'compute.racks_per_hall', 'power.rack_it_hall_kwe', 'geometry.it_density_kw_per_m2']
      .forEach(function (id, i) {
        var cell = baseRow.children[i];
        if (!id || !cell) { return; }
        cell.setAttribute('data-basis-param', id); cell.setAttribute('tabindex', '0'); cell.setAttribute('role', 'button');
      });
    body.appendChild(baseRow);
    if (study) {
      var studyRow = platformRow([
        study.reference.name, study.adoptionStatus,
        study.logicalDomainsPerHall + ' domains × ' + study.rackPositionsPerDomain + ' rack',
        formatNumber(study.rackPositionKW, 0), study.rackPositionsPerHall,
        formatNumber(study.itPerHallKW / 1000, 3), formatNumber(study.hallItDensityKWPerM2, 2)
      ]);
      studyRow.setAttribute('data-rz-authored-basis', 'reference study on the retired GB200 basis — a comparison row that never mutates the live baseline');
      body.appendChild(studyRow);
    }
    var detail = byId('platformStudyDetail');
    clear(detail);
    detail.appendChild(node('div', 'rz-ops-eyebrow', study ? 'Reference study — no baseline mutation' : 'Locked project basis'));
    detail.appendChild(node('p', 'rz-ops-caption', study ?
      study.reference.name + ': ' + formatNumber(study.itPerFacilityKW / 1000, 3) + ' MW facility IT; ' +
      formatNumber(study.deltaVsBaselinePct, 1) + '% per-hall delta. Engineer-of-Record confirmation required.' :
      baseline.basis + '. Select a reference to compare without changing live calculations.'));
  }

  function activeElectricalScope() {
    var activeTab = document.querySelector('#elecTabs .et.on');
    return electricalVisualApi.normalizeScope(activeTab ? activeTab.getAttribute('data-ep') : 'dh01');
  }

  function lineDescriptor(line) {
    return {
      lineId: line.getAttribute('data-id'),
      hall: line.getAttribute('data-hall') || undefined,
      edgeId: line.getAttribute('data-topology-edge') || undefined,
      edgePrefix: line.getAttribute('data-topology-prefix') || undefined
    };
  }

  function paintElectricalLines(result, scope) {
    Array.prototype.forEach.call(document.querySelectorAll('#p-elec [data-rz-line]'), function (line) {
      var projection = electricalVisualApi.projectLine(lineDescriptor(line), result, scope);
      line.classList.toggle('rz-flow-active', projection.active);
      line.classList.toggle('rz-flow-inactive', !projection.active);
      line.classList.toggle('rz-flow-partial', projection.partial);
      line.setAttribute('data-energized', String(projection.active));
      line.setAttribute('data-semantic-state', projection.semanticState);
      /* v2.11.1 — the line-model state vocabulary, kept in step with the projection */
      line.setAttribute('data-state', projection.active ? (projection.partial ? 'fault' : 'energized')
        : (line.getAttribute('data-redundancy') === 'standby' ? 'standby' : 'de-energized'));
      line.setAttribute('data-source-ids', projection.sourceIds.join(' '));
      line.setAttribute('data-topology-edge-ids', projection.edgeIds.join(' '));
    });
  }

  function renderElectrical() {
    if (!electricalApi || !electricalVisualApi || !byId('electricalScenario')) { return; }
    try {
      var result = electricalApi.evaluateScenario(byId('electricalScenario').value);
      var scope = activeElectricalScope();
      var counts = electricalVisualApi.hallCounts(result.racks, scope);
      var scopeLabel = scope === 'overview' ? 'Facility overview · ' + (electricalVisualApi && electricalVisualApi.HALL_COUNT ? electricalVisualApi.HALL_COUNT : '—') + ' hall instances' : scope.toUpperCase().replace('DH0', 'DH-0');
      var summary = byId('electricalPathSummary');
      clear(summary);
      summary.appendChild(node('div', 'rz-ops-eyebrow', result.health + ' · ' + scopeLabel + ' · ' + result.scenarioLabel));
      var caption = node('p', 'rz-ops-caption', counts.available + '/' + counts.total + ' racks served · ' +
        counts.twoN + ' at 2N · ' + counts.degraded + ' degraded · ' + counts.lost + ' lost');
      /* A3 traceability: the served/2N counts are the engine's rack count (compute.racks_facility) */
      caption.setAttribute('data-basis-param', 'compute.racks_facility');
      caption.setAttribute('tabindex', '0');
      caption.setAttribute('role', 'button');
      summary.appendChild(caption);
      var timeline = byId('electricalTimeline');
      clear(timeline);
      result.timeline.forEach(function (event) {
        timeline.appendChild(node('li', '', 'T+' + event.offsetSeconds + 's · ' + event.code + ' · ' + event.message));
      });
      paintElectricalLines(result, scope);
    } catch (error) {
      text('electricalPathSummary', 'Topology evaluation failed: ' + error.message);
      paintElectricalLines({ edges: [] }, activeElectricalScope());
    }
  }

  function fireRow(rowItem, outputItem) {
    var row = node('tr');
    row.setAttribute('data-fire-event', rowItem.initiatingEvent.id);
    appendCell(row, rowItem.stage);
    appendCell(row, rowItem.initiatingEvent.label);
    appendCell(row, rowItem.delaySeconds + ' s');
    appendCell(row, outputItem.system + ' / ' + outputItem.action);
    appendCell(row, outputItem.scope);
    appendCell(row, outputItem.authority + ' · ' + outputItem.commandType);
    appendCell(row, outputItem.requiredFeedback.join(', '));
    appendCell(row, rowItem.failureState.join(', '));
    appendCell(row, (rowItem.overrideInhibit.allowed ? 'Authorized inhibit' : 'No inhibit') + ' / ' + rowItem.resetAuthority);
    row.setAttribute('data-fire-row', rowItem.id);
    appendCell(row, '—').setAttribute('data-fire-status', '1');
    return row;
  }

  function renderFireTable() {
    var body = byId('fireCauseEffectBody');
    clear(body);
    fireApi.BASE_ROWS.forEach(function (rowItem) {
      rowItem.outputs.forEach(function (outputItem) { body.appendChild(fireRow(rowItem, outputItem)); });
    });
  }

  function evaluateFire() {
    if (!fireApi) { return; }
    try {
      var eventId = byId('fireScenario').value;
      /* v2.3.0 (Track A §A6): elapsed seconds, runtime rows and release interlocks come from the fire workstation's
         snapshot when it is loaded (a staged training run + the isolation register); without it, T+0 on the base rows */
      var W = root.RZDatahallAIFireWorkstation, ce = W && W.causeEffectInput ? W.causeEffectInput() : null;
      var ev = { eventId: eventId, zoneId: byId('fireZone').value, elapsedSeconds: ce && isFinite(ce.elapsedSeconds) ? ce.elapsedSeconds : 0 };
      if (ce && ce.runtimeRows) { ev.runtimeRows = ce.runtimeRows; }
      if (ce && ce.interlocks) { ev.interlocks = ce.interlocks; }
      var result = fireApi.evaluateEvent(ev);
      var status = Object.create(null);
      result.commands.forEach(function (c) { status[c.rowId] = 'DUE'; });
      result.pending.forEach(function (c) { status[c.rowId] = 'PENDING T-' + Math.max(0, c.delaySeconds - ev.elapsedSeconds) + ' s'; });
      result.blocked.forEach(function (c) { status[c.rowId] = 'BLOCKED ' + c.reason; });
      Array.prototype.forEach.call(byId('fireCauseEffectBody').children, function (row) {
        var mine = row.getAttribute('data-fire-event') === eventId;
        row.setAttribute('aria-selected', String(mine));
        var cell = row.querySelector('[data-fire-status]');
        if (cell) { cell.textContent = mine ? (status[row.getAttribute('data-fire-row')] || '—') : '—'; cell.setAttribute('data-state', mine ? (status[row.getAttribute('data-fire-row')] || '').split(' ')[0].toLowerCase() : ''); }
      });
      var blockedNote = result.blocked.length ? ' · ' + result.blocked.length + ' blocked (' + result.blocked.map(function (b) { return b.reason; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ') + ')' : '';
      text('fireCauseEffectSummary', 'Stage ' + result.stage + ' · T+' + ev.elapsedSeconds + ' s' + (ce && ce.running ? ' SIMULATED run' : '') + ' · FACP authority · ' + result.commands.length +
        ' commands due now · ' + result.pending.length + ' pending by engineered delay' + blockedNote + ' · BMS monitor-only.');
    } catch (error) {
      text('fireCauseEffectSummary', 'Cause-and-effect evaluation failed: ' + error.message);
    }
  }

  function wireFire() {
    if (!fireApi || !byId('fireCauseEffectBody')) { return; }
    renderFireTable();
    byId('fireEvaluate').addEventListener('click', evaluateFire);
    byId('fireScenario').addEventListener('change', evaluateFire);
    byId('fireZone').addEventListener('change', evaluateFire);
    evaluateFire();
  }

  function initialize() {
    wireAlarms();
    if (densityApi && byId('platformProfile')) {
      byId('platformProfile').addEventListener('change', renderDensity);
      renderDensity();
    }
    if (electricalApi && electricalVisualApi && byId('electricalScenario')) {
      byId('electricalScenario').addEventListener('change', renderElectrical);
      byId('elecTabs').addEventListener('click', function (event) {
        if (event.target.closest('button[data-ep]')) { setTimeout(renderElectrical, 0); }
      });
      renderElectrical();
    }
    wireFire();
  }

  root.RZDatahallAIAlarmWorkspace = { appendEvents: appendAlarmEvents, events: function () { return alarmEvents.slice(); }, refresh: function () { if (byId('alarmResultsBody')) { runAlarmQuery(); } } };
  root.RZDatahallAIOperatorUI = { evaluateFire: evaluateFire, renderFireTable: renderFireTable };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }
}(typeof window !== 'undefined' ? window : globalThis));
