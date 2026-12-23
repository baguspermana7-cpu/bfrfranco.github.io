#!/usr/bin/env python3
"""
build-incidents.py — render the root-gated DC-Incidents dossier.

Reads data/incidents/*.json (provenance-mandatory corpus) and writes:
  - dc-incidents.html            (hub: ranked, sortable incident index)
  - incident-<slug>.html         (one dedicated dossier page per incident)

Every page is gated (enforceTierFeatureAccess('dc-incidents'), root-only via the
page-access flag) and audit-passing (version stamp, mobile patch, dark palette,
gate markup, cookie consent). Ranking is a transparent composite of the sourced
magnitude sub-scores. Run:  python3 tools/build-incidents.py --apply
"""
import json
import glob
import os
import argparse
import html
from datetime import datetime
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import incidents_fmea  # noqa: E402  — retrospective FMEA section + its CSS
import incidents_response  # noqa: E402  — who did what / who should, by role
import relations_lib  # noqa: E402  — PRD-Q01 dossier #related rows from data/relations.json
import incidents_reproduce  # noqa: E402  — PRD-Q03: reproduce the record's stated conditions in a calculator
import incidents_patterns  # noqa: E402  — PRD-Q18: pattern analytics page + _patterns.json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import incident_rules  # noqa: E402  — PRD-Q09: sourcing.state, publisher registry, primary count

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data", "incidents")
_RP_BASELINES = incidents_reproduce.load_baselines()
VER_TAG = "2026-08-01-gloss"

CATEGORY_LABEL = {
    "power": "Power", "cooling": "Cooling", "network": "Network",
    "software": "Software", "human": "Human error", "fire": "Fire",
    "flood": "Flood/Water", "supply": "Supply chain",
    # PRD-Q18 FR-9: every category in use carries a label (gate L8: no raw id on any page)
    "config-error": "Configuration error", "control-plane": "Control plane", "authentication": "Authentication",
    "storage": "Storage", "change-management": "Change management",
}
CATEGORY_TONE = {
    "power": "amber", "cooling": "cyan", "network": "cyan", "software": "amber",
    "human": "red", "fire": "red", "flood": "cyan", "supply": "amber",
}
REF_TONE = {
    "official-postmortem": "green", "regulatory": "green", "vendor-status": "cyan", "party-statement": "cyan",
    "news": "amber", "linkedin": "cyan", "x": "cyan", "forum": "muted",
}

# ── magnitude ranking (transparent, sourced sub-scores 0-10) ──
WEIGHTS = {"blastRadiusScore": 0.35, "usersScore": 0.25, "financialScore": 0.20, "durationScore": 0.20}


def magnitude_score(inc):
    m = inc.get("magnitude", {})
    return round(sum(WEIGHTS[k] * float(m.get(k, 0)) for k in WEIGHTS), 3)


def esc(s):
    return html.escape(str(s), quote=True)


# ── RZExplain linkify: wrap the first occurrence of each glossary term in prose with a
#    data-explain span (wired by rz-explain.js wireAll — robust vs the alias-scan cache). ──
import re as _re
_TERMS = [
    ("automatic transfer switch", "automatic-transfer-switch"), ("single point of failure", "single-point-of-failure"),
    ("safe deployment process", "safe-deployment"), ("safe deployment", "safe-deployment"),
    ("cascading failure", "cascading-failure"), ("control plane", "control-plane"), ("data plane", "data-plane"),
    ("thermal runaway", "thermal-runaway"), ("blast radius", "blast-radius"), ("static switch", "static-transfer-switch"),
    ("static transfer switch", "static-transfer-switch"), ("free cooling", "free-cooling"), ("retry storm", "retry-storm"),
    ("race condition", "race-condition"), ("feature file", "feature-file"), ("lithium-ion", "lithium-ion-battery"),
    ("de-energisation", "de-energisation"), ("de-energization", "de-energisation"), ("switchgear", "switchgear"),
    ("chiller", "chiller"), ("failover", "failover"), ("post-mortem", "postmortem"), ("postmortem", "postmortem"),
    ("genset", "genset"), ("DDoS", "ddos"), ("BGP", "bgp"),
]
# longest-first so multi-word terms win
_TERMS.sort(key=lambda kv: -len(kv[0]))


def linkify(text, used=None):
    """esc() then wrap the first occurrence of each known term in a data-explain span. Pass a shared 'used' set to dedupe across a page."""
    s = esc(text or "")
    if used is None:
        used = set()
    for term, key in _TERMS:
        if key in used:
            continue
        pat = _re.compile(r"(?<![\w-])(" + _re.escape(term) + r")(?![\w-])", _re.IGNORECASE)
        m = pat.search(s)
        if m:
            span = f'<span data-explain="{key}" tabindex="0">{m.group(1)}</span>'
            s = s[:m.start()] + span + s[m.end():]
            used.add(key)
    return s


CSS = r"""
    /* ── Governed Incident Dossier — editorial register (v3): graphite + one amber, as the journal (owner 2026-10-15),
       IBM Plex Sans throughout, evidence-class provenance. Accent vars remapped so all components
       re-skin. AA-contrast in both themes. No gradients / glass / dot-grid (anti-slop). */
    :root:not([data-theme="dark"]) {
        --bg:#f8f9fa; --surface:#ffffff; --surface-2:#eef0f2; --line:rgba(40,44,52,0.12);
        --text:#343a40; --text-strong:#16181d; --text-body:#3f454d; --muted:#5c6470;
        --cyan:#5c6470; --amber:#92400e; --green:#2f7d54; --red:#9c3b32; --gold:#92400e;
        --hero-ink:#f8f9fa; --hero-bg:#16181d; --shadow-deep:rgba(40,44,52,0.10);
    }
    [data-theme="dark"] {
        --bg:#0e0f12; --surface:#16181d; --surface-2:#1c1e23; --line:rgba(160,168,180,0.14);
        --text:#cfd3da; --text-strong:#eef0f3; --text-body:#bfc4cc; --muted:#969eaa;
        --cyan:#969eaa; --amber:#e8b563; --green:#6aa588; --red:#cf9384; --gold:#e8b563;
        --hero-ink:#cfd3da; --hero-bg:#121316; --shadow-deep:rgba(0,0,0,0.5);
    }
    * { box-sizing:border-box; }
    html,body { margin:0; padding:0; }
    body { background:var(--bg); color:var(--text); font-family:"IBM Plex Sans",system-ui,sans-serif; line-height:1.62; }
    a { color:var(--cyan); }
    h1,h2,.serif { font-family:'IBM Plex Sans',system-ui,sans-serif; font-weight:600; letter-spacing:-0.01em; }
    .wrap { max-width:1120px; margin:0 auto; padding:1.5rem 1.1rem 3rem; }
    .nav-container { display:flex; align-items:center; justify-content:space-between; width:100%; max-width:1120px; margin:0 auto; }
    .nav-logo { display:flex; align-items:center; }
    .nav-avatar { width:34px; height:34px; border-radius:50%; }
    .nav-menu { display:flex; gap:1rem; list-style:none; margin:0; padding:0; }
    .nav-menu a { color:var(--text-body); text-decoration:none; font-size:0.85rem; font-weight:600; }
    .nav-menu a:hover { color:var(--cyan); }
    .nav-right { display:flex; align-items:center; gap:0.6rem; }
    .lock-tag { font-family:'JetBrains Mono',monospace; font-size:0.66rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--red); border:1px solid var(--red); border-radius:2px; padding:0.12rem 0.5rem; }
    h1 { font-size:2.4rem; color:var(--text-strong); margin:0.35rem 0 0.5rem; line-height:1.12; }
    h2 { font-size:1.4rem; color:var(--text-strong); margin:2rem 0 0.75rem; }
    .eyebrow { font-family:'JetBrains Mono',monospace; font-size:0.72rem; letter-spacing:0.14em; text-transform:uppercase; color:var(--muted); }
    .lede { color:var(--text-body); font-size:0.98rem; max-width:70ch; }
    .chips { display:flex; flex-wrap:wrap; gap:0.4rem; margin:0.7rem 0; }
    .chip { font-family:'JetBrains Mono',monospace; font-size:0.7rem; padding:0.2rem 0.55rem; border-radius:2px; border:1px solid var(--line); color:var(--text-body); background:var(--surface-2); white-space:nowrap; }
    /* A chip carries the operator name, which can be a whole sentence ("Google Cloud
       (impacted tenant); STT GDC / Tata Communications JV (named as the third-party …").
       nowrap made that one chip 1120px wide and pushed the GCP Delhi dossier into a
       1260px page at a 1100px viewport. Short chips are unaffected: normal wrapping
       only engages when a chip would not fit its row. */
    .chips .chip { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
    /* State lives in the text colour; a coloured left stripe is the decoration UX law #14 bans. */
    .chip.cyan { color:var(--cyan); }
    .chip.amber { color:var(--amber); }
    .chip.green { color:var(--green); }
    .chip.red { color:var(--red); }
    .metabar { font-family:'JetBrains Mono',monospace; font-size:11px; letter-spacing:0.04em; color:var(--muted); margin:12px 0; display:flex; flex-wrap:wrap; gap:8px; align-items:center; font-variant-numeric:tabular-nums slashed-zero; }
    .metabar b { color:var(--text-body); font-weight:600; }
    .metabar .sep { color:var(--line); }
    .chip.muted { color:var(--muted); }
    .card { background:var(--surface); border:1px solid var(--line); border-radius:4px; padding:1rem 1.1rem; margin-top:0.9rem; }
    .table-wrap { overflow-x:auto; border:1px solid var(--line); border-radius:4px; margin-top:0.9rem; }
    table.inc-index { width:100%; border-collapse:collapse; font-size:0.86rem; min-width:760px; font-variant-numeric:tabular-nums slashed-zero; }
    table.inc-index th { text-align:left; font-family:'JetBrains Mono',monospace; font-size:0.68rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--muted); padding:0.6rem 0.7rem; border-bottom:1px solid var(--line); background:var(--surface-2); }
    table.inc-index td { padding:0.6rem 0.7rem; border-bottom:1px solid var(--line); color:var(--text-body); vertical-align:top; }
    table.inc-index tr:hover td { background:var(--surface-2); }
    table.inc-index a { font-weight:700; color:var(--text-strong); text-decoration:none; }
    table.inc-index a:hover { color:var(--cyan); text-decoration:underline; }
    /* rich incident table (reference-2 style) */
    table.itbl { min-width:1120px; }
    table.itbl td { vertical-align:middle; }
    /* v1.134.20 — the title and summary columns ellipsise so the table's columns line up,
       which is the right call for a dense index. But the cut text was reachable only by
       navigating to the incident: a summary lost 238-298px of its sentence with no way to read
       it in place. Each carries its full text in a title attribute now, so the truncation is
       deliberate AND non-lossy — which is the condition the legibility audit checks for. */
    .itr { cursor:pointer; }
    .itr:hover td { background:var(--surface-2); }
    .c-id .itid { font-family:'JetBrains Mono',monospace; font-size:0.7rem; color:var(--muted); white-space:nowrap; }
    .c-title { max-width:300px; }
    /* Titles wrap instead of ending in an ellipsis: eight titles were cut by 28-183 px and
       tools/audit-legibility.mjs counts a clipped title as unreadable, which it is. */
    .c-title .itt { display:block; font-weight:700; color:var(--text-strong); text-decoration:none; font-size:0.9rem; line-height:1.25; }
    .itr:hover .itt { color:var(--cyan); }
    .c-title .its { color:var(--muted); font-size:0.76rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:0.1rem; }
    .sev-chip { font-family:'JetBrains Mono',monospace; font-size:0.66rem; font-weight:600; padding:0.12rem 0.5rem; border-radius:2px; border:1px solid; white-space:nowrap; }
    .sev-b-critical { color:var(--red); border-color:var(--red); }
    .sev-b-high { color:var(--amber); border-color:var(--amber); }
    .sev-b-medium { color:var(--green); border-color:var(--green); }
    .sev-b-low { color:var(--muted); border-color:var(--line); }
    .st-chip { font-family:'JetBrains Mono',monospace; font-size:0.64rem; padding:0.12rem 0.45rem; border-radius:2px; border:1px solid var(--line); white-space:nowrap; }
    .st-off { color:var(--green); border-color:color-mix(in srgb, var(--green) 45%, var(--line)); }
    .st-press { color:var(--amber); border-color:color-mix(in srgb, var(--amber) 45%, var(--line)); }
    .st-seed { display:block; margin-top:4px; font-family:'JetBrains Mono',monospace; font-size:11px; color:var(--muted); white-space:normal; }
    .c-region { min-width:170px; }
    .c-region .iflag { font-size:1.05rem; margin-right:0.45rem; vertical-align:middle; }
    .c-region .ireg { display:inline-flex; flex-direction:column; vertical-align:middle; }
    .c-region .ireg b { color:var(--text-body); font-weight:600; font-size:0.82rem; }
    .c-region .ireg i { color:var(--muted); font-style:normal; font-size:0.72rem; }
    .c-mono { font-family:'JetBrains Mono',monospace; font-size:0.78rem; color:var(--text-body); white-space:nowrap; }
    .c-blast { color:var(--text-strong); font-weight:600; } .c-blast .c-u { color:var(--muted); font-weight:400; font-size:0.68rem; }
    .ibars { display:inline-flex; gap:2px; }
    .ibars i { width:7px; height:9px; border-radius:1px; display:block; }
    .itags { display:flex; gap:0.25rem; max-width:150px; flex-wrap:wrap; }
    .c-go { color:var(--muted); font-size:1rem; text-align:center; }
    .itr:hover .c-go { color:var(--cyan); }
    /* incident-view tabs (List / Risk map / Semantic / Analytics) */
    .iv-tabs { display:flex; gap:1.25rem; border-bottom:1px solid var(--line); margin:0.5rem 0 0.25rem; flex-wrap:wrap; }
    .iv-tabs a { font-family:'JetBrains Mono',monospace; font-size:0.6875rem; letter-spacing:0.03em; color:var(--muted); text-decoration:none; padding:0.5rem 0.125rem; border-bottom:2px solid transparent; }
    .iv-tabs a:hover { color:var(--text-strong); }
    .iv-tabs a.on { color:var(--text-strong); border-bottom-color:var(--cyan); }
    .rank-badge { font-family:'JetBrains Mono',monospace; font-weight:700; color:var(--amber); font-variant-numeric:tabular-nums slashed-zero; }
    .mag-bar { height:5px; border-radius:0; background:var(--line); margin-top:0.35rem; overflow:hidden; }
    .mag-bar > span { display:block; height:4px; background:var(--amber); }
    ul.tight { margin:0.4rem 0 0; padding-left:1.15rem; }
    ul.tight li { color:var(--text-body); margin:0.3rem 0; font-size:0.92rem; }
    .soe { list-style:none; margin:0.6rem 0 0; padding:0; }
    .soe li { display:grid; grid-template-columns:170px 1fr; gap:0.7rem; padding:0.5rem 0; border-bottom:1px solid var(--line); }
    .soe time { font-family:'JetBrains Mono',monospace; font-size:0.76rem; color:var(--muted); font-variant-numeric:tabular-nums slashed-zero; }
    .soe .ev { color:var(--text-body); font-size:0.9rem; }
    .phase-chip { font-family:'JetBrains Mono',monospace; font-size:0.62rem; text-transform:uppercase; letter-spacing:0.05em; color:var(--amber); border:1px solid var(--line); border-radius:2px; padding:0.05rem 0.4rem; margin-right:0.4rem; white-space:nowrap; font-variant-numeric:tabular-nums; }
    table.metrics { width:100%; border-collapse:collapse; font-size:0.88rem; font-variant-numeric:tabular-nums slashed-zero; }
    table.metrics td { padding:0.5rem 0.7rem; border-bottom:1px solid var(--line); vertical-align:top; }
    table.metrics .mlabel { color:var(--muted); font-family:'JetBrains Mono',monospace; font-size:0.76rem; width:38%; white-space:nowrap; }
    table.metrics .mval { color:var(--text-body); }
    .ca-block { background:var(--surface); border:1px solid var(--line); border-radius:4px; padding:0.7rem 1rem; margin-top:0.7rem; }
    .ca-block h3 { margin:0 0 0.3rem; font-size:0.92rem; color:var(--text-strong); }
    .ca-block p { margin:0; color:var(--text-body); font-size:0.9rem; }
    /* reading column — constrain prose to a comfortable measure, justified like RZ articles */
    .reading-col { max-width:820px; margin:0 auto; }
    .reading-col p.lede, .reading-col .card p, .reading-col .ca-block p, .reading-col ul.tight li { text-align:justify; -webkit-hyphens:auto; hyphens:auto; }
    .card p { margin:0; }
    .card > p + p, .card p + p { margin-top:0.7rem; }
    .mag-trace { font-family:'JetBrains Mono',monospace; font-size:0.74rem; color:var(--text-body); background:var(--surface-2); border:1px solid var(--line); border-radius:4px; padding:0.5rem 0.7rem; margin-top:0.5rem; font-variant-numeric:tabular-nums slashed-zero; }
    .mag-trace b { color:var(--text-strong); }
    .imp-tag { font-family:'JetBrains Mono',monospace; font-size:0.66rem; letter-spacing:0.04em; text-transform:uppercase; color:var(--cyan); font-weight:700; margin-right:0.35rem; }
    .coe-meta { display:inline-block; font-family:'JetBrains Mono',monospace; font-size:0.72rem; color:var(--muted); background:var(--surface-2); border:1px solid var(--line); border-radius:2px; padding:0.05rem 0.4rem; margin-left:0.2rem; white-space:normal; }
    /* FAQ / methodology */
    details.faq { border:1px solid var(--line); border-radius:4px; background:var(--surface); margin:0.8rem 0 0.4rem; }
    details.faq > summary { cursor:pointer; padding:0.7rem 0.9rem; font-family:'JetBrains Mono',monospace; font-size:0.74rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--text-strong); list-style:none; }
    details.faq > summary::-webkit-details-marker { display:none; }
    details.faq > summary::before { content:"+ "; color:var(--cyan); }
    details.faq[open] > summary::before { content:"– "; }
    details.faq .faq-body { padding:0 0.9rem 0.9rem; }
    details.faq h4 { font-family:'IBM Plex Sans',system-ui,sans-serif; font-size:0.98rem; color:var(--text-strong); margin:0.8rem 0 0.2rem; }
    details.faq p, details.faq li { color:var(--text-body); font-size:0.88rem; }
    /* share bar (RZ standard) — editorial thin buttons */
    .share-buttons { display:flex; align-items:center; gap:0.5rem; margin:1.4rem 0 0.4rem; padding-top:1rem; border-top:1px solid var(--line); }
    .share-label { font-family:'JetBrains Mono',monospace; font-size:0.68rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--muted); margin-right:0.2rem; }
    .share-btn { width:32px; height:32px; display:inline-flex; align-items:center; justify-content:center; background:var(--surface-2); border:1px solid var(--line); border-radius:4px; color:var(--text-body); cursor:pointer; padding:0; }
    .share-btn:hover { border-color:var(--cyan); color:var(--cyan); }
    .share-btn svg { width:15px; height:15px; }
    /* ── inline-SVG visualizations (theme-aware via vars) ── */
    .inc-map { height:410px; margin-top:0.4rem; border:1px solid var(--line); border-radius:4px; overflow:hidden; background:#121316; z-index:1; }
    .inc-map .leaflet-container { background:#121316; font-family:"IBM Plex Sans",sans-serif; }
    .inc-map .leaflet-popup-content-wrapper { background:#16181d !important; color:#eef0f3 !important; border:1px solid #2a2d33 !important; border-radius:10px !important; box-shadow:0 8px 24px rgba(0,0,0,0.45) !important; }
    .inc-map .leaflet-popup-tip { background:#16181d !important; border:1px solid #2a2d33 !important; }
    .inc-map .leaflet-popup-content { margin:9px 12px !important; }
    .inc-map .leaflet-control-attribution { background:rgba(14,15,18,0.8) !important; color:#969eaa !important; font-size:9px !important; }
    .inc-map .leaflet-control-attribution a { color:#9fb3a8 !important; }
    .inc-map .leaflet-bar a { background:#16181d !important; color:#cfd3da !important; border-color:#2a2d33 !important; }
    .leaflet-tooltip.inc-tip { background:#16181d; color:#eef0f3; border:1px solid #2a2d33; border-radius:3px; font-family:'JetBrains Mono',monospace; font-size:0.66rem; padding:2px 7px; box-shadow:0 6px 18px rgba(0,0,0,0.5); }
    .leaflet-tooltip.inc-tip:before { border-top-color:#2a2d33; }
    /* ── Incident Intelligence dashboard (editorial, no neon) ── */
    .iid { margin:1.4rem 0 1rem; }
    .iid-head { display:flex; align-items:flex-end; justify-content:space-between; gap:1rem; flex-wrap:wrap; margin-bottom:0.9rem; }
    .iid-title { font-size:1.6rem; margin:0; color:var(--text-strong); }
    .iid-sub { margin:0.15rem 0 0; color:var(--muted); font-size:0.86rem; }
    .iid-range { font-family:'JetBrains Mono',monospace; font-size:0.7rem; letter-spacing:0.05em; color:var(--muted); border:1px solid var(--line); border-radius:3px; padding:0.3rem 0.6rem; white-space:nowrap; }
    .iid-num { font-variant-numeric:tabular-nums slashed-zero; }
    .iid-kpis { display:grid; grid-template-columns:repeat(5,1fr); gap:0.7rem; margin-bottom:0.9rem; }
    .iid-kpi { background:var(--surface); border:1px solid var(--line); border-radius:4px; padding:0.75rem 0.85rem; }
    .iid-kpi-l { font-family:'JetBrains Mono',monospace; font-size:0.62rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--muted); }
    .iid-kpi-v { display:flex; align-items:baseline; gap:0.3rem; margin:0.25rem 0 0.15rem; }
    .iid-kpi-v .iid-num, .iid-kpi-v > span:first-child { font-family:'IBM Plex Sans',system-ui,sans-serif; font-size:1.8rem; font-weight:600; color:var(--text-strong); line-height:1; }
    .iid-kpi-u { font-family:'JetBrains Mono',monospace; font-size:0.72rem; color:var(--muted); }
    .iid-kpi-s { font-size:0.72rem; color:var(--muted); }
    .iid-grid { display:grid; grid-template-columns:290px 1fr 300px; gap:0.9rem; align-items:start; }
    .iid-col-l, .iid-col-c, .iid-col-r { display:flex; flex-direction:column; gap:0.9rem; min-width:0; }
    .iid-panel { background:var(--surface); border:1px solid var(--line); border-radius:4px; padding:0.85rem 0.95rem; }
    .iid-panel-map { padding:0.85rem 0.95rem 0.6rem; }
    .iid-panel-map .inc-map { height:360px; margin-top:0.5rem; }
    .iid-ph { font-family:'JetBrains Mono',monospace; font-size:0.66rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--muted); margin-bottom:0.5rem; }
    .iid-note { font-size:0.74rem; color:var(--muted); margin:0 0 0.5rem; }
    .iid-donut-wrap { display:flex; align-items:center; gap:0.9rem; }
    .iid-donut { width:130px; height:130px; flex:0 0 auto; }
    .iid-arc { transition:stroke-dasharray 0.9s cubic-bezier(0.22,1,0.36,1); }
    .iid-donut-c { font-family:'IBM Plex Sans',system-ui,sans-serif; font-size:19px; font-weight:600; fill:var(--text-strong); }
    .iid-donut-t { font-family:'JetBrains Mono',monospace; font-size:8px; letter-spacing:0.1em; text-transform:uppercase; fill:var(--muted); }
    .iid-legend { list-style:none; margin:0; padding:0; flex:1; min-width:0; }
    .iid-legend li { display:flex; align-items:center; gap:0.45rem; font-size:0.82rem; color:var(--text-body); padding:0.16rem 0; }
    .iid-legend b { margin-left:auto; color:var(--text-strong); font-family:'JetBrains Mono',monospace; font-size:0.82rem; }
    .iid-legend .iid-pct { color:var(--muted); font-family:'JetBrains Mono',monospace; font-size:0.72rem; width:2.4em; text-align:right; }
    .iid-dot { width:9px; height:9px; border-radius:50%; flex:0 0 auto; }
    .iid-catbars, .iid-durbars, .iid-sigs { list-style:none; margin:0; padding:0; }
    .iid-catbars li, .iid-durbars li, .iid-sigs li { display:grid; grid-template-columns:1fr 90px auto; align-items:center; gap:0.5rem; padding:0.24rem 0; font-size:0.82rem; }
    .iid-sigs li { grid-template-columns:1fr 64px auto auto; }
    .iid-catbars li { cursor:pointer; }
    .iid-catbars li:hover .iid-cbl { color:var(--cyan); }
    .iid-cbl, .iid-dbl, .iid-sig-n { color:var(--text-body); overflow-wrap:anywhere; }
    .iid-cbar, .iid-dbar, .iid-sig-bar { height:7px; background:var(--surface-2); border-radius:0; overflow:hidden; }
    .iid-cbar i, .iid-sig-bar i { display:block; height:100%; width:var(--w); background:var(--amber); transform:scaleX(0); transform-origin:left; transition:transform 0.9s cubic-bezier(0.22,1,0.36,1); }
    .iid-dbar i { display:block; height:100%; width:var(--w); background:var(--cyan); transform:scaleX(0); transform-origin:left; transition:transform 0.9s cubic-bezier(0.22,1,0.36,1); }
    .iid-in .iid-cbar i, .iid-in .iid-dbar i, .iid-in .iid-sig-bar i { transform:scaleX(1); }
    .iid-catbars b, .iid-durbars b, .iid-sigs b { font-family:'JetBrains Mono',monospace; color:var(--text-strong); font-size:0.82rem; text-align:right; }
    .iid-durbars b { color:var(--muted); }
    .iid-sig-m { font-family:'JetBrains Mono',monospace; font-size:0.66rem; color:var(--muted); }
    .iid-recent { display:flex; flex-direction:column; }
    .iid-rec { display:flex; align-items:center; gap:0.55rem; padding:0.45rem 0; border-bottom:1px solid var(--line); text-decoration:none; }
    .iid-rec:last-child { border-bottom:none; }
    .iid-rec-sev { width:8px; height:8px; border-radius:50%; flex:0 0 auto; }
    .iid-rec-b { display:flex; flex-direction:column; min-width:0; flex:1; }
    .iid-rec-t { color:var(--text-strong); font-size:0.84rem; font-weight:600; overflow-wrap:anywhere; }
    .iid-rec:hover .iid-rec-t { color:var(--cyan); }
    .iid-rec-m { color:var(--muted); font-family:'JetBrains Mono',monospace; font-size:0.68rem; }
    .iid-rec-tag { font-family:'JetBrains Mono',monospace; font-size:0.58rem; letter-spacing:0.04em; padding:0.1rem 0.35rem; border:1px solid var(--line); border-radius:2px; flex:0 0 auto; }
    .sev-critical { background:var(--red); } .iid-rec-tag.sev-critical { color:var(--red); background:transparent; border-color:var(--red); }
    .sev-high { background:var(--amber); } .iid-rec-tag.sev-high { color:var(--amber); background:transparent; border-color:var(--amber); }
    .sev-medium { background:var(--green); } .iid-rec-tag.sev-medium { color:var(--green); background:transparent; border-color:var(--green); }
    .sev-low { background:var(--muted); } .iid-rec-tag.sev-low { color:var(--muted); background:transparent; border-color:var(--line); }
    .iid-graph { width:100%; height:auto; display:block; }
    .iid-edge { stroke:var(--line); stroke-width:1; opacity:0.55; transition:stroke 0.15s, opacity 0.15s; }
    .iid-edge.on { stroke:var(--cyan); opacity:0.9; stroke-width:1.3; }
    .iid-node circle { transition:transform 0.15s ease, opacity 0.15s; transform-origin:center; }
    .iid-node:hover circle { stroke:var(--text-strong); stroke-width:1.4; }
    .iid-graph.iid-focus .iid-node.dim circle { opacity:0.22; }
    .iid-maplegend { display:flex; flex-wrap:wrap; gap:0.4rem 1rem; margin-top:0.5rem; font-family:'JetBrains Mono',monospace; font-size:0.66rem; color:var(--muted); }
    .iid-maplegend span { display:inline-flex; align-items:center; gap:0.35rem; }
    .iid-maplegend i { width:10px; height:10px; border-radius:50%; }
    .iid-maplegend .iid-mln { font-style:italic; opacity:0.8; }
    .iid-foot { display:flex; flex-wrap:wrap; gap:0.5rem 1.4rem; align-items:center; margin-top:0.9rem; padding-top:0.8rem; border-top:1px solid var(--line); font-family:'JetBrains Mono',monospace; font-size:0.68rem; color:var(--muted); }
    .iid-foot b { color:var(--text-body); font-weight:600; margin-right:0.3rem; }
    .iid-foot-link { margin-left:auto; color:var(--cyan); text-decoration:none; }
    @media (max-width:1000px){ .iid-grid { grid-template-columns:1fr; } .iid-kpis { grid-template-columns:repeat(2,1fr); } }
    @media (max-width:520px){ .iid-kpis { grid-template-columns:1fr 1fr; } .iid-kpi-v .iid-num, .iid-kpi-v > span:first-child { font-size:1.5rem; } }
    @media (prefers-reduced-motion:reduce){ .iid-arc,.iid-cbar i,.iid-dbar i,.iid-sig-bar i,.iid-kpi,.iid-node circle,.iid-edge { transition:none !important; } .iid-cbar i,.iid-dbar i,.iid-sig-bar i { transform:scaleX(1); } }
    .viz { overflow-x:auto; margin-top:0.9rem; background:var(--surface); border:1px solid var(--line); border-radius:4px; padding:0.9rem 1rem; }
    .viz svg { display:block; max-width:100%; height:auto; }
    /* v1.134.20 — the timeline's viewBox WIDTH grows with the number of events (1420 for a
       short incident, 2248 for a long one) while `.viz svg { max-width:100% }` squeezed it into
       the column. So the more an incident had to say, the smaller its own timeline printed it:
       phase chips and clock times rendered at 4px. The container was already a scroller
       (`.viz { overflow-x:auto }`) — max-width was defeating it.
       Pinning the intrinsic HEIGHT (every timeline viewBox is `0 0 W 96`) makes the browser
       derive width = W px from the aspect ratio, so the drawing renders 1:1 at any event count
       and the panel scrolls instead of shrinking. */
    .viz-timeline svg { max-width:none; height:96px; width:auto; }
    .viz-radar svg { max-width:320px; margin:0 auto; }
    .vz-num { font-variant-numeric:tabular-nums slashed-zero; }
    .vz-box-t, .vz-box-s, .vz-lbl, .vz-hb-lbl, .vz-tl-t, .vz-pt, .vz-tick { pointer-events:auto; }
    .vz-grid { fill:none; stroke:var(--line); stroke-width:1; }
    .vz-accent-fill { fill:var(--cyan); fill-opacity:0.16; stroke:var(--cyan); stroke-width:1.4; }
    .vz-accent-dot { fill:var(--cyan); }
    .vz-accent-bar { fill:var(--cyan); }
    .vz-cat-bar { fill:var(--amber); }
    .vz-lbl { font-family:'JetBrains Mono',monospace; font-size:9px; fill:var(--muted); }
    .vz-box-trigger { fill:color-mix(in srgb, var(--red) 12%, var(--surface)); stroke:var(--red); stroke-width:1.2; }
    .vz-box-fault { fill:color-mix(in srgb, var(--amber) 12%, var(--surface)); stroke:var(--amber); stroke-width:1.2; }
    .vz-box-down { fill:color-mix(in srgb, var(--cyan) 10%, var(--surface)); stroke:var(--cyan); stroke-width:1; }
    .vz-box-t { font-family:"IBM Plex Sans",sans-serif; font-size:11px; font-weight:600; fill:var(--text-strong); }
    .vz-box-s { font-family:'JetBrains Mono',monospace; font-size:9px; fill:var(--muted); }
    .vz-flow { stroke:var(--muted); stroke-width:1.3; fill:none; }
    .vz-arrhead { fill:var(--muted); }
    .vz-tl-ph { font-family:'JetBrains Mono',monospace; font-size:10px; letter-spacing:0.04em; text-transform:uppercase; fill:var(--amber); }
    .vz-tl-t { font-family:'JetBrains Mono',monospace; font-size:8.5px; fill:var(--muted); }
    .vz-hb-lbl { font-family:"IBM Plex Sans",sans-serif; font-size:11px; fill:var(--text-body); }
    .vz-hb-val { font-family:'JetBrains Mono',monospace; font-size:10px; fill:var(--muted); font-variant-numeric:tabular-nums slashed-zero; }
    .vz-tick { font-family:'JetBrains Mono',monospace; font-size:8.5px; fill:var(--muted); }
    .vz-quad { font-family:'JetBrains Mono',monospace; font-size:8px; letter-spacing:0.05em; text-transform:uppercase; fill:var(--muted); opacity:0.7; }
    .vz-pt { font-family:'JetBrains Mono',monospace; font-size:8px; fill:var(--text-body); }
    .viz a { text-decoration:none; }
    .viz a:hover .vz-pt { fill:var(--cyan); font-weight:600; }
    .viz a:hover circle { stroke:var(--text-strong); stroke-width:1.4; }
    .vz-legend { display:flex; flex-wrap:wrap; gap:0.5rem 1.1rem; margin-top:0.7rem; padding-top:0.6rem; border-top:1px solid var(--line); }
    .vz-key { display:inline-flex; align-items:center; gap:0.4rem; font-family:'JetBrains Mono',monospace; font-size:0.68rem; color:var(--muted); }
    .vz-key i { width:11px; height:11px; border-radius:50%; display:inline-block; }
    .vz-key-note { font-style:italic; opacity:0.8; }
    .viz-grid3 { display:grid; grid-template-columns:1fr 1fr; gap:0.9rem; }
    @media (max-width:720px){ .viz-grid3 { grid-template-columns:1fr; } }
    .filterbar { display:flex; flex-wrap:wrap; align-items:center; gap:0.4rem 0.6rem; margin:0.9rem 0 0.2rem; }
    .fb-group { display:flex; flex-wrap:wrap; gap:0.35rem; }
    .fb-chip { font-family:'JetBrains Mono',monospace; font-size:0.72rem; padding:0.28rem 0.6rem; border-radius:2px; border:1px solid var(--line); background:var(--surface); color:var(--text-body); cursor:pointer; }
    .fb-chip:hover { border-color:var(--cyan); }
    .fb-chip.active { background:var(--surface-2); border-color:var(--line); border-bottom:2px solid var(--cyan); color:var(--text-strong); font-weight:700; }
    .fb-search { flex:1 1 200px; min-width:160px; font-family:"IBM Plex Sans",sans-serif; font-size:0.82rem; padding:0.3rem 0.6rem; border-radius:4px; border:1px solid var(--line); background:var(--surface); color:var(--text); }
    .fb-count { font-family:'JetBrains Mono',monospace; font-size:0.72rem; color:var(--muted); margin-left:auto; }
    .kv { display:grid; grid-template-columns:180px 1fr; gap:0.5rem 0.9rem; margin-top:0.5rem; font-size:0.9rem; }
    .kv dt { color:var(--muted); font-family:'JetBrains Mono',monospace; font-size:0.76rem; }
    .kv dd { margin:0; color:var(--text-body); }
    .refs { list-style:none; margin:0.6rem 0 0; padding:0; }
    .refs li { padding:0.55rem 0; border-bottom:1px solid var(--line); }
    .refs .rtitle { color:var(--text-strong); font-weight:600; font-size:0.9rem; }
    .refs .rquote { color:var(--muted); font-size:0.84rem; font-style:italic; margin-top:0.2rem; display:block; }
    .refs a { font-size:0.78rem; word-break:break-all; }
    .backlink { display:inline-block; margin-bottom:0.6rem; font-size:0.82rem; color:var(--cyan); text-decoration:none; }
    footer { border-top:1px solid var(--line); margin-top:2.5rem; padding:1.4rem 1.1rem; text-align:center; }
    footer .ver { font-family:'JetBrains Mono',monospace; font-size:0.72rem; color:var(--muted); }
    .disclaimer { font-size:0.76rem; color:var(--muted); margin-top:0.8rem; max-width:80ch; }
    .skip-link { position:absolute; top:-50px; left:0; background:var(--cyan); color:var(--hero-bg); padding:10px 20px; text-decoration:none; font-weight:600; z-index:10000; border-radius:0 0 4px 0; transition:top 0.2s; }
    .skip-link:focus { top:0; }
    .root-gate { position:fixed; inset:0; z-index:99999; display:none; align-items:center; justify-content:center; background:rgba(10,11,13,0.86); padding:1rem; }
    body.locked .root-gate { display:flex; }
    body.locked .wrap { filter:blur(4px); pointer-events:none; user-select:none; }
    .root-card { max-width:430px; width:100%; background:var(--surface); border:1px solid var(--cyan); border-radius:4px; padding:1.3rem 1.15rem; text-align:center; box-shadow:0 18px 36px var(--shadow-deep); }
    .root-card h2 { margin:0 0 0.4rem; font-size:1.1rem; color:var(--text-strong); }
    .root-card p { font-size:0.86rem; color:var(--text-body); }
    .root-actions { margin-top:0.9rem; display:flex; gap:0.5rem; justify-content:center; flex-wrap:wrap; }
    .root-actions button, .root-actions a { border-radius:4px; padding:0.5rem 0.85rem; font-size:0.8rem; font-weight:700; border:1px solid var(--line); text-decoration:none; cursor:pointer; color:var(--text); font-family:inherit; }
    .root-actions button { background:var(--cyan); color:var(--hero-bg); border:none; }
    .rz-nav-burger { display:none; }
    /* v1.8.0 — mobile responsive patch */
    @media (max-width:768px) {
        html,body { overflow-x:hidden; max-width:100vw; }
        img { max-width:100%; height:auto; display:block; }
        .nav-menu, .nav-links { display:none; }
        footer .footer-grid { grid-template-columns:1fr; gap:1.25rem; padding:1rem; }
        button, a.btn, [role="button"] { min-height:44px; }
        h1 { font-size:1.4rem; }
        .soe li { grid-template-columns:1fr; gap:0.15rem; }
        /* Chips are `white-space: nowrap` and some carry a full operator name with a
           parenthetical ("CrowdStrike (impacting Microsoft Windows hosts)"), which measured
           389px on a 390px screen and ran off behind body's overflow-x clip. */
        .chip { white-space:normal; overflow-wrap:anywhere; }
        .kv { grid-template-columns:1fr; }
        .root-card { max-width:92vw; }
    }
    @media print { body.locked .wrap { filter:none !important; pointer-events:auto !important; } }
"""

SCRIPTS_TMPL = """
    <script src="{base}js/rz-version.js?v={t_version}"></script>
    <script src="{base}js/rz-feature-flags.js?v={t_flags}" defer></script>
    <script src="{base}auth.js?v={t_auth}" defer></script>
    <script src="{base}js/rz-mobile-nav.js?v={t_nav}" defer></script>
    <script src="{base}js/rz-cookie-consent.js?v={t_cookie}" defer></script>
    <script src="{base}js/rz-explain-db.js?v={t_xdb}" defer></script>
    <script src="{base}js/rz-explain.js?v={t_x}" defer></script>
    <script>
    (function(){{function ag(){{if(window._rzAuth&&typeof window._rzAuth.enforceTierFeatureAccess==='function'){{window._rzAuth.enforceTierFeatureAccess('dc-incidents');}}else{{try{{var s=JSON.parse(localStorage.getItem('rz_premium_session')||'null');var r=s&&s.role,t=s&&s.tier;var passes=!!s&&(r==='root'||t==='root');document.body.classList.toggle('locked',!passes);}}catch(e){{document.body.classList.add('locked');}}}}}}var b=document.getElementById('rootLoginBtn');if(b)b.addEventListener('click',function(){{if(window._rzAuth&&typeof window._rzAuth.showRootGatePrompt==='function'){{window._rzAuth.showRootGatePrompt('Root account required for the DC Incidents dossier.');}}else if(window._rzAuth&&typeof window._rzAuth.showModal==='function'){{window._rzAuth.showModal();}}}});window.addEventListener('rz-auth-change',function(){{setTimeout(ag,50);}});window.addEventListener('storage',function(e){{if(e.key==='rz_premium_session')ag();}});ag();setTimeout(ag,60);setTimeout(ag,550);setTimeout(ag,1600);}})();
    (function(){{var el=document.getElementById('versionStamp');if(!el)return;var v=window.RZ_VERSION||'1.x.x',d=window.RZ_VERSION_DATE||'',cn=window.RZ_VERSION_CODENAME||'';el.textContent='· ResistanceZero · v'+v+(d?' · '+d:'')+(cn?' · '+cn:'')+' ·';}})();
    (function(){{var n=0;function sc(){{if(window.RZExplain&&window.RZExplain.scanText&&window.RZ_EXPLAIN_DB){{var m=document.getElementById('main-content');if(m)window.RZExplain.scanText(m,140);}}else if(n++<40){{setTimeout(sc,200);}}}}setTimeout(sc,350);}})();
    </script>
"""


_TOKEN_ASSETS = {
    "t_version": "js/rz-version.js", "t_flags": "js/rz-feature-flags.js", "t_auth": "auth.js",
    "t_nav": "js/rz-mobile-nav.js", "t_cookie": "js/rz-cookie-consent.js",
    "t_xdb": "js/rz-explain-db.js", "t_x": "js/rz-explain.js",
}
_TOKEN_CACHE = {}


def _asset_token(rel):
    """The cache token the site ALREADY serves for this asset.

    This builder used to stamp every script with its own VER_TAG ("2026-08-01-gloss"),
    while tools/test-asset-cache-tokens.mjs requires a token whose last segment is the
    file's content hash AND one token per asset site-wide. So each rebuild undid the
    token sweep on all 44 incident pages, and the token gate went red on the next run.
    Reading the token the other pages carry -- the one whose hash still matches the
    file -- makes a rebuild byte-identical to what the gate already accepted. A changed
    asset gets a fresh `YYYYMMDD-<sha8>` token, which the gate's --fix then spreads."""
    if rel in _TOKEN_CACHE:
        return _TOKEN_CACHE[rel]
    import hashlib
    import re as _re
    with open(os.path.join(ROOT, rel), "rb") as fh:
        want = hashlib.sha256(fh.read()).hexdigest()[:8]
    pat = _re.compile(_re.escape(rel) + r"\?v=([0-9A-Za-z_.-]+)")
    counts = {}
    for page in glob.glob(os.path.join(ROOT, "*.html")):
        if os.path.basename(page).startswith("incident-") or os.path.basename(page) == "dc-incidents.html":
            continue
        with open(page, encoding="utf-8", errors="ignore") as fh:
            for tok in pat.findall(fh.read()):
                if tok.split("-")[-1] == want:
                    counts[tok] = counts.get(tok, 0) + 1
    if not counts:
        # An asset only incident pages load (js/rz-fmea-sim.js) has no other page to
        # borrow from; reuse what the last build stamped so --check stays byte-stable.
        for page in glob.glob(os.path.join(ROOT, "incident-*.html")):
            with open(page, encoding="utf-8", errors="ignore") as fh:
                for tok in pat.findall(fh.read()):
                    if tok.split("-")[-1] == want:
                        counts[tok] = counts.get(tok, 0) + 1
    tok = max(counts, key=counts.get) if counts else f"{datetime.now():%Y%m%d}-{want}"
    _TOKEN_CACHE[rel] = tok
    return tok


def _script_tokens():
    return {k: _asset_token(v) for k, v in _TOKEN_ASSETS.items()}


def page_shell(title, desc, canonical_path, body_html, base="", head_extra=""):
    head = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <script data-rz-chrome-head>(function(){{var d=document.documentElement,t=null;try{{t=localStorage.getItem('theme')}}catch(e){{}}if(t!=='light'&&t!=='dark')t=d.getAttribute('data-rz-kind')==='app'?'dark':'light';d.setAttribute('data-theme',t)}})();</script>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{esc(title)} | ResistanceZero</title>
    <meta name="description" content="{esc(desc)}">
    <meta name="robots" content="noindex, nofollow">
    <meta name="ai-content-declaration" content="human-curated from cited public reports; seed dossiers are marked until checked against primary sources">
    <meta name="author" content="Bagus Dwi Permana">
    <link rel="canonical" href="https://resistancezero.com/{esc(canonical_path)}">
    <meta name="theme-color" content="#0e0f12">
    <link rel="icon" type="image/png" href="{base}assets/Favicon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com" crossorigin>
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap">
    <style>{CSS}</style>
    {head_extra}
    <link rel="stylesheet" href="css/rz-chrome.css?v={_asset_token('css/rz-chrome.css')}">
    <script src="js/rz-chrome.js?v={_asset_token('js/rz-chrome.js')}" defer></script>
</head>
<body class="locked">
    <a class="skip-link" href="#main-content">Skip to main content</a>
    <nav class="navbar" data-rz-bar><div class="nav-container">
        <a href="{base}index.html" class="nav-logo"><img loading="lazy" src="{base}assets/profile-photo.jpg" alt="Bagus Dwi Permana" class="nav-avatar" width="400" height="400"></a>
        <ul class="nav-menu" id="navMenu">
            <li><a href="{base}index.html">Home</a></li>
            <li><a href="{base}dc-incidents.html">DC Incidents</a></li>
            <li><a href="{base}datacenter-solutions.html">DC Solutions</a></li>
        </ul>
        <div class="nav-right">
            <span class="lock-tag" title="Root-only module">ROOT</span>
            <button type="button" class="rz-theme-btn" id="themeToggle" data-rz-theme-toggle data-rz-slot="theme" aria-label="Switch to dark theme" aria-pressed="false"><svg class="rz-i-moon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><svg class="rz-i-sun" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
        </div>
    </div></nav>
    <main class="wrap" id="main-content">
{body_html}
    </main>
    <footer><div class="footer-grid"></div><span class="ver" id="versionStamp"></span></footer>
    <div class="root-gate">
        <div class="root-card">
            <h2>Root access required</h2>
            <p>The DC Incidents dossier is a root-only module. Sign in with an authorized account to continue.</p>
            <div class="root-actions">
                <button id="rootLoginBtn" type="button">Sign In</button>
                <a href="{base}index.html">Back to Home</a>
            </div>
        </div>
    </div>
"""
    scripts = SCRIPTS_TMPL.format(base=base, **_script_tokens())
    return head + scripts + "\n</body>\n</html>\n"


def cat_chips(cats):
    return "".join(f'<span class="chip {CATEGORY_TONE.get(c,"muted")}">{esc(CATEGORY_LABEL.get(c,c))}</span>' for c in cats)


FILTER_JS = r"""<script>
        (function(){
          var FAC={power:1,cooling:1,fire:1,flood:1}, LOG={network:1,software:1,human:1};
          var st={domain:null,cat:null,pm:false,q:''};
          var bar=document.getElementById('filterbar'), tbl=document.getElementById('incTable'), cnt=document.getElementById('fbCount');
          if(!bar||!tbl)return;
          var rows=[].slice.call(tbl.querySelectorAll('tbody tr'));
          var search=document.getElementById('fbSearch');
          function apply(){
            var shown=0;
            rows.forEach(function(r){
              var cats=(r.getAttribute('data-cats')||'').split(' ');
              var ok=true;
              if(st.cat) ok=ok&&cats.indexOf(st.cat)>=0;
              if(st.domain){var set=st.domain==='facility'?FAC:LOG; ok=ok&&cats.some(function(c){return set[c];});}
              if(st.pm) ok=ok&&r.getAttribute('data-pm')==='1';
              if(st.q) ok=ok&&(r.getAttribute('data-search')||'').indexOf(st.q)>=0;
              r.style.display=ok?'':'none'; if(ok)shown++;
            });
            cnt.textContent=shown+' of '+rows.length+' shown';
          }
          bar.addEventListener('click',function(e){
            var b=e.target.closest('.fb-chip'); if(!b)return;
            if(b.getAttribute('data-f')==='all'){st.domain=null;st.cat=null;st.pm=false;
              bar.querySelectorAll('.fb-chip').forEach(function(x){x.classList.remove('active');}); b.classList.add('active'); apply(); return;}
            bar.querySelector('[data-f=all]').classList.remove('active');
            if(b.hasAttribute('data-domain')){st.domain=st.domain===b.getAttribute('data-domain')?null:b.getAttribute('data-domain'); st.cat=null;
              bar.querySelectorAll('[data-cat]').forEach(function(x){x.classList.remove('active');});
              bar.querySelectorAll('[data-domain]').forEach(function(x){x.classList.toggle('active',x===b&&!!st.domain);});}
            else if(b.hasAttribute('data-cat')){st.cat=st.cat===b.getAttribute('data-cat')?null:b.getAttribute('data-cat'); st.domain=null;
              bar.querySelectorAll('[data-domain]').forEach(function(x){x.classList.remove('active');});
              bar.querySelectorAll('[data-cat]').forEach(function(x){x.classList.toggle('active',x===b&&!!st.cat);});}
            else if(b.hasAttribute('data-pm')){st.pm=!st.pm; b.classList.toggle('active',st.pm);}
            if(!st.domain&&!st.cat&&!st.pm&&!st.q) bar.querySelector('[data-f=all]').classList.add('active');
            apply();
          });
          if(search)search.addEventListener('input',function(){st.q=search.value.toLowerCase();apply();});
          apply();
        })();
        </script>"""


def render_hub(incidents):
    _CLUSTER_SVG = hub_cluster_svg()
    _pm_count = sum(1 for x in incidents if (x.get('sourcing',{}) or {}).get('officialPostmortem') or x.get('officialPostmortem'))
    _seeds = sum(1 for x in incidents if incident_rules.is_seed(x))
    _seed_seg = (f'<span class="sep">·</span><b>{_seeds}</b> seed, sources pending' if _seeds else '')
    rows = []
    for i, inc in enumerate(incidents, 1):
        loc = inc.get("location", {})
        loc_s = ", ".join(x for x in [loc.get("city"), loc.get("country")] if x)
        mag = inc["_score"]
        cats = inc.get("category", [])
        band = _severity_band(mag)
        pm = bool((inc.get("sourcing", {}) or {}).get("officialPostmortem") or inc.get("officialPostmortem"))
        st_txt, st_cls = ("Official record", "st-off") if pm else ("Press-sourced", "st-press")
        iid = f"INC-{(inc.get('date','') or '----')[:4]}-{i:03d}"
        blast = float((inc.get("magnitude", {}) or {}).get("blastRadiusScore", 0))
        brief = inc.get("brief", "") or ""
        href = f"incident-{esc(inc['slug'])}.html"
        search = (inc.get("title", "") + " " + inc.get("operator", "") + " " + inc.get("dcName", "") + " " + (loc.get("country", "") or "")).lower().replace('"', "")
        seed = incident_rules.is_seed(inc)
        rows.append(
            f'<tr class="itr" data-state="{incident_rules.state(inc)}" data-cats="{esc(" ".join(cats))}" data-score="{mag:.2f}" data-pm="{1 if pm else 0}" data-search="{esc(search)}" onclick="location.href=\'{href}\'">'
            f'<td class="c-id"><span class="itid">{esc(iid)}</span></td>'
            f'<td class="c-title"><a href="{href}" class="itt" onclick="event.stopPropagation()" title="{esc(inc["title"])}">{esc(inc["title"])}</a>'
            f'<div class="its" title="{esc(brief[:88])}{"…" if len(brief) > 88 else ""}">{esc(brief[:88])}{"…" if len(brief) > 88 else ""}</div></td>'
            f'<td><span class="sev-chip sev-b-{band}">{_SEV_LABEL[band]}</span></td>'
            f'<td><span class="st-chip {st_cls}">{st_txt}</span>'
            + ('<span class="st-seed">Seed — sources pending</span>' if seed else '') + '</td>'
            f'<td class="c-region"><span class="iflag">{_flag(loc.get("country",""))}</span>'
            f'<span class="ireg"><b>{esc(inc.get("dcName","")[:30])}</b><i>{esc(loc_s)}</i></span></td>'
            f'<td class="c-mono">{esc(inc.get("date",""))}</td>'
            f'<td class="c-mono">{esc(_dur(inc.get("durationMin")))}</td>'
            f'<td class="c-mono c-blast">{blast:.1f}<span class="c-u">/10</span></td>'
            f'<td>{_impact_bars(mag)}</td>'
            f'<td><div class="itags">{cat_chips(cats)}</div></td>'
            f'<td class="c-go" aria-hidden="true">→</td></tr>'
        )
    body = f"""        <a class="backlink" href="index.html">← Home</a>
        <div class="eyebrow">Root-only · Post-incident dossier</div>
        <h1>Data-Center Incidents — Case Library</h1>
        <p class="lede">Major data-center and cloud incidents, ranked by magnitude. Each dossier: sequence of events, root cause, correction of errors, lessons, improvements and a scored FMEA you can replay and re-score. Every fact cites a public source; a dossier marked “Seed — sources pending” has not yet been checked against primary sources.</p>
        <div class="metabar"><b>{len(incidents)}</b> catalogued<span class="sep">·</span><b>{_pm_count}</b> with an official record{_seed_seg}<span class="sep">·</span>provenance-mandatory<span class="sep">·</span>root access</div>
        <details class="faq" id="faq-methodology"><summary>About this library · how to read it</summary><div class="faq-body">
            <h4>What this is</h4>
            <p>A root-gated, source-cited engineering reference on major data-center and cloud-infrastructure incidents worldwide — each a structured post-incident dossier (sequence of events, root-cause analysis, correction-of-errors, lessons learnt, engineering improvements). It exists for internal engineering education; every material fact cites a public source, primary wherever one exists, and where an authoritative cause was never published the dossier says so rather than invent one. Dossiers marked “Seed — sources pending” keep that mark until their facts are checked against primary sources.</p>
            <h4>How incidents are ranked</h4>
            <p>By a transparent <b>magnitude composite</b> — a weighted sum of four sourced sub-scores (each 0–10): <b>blast radius 0.35 · users 0.25 · financial 0.20 · duration 0.20</b>. Hover any magnitude bar or a dossier's radar for the exact breakdown. Ranking never uses a hidden score.</p>
            <h4>What “official record” means</h4>
            <p>The <b>Official record</b> filter and the count above mark incidents backed by the operator's own post-incident review or status record, or by a regulator's or court's record — not press reporting, and not a statement from an affected party. The publisher of that source must be confirmed (the domain belongs to the operator or the authority); the build refuses the flag otherwise.</p>
            <h4>Reading the visualizations</h4>
            <ul class="tight">
            <li><b>Where these happened</b> — a real map at each incident's origin site; gold = facility failures (power/cooling/fire), green = network/logical. Co-located incidents are fanned onto a small ring; hover a marker for the brief.</li>
            <li><b>Ranked bars</b> — magnitude, coloured by severity (red = most severe).</li>
            <li><b>Risk map</b> — blast radius (x) × outage duration (y); top-right is the worst quadrant. Dots sit at their true scores; hover any dot for its values.</li>
            <li><b>Semantic map</b> — a projection of the research vector-index: incidents near each other share a failure signature.</li>
            <li><b>Per dossier</b> — a failure chain and a fishbone drawn by the RZ diagram engine, a magnitude radar, a phased SOE timeline, and the response by role: what each role did on the record, and an analyst playbook per failure mode.</li>
            </ul>
            <h4>Access</h4>
            <p>Root-only. The library is excluded from the public sitemap and search index.</p>
        </div></details>
        <nav class="iv-tabs"><a href="#dashboard" class="on">Overview</a><a href="#incMap">Risk map</a><a href="#semantic">Semantic map</a><a href="#fmea-corpus">FMEA</a><a href="dc-incident-patterns.html">Patterns</a><a href="#roles-corpus">Roles</a><a href="#all-incidents">Incident list</a></nav>
        {hero_dashboard(incidents)}
        {incidents_fmea.corpus_section(incidents, CATEGORY_LABEL)}
        {incidents_response.corpus_section(incidents)}

        <h2 id="all-incidents">All incidents</h2>
        <div class="filterbar" id="filterbar">
            <div class="fb-group" role="group" aria-label="Filter by domain">
                <button class="fb-chip active" data-f="all">All</button>
                <button class="fb-chip" data-domain="facility" title="Power · cooling · fire · flood">Facility</button>
                <button class="fb-chip" data-domain="logical" title="Network · software · human error">Network / logical</button>
                <button class="fb-chip" data-pm="1" title="The operator's own report or status record, or a regulator's record">Official record</button>
            </div>
            <div class="fb-group" role="group" aria-label="Filter by category">
                <button class="fb-chip" data-cat="power">Power</button>
                <button class="fb-chip" data-cat="cooling">Cooling</button>
                <button class="fb-chip" data-cat="fire">Fire</button>
                <button class="fb-chip" data-cat="network">Network</button>
                <button class="fb-chip" data-cat="software">Software</button>
                <button class="fb-chip" data-cat="human">Human error</button>
                <button class="fb-chip" data-cat="flood">Flood</button>
            </div>
            <input class="fb-search" id="fbSearch" type="search" placeholder="Search operator / DC / country…" aria-label="Search incidents">
            <span class="fb-count" id="fbCount"></span>
        </div>
        <div class="table-wrap">
            <table class="inc-index itbl" id="incTable">
                <thead><tr><th>Incident ID</th><th>Title</th><th>Severity</th><th>Status</th><th>Data center / region</th><th>Start</th><th>Duration</th><th>Blast</th><th>Impact</th><th>Tags</th><th></th></tr></thead>
                <tbody>
{chr(10).join(rows)}
                </tbody>
            </table>
        </div>
        <p class="disclaimer">Ranking is a transparent composite of sourced sub-scores (blast radius 35% · users 25% · financial 20% · duration 20%). Summaries are original; quoted excerpts are short, attributed, and for provenance only.</p>
        {FILTER_JS}
"""
    return page_shell("DC Incidents — Case Library", "Root-only ranked library of major data-center and cloud incidents with full RCA, COE, SOE and lessons learnt, each source-cited.", "dc-incidents.html", body, base="", head_extra=LEAFLET_HEAD + f"<style>{incidents_fmea.CSS}{incidents_fmea.CORPUS_CSS}{incidents_response.CORPUS_CSS}</style>")


def _dur_chip(inc):
    """Header chip for the one duration definition the library uses: customer-impact
    onset to substantial restoration, from the dossier's own SOE (durationEvidence).
    Where the dossier cannot support a number it says which of two reasons applies,
    rather than showing a figure nobody can trace."""
    st = inc.get("durationStatus")
    if st == "measured" and inc.get("durationMin"):
        return _dur(inc["durationMin"]) + " to substantial restoration"
    if st == "no-outage":
        return "no customer downtime recorded"
    return "restoration time not established"


def _dur(mins):
    if not mins:
        return "—"
    mins = int(mins)
    h, m = divmod(mins, 60)
    if h >= 48:  # "259h 51m" reads as a number to decode; days are how people say it
        d, h = divmod(h + (1 if m >= 30 else 0), 24)
        return f"{d}d {h}h" if h else f"{d}d"
    return f"{h}h {m}m" if h else f"{m}m"


# ─────────── inline-SVG visualizations (data-driven, theme-aware, no runtime lib) ───────────
import math as _math

_OP_ABBR = [
    ("amazon", "AWS"), ("aws", "AWS"), ("azure", "Azure"), ("microsoft", "Azure"),
    ("google", "Google"), ("gcp", "Google"), ("meta", "Meta"), ("facebook", "Meta"),
    ("cloudflare", "Cloudflare"), ("ovh", "OVHcloud"), ("kakao", "SK/Kakao"), ("sk c", "SK/Kakao"),
    ("delta", "Delta"), ("british airways", "BA"), ("equinix", "Equinix"), ("dyn", "Dyn"),
    ("northc", "NorthC"), ("stt", "STT/Tata"), ("tata", "STT/Tata"), ("unisuper", "UniSuper"),
    ("crowdstrike", "CrowdStrike"), ("nirs", "NIRS"), ("national info", "NIRS"), ("rogers", "Rogers"),
    ("red sea", "Red Sea"), ("aae", "Red Sea"), ("alibaba", "Alibaba"), ("optus", "Optus"),
]
_FACILITY = {"power", "cooling", "fire", "flood"}


def _sevcol(score):
    s = float(score or 0)
    return "var(--red)" if s >= 8.5 else ("var(--amber)" if s >= 7.5 else "var(--green)")


_MAG_W = [("Blast radius", "blastRadiusScore", 0.35), ("Users", "usersScore", 0.25),
          ("Financial", "financialScore", 0.20), ("Duration", "durationScore", 0.20)]


def _mag_trace(mag, score):
    parts = " + ".join(f'{lbl.split()[0].lower()} {int(round(float(mag.get(k,0))))}×{w:.2f}' for lbl, k, w in _MAG_W)
    return f'<div class="mag-trace">Magnitude <b>{score:.1f}</b> = {parts} <span style="opacity:0.7">(sub-scores 0–10 · weighted composite)</span></div>'


_IMP_TAGS = ("Safety", "Maintenance", "Design", "Process", "Operational", "Governance")


def _imp_render(imps):
    out = []
    for x in imps:
        x = (x or "").strip()
        tag = ""
        for t in _IMP_TAGS:
            if x.lower().startswith(t.lower() + ":"):
                tag = f'<span class="imp-tag">{t}</span>'; x = x[len(t) + 1:].strip(); break
        out.append(f"<li>{tag}{esc(x)}</li>")
    return "".join(out)


DOSSIER_CSS = r"""
    .inc-verif { margin:12px 0 8px; }
    .inc-seed-note { border:1px solid var(--line); border-radius:4px; padding:8px 12px; margin:0 0 12px; color:var(--text-body); font-size:14px; line-height:1.5; background:transparent; }
    .ref-mk { font-family:'JetBrains Mono',monospace; font-size:11px; color:var(--muted); text-decoration:none; margin-left:4px; transition-property:color; }
    .ref-mk:hover, .ref-mk:focus-visible { text-decoration:underline; text-decoration-color:var(--muted); }
    .ref-n { font-family:'JetBrains Mono',monospace; color:var(--muted); margin-right:8px; }
    .refs li:target { outline:1px solid var(--amber); outline-offset:2px; }

    .vh { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
    .inc-nav { position:sticky; top:var(--rz-nav-h,53px); z-index:40; background:var(--bg); border-bottom:1px solid var(--line); margin:1rem -1.1rem 0; }
    .inc-nav-in { max-width:820px; margin:0 auto; display:flex; gap:1.4rem; overflow-x:auto; scrollbar-width:none; padding:0 1.1rem; }
    .inc-nav-in::-webkit-scrollbar { display:none; }
    .inc-nav a { font-family:'JetBrains Mono',monospace; font-size:0.6875rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--muted); text-decoration:none; padding:0.75rem 0 0.75rem; border-bottom:2px solid transparent; white-space:nowrap; min-height:44px; box-sizing:border-box; display:inline-flex; align-items:center; }
    .inc-nav a:hover { color:var(--text-strong); }
    .inc-nav a[aria-current=true] { color:var(--text-strong); border-bottom-color:var(--amber); }
    .inc-nav a:focus-visible { outline:1px solid var(--amber); outline-offset:-1px; }
    .inc-sec { scroll-margin-top:112px; padding-top:0.5rem; }
    .inc-sec h2 { scroll-margin-top:112px; }
    .inc-h3 { font-family:'IBM Plex Sans',system-ui,sans-serif; font-size:0.95rem; font-weight:600; color:var(--text-strong); margin:1.6rem 0 0.5rem; }
    .reading-col ul.tight li { text-align:left; -webkit-hyphens:manual; hyphens:manual; }
    .facts { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); margin:1.1rem 0 0; border-top:1px solid var(--line); }
    .facts > div { padding:0.65rem 0.9rem 0.7rem 0; border-bottom:1px solid var(--line); }
    .facts dt { font-family:'JetBrains Mono',monospace; font-size:0.66rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--muted); }
    .facts dd { margin:0.2rem 0 0; color:var(--text-body); font-size:0.86rem; line-height:1.45; }
    .inc-fig { margin:0.4rem 0 0; --bg1:var(--surface); --bg3:var(--surface-2); --t1:var(--text-strong); --t2:var(--text-body); --t3:var(--muted); --bd:var(--line); --bd2:color-mix(in srgb, var(--text) 30%, transparent); --o:var(--amber); --c:var(--cyan); --g:var(--green); --r:var(--red); }
    .inc-fig-scroll { overflow-x:auto; border:1px solid var(--line); border-radius:4px; background:var(--surface); }
    .inc-fig-svg svg { display:block; width:100%; height:auto; }
    .inc-fig-svg.fig-narrow { display:none; }
    @media (max-width: 640px) { .inc-fig-svg.fig-wide { display:none; } .inc-fig-svg.fig-narrow { display:block; } }
    .inc-fig figcaption { color:var(--muted); font-size:0.78rem; margin-top:0.45rem; line-height:1.45; }
    .mag-row { display:grid; grid-template-columns:240px 1fr; gap:1.2rem; align-items:center; margin-top:1.4rem; }
    .mag-row .viz { margin:0; }
    details.inc-more { border-top:1px solid var(--line); margin-top:0.2rem; }
    details.inc-more:last-of-type { border-bottom:1px solid var(--line); }
    details.inc-more > summary { cursor:pointer; list-style:none; padding:0.7rem 0; color:var(--text-strong); font-weight:600; font-size:0.9rem; display:flex; gap:0.6rem; align-items:baseline; min-height:44px; box-sizing:border-box; }
    details.inc-more > summary::-webkit-details-marker { display:none; }
    details.inc-more > summary::before { content:"+"; font-family:'JetBrains Mono',monospace; color:var(--muted); width:0.8em; }
    details.inc-more[open] > summary::before { content:"\2212"; }
    details.inc-more > p, details.inc-more > .card, details.inc-more > .table-wrap { margin:0 0 0.9rem; color:var(--text-body); font-size:0.9rem; }
    table.coe { width:100%; border-collapse:collapse; font-size:0.86rem; }
    table.coe th { text-align:left; font-family:'JetBrains Mono',monospace; font-size:0.66rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--muted); padding:0.55rem 0.7rem; border-bottom:1px solid var(--line); font-weight:500; }
    table.coe td { padding:0.6rem 0.7rem; border-bottom:1px solid var(--line); color:var(--text-body); vertical-align:top; line-height:1.45; }
    table.coe tr:last-child td { border-bottom:0; }
    table.coe .c-own { color:var(--text-strong); width:22%; }
    table.coe .c-st { color:var(--muted); font-size:0.8rem; width:32%; }
    .soe li:target { background:var(--surface-2); }
    @media (max-width: 720px) {
        .facts { grid-template-columns:1fr 1fr; }
        .mag-row { grid-template-columns:1fr; }
        table.coe thead { display:none; }
        table.coe tr { display:block; padding:0.55rem 0.7rem; border-bottom:1px solid var(--line); }
        table.coe td { display:block; padding:0.1rem 0; border:0; width:auto !important; }
        .inc-nav { margin:1rem -1.1rem 0; }
    }
"""


SHARE_BAR = (
    '<aside class="share-buttons" aria-label="Share this dossier"><span class="share-label">Share</span>'
    '<button class="share-btn" onclick="rzShare(\'li\')" aria-label="Share on LinkedIn" title="LinkedIn"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 11 0-4.124 2.062 2.062 0 010 4.124zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0z"/></svg></button>'
    '<button class="share-btn" onclick="rzShare(\'x\')" aria-label="Share on X" title="X"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></button>'
    '<button class="share-btn" onclick="rzShare(\'wa\')" aria-label="Share on WhatsApp" title="WhatsApp"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347M12.05 21.785h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884"/></svg></button>'
    '<button class="share-btn" onclick="rzShare(\'copy\',this)" aria-label="Copy link" title="Copy link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>'
    '</aside>'
    '<script>function rzShare(k,btn){var u=encodeURIComponent(location.href),t=encodeURIComponent(document.title);'
    'if(k==="li")open("https://www.linkedin.com/sharing/share-offsite/?url="+u,"_blank","noopener");'
    'else if(k==="x")open("https://twitter.com/intent/tweet?url="+u+"&text="+t,"_blank","noopener");'
    'else if(k==="wa")open("https://wa.me/?text="+t+"%20"+u,"_blank","noopener");'
    'else if(k==="copy"){navigator.clipboard&&navigator.clipboard.writeText(location.href);if(btn){var o=btn.getAttribute("title");btn.setAttribute("title","Copied");setTimeout(function(){btn.setAttribute("title",o);},1500);}}}</script>'
)


def op_abbrev(operator):
    o = (operator or "").lower()
    for key, ab in _OP_ABBR:
        if key in o:
            return ab
    return (operator or "?").split("(")[0].split(",")[0].strip()[:12]


def _domain(cats):
    return "facility" if any(c in _FACILITY for c in (cats or [])) else "logical"


def _pts(vals, cx, cy, r):
    n = len(vals); out = []
    for i, v in enumerate(vals):
        a = -_math.pi / 2 + i * 2 * _math.pi / n
        out.append(f"{cx + _math.cos(a) * r * v:.1f},{cy + _math.sin(a) * r * v:.1f}")
    return " ".join(out)


_RADAR_DESC = {
    "usersScore": "Users affected (0–10) — breadth of the user/customer population impacted.",
    "financialScore": "Financial impact (0–10) — direct + consequential cost.",
    "durationScore": "Outage duration (0–10), from the measured duration by fixed bands: <1 h 3 · 1–4 h 4 · 4–12 h 5 · 12–24 h 6 · 1–3 d 7 · 3–7 d 8 · 7–30 d 9 · >30 d 10; no customer downtime 1.",
    "blastRadiusScore": "Blast radius (0–10) — how wide the fault propagated across systems/regions.",
}


def radar_svg(mag):
    axes = [("Users", "usersScore"), ("Financial", "financialScore"), ("Duration", "durationScore"), ("Blast", "blastRadiusScore")]
    # wide viewBox + centred origin so no axis label clips at the edges
    cx, cy, R = 145, 105, 64
    vals = [max(0.0, min(10.0, float(mag.get(k, 0)))) / 10 for _, k in axes]
    rings = "".join(f'<polygon class="vz-grid" points="{_pts([f, f, f, f], cx, cy, R)}"/>' for f in (0.34, 0.67, 1.0))
    spokes = labels = ""
    anchors = ["middle", "start", "middle", "end"]
    dys = [-7, 4, 15, 4]
    for i, (lbl, k) in enumerate(axes):
        a = -_math.pi / 2 + i * 2 * _math.pi / 4
        ex, ey = cx + _math.cos(a) * R, cy + _math.sin(a) * R
        spokes += f'<line class="vz-grid" x1="{cx}" y1="{cy}" x2="{ex:.1f}" y2="{ey:.1f}"/>'
        lx, ly = cx + _math.cos(a) * (R + 14), cy + _math.sin(a) * (R + 14) + dys[i]
        val = int(round(float(mag.get(k, 0))))
        labels += (f'<text class="vz-lbl vz-num" x="{lx:.1f}" y="{ly:.1f}" text-anchor="{anchors[i]}">{esc(lbl)} {val}'
                   f'<title>{esc(_RADAR_DESC.get(k, lbl))} — scored {val}/10.</title></text>')
    poly = f'<polygon class="vz-accent-fill" points="{_pts(vals, cx, cy, R)}"><title>Magnitude sub-scores (0–10)</title></polygon>'
    dots = "".join(f'<circle class="vz-accent-dot" cx="{p.split(",")[0]}" cy="{p.split(",")[1]}" r="2.4"/>' for p in _pts(vals, cx, cy, R).split(" "))
    return f'<div class="viz viz-radar"><svg viewBox="0 0 290 215" role="img" aria-label="Magnitude sub-scores radar chart"><title>Magnitude sub-scores (0–10)</title>{rings}{spokes}{poly}{dots}{labels}</svg></div>'


def hub_magnitude_svg(incidents):
    top = incidents[:12]
    if not top:
        return ""
    mx = max((x["_score"] for x in top), default=10) or 10
    rowH = 26; W = 640; H = len(top) * rowH + 16
    bars = []
    for i, x in enumerate(top):
        y = 8 + i * rowH
        w = (x["_score"] / mx) * 380
        yr = (x.get("date", "") or "")[:4]
        lbl = op_abbrev(x.get("operator", "") or x.get("slug", ""))
        if yr:
            lbl = f"{lbl} · {yr}"
        href = f'incident-{esc(x.get("slug",""))}.html'
        bars.append(f'<a href="{href}"><text class="vz-hb-lbl" x="8" y="{y+14}">{esc(lbl[:28])}</text>'
                    f'<rect x="230" y="{y+3}" width="{w:.0f}" height="15" rx="0" fill="{_sevcol(x["_score"])}"><title>{esc(op_abbrev(x.get("operator","")))} — magnitude {x["_score"]:.1f}/10</title></rect>'
                    f'<text class="vz-hb-val" x="{230+w+6:.0f}" y="{y+14}">{x["_score"]:.1f}</text></a>')
    return f'<div class="viz"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Incidents ranked by magnitude"><title>Ranked by magnitude score</title>{"".join(bars)}</svg></div>'


def hub_category_svg(incidents):
    from collections import Counter
    c = Counter()
    for x in incidents:
        for cat in x.get("category", []):
            c[cat] += 1
    if not c:
        return ""
    items = c.most_common()
    mx = max(v for _, v in items)
    rowH = 26; W = 460; H = len(items) * rowH + 16
    bars = []
    for i, (cat, v) in enumerate(items):
        y = 8 + i * rowH
        w = (v / mx) * 260
        bars.append(f'<text class="vz-hb-lbl" x="8" y="{y+14}">{esc(CATEGORY_LABEL.get(cat, cat))}</text>')
        bars.append(f'<rect class="vz-cat-bar" x="140" y="{y+3}" width="{w:.0f}" height="15" rx="0"><title>{esc(CATEGORY_LABEL.get(cat, cat))} — {v} incident(s)</title></rect>')
        bars.append(f'<text class="vz-hb-val" x="{140+w+6:.0f}" y="{y+14}">{v}</text>')
    return f'<div class="viz"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Incidents by category"><title>Incidents by failure category</title>{"".join(bars)}</svg></div>'


_FAC_COL = "#e8b563"   # facility (power/cooling/fire/flood) — amber
_LOG_COL = "#6aa588"   # network / logical (software/network/human) — sage
_DOMAIN_LEGEND = (
    '<div class="vz-legend">'
    f'<span class="vz-key"><i style="background:{_FAC_COL}"></i>Facility · power / cooling / fire</span>'
    f'<span class="vz-key"><i style="background:{_LOG_COL}"></i>Network / logical · software / network / human</span>'
    '<span class="vz-key vz-key-note">bigger dot = higher magnitude · tap a dot to open the incident</span>'
    '</div>'
)


def hub_quadrant_svg(incidents):
    if not incidents:
        return ""
    W, H = 444, 336
    L, R, T, B = 48, 74, 18, 42   # wide right margin reserves the label gutter
    plotW, plotH = W - L - R, H - T - B

    def px(v):
        return L + (v / 10) * plotW

    def py(v):
        return T + plotH - (v / 10) * plotH

    g = [f'<rect x="{L}" y="{T}" width="{plotW}" height="{plotH}" class="vz-grid" fill="none"/>']
    for t in (0, 5, 10):
        g.append(f'<line class="vz-grid" x1="{px(t):.0f}" y1="{T}" x2="{px(t):.0f}" y2="{T+plotH}" stroke-dasharray="2 3"/>')
        g.append(f'<line class="vz-grid" x1="{L}" y1="{py(t):.0f}" x2="{L+plotW}" y2="{py(t):.0f}" stroke-dasharray="2 3"/>')
        g.append(f'<text class="vz-tick" x="{px(t):.0f}" y="{T+plotH+13}" text-anchor="middle">{t}</text>')
        g.append(f'<text class="vz-tick" x="{L-7}" y="{py(t)+3:.0f}" text-anchor="end">{t}</text>')
    g.append(f'<text class="vz-lbl" x="{L+plotW/2:.0f}" y="{H-5}" text-anchor="middle">Blast radius (0–10) →</text>')
    g.append(f'<text class="vz-lbl" x="13" y="{T+plotH/2:.0f}" text-anchor="middle" transform="rotate(-90 13 {T+plotH/2:.0f})">Outage duration (0–10) →</text>')
    g.append(f'<text class="vz-quad" x="{L+plotW-5:.0f}" y="{T+12}" text-anchor="end">worst · wide + long</text>')
    g.append(f'<text class="vz-quad" x="{L+5}" y="{T+plotH-6:.0f}">contained</text>')

    # honest axes: plot at true coordinates. Only nudge EXACT ties apart by a hair
    # (deterministic, sub-0.4-unit) so overlapping dots stay separable without lying.
    seen = {}
    recs = []
    for x in sorted(incidents, key=lambda i: -i["_score"]):
        m = x.get("magnitude", {})
        bs, ds = float(m.get("blastRadiusScore", 0)), float(m.get("durationScore", 0))
        key = (round(bs), round(ds))
        k = seen.get(key, 0); seen[key] = k + 1
        ang = k * 2.399           # golden-angle spread for ties only
        off = 0 if k == 0 else 3.2 + 1.4 * k
        cx = min(L + plotW - 3, max(L + 3, px(bs) + _math.cos(ang) * off))
        cy = min(T + plotH - 3, max(T + 3, py(ds) + _math.sin(ang) * off))
        r = 3.0 + (x["_score"] / 10) * 3.4
        recs.append({
            "cx": cx, "cy": cy, "r": r,
            "col": _FAC_COL if _domain(x.get("category")) == "facility" else _LOG_COL,
            "ab": op_abbrev(x.get("operator", "")), "href": f'incident-{esc(x.get("slug",""))}.html',
            "op": x.get("operator", ""), "b": m.get("blastRadiusScore", 0), "d": m.get("durationScore", 0),
            "sc": x["_score"],
        })
    # every dot carries a hover title; only the top-6 by magnitude get a printed label,
    # placed in a de-collided column just right of the plot with a thin leader
    labelled = sorted(recs, key=lambda d: -d["sc"])[:6]
    lab_ids = {id(d) for d in labelled}
    labels_svg = []
    lx = L + plotW + 6
    ys = sorted((d["cy"] for d in labelled))
    slots, last = [], -999.0
    for yv in ys:
        yv = max(yv, last + 12); slots.append(yv); last = yv
    yslot = {}
    for d, yv in zip(sorted(labelled, key=lambda d: d["cy"]), slots):
        yslot[id(d)] = yv
    for d in labelled:
        yv = yslot[id(d)]
        labels_svg.append(f'<line class="vz-grid" x1="{d["cx"]+d["r"]:.0f}" y1="{d["cy"]:.0f}" x2="{lx-2:.0f}" y2="{yv:.0f}" opacity="0.35"/>')
        labels_svg.append(f'<text class="vz-pt" x="{lx:.0f}" y="{yv+3:.0f}">{esc(d["ab"])}</text>')
    dots = []
    for d in sorted(recs, key=lambda d: -d["r"]):
        dots.append(
            f'<a href="{d["href"]}"><circle cx="{d["cx"]:.0f}" cy="{d["cy"]:.0f}" r="{d["r"]:.1f}" fill="{d["col"]}" fill-opacity="0.9" stroke="var(--bg)" stroke-width="0.8">'
            f'<title>{esc(d["op"])} — blast {d["b"]}/10 · duration {d["d"]}/10 · magnitude {d["sc"]:.1f}</title></circle></a>'
        )
    dots.extend(labels_svg)
    return (f'<div class="viz"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Blast radius vs duration risk map">'
            f'<title>Risk map: blast radius × outage duration</title>{"".join(g)}{"".join(dots)}</svg>{_DOMAIN_LEGEND}</div>')


def hub_cluster_svg():
    """Semantic-similarity map from the vector index (_cluster.json, if built)."""
    path = os.path.join(DATA_DIR, "_cluster.json")
    if not os.path.exists(path):
        return ""
    try:
        pts = json.load(open(path)).get("incidents", [])
    except Exception:
        return ""
    if not pts:
        return ""
    W, H = 384, 300
    pad = 26
    recs = []
    for p in pts:
        recs.append({
            "x": pad + p["x"] * (W - 2 * pad), "y": pad + (1 - p["y"]) * (H - 2 * pad),
            "col": _FAC_COL if _domain(p.get("category")) == "facility" else _LOG_COL,
            "r": 3.2 + (float(p.get("score", 0)) / 10) * 3.2,
            "ab": op_abbrev(p.get("operator", "")), "op": p.get("operator", ""),
            "href": f'incident-{esc(p.get("slug",""))}.html', "sc": float(p.get("score", 0)),
        })
    top_ids = {id(d) for d in sorted(recs, key=lambda d: -d["sc"])[:6]}
    dots = []
    for d in sorted(recs, key=lambda d: -d["r"]):
        label = ""
        if id(d) in top_ids:
            if d["x"] > W * 0.62:
                tx, anc = d["x"] - d["r"] - 3, ' text-anchor="end"'
            else:
                tx, anc = d["x"] + d["r"] + 3, ''
            label = f'<text class="vz-pt" x="{tx:.0f}" y="{d["y"]+3:.0f}"{anc}>{esc(d["ab"])}</text>'
        dots.append(
            f'<a href="{d["href"]}"><circle cx="{d["x"]:.0f}" cy="{d["y"]:.0f}" r="{d["r"]:.1f}" fill="{d["col"]}" fill-opacity="0.88" stroke="var(--bg)" stroke-width="0.8">'
            f'<title>{esc(d["op"])} — near-by incidents share a failure signature (magnitude {d["sc"]:.1f})</title></circle>{label}</a>'
        )
    return (f'<div class="viz"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Semantic similarity map of incidents">'
            f'<title>Semantic map — incidents near each other share a failure signature</title>'
            f'<rect x="1" y="1" width="{W-2}" height="{H-2}" class="vz-grid" fill="none" rx="2"/>{"".join(dots)}</svg>{_DOMAIN_LEGEND}</div>')


# Approx. incident-origin coordinates (data-center / region where the fault began).
# Global logical failures are anchored to the operator's origin region.
INCIDENT_COORDS = {
    "aws-kinesis-thread-limit-outage-2020": [39.04, -77.49],
    "aws-s3-us-east-1-2017": [39.04, -77.49],
    "aws-us-east-1-dynamodb-dns-2025": [39.04, -77.49],
    "aws-us-east-1-network-outage-2021": [39.04, -77.49],
    "aws-us-east-1-thermal-2025": [39.04, -77.49],
    "azure-active-directory-2020": [47.64, -122.13],
    "azure-front-door-config-change-2025": [47.64, -122.13],
    "azure-south-central-us-texas-cooling-2018": [29.42, -98.49],
    "british-airways-heathrow-power-2017": [51.47, -0.45],
    "cloudflare-bot-management-feature-file-2025": [37.77, -122.42],
    "cloudflare-flexential-pdx-power-2023": [45.52, -122.99],
    "crowdstrike-falcon-global-outage-2024": [30.27, -97.74],
    "delta-atlanta-switchgear-2016": [33.64, -84.43],
    "dyn-mirai-ddos-2016": [42.99, -71.46],
    "equinix-ld8-london-ups-2020": [51.51, -0.02],
    "facebook-meta-bgp-dns-2021": [37.48, -122.15],
    "gcp-global-auth-quota-2020": [37.42, -122.08],
    "gcp-global-service-control-2025": [37.42, -122.08],
    "gcp-stt-gdc-delhi-fire-2026": [28.61, 77.21],
    "kakao-sk-cc-pangyo-fire-2022": [37.40, 127.11],
    "nirs-daejeon-battery-fire-2025": [36.35, 127.38],
    "northc-almere-fire-2026": [52.37, 5.22],
    "ovhcloud-sbg2-fire-2021": [48.58, 7.75],
    "red-sea-subsea-cables-2024": [12.58, 43.33],
    "unisuper-gcp-account-deletion-2024": [-37.81, 144.96],
    "rogers-canada-nationwide-2022": [43.65, -79.38],
    "cyrusone-cme-chicago-cooling-2025": [41.76, -88.32],
    "cloudflare-june-2022-config-19dc": [37.77, -122.42],
    "google-council-bluffs-arcflash-2022": [41.26, -95.86],
    "london-heatwave-cooling-2022": [51.51, -0.13],
    "x-twitter-oregon-fire-2025": [45.52, -122.99],
    "digital-realty-la-el-segundo-fire-2023": [33.92, -118.42],
    "digital-realty-singapore-liion-fire-2024": [1.35, 103.82],
    "azure-china-north3-regional-2024": [39.9, 116.4],
    "azure-west-us2-thermal-2026": [47.23, -119.85],
    "virginia-dc-alley-heatdome-2022": [39.04, -77.49],
    "fastly-global-cdn-2021": [37.77, -122.42],
    "att-nationwide-outage-2024": [32.78, -96.8],
    "optus-australia-nationwide-2023": [-33.87, 151.21],
    "psn-outage-2025": [37.56, -122.32],
    # PRD-Q09 FR-14 (T-15): city-centre coordinates (GeoNames) of each dossier's own `location`. The two Google
    # Cloud dossiers name no site, so their marker is the region Google publishes (europe-west4 Eemshaven,
    # europe-west2 London): it marks the region, not a building.
    "alibaba-cloud-global-2023": [30.27, 120.15],          # Hangzhou (GeoNames 1808926)
    "aws-ebs-ec2-rds-us-east-1-2011": [39.04, -77.49],     # us-east-1 anchor, as the other AWS dossiers
    "azure-wan-router-global-2023": [40.42, -3.70],        # Madrid (GeoNames 3117735)
    "aws-eu-west-1-dublin-plc-2011": [53.35, -6.26],       # Dublin (GeoNames 2964574)
    "aws-tokyo-cooling-control-2019": [35.69, 139.69],     # Tokyo (GeoNames 1850147)
    "aws-sydney-drups-voltage-sag-2016": [-33.87, 151.21],  # Sydney (GeoNames 2147714)
    "azure-australia-east-chiller-restart-2023": [-33.87, 151.21],  # Sydney (GeoNames 2147714)
    "azure-southeast-asia-chiller-lockout-2023": [1.29, 103.85],    # Singapore (GeoNames 1880252)
    "gcp-europe-west4-a-drups-cooling-2026": [53.44, 6.83],  # europe-west4 region, Eemshaven
    "gcp-europe-west2-b-plc-power-2026": [51.51, -0.13],     # europe-west2 region, London (GeoNames 2643743)
}

LEAFLET_HEAD = (
    '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css" integrity="sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H" crossorigin="anonymous">'
    '<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js" integrity="sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH" crossorigin="anonymous" defer></script>'
)


def hub_geo_map(incidents):
    """A real Leaflet world map. Co-located incidents are deterministically fanned onto a
    small ring (spiderfied) with a connector back to the true site, so nothing overlaps."""
    raw = []
    for inc in incidents:
        c = INCIDENT_COORDS.get(inc.get("slug"))
        if not c:
            raise SystemExit(f"no INCIDENT_COORDS for {inc.get('slug')}")  # PRD-Q09 FR-14: never skip silently
        loc = inc.get("location", {})
        raw.append({
            "s": inc.get("slug", ""), "o": inc.get("operator", ""), "d": inc.get("date", ""),
            "lat0": float(c[0]), "lng0": float(c[1]),
            "dom": _domain(inc.get("category")), "sc": round(float(inc.get("_score", 0)), 1),
            "loc": ", ".join(x for x in [loc.get("city"), loc.get("country")] if x),
            "cat": " · ".join(CATEGORY_LABEL.get(x, x) for x in inc.get("category", [])),
            "ab": op_abbrev(inc.get("operator", "")), "yr": (inc.get("date", "") or "")[:4],
            "b": (inc.get("brief", "") or "")[:150],
        })
    if not raw:
        return ""
    # greedy proximity clustering (~1.3° threshold)
    groups = []
    for p in sorted(raw, key=lambda x: x["s"]):
        for g in groups:
            if abs(g["clat"] - p["lat0"]) < 1.3 and abs(g["clng"] - p["lng0"]) < 1.3:
                g["members"].append(p)
                g["clat"] = sum(m["lat0"] for m in g["members"]) / len(g["members"])
                g["clng"] = sum(m["lng0"] for m in g["members"]) / len(g["members"])
                break
        else:
            groups.append({"clat": p["lat0"], "clng": p["lng0"], "members": [p]})
    pts = []
    for g in groups:
        n = len(g["members"])
        if n == 1:
            m = g["members"][0]
            m.update({"lat": round(m["lat0"], 3), "lng": round(m["lng0"], 3), "cx": None, "cy": None})
            pts.append(m)
            continue
        r = 1.4 + 0.28 * (n - 2)           # ring radius in degrees, grows with count
        for i, m in enumerate(sorted(g["members"], key=lambda x: -x["sc"])):
            a = -_math.pi / 2 + i * 2 * _math.pi / n
            m.update({
                "lat": round(g["clat"] + _math.sin(a) * r, 3),
                "lng": round(g["clng"] + _math.cos(a) * r / max(0.3, _math.cos(_math.radians(g["clat"]))), 3),
                "cx": round(g["clat"], 3), "cy": round(g["clng"], 3),
            })
            pts.append(m)
    for p in pts:
        p.pop("lat0", None); p.pop("lng0", None)
    data = json.dumps(pts, ensure_ascii=False).replace("</", "<\\/")
    js = ('<script>(function(){var PTS=' + data + ',FAC=' + json.dumps(_FAC_COL) + ',LOG=' + json.dumps(_LOG_COL) + ';'
          'function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c];});}'
          'function init(){var el=document.getElementById("incMap");'
          'if(!el||typeof L==="undefined"){return setTimeout(init,150);} if(el._leaflet_id)return;'
          'var map=L.map("incMap",{center:[25,0],zoom:1,minZoom:1,maxZoom:8,worldCopyJump:true,scrollWheelZoom:false});'
          'L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",{maxZoom:16,attribution:"Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"}).addTo(map);'
          'PTS.forEach(function(p){var col=p.dom==="facility"?FAC:LOG;'
          'if(p.cx!=null){L.polyline([[p.cx,p.cy],[p.lat,p.lng]],{color:col,weight:0.8,opacity:0.4,interactive:false}).addTo(map);}'
          'var mk=L.circleMarker([p.lat,p.lng],{radius:Math.max(4,Math.min(11,3+p.sc*0.8)),fillColor:col,color:"#0e0f12",weight:1,opacity:0.9,fillOpacity:0.85}).addTo(map);'
          'mk.bindTooltip(esc(p.ab)+" · "+esc(p.yr)+" · "+esc(p.cat),{direction:"top",opacity:0.95,className:"inc-tip"});'
          'var html="<div style=\\"min-width:190px\\"><div style=\\"font-weight:700;font-size:0.86rem;color:#f1f5f9\\">"+esc(p.o)'
          '+"</div><div style=\\"font-size:0.7rem;color:#94a3b8;margin-bottom:5px\\">"+esc(p.d)+" &middot; "+esc(p.loc)+" &middot; "+esc(p.cat)'
          '+"</div><div style=\\"font-size:0.72rem;color:#cbd5e1;margin-bottom:7px\\">"+esc(p.b)+"&hellip;</div>"'
          '+"<a href=\\"incident-"+p.s+".html\\" style=\\"font-size:0.72rem;color:#6aa588;font-weight:600;text-decoration:none\\">Open dossier &rarr;</a></div>";'
          'mk.bindPopup(html,{maxWidth:250});'
          'mk.on("mouseover",function(){this.setStyle({fillOpacity:1,weight:2});});'
          'mk.on("mouseout",function(){this.setStyle({fillOpacity:0.85,weight:1});});});'
          'var bb=null;try{bb=L.latLngBounds(PTS.map(function(p){return [p.lat,p.lng];}));}catch(e){}'
          'function frame(){map.invalidateSize();if(bb){try{map.fitBounds(bb,{padding:[22,22],maxZoom:4});}catch(e){}}}'
          'try{new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)frame();});}).observe(el);}catch(e){}'
          'setTimeout(frame,400);setTimeout(frame,1000);}'
          'if(document.readyState!=="loading")init();else document.addEventListener("DOMContentLoaded",init);})();</script>')
    return ('<div id="incMap" class="inc-map" role="img" aria-label="World map of data-center incident locations"></div>'
            + _DOMAIN_LEGEND + js)


# ─────────── "Incident Intelligence" hero dashboard (editorial, no neon) ───────────
def _severity_band(score):
    s = float(score or 0)
    return "critical" if s >= 8.5 else ("high" if s >= 7.5 else ("medium" if s >= 6 else "low"))


_SEV_LABEL = {"critical": "Critical", "high": "High", "medium": "Medium", "low": "Low"}
_FLAG = {
    "united states": "🇺🇸", "usa": "🇺🇸", "canada": "🇨🇦", "united kingdom": "🇬🇧", "uk": "🇬🇧",
    "germany": "🇩🇪", "france": "🇫🇷", "netherlands": "🇳🇱", "singapore": "🇸🇬", "south korea": "🇰🇷",
    "china": "🇨🇳", "india": "🇮🇳", "japan": "🇯🇵", "australia": "🇦🇺", "brazil": "🇧🇷", "yemen": "🇾🇪",
}


def _flag(country):
    return _FLAG.get((country or "").strip().lower(), "🌐")


def _impact_bars(score):
    n = max(1, min(5, round(float(score or 0) / 2)))
    col = _sevcol(score)
    segs = "".join(f'<i style="background:{col if k < n else "var(--surface-2)"}"></i>' for k in range(5))
    return f'<span class="ibars" title="Impact {float(score or 0):.1f} / 10">{segs}</span>'


_SEV = [("critical", "Critical", "var(--red)"), ("high", "High", "var(--amber)"),
        ("medium", "Medium", "var(--green)"), ("low", "Low", "var(--muted)")]

_THEMES = [
    ("Power / electrical", ["power", "switchgear", " ups", "electrical", "transformer", "generator", "static switch", "de-energis"]),
    ("Cooling / thermal", ["cooling", "thermal", "chiller", "overheat", "temperature", "hvac"]),
    ("Fire / battery", ["fire", "ignition", "lithium", "battery", "combust", "thermal runaway"]),
    ("Network / BGP / DNS", ["bgp", " dns", "routing", "peering", "backbone", "subsea", "cable"]),
    ("Software / config / deploy", ["config", "deployment", "deploy", "software", "code defect", "feature file", "channel file", "content"]),
    ("Human error / procedure", ["human error", "typo", "mistyped", "uncontrolled", "operator", "misconfigur", "blank parameter", "wrong"]),
    ("Capacity / scaling / quota", ["capacity", "thread", "scaling", "quota", "exhaust", "limit", "congest", "ddos", "overwhelm"]),
]


def _dash_stats(incidents):
    from collections import Counter
    bands = Counter(_severity_band(x["_score"]) for x in incidents)
    countries = {(x.get("location", {}) or {}).get("country", "").strip() for x in incidents}
    countries.discard("")
    countries.discard("Global")
    blasts = [float((x.get("magnitude", {}) or {}).get("blastRadiusScore", 0)) for x in incidents]
    durs = [int(x.get("durationMin") or 0) for x in incidents if x.get("durationMin")]
    pm = sum(1 for x in incidents if (x.get("sourcing", {}) or {}).get("officialPostmortem") or x.get("officialPostmortem"))
    years = sorted({(x.get("date", "") or "")[:4] for x in incidents if x.get("date")})
    return {
        "total": len(incidents), "bands": bands,
        "critical": bands.get("critical", 0), "high": bands.get("high", 0),
        "countries": len(countries), "official": pm,
        "avg_blast": (sum(blasts) / len(blasts)) if blasts else 0,
        "avg_dur": (sum(durs) / len(durs)) if durs else 0,
        "span": f"{years[0]}–{years[-1]}" if years else "—",
    }


def iid_kpis(stats):
    def card(label, to, unit, sub, fmt="int"):
        return (f'<div class="iid-kpi"><div class="iid-kpi-l">{esc(label)}</div>'
                f'<div class="iid-kpi-v"><span class="iid-num" data-to="{to}" data-fmt="{fmt}">0</span>'
                f'<span class="iid-kpi-u">{esc(unit)}</span></div>'
                f'<div class="iid-kpi-s">{esc(sub)}</div></div>')
    h, m = divmod(int(stats["avg_dur"]), 60)
    dur = f"{h}h {m}m" if h else f"{m}m"
    return ('<div class="iid-kpis">'
            + card("Incidents catalogued", stats["total"], "", f"deep dossiers · span {stats['span']}")
            + card("Critical (magnitude ≥ 8.5)", stats["critical"], "", f"{stats['high']} more rated High")
            + card("Countries affected", stats["countries"], "", "distinct national jurisdictions")
            + card("Avg blast radius", round(stats["avg_blast"], 1), "/ 10", "weighted spread of impact", "dec")
            + f'<div class="iid-kpi"><div class="iid-kpi-l">Avg outage duration</div>'
              f'<div class="iid-kpi-v"><span class="iid-durval">{esc(dur)}</span></div>'
              f'<div class="iid-kpi-s">core-impact window (mean)</div></div>'
            + '</div>')


def iid_donut(stats):
    total = max(1, stats["total"])
    R, cx, cy, W = 52, 70, 70, 16
    C = 2 * _math.pi * R
    segs, legend, off = [], [], 0.0
    for key, label, col in _SEV:
        n = stats["bands"].get(key, 0)
        frac = n / total
        arc = frac * C
        segs.append(f'<circle class="iid-arc" cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="{col}" stroke-width="{W}" '
                    f'stroke-dasharray="0 {C:.1f}" data-arc="{arc:.1f} {C-arc:.1f}" stroke-dashoffset="{-off:.1f}" '
                    f'transform="rotate(-90 {cx} {cy})"><title>{esc(label)}: {n} ({frac*100:.0f}%)</title></circle>')
        off += arc
        legend.append(f'<li><span class="iid-dot" style="background:{col}"></span>{esc(label)}'
                      f'<b class="iid-num" data-to="{n}">0</b><span class="iid-pct">{frac*100:.0f}%</span></li>')
    return ('<div class="iid-donut-wrap"><svg class="iid-donut" viewBox="0 0 140 140" role="img" aria-label="Severity breakdown">'
            f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="var(--line)" stroke-width="{W}"/>'
            + "".join(segs)
            + f'<text x="{cx}" y="{cy-3}" text-anchor="middle" class="iid-donut-c iid-num" data-to="{stats["total"]}">0</text>'
            + f'<text x="{cx}" y="{cy+13}" text-anchor="middle" class="iid-donut-t">total</text></svg>'
            + f'<ul class="iid-legend">{"".join(legend)}</ul></div>')


def iid_catbars(incidents):
    from collections import Counter
    c = Counter()
    for x in incidents:
        for cat in x.get("category", []):
            c[cat] += 1
    items = c.most_common()
    mx = max((v for _, v in items), default=1)
    tot = sum(v for _, v in items) or 1
    rows = "".join(
        f'<li data-cat="{esc(cat)}"><span class="iid-cbl">{esc(CATEGORY_LABEL.get(cat, cat))}</span>'
        f'<span class="iid-cbar"><i style="--w:{v/mx*100:.0f}%"></i></span>'
        f'<b class="iid-num" data-to="{v}">0</b></li>'
        for cat, v in items
    )
    return f'<ul class="iid-catbars" role="list">{rows}</ul>'


def iid_durbars(incidents):
    bins = [("< 15m", 0, 15), ("15–60m", 15, 60), ("1–6h", 60, 360), ("6–24h", 360, 1440),
            ("1–3d", 1440, 4320), ("> 3d", 4320, 10**9)]
    counts = [0] * len(bins)
    tot = 0
    for x in incidents:
        d = int(x.get("durationMin") or 0)
        if not d:
            continue
        tot += 1
        for i, (_, lo, hi) in enumerate(bins):
            if lo <= d < hi:
                counts[i] += 1
                break
    mx = max(counts) or 1
    rows = "".join(
        f'<li><span class="iid-dbl">{esc(lbl)}</span><span class="iid-dbar"><i style="--w:{counts[i]/mx*100:.0f}%"></i></span>'
        f'<b>{(counts[i]/tot*100 if tot else 0):.0f}%</b></li>'
        for i, (lbl, _, _) in enumerate(bins)
    )
    return f'<ul class="iid-durbars" role="list">{rows}</ul>'


def iid_signatures(incidents):
    rows = []
    for name, kws in _THEMES:
        hits = []
        for x in incidents:
            blob = (x.get("title", "") + " " + x.get("rootCause", "") + " " + x.get("technicalDeepDive", "")
                    + " " + " ".join(x.get("category", []))).lower()
            if any(k in blob for k in kws):
                hits.append(x)
        if hits:
            avg = sum(h["_score"] for h in hits) / len(hits)
            rows.append((len(hits), name, avg))
    rows.sort(reverse=True)
    tot = max(1, len(incidents))
    body = "".join(
        f'<li><span class="iid-sig-n">{esc(name)}</span>'
        f'<span class="iid-sig-bar"><i style="--w:{n/tot*100:.0f}%"></i></span>'
        f'<b class="iid-num" data-to="{n}">0</b><span class="iid-sig-m">mag {avg:.1f}</span></li>'
        for n, name, avg in rows[:7]
    )
    return f'<ul class="iid-sigs" role="list">{body}</ul>'


def iid_recent(incidents):
    recent = sorted(incidents, key=lambda x: x.get("date", ""), reverse=True)[:5]
    rows = ""
    for x in recent:
        band = _severity_band(x["_score"])
        loc = (x.get("location", {}) or {})
        where = ", ".join(v for v in [loc.get("city"), loc.get("country")] if v) or "Global"
        rows += (f'<a class="iid-rec" href="incident-{esc(x["slug"])}.html">'
                 f'<span class="iid-rec-sev sev-{band}"></span>'
                 f'<span class="iid-rec-b"><span class="iid-rec-t">{esc(x.get("title",""))}</span>'
                 f'<span class="iid-rec-m">{esc(x.get("date",""))} · {esc(where)}</span></span>'
                 f'<span class="iid-rec-tag sev-{band}">{band.upper()}</span></a>')
    return f'<div class="iid-recent">{rows}</div>'


def iid_semantic_graph():
    path = os.path.join(DATA_DIR, "_cluster.json")
    if not os.path.exists(path):
        return ""
    try:
        pts = json.load(open(path)).get("incidents", [])
    except Exception:
        return ""
    if len(pts) < 3:
        return ""
    W, H, pad = 460, 300, 24
    nodes = []
    for p in pts:
        nodes.append({
            "x": pad + p["x"] * (W - 2 * pad), "y": pad + (1 - p["y"]) * (H - 2 * pad),
            "col": _FAC_COL if _domain(p.get("category")) == "facility" else _LOG_COL,
            "r": 3.5 + (float(p.get("score", 0)) / 10) * 3.5, "ab": op_abbrev(p.get("operator", "")),
            "op": p.get("operator", ""), "slug": p.get("slug", ""),
        })
    # nearest-2 edges
    edges = []
    for i, a in enumerate(nodes):
        d = sorted(((( a["x"]-b["x"])**2+(a["y"]-b["y"])**2, j) for j, b in enumerate(nodes) if j != i))
        for _, j in d[:2]:
            key = tuple(sorted((i, j)))
            if key not in edges:
                edges.append(key)
    eg = "".join(f'<line class="iid-edge" data-a="{i}" data-b="{j}" x1="{nodes[i]["x"]:.0f}" y1="{nodes[i]["y"]:.0f}" '
                 f'x2="{nodes[j]["x"]:.0f}" y2="{nodes[j]["y"]:.0f}"/>' for i, j in edges)
    nd = "".join(
        f'<a class="iid-node" href="incident-{esc(n["slug"])}.html" data-i="{i}">'
        f'<circle cx="{n["x"]:.0f}" cy="{n["y"]:.0f}" r="{n["r"]:.1f}" fill="{n["col"]}" stroke="var(--bg)" stroke-width="0.8">'
        f'<title>{esc(n["op"])}</title></circle></a>'
        for i, n in enumerate(nodes)
    )
    return (f'<svg class="iid-graph" viewBox="0 0 {W} {H}" role="img" aria-label="Semantic incident-relationship graph">'
            f'<g class="iid-edges">{eg}</g><g class="iid-nodes">{nd}</g></svg>')


def hero_dashboard(incidents):
    stats = _dash_stats(incidents)
    legend = ('<div class="iid-maplegend"><span><i style="background:' + _FAC_COL + '"></i>Facility</span>'
              '<span><i style="background:' + _LOG_COL + '"></i>Network / logical</span>'
              '<span class="iid-mln">bubble size = magnitude · tap for the dossier</span></div>')
    footer = (f'<div class="iid-foot"><span><b>Source</b> cited public reports, primary where one exists</span>'
              f'<span><b>Coverage</b> {esc(stats["span"])}</span>'
              f'<span><b>Catalogued</b> {stats["total"]} incidents</span>'
              f'<span><b>Official record</b> {stats["official"]} of {stats["total"]}</span>'
              f'<a href="#faq-methodology" class="iid-foot-link">Methodology →</a></div>')
    return (
        '<section class="iid" id="dashboard" aria-label="Incident intelligence dashboard">'
        '<div class="iid-head"><div><h2 class="iid-title">Incident Intelligence</h2>'
        '<p class="iid-sub">Global data-center incident landscape · risk map &amp; semantic analysis</p></div>'
        '<span class="iid-range">All-time · ' + esc(stats["span"]) + '</span></div>'
        + iid_kpis(stats)
        + '<div class="iid-grid">'
        + '<div class="iid-col-l">'
        + '<div class="iid-panel"><div class="iid-ph">Severity overview</div>' + iid_donut(stats) + '</div>'
        + '<div class="iid-panel"><div class="iid-ph">Top categories</div>' + iid_catbars(incidents) + '</div>'
        + '<div class="iid-panel"><div class="iid-ph">Most recent incidents</div>' + iid_recent(incidents) + '</div>'
        + '</div>'
        + '<div class="iid-col-c">'
        + '<div class="iid-panel iid-panel-map"><div class="iid-ph">Risk map · blast radius × severity</div>'
        + hub_geo_map(incidents) + '</div>'
        + '<div class="iid-panel" id="semantic"><div class="iid-ph">Semantic map · incident relationships</div>'
        + '<p class="iid-note">Incidents linked to their nearest failure-signature neighbours (from the research vector index). Hover a node to trace its cluster.</p>'
        + iid_semantic_graph() + '</div>'
        + '</div>'
        + '<div class="iid-col-r">'
        + '<div class="iid-panel"><div class="iid-ph">Failure signatures</div>' + iid_signatures(incidents) + '</div>'
        + '<div class="iid-panel"><div class="iid-ph">Duration distribution</div>' + iid_durbars(incidents) + '</div>'
        + '</div>'
        + '</div>'
        + footer
        + IID_SCRIPT
        + '</section>'
    )


IID_SCRIPT = ('<script>(function(){'
              'var rm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;'
              'function num(el){var to=parseFloat(el.getAttribute("data-to"))||0,dec=el.getAttribute("data-fmt")==="dec";'
              'if(rm){el.textContent=dec?to.toFixed(1):to;return;}var t0=null,dur=900;'
              'function step(ts){if(!t0)t0=ts;var k=Math.min(1,(ts-t0)/dur),v=to*(1-Math.pow(1-k,3));'
              'el.textContent=dec?v.toFixed(1):Math.round(v);if(k<1)requestAnimationFrame(step);}requestAnimationFrame(step);}'
              'function reveal(root){root.querySelectorAll(".iid-num").forEach(num);'
              'root.querySelectorAll(".iid-arc").forEach(function(a){a.style.strokeDasharray=rm?a.getAttribute("data-arc"):"0 9999";'
              'if(!rm)setTimeout(function(){a.style.strokeDasharray=a.getAttribute("data-arc");},60);});'
              'root.querySelectorAll("[style*=--w]").forEach(function(b){var i=b.querySelector?b.querySelector("i"):null;});'
              'root.classList.add("iid-in");}'
              'var sec=document.querySelector(".iid");if(!sec)return;'
              'if("IntersectionObserver" in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){'
              'if(e.isIntersecting){reveal(sec);io.disconnect();}});},{threshold:0.12});io.observe(sec);}else{reveal(sec);}'
              'var g=sec.querySelector(".iid-graph");if(g){var nodes=[].slice.call(g.querySelectorAll(".iid-node")),'
              'edges=[].slice.call(g.querySelectorAll(".iid-edge"));'
              'nodes.forEach(function(n){n.addEventListener("mouseenter",function(){var i=n.getAttribute("data-i");'
              'g.classList.add("iid-focus");var keep={};keep[i]=1;'
              'edges.forEach(function( e){if(e.getAttribute("data-a")===i||e.getAttribute("data-b")===i){e.classList.add("on");'
              'keep[e.getAttribute("data-a")]=1;keep[e.getAttribute("data-b")]=1;}});'
              'nodes.forEach(function(m){m.classList.toggle("dim",!keep[m.getAttribute("data-i")]);});});'
              'n.addEventListener("mouseleave",function(){g.classList.remove("iid-focus");'
              'edges.forEach(function(e){e.classList.remove("on");});nodes.forEach(function(m){m.classList.remove("dim");});});});}'
              '})();</script>')


_DIAGRAMS = None


def _diagrams():
    """Figures drawn by tools/build-incident-diagrams.mjs through the RZ diagram engine."""
    global _DIAGRAMS
    if _DIAGRAMS is None:
        try:
            with open(os.path.join(DATA_DIR, "_diagrams.json"), encoding="utf-8") as fh:
                _DIAGRAMS = json.load(fh)
        except FileNotFoundError:
            _DIAGRAMS = {}
    return _DIAGRAMS


def _root_cause_html(text, used):
    """The opening of the root cause, with the full narrative one click away.

    Root-cause narratives run to 4,000 characters in one paragraph; shown whole, the
    section opened on a wall of text. The lead keeps whole sentences up to ~480
    characters, so it never stops mid-claim."""
    import re as _re
    text = (text or "").strip()
    if len(text) <= 640:
        return f'<div class="card">{linkify(text, used)}</div>'
    cut, n = 0, 0
    for m in _re.finditer(r'[.!?](?=\s+[A-Z(“"])', text):
        if m.end() > 480 and cut:
            break
        cut = m.end()
    if not cut or cut > 900:
        return f'<div class="card">{linkify(text, used)}</div>'
    lead, rest = text[:cut], text[cut:].strip()
    return (f'<div class="card rc-lead">{linkify(lead, used)}</div>'
            f'<details class="inc-more"><summary>Full root-cause narrative</summary><div class="card">{linkify(rest, used)}</div></details>')


def _fig_svg(svg, cls=""):
    import re as _re
    m = _re.search(r'viewBox="0 0 (\d+) (\d+)"', svg)
    w = int(m.group(1)) if m else 820
    # Size bounds travel with the figure (DIAGRAM_ENGINE_STANDARD §3e): never upscale, and
    # never shrink below 0.8 — the smallest engine type on these figures is 11 units, so
    # 0.8 keeps it above the 8.5 px legibility floor; past that the figure scrolls.
    style = f"max-width:{w}px;min-width:{-(-w * 4 // 5)}px"
    return f'<div class="inc-fig-svg{cls}" style="{style}">{svg}</div>'


def _figure(svg, caption, narrow=None):
    """A wide engine figure, plus an optional single-column variant swapped in on phones."""
    inner = _fig_svg(svg, " fig-wide" if narrow else "") + (_fig_svg(narrow, " fig-narrow") if narrow else "")
    return (f'<figure class="inc-fig"><div class="inc-fig-scroll">{inner}</div>'
            f'<figcaption>{caption}</figcaption></figure>')


_SECTIONS = [("summary", "Summary"), ("timeline", "Timeline"), ("response", "Response"), ("fmea", "FMEA"), ("reproduce", "Reproduce"),
             ("causes", "Causes"), ("actions", "Actions"), ("sources", "Sources"), ("related", "Related")]

# PRD-Q01 FR-11: accepted relation edges, loaded and validated once by main(); an invalid file fails this build.
_REL = {"rel": None, "site": None}


def _load_relations():
    if not os.path.exists(os.path.join(ROOT, relations_lib.REL_PATH)):
        return
    rel = relations_lib.load(root=ROOT)
    site = relations_lib.Site(ROOT)
    errs, _ = relations_lib.validate(rel, site=site, root=ROOT, check_files=False)
    if errs:
        sys.exit("build-incidents: data/relations.json is invalid:\n  " + "\n  ".join(errs))
    _REL.update(rel=rel, site=site)

NAV_JS = r"""<script>(function(){
var nav=document.querySelector('.inc-nav');if(!nav||!('IntersectionObserver' in window))return;
var links={};[].forEach.call(nav.querySelectorAll('a'),function(a){links[a.getAttribute('href').slice(1)]=a;});
var cur=null;function set(id){if(id===cur||!links[id])return;if(cur&&links[cur])links[cur].removeAttribute('aria-current');links[id].setAttribute('aria-current','true');cur=id;
var a=links[id],s=nav.querySelector('.inc-nav-in');if(s&&(a.offsetLeft<s.scrollLeft||a.offsetLeft+a.offsetWidth>s.scrollLeft+s.clientWidth))s.scrollLeft=a.offsetLeft-16;}
var vis={};var io=new IntersectionObserver(function(es){es.forEach(function(e){vis[e.target.id]=e.isIntersecting;});
var ids=Object.keys(links);for(var i=0;i<ids.length;i++){if(vis[ids[i]]){set(ids[i]);break;}}},{rootMargin:'-120px 0px -55% 0px'});
Object.keys(links).forEach(function(id){var el=document.getElementById(id);if(el)io.observe(el);});
})();</script>"""


_REGISTRY = None


def _registry():
    global _REGISTRY
    if _REGISTRY is None:
        _REGISTRY = incident_rules.load_registry(os.path.join(DATA_DIR, "_publishers.json"))
    return _REGISTRY


def _plural(n, word):
    return f"{n} {word}" + ("" if n == 1 else "s")


def _verification_html(inc):
    """PRD-Q09 FR-2: the state line under the title (copy §9.6) and, for seeds, the explanatory note."""
    st = incident_rules.state(inc)
    n = len(inc.get("references", []))
    p = incident_rules.primary_count(inc, _registry())
    date = incident_rules.last_verified_date(inc)
    counts = f'{_plural(n, "source")}, {p} primary'
    sep = '<span class="sep">·</span>'
    if st == "seed":
        line = f'<b>Seed — sources pending</b>{sep}drafted {esc(date)}{sep}{counts}'
    elif st == "verified":
        line = f'<b>Verified</b> {esc(date)}{sep}{counts}{sep}every event and figure cites its source'
    else:
        line = f'<b>Last verified</b> {esc(date)}{sep}{counts}'
    html_ = (f'<div class="metabar inc-verif" id="verification" data-state="{st}" data-sources="{n}" '
             f'data-primary="{p}">{line}</div>')
    if st == "seed":
        # data-explain="" keeps rz-explain.js from turning words of this note into glossary terms (empty key = no wire)
        html_ += (f'<p class="inc-seed-note" data-explain="">This dossier is a seed. It was assembled on {esc(date)} from '
                  f'{_plural(n, "public source")}, {p} of them primary, and its dates, figures and causes have not yet '
                  'been checked one by one against a primary source: the operator’s own report, a regulator, or an '
                  'investigating authority. It will read “Verified” with a date once they have.</p>')
    return html_


def _ref_marks(inc, entry, field, idx):
    """FR-6: [k] markers for an event's or metric's `refs`; an index outside the list stops the build."""
    refs = inc.get("references", [])
    out = []
    for k in entry.get("refs") or []:
        if not isinstance(k, int) or not 0 <= k < len(refs):
            raise SystemExit(f"{inc['slug']} {field}[{idx}].refs index {k!r} outside 0…{len(refs) - 1}")
        out.append(f'<a class="ref-mk" href="#ref-{k + 1}" aria-label="Source {k + 1}: '
                   f'{esc(refs[k].get("title", ""))}">[{k + 1}]</a>')
    return "".join(out)


def render_incident(inc, rank):
    loc = inc.get("location", {})
    loc_s = ", ".join(x for x in [loc.get("city"), loc.get("country"), loc.get("az")] if x)
    sev = inc.get("severity", {})
    soe_list = inc.get("sequenceOfEvents", [])
    tags = incidents_response.soe_roles(inc)

    def soe_li(i, e):
        ph = f'<span class="phase-chip">{esc(e["phase"])}</span> ' if e.get("phase") else ""
        rt = "".join(f'<span class="rs-tag">{esc(t)}</span>' for t in tags.get(i, []))
        return (f'<li id="soe-{i + 1}"><time>{esc(e.get("t",""))}</time>'
                f'<span class="ev">{ph}{esc(e.get("event",""))}{_ref_marks(inc, e, "sequenceOfEvents", i)}{rt}</span></li>')
    soe = "".join(soe_li(i, e) for i, e in enumerate(soe_list))

    metrics = inc.get("metrics", [])
    metrics_rows = "".join(
        f'<tr><td class="mlabel">{esc(m.get("label",""))}</td><td class="mval">{esc(m.get("value",""))}{_ref_marks(inc, m, "metrics", j)}</td></tr>'
        for j, m in enumerate(metrics)
    )
    metrics_html = (
        f'<details class="inc-more"><summary>All {len(metrics)} impact metrics</summary>'
        f'<div class="table-wrap"><table class="metrics"><tbody>{metrics_rows}</tbody></table></div></details>'
        if metrics_rows else ""
    )

    _used = set()
    radar_html = radar_svg(inc.get("magnitude", {}))
    mag_note = esc((inc.get("magnitude", {}) or {}).get("note", ""))
    dg = _diagrams().get(inc["slug"], {})
    chain_html = _figure(dg["chain"], "Every failure mode of the FMEA below. Active modes run in the order the "
                         "sequence of events first shows them — record order, not a proof of cause; latent modes "
                         "were in place before the event. Red outline: high priority. Dashed: no published "
                         "corrective action.", dg.get("chainNarrow")) if dg.get("chain") else ""
    fish_html = _figure(dg["fishbone"], "Each short label stands for a contributing factor or failure mode recorded "
                        "in this dossier; the full sentences are listed below.") if dg.get("fishbone") else ""

    ca = inc.get("comprehensiveAnalysis", [])
    analysis_html = "".join(
        f'<details class="inc-more"><summary>{esc(s.get("heading",""))}</summary><p>{linkify(s.get("body",""), _used)}</p></details>'
        for s in ca
    )

    cf = "".join(f"<li>{esc(x)}</li>" for x in inc.get("contributingFactors", []))
    coe_rows = "".join(
        f'<tr><td>{esc(c.get("action",""))}</td><td class="c-own">{esc(c.get("owner",""))}</td>'
        f'<td class="c-st">{esc(c.get("status",""))}</td></tr>' for c in inc.get("coe", []))
    lessons = "".join(f"<li>{esc(x)}</li>" for x in inc.get("lessonsLearnt", []))
    imps = _imp_render(inc.get("improvements", []))
    down = ", ".join(esc(x) for x in sev.get("servicesDown", []))
    refs = "".join(
        f'<li id="ref-{k + 1}"><span class="ref-n">[{k + 1}]</span><span class="chip {REF_TONE.get(r.get("type"),"muted")}">{esc(r.get("type",""))}</span> '
        f'<span class="rtitle">{esc(r.get("title",""))}</span>'
        + (f'<span class="rquote">“{esc(r.get("quote",""))}”</span>' if r.get("quote") else "")
        + f'<a href="{esc(r.get("url",""))}" target="_blank" rel="noopener nofollow">{esc(r.get("url",""))}</a></li>'
        for k, r in enumerate(inc.get("references", []))
    )
    verif_html = _verification_html(inc)
    dur_txt = (_dur(inc.get('durationMin')) + ' — ' if inc.get('durationMin') else '') + (inc.get('durationBasis') or 'Basis not recorded')
    rp_html = incidents_reproduce.reproduce_section(inc, _RP_BASELINES) if inc.get("reproduce") else ""
    rel_html = (relations_lib.render_incident_block(_REL["rel"], inc["slug"], site=_REL["site"])
                if _REL["rel"] else "")
    nav = "".join(f'<a href="#{k}">{v}</a>' for k, v in _SECTIONS
                  if (k != "response" or inc.get("response")) and (k != "reproduce" or rp_html)
                  and (k != "related" or rel_html))
    body = f"""        <div class="reading-col">
        <a class="backlink" href="dc-incidents.html">← All incidents</a>
        <div class="eyebrow">Incident dossier · Rank #{rank} · magnitude {inc['_score']:.1f}</div>
        <h1>{esc(inc['title'])}</h1>
        <div class="chips">
            <span class="chip">{esc(inc.get('operator',''))}</span>
            <span class="chip cyan">{esc(inc.get('date',''))}</span>
            <span class="chip amber" title="{esc(inc.get('durationBasis',''))}">{esc(_dur_chip(inc))}</span>
            {cat_chips(inc.get('category',[]))}
        </div>
        {verif_html}
        </div>
        <nav class="inc-nav" aria-label="Dossier sections"><div class="inc-nav-in">{nav}</div></nav>
        <div class="reading-col">

        <section class="inc-sec" id="summary" aria-labelledby="h-summary">
        <h2 id="h-summary" class="vh">Summary</h2>
        <p class="lede">{linkify(inc.get('brief',''), _used)}</p>
        <dl class="facts">
            <div><dt>Users affected</dt><dd>{esc(sev.get('usersAffected','—'))}</dd></div>
            <div><dt>Duration</dt><dd>{esc(dur_txt)}</dd></div>
            <div><dt>Financial</dt><dd>{esc(sev.get('impactUsd','—'))}</dd></div>
            <div><dt>Scope</dt><dd>{esc(sev.get('tier','—'))}</dd></div>
            <div><dt>Site</dt><dd>{esc(inc.get('dcName',''))} · {esc(loc_s)}</dd></div>
            <div><dt>Services down</dt><dd>{down or '—'}</dd></div>
        </dl>
        {f'<h3 class="inc-h3">How the defences failed</h3>{chain_html}' if chain_html else ''}
        <div class="mag-row">
            <div class="mag-viz">{radar_html}</div>
            <div class="mag-txt">{_mag_trace(inc.get('magnitude',{}) or {}, inc['_score'])}<p class="disclaimer">{mag_note}</p></div>
        </div>
        {metrics_html}
        </section>

        <section class="inc-sec" id="timeline" aria-labelledby="h-timeline">
        <h2 id="h-timeline">Sequence of events</h2>
        <ol class="soe">{soe}</ol>
        </section>
        {incidents_response.response_section(inc)}
        <section class="inc-sec" id="fmea" aria-labelledby="h-fmea">{incidents_fmea.fmea_section(inc)}</section>
{rp_html}
        <section class="inc-sec" id="causes" aria-labelledby="h-causes">
        <h2 id="h-causes">Root cause and contributing factors</h2>
        {_root_cause_html(inc.get('rootCause',''), _used)}
        {f'<h3 class="inc-h3">Contributing factors by category</h3>{fish_html}' if fish_html else ''}
        <ul class="tight">{cf}</ul>
        {f'<h3 class="inc-h3">Analysis</h3>{analysis_html}' if analysis_html else ''}
        <details class="inc-more"><summary>Technical deep-dive</summary><div class="card">{linkify(inc.get('technicalDeepDive',''), _used)}</div></details>
        </section>

        <section class="inc-sec" id="actions" aria-labelledby="h-actions">
        <h2 id="h-actions">Corrective actions and lessons</h2>
        <h3 class="inc-h3">Correction of errors</h3>
        <div class="table-wrap"><table class="coe"><thead><tr><th>Action</th><th>Owner</th><th>Status</th></tr></thead><tbody>{coe_rows}</tbody></table></div>
        <h3 class="inc-h3">Lessons learnt</h3>
        <ul class="tight">{lessons}</ul>
        <h3 class="inc-h3">Improvements</h3>
        <ul class="tight">{imps}</ul>
        </section>

        <section class="inc-sec" id="sources" aria-labelledby="h-sources">
        <h2 id="h-sources">References and provenance</h2>
        <ul class="refs">{refs}</ul>
        <p class="disclaimer">Quotes are short, attributed, and for provenance only; the analysis is original. Last verified {esc(inc.get('sourcing',{}).get('lastVerified','—'))}.</p>
        </section>
        {rel_html}{SHARE_BAR}
        </div>
"""
    head = ""
    if inc.get("fmea"):
        head += (f"<style>{incidents_fmea.CSS}</style>"
                 f'<script src="js/rz-fmea-sim.js?v={_asset_token("js/rz-fmea-sim.js")}" defer></script>')
    head += f"<style>{incidents_response.CSS}{DOSSIER_CSS}{incidents_reproduce.CSS if rp_html else ''}</style>"
    if rel_html:
        head += relations_lib.css_link(relations_lib.css_token(ROOT))
    body += incidents_response.SCRIPT + NAV_JS
    return page_shell(inc["title"], inc.get("brief", "")[:180], f"incident-{inc['slug']}.html", body, base="",
                      head_extra=head)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write files (else dry-run)")
    ap.add_argument("--check", action="store_true",
                    help="exit 1 if any generated page differs from what this builder produces")
    args = ap.parse_args()

    _load_relations()
    files = sorted(f for f in glob.glob(os.path.join(DATA_DIR, "*.json")) if not os.path.basename(f).startswith("_"))
    incidents = []
    for f in files:
        with open(f, encoding="utf-8") as fh:
            inc = json.load(fh)
        inc["_score"] = magnitude_score(inc)
        incidents.append(inc)
    incidents.sort(key=lambda x: x["_score"], reverse=True)

    outputs = {"dc-incidents.html": render_hub(incidents)}
    for i, inc in enumerate(incidents, 1):
        outputs[f"incident-{inc['slug']}.html"] = render_incident(inc, i)
    # PRD-Q18: the pattern page and its data file, under the same freshness check as every page.
    agg = incidents_patterns.aggregate(incidents, CATEGORY_LABEL)
    # compact, cells as indexes into one mode list: keeps two matrices inside the 64 KB budget (PRD-Q18 V7)
    pjson = incidents_patterns.to_json(agg)
    if len(pjson.encode("utf-8")) > incidents_patterns.BUDGET_BYTES:
        raise SystemExit(f"[build-incidents] _patterns.json is {len(pjson.encode('utf-8'))} bytes, over the"
                         f" {incidents_patterns.BUDGET_BYTES} budget (PRD-Q18 V7)")
    if not os.environ.get("RZ_Q18_PLANT_DROP_JSON"):  # test seam: gate L7's red proof drops this output
        outputs["data/incidents/_patterns.json"] = pjson
    outputs["dc-incident-patterns.html"] = page_shell(
        "Incident patterns — DC Incidents",
        "Failure modes across the incident library by category and where detection sat, official postmortems,"
        " recurring operators — every count linked to the rows behind it.",
        "dc-incident-patterns.html", incidents_patterns.render_page(agg, incidents),
        head_extra=f"<style>{incidents_patterns.CSS}</style>").replace(
        "\n</body>\n</html>\n", "\n" + incidents_patterns.SCRIPT + "\n</body>\n</html>\n")
    outputs["dc-incident-subsystems.html"] = page_shell(
        "Incident patterns by subsystem — DC Incidents",
        "Failure modes across the incident library by the subsystem they sit in and where detection sat — every count"
        " linked to the rows behind it.",
        "dc-incident-subsystems.html", incidents_patterns.render_subsystem_page(agg, incidents),
        head_extra=f"<style>{incidents_patterns.CSS}</style>").replace(
        "\n</body>\n</html>\n", "\n" + incidents_patterns.SCRIPT + "\n</body>\n</html>\n")

    if args.check:
        # FRESHNESS GATE. Sweeps since v1.134.20 hand-edited these generated pages
        # while this builder stood still, so the next rebuild silently reverted a
        # timeline fix, a legibility fix, a mobile fix and every cache token across
        # 44 pages. A generated page that differs from its generator is either a
        # hand edit that will be lost or a dossier change that was never rendered.
        stale = []
        for name, content in outputs.items():
            path = os.path.join(ROOT, name)
            try:
                on_disk = open(path, encoding="utf-8").read()
            except FileNotFoundError:
                stale.append(f"{name} (missing)")
                continue
            if on_disk != content:
                stale.append(name)
        if stale:
            print(f"[build-incidents] STALE — {len(stale)} page(s) differ from the builder: "
                  + ", ".join(stale[:6]) + (" …" if len(stale) > 6 else ""))
            print("  Never hand-edit a generated page: change tools/build-incidents.py or the dossier,"
                  " then run --apply.")
            raise SystemExit(1)
        print(f"[build-incidents] CURRENT — all {len(outputs)} generated pages match the builder")
        return

    if args.apply:
        for name, content in outputs.items():
            with open(os.path.join(ROOT, name), "w", encoding="utf-8") as fh:
                fh.write(content)
        print(f"[build-incidents] wrote {len(outputs)} pages from {len(incidents)} incident(s)")
        # auto-update the count marker on the Articles landing page (root-gated feature card)
        import re as _re
        n = len(incidents)
        pm = sum(1 for x in incidents if (x.get("sourcing", {}) or {}).get("officialPostmortem") or x.get("officialPostmortem"))
        txt = f"{n} major incidents catalogued \u00b7 {pm} with official post-mortems"
        ap = os.path.join(ROOT, "articles.html")
        try:
            a = open(ap, encoding="utf-8").read()
            a2 = _re.sub(r"<!--INC_COUNT-->.*?<!--/INC_COUNT-->", f"<!--INC_COUNT-->{txt}<!--/INC_COUNT-->", a, flags=_re.S)
            if a2 != a:
                open(ap, "w", encoding="utf-8").write(a2)
                print(f"[build-incidents] articles.html count updated: {txt}")
        except FileNotFoundError:
            pass

    else:
        print(f"[build-incidents] DRY RUN — {len(incidents)} incident(s) → {len(outputs)} pages")
        for i, inc in enumerate(incidents, 1):
            print(f"  #{i}  score {inc['_score']:.2f}  {inc['slug']}")


if __name__ == "__main__":
    main()
