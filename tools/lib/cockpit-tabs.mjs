/**
 * Cockpit tab activation for render gates.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every render gate on this site measures what is VISIBLE, and every tabbed cockpit hides its
 * inactive panels with `display:none`. The two facts together mean a gate walks a ten-tab page,
 * measures the one panel that happens to be open, finds nothing wrong, and reports PASS.
 *
 * On datahallAI.html the default tab is `dash`, which contains ZERO <svg> elements — so
 * tools/audit-legibility.mjs has been running --strict against that page in the ship gate,
 * finding nothing, while eight tabs carried ~2,050 labels below the legibility floor and ~200
 * overlapping label pairs. The gate was not misconfigured; it was structurally blind.
 *
 * THREE RULES, EACH FIXING SOMETHING THAT ALREADY WENT WRONG
 * ---------------------------------------------------------
 * 1. ASSERT, NEVER ATTEMPT. tools/_uiux_dcai_probe.mjs does `if (btn) btn.click()`. A renamed or
 *    missing tab is silent there, so eight tabs' worth of "evidence" can be captured from one
 *    panel and nothing says so. Every activation here throws.
 * 2. WAIT FOR A REAL BOX, NOT A TIMER. Panels are drawn at parse time into a hidden container,
 *    so the first getBoundingClientRect() after the panel becomes visible is the first honest
 *    layout. A fixed sleep either wastes time or measures the pre-layout state.
 * 3. YIELD TWO FRAMES. Level-of-detail runs on tab activation and must have applied its classes
 *    before a gate reads font sizes; measuring in between produces a page of nonsense that looks
 *    like a finding.
 */

/**
 * Declared tab sets. A page with no entry here is measured as it loads, exactly as before —
 * adding a page is deliberate, and so is declaring that a page has nothing to activate.
 */
const READINESS_MS = Number(process.env.RZ_TAB_READY_MS || 30000);

export const TAB_SETS = Object.freeze({
    'datahallAI.html': Object.freeze({
        cockpit: 'dc-ai',
        bar: '#tabs',
        attr: 'data-t',
        panelPrefix: 'p-',
        subBar: '#elecTabs',
        subAttr: 'data-ep',
        subPanelPrefix: 'ep-',
        diagrams: Object.freeze([
            { tab: 'over', selector: '#bldgSvg', label: 'building isometric' },
            /* v3.6.3 — all FOUR floors, not just the one the first polygon opens. They share
               #floorSvg and are redrawn per floor, so each is its own view with its own labels:
               the ground floor carries 222, floor 2 78, floor 3 64 and the roof 84. Listing only
               the first meant three of them stayed exactly as unmeasured as the drill-down itself
               had been. */
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — ground',
              reveal: { click: '#bldgSvg [data-floor="gf"]', expect: '#floorDetail' } },
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — level 2',
              reveal: { click: '#bldgSvg [data-floor="f2"]', expect: '#floorDetail' } },
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — level 3',
              reveal: { click: '#bldgSvg [data-floor="f3"]', expect: '#floorDetail' } },
            /* v3.21.3 — eight engine halls stack two a level, so floors 4 and 5 are hall levels too. */
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — level 4',
              reveal: { click: '#bldgSvg [data-floor="f4"]', expect: '#floorDetail' } },
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — level 5',
              reveal: { click: '#bldgSvg [data-floor="f5"]', expect: '#floorDetail' } },
            { tab: 'over', selector: '#floorSvg', label: 'floor plan — roof',
              reveal: { click: '#bldgSvg [data-floor="roof"]', expect: '#floorDetail' } },
            /* PRD-DCAI-HALL-DEPTH A1: the hall opens on its 2D floor; the engineering drawing is the Drawing view */
            { tab: 'hall', selector: '#hSvg', label: 'data hall',
              reveal: { click: '#p-hall .dh-proj [data-view="drawing"]', expect: '#hSvg' } },
            { tab: 'rack', selector: '#hmiRackSvg', label: 'rack architecture' },
            { tab: 'cool', selector: '#hmiCoolSvg', label: 'cooling P&ID' },
            /* v3.120.2 (PRD-DCAI-HALL-DEPTH A14) — the Cooling tab shows four sheets and only the P&ID above was
               named, so "PRESSURISATION" ran into "DEGASSER" on DH-M-101 with every gate green. Room Layout's
               DH-A-101 was unnamed too. tools/test-dcai-drawing-coverage.mjs fails on any visible drawing missing here. */
            { tab: 'cool', selector: '#hmiCoolOverSvg', label: 'cooling overview DH-M-101' },
            { tab: 'cool', selector: '#hmiCoolPlantSvg', label: 'cooling plant' },
            { tab: 'cool', selector: '#hmiCoolRowsSvg', label: 'cooling CDU line' },
            { tab: 'over', selector: '#hmiFloorPlanSvg', label: 'hall floor plan DH-A-101' },
            { tab: 'elec', sub: 'overview', selector: '#hmiElecOvSvg', label: 'electrical overview' },
            { tab: 'elec', sub: 'dh01', selector: '#hmiElecDH1Svg', label: 'DH-01 SLD' },
            { tab: 'elec', sub: 'dh02', selector: '#hmiElecDH2Svg', label: 'DH-02 SLD' },
            { tab: 'elec', sub: 'dh03', selector: '#hmiElecDH3Svg', label: 'DH-03 SLD' },
            { tab: 'elec', sub: 'dh04', selector: '#hmiElecDH4Svg', label: 'DH-04 SLD' },
            /* v3.21.3 — the engine runs eight halls; each sheet is drawn when its sub-tab opens. */
            { tab: 'elec', sub: 'dh05', selector: '#hmiElecDH5Svg', label: 'DH-05 SLD' },
            { tab: 'elec', sub: 'dh06', selector: '#hmiElecDH6Svg', label: 'DH-06 SLD' },
            { tab: 'elec', sub: 'dh07', selector: '#hmiElecDH7Svg', label: 'DH-07 SLD' },
            { tab: 'elec', sub: 'dh08', selector: '#hmiElecDH8Svg', label: 'DH-08 SLD' },
            /* v2.13.0 §A7 — the Network tab is three views behind one scoped sub-bar (#netTabs,
               data-np, np-*), the same entry-level override the fire workstation uses. */
            { tab: 'net', sub: 'fabric', selector: '#hmiNetSvg', label: 'network compute fabric', subBar: '#netTabs', subAttr: 'data-np', subPanelPrefix: 'np-' },
            { tab: 'net', sub: 'wan', selector: '#hmiWanSvg', label: 'corporate and DC internet', subBar: '#netTabs', subAttr: 'data-np', subPanelPrefix: 'np-' },
            { tab: 'net', sub: 'sec', selector: '#hmiSecSvg', label: 'security zones and conduits', subBar: '#netTabs', subAttr: 'data-np', subPanelPrefix: 'np-' },
            /* v2.3.0 §A6 — the fire workstation: three HTML views and the mimic behind one scoped sub-bar.
               Points is listed FIRST so the panel's HTML is measured with its default view visible. */
            { tab: 'fire', sub: 'points', kind: 'html', selector: '#fp-points', label: 'fire point list', subBar: '#fireTabs', subAttr: 'data-fp', subPanelPrefix: 'fp-' },
            { tab: 'fire', sub: 'zones', kind: 'html', selector: '#fp-zones', label: 'fire zones', subBar: '#fireTabs', subAttr: 'data-fp', subPanelPrefix: 'fp-' },
            { tab: 'fire', sub: 'cause-effect', kind: 'html', selector: '#fp-cause-effect', label: 'fire cause & effect', subBar: '#fireTabs', subAttr: 'data-fp', subPanelPrefix: 'fp-' },
            { tab: 'fire', sub: 'mimic', selector: '#hmiFireSvg', label: 'fire mimic', subBar: '#fireTabs', subAttr: 'data-fp', subPanelPrefix: 'fp-' },
            { tab: 'bms', selector: '#hmiBmsSvg', label: 'BMS architecture' },
        ]),
    }),
});

/**
 * Pages that are deliberately NOT in TAB_SETS, with the reason. A missing entry should be a
 * recorded decision, not an oversight — that distinction is the whole point of this file.
 */
export const NO_TAB_SET = Object.freeze({
    'chiller-plant.html': 'single #pidSvg, no tab system',
    'fire-system.html': 'single #fire-svg, no tab system',
    'water-system.html': 'single #water-svg, no tab system',
    'EPMS_Telemetry.html': 'single svg#viewport, no tab system',
    'fuel-system.html': 'single #fuel-svg (v2.7.0), no tab system',
    'ict.html': 'svg.ict-arch is rebuilt per segment by selectSegment(); the default IT segment is measured (v2.9.0)',
    'datahall.html': 'rack field is HTML; no SVG process diagram exists',
});

/**
 * Activate the tab (and electrical sub-tab) an entry lives on, then wait until its diagram has
 * really laid out. Throws on anything unexpected — see rule 1 above.
 */
export async function activateTab(page, set, entry) {
    if (entry.tab) {
        const outcome = await page.evaluate((spec) => {
            const btn = document.querySelector(`${spec.bar} [${spec.attr}="${spec.key}"]`);
            if (!btn) return { ok: false, why: `no ${spec.attr}="${spec.key}" button in ${spec.bar}` };
            btn.click();
            const panel = document.getElementById(spec.panelId);
            if (!panel) return { ok: false, why: `no panel #${spec.panelId}` };
            if (!panel.classList.contains('on')) {
                return { ok: false, why: `#${spec.panelId} did not become .on after click` };
            }
            const box = panel.getBoundingClientRect();
            if (box.width < 2 || box.height < 2) {
                return { ok: false, why: `#${spec.panelId} is .on but has a ${Math.round(box.width)}x${Math.round(box.height)} box` };
            }
            return { ok: true };
        }, { bar: set.bar, attr: set.attr, key: entry.tab, panelId: set.panelPrefix + entry.tab });
        if (!outcome.ok) throw new Error(`activateTab(${entry.tab}): ${outcome.why}`);
    }

    if (entry.sub) {
        /* v2.3.0: an entry may name its own sub-bar (the fire workstation strip) — the set's is the default */
        const outcome = await page.evaluate((spec) => {
            const btn = document.querySelector(`${spec.bar} [${spec.attr}="${spec.key}"]`);
            if (!btn) return { ok: false, why: `no ${spec.attr}="${spec.key}" button in ${spec.bar}` };
            btn.click();
            const panel = document.getElementById(spec.panelId);
            if (!panel) return { ok: false, why: `no sub-panel #${spec.panelId}` };
            if (!panel.classList.contains('on')) {
                return { ok: false, why: `#${spec.panelId} did not become .on after click` };
            }
            return { ok: true };
        }, { bar: entry.subBar || set.subBar, attr: entry.subAttr || set.subAttr, key: entry.sub, panelId: (entry.subPanelPrefix || set.subPanelPrefix) + entry.sub });
        if (!outcome.ok) throw new Error(`activateTab(${entry.tab}/${entry.sub}): ${outcome.why}`);
    }

    /* v3.6.3 — RULE 4: A VIEW REACHED BY A CLICK INSIDE A DIAGRAM IS STILL A VIEW.
       #floorSvg sits in #floorDetail, which is display:none until the reader clicks a floor in the
       building isometric. It was listed here and measured for months as a 0x0 box with 0 labels —
       a clean row that meant "never looked". Opened, it carries 191 of 222 labels under the floor,
       the smallest at 4 px. A drill-down declares how it is reached, and the reveal ASSERTS like
       every other activation here: a selector that matches nothing, or a container that does not
       become visible, throws rather than silently measuring the closed state. */
    if (entry.reveal) {
        const outcome = await page.evaluate((spec) => {
            const trigger = document.querySelector(spec.click);
            if (!trigger) return { ok: false, why: `no reveal trigger ${spec.click}` };
            trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            const shown = document.querySelector(spec.expect);
            if (!shown) return { ok: false, why: `no reveal target ${spec.expect}` };
            if (getComputedStyle(shown).display === 'none') {
                return { ok: false, why: `${spec.expect} is still display:none after clicking ${spec.click}` };
            }
            return { ok: true };
        }, entry.reveal);
        if (!outcome.ok) throw new Error(`activateTab(${entry.tab}/${entry.label || entry.selector}) reveal: ${outcome.why}`);
    }

    /* Rule 2 — the diagram must have text with a real box before anything measures it.
       An HTML entry (kind:'html') waits for its container to have a box instead.

       v3.11.6 — READINESS_MS is a readiness wait, NOT a speed budget, and the two are easy to
       confuse. At 10 s this timeout failed `test-conv-geometry` and
       `test-datahall-ai-inspector-runtime` intermittently on a loaded machine — proven NOT to be a
       page defect: both gates fail identically on the pre-change tree, and walking all 21
       datahallAI entries through this same function on an idle box readies every one of them. A
       cold navigation on this box can exceed 45 s while the file itself serves in 3 ms, so a
       10 s wall-clock limit here asserts the machine's speed, which is not what any caller wants
       to measure. A tab that never readies still fails — it just takes longer to say so. Override
       with RZ_TAB_READY_MS when a caller genuinely wants a tighter bound. */
    await page.waitForFunction((selector, kind) => {
        const el = document.querySelector(selector);
        if (!el) return false;
        if (kind === 'html') { const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2; }
        const texts = [...el.querySelectorAll('text')];
        if (!texts.length) return true;             // a diagram with no labels is legitimately ready
        /* an HMI sheet hides its level-of-detail text (data-lod) below the LOD floor, so the first <text> may be
           legitimately 0 x 0 — ready means ANY label has a box (v3.60.0: the fire mimic's first text is an LOD-2 note) */
        return texts.some((t) => t.getBoundingClientRect().height > 0);
    }, { timeout: READINESS_MS }, entry.selector, entry.kind || 'svg');

    /* Rule 3 — two frames, so any level-of-detail pass triggered by the tab change has applied. */
    await page.evaluate(() => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
}

/** Flatten the declared diagrams for a page, or null when the page declares no tab set. */
export function diagramsFor(page) {
    const set = TAB_SETS[page];
    if (!set) return null;
    return set.diagrams.map((entry) => ({ ...entry, page, set }));
}
