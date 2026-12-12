/*
 * hwpxpreview.js — 생성한 HWPX를 브라우저에서 인쇄용 HTML로 그리기(PDF 저장 B안).
 * 한글 화면과 100% 같지는 않음(줄 나눔·쪽 나눔은 브라우저가 계산). 정확한 PDF는 한글에서 저장.
 *   HwpxPreview.render(JSZip, bytes) → Promise<html 문자열>
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HwpxPreview = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var U = 1 / 283.465; // HWPUNIT → mm
  function el(n) { var a = []; for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) a.push(c); return a; }
  function loc(e) { return e.localName || String(e.nodeName).split(':').pop(); }
  function kids(n, name) { return el(n).filter(function (e) { return loc(e) === name; }); }
  function desc(n, name) { var out = []; (function walk(x) { el(x).forEach(function (c) { if (loc(c) === name) out.push(c); walk(c); }); })(n); return out; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  async function render(JSZip, bytes, opt) {
    opt = opt || {};
    var zip = await JSZip.loadAsync(bytes);
    var P = new DOMParser();
    var sec = P.parseFromString(await zip.file('Contents/section0.xml').async('string'), 'application/xml').documentElement;
    var head = P.parseFromString(await zip.file('Contents/header.xml').async('string'), 'application/xml').documentElement;
    var cp = {}, pp = {}, bf = {};
    desc(head, 'charPr').forEach(function (c) { cp[c.getAttribute('id')] = { sz: +c.getAttribute('height') / 100, b: kids(c, 'bold').length > 0, col: c.getAttribute('textColor') }; });
    desc(head, 'paraPr').forEach(function (c) {
      var al = desc(c, 'align')[0], mg = desc(c, 'margin')[0], g = {};
      if (mg) el(mg).forEach(function (x) { g[loc(x)] = +x.getAttribute('value'); });
      pp[c.getAttribute('id')] = { al: al ? al.getAttribute('horizontal') : 'LEFT', left: (g.left || 0) / 2, ind: (g.intent || 0) / 2 };
    });
    desc(head, 'borderFill').forEach(function (c) {
      var css = [];
      ['left', 'right', 'top', 'bottom'].forEach(function (s) {
        var b = kids(c, s + 'Border')[0]; if (!b) return;
        var t = b.getAttribute('type');
        if (t === 'NONE') css.push('border-' + s + ':none');
        else {
          var w = parseFloat(b.getAttribute('width')) || 0.12, st = /DOUBLE/.test(t) ? 'double' : (/DOT/.test(t) ? 'dotted' : 'solid');
          css.push('border-' + s + ':' + (Math.max(w, 0.12) * (st === 'double' ? 3 : 1)).toFixed(2) + 'mm ' + st + ' ' + b.getAttribute('color'));
        }
      });
      var wb = desc(c, 'winBrush')[0];
      if (wb && wb.getAttribute('faceColor') && wb.getAttribute('faceColor') !== 'none') css.push('background:' + wb.getAttribute('faceColor'));
      bf[c.getAttribute('id')] = css.join(';');
    });
    function para(p) {
      var st = pp[p.getAttribute('paraPrIDRef')] || { al: 'LEFT', left: 0, ind: 0 };
      var a = { CENTER: 'center', RIGHT: 'right', JUSTIFY: 'justify' }[st.al] || 'left';
      var out = [], has = false;
      kids(p, 'run').forEach(function (r) {
        var c = cp[r.getAttribute('charPrIDRef')] || { sz: 10, b: false, col: '#000' };
        el(r).forEach(function (x) {
          if (loc(x) === 't') { var t = x.textContent; if (t) has = true; out.push('<span style="font-size:' + c.sz + 'pt;' + (c.b ? 'font-weight:bold;' : '') + 'color:' + c.col + '">' + esc(t) + '</span>'); }
          else if (loc(x) === 'tbl') { has = true; out.push(table(x)); }
        });
      });
      var pb = p.getAttribute('pageBreak') === '1' ? '<div class="pb"></div>' : '';
      return pb + '<p style="text-align:' + a + ';margin-left:' + (st.left * U).toFixed(1) + 'mm;text-indent:' + (st.ind * U).toFixed(1) + 'mm">' + (has ? out.join('') : '&nbsp;') + '</p>';
    }
    function table(t) {
      var C = +t.getAttribute('colCnt'), cw = new Array(C).fill(null), spans = [];
      var trs = kids(t, 'tr');
      trs.forEach(function (tr) {
        kids(tr, 'tc').forEach(function (tc) {
          var s = kids(tc, 'cellSpan')[0], a = kids(tc, 'cellAddr')[0], z = kids(tc, 'cellSz')[0];
          spans.push([+a.getAttribute('colAddr'), +s.getAttribute('colSpan'), +z.getAttribute('width')]);
        });
      });
      spans.forEach(function (x) { if (x[1] === 1) cw[x[0]] = x[2]; });
      for (var it = 0; it < C; it++) spans.forEach(function (x) {
        var unk = [], sum = 0;
        for (var k = x[0]; k < x[0] + x[1]; k++) { if (cw[k] == null) unk.push(k); else sum += cw[k]; }
        if (unk.length === 1) cw[unk[0]] = x[2] - sum;
      });
      var w = +kids(t, 'sz')[0].getAttribute('width');
      var h = '<table style="width:' + (w * U).toFixed(1) + 'mm"><colgroup>' + cw.map(function (x) { return '<col style="width:' + ((x || 0) * U).toFixed(2) + 'mm">'; }).join('') + '</colgroup>';
      trs.forEach(function (tr) {
        h += '<tr>';
        kids(tr, 'tc').forEach(function (tc) {
          var s = kids(tc, 'cellSpan')[0], sl = kids(tc, 'subList')[0], z = kids(tc, 'cellSz')[0];
          var va = { CENTER: 'middle', BOTTOM: 'bottom' }[sl.getAttribute('vertAlign')] || 'top';
          h += '<td rowspan="' + s.getAttribute('rowSpan') + '" colspan="' + s.getAttribute('colSpan') + '" style="height:' + (+z.getAttribute('height') * U).toFixed(1) + 'mm;vertical-align:' + va + ';' + (bf[tc.getAttribute('borderFillIDRef')] || '') + '">' + kids(sl, 'p').map(para).join('') + '</td>';
        });
        h += '</tr>';
      });
      return h + '</table>';
    }
    var body = kids(sec, 'p').map(para).join('');
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(opt.title || '평가계획서 미리보기') + '</title><style>' +
      '@page{size:A4;margin:10mm 10mm 10mm 10mm}body{margin:0;font-family:"함초롬바탕","HCR Batang",serif;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      '.page{width:190mm;margin:0 auto}p{margin:0}table{border-collapse:collapse;table-layout:fixed;margin:1mm 0}td{box-sizing:border-box;padding:.4mm 1.8mm;overflow-wrap:anywhere}tr{break-inside:avoid}' +
      '.pb{break-before:page;height:0}@media screen{body{background:#888}.page{background:#fff;padding:10mm;margin:8mm auto;box-sizing:content-box}.pb{border-top:2px dashed #c33;margin:6mm -10mm}}' +
      '</style></head><body><div class="page">' + body + '</div></body></html>';
  }
  return { render: render };
});
