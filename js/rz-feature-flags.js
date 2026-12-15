/**
 * rz-feature-flags.js — 4-Tier Feature Flag System for ResistanceZero
 * Version: v1.18.0 | 2026-05-14
 *
 * Canonical schema + runtime helper API.
 * Tiers: free | demo | pro | root
 *
 * The `root` column was added by the educator-tier matrix migration. Every
 * page-feature object carries `root: <bool>` (default true — root keeps full
 * access). Educator users have tier === 'pro' (educator is a ROLE, not a
 * tier), so they consume the PRO column. Root users consume the ROOT column.
 *
 * Convention: a page-level "access" gate uses a feature called `page-access`
 * on the same page entry. The DC pages (datahall-ai, dc-conventional, dcmoc)
 * use this to convert the legacy ROOT_ONLY hard-block into a matrix-driven
 * gate that pro/educator users pass and demo/free users do not.
 *
 * Load BEFORE any page-level JS that calls _rzFeatures.has().
 * Depends on auth.js (_rzAuth.getTier) when available; falls back to
 * reading rz_premium_session from localStorage directly.
 *
 * Public API:
 *   window._rzFeatures.has(pageKey, featureKey) → boolean
 *   window._rzFeatures.getTier()                → 'free' | 'demo' | 'pro' | 'root'
 *   window._rzFeatures.listFeatures(pageKey)    → string[]
 *   window._rzFeatures.listPages()              → string[]
 *
 *   window._rzFeatures.refresh()                → Promise (re-read server overrides)
 *   window._rzFeatures.source()                 → 'server' | 'cache' | 'defaults'
 *
 * Admin overrides live in Supabase `feature_overrides` (anon read, root-only
 * write under RLS), written by the rz-ops Feature Flags panel. They are read
 * after first paint through the lazy rzSupa loader (_rzAuth.ensureSupabase),
 * never block render, and fall back to the static matrix below when Supabase
 * is unavailable. A sessionStorage copy (rz_flag_overrides_v1, 5 min TTL) is
 * used to skip the network, but it can only RESTRICT: a cached row that would
 * grant access is never applied from the cache and forces a fresh fetch, so a
 * visitor cannot grant themselves anything by editing browser storage.
 * The legacy localStorage key rz_admin_features_by_page is IGNORED and deleted.
 * Dispatches CustomEvent 'rz-features-changed' when the applied overrides change.
 */

/* ── Canonical schema ───────────────────────────────────────────────────── */
window.RZ_FEATURE_FLAGS = {

  /* ── Spares Readiness Calculator ─────────────────────────────────────── */
  'spares-readiness-calculator': {
    'advanced-tabs':           { free: true,  demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'manual-pdf':              { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-load':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-share-url':      { free: true,  demo: true,  pro: true, root: true  },
    'monte-carlo-1000':        { free: false, demo: true,  pro: true, root: true  },
    'monte-carlo-10000':       { free: false, demo: false, pro: true, root: true  },
    'meio-optimizer':          { free: false, demo: false, pro: true, root: true  },
    'operating-engine-gens':   { free: false, demo: true,  pro: true, root: true  },
    'parts-catalog':           { free: false, demo: true,  pro: true, root: true  },
    'parts-catalog-export':    { free: false, demo: false, pro: true, root: true  }
  },

  /* ── PUE Calculator ───────────────────────────────────────────────────── */
  'pue-calculator': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'unblur-cost':             { free: false, demo: true,  pro: true, root: true  },
    'unblur-energy':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'economizer-inputs':       { free: false, demo: true,  pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── CAPEX Calculator ─────────────────────────────────────────────────── */
  'capex-calculator': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'unblur-cost':             { free: false, demo: true,  pro: true, root: true  },
    'unblur-energy':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'per-kw-breakdown':        { free: false, demo: true,  pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── OPEX Calculator ──────────────────────────────────────────────────── */
  'opex-calculator': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'scenario-comparison':     { free: true,  demo: true,  pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  },
    'staffing-model':          { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── ROI Calculator ───────────────────────────────────────────────────── */
  'roi-calculator': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'cashflow-table':          { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  },
    'scenario-analysis':       { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── TCO Calculator ───────────────────────────────────────────────────── */
  'tco-calculator': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'watermark-removed':       { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'colo-escalation-input':   { free: false, demo: true,  pro: true, root: true  },
    'cloud-discount-input':    { free: false, demo: true,  pro: true, root: true  },
    'debt-equity-input':       { free: false, demo: true,  pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── CX Calculator ────────────────────────────────────────────────────── */
  'cx-calculator': {
    'pro-panels':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'advanced-tabs':           { free: false, demo: true,  pro: true, root: true  },
    'gate-pack-report':        { free: false, demo: false, pro: true, root: true  },
    'defect-aging-report':     { free: false, demo: false, pro: true, root: true  },
    'customer-witness-mode':   { free: false, demo: false, pro: true, root: true  },
    'forecast-engine':         { free: false, demo: true,  pro: true, root: true  },
    'snapshot-comparison':     { free: false, demo: false, pro: true, root: true  },
    'unlimited-projects':      { free: false, demo: false, pro: true, root: true  },
    'unlimited-defects':       { free: false, demo: false, pro: true, root: true  }
  },

  /* ── Carbon Footprint Calculator ─────────────────────────────────────── */
  'carbon-footprint': {
    'pro-mode':                { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'multi-scenario':          { free: false, demo: false, pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'compliance-panel':        { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── TIA-942 Checklist ────────────────────────────────────────────────── */
  'tia-942-checklist': {
    'advanced-tier-4':         { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'pro-analysis':            { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  },
    'gap-export':              { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'regional-scoring':        { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── Tier Advisor ─────────────────────────────────────────────────────── */
  'tier-advisor': {
    'pro-recommendations':     { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'regional-scoring':        { free: false, demo: true,  pro: true, root: true  },
    'monte-carlo':             { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-tornado':     { free: false, demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── RFS Readiness Workbench ──────────────────────────────────────────── */
  'rfs-readiness-workbench': {
    'pro-mode':                { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'advanced-tabs':           { free: false, demo: true,  pro: true, root: true  },
    'gate-pack-report':        { free: false, demo: false, pro: true, root: true  },
    'defect-aging-report':     { free: false, demo: false, pro: true, root: true  },
    'forecast-snapshots':      { free: false, demo: true,  pro: true, root: true  },
    'snapshot-comparison':     { free: false, demo: false, pro: true, root: true  },
    'unlimited-units':         { free: false, demo: false, pro: true, root: true  },
    'unlimited-defects':       { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── DC Market Tracker ────────────────────────────────────────────────── */
  'dc-market-tracker': {
    'advanced-analytics':      { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'pro-panels':              { free: false, demo: true,  pro: true, root: true  },
    'watermark-removed':       { free: false, demo: false, pro: true, root: true  },
    'forecast-view':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'scenario-share-url':      { free: true,  demo: true,  pro: true, root: true  },
    'pro-charts':              { free: false, demo: true,  pro: true, root: true  }
  },

  /* ── DataHall AI ──────────────────────────────────────────────────────── */
  /* ── DatahallAI (BMS simulation, lowercase kebab canonical key) ─────────
     `page-access` is the page-level access gate (see file header). Root and
     educators pass (educators through EDUCATOR_ACCESS_PAGES in has()); plain
     pro, demo and free do not. Replaces the legacy ROOT_ONLY_PATHS hard block. */
  'datahall-ai': {
    'page-access':             { free: false, demo: false, pro: false, root: true  },
    'pro-views':               { free: false, demo: false, pro: true, root: true  },
    'pdf-export':              { free: false, demo: false, pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'advanced-analytics':      { free: false, demo: false, pro: true, root: true  },
    'full-dashboard':          { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: false, pro: true, root: true  }
  },

  /* ── Second Brain + Vector Index dashboard (ROOT-ONLY: bagus@/admin@) ────── */
  'second-brain': {
    'page-access':             { free: false, demo: false, pro: false, root: true }
  },
  'vector-index': {
    'page-access':             { free: false, demo: false, pro: false, root: true }
  },

  /* ── DC Incidents dossier (ROOT-ONLY: post-incident case library) ────────── */
  'dc-incidents': {
    'page-access':             { free: false, demo: false, pro: false, root: true }
  },

  /* ── DC Conventional ──────────────────────────────────────────────────── */
  'dc-conventional': {
    'page-access':             { free: false, demo: false, pro: false, root: true  },
    'pro-views':               { free: false, demo: false, pro: true, root: true  },
    'pdf-export':              { free: false, demo: false, pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'advanced-analytics':      { free: false, demo: false, pro: true, root: true  },
    'full-dashboard':          { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: false, pro: true, root: true  }
  },

  /* ── v1.18.1 reconciliation: add 4 pages from Agent B's fallback set ──── */

  /* ── DCMOC (Next.js subapp at /dcmoc/) ─────────────────────────────────── */
  'dcmoc': {
    /* DCMOC is ROOT-ONLY: the DCMOC Next.js app enforces root (dcmoc/src/store/auth.ts →
       ROOT_EMAILS) and auth.js nav-locks /dcmoc via ROOT_ONLY_PATHS. page-access matches. */
    'page-access':             { free: false, demo: false, pro: false, root: true  },
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pdf-watermark-removed':   { free: false, demo: false, pro: true, root: true  },
    'scenario-save':           { free: false, demo: true,  pro: true, root: true  },
    'sensitivity-sliders':     { free: false, demo: false, pro: true, root: true  },
    'strategic-planning':      { free: false, demo: false, pro: true, root: true  },
    'scenario-comparison':     { free: false, demo: true,  pro: true, root: true  },
    'tooltips':                { free: true,  demo: true,  pro: true, root: true  }
  },

  /* ── Finance Terminal (admin subapp) ───────────────────────────────────── */
  'finance-terminal': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'api-access':              { free: false, demo: false, pro: true, root: true  },
    'live-quotes':             { free: false, demo: true,  pro: true, root: true  },
    'portfolio-save':          { free: false, demo: false, pro: true, root: true  },
    'tooltips':                { free: true,  demo: true,  pro: true, root: true  }
  },

  /* ── PLN Java-Bali Grid (overview + 4 province sub-pages) ─────────────── */
  'pln-java-grid': {
    'sld-view':                { free: true,  demo: true,  pro: true, root: true  },
    'map-view':                { free: true,  demo: true,  pro: true, root: true  },
    'historical-data':         { free: false, demo: true,  pro: true, root: true  },
    'province-overlay':        { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'csv-export':              { free: false, demo: false, pro: true, root: true  },
    'tooltips':                { free: true,  demo: true,  pro: true, root: true  }
  },

  /* ── Tools hub (consolidated tool index page) ──────────────────────────── */
  'tools': {
    'advanced-mode':           { free: false, demo: true,  pro: true, root: true  },
    'pdf-export':              { free: false, demo: true,  pro: true, root: true  },
    'pro-tools-access':        { free: false, demo: false, pro: true, root: true  },
    'tooltips':                { free: true,  demo: true,  pro: true, root: true  }
  },

  /* ─────────────────────────────────────────────────────────────────────────
     Task 3-bis (educator-tier expansion). The 8 entries below extend the
     matrix-driven page-access gate to the remaining LTC modules + the
     standards-ltc-lab hub. `page-access` defaults are identical: pro +
     educator (consumes pro) + root pass; free + demo see the upgrade modal.
     `datacenter-solutions` is a free-tier HUB page — the page-access entry
     here is only consulted by the standards-ltc-lab card click handler, NOT
     to gate the page itself (the page stays public).
     ──────────────────────────────────────────────────────────────────────── */

  'datacenter-solutions': {
    /* HUB page stays public — entry exists for completeness only. */
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },

  'standards-ltc-lab': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-system-modelling-lab': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-ashrae': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-uptime': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-ansi-tia': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-iso-energy': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  'ltc-nfpa': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  /* ── AI Engineering Maintenance (concept brief — Lin & Ompusunggu 2026) ── */
  'ai-engineering-maintenance': {
    'page-access':             { free: false, demo: false, pro: true, root: true  }
  },

  /* ── Network Visualization Hub topics (Phase 0+; public tier) ── */
  'network-visualization-hub': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-modbus-rtu': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-modbus-tcp': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-bacnet-ip': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-opc-ua': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-compare': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-dnp3': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-profinet': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-ethernet-ip': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-ethercat': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-bacnet-mstp': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-osi-tcp-ip-models': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-ipv4-vs-ipv6': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-subnetting-cidr': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-tcp-handshake': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-dhcp-dns': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-tls-handshake': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-oauth-jwt': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-mtls': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-wireguard': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-rest-api': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-graphql': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-grpc': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-mcp-tool-call': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-snmp': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-ipmi-redfish': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  },
  'network-syslog': {
    'page-access':             { free: true,  demo: true,  pro: true, root: true  }
  }

};

/* ── Runtime helper API ─────────────────────────────────────────────────── */
window._rzFeatures = (function () {
  'use strict';

  /* ── Server overrides (Supabase feature_overrides) ───────────────────── */
  var CACHE_KEY = 'rz_flag_overrides_v1';
  var CACHE_TTL_MS = 5 * 60 * 1000;
  var FETCH_TIMEOUT_MS = 6000;
  var TIERS = { free: 1, demo: 1, pro: 1, root: 1 };
  var serverMap = null;   /* fetched this page load: trusted, applied as-is */
  var cacheMap = null;    /* from sessionStorage: applied restrict-only */
  var inflight = null;

  /* The old client-side override key let any visitor unlock pages from devtools. It is no longer
     read anywhere; delete it so stale local grants vanish. */
  try { localStorage.removeItem('rz_admin_features_by_page'); } catch (e) { /* storage blocked */ }

  function toMap(rows) {
    var map = {};
    var n = 0;
    (rows || []).forEach(function (r) {
      if (!r || typeof r.page_key !== 'string' || typeof r.feature_key !== 'string') return;
      if (!TIERS[r.tier] || typeof r.enabled !== 'boolean') return;
      map[r.page_key] = map[r.page_key] || {};
      map[r.page_key][r.feature_key] = map[r.page_key][r.feature_key] || {};
      map[r.page_key][r.feature_key][r.tier] = r.enabled;
      n++;
    });
    return { map: map, n: n };
  }

  function readCache() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (!c || typeof c.t !== 'number' || !Array.isArray(c.rows)) return null;
      var age = Date.now() - c.t;
      if (age < -60000) return null;   /* a future timestamp is forged or clock-skewed: ignore */
      var m = toMap(c.rows);
      m.fresh = age < CACHE_TTL_MS;
      m.hasGrant = c.rows.some(function (r) { return r && r.enabled === true; });
      return m;
    } catch (e) { return null; }
  }

  function writeCache(rows) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rows: rows })); } catch (e) {}
  }

  function lookupOverride(pageKey, featureKey, tier) {
    var m = serverMap || cacheMap;
    var v = m && m[pageKey] && m[pageKey][featureKey] && m[pageKey][featureKey][tier];
    if (typeof v !== 'boolean') return undefined;
    if (!serverMap && v === true) return undefined;   /* cache may only restrict */
    return v;
  }

  function changed() {
    try { window.dispatchEvent(new CustomEvent('rz-features-changed')); } catch (e) {}
  }

  function loadSupa() {
    if (window.rzSupa && window.rzSupa.ready) return window.rzSupa.ready;
    if (window._rzAuth && typeof window._rzAuth.ensureSupabase === 'function') return window._rzAuth.ensureSupabase();
    return Promise.resolve(null);
  }

  /** Fetch the override rows. Resolves (never rejects); on any failure the current state is kept. */
  function refresh() {
    if (inflight) return inflight;
    inflight = new Promise(function (resolve) {
      var done = false;
      function fin(v) { if (!done) { done = true; inflight = null; resolve(v); } }
      setTimeout(function () { fin(false); }, FETCH_TIMEOUT_MS);
      Promise.resolve().then(loadSupa).then(function (supa) {
        if (!supa || !supa.configured || typeof supa.getFeatureOverrides !== 'function') return fin(false);
        return Promise.resolve(supa.getFeatureOverrides()).then(function (res) {
          if (done) return;
          if (!res || res.error || !Array.isArray(res.data)) return fin(false);
          var before = JSON.stringify(serverMap || cacheMap || {});
          serverMap = toMap(res.data).map;
          writeCache(res.data.map(function (r) {
            return { page_key: r.page_key, feature_key: r.feature_key, tier: r.tier, enabled: r.enabled };
          }));
          if (JSON.stringify(serverMap) !== before) changed();
          fin(true);
        });
      }).catch(function () { fin(false); });
    });
    return inflight;
  }

  function source() { return serverMap ? 'server' : (cacheMap ? 'cache' : 'defaults'); }

  (function boot() {
    var c = readCache();
    if (c && c.n) cacheMap = c.map;
    if (c && c.fresh && !c.hasGrant) return;            /* fresh restrict-only cache: no network */
    function go() { setTimeout(refresh, 0); }            /* after first paint, never blocking it */
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
    else go();
  }());

  /**
   * Resolve the current user tier: 'free' | 'demo' | 'pro' | 'root'.
   *
   * Delegates to _rzAuth.getTier() when auth.js is loaded; _rzAuth itself
   * already returns the right tier for root/demo/educator (educator → pro).
   * Root users are detected via _rzAuth.getRoleFromSession or by checking
   * the session role directly when auth.js is unavailable.
   *
   * Falls back to reading rz_premium_session from localStorage so this
   * module is self-contained.
   */
  function getTier() {
    /* Prefer auth.js when present so role detection stays in one place. */
    if (window._rzAuth) {
      try {
        var session = (typeof window._rzAuth.getSession === 'function')
          ? window._rzAuth.getSession()
          : null;
        var role = (typeof window._rzAuth.getRoleFromSession === 'function')
          ? window._rzAuth.getRoleFromSession(session)
          : (session && session.role) || '';
        if (role === 'root') return 'root';
      } catch (e) { /* fall through to getTier() */ }
      if (typeof window._rzAuth.getTier === 'function') {
        return window._rzAuth.getTier();
      }
    }
    try {
      var raw = localStorage.getItem('rz_premium_session');
      if (!raw) return 'free';
      var s = JSON.parse(raw);
      if (!s || !s.email) return 'free';
      /* without auth.js nothing can prove a privileged role: the record is client-written, so it is worth at most
         the paywall tier (v3.64.0, audit S1) */
      var email = String(s.email).toLowerCase();
      if (email.indexOf('demo@') === 0) return 'demo';
      /* Any other authenticated session is treated as pro */
      return 'pro';
    } catch (e) {
      return 'free';
    }
  }

  /**
   * Resolve the session ROLE ('' | 'demo' | 'pro' | 'educator' | 'root').
   * The tier matrix maps educator→pro and can't distinguish them, so pages
   * gated to "root + educator only" (DC AI/HPC, DC Conventional) need the role.
   */
  function getRole() {
    try {
      if (window._rzAuth && typeof window._rzAuth.getRoleFromSession === 'function') {
        var session = (typeof window._rzAuth.getSession === 'function') ? window._rzAuth.getSession() : null;
        return window._rzAuth.getRoleFromSession(session) || '';
      }
      var raw = localStorage.getItem('rz_premium_session');
      if (!raw) return '';
      var s = JSON.parse(raw);
      var r = (s && s.role) || '';
      return r === 'root' || r === 'educator' ? 'pro' : r;   // unproven without auth.js (v3.64.0, audit S1)
    } catch (e) { return ''; }
  }

  /* Pages gated to ROOT + EDUCATOR only (not plain pro). Their page-access
   * schema is root-only via the tier matrix; educators (role=educator, tier=pro)
   * are admitted here explicitly so a normal pro account stays locked out. */
  var EDUCATOR_ACCESS_PAGES = { 'datahall-ai': 1, 'dc-conventional': 1 };

  /**
   * Check whether a feature is available for the current tier.
   * Respects per-page admin overrides from Supabase feature_overrides.
   *
   * 4-tier resolution: free | demo | pro | root.
   * Back-compat: when a page-feature record lacks a `root` field (legacy
   * data still cached locally), treat root as allowed (true) — root keeps
   * full access by default.
   *
   * @param  {string} pageKey    — e.g. 'pue-calculator'
   * @param  {string} featureKey — e.g. 'pdf-export'
   * @returns {boolean}
   */
  function has(pageKey, featureKey) {
    var tier = getTier();

    /* Root inviolable invariant for page-level access:
       page-access for root is non-overridable. Admin overrides may
       still narrow root for individual feature flags (e.g. an admin
       might disable a beta feature for root testing), but they MUST
       NOT lock root out of a page entirely. This prevents accidental
       lockout from the admin panel writing root:false into the
       page-access override. */
    if (tier === 'root' && featureKey === 'page-access') return true;

    /* Educator access: DC AI/HPC + DC Conventional are root+educator only.
       Their page-access is root-only in the tier matrix (plain pro = false);
       admit educators (role=educator) explicitly here. */
    if (featureKey === 'page-access' && EDUCATOR_ACCESS_PAGES[pageKey] && getRole() === 'educator') return true;

    /* Server overrides (Supabase feature_overrides) win over the matrix. */
    var ov = lookupOverride(pageKey, featureKey, tier);
    if (typeof ov === 'boolean') return ov;

    /* Fall back to canonical schema */
    var pageDef = window.RZ_FEATURE_FLAGS && window.RZ_FEATURE_FLAGS[pageKey];
    if (!pageDef) return false;
    var featDef = pageDef[featureKey];
    if (!featDef) return false;
    if (tier === 'root' && typeof featDef.root === 'undefined') return true;
    return !!featDef[tier];
  }

  /**
   * Alias for has(pageKey, featureKey). The educator-tier migration
   * standardised on `canAccess` as the resolver name in plan + tests; both
   * names route through the same logic.
   * @param  {string} pageKey
   * @param  {string} featureKey
   * @returns {boolean}
   */
  function canAccess(pageKey, featureKey) {
    return has(pageKey, featureKey);
  }

  /**
   * The lowest account that passes a feature in the SHIPPED matrix, for copy only (auth.js gateMessage; v3.133.2):
   * 'free' | 'demo' | 'pro' | 'educator' (the root + educator pages above) | 'root'. '' when the row is unknown.
   * Access itself is decided by has(); never gate on this.
   * @param  {string} pageKey
   * @param  {string} [featureKey='page-access']
   * @returns {string}
   */
  function requiredFor(pageKey, featureKey) {
    var fk = featureKey || 'page-access';
    var d = window.RZ_FEATURE_FLAGS && window.RZ_FEATURE_FLAGS[pageKey] && window.RZ_FEATURE_FLAGS[pageKey][fk];
    if (!d) return '';
    var order = ['free', 'demo', 'pro'];
    for (var i = 0; i < order.length; i++) if (d[order[i]]) return order[i];
    return fk === 'page-access' && EDUCATOR_ACCESS_PAGES[pageKey] ? 'educator' : 'root';
  }

  /**
   * Return all feature keys defined for a given page.
   * @param  {string} pageKey
   * @returns {string[]}
   */
  function listFeatures(pageKey) {
    return Object.keys(
      (window.RZ_FEATURE_FLAGS && window.RZ_FEATURE_FLAGS[pageKey]) || {}
    );
  }

  /**
   * Return all page keys registered in the schema.
   * @returns {string[]}
   */
  function listPages() {
    return Object.keys(window.RZ_FEATURE_FLAGS || {});
  }

  return {
    getTier: getTier,
    has: has,
    canAccess: canAccess,
    requiredFor: requiredFor,
    listFeatures: listFeatures,
    listPages: listPages,
    refresh: refresh,
    source: source
  };
}());

/* Public mirror so callers can use either `window.RZ_FEATURE_FLAGS.canAccess`
   (the plan's preferred surface) or `window._rzFeatures.has` interchangeably. */
if (window.RZ_FEATURE_FLAGS && !window.RZ_FEATURE_FLAGS.canAccess) {
  window.RZ_FEATURE_FLAGS.canAccess = function (pageKey, featureKey) {
    return window._rzFeatures.canAccess(pageKey, featureKey);
  };
}

