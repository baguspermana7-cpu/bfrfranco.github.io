/* fv-extra.js — reader features of the Finance Terminal value pages (PRD-FIN-FAIR-VALUE v3.126.0):
 * watchlist kept in this browser only, CSV of the rows on screen, a ticker's rank across the stored lists, and its move since the previous list.
 * Nothing here sends anything anywhere; the watchlist never leaves localStorage. ES5, no dependencies. */
(function (root) {
  'use strict';
  var KEY = 'ft_watch_v1', memory = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function clean(sym) { return String(sym || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 8); }

  /* ── watchlist: localStorage, with an in-memory copy when storage is blocked ── */
  function watchList() {
    if (memory) return memory.slice();
    var v = null; try { v = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { v = []; }
    memory = (Array.isArray(v) ? v : []).map(clean).filter(Boolean);
    return memory.slice();
  }
  function watchSave(list) { memory = list.slice(); try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* blocked: this visit only */ } }
  function watching(sym) { return watchList().indexOf(clean(sym)) >= 0; }
  function toggle(sym) {
    var s = clean(sym), l = watchList(), i = l.indexOf(s);
    if (!s) return false;
    if (i >= 0) l.splice(i, 1); else l.push(s);
    watchSave(l);
    try { document.dispatchEvent(new CustomEvent('ft-watch', { detail: { sym: s, on: i < 0 } })); } catch (e) { /* old browser */ }
    return i < 0;
  }
  function starButton(sym, compact) {
    var b = el('button', 'btn star'); b.type = 'button'; b.setAttribute('data-watch', clean(sym));
    function paint() { var on = watching(sym); b.setAttribute('aria-pressed', String(on)); b.textContent = compact ? (on ? '★' : '☆') : (on ? '★ Watching' : '☆ Watch'); b.title = on ? 'Remove ' + sym + ' from the watchlist (kept in this browser)' : 'Add ' + sym + ' to the watchlist (kept in this browser)'; if (compact) b.setAttribute('aria-label', b.title); }
    b.addEventListener('click', function () { toggle(sym); paint(); });
    paint(); return b;
  }

  /* ── CSV: RFC 4180 quoting, '#' comment lines first ── */
  function cell(v) {
    if (v == null || (typeof v === 'number' && !isFinite(v))) return '';
    var s = String(v);
    if (/^[=+\-@]/.test(s) && typeof v !== 'number') s = "'" + s;   // a spreadsheet must not run a cell as a formula
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(head, cols, rows) {
    var out = (head || []).map(function (h) { return cell('# ' + h); });
    out.push(cols.map(function (c) { return cell(c[1]); }).join(','));
    rows.forEach(function (r) { out.push(cols.map(function (c) { return cell(r[c[0]]); }).join(',')); });
    return out.join('\r\n') + '\r\n';
  }
  function download(name, text) {
    var blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), a = el('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
    return text;
  }

  /* ── rank history: one row per stored list, newest first ── */
  function history(sym, kind, base) {
    var s = clean(sym), k = kind === 'etf' ? 'etfs' : 'stocks', b = base || '../../data/fin/';
    return fetch(b + 'index.json?d=' + new Date().toISOString().slice(0, 13)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (ix) {
      var dates = (ix.dates || []).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).slice(-30);
      return Promise.all(dates.map(function (d) {
        return fetch(b + 'top10/' + d + '-' + k + '.json').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (L) {
          var rk = (L.ranked || []).filter(function (x) { return x.sym === s; })[0], nr = (L.notRanked || []).filter(function (x) { return x.sym === s; })[0];
          var top = (L.rows || []).some(function (x) { return x.sym === s; });
          return { date: d, rank: rk ? rk.rank : null, score: rk ? rk.score : null, top10: top, eligible: L.eligible, why: nr ? nr.why : null, absent: !rk && !nr, rankVersion: L.rankVersion || null };
        }).catch(function () { return { date: d, missing: true }; });
      }));
    }).then(function (rows) { return rows.reverse(); });
  }
  /* the stored list just before `date` (v3.127.0): { date, rank: {SYM: n} } or null when there is none */
  var prevCache = {};
  function previous(kind, date, base) {
    var k = kind === 'etf' || kind === 'etfs' ? 'etfs' : 'stocks', b = base || '../../data/fin/', key = k + '|' + date;
    if (!prevCache[key]) prevCache[key] = fetch(b + 'index.json?d=' + new Date().toISOString().slice(0, 13)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (ix) {
      var p = (ix.dates || []).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < date; }).sort().pop();
      if (!p) return null;
      return fetch(b + 'top10/' + p + '-' + k + '.json').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (L) {
        var rank = {}; (L.ranked || []).forEach(function (x) { rank[x.sym] = x.rank; }); return { date: p, rank: rank };
      });
    }).catch(function () { return null; });
    return prevCache[key];
  }
  function move(now, before, dayText) {
    if (now && before) return (now < before ? '▲ ' + (before - now) : now > before ? '▼ ' + (now - before) : 'same') + ' since ' + dayText;
    if (now) return 'new since ' + dayText;
    if (before) return 'was ' + before + ' on ' + dayText;
    return '';
  }
  function rankLine(rows) {
    var pts = rows.filter(function (r) { return r.rank; }).slice().reverse();
    if (pts.length < 2) return null;
    var W = 320, H = 72, P = 6, maxR = Math.max(10, Math.max.apply(null, pts.map(function (r) { return r.rank; })));
    var x = function (i) { return P + i * (W - 2 * P) / (pts.length - 1); }, y = function (rk) { return P + (rk - 1) * (H - 2 * P) / (maxR - 1); };
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'rankline'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Rank in the stored lists, oldest to newest: ' + pts.map(function (r) { return r.date + ' rank ' + r.rank; }).join(', '));
    var top = document.createElementNS(ns, 'line'); top.setAttribute('x1', P); top.setAttribute('x2', W - P); top.setAttribute('y1', y(10.5)); top.setAttribute('y2', y(10.5)); top.setAttribute('class', 'top10'); svg.appendChild(top);
    var path = document.createElementNS(ns, 'polyline'); path.setAttribute('points', pts.map(function (r, i) { return x(i).toFixed(1) + ',' + y(r.rank).toFixed(1); }).join(' ')); svg.appendChild(path);
    pts.forEach(function (r, i) { var c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', x(i)); c.setAttribute('cy', y(r.rank)); c.setAttribute('r', 2.5); svg.appendChild(c); });
    return svg;
  }

  root.FVX = { watchList: watchList, watching: watching, toggle: toggle, starButton: starButton, csv: csv, download: download, history: history, previous: previous, move: move, rankLine: rankLine, KEY: KEY };
})(this);
