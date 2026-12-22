/* ============================================================================
 * rz-basis-drawer.js — ONE basis drawer for every Conventional cockpit
 * ----------------------------------------------------------------------------
 * WHY THIS EXISTS
 * Three cockpits each carried their own hand-written `basisFor` dictionary
 * (datahall.html, dc-conventional.html, datahallAI.html). Every entry restated
 * a formula, an input list and a `source:` string by hand, and nothing checked
 * any of it against the engine. That is how v1.132.0's defect happened: a
 * drawer explained a density it had not derived, citing a snapshot key that has
 * never existed. Copying provenance by hand is the bug, not the typo.
 *
 * This module renders the GENERATED parameter registry instead. A drawer can no
 * longer claim a provenance the registry does not hold, a formula the engine
 * does not implement, or an input that does not move the output — the registry's
 * dependency edges are measured by perturbing the engine, not declared.
 *
 * USAGE
 *   <script src="js/conv-parameters.js" defer></script>
 *   <script src="js/rz-basis-drawer.js" defer></script>
 *   <span data-basis-param="cooling.chws_c" tabindex="0" role="button">CHWS</span>
 * Any element with data-basis-param opens the drawer on click or Enter/Space.
 * RZBasisDrawer.open(id) does the same programmatically.
 *
 * WHICH REGISTRY
 * The site now has two generated registries — RZ_CONV_PARAMETERS (the eight Conventional
 * cockpits) and RZ_DCAI_PARAMETERS (the GB300 AI campus). The drawer used to name the
 * Conventional global in its own source, which meant a second cockpit family could only
 * adopt it by forking the file — and a forked drawer is exactly the hand-copied provenance
 * this module exists to delete. The global is therefore CONFIGURABLE, and the default is
 * the Conventional one so the eight existing adopters need no change:
 *   <script src="js/dcai-parameters.js" defer></script>
 *   <script src="js/rz-basis-drawer.js" data-rz-registry="RZ_DCAI_PARAMETERS" defer></script>
 * or, if the tag cannot carry an attribute, set window.RZBasisDrawerRegistry = 'RZ_DCAI_PARAMETERS'
 * BEFORE this file loads. A named global that does not exist at open time is a missing
 * registry, and the drawer says so rather than rendering an empty shell.
 *
 * ES5 only (this site is zero-build and its cockpits are ES5).
 * ==========================================================================*/
(function (root) {
    'use strict';
    if (root.RZBasisDrawer) return;

    /* Read the registry global's NAME once, at parse time, while document.currentScript
       still points at this tag. Order of precedence: the script tag's own attribute, then
       a page-set global, then the Conventional default. */
    var REGISTRY_GLOBAL = (function () {
        try {
            var tag = document.currentScript;
            var attr = tag && tag.getAttribute('data-rz-registry');
            if (attr) return attr;
        } catch (error) { /* currentScript is unavailable in some embedding contexts */ }
        if (typeof root.RZBasisDrawerRegistry === 'string' && root.RZBasisDrawerRegistry) {
            return root.RZBasisDrawerRegistry;
        }
        return 'RZ_CONV_PARAMETERS';
    }());

    /* v2.1.0 — the taxonomy lives in js/rz-evidence.js (ten classes, one table for the drawer,
       the right-side inspector and the SVG traceability mark). The inline fallback below exists
       only for a cockpit that loads this drawer without rz-evidence.js; it carries the same ten
       classes so LABEL and PUBLISHED can never again fall through to a grey chip and an empty
       Evidence row (28 of the AI page's 200 parameters did exactly that in v2.0.0). */
    var EVIDENCE_FALLBACK = {
        PUBLISHED:   { color: '#4b8fd0', note: 'Printed by the vendor or standards body named in the source; not measured here.' },
        STANDARD:    { color: '#4b8fd0', note: 'A physical constant or a code value.' },
        VENDOR:      { color: '#4b8fd0', note: 'Vendor-quoted for this project; screening grade until confirmed.' },
        DERIVED:     { color: '#3f9d6b', note: 'Computed by the engine from other parameters; nothing typed.' },
        ADOPTED:     { color: '#d99a2b', note: 'A project or owner design decision, stated as such.' },
        ASSUMED:     { color: '#d99a2b', note: 'A textbook or mid-band value chosen before the result was looked at; pending Basis-of-Design.' },
        SIMULATED:   { color: '#b0678f', note: 'A modelled operating value or a simulated sensor; never a field reading.' },
        MEASURED:    { color: '#3f9d6b', note: 'A real instrument reading.' },
        LABEL:       { color: '#8fa2b8', note: 'A name, a version or a nameplate figure used as a label — never a denominator.' },
        UNAVAILABLE: { color: '#e4564a', note: 'Not published by the source and not derivable here.' }
    };
    function evidenceInfo(cls) {
        var key = String(cls || 'UNAVAILABLE').split('/')[0].trim().toUpperCase();
        if (root.RZEvidence && typeof root.RZEvidence.get === 'function') return root.RZEvidence.get(key);
        return EVIDENCE_FALLBACK[key] || EVIDENCE_FALLBACK.UNAVAILABLE;
    }

    var index = null;

    function registry() {
        return root[REGISTRY_GLOBAL] || null;
    }

    /* A generated registry is design evidence, not proof that the host cockpit
       successfully loaded the same current runtime authority. Every adopting
       cockpit must opt in after its requested version and required schema pass.
       Default-deny prevents a forced API call from bypassing disabled triggers. */
    function runtimeAuthorityAvailable() {
        try {
            if (typeof root.RZBasisDrawerAuthority === 'function') {
                return root.RZBasisDrawerAuthority() === true;
            }
        } catch (error) {
            return false;
        }
        var body = document.body;
        return !!(body && body.getAttribute('data-rz-basis-authority') === 'current');
    }

    function byId(id) {
        var reg = registry();
        if (!reg) return null;
        if (!index) {
            index = {};
            for (var i = 0; i < reg.parameters.length; i++) {
                index[reg.parameters[i].id] = reg.parameters[i];
            }
        }
        return index[id] || null;
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /* Format for display without inventing precision: integers stay integers, and a
       fractional value keeps at most three decimals. A drawer that rounds differently from
       the KPI it explains is the mismatch tools/_dcmoc_trace_parity_probe.mjs exists to
       catch, so this deliberately does no unit conversion — it shows the registered value. */
    function fmt(value, unit) {
        var text;
        if (typeof value === 'number') {
            text = (Math.round(value) === value)
                ? String(value)
                : String(Math.round(value * 1000) / 1000);
            text = text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        } else {
            text = String(value);
        }
        return unit ? text + ' ' + unit : text;
    }

    function ensureHost() {
        var host = document.getElementById('rz-basis-drawer');
        if (host) return host;
        host = document.createElement('div');
        host.id = 'rz-basis-drawer';
        host.setAttribute('role', 'dialog');
        host.setAttribute('aria-modal', 'true');
        host.setAttribute('aria-hidden', 'true');
        host.setAttribute('aria-labelledby', 'rz-basis-drawer-title');
        host.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:9000', 'display:none',
            'align-items:center', 'justify-content:center',
            'background:rgba(0,0,0,.62)', 'padding:16px',
            'font-family:"IBM Plex Sans",system-ui,sans-serif'
        ].join(';');
        host.innerHTML = '<div id="rz-basis-drawer-panel" style="max-width:640px;width:100%;'
            + 'max-height:86vh;overflow:auto;background:#121316;color:#dbe5f0;'
            + 'border:1px solid #2e3138;border-radius:6px;padding:18px 20px;'
            + 'box-shadow:0 18px 48px rgba(0,0,0,.55)"></div>';
        document.body.appendChild(host);

        host.addEventListener('click', function (event) {
            if (event.target === host) close();
        });
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && host.style.display === 'flex') close();
        });
        return host;
    }

    var lastFocus = null;

    function close() {
        var host = document.getElementById('rz-basis-drawer');
        if (!host) return;
        host.style.display = 'none';
        host.setAttribute('aria-hidden', 'true');
        if (lastFocus && lastFocus.focus) lastFocus.focus();
        lastFocus = null;
    }

    function row(key, value) {
        return '<div style="display:flex;gap:12px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.05)">'
            + '<div style="flex:0 0 148px;color:#8fa2b8;font-size:12px">' + esc(key) + '</div>'
            + '<div style="flex:1;font-size:12.5px;font-family:\'JetBrains Mono\',monospace">' + value + '</div>'
            + '</div>';
    }

    function depLink(id) {
        var target = byId(id);
        var label = target && target.label ? target.label : id;
        return '<button type="button" data-basis-goto="' + esc(id) + '" style="background:none;'
            + 'border:none;padding:0;margin:0 8px 4px 0;color:#E8B563;cursor:pointer;'
            + 'font:inherit;text-decoration:underline dotted">' + esc(label) + '</button>';
    }

    /* v3.52.0 (PRD-P10) — calculator records. A calculator recomputes on every input change, so the registry value
       is only the value at the page's defaults; the drawer shows the live value from the hooked cell and the live
       inputs read from the page at open time, and says whether the engine or the page did the arithmetic. */
    function inputNow(spec) {
        var el = spec.name ? document.querySelector('input[name="' + spec.name + '"]:checked') : document.getElementById(spec.id);
        if (!el) return '—';
        if (el.tagName === 'SELECT') {
            var o = el.options[el.selectedIndex];
            return o ? o.textContent.replace(/\s+/g, ' ').trim() : el.value;
        }
        if (el.type === 'radio') {
            var lab = el.id && document.querySelector('label[for="' + el.id + '"]');
            if (!lab && el.closest) lab = el.closest('label');
            return lab ? lab.textContent.replace(/\s+/g, ' ').trim() : el.value;
        }
        if (el.type === 'checkbox') return el.checked ? 'on' : 'off';
        return el.value;
    }
    function calcRows(p) {
        var hook = document.querySelector('[data-basis-param="' + p.id + '"]');
        var now = hook ? hook.textContent.replace(/\s+/g, ' ').trim() : '';
        var html = row('Value now', '<b style="color:#fff">' + esc(now || '—') + '</b>'
            + (p.unit ? ' <span style="color:#8fa2b8">' + esc(p.unit) + '</span>' : ''));
        html += row('At defaults', esc(p.display) + ' <span style="color:#8fa2b8">(the registry value; checked against '
            + 'the page by tools/test-calc-parameter-registry.mjs)</span>');
        if (p.inputs && p.inputs.length) {
            var list = '';
            for (var i = 0; i < p.inputs.length; i++) {
                list += '<div>' + esc(p.inputs[i].label) + ': <span style="color:#fff">' + esc(inputNow(p.inputs[i])) + '</span></div>';
            }
            html += row('Inputs now', list);
        }
        html += row('Computed by', p.engineFn
            ? esc(p.engineFn) + ' <span style="color:#8fa2b8">(called from ' + esc(p.pageFn || 'the page') + ')</span>'
            : esc(p.pageFn || 'the page') + ' <span style="color:#d99a2b">(page arithmetic, not in RZEngine)</span>');
        return html;
    }

    /* v2.1.0 — the record HTML has ONE renderer. The centre modal (HTML value cells) and the
       right-side inspector (SVG diagram marks) both call this; only the chrome differs. */
    function renderRecord(id) {
        var p = byId(id);
        if (!p) {
            /* Fail loudly. A drawer that shrugs is how an unbound KPI stayed invisible. */
            return '<h2 id="rz-basis-drawer-title" style="margin:0 0 8px;font-size:16px">'
                + 'Basis unavailable</h2><p style="font-size:13px;color:#c9d4e2">No registry entry for '
                + '<code>' + esc(id) + '</code>. Either the parameter is not registered, or '
                + 'the registry (<code>' + esc(REGISTRY_GLOBAL) + '</code>) did not load. Nothing is being guessed here.</p>';
        }
        var evidence = p.evidenceClass || 'UNAVAILABLE';
        var html = '<div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:6px">'
            + '<h2 id="rz-basis-drawer-title" style="margin:0;font-size:16px;flex:1">'
            + esc(p.label || p.id) + '</h2>'
            + '<span style="flex:0 0 auto;font-size:10.5px;font-weight:700;letter-spacing:.06em;'
            + 'padding:3px 8px;border-radius:3px;color:#121316;background:'
            + evidenceInfo(evidence).color + '">' + esc(evidence) + '</span></div>'
            + '<div style="font-size:11.5px;color:#8fa2b8;margin-bottom:12px">' + esc(p.id) + '</div>';

        if (p.calc) html += calcRows(p);
        else html += row('Value', '<b style="color:#fff">' + esc(fmt(p.value, p.unit)) + '</b>');
        html += row('Kind', esc(p.kind) + (p.kind === 'authored'
            ? ' <span style="color:#8fa2b8">(a constant written into the engine)</span>'
            : ' <span style="color:#8fa2b8">(computed, not stored)</span>'));
        html += row('Scope', esc(p.scope) + ' <span style="color:#8fa2b8">'
            + '(a ratio must take both ends from the same scope)</span>');
        if (p.formula) html += row('Formula', esc(p.formula));

        if (p.deps && p.deps.length) {
            var links = '';
            for (var i = 0; i < p.deps.length; i++) links += depLink(p.deps[i]);
            html += row('Derived from', links);
        }
        if (p.dependsOnInputs && p.dependsOnInputs.length) {
            html += row('Measured inputs',
                '<span style="color:#c9d4e2">' + esc(p.dependsOnInputs.join(', ')) + '</span>'
                + '<div style="color:#8fa2b8;font-size:11px;margin-top:4px">' + (p.calc
                    ? 'Obtained by moving each input by 10 % (a list: the next option) on the page at its defaults '
                      + 'and re-reading this value. Inputs that did not move it at the displayed precision are not listed.'
                    : 'Obtained by recomputing the engine once per input with only that input changed.')
                + ' These edges are measured, not declared.</div>');
        }

        /* a calculator value computed by the page, not the engine: DERIVED's generic note says "by the engine" */
        var note = (p.calc && !p.engineFn && evidence === 'DERIVED')
            ? 'Computed by this page from its inputs; nothing typed.' : evidenceInfo(evidence).note;
        html += row('Evidence', '<span style="color:#c9d4e2">' + esc(note) + '</span>');
        if (p.source) {
            var src = esc(p.source.ref || '');
            if (p.source.section) src += ' &middot; ' + esc(p.source.section);
            if (p.source.asOf) src += ' &middot; as of ' + esc(p.source.asOf);
            html += row('Source', src);
            if (p.source.method) html += row('Method', '<span style="color:#c9d4e2">' + esc(p.source.method) + '</span>');
        } else if (p.kind === 'authored') {
            html += row('Source', '<span style="color:#e4564a">UNSOURCED</span>');
        }

        var consumers = (p.consumers || []).map(function (c) { return c.page; }).join(', ');
        html += row('Shown on', consumers ? esc(consumers)
            : '<span style="color:#d99a2b">no cockpit renders this</span>');
        html += row('Asserted by', (p.tests || []).length
            ? esc(p.tests.join(', '))
            : '<span style="color:#d99a2b">no gate asserts this</span>');

        return html;
    }

    function render(id) {
        var panel = document.getElementById('rz-basis-drawer-panel');
        if (!panel) return;
        if (!runtimeAuthorityAvailable()) {
            panel.innerHTML = '<h2 id="rz-basis-drawer-title" style="margin:0 0 8px;font-size:16px">'
                + 'Runtime basis unavailable</h2><p style="font-size:13px;color:#c9d4e2">'
                + 'UNAVAILABLE &mdash; the generated registry is a design snapshot, not current runtime '
                + 'authority. Restore the host cockpit&apos;s requested engine version and complete schema '
                + 'before opening <code>' + esc(id) + '</code>.</p>'
                + '<div style="margin-top:14px;display:flex;justify-content:flex-end">'
                + '<button type="button" data-basis-close style="background:#191b1f;color:#dbe5f0;'
                + 'border:1px solid #2e3138;border-radius:4px;padding:7px 14px;cursor:pointer;'
                + 'font:inherit;font-size:12.5px">Close</button></div>';
            return;
        }
        var html = renderRecord(id);
        html += '<div style="margin-top:14px;display:flex;gap:10px;justify-content:flex-end">'
            + '<button type="button" data-basis-close style="background:#191b1f;color:#dbe5f0;'
            + 'border:1px solid #2e3138;border-radius:4px;padding:7px 14px;cursor:pointer;'
            + 'font:inherit;font-size:12.5px">Close</button></div>';

        panel.innerHTML = html;
        panel.scrollTop = 0;
    }

    function open(id) {
        var host = ensureHost();
        if (!lastFocus) lastFocus = document.activeElement;
        render(id);
        host.style.display = 'flex';
        host.setAttribute('aria-hidden', 'false');
        var closeBtn = host.querySelector('[data-basis-close]');
        /* preventScroll: a long record must open at its title, not scrolled to the Close button */
        if (closeBtn && closeBtn.focus) closeBtn.focus({ preventScroll: true });
        var panel = document.getElementById('rz-basis-drawer-panel');
        if (panel) panel.scrollTop = 0;
    }

    /* v2.2.0 (PRD-CONV-BASIS-ENTRY, row C-A8) — a basis the registry cannot hold: a page-derived ratio or a
       placeholder state. The page supplies the record; this module owns the shell (one Escape listener, focus in
       and back, one close path). Two pages used to carry their own drawer, drifted apart, and added a keydown
       listener on every open that only an Escape ever removed. Every field is text: nothing is parsed as HTML. */
    function openEntry(entry) {
        if (!entry) return false;
        var host = ensureHost();
        if (!lastFocus) lastFocus = document.activeElement;
        var panel = document.getElementById('rz-basis-drawer-panel');
        if (!panel) return false;
        var inputs = '';
        for (var i = 0; i < (entry.inputs || []).length; i++) {
            inputs += '<div>' + esc(entry.inputs[i][0]) + ': <span style="color:#fff">' + esc(entry.inputs[i][1]) + '</span></div>';
        }
        var mode = String(entry.mode || 'UNAVAILABLE');
        var html = '<h2 id="rz-basis-drawer-title" style="margin:0 0 4px;font-size:16px">' + esc(entry.title) + '</h2>'
            + '<div style="font-size:11.5px;color:#8fa2b8;margin-bottom:10px">Page basis &middot; not a registry parameter</div>';
        html += row('Formula', esc(entry.formula));
        if (inputs) html += row('Inputs', inputs);
        html += row('Output', '<span role="status" data-output-state="' + esc(mode) + '" style="color:#fff;font-weight:600">' + esc(entry.output) + '</span>');
        html += row('Evidence', esc(mode));
        if (entry.scope) html += row('Scope', esc(entry.scope));
        if (entry.denominator) html += row('Denominator', esc(entry.denominator));
        html += row('Source', esc(entry.source || 'No source in the current basis'));
        if (entry.updated) html += row('Last update', esc(entry.updated));
        if (entry.note) html += '<p style="margin:10px 0 0;font-size:12.5px;line-height:1.5;color:#c9d4e2">' + esc(entry.note) + '</p>';
        html += '<div style="margin-top:14px;display:flex;justify-content:flex-end">'
            + '<button type="button" data-basis-close style="background:#191b1f;color:#dbe5f0;'
            + 'border:1px solid #2e3138;border-radius:4px;padding:7px 14px;cursor:pointer;'
            + 'font:inherit;font-size:12.5px">Close</button></div>';
        panel.innerHTML = html;
        host.style.display = 'flex';
        host.setAttribute('aria-hidden', 'false');
        var closeBtn = host.querySelector('[data-basis-close]');
        if (closeBtn && closeBtn.focus) closeBtn.focus({ preventScroll: true });
        panel.scrollTop = 0;
        return true;
    }

    document.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== document.body) {
            if (target.hasAttribute && target.hasAttribute('data-basis-close')) { close(); return; }
            if (target.hasAttribute && target.hasAttribute('data-basis-goto')) {
                render(target.getAttribute('data-basis-goto'));
                return;
            }
            /* a point inside a basis card (PRD-CONV-POINT-STATUS-TREND T3): the number opens its trend (js/rz-trend.js),
               the rest of the card opens the basis */
            if (target.hasAttribute && target.hasAttribute('data-trend')) return;
            if (target.hasAttribute && target.hasAttribute('data-basis-param')) {
                /* v2.1.0 — a hook INSIDE a diagram opens the right-side inspector, never this
                   centre modal: a scrim over the topology is the doc-27 §3.2 P0 that
                   INSPECTOR.md closed. A pan that moved the sheet is not a click. */
                if (target.closest && target.closest('svg')) {
                    if (root.__rzSvgPanMoved) return;
                    if (root.RZInspector && typeof root.RZInspector.openBasis === 'function') {
                        root.RZInspector.openBasis(target);
                        return;
                    }
                }
                open(target.getAttribute('data-basis-param'));
                return;
            }
            target = target.parentElement;
        }
    });
    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        var el = event.target;
        if (el && el.hasAttribute && el.hasAttribute('data-basis-param')) {
            event.preventDefault();
            if (el.closest && el.closest('svg') && root.RZInspector && typeof root.RZInspector.openBasis === 'function') {
                root.RZInspector.openBasis(el);
                return;
            }
            open(el.getAttribute('data-basis-param'));
        }
    });

    /* ── Glossary tooltips, wired from the registry ─────────────────────────────
       Plan B2 asked that every parameter with an `explainKey` get its tooltip wired, with
       the mapping GENERATED rather than hand-authored on each page. Two rules make that safe:

       1. The tooltip goes on the LABEL, never on the value cell. The value cell already opens
          this drawer, and the two answer different questions — the drawer says where THIS
          NUMBER came from, the tooltip says what the TERM means. Putting both on one element
          would give it two panels and two focus behaviours.
       2. Nothing is written into the page. The key names a glossary entry; rz-explain.js owns
          the text, so a definition can never drift between a cockpit and the glossary.

       A page without rz-explain.js loaded simply gets no tooltips — the attribute is inert. */
    /* Deliberately narrow. A first version also accepted `label`, `th`, `dt` and `.panel-title`;
       those match EARLIER in document order inside a row than the cell's own label, so a hook
       picked up the heading of the panel it sits in and datahall's wiring fell from nine to
       four. A label selector that can match the wrong label is worse than one that matches
       nothing — a tooltip on the wrong term is a wrong answer, a missing one is a gap. */
    var LABEL_SELECTORS = '.k,.k-lbl,.data-lbl,.bb-lbl,.kpi-label,.kpi-lbl,.metric-label,'
        + '.kv-label,.basis-label,.stat-label,.card-label';
    var ROW_SELECTORS = '.kv,.data-row,.sp-row,.bb-cell,.basis-cell,.status-item,.metric-row,'
        + '.kpi,.kpi-card,.stat-row,.meta-chip';

    function labelFor(hook) {
        /* The label is the nearest preceding sibling that looks like one, else a labelled
           descendant of the row the hook sits in. Both shapes exist across these cockpits. */
        var sib = hook.previousElementSibling;
        while (sib) {
            if (sib.matches && sib.matches(LABEL_SELECTORS)) return sib;
            sib = sib.previousElementSibling;
        }
        var row = hook.closest ? hook.closest(ROW_SELECTORS) : null;
        var inRow = row ? row.querySelector(LABEL_SELECTORS) : null;
        if (inRow && inRow !== hook && !inRow.contains(hook)) return inRow;
        /* Chip form: the value sits in a <b> inside an element that carries the term as its own
           text — "IT <b>30,000</b> kW". There is no separate label element, so the container IS
           the label. Only accept it when it has text of its own beyond the hook, otherwise the
           tooltip would attach to a wrapper that reads as nothing. */
        var host = hook.parentElement;
        if (host && !host.hasAttribute('data-basis-param')) {
            var own = '';
            for (var n = 0; n < host.childNodes.length; n++) {
                if (host.childNodes[n].nodeType === 3) own += host.childNodes[n].textContent;
            }
            if (own.replace(/[\s\u00b7|:/]/g, '').length >= 2) return host;
        }
        return null;
    }

    function wireExplainKeys() {
        var reg = registry();
        if (!reg) return 0;
        var keyById = {};
        for (var i = 0; i < reg.parameters.length; i++) {
            var p = reg.parameters[i];
            if (p.explainKey) keyById[p.id] = p.explainKey;
        }
        var hooks = document.querySelectorAll('[data-basis-param]');
        var wired = 0;
        for (var h = 0; h < hooks.length; h++) {
            var key = keyById[hooks[h].getAttribute('data-basis-param')];
            if (!key) continue;
            var label = labelFor(hooks[h]);
            /* Never on the hook itself, and never twice. */
            if (!label || label === hooks[h] || label.hasAttribute('data-explain')) continue;
            if (label.hasAttribute('data-basis-param')) continue;
            label.setAttribute('data-explain', key);
            wired += 1;
        }
        /* rz-explain.js exposes attach(el, key) for one element and attachExplicit(root) for a
           subtree — this needs the second. Calling attach() would silently wire nothing. */
        if (wired && root.RZExplain && typeof root.RZExplain.attachExplicit === 'function') {
            root.RZExplain.attachExplicit(document);
        }
        return wired;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wireExplainKeys);
    } else {
        wireExplainKeys();
    }

    root.RZBasisDrawer = {
        open: open,
        openEntry: openEntry,
        close: close,
        get: byId,
        /* v2.1.0 — the record HTML, for any host that is not this modal. */
        renderRecord: renderRecord,
        evidenceInfo: evidenceInfo,
        format: fmt,
        authorityAvailable: runtimeAuthorityAvailable,
        /* Exposed so a gate can assert the page's markup and the registry agree. */
        /* Exposed so a gate can assert the wiring actually happened in a real render. */
        wireExplainKeys: wireExplainKeys,
        ids: function () {
            var reg = registry();
            if (!reg) return [];
            var out = [];
            for (var i = 0; i < reg.parameters.length; i++) out.push(reg.parameters[i].id);
            return out;
        }
    };
}(window));
