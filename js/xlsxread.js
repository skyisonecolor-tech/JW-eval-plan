/*
 * xlsxread.js — 작은 엑셀(xlsx) 읽기. 한셀·엑셀 모두. 값만 읽는다(서식 무시).
 *   XlsxRead.read(JSZip, arrayBuffer) → {sheetName: {rows:[[문자열...]], merges:[{r0,c0,r1,c1}]}}
 */
(function (root) {
  'use strict';
  function colIdx(ref) { var m = /^([A-Z]+)(\d+)$/.exec(ref), c = 0; for (var i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64); return [+m[2] - 1, c - 1]; }
  function byTag(node, local) { var out = []; var all = node.getElementsByTagName('*'); for (var i = 0; i < all.length; i++) if ((all[i].localName || all[i].nodeName.split(':').pop()) === local) out.push(all[i]); return out; }
  function text(n) { return n ? n.textContent : ''; }
  async function read(JSZip, buf) {
    var zip = await JSZip.loadAsync(buf), P = new DOMParser();
    var parse = async function (p) { var f = zip.file(p); return f ? P.parseFromString(await f.async('string'), 'application/xml') : null; };
    var ss = await parse('xl/sharedStrings.xml'), strs = [];
    if (ss) byTag(ss, 'si').forEach(function (si) { strs.push(byTag(si, 't').map(text).join('')); });
    var wb = await parse('xl/workbook.xml'), rels = await parse('xl/_rels/workbook.xml.rels'), relMap = {};
    byTag(rels, 'Relationship').forEach(function (r) { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var out = {};
    for (var s of byTag(wb, 'sheet')) {
      var rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      var target = relMap[rid] || ''; target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      var doc = await parse('xl/' + target); if (!doc) continue;
      var rows = [];
      byTag(doc, 'c').forEach(function (c) {
        var rc = colIdx(c.getAttribute('r')), t = c.getAttribute('t'), v = byTag(c, 'v')[0], val = '';
        if (t === 's') val = strs[+text(v)] || '';
        else if (t === 'inlineStr') val = byTag(c, 't').map(text).join('');
        else val = v ? text(v) : '';
        (rows[rc[0]] = rows[rc[0]] || [])[rc[1]] = val;
      });
      for (var i = 0; i < rows.length; i++) { rows[i] = rows[i] || []; for (var j = 0; j < rows[i].length; j++) if (rows[i][j] == null) rows[i][j] = ''; }
      var merges = byTag(doc, 'mergeCell').map(function (m) { var p = m.getAttribute('ref').split(':'), a = colIdx(p[0]), b = colIdx(p[1] || p[0]); return { r0: a[0], c0: a[1], r1: b[0], c1: b[1] }; });
      out[s.getAttribute('name')] = { rows: rows, merges: merges };
    }
    return out;
  }
  root.XlsxRead = { read: read };
  if (typeof module === 'object' && module.exports) module.exports = root.XlsxRead;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
