/*
 * rz-hmi-sheet.js — draws one HMI sheet (P&ID / SLD / elevation) from data/hmi/drawings/<page>/<sheet>.json
 * (R128 PRD §5–§8, standarization/HMI_DRAWING_STANDARD.md). Shared with the Conventional pages.
 *
 *   var s = RZHmiSheet.render(host, sheet, {
 *     read: function (node) { return { state, alarm, values: { key: {text, alarm} }, rows: [[label, text], …] }; },
 *     open: function (node, sheetApi) {},      // L3 modal
 *     explain: function (node) { return 'one line'; }   // optional tooltip description
 *   });
 *   s.update(); s.trace(nodeId, 'up'|'down'|'both'); s.clearTrace(); s.fit(); s.destroy();
 *
 * Sheet JSON v1: { id, no, title, rev, basis, size:[w,h], nodes:[…], edges:[…], areas:[…], notes:[…] }
 *   node { id, tag, sym, x, y, size?, rot?, cls?, label?, tagAt? ('above'|'below'|'left'|'right'|'belowV'|'none'|'at' + tagXY:[dx,dy,anchor]), values?:[{k, dx, dy, anchor, point?, label?, unit?}], lod?, inst? }
 *     value.point = a point id (PRD-CONV-POINT-STATUS-TREND): the label is coloured by RZPointStatus and opens its trend
 *   edge { id?, from:'node.port' | [x,y], to:'node.port' | [x,y], via?:[[x,y]…], medium, w?:'main'|'branch'|'signal'|'bus', line?, flowOf? }
 *   area { x, y, w, h, label, kind:'zone'|'box' }   note { x, y, text, role }
 * Geometry is the sheet's; symbols come from RZEngSymbols (one library); every number comes from opts.read.
 * ES5, no dependencies besides RZEngSymbols. Guard: window.RZHmiSheet.
 */
(function (root) {
  'use strict';
  if (!root || root.RZHmiSheet) return;
  var NS = 'http://www.w3.org/2000/svg';
  var doc = root.document;

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function r1(v) { return Math.round(v * 10) / 10; }
  function lib() { return root.RZEngSymbols; }

  /* ── geometry ──────────────────────────────────────────────────────────────────────────────── */
  function portPoint(nodes, ref) {
    if (Array.isArray(ref)) return { x: ref[0], y: ref[1] };
    if (nodes[ref]) return { x: nodes[ref].x, y: nodes[ref].y };         // a junction (or a node by its centre)
    var i = ref.lastIndexOf('.'), n = nodes[ref.slice(0, i)], pn = ref.slice(i + 1);
    if (!n) return null;
    if (n.sym === 'junction') return { x: n.x, y: n.y };
    if (n.box) {
      var bw = n.box[0] / 2, bh = n.box[1] / 2;
      var bp = { top: [n.x, n.y - bh], bottom: [n.x, n.y + bh], left: [n.x - bw, n.y], right: [n.x + bw, n.y] }[pn] ||
        (n.ports && n.ports[pn] ? [n.x + n.ports[pn][0], n.y + n.ports[pn][1]] : null);
      return bp ? { x: bp[0], y: bp[1] } : null;
    }
    var p = lib().ports(n.sym, { x: n.x, y: n.y, size: n.size || 32, rot: n.rot || 0 })[pn];
    if (p) return { x: p.x, y: p.y };
    /* a symbol without that port: its sheet faces, as a box has (a line meets the edge that faces it, DC AI A22) */
    var h = (n.size || 32) / 2, f = { top: [n.x, n.y - h], bottom: [n.x, n.y + h], left: [n.x - h, n.y], right: [n.x + h, n.y] }[pn];
    return f ? { x: f[0], y: f[1] } : null;
  }
  /* orthogonal route: through the via points; between two points that are not aligned, one elbow
     (horizontal first unless the edge says vfirst) */
  function route(a, b, via, vfirst) {
    var pts = [a].concat((via || []).map(function (v) { return { x: v[0], y: v[1] }; })).concat([b]), out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var p = out[out.length - 1], q = pts[i];
      if (Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01) out.push(vfirst ? { x: p.x, y: q.y } : { x: q.x, y: p.y });
      out.push(q);
    }
    return out;
  }
  function pathD(pts) { return pts.map(function (p, i) { return (i ? 'L' : 'M') + r1(p.x) + ' ' + r1(p.y); }).join(' '); }
  function arrows(pts, cls) {
    var s = '';
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = Math.sqrt(dx * dx + dy * dy);
      if (L < 70) continue;
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ux = dx / L, uy = dy / L, k = 4.5;
      s += '<path class="hmi-arrow ' + cls + '" d="M' + r1(mx + ux * k) + ' ' + r1(my + uy * k) + ' L' + r1(mx - ux * k - uy * k * 0.8) + ' ' +
        r1(my - uy * k + ux * k * 0.8) + ' L' + r1(mx - ux * k + uy * k * 0.8) + ' ' + r1(my - uy * k - ux * k * 0.8) + ' Z"/>';
    }
    return s;
  }
  function longest(pts) {
    var best = null, bl = -1;
    for (var i = 1; i < pts.length; i++) {
      var L = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
      if (L > bl) { bl = L; best = [pts[i - 1], pts[i]]; }
    }
    return best;
  }

  /* ── tooltip (one per document) ─────────────────────────────────────────────────────────────── */
  var tip = null;
  function tipEl() {
    if (!tip) { tip = doc.createElement('div'); tip.className = 'hmi-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'hmiTip'; doc.body.appendChild(tip); }
    return tip;
  }
  function showTip(html, x, y) {
    var t = tipEl(); t.innerHTML = html; t.classList.add('is-on');
    var w = t.offsetWidth, h = t.offsetHeight, vw = root.innerWidth, vh = root.innerHeight;
    var left = Math.min(Math.max(8, x + 14), vw - w - 8), top = y + 16 + h > vh - 8 ? y - h - 12 : y + 16;
    t.style.left = left + 'px'; t.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() { if (tip) tip.classList.remove('is-on'); }

  /* ── shading (owner R139/R140 "deep shader"): one shared <defs> block per document, referenced by CSS ───
   * Everything the deep mode paints lives here under the ids hmi-g-* (gradients) and hmi-f-* (filters), so the
   * paint gate can tell the renderer's own shading from stray decoration. Flat mode (ISA-101 strict) is one
   * attribute away: data-shade="flat" on the frame; the choice persists in localStorage rz_hmi_shade. */
  var SHADE_KEY = 'rz_hmi_shade';
  function shadeMode() { try { return root.localStorage.getItem(SHADE_KEY) === 'flat' ? 'flat' : 'deep'; } catch (e) { return 'deep'; } }
  function setShadeMode(m) {
    try { root.localStorage.setItem(SHADE_KEY, m); } catch (e) { /* no storage */ }
    var fr = doc.querySelectorAll('.hmi-frame'); for (var i = 0; i < fr.length; i++) { fr[i].setAttribute('data-shade', m); var b = fr[i].querySelector('[data-shade-btn]'); if (b) b.setAttribute('aria-pressed', m === 'deep' ? 'true' : 'false'); }
  }
  function ensureDefs() {
    if (doc.getElementById('hmi-g-run')) return;
    var grad = function (id, k) {
      return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1" class="hmi-g hmi-g-' + k + '"><stop offset="0" class="s0"/><stop offset=".55" class="s1"/><stop offset="1" class="s2"/></linearGradient>';
    };
    var d = doc.createElementNS(NS, 'svg');
    d.setAttribute('class', 'hmi-defs'); d.setAttribute('aria-hidden', 'true'); d.setAttribute('width', '0'); d.setAttribute('height', '0');
    d.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    d.innerHTML = '<defs>' + grad('hmi-g-run', 'run') + grad('hmi-g-run2', 'run2') + grad('hmi-g-off', 'off') + grad('hmi-g-panel', 'panel') + grad('hmi-g-zone', 'zone') +
      '<linearGradient id="hmi-g-canvas" x1="0" y1="0" x2="0" y2="1" class="hmi-g hmi-g-canvas"><stop offset="0" class="s0"/><stop offset="1" class="s2"/></linearGradient>' +
      '<filter id="hmi-f-soft" x="-20%" y="-20%" width="140%" height="160%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="1" stdDeviation="1.1" flood-color="#000" flood-opacity=".42"/></filter>' +
      '<filter id="hmi-f-lift" x="-10%" y="-10%" width="120%" height="130%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#000" flood-opacity=".35"/></filter>' +
      '<filter id="hmi-f-glow" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="0" stdDeviation="2.4" flood-color="currentColor" flood-opacity=".55"/></filter></defs>';
    doc.body.insertBefore(d, doc.body.firstChild);
  }
  /* a symbol without a body class gets one on its first shape, so the shading and the running fill have something to paint */
  function withBody(markup) {
    if (/class="b"/.test(markup)) return markup;
    return markup.replace(/<(circle|rect|path|ellipse|polygon)\b/, '<$1 class="b"');
  }

  /* ── render ────────────────────────────────────────────────────────────────────────────────── */
  function render(host, sheet, opts) {
    ensureDefs();
    opts = opts || {};
    var L = lib();
    if (!L || !L.use) { host.textContent = 'Symbol library not loaded'; return null; }
    var W = sheet.size[0], H = sheet.size[1], nodes = {}, i;
    sheet.nodes.forEach(function (n) { nodes[n.id] = n; });
    var KEYOF = {};   // E16: node id -> trapped-key groups it is a member of
    (sheet.keys || []).forEach(function (g) { g.members.forEach(function (m) { (KEYOF[m] = KEYOF[m] || []).push(g); }); });

    var edgesSvg = '', flowSvg = '', arrowSvg = '', lineSvg = '', nodeSvg = '', textSvg = '', areaSvg = '', graph = [], shadowSvg = '', hiSvg = '';
    var keySvg = '';
    /* PRD-DCAI-HALL-DEPTH Amendment 20: a sheet that asks (sheet.dodge, the DC AI sheets) gets its words off the lines —
       a tag, name, rating or note whose letters a drawn edge crosses is set beside its symbol, or nudged along, to the
       first place no line, symbol body or other word occupies (dodgeAll below). Other sheets render exactly as before. */
    var DODGE = !!sheet.dodge && !!root.RZDiagramMetrics, dItems = [], dFixed = [], segAll = [];
    (sheet.keys || []).forEach(function (g) {
      var pts = g.members.map(function (m) { return nodes[m]; }).filter(Boolean);
      if (pts.length < 2) return;
      /* drawn as a trunk with short spurs once the glyphs have settled (relinkKeys); a group spread over more than
         520 units is matched by its key number alone, as on a Castell key diagram */
      var xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return q.y; });
      if (Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys)) > 520) return;
      keySvg += '<path class="hmi-key-link" data-key-link="' + esc(g.id) + '" data-members="' + esc(g.members.join(' ')) + '" data-lod="1" d="M0 0"><title>' + esc(g.id + ' mechanical key link — ' + g.rule) + '</title></path>';
    });
    (sheet.areas || []).forEach(function (a) {
      areaSvg += '<rect class="' + (a.kind === 'box' ? 'hmi-box' : 'hmi-zone') + '" x="' + a.x + '" y="' + a.y + '" width="' + a.w + '" height="' + a.h + '"/>';
      if (a.label && DODGE) dItems.push({ area: a, x: a.x + 6, y: a.y + 12, anchor: 'start', lines: [{ role: 'tag', text: a.label, off: 0, a: ' class="hmi-area-label" data-role="tag"' }] });
      else if (a.label) areaSvg += '<text class="hmi-area-label" data-role="tag" x="' + (a.x + 6) + '" y="' + (a.y + 12) + '">' + esc(a.label) + '</text>';
    });
    function endNode(ref) {
      if (!ref || Array.isArray(ref)) return null;
      if (nodes[ref]) return ref;
      var i = ref.lastIndexOf('.'); return nodes[ref.slice(0, i)] ? ref.slice(0, i) : null;
    }
    function endPort(ref) { var n = endNode(ref); return n && ref !== n ? ref.slice(n.length + 1) : null; }
    /* R147: symbol bodies are obstacles for the RZ diagram engine (js/rz-diagram-layout.js) — an edge without via
       points that would cross another symbol is re-routed orthogonally around it; box nodes (zones, slots, racks) are
       containers lines may pass through, so they are not obstacles. Without the engine the one-elbow route stands. */
    var LAY = root.RZDiagramLayout, obstacles = [];
    if (LAY && LAY.route && LAY.segmentHitsRect) sheet.nodes.forEach(function (n) {
      if (n.sym === 'junction' || n.box) return;
      var sz = n.size || 32; obstacles.push({ id: n.id, x: n.x - sz / 2 - 1, y: n.y - sz / 2 - 1, w: sz + 2, h: sz + 2 });
    });
    function hits(pts, obs) {
      for (var i = 1; i < pts.length; i++) for (var j = 0; j < obs.length; j++) if (LAY.segmentHitsRect({ x1: pts[i - 1].x, y1: pts[i - 1].y, x2: pts[i].x, y2: pts[i].y }, obs[j])) return true;
      return false;
    }
    sheet.edges.forEach(function (e, k) {
      var a = portPoint(nodes, e.from), b = portPoint(nodes, e.to);
      if (!a || !b) { if (root.console) console.warn('rz-hmi-sheet: unresolved edge', sheet.id, e.from, e.to); return; }
      var pts = route(a, b, e.via, e.vfirst), id = e.id || ('e' + k), m = 'm-' + (e.medium || 'line'), w = 'w-' + (e.w || 'branch'), routed = '';
      var na = endNode(e.from), nb = endNode(e.to);
      if (obstacles.length && !(e.via && e.via.length) && Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) {
        var obs = obstacles.filter(function (o) { return o.id !== na && o.id !== nb; });
        if (hits(pts, obs)) { var rr = LAY.route(a, b, { obstacles: obs, clearance: 8, radius: 0 }); if (rr && !rr.transit) { pts = rr.points; routed = ' data-routed="1"'; } }
      }
      /* clearance = half the drawn tube (with its deep-shade shadow, css/rz-hmi.css) + a 1.5 unit gap */
      if (DODGE) for (var q = 1; q < pts.length; q++) segAll.push([pts[q - 1], pts[q], { bus: 4.5, main: 4, signal: 2, inst: 2 }[e.w] || 3.5]);
      var dAttr = pathD(pts);
      if (e.w !== 'signal' && e.w !== 'inst') shadowSvg += '<path class="hmi-edge-shadow ' + w + '" data-edge-shadow="' + esc(id) + '" d="' + dAttr + '"/>';
      edgesSvg += '<path class="hmi-edge ' + m + ' ' + w + '" data-edge="' + esc(id) + '" data-ends="' + esc((na || '') + '|' + (nb || '')) + '"' + routed + (e.loop ? ' data-loop="' + esc(e.loop) + '"' : '') + ' data-flow="running" d="' + dAttr + '"/>';
      if (e.w !== 'signal' && e.w !== 'inst') {
        hiSvg += '<path class="hmi-edge-hi ' + w + '" data-edge-hi="' + esc(id) + '" d="' + dAttr + '"/>';
        flowSvg += '<path class="hmi-edge hmi-flow ' + m + '" data-edge-flow="' + esc(id) + '" data-flow="running" d="' + pathD(pts) + '"/>';
        arrowSvg += '<g data-edge-arrows="' + esc(id) + '">' + arrows(pts, m) + '</g>';
      }
      if (e.line) {
        var seg = longest(pts), horiz = Math.abs(seg[1].y - seg[0].y) < 0.5;
        var lx = (seg[0].x + seg[1].x) / 2, ly = (seg[0].y + seg[1].y) / 2;
        lineSvg += horiz
          ? '<text data-role="line" data-line-of="' + esc(id) + '" data-lod="' + (e.lineLod || 2) + '" x="' + r1(lx) + '" y="' + r1(ly - 4) + '" text-anchor="middle">' + esc(e.line) + '</text>'
          : '<text data-role="line" data-line-of="' + esc(id) + '" data-lod="' + (e.lineLod || 2) + '" transform="translate(' + r1(lx - 4) + ' ' + r1(ly) + ') rotate(-90)" text-anchor="middle">' + esc(e.line) + '</text>';
      }
      graph.push({ id: id, a: endNode(e.from), b: endNode(e.to), pa: endPort(e.from), pb: endPort(e.to), flowOf: e.flowOf, m: e.medium || 'line', w: e.w || 'branch' });
    });
    sheet.nodes.forEach(function (n) {
      if (n.sym === 'junction') { nodeSvg += '<circle class="hmi-junction" data-junction="' + esc(n.id) + '" cx="' + r1(n.x) + '" cy="' + r1(n.y) + '" r="' + (n.dot === false ? 0 : 2.2) + '"/>'; return; }
      if (n.box) { nodeSvg += boxNode(n); return; }
      var sz = n.size || 32, h = sz / 2, label = (n.tag ? n.tag + ' — ' : '') + (n.label || (L.META[n.sym] || {}).label || n.sym);
      nodeSvg += '<g class="hmi-node" data-node="' + esc(n.id) + '" data-sym="' + esc(n.sym) + '"' + (n.loop ? ' data-loop="' + esc(n.loop) + '"' : '') +
        (n.cls ? ' data-rz-equipment="' + esc(n.cls) + ':' + esc(n.eqId || n.id) + '"' : '') +
        (n.hall ? ' data-hall-block="' + esc(n.hall) + '"' : '') +
        ' tabindex="0" role="button" aria-label="' + esc(label) + '">' +
        '<title>' + esc(label) + '</title>' +
        '<rect class="hmi-hit" x="' + r1(n.x - h - 2) + '" y="' + r1(n.y - h - 2) + '" width="' + (sz + 4) + '" height="' + (sz + 4) + '"/>' +
        stackMarks(n, sz) +
        withBody(L.use(n.sym, { x: n.x, y: n.y, size: sz, rot: n.rot || 0 })) +
        (relayAnsi(n) ? '<text data-role="inst" data-const="IEEE C37.2 device function number" x="' + n.x + '" y="' + r1(n.y - sz * 4 / 48 + (n.sym === 'instPanel' ? -1.5 : 2.6)) + '">' + esc(relayAnsi(n)) + '</text>' : '') +
        brkMarks(n, sz) + relayMarks(n, sz) + keyMarks(n, sz, KEYOF[n.id]) +
        '</g>';
      if (isBrk(n) && !(n.values && n.values.length) && !(n.rating && n.tag && n.tagAt !== 'none')) textSvg += brkTag(n, sz);   // a drawn reading or rating line IS the value tag
      if (n.tag && n.tagAt !== 'none') {
        var at = n.tagAt || 'below', tx = n.x, ty = n.y + h + 10, anchor = 'middle';
        if (at === 'above') ty = n.y - h - 4;
        else if (at === 'right') { tx = n.x + h + 4; ty = n.y + 3; anchor = 'start'; }
        else if (at === 'left') { tx = n.x - h - 4; ty = n.y + 3; anchor = 'end'; }
        /* tagAt 'at' + tagXY [dx, dy, anchor]: the tag at an explicit offset from the symbol centre (a compact drawing
           such as an equipment's internal sheet, where above/below/left/right would sit on a pipe) */
        if (at === 'at' && n.tagXY) { tx = n.x + n.tagXY[0]; ty = n.y + n.tagXY[1]; anchor = n.tagXY[2] || 'middle'; }
        if (at === 'belowV') {
          textSvg += '<text data-role="tag" data-tag-of="' + esc(n.id) + '"' + (n.lod ? ' data-lod="' + n.lod + '"' : '') + ' text-anchor="end" transform="translate(' + r1(n.x + 3) + ' ' + r1(n.y + h + 4) + ') rotate(-90)">' + esc(n.tag) + '</text>';
        } else if (DODGE) {
          var lod = n.lod ? ' data-lod="' + n.lod + '"' : '', gl = [{ role: 'tag', text: n.tag, a: ' data-role="tag" data-tag-of="' + esc(n.id) + '"' + lod }];
          if (n.name) gl.push({ role: 'name', text: n.name, a: ' data-role="name" data-name-of="' + esc(n.id) + '"' + lod });
          if (n.rating) gl.push({ role: 'value', text: n.rating, a: ' data-role="value" data-rating-of="' + esc(n.id) + '"' + (isBrk(n) ? ' data-brk-tag-of="' + esc(n.id) + '"' : '') });
          var gstep = at === 'above' ? -12 : 12;
          gl.forEach(function (l, q) { l.off = gstep * q; });
          dItems.push({ node: n, h: h, x: tx, y: ty, anchor: anchor, lines: gl });
          if (n.values && n.values.length && (n.name || n.rating)) ty = ty + gstep * (gl.length - 1);
        } else {
          textSvg += '<text data-role="tag" data-tag-of="' + esc(n.id) + '"' + (n.lod ? ' data-lod="' + n.lod + '"' : '') + ' x="' + r1(tx) + '" y="' + r1(ty) + '" text-anchor="' + anchor + '">' + esc(n.tag) + '</text>';
          /* R149: the equipment name (short, upper case) and its rating sit under the tag — a reader finds the CRAH, the
             chiller, the CDU by name, not by guessing from a symbol */
          var step = at === 'above' ? -12 : 12, ly = ty;   // 12: a 10 px tag over a 9 px name must not share a pixel row (geometry gate G1)
          if (n.name) { ly += step; textSvg += '<text data-role="name" data-name-of="' + esc(n.id) + '"' + (n.lod ? ' data-lod="' + n.lod + '"' : '') + ' x="' + r1(tx) + '" y="' + r1(ly) + '" text-anchor="' + anchor + '">' + esc(n.name) + '</text>'; }
          if (n.rating) { ly += step; textSvg += '<text data-role="value" data-rating-of="' + esc(n.id) + '"' + (isBrk(n) ? ' data-brk-tag-of="' + esc(n.id) + '"' : '') + ' x="' + r1(tx) + '" y="' + r1(ly) + '" text-anchor="' + anchor + '">' + esc(n.rating) + '</text>'; }
          if (n.values && n.values.length && (n.name || n.rating)) ty = ly;
        }
        (n.values || []).forEach(function (v, j) {
          var vx = v.dx != null ? n.x + v.dx : tx, vy = v.dy != null ? n.y + v.dy : ty + 10 * (j + 1);
          /* a value item with `point` is a point (PRD-CONV-POINT-STATUS-TREND T2): its id, name and unit ride on the label;
             data-point itself is written by update() once the label first shows a number (js/conv/point-status.js) */
          var pa = v.point ? ' data-pt-id="' + esc(v.point) + '"' + (v.label ? ' data-pt-label="' + esc(v.label) + '"' : '') + (v.unit ? ' data-pt-unit="' + esc(v.unit) + '"' : '') : '';
          if (!v.point && v.const) pa += ' data-const="' + esc(v.const) + '"';   // a setting, not a process reading (point-coverage gate)
          if (isBrk(n) && j === n.values.length - 1) pa += ' data-brk-tag-of="' + esc(n.id) + '"';   // a breaker's own live reading line is its value tag
          textSvg += '<text data-role="value" data-lod="' + (v.lod || 2) + '" data-val="' + esc(n.id) + ':' + esc(v.k) + '"' + pa + ' x="' + r1(vx) + '" y="' + r1(vy) + '" text-anchor="' + (v.anchor || anchor) + '">—</text>';
          if (DODGE) dFixed.push(dodgeBox('—·—·—', 'value', vx, vy, v.anchor || anchor).full);
        });
      }
    });
    (sheet.notes || []).forEach(function (t) {
      /* a bus tag with `volt` (PRD-ELECTRICAL-BMS §A6) shows its voltage under load from js/rz-elec-voltage.js; `at` names a
         node on that bus, whose conductors' state turns it into "0 V DEAD" (volts() below) */
      var vt = '', va = '';
      if (t.volt && root.RZElecVoltage) {
        vt = root.RZElecVoltage.label(root.RZElecVoltage.underLoad(t.volt));
        va = ' data-volt="' + esc(JSON.stringify(t.volt)) + '" data-volt-at="' + esc(t.at || '') + '" data-volt-pre="' + esc(t.text) + '"';
      }
      if (DODGE) { dItems.push({ note: t, x: t.x, y: t.y, anchor: t.anchor || 'start', lines: [{ role: t.role || 'label', text: t.text + vt, off: 0, a: va }] }); return; }
      textSvg += '<text data-role="' + (t.role || 'label') + '"' + va + ' x="' + t.x + '" y="' + t.y + '"' + (t.anchor ? ' text-anchor="' + t.anchor + '"' : '') + (t.lod ? ' data-lod="' + t.lod + '"' : '') + '>' + esc(t.text + vt) + '</text>';
    });
    if (DODGE) {
      sheet.nodes.forEach(function (n) { if (n.box && n.text) dFixed.push(dodgeBox(n.text, n.textRole || 'label', n.x - n.box[0] / 2 + 4, n.textAt === 'top' ? n.y - n.box[1] / 2 + 12 : n.y + 3.2, 'start').full); });
      textSvg += dodgeAll(dItems, segAll, sheet.nodes, dFixed, W, H);
    }
    // R149 loop legend: one stroke sample per medium with its loop name (FWS vs TCS vs CHW ...), top-right of the sheet
    var lg = '';
    (sheet.legend || []).forEach(function (it, i) {
      var at = sheet.legendAt || [W - 200, 16], cols = sheet.legendCols || 1, per = Math.ceil(sheet.legend.length / cols);
      var lx = at[0] + Math.floor(i / per) * 210, ly = at[1] + (i % per) * 14;
      lg += '<path class="hmi-edge m-' + esc(it[0]) + ' w-main" d="M' + lx + ' ' + ly + ' L' + (lx + 26) + ' ' + ly + '"/>' +
        '<text data-role="legend" x="' + (lx + 32) + '" y="' + (ly + 3) + '">' + esc(it[1]) + '</text>';
    });
    if (lg) lg = '<g class="hmi-legend">' + lg + '</g>';
    var tb = (sheet.titleblock === true ? titleBlock(sheet, W, H) : '') + lg;   // R144: PME/BMS screens carry no title block; the bar holds no + title

    host.innerHTML = '';
    var frame = doc.createElement('div');
    frame.className = 'hmi-frame';
    frame.setAttribute('data-sheet-frame', sheet.id);
    frame.setAttribute('data-shade', shadeMode());
    /* equipment finder (owner brief O9): every item with a payload by tag and name — on a phone the fitted sheet is too
       small to tap, so choosing an item zooms to it, marks it selected and moves focus there */
    var findable = sheet.nodes.filter(function (n) { return n.cls && n.tag && n.sym !== 'junction'; });
    var findOpts = findable.map(function (n) { return '<option value="' + esc(n.id) + '">' + esc(n.tag + (n.name ? ' · ' + n.name : '')) + '</option>'; }).join('');
    frame.innerHTML = '<div class="hmi-bar"><span class="hmi-sheet-no">' + esc(sheet.no) + '</span><span class="hmi-title">' + esc(sheet.title) + '</span><span class="hmi-sp"></span>' +
      (findable.length ? '<select class="hmi-find" data-find aria-label="Find equipment on ' + esc(sheet.no) + '"><option value="">Find…</option>' + findOpts + '</select>' : '') +
      '<button type="button" class="hmi-btn" data-z="out" aria-label="Zoom out" title="Zoom out">−</button>' +
      '<button type="button" class="hmi-btn" data-z="fit" aria-label="Fit to width" title="Fit to width">Fit</button>' +
      '<button type="button" class="hmi-btn" data-z="all" aria-label="Whole sheet on screen" title="Whole sheet on screen">Whole</button>' +
      '<button type="button" class="hmi-btn" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>' +
      '<button type="button" class="hmi-btn hmi-btn-shade" data-shade-btn aria-pressed="' + (shadeMode() === 'deep' ? 'true' : 'false') + '" aria-label="Shaded drawing (off = flat ISA-101 line work)" title="Shaded drawing (off = flat ISA-101 line work)">Shade</button></div>' +
      /* pan rail (C9): a phone hides its scrollbar, so this strip shows the share of the drawing on screen.
         Above the viewport: a phone drawing is taller than the screen, a rail under it would start off screen */
      '<div class="hmi-pan" aria-hidden="true"><i></i></div>' +
      '<div class="hmi-vp" style="--hmi-min-w:' + Math.round(W * (sheet.minScale || 0.9)) + 'px">' +
      '<svg class="hmi-svg lod-1" xmlns="' + NS + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(sheet.no + ' ' + sheet.title) + '" id="' + esc(sheet.svgId || ('hmi-' + sheet.id)) + '"' +
        /* PRD-CONV-SHEET-SOURCE (C-A11): the sheet declares where its numbers come from; the renderer names no engine */
        ' data-rz-authored-basis="' + esc('HMI sheet ' + sheet.no + ' (' + (sheet.basis || 'no standard named') + '): ' + (sheet.source && sheet.source.file ? 'drawn by ' + sheet.source.file + '; ' + sheet.source.data : 'source not declared')) + '">' +
      '<rect class="hmi-canvas" x="0" y="0" width="' + W + '" height="' + H + '"/><g class="hmi-areas">' + areaSvg + '</g><g class="hmi-edges"><g class="hmi-edge-shadows">' + shadowSvg + '</g>' + edgesSvg + '<g class="hmi-edge-his">' + hiSvg + '</g>' + flowSvg + arrowSvg + '</g><g class="hmi-lines">' + lineSvg + '</g>' +
      '<g class="hmi-keys" aria-hidden="true">' + keySvg + '</g><g class="hmi-nodes">' + nodeSvg + '</g><g class="hmi-text">' + textSvg + '</g>' + tb + '</svg>' + '</div>' +
      '<div class="hmi-mini" aria-hidden="true"><svg viewBox="0 0 ' + W + ' ' + H + '"><rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="currentColor" stroke-width="4"/><rect class="vp" x="0" y="0" width="' + W + '" height="' + H + '"/></svg></div>';
    host.appendChild(frame);
    var svg = frame.querySelector('svg.hmi-svg'), vpRect = frame.querySelector('.hmi-mini .vp');
    var panVp = frame.querySelector('.hmi-vp'), panThumb = frame.querySelector('.hmi-pan > i'), panQueued = 0;
    function panCue() {
      panQueued = 0; var sw = panVp.scrollWidth, cw = panVp.clientWidth, on = sw - cw > 2;
      frame.classList.toggle('is-panned', on); if (!on || !sw) return;
      panThumb.style.width = (cw / sw * 100).toFixed(3) + '%'; panThumb.style.left = (panVp.scrollLeft / sw * 100).toFixed(3) + '%';
    }
    function panSoon() { if (!panQueued) panQueued = requestAnimationFrame(panCue); }
    panVp.addEventListener('scroll', panSoon, { passive: true });
    var panRo = null; if (typeof ResizeObserver === 'function') { panRo = new ResizeObserver(panSoon); panRo.observe(panVp); panRo.observe(svg); }
    panSoon();

    /* ── zoom / pan through the viewBox (fit-to-width at 1×) ───────────────────────────────── */
    /* PRD-ELECTRICAL-BMS R190: B is the drawn content (nodes, conductors, labels) plus a margin, measured once the sheet is
       laid out. Fit, zoom and pan work inside B, so a sheet with an empty band never opens a third empty, and the
       legibility floor (--hmi-min-w) applies to the content width, not the paper. Opt-in (sheet.crop === true): values
       drawn as "—" widen after the first update, so a sheet whose readings sit at its edge keeps its paper. */
    var B = { x: 0, y: 0, w: W, h: H }, cropped = false;
    function measureCrop() {
      if (cropped || sheet.crop !== true) return cropped;
      var bb = null;
      /* everything drawn counts (zones, notes, legend, title block too), so a crop only ever drops empty paper */
      ['.hmi-areas', '.hmi-edges', '.hmi-lines', '.hmi-nodes', '.hmi-text', '[data-role="titleblock"]', '[data-role="legend"]'].forEach(function (sel) {
        var g = svg.querySelector(sel), r; if (!g) return;
        try { r = g.getBBox(); } catch (x) { return; }
        if (!r || !(r.width || r.height)) return;
        bb = bb ? { l: Math.min(bb.l, r.x), t: Math.min(bb.t, r.y), r: Math.max(bb.r, r.x + r.width), b: Math.max(bb.b, r.y + r.height) } : { l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height };
      });
      if (!bb) return false;
      var pad = 28, x0 = Math.max(0, bb.l - pad), y0 = Math.max(0, bb.t - pad), x1 = Math.min(W, bb.r + pad), y1 = Math.min(H, bb.b + pad);
      B = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; cropped = true;
      var cv = svg.querySelector('rect.hmi-canvas');   // the paper shrinks to the crop (an off-view canvas reads as clipped)
      if (cv) { cv.setAttribute('x', r1(B.x)); cv.setAttribute('y', r1(B.y)); cv.setAttribute('width', r1(B.w)); cv.setAttribute('height', r1(B.h)); }
      frame.querySelector('.hmi-vp').style.setProperty('--hmi-min-w', Math.round(B.w * (sheet.minScale || 0.9)) + 'px');
      var mini = frame.querySelector('.hmi-mini svg'); if (mini) mini.setAttribute('viewBox', B.x + ' ' + B.y + ' ' + B.w + ' ' + B.h);
      return true;
    }
    var view = { x: 0, y: 0, w: W, h: H, z: 1 };
    /* while the view moves, the shading layers (filters, tube shadows / crests) are dropped and come back 180 ms after it
       stops: a zoom or pan re-rasterises the sheet every frame, and shadows are the first cost to shed (owner brief) */
    /* during a gesture the drawn sheet is moved by a GPU transform (no re-raster per frame, like a map viewer); the real
       viewBox — and sharp text, LOD and shading — is committed when the view settles. Without a laid-out SVG (hidden tab)
       the viewBox is committed at once. */
    var movingT = null, applied = 0, committed = { x: 0, y: 0, w: W, h: H };
    function commit() {
      clearTimeout(movingT); movingT = null;
      svg.style.transform = ''; svg.style.transformOrigin = '';
      svg.setAttribute('viewBox', r1(view.x) + ' ' + r1(view.y) + ' ' + r1(view.w) + ' ' + r1(view.h));
      committed = { x: view.x, y: view.y, w: view.w, h: view.h };
      svg.classList.toggle('lod-1', view.z < 1.6);
      svg.classList.toggle('lod-2', view.z < 3);
      frame.removeAttribute('data-moving');
    }
    function apply() {
      frame.classList.toggle('is-zoomed', view.z > 1.01);
      vpRect.setAttribute('x', view.x); vpRect.setAttribute('y', view.y); vpRect.setAttribute('width', view.w); vpRect.setAttribute('height', view.h);
      var px = svg.clientWidth;
      if (!applied++ || !px) { commit(); return; }
      var sc = committed.w / view.w, k = px / committed.w;
      svg.style.transformOrigin = '0 0';
      svg.style.transform = 'translate(' + r1(-sc * k * (view.x - committed.x)) + 'px,' + r1(-sc * k * (view.y - committed.y)) + 'px) scale(' + sc.toFixed(4) + ')';
      frame.setAttribute('data-moving', '');
      clearTimeout(movingT); movingT = setTimeout(commit, 180);
    }
    function zoomAt(f, cx, cy) {
      var z = Math.max(1, Math.min(6, view.z * f));
      if (z === view.z) return;
      var nw = B.w / z, nh = B.h / z;
      cx = cx == null ? view.x + view.w / 2 : cx; cy = cy == null ? view.y + view.h / 2 : cy;
      view.x = Math.max(B.x, Math.min(B.x + B.w - nw, cx - (cx - view.x) * (nw / view.w)));
      view.y = Math.max(B.y, Math.min(B.y + B.h - nh, cy - (cy - view.y) * (nh / view.h)));
      view.w = nw; view.h = nh; view.z = z; apply();
    }
    function fit() { setAll(false); measureCrop(); view = { x: B.x, y: B.y, w: B.w, h: B.h, z: 1 }; apply(); }
    /* "Whole" (owner R190: "tidak bisa fit to screen"): the content on screen in BOTH axes. The svg is sized to the
       smaller of the frame width and the height left in its stage (above an overlay the page names with
       --hmi-fit-inset, e.g. a sticky status bar); the legibility floor is lifted for this overview only, and the LOD
       classes drop the small labels. Any zoom or Fit returns to the reading scale. */
    function stageOf(el) {
      for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        var oy = getComputedStyle(p).overflowY; if ((oy === 'auto' || oy === 'scroll') && p.clientHeight) return p;
      }
      return null;
    }
    function setAll(on) {
      frame.classList.toggle('is-fit-all', !!on);
      if (!on) { svg.style.width = ''; frame.removeAttribute('data-fit'); return; }
      frame.setAttribute('data-fit', 'all');
    }
    function fitAll() {
      measureCrop(); setAll(true);
      var vp = frame.querySelector('.hmi-vp'), st = stageOf(frame);
      if (st) st.scrollTop += frame.getBoundingClientRect().top - st.getBoundingClientRect().top - 4;   // the sheet bar stays in view
      var vr = vp.getBoundingClientRect(), inset = parseFloat(getComputedStyle(frame).getPropertyValue('--hmi-fit-inset')) || 0;
      var bottom = Math.min(innerHeight, st ? st.getBoundingClientRect().bottom : innerHeight) - inset;
      var availH = Math.max(120, bottom - vr.top - 4), availW = vp.clientWidth || vr.width;
      svg.style.width = Math.floor(Math.min(availW, availH * B.w / B.h)) + 'px';
      view = { x: B.x, y: B.y, w: B.w, h: B.h, z: 1 }; apply(); commit();
    }
    function toSheet(ev) {
      var r = svg.getBoundingClientRect();
      return { x: view.x + (ev.clientX - r.left) / r.width * view.w, y: view.y + (ev.clientY - r.top) / r.height * view.h };
    }
    frame.querySelector('.hmi-bar').addEventListener('click', function (ev) {
      var sb = ev.target.closest('[data-shade-btn]'); if (sb) { setShadeMode(sb.getAttribute('aria-pressed') === 'true' ? 'flat' : 'deep'); return; }
      var b = ev.target.closest('[data-z]'); if (!b) return;
      var z = b.getAttribute('data-z');
      if (z === 'all') { fitAll(); return; }
      if (z === 'fit') fit(); else { if (frame.classList.contains('is-fit-all')) setAll(false); zoomAt(z === 'in' ? 1.5 : 1 / 1.5); }
      commit();   // a button is one discrete step, not a gesture: its viewBox holds at once (conv B5 reads it right after the click)
    });
    svg.addEventListener('wheel', function (ev) {
      if (!ev.ctrlKey && view.z === 1 && !ev.altKey) return;      // a plain wheel scrolls the page at 1×
      ev.preventDefault();
      var p = toSheet(ev); zoomAt(ev.deltaY < 0 ? 1.2 : 1 / 1.2, p.x, p.y);
    }, { passive: false });
    var drag = null;
    svg.addEventListener('pointerdown', function (ev) {
      if (view.z <= 1.001 || ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, vx: view.x, vy: view.y, moved: false };
    });
    function onPanMove(ev) {
      if (!drag) return;
      var r = svg.getBoundingClientRect(), dx = (ev.clientX - drag.x) / r.width * view.w, dy = (ev.clientY - drag.y) / r.height * view.h;
      if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 4) { drag.moved = true; frame.classList.add('is-panning'); }
      view.x = Math.max(B.x, Math.min(B.x + B.w - view.w, drag.vx - dx)); view.y = Math.max(B.y, Math.min(B.y + B.h - view.h, drag.vy - dy)); apply();
    }
    function onPanEnd() { if (drag) { frame.classList.remove('is-panning'); setTimeout(function () { drag = null; }, 0); } }
    /* On window so a pan survives the pointer leaving the sheet; destroy() removes both (a closed modal kept its
       whole drawing alive through them, v3.63.3). */
    root.addEventListener('pointermove', onPanMove);
    root.addEventListener('pointerup', onPanEnd);

    /* ── tooltip + open ───────────────────────────────────────────────────────────────────── */
    function nodeOf(el) { var g = el && el.closest && el.closest('.hmi-node'); return g ? nodes[g.getAttribute('data-node')] : null; }
    function tipHtml(n) {
      var d = opts.read ? opts.read(n) || {} : {}, meta = L.META[n.sym] || {}, rows = '';
      (d.rows || []).forEach(function (r) { rows += '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; });
      return '<div class="k">' + esc(n.tag || n.id) + '</div><div>' + esc(n.label || meta.label || n.sym) + '</div>' +
        '<div class="s">' + esc(meta.label || '') + (L.STANDARD && L.STANDARD[n.sym] ? ' · ' + esc(L.STANDARD[n.sym]) : '') + '</div>' +
        (d.state ? '<div class="s">State: ' + esc(d.state) + '</div>' : '') +
        (opts.explain && opts.explain(n) ? '<div class="s">' + esc(opts.explain(n)) + '</div>' : '') +
        (rows ? '<table>' + rows + '</table>' : '') + (n.cls && opts.open ? '<div class="hint">Click for the equipment schematic</div>' : '');
    }
    var tipTimer = null;
    svg.addEventListener('pointerover', function (ev) {
      var n = nodeOf(ev.target); if (!n) return;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(function () { if (svg.isConnected) showTip(tipHtml(n), ev.clientX, ev.clientY); }, 250);
    });
    svg.addEventListener('pointerout', function (ev) { if (nodeOf(ev.target)) { clearTimeout(tipTimer); hideTip(); loopMark(null); } });
    /* PRD-SETPOINT-SIM P4: pointing at any member of a control loop (PV instrument, controller, driven unit, its signal
       lines; data-loop = the registry setpoint id) marks the whole loop, PV -> controller -> MV */
    function loopMark(id) {
      svg.querySelectorAll('.is-loop').forEach(function (e) { e.classList.remove('is-loop'); });
      if (id) svg.querySelectorAll('[data-loop="' + String(id).replace(/"/g, '') + '"]').forEach(function (e) { e.classList.add('is-loop'); });
    }
    svg.addEventListener('pointerover', function (ev) { var n = nodeOf(ev.target); loopMark(n && n.loop ? n.loop : null); });
    svg.addEventListener('focusin', function (ev) {
      var n = nodeOf(ev.target); loopMark(n && n.loop ? n.loop : null); if (!n) return;
      var r = ev.target.getBoundingClientRect(); showTip(tipHtml(n), r.right, r.top);
    });
    svg.addEventListener('focusout', function () { hideTip(); loopMark(null); });
    function openNode(n, el) {
      if (!n || !opts.open) return;
      hideTip();
      svg.querySelectorAll('.hmi-node.is-selected').forEach(function (g) { g.classList.remove('is-selected'); });
      if (el) el.classList.add('is-selected');
      opts.open(n, api, el);
    }
    svg.addEventListener('click', function (ev) {
      if (drag && drag.moved) return;
      var g = ev.target.closest && ev.target.closest('.hmi-node'); if (g) openNode(nodes[g.getAttribute('data-node')], g);
    });
    svg.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var g = ev.target.closest && ev.target.closest('.hmi-node'); if (!g) return;
      ev.preventDefault(); openNode(nodes[g.getAttribute('data-node')], g);
    });

    /* ── live values + states ─────────────────────────────────────────────────────────────── */
    /* element lookups cached once (a repaint of ~600 nodes did ~600 attribute-selector scans); attributes written only
       when they change, so an unchanged repaint triggers no style recalculation */
    var elCache = null;
    function els() {
      if (elCache) return elCache;
      elCache = { node: {}, val: {}, edge: {}, arrows: {} };
      svg.querySelectorAll('.hmi-node[data-node]').forEach(function (g) { elCache.node[g.getAttribute('data-node')] = g; });
      svg.querySelectorAll('[data-val]').forEach(function (t) { elCache.val[t.getAttribute('data-val')] = t; });
      svg.querySelectorAll('[data-edge], [data-edge-flow]').forEach(function (p) { var k = p.getAttribute('data-edge') || p.getAttribute('data-edge-flow'); (elCache.edge[k] = elCache.edge[k] || []).push(p); });
      svg.querySelectorAll('[data-edge-arrows]').forEach(function (a) { elCache.arrows[a.getAttribute('data-edge-arrows')] = a; });
      return elCache;
    }
    function setA(el, k, v) { if (v == null || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); } else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v); }
    function update() {
      if (!opts.read) return;
      var E = els(), PS = root.RZPointStatus, unbound = false;
      sheet.nodes.forEach(function (n) {
        var d = opts.read(n) || {}, g = E.node[n.id];
        if (!g || g.__d === d) return;   // the same reading object as the last repaint: nothing on this node can have changed
        g.__d = d;
        var sym = g.__sym || (g.__sym = g.querySelector('[data-sym]'));
        if (d.state) { setA(g, 'data-state', d.state); if (sym) setA(sym, 'data-state', d.state); }
        if (n.sym === 'protectionRelay') {
          var rl = g.__rl || (g.__rl = g.querySelector('.hmi-relay [data-lamp]'));
          if (rl) setA(rl, 'data-lamp-state', RELAY_LAMP[d.state] || 'off');
        }
        if (isBrk(n)) {
          var gl = g.__gl || (g.__gl = g.querySelector('[data-brk-glyph]')), lp = g.__lp || (g.__lp = g.querySelector('[data-lamp]'));
          var bs = BRK_GLYPH[d.state] || (d.state ? 'na' : 'na');
          if (gl) setA(gl, 'data-brk', bs);
          if (lp) setA(lp, 'data-lamp-state', BRK_LAMP[bs] || 'off');
          var tg = g.__tg || (g.__tg = svg.querySelector('[data-brk-tag-of="' + n.id + '"]'));
          if (tg && !tg.hasAttribute('data-val')) {   // a live reading line is written by the values pass below
            var vv = d.values && Object.keys(d.values).map(function (k) { return d.values[k] && d.values[k].text; }).filter(function (t) { return t && /\d/.test(t); });
            var tt = vv && vv.length ? vv.slice(0, 2).join(' · ') : (n.rating && tg.hasAttribute('data-rating-of') ? String(n.rating) : brkRating(n));
            if (tg.textContent !== tt) tg.textContent = tt;
          }
        }
        setA(g, 'data-quality', d.quality || null);
        setA(g, 'data-alarm', d.alarm || null);
        /* alarm without colour (owner brief O5): a priority badge — diamond with the ISA priority digit — top-right of the
           symbol; hollow once acknowledged; it stays while the source is active */
        var bd = g.__bd && g.__bd.parentNode === g ? g.__bd : null;
        if (d.alarm) {
          if (!bd) {
            var sz = n.box ? Math.max(n.box[0], n.box[1]) : (n.size || 32), bx = n.box ? n.x + n.box[0] / 2 : n.x + sz / 2, by = n.box ? n.y - n.box[1] / 2 : n.y - sz / 2;
            bd = document.createElementNS(NS, 'g'); bd.setAttribute('class', 'hmi-alarm-badge'); bd.setAttribute('transform', 'translate(' + r1(bx) + ' ' + r1(by) + ')');
            bd.innerHTML = '<path d="M0 -8 L8 0 L0 8 L-8 0 Z"/><text x="0" y="3.2" text-anchor="middle"></text>';
            g.appendChild(bd); g.__bd = bd;
          }
          bd.setAttribute('data-prio', d.alarm); bd.setAttribute('data-ack', d.ack ? '1' : '0'); bd.querySelector('text').textContent = d.alarm;
        } else if (bd) { bd.remove(); g.__bd = null; }
        (n.values || []).forEach(function (v) {
          var t = E.val[n.id + ':' + v.k], dv = d.values && d.values[v.k];
          if (!t) return;
          var tx = dv ? dv.text : '—', pid = t.getAttribute('data-pt-id');
          if (!pid) { if (t.textContent !== tx) t.textContent = tx; }
          else if (t.__tx !== tx) {
            /* a point keeps its glyph tspan: only the text node is rewritten, and the state only when the text changed */
            t.__tx = tx;
            var tn = t.firstChild; if (tn && tn.nodeType === 3) tn.nodeValue = tx; else t.insertBefore(doc.createTextNode(tx), t.firstChild);
            if (PS) {
              if (t.hasAttribute('data-point')) PS.apply(t, pid);
              else if (/\d/.test(tx)) { t.setAttribute('data-point', pid); unbound = true; }
            }
          }
          setA(t, 'data-alarm', dv && dv.alarm ? dv.alarm : null);
        });
      });
      /* E16: key state — filled where its device is closed (the key is trapped there), hollow where it is free */
      (sheet.keys || []).forEach(function (g) {
        var shut = function (m) { var q = E.node[m]; return !!q && /^(closed|running|energized)$/.test(q.getAttribute('data-state') || ''); };
        var held = g.members.filter(shut).map(function (m) { return nodes[m] ? nodes[m].tag || m : m; });
        g.members.forEach(function (m) {
          var k = E.node[m] && E.node[m].querySelector('.hmi-key[data-key="' + g.id + '"]'); if (!k) return;
          setA(k, 'data-key-state', shut(m) ? 'held' : 'free');
          var t = k.querySelector('title'), txt = g.id + ' — ' + (held.length ? 'trapped in ' + held.join(', ') : 'free') + ' · ' + g.rule;
          if (t && t.textContent !== txt) t.textContent = txt;
        });
      });
      if (unbound) PS.bindAll(svg);   /* registers the new points with RZTrend, makes them buttons, applies their state */
      graph.forEach(function (e) {
        if (!e.flowOf && !opts.flow) return;
        var f = opts.flow ? opts.flow(e, graph) : null;
        if (!f) return;
        (E.edge[e.id] || []).forEach(function (p) { setA(p, 'data-flow', f); });
        var ar = E.arrows[e.id], disp = f === 'running' ? '' : 'none'; if (ar && ar.style.display !== disp) ar.style.display = disp;
      });
    }
    /* the key-link lanes are scored while every reading still reads "—", and a page may write its readings itself: whenever
       the readings grow longer than ever before (first values, a wider number), score the lanes again, once per frame; a
       steady sheet stops re-scoring after the first ticks */
    var keysOnChars = 0, keysOnQueued = false, keysMo = null;
    if (svg.querySelector('path.hmi-key-link') && typeof MutationObserver === 'function') {
      keysMo = new MutationObserver(function () {
        if (keysOnQueued) return; keysOnQueued = true;
        (root.requestAnimationFrame || setTimeout)(function () {
          keysOnQueued = false; if (!svg.isConnected || !svg.clientWidth) return;
          var chars = 0; svg.querySelectorAll('[data-val]').forEach(function (t) { chars += t.textContent.length; });
          if (chars > keysOnChars) { keysOnChars = chars; relinkKeys(); }
        });
      }).observe(svg, { characterData: true, childList: true, subtree: true });
    }

    /* ── trace: follow the edges from a node, in flow direction (down) or against it (up) ─── */
    function trace(id, dir) {
      clearTrace();
      var seen = {}, edges = {}, q = [id];
      seen[id] = 1;
      while (q.length) {
        var cur = q.shift();
        graph.forEach(function (e) {
          var nxt = null;
          if ((dir === 'down' || dir === 'both') && e.a === cur) nxt = e.b;
          if ((dir === 'up' || dir === 'both') && e.b === cur) nxt = e.a;
          if (nxt === null) return;
          edges[e.id] = 1;
          if (nxt && !seen[nxt]) { seen[nxt] = 1; q.push(nxt); }
        });
      }
      Object.keys(edges).forEach(function (eid) { svg.querySelectorAll('[data-edge="' + eid + '"]').forEach(function (p) { p.classList.add('is-traced'); }); });
      Object.keys(seen).forEach(function (nid) { var g = svg.querySelector('.hmi-node[data-node="' + nid + '"]'); if (g) g.classList.add('is-traced'); });
      return { nodes: Object.keys(seen), edges: Object.keys(edges) };
    }
    function clearTrace() { svg.querySelectorAll('.is-traced').forEach(function (e) { e.classList.remove('is-traced'); }); }
    function focusNode(id) {
      var n = nodes[id]; if (!n) return;
      if (view.z < 2) zoomAt(2.5 / view.z, n.x, n.y);
      var w = view.w, h = view.h;
      view.x = Math.max(B.x, Math.min(B.x + B.w - w, n.x - w / 2)); view.y = Math.max(B.y, Math.min(B.y + B.h - h, n.y - h / 2)); apply(); commit();
      // on a narrow frame the sheet scrolls inside its viewport: bring the item's column into view there too
      var vp = svg.parentElement, px = svg.clientWidth;
      if (vp && px && vp.scrollWidth > vp.clientWidth + 1) vp.scrollLeft = Math.max(0, (n.x - view.x) / view.w * px - vp.clientWidth / 2);
    }

    /* bring an item to the middle of the frame without zooming: on a phone a sheet is wider than its viewport and
       opens at its left edge, so the item that was opened could sit half outside it (v3.65.3) */
    function centerNode(id) {
      var n = nodes[id], vp = svg.parentElement; if (!n || !vp) return;
      var px = svg.clientWidth, py = svg.clientHeight;
      if (px && vp.scrollWidth > vp.clientWidth + 1) vp.scrollLeft = Math.max(0, (n.x - view.x) / view.w * px - vp.clientWidth / 2);
      if (py && vp.scrollHeight > vp.clientHeight + 1) vp.scrollTop = Math.max(0, (n.y - view.y) / view.h * py - vp.clientHeight / 2);
    }

    var fsel = frame.querySelector('[data-find]');
    if (fsel) fsel.addEventListener('change', function () {
      var id = fsel.value; if (!id) return;
      svg.querySelectorAll('.hmi-node[data-selected]').forEach(function (g) { g.removeAttribute('data-selected'); });
      focusNode(id);
      var g = svg.querySelector('.hmi-node[data-node="' + id.replace(/"/g, '') + '"]');
      if (g) { g.setAttribute('data-selected', ''); g.focus({ preventScroll: true }); }
    });
    /* a breaker's glyph + lamp sit left of the symbol; where that covers a drawn word (a zone title, its own tag) they
       move right, then above / below (either side), to the first place that covers none, else the one covering fewest */
    function settleBrk() {
      /* each word 1 unit wider either side: a glyph flush against a tag's last letter (CB-TIE) touched it (v3.117.4) */
      var words = [].slice.call(svg.querySelectorAll('text')).filter(function (t) { return !t.closest('.hmi-key'); }).map(function (t) { try { return t.getBBox(); } catch (x) { return null; } })
        .filter(function (r) { return r && r.width; }).map(function (r) { return { x: r.x - 1, y: r.y, width: r.width + 2, height: r.height }; });
      /* straight conductors and signal runs count as well (a lamp parked on the 51 relay link on DC AI's incomers) */
      [].slice.call(svg.querySelectorAll('path.hmi-edge:not(.hmi-flow)')).forEach(function (p) {
        var r; try { r = p.getBBox(); } catch (x) { return; }
        if (r && (r.width < 2 || r.height < 2)) words.push({ x: r.x - 1, y: r.y - 1, width: r.width + 2, height: r.height + 2 });
      });
      /* zone and box borders count as four thin strips (a K3 number sat on the MV switchboard border) */
      [].slice.call(svg.querySelectorAll('rect.hmi-zone, rect.hmi-box')).forEach(function (z) {
        var r; try { r = z.getBBox(); } catch (x) { return; } if (!r || !r.width) return;
        words.push({ x: r.x - 1, y: r.y - 1, width: r.width + 2, height: 2 }, { x: r.x - 1, y: r.y + r.height - 1, width: r.width + 2, height: 2 },
          { x: r.x - 1, y: r.y - 1, width: 2, height: r.height + 2 }, { x: r.x + r.width - 1, y: r.y - 1, width: 2, height: r.height + 2 });
      });
      /* a key glyph also keeps off breaker glyphs and lamps (they settle first, so their final place is known) */
      var marks = [];
      var hit = function (r, extra) { var n = 0; (extra ? words.concat(marks) : words).forEach(function (w) { if (r.x < w.x + w.width && w.x < r.x + r.width && r.y < w.y + w.height && w.y < r.y + r.height) n++; }); return n; };
      [].slice.call(svg.querySelectorAll('g.hmi-brk[data-brk-flip], g.hmi-relay[data-alt]')).concat([].slice.call(svg.querySelectorAll('g.hmi-key[data-alt]'))).forEach(function (g) {
        g.removeAttribute('transform');
        var isKey = g.classList.contains('hmi-key');
        if (isKey && !marks.length) {
          svg.querySelectorAll('g.hmi-brk, g.hmi-relay').forEach(function (b) { try { var q = b.getBBox(), t = b.transform && b.transform.baseVal.consolidate(); marks.push({ x: q.x + (t ? t.matrix.e : 0), y: q.y + (t ? t.matrix.f : 0), width: q.width, height: q.height }); } catch (x) { /* not laid out */ } });
          /* v3.117.4: and off every drawn symbol (a disconnector's blade and contacts): the DS1 / DS2 keys of E-S-101 sat on
             both switches and on each other. Symbol boxes are read on screen and brought back to sheet units. */
          var inv = svg.getScreenCTM() && svg.getScreenCTM().inverse();
          if (inv) svg.querySelectorAll('.hmi-node > g:not(.hmi-key):not(.hmi-brk):not(.hmi-relay):not(.hmi-stack)').forEach(function (b) {
            var q = b.getBoundingClientRect(); if (!q.width && !q.height) return;
            var a = new DOMPoint(q.left, q.top).matrixTransform(inv), z = new DOMPoint(q.right, q.bottom).matrixTransform(inv);
            marks.push({ x: Math.min(a.x, z.x), y: Math.min(a.y, z.y), width: Math.abs(z.x - a.x), height: Math.abs(z.y - a.y) });
          });
        }
        var r = g.getBBox(), dx = +g.getAttribute('data-brk-flip'), here = hit(r, isKey);
        if (!here || !r.width) { if (isKey && r.width) marks.push(r); return; }
        var best = [0, 0, here], alt = g.hasAttribute('data-alt') ? JSON.parse(g.getAttribute('data-alt')) : [[dx, 0], [0, -18], [dx, -18], [0, 18], [dx, 18]];
        alt.some(function (d) {
          var n = hit({ x: r.x + d[0], y: r.y + d[1], width: r.width, height: r.height }, isKey);
          if (n < best[2]) best = [d[0], d[1], n];
          return n === 0;
        });
        if (best[0] || best[1]) g.setAttribute('transform', 'translate(' + best[0] + ' ' + best[1] + ')');
        if (isKey) marks.push({ x: r.x + best[0], y: r.y + best[1], width: r.width, height: r.height });   /* the next key keeps off this one */
      });
    }
    /* E16: the dashed key link runs from glyph to glyph after they settle: a trunk along the longer side, spurs to each */
    function relinkKeys() {
      var links = svg.querySelectorAll('path.hmi-key-link[data-members]'); if (!links.length) return;
      /* words on screen (em boxes inset 1 px, title block excluded): a lane that samples into one crosses it */
      var words = [].slice.call(svg.querySelectorAll('text')).filter(function (t) { return t.textContent.trim() && !t.closest('[data-role="titleblock"]'); })
        .map(function (t) { var r = t.getBoundingClientRect(); return { l: r.left + 1, t: r.top + 1, r: r.right - 1, b: r.bottom - 1 }; })
        .filter(function (r) { return r.r > r.l && r.b > r.t; });
      /* straight conductors (screen boxes, 1.5 px either side): a spur crossing one costs a little, a trunk laid along it a lot */
      var wires = [].slice.call(svg.querySelectorAll('path.hmi-edge:not(.hmi-flow)')).map(function (e) { var r = e.getBoundingClientRect(); return r; })
        .filter(function (r) { return (r.width || r.height) && (r.width < 3 || r.height < 3); })
        .map(function (r) { return { l: r.left - 1.5, t: r.top - 1.5, r: r.right + 1.5, b: r.bottom + 1.5 }; });
      var crossings = function (p) {
        var m = p.getScreenCTM(), L = 0; if (!m) return 0; try { L = p.getTotalLength(); } catch (x) { return 0; }
        var pts = [], hit = 0;
        for (var s = 0; s <= L; s += 1) { var q = p.getPointAtLength(s); pts.push([m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f]); }
        var xs = pts.map(function (v) { return v[0]; }), ys = pts.map(function (v) { return v[1]; });
        var bl = Math.min.apply(null, xs), br = Math.max.apply(null, xs), bt = Math.min.apply(null, ys), bm = Math.max.apply(null, ys);
        var near = words.filter(function (w) { return w.r > bl && w.l < br && w.b > bt && w.t < bm; });
        near.forEach(function (w) { if (pts.some(function (v) { return v[0] > w.l && v[0] < w.r && v[1] > w.t && v[1] < w.b; })) hit += 1000; });
        wires.forEach(function (w) { if (w.r > bl && w.l < br && w.b > bt && w.t < bm) pts.forEach(function (v) { if (v[0] > w.l && v[0] < w.r && v[1] > w.t && v[1] < w.b) hit++; }); });
        return hit;
      };
      links.forEach(function (p) {
        var id = p.getAttribute('data-key-link'), c = p.getAttribute('data-members').split(' ').map(function (m) {
          var k = svg.querySelector('.hmi-node[data-node="' + m + '"] .hmi-key[data-key="' + id + '"] circle'); if (!k) return null;
          var r = k.getBBox(), g = k.closest('.hmi-key'), t = g.transform && g.transform.baseVal.consolidate(), q = k.parentNode.transform.baseVal.consolidate();
          return [r.x + r.width / 2 + (t ? t.matrix.e : 0) + (q ? q.matrix.e : 0), r.y + r.height / 2 + (t ? t.matrix.f : 0) + (q ? q.matrix.f : 0)];
        }).filter(Boolean);
        if (c.length < 2) return;
        var xs = c.map(function (v) { return v[0]; }), ys = c.map(function (v) { return v[1]; });
        var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        /* v3.117.4: the trunk took the first lane outside the glyphs (x0 - 9) whatever lay there; on E-S-101 the K1/K2 trunks
           ran through DSL, CB and CT tags and the CB reading, and no lane outside the glyphs was free of words. Now every lane
           3 units apart within 130 of that first lane is scored (a word crossed = 1000, a conductor sample = 1) and the
           cheapest wins, the nearest on a tie: a trunk between the glyphs crosses the conductor once instead of a word. */
        var horiz = x1 - x0 >= y1 - y0, q0 = horiz ? y0 - 7 : x0 - 9, lanes = [q0];
        for (var st = 3; st <= 130; st += 3) lanes.push(q0 + st, q0 - st);
        var path = function (q) {
          return horiz ? 'M' + r1(x0) + ' ' + r1(q) + ' H' + r1(x1) + c.map(function (v) { return ' M' + r1(v[0]) + ' ' + r1(q) + ' V' + r1(v[1] + (q < v[1] ? -2.4 : 2.4)); }).join('')
            /* each spur runs 6 units above its glyph and drops onto the bow: a straight spur to the farther of two keys on one
               row passed through the nearer key's number */
            : 'M' + r1(q) + ' ' + r1(y0 - 6) + ' V' + r1(y1 - 6) + c.map(function (v) { return ' M' + r1(q) + ' ' + r1(v[1] - 6) + ' H' + r1(v[0] - 4) + ' V' + r1(v[1] - 2.4); }).join('');
        };
        var best = [lanes[0], Infinity];
        lanes.forEach(function (q) { if (c.some(function (v) { return horiz ? Math.abs(q - v[1]) < 5 : Math.abs(q - v[0]) < 7; })) return;   /* never through a glyph row */
          p.setAttribute('d', path(q)); var n = crossings(p); if (n < best[1]) best = [q, n]; });
        p.setAttribute('d', path(best[0]));
      });
    }
    /* PRD-ELECTRICAL-BMS E7 (phone): on a narrow screen (css/rz-hmi.css, max-width 600 px) the sheet's floor width is the one
       at which its smallest shown label renders at PHONE_LABEL_PX; the frame pans it. Measured from the sheet's own text, so
       no page types a scale. "Whole" still lifts every floor for the overview. */
    var PHONE_LABEL_PX = 11;
    function phoneFloor() {
      /* only where css/rz-hmi.css reads it (max-width 600 px): a desktop sheet skips the per-label style reads */
      if (!(root.matchMedia && root.matchMedia('(max-width: 600px)').matches)) return;
      var min = Infinity, ts = svg.querySelectorAll('text');
      for (var i = 0; i < ts.length; i++) {
        if (!ts[i].textContent.trim()) continue;
        var cs = getComputedStyle(ts[i]); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        /* a bubble's letters fitted into their circle count at the page's own size: the fit must not widen the phone floor */
        var fs = parseFloat(ts[i].getAttribute('data-fs-css') || cs.fontSize); if (fs > 0 && fs < min) min = fs;
      }
      if (min === Infinity) return;
      frame.querySelector('.hmi-vp').style.setProperty('--hmi-phone-w', Math.ceil(B.w * PHONE_LABEL_PX / min) + 1 + 'px');
    }
    /* ISA-5.1 letters stay inside their bubble (v3.117.4): a page may raise [data-role="inst"] to 11-12 px for reading, but a
       22-unit field bubble (r 6.4) cannot hold "TT" at 12 px, and a 44-unit panel bubble cannot hold "PDIC" above its line:
       the letters spilled over the circle (test-conv-sheet-ink-clear K2). Each bubble's letters keep the page's size when
       they fit, else shrink to the largest size whose ink corners clear the circle's inner edge; field letters are centred
       on the circle, panel letters sit above the control-room line. Measured on the glyph advances and canvas ink ascent. */
    var inkCtx = null;
    function fitInst() {
      if (!inkCtx) { try { inkCtx = doc.createElement('canvas').getContext('2d'); } catch (x) { return; } if (!inkCtx) return; }
      svg.querySelectorAll('.hmi-node[data-sym="instField"] > text[data-role="inst"], .hmi-node[data-sym="instPanel"] > text[data-role="inst"]').forEach(function (t) {
        var n = nodes[t.parentNode.getAttribute('data-node')]; if (!n || !t.textContent) return;
        t.style.removeProperty('font-size');
        var cs = getComputedStyle(t), f = parseFloat(cs.fontSize); if (!(f > 0)) return;
        inkCtx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        var w = 0; try { w = t.getComputedTextLength(); } catch (x) { return; }
        var asc = inkCtx.measureText(t.textContent).actualBoundingBoxAscent; if (!(w > 0) || !(asc > 0)) return;
        var sz = n.size || 32, cy = n.y - sz * 4 / 48, R = 14 * sz / 48 - sz / 48 - 0.6, s = 1, base;
        if (n.sym === 'instPanel') {   /* ink box from the baseline (g above the line) up by asc: solve the far corner on R */
          var g = sz / 48 + 1, A = w * w / 4 + asc * asc;
          s = (-g * asc + Math.sqrt(g * g * asc * asc - A * (g * g - R * R))) / A;
          base = function (k) { return cy - g; };
        } else {
          s = R / Math.sqrt(w * w / 4 + asc * asc / 4);
          base = function (k) { return cy + asc * k / 2; };
        }
        if (!(s > 0)) return;
        /* never below the 8.5 px sheet base: a bubble too small for its letters is drawn larger (test-conv-sheet-ink-clear
           K4), never filled with letters no one can read (test-conv-geometry G5, test-dh-operator O9) */
        var k = Math.max(Math.min(1, s), Math.min(1, 8.5 / f));
        t.removeAttribute('data-fs-css');
        if (k < 1) { t.style.setProperty('font-size', (Math.floor(f * k * 10) / 10) + 'px'); t.setAttribute('data-fs-css', f); }
        t.setAttribute('y', r1(base(Math.floor(f * k * 10) / 10 / f)));
      });
    }
    function settle() {
      if (!svg.clientWidth) return false;
      fitInst(); settleBrk(); relinkKeys();
      if (sheet.crop === true && measureCrop() && view.z <= 1.001 && !frame.classList.contains('is-fit-all')) fit();
      phoneFloor();
      return true;
    }
    /* settle once the sheet has a layout (a sheet mounted in a hidden tab settles on its first non-zero size), and
       again once the web fonts are in, since they widen the labels after first paint */
    var cropRo = null;
    if (!settle() && typeof ResizeObserver === 'function') {
      cropRo = new ResizeObserver(function () { if (settle()) cropRo.disconnect(); });
      cropRo.observe(svg);
    }
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { if (!svg.isConnected) return; cropped = false; settle(); });
    /* a window narrowed to a phone after the first settle measures its phone floor then */
    var phoneMq = root.matchMedia ? root.matchMedia('(max-width: 600px)') : null;
    if (phoneMq) { var onPhone = function () { if (svg.isConnected && phoneMq.matches) phoneFloor(); }; if (phoneMq.addEventListener) phoneMq.addEventListener('change', onPhone); else if (phoneMq.addListener) phoneMq.addListener(onPhone); }
    /* repaint every bus voltage from the state its conductors were painted with: a bus with no running conductor is dead.
       Called by the cockpit after it applies the state grammar (DC AI hmi-v2 vfxApply, EPMS). Before any state is
       painted the design value stays. */
    function volts() {
      var V = root.RZElecVoltage; if (!V) return;
      svg.querySelectorAll('text[data-volt]').forEach(function (t) {
        var at = t.getAttribute('data-volt-at'), es = at ? [].slice.call(svg.querySelectorAll('path.hmi-edge[data-ends]:not(.hmi-flow)')).filter(function (p) { return p.getAttribute('data-ends').split('|').indexOf(at) >= 0; }) : [];
        var painted = es.filter(function (p) { return p.hasAttribute('data-vstate'); });
        var o = JSON.parse(t.getAttribute('data-volt'));
        if (painted.length) o.live = painted.some(function (p) { return p.getAttribute('data-vstate') === 'running'; });
        var r = V.underLoad(o), txt = t.getAttribute('data-volt-pre') + V.label(r);
        setA(t, 'data-volt-state', r.state);
        if (t.textContent !== txt) t.textContent = txt;
      });
    }
    var api = { sheet: sheet, svg: svg, frame: frame, update: update, volts: volts, trace: trace, clearTrace: clearTrace, fit: fit, fitAll: fitAll, zoom: zoomAt, focus: focusNode,
      view: function () { return { x: view.x, y: view.y, w: view.w, h: view.h, z: view.z }; },
      node: function (id) { return nodes[id]; }, graph: graph, center: centerNode, destroy: function () {
        root.removeEventListener('pointermove', onPanMove); root.removeEventListener('pointerup', onPanEnd);
        /* PRD-CONV-SHEET-DESTROY (C-A10): the observers and the media-query listener held the whole drawing alive after
           its host was emptied, one per mount (12 detached sheets after 12 hall switches). Let go of all of them. */
        if (panRo) panRo.disconnect(); if (cropRo) cropRo.disconnect(); if (keysMo) keysMo.disconnect();
        if (panQueued) cancelAnimationFrame(panQueued); panQueued = 0;
        if (phoneMq && onPhone) { if (phoneMq.removeEventListener) phoneMq.removeEventListener('change', onPhone); else if (phoneMq.removeListener) phoneMq.removeListener(onPhone); }
        clearTimeout(tipTimer); clearTimeout(movingT); host.innerHTML = ''; hideTip();
      } };
    apply();
    update();
    return api;
  }

  /* a drawn item that is a rectangle in the drawing (rack slot, board, tray) rather than a symbol */
  function boxNode(n) {
    var w = n.box[0], h = n.box[1], x = n.x - w / 2, y = n.y - h / 2, label = (n.tag ? n.tag + ' — ' : '') + (n.label || '');
    var marks = (n.marks || []).map(function (m) {
      return '<rect class="hmi-slot" x="' + r1(x + m[0]) + '" y="' + r1(y + m[1]) + '" width="' + m[2] + '" height="' + m[3] + '"/>';
    }).join('');
    return '<g class="hmi-node" data-box="1" data-node="' + esc(n.id) + '" data-sym="' + esc(n.boxSym || 'box') + '"' +
      (n.cls ? ' data-rz-equipment="' + esc(n.cls) + ':' + esc(n.eqId || n.id) + '"' : '') +
      ' tabindex="0" role="button" aria-label="' + esc(label) + '"' + (n.lod ? ' data-lod="' + n.lod + '"' : '') + '>' +
      '<title>' + esc(label) + '</title><g data-sym="' + esc(n.boxSym || 'box') + '"><rect class="b" x="' + r1(x) + '" y="' + r1(y) + '" width="' + w + '" height="' + h +
      '" fill="none" stroke="currentColor" stroke-width="1"/>' + marks + '</g>' +
      (n.text ? '<text data-role="' + (n.textRole || 'label') + '" x="' + r1(x + 4) + '" y="' + r1(n.textAt === 'top' ? y + 12 : y + h / 2 + 3.2) + '">' + esc(n.text) + '</text>' : '') +
      '</g>' + boxLines(n, x, y);
  }
  /* a room-sized box (a fire zone on DH-F-104) carries its name and live values inside, top-left under its text, 12 px
     apart like a symbol's tag / name / rating stack; outside the node group so they are text, not the hit target */
  function boxLines(n, x, y) {
    var out = '', ly = y + 12 + (n.text ? 12 : 0), vs = n.values || [];
    var flat = n.name && vs.length === 1 && ly + 12 + 4 > y + n.box[1];   // a shallow box: the value goes right-aligned on the name's line
    if (n.name) { out += '<text data-role="name" data-name-of="' + esc(n.id) + '" x="' + r1(x + 4) + '" y="' + r1(ly) + '">' + esc(n.name) + '</text>'; if (!flat) ly += 12; }
    vs.forEach(function (v) {
      out += '<text data-role="value" data-lod="' + (v.lod || 1) + '" data-val="' + esc(n.id) + ':' + esc(v.k) + '" x="' + r1(flat ? x + n.box[0] - 4 : x + 4) + '" y="' + r1(ly) + '"' + (flat ? ' text-anchor="end"' : '') + '>—</text>'; ly += 12;
    });
    return out;
  }

  /* PRD-DCAI-HALL-DEPTH Amendment 20 — words off the lines (sheet.dodge).
     The faces of css/rz-hmi.css per text role: [size, face, tracking em, upper case]. A box is measured with the RZ
     diagram metrics (per-character budget, loose by design): `full` holds the whole line (descenders included) for
     word-on-word and word-on-symbol tests, `ink` the cap height over the baseline for the line test — a rule that runs
     under the baseline, in the descender gap, does not cross a letter. */
  var DODGE_FACE = { tag: [10, 'mono', 0, false], name: [9, 'sans', 0.04, true], value: [9.5, 'mono', 0, false], label: [9.5, 'sans', 0, false] };
  function dodgeBox(text, role, x, y, anchor) {
    var f = DODGE_FACE[role] || DODGE_FACE.label, t = f[3] ? String(text).toUpperCase() : String(text);
    var w = root.RZDiagramMetrics.textWidth(t, f[0], f[1], { tracking: f[2] }) * (f[1] === 'sans' ? 1.1 : 1) + 2;   // Plex caps run wider than the mixed-case average
    var x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    return { full: { x: x0, y: y - f[0] * 0.98, w: w, h: f[0] * 1.25 }, ink: { x: x0 + 1, y: y - f[0] * 0.72, w: w - 2, h: f[0] * 0.74 } };
  }
  function dodgeSegHit(sg, b) {
    var a = sg[0], c = sg[1], x0 = Math.min(a.x, c.x), x1 = Math.max(a.x, c.x), y0 = Math.min(a.y, c.y), y1 = Math.max(a.y, c.y), p = sg[2] || 1.5;
    if (x1 - x0 < 0.5) return a.x > b.x - p && a.x < b.x + b.w + p && y1 > b.y && y0 < b.y + b.h;
    if (y1 - y0 < 0.5) return a.y > b.y - p && a.y < b.y + b.h + p && x1 > b.x && x0 < b.x + b.w;
    return false;   // the renderer draws orthogonal runs only
  }
  function dodgeOver(a, b) { return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5; }
  /* item: { node?|note?, x, y, anchor, lines: [{role, text, off, a}] } -> its boxes at (x, y, anchor, offs) */
  function dodgeBoxes(it, x, y, anchor, offs, split, lines) {
    if (split) return split.map(function (t, q) { return dodgeBox(t, it.lines[0].role, x, y + offs[q], anchor); });
    return (lines || it.lines).map(function (l, q) { return dodgeBox(l.text, l.role, x, y + offs[q], anchor); });
  }
  function dodgeAll(items, segs, nodes, fixed, W, H) {
    var bodies = nodes.filter(function (n) { return n.sym !== 'junction' && !n.box; }).map(function (n) {
      var sz = n.size || 32; return { x: n.x - sz / 2, y: n.y - sz / 2, w: sz, h: sz };
    });
    var at = items.map(function (it) { return { x: it.x, y: it.y, anchor: it.anchor, offs: it.lines.map(function (l) { return l.off; }), moved: '' }; });
    var boxesOf = function (k) { var p = at[k]; return dodgeBoxes(items[k], p.x, p.y, p.anchor, p.offs, p.split, p.lines); };
    var cur = items.map(function (it, k) { return boxesOf(k); });
    var crossed = function (bx) { return bx.some(function (b) { return segs.some(function (sg) { return dodgeSegHit(sg, b.ink); }); }); };
    var free = function (k, bx) {
      for (var q = 0; q < bx.length; q++) {
        var f = bx[q].full;
        if (f.x < 1 || f.y < 1 || f.x + f.w > W - 1 || f.y + f.h > H - 1) return false;
        if (segs.some(function (sg) { return dodgeSegHit(sg, bx[q].ink); })) return false;
        if (bodies.some(function (b) { return dodgeOver(f, b); })) return false;
        if (fixed.some(function (b) { return dodgeOver(f, b); })) return false;
        for (var m = 0; m < items.length; m++) if (m !== k && cur[m].some(function (o) { return dodgeOver(f, o.full); })) return false;
      }
      return true;
    };
    var NUDGE = [[0, 0], [0, 6], [0, -6], [6, 0], [-6, 0], [0, 12], [0, -12], [12, 0], [-12, 0], [20, 0], [-20, 0], [0, 20], [0, -20], [30, 0], [-30, 0]];
    var NOTE = []; [4, 8, 12, 16, 24, 32, 48, 64, 80].forEach(function (d) { NOTE.push([d, 0], [-d, 0]); });
    [6, -6, 12, -12].forEach(function (dy) { [0, 8, -8, 16, -16, 32, -32].forEach(function (dx) { NOTE.push([dx, dy]); }); });
    items.forEach(function (it, k) {
      if (!crossed(cur[k])) return;
      var cands = [];
      if (it.node) {
        /* beside its own symbol first (a vertical run leaves the symbol through the tag below it), then above, then the
           drawn place; each nudged a little before the next side is tried. The stack reads downward on every side. */
        var n = it.node, h = it.h;
        /* the stack as drawn, then (a tight drawing) with a several-word name set one word per line */
        var wordy = [];
        it.lines.forEach(function (l) { if (l.role === 'name' && / /.test(l.text)) l.text.split(' ').forEach(function (w) { wordy.push({ role: l.role, text: w, a: l.a }); }); else wordy.push(l); });
        [it.lines].concat(wordy.length > it.lines.length ? [wordy] : []).forEach(function (ls) {
        var offs = [], o = 0;
        ls.forEach(function () { offs.push(o); o += 12; });
        var span = offs[offs.length - 1];
        var sides = [['right', n.x + h + 5, n.y + 3 - Math.round(span / 2), 'start'], ['left', n.x - h - 5, n.y + 3 - Math.round(span / 2), 'end'],
          ['above', n.x, n.y - h - 5 - span, 'middle'], ['below', n.x, n.y + h + 10, 'middle'],
          ['below', n.x - h, n.y + h + 10, 'start'], ['below', n.x + h, n.y + h + 10, 'end'], ['above', n.x - h, n.y - h - 5 - span, 'start'], ['above', n.x + h, n.y - h - 5 - span, 'end']];
        sides.forEach(function (sd) { NUDGE.forEach(function (d) { cands.push({ x: sd[1] + d[0], y: sd[2] + d[1], anchor: sd[3], offs: offs, moved: sd[0], lines: ls === it.lines ? null : ls }); }); });
        });
      } else if (it.area) {
        /* a zone's name: along its top edge first; then split at its ' · ' into two lines, over the zone's top edge
           (outside) or inside it, so the line that enters the zone passes beside the words; two 10 px lines stand 13 apart
           (geometry gate G1) */
        var a = it.area, parts = String(it.lines[0].text).split(' · ');
        var aw = dodgeBox(it.lines[0].text, 'tag', 0, 0, 'start').full.w;
        NOTE.forEach(function (d) { if (!d[1] && it.x + d[0] >= a.x + 2 && it.x + d[0] + aw <= a.x + a.w - 2) cands.push({ x: it.x + d[0], y: it.y, anchor: 'start', offs: [0], moved: 'nudge' }); });
        if (parts.length > 1) {
          var two = [parts[0], parts.slice(1).join(' · ')];
          [[a.y + 12, 'split'], [a.y - 17, 'above']].forEach(function (yy) {
            [0, 4, 8, 12, 16, 24, 32].forEach(function (dx) { cands.push({ x: a.x + 6 + dx, y: yy[0], anchor: 'start', offs: [0, 13], moved: yy[1], split: two }); });
          });
        }
      } else {
        NOTE.forEach(function (d) { cands.push({ x: it.x + d[0], y: it.y + d[1], anchor: it.anchor, offs: [0], moved: 'nudge' }); });
      }
      for (var c = 0; c < cands.length; c++) {
        var p = cands[c];
        var bx = dodgeBoxes(it, p.x, p.y, p.anchor, p.offs, p.split, p.lines);
        if (free(k, bx)) { at[k] = p; cur[k] = bx; return; }
      }
    });
    return items.map(function (it, k) {
      var p = at[k], mv = p.moved ? ' data-dodged="' + p.moved + '"' + (it.node ? ' data-dodge-grp="' + esc(it.node.id) + '"' : '') : '';
      if (p.split) return p.split.map(function (t, q) { return '<text' + it.lines[0].a + mv + ' x="' + r1(p.x) + '" y="' + r1(p.y + p.offs[q]) + '">' + esc(t) + '</text>'; }).join('');
      if (it.area && !p.moved) return '<text' + it.lines[0].a + ' x="' + it.x + '" y="' + it.y + '">' + esc(it.lines[0].text) + '</text>';
      if (it.area) return '<text' + it.lines[0].a + mv + ' x="' + r1(p.x) + '" y="' + r1(p.y) + '">' + esc(it.lines[0].text) + '</text>';
      return (p.lines || it.lines).map(function (l, q) {
        if (it.note) {
          var t = it.note, moved = !!p.moved;
          return '<text data-role="' + (t.role || 'label') + '"' + l.a + mv + ' x="' + (moved ? r1(p.x) : t.x) + '" y="' + (moved ? r1(p.y) : t.y) + '"' +
            (t.anchor ? ' text-anchor="' + t.anchor + '"' : '') + (t.lod ? ' data-lod="' + t.lod + '"' : '') + '>' + esc(l.text) + '</text>';
        }
        return '<text' + l.a + mv + ' x="' + r1(p.x) + '" y="' + r1(p.y + p.offs[q]) + '" text-anchor="' + p.anchor + '">' + esc(l.text) + '</text>';
      }).join('');
    }).join('');
  }

  /* PRD-ELECTRICAL-BMS E3 (decision 2): a breaker reads its state without the word. IEC 60617 practice: a filled square =
     closed, a hollow square = open, a diamond = tripped (data-brk); a lamp beside it (running / off / alarm, the state
     colours of css/rz-hmi.css); a boxed value tag with the live reading, or the rating the sheet declares when the item
     publishes none. Drawn for every symbol of the cb* family; the renderer sets data-brk / data-lamp-state on update. */
  function isBrk(n) { return /^cb/.test(n.sym || ''); }
  function brkMarks(n, sz) {
    if (!isBrk(n)) return '';
    var h = sz / 2, x = n.x - h - 11, y = n.y - h + 1;
    return '<g class="hmi-brk" data-lod="0" aria-hidden="true" data-brk-flip="' + r1(sz + 15) + '"><rect data-brk-glyph data-brk="na" x="' + r1(x) + '" y="' + r1(y) + '" width="7" height="7"/>' +
      '<circle data-lamp data-lamp-state="off" cx="' + r1(x + 3.5) + '" cy="' + r1(y + 15) + '" r="3"/></g>';
  }
  function brkRating(n) {
    if (n.brk) return String(n.brk);   // the sheet's own value tag for a breaker that publishes no live reading (engine rating)
    var m = /(\d+(?:[.,]\d+)?)\s*(MVA|kVA|kW|kA|kV|A|V)\b/.exec((n.rating || '') + ' ' + (n.label || ''));
    return m ? m[1] + ' ' + m[2] : '—';
  }
  function brkTag(n, sz) {
    /* on the side of the item's own tag, under its tag lines (the opposite side ran off the paper on DH-01's left
       incomers); an item tagged above / below / not at all carries it to the right of the symbol */
    var h = sz / 2, at = n.tagAt || 'below', side = at === 'left' || at === 'right' ? at : 'right';
    var lines = (n.tag && at !== 'none' ? 1 : 0) + (n.name ? 1 : 0) + (n.rating ? 1 : 0);
    var left = side === 'left', x = left ? n.x - h - 4 : n.x + h + 4, y = (at === 'left' || at === 'right') ? n.y + 3 + lines * 12 : n.y + 3, anchor = left ? 'end' : 'start';
    if (at === 'above') { x = n.x; y = n.y - h - 4 - lines * 12; anchor = 'middle'; }        // stacked over its tag, clear of the conductor
    else if (at === 'below') { x = n.x; y = n.y + h + 10 + lines * 12; anchor = 'middle'; }
    return '<text class="hmi-brk-tag" data-role="value" data-brk-tag-of="' + esc(n.id) + '"' + (n.lod ? ' data-lod="' + n.lod + '"' : '') + ' x="' + r1(x) + '" y="' + r1(y) + '" text-anchor="' + anchor + '">' + esc(brkRating(n)) + '</text>';
  }
  /* PRD-ELECTRICAL-BMS E10: a relay shows its IEEE C37.2 function inside its box (the sheet's inst, else the first
     function of its name: "87L · 21" -> 87L, "50/51 50N/51N" -> 51) and a lamp over the box that follows its state:
     healthy (running ink), picked-up (warning), tripped (alarm, latched by the state the sheet reports) */
  function relayAnsi(n) {
    if (n.inst || n.sym !== 'protectionRelay') return n.inst || '';
    var f = String(n.name || '').split(/ · |\s+/)[0] || '';
    if (f.length > 4 && f.indexOf('/') > 0) f = f.slice(f.lastIndexOf('/') + 1);
    if (f === 'LSIG') return '51';   // an LV trip unit (long/short/instantaneous/ground) is the 51 time-overcurrent function; its name keeps LSIG
    return /^\d{2}/.test(f) ? f : '';
  }
  /* PRD-ELECTRICAL-BMS E17: N identical units in parallel (UPS modules) draw as a stack of two offset outlines behind the
     symbol; the count itself is the "× N" name, same rule as a transformer "× 5" */
  function stackMarks(n, sz) {
    if (!(n.stack > 1)) return '';
    var d = n.stackDir || -1, o = '';
    for (var k = 2; k >= 1; k--) o += '<rect data-stack="' + k + '" x="' + r1(n.x - sz / 2 + d * 5 * k) + '" y="' + r1(n.y - sz / 2 - 5 * k) + '" width="' + sz + '" height="' + sz + '" rx="1.5"/>';
    return '<g class="hmi-stack" aria-hidden="true">' + o + '</g>';
  }
  /* E16: a Castell-type key beside each interlocked device (IEC 60617 mechanical interlock): bow, shaft, bit, and the key
     number. Hollow = the key is free of this device, filled = trapped in it (this device is closed). */
  function keyMarks(n, sz, groups) {
    if (!groups || !groups.length) return '';
    var x0 = n.x - sz / 2 - 16, y0 = n.y - sz / 2 + 1;
    return groups.map(function (g, i) {
      var y = y0 + i * 13, alt = [[sz + 32, 0], [0, sz + 6], [sz + 32, sz + 6], [0, -12], [-14, 0]];
      return '<g class="hmi-key" data-key="' + esc(g.id) + '" data-key-state="free" data-lod="0" data-alt="' + JSON.stringify(alt.map(function (d) { return [r1(d[0]), r1(d[1])]; })) + '">' +
        '<title>' + esc(g.id + ' — ' + g.rule) + '</title><g transform="translate(' + r1(x0) + ' ' + r1(y) + ')">' +
        '<circle cx="-4" cy="0" r="2.4"/><path d="M-1.6 0 H5 M3 0 V2 M5 0 V2.4"/><text x="7" y="3">' + esc(g.id) + '</text></g></g>';
    }).join('');
  }
  function relayMarks(n, sz) {
    if (n.sym !== 'protectionRelay') return '';
    var bx = sz / 3 + 6, by = sz * 14 / 48 + 4.5;   // other seats: under the box, left of it, right of it, further up
    return '<g class="hmi-relay" data-lod="0" aria-hidden="true" data-alt="' + JSON.stringify([[0, 2 * by], [-bx, by], [bx, by], [0, -5]].map(function (d) { return [r1(d[0]), r1(d[1])]; })) + '"><circle data-lamp data-lamp-state="off" cx="' + r1(n.x) + '" cy="' + r1(n.y - sz * 14 / 48 - 4.5) + '" r="2.5"/></g>';
  }
  var RELAY_LAMP = { normal: 'healthy', energized: 'healthy', running: 'healthy', 'picked-up': 'warn', warning: 'warn', tripped: 'alarm', fault: 'alarm', alarm: 'alarm' };
  var BRK_GLYPH = { closed: 'closed', running: 'closed', energized: 'closed', open: 'open', standby: 'open', stopped: 'open', off: 'open', fault: 'tripped', tripped: 'tripped', alarm: 'tripped' };
  var BRK_LAMP = { closed: 'running', open: 'off', tripped: 'alarm' };
  function titleBlock(s, W, H) {
    var w = 250, h = 54, x = W - w - 6, y = H - h - 6;
    return '<g data-role="titleblock" transform="translate(' + x + ' ' + y + ')">' +
      '<rect x="0" y="0" width="' + w + '" height="' + h + '"/><line x1="0" y1="20" x2="' + w + '" y2="20"/><line x1="0" y1="37" x2="' + w + '" y2="37"/>' +
      '<line x1="96" y1="20" x2="96" y2="' + h + '"/><line x1="170" y1="20" x2="170" y2="' + h + '"/>' +
      '<text class="t" x="6" y="14">' + esc(s.title) + '</text>' +
      '<text x="6" y="32">' + esc(s.no) + '</text><text x="102" y="32">REV ' + esc(s.rev || 'A') + '</text><text x="176" y="32">SHEET ' + esc(s.sheet || '1/1') + '</text>' +
      '<text x="6" y="49">' + esc(s.basis || '') + '</text><text x="102" y="49">SCALE NTS</text><text x="176" y="49">STATUS SIM</text></g>';
  }

  root.RZHmiSheet = { render: render, shadeMode: shadeMode, setShadeMode: setShadeMode, version: '1.2.0' };
})(typeof window !== 'undefined' ? window : null);
