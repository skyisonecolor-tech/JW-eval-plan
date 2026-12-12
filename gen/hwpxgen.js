/*
 * hwpxgen.js — 교수·학습 및 평가 운영 계획서 / 학년별 가정통신문 HWPX 생성기
 * 원본 양식(hwpx)의 문단·표를 복제해 채운다. 브라우저와 Node 모두에서 동작.
 *   const H = HwpxGen.create({JSZip, DOMParser, XMLSerializer});
 *   const plan = await H.load(평가계획서양식);  await plan.build([계획서...])   // 1개=과목별, 여러 개=통합본
 *   const note = await H.loadNotice(가정통신문양식); await note.build(학년자료)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HwpxGen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
  var CAT3 = ['지식·이해', '과정·기능', '가치·태도'];
  var ORD = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째', '아홉째', '열째'];
  var PAGE_BODY = 75682; // A4 본문 높이(HWPUNIT): 84186 - 위·아래 여백 - 머리말·꼬리말

  /* ---------- DOM helpers ---------- */
  function elems(n) { var a = []; for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) a.push(c); return a; }
  function kids(n, name) { return elems(n).filter(function (e) { return e.nodeName === name; }); }
  function kid(n, name) { return kids(n, name)[0] || null; }
  function all(n, name) { return Array.prototype.slice.call(n.getElementsByTagName(name)); }
  function rm(e) { if (e && e.parentNode) e.parentNode.removeChild(e); }
  function cleanText(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/[-]/g, '');
  }
  function fmtNum(v) { var n = Math.round(Number(v) * 100) / 100; return String(n); }
  function lines(v) {
    if (v == null) return [];
    if (Array.isArray(v)) return v.reduce(function (a, x) { return a.concat(String(x).split('\n')); }, []);
    return String(v).split('\n');
  }
  function spread(total, n) { var a = [], b = Math.floor(total / n), i; for (i = 0; i < n; i++) a.push(b); a[n - 1] += total - b * n; return a; }

  /* ---------- 글자 폭 추정 (줄 수·표 높이 계산용) ---------- */
  function charEm(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) return 1;
    if (c >= 0x3130 && c <= 0x318F) return 1;
    if (c >= 0x4E00 && c <= 0x9FFF) return 1;
    if (ch === ' ') return 0.34;
    if (/[0-9]/.test(ch)) return 0.55;
    if (/[A-Z]/.test(ch)) return 0.68;
    if (/[a-z]/.test(ch)) return 0.52;
    if (/[.,:;'"`!|]/.test(ch)) return 0.3;
    if (/[()\[\]{}\-~\/]/.test(ch)) return 0.38;
    if (c < 0x2000) return 0.6;
    return 1;
  }

  function create(env) {
    var JSZip = env.JSZip, DOMParserC = env.DOMParser, XMLSerializerC = env.XMLSerializer;

    /* ---------- 공통: 메모·형광펜·줄배치 캐시 제거 ---------- */
    function cleanSection(doc) {
      var memo = {};
      all(doc, 'hp:fieldBegin').forEach(function (fb) {
        if (fb.getAttribute('type') === 'MEMO') { memo[fb.getAttribute('id')] = 1; var c = fb.parentNode; rm(c && c.nodeName === 'hp:ctrl' ? c : fb); }
      });
      all(doc, 'hp:fieldEnd').forEach(function (fe) {
        if (memo[fe.getAttribute('beginIDRef')]) { var c = fe.parentNode; rm(c && c.nodeName === 'hp:ctrl' ? c : fe); }
      });
      all(doc, 'hp:markpenBegin').forEach(rm);
      all(doc, 'hp:markpenEnd').forEach(rm);
      all(doc, 'hp:linesegarray').forEach(rm);
    }

    /* ---------- 머리(header.xml) 정보 + 글자모양 추가 등록 ---------- */
    function headerKit(xml) {
      var cpm = {}, ppm = {}, n = 0;
      xml.replace(/<hh:charPr id="(\d+)"([^>]*)>([\s\S]*?)<\/hh:charPr>/g, function (m, id, at, body) {
        var h = +(/height="(\d+)"/.exec(at) || [0, 1000])[1];
        var r = +(/<hh:ratio hangul="(-?\d+)"/.exec(body) || [0, 100])[1];
        var s = +(/<hh:spacing hangul="(-?\d+)"/.exec(body) || [0, 0])[1];
        cpm[id] = { h: h, r: r, s: s, b: /<hh:bold\b/.test(body) };
        n++;
        return m;
      });
      xml.replace(/<hh:paraPr id="(\d+)"[^>]*>([\s\S]*?)<\/hh:paraPr>/g, function (m, id, body) {
        var ls = +(/<hh:lineSpacing type="PERCENT" value="(\d+)"/.exec(body) || [0, 160])[1];
        var g = {};
        ['intent', 'left', 'right', 'prev', 'next'].forEach(function (k) { var mm = new RegExp('<hc:' + k + ' value="(-?\\d+)"').exec(body); g[k] = mm ? +mm[1] : 0; });
        ppm[id] = { ls: ls, ind: g.intent, left: g.left, right: g.right, prev: g.prev, next: g.next };
        return m;
      });
      var extra = {}, list = [];
      function cpAt(base, h) {
        base = String(base); h = Math.max(600, Math.round(h / 50) * 50);
        if (cpm[base] && cpm[base].orig) base = cpm[base].orig;
        var b = cpm[base] || { h: 1000, r: 100, s: 0 };
        if (b.h === h) return base;
        var k = base + '|' + h;
        if (extra[k] != null) return extra[k];
        var id = String(n + list.length);
        extra[k] = id; list.push([base, h, id]);
        cpm[id] = { h: h, r: b.r, s: b.s, b: b.b, orig: base };
        return id;
      }
      function out(src) {
        var add = '';
        list.forEach(function (x) {
          var m = src.match(new RegExp('<hh:charPr id="' + x[0] + '"[\\s\\S]*?</hh:charPr>'));
          if (m) add += m[0].replace(/id="\d+"/, 'id="' + x[2] + '"').replace(/height="\d+"/, 'height="' + x[1] + '"');
        });
        return src.replace('</hh:charProperties>', add + '</hh:charProperties>').replace(/<hh:charProperties itemCnt="\d+"/, '<hh:charProperties itemCnt="' + (n + list.length) + '"');
      }
      return { cpm: cpm, ppm: ppm, cpAt: cpAt, out: out };
    }

    /* ---------- 문단·표 만들기 도구 ---------- */
    function kit(doc, HK) {
      function tblOf(p) { return all(p, 'hp:tbl')[0]; }
      function tcMap(tbl) {
        var m = {};
        all(tbl, 'hp:tc').forEach(function (tc) { var a = kid(tc, 'hp:cellAddr'); m[a.getAttribute('rowAddr') + ',' + a.getAttribute('colAddr')] = tc; });
        return m;
      }
      function firstP(cell) { return kid(kid(cell, 'hp:subList'), 'hp:p'); }
      function makeP(proto, content) {
        if (content == null) content = '';
        if (typeof content !== 'object') content = { t: String(content) };
        var p = proto.cloneNode(false), protoRun = kid(proto, 'hp:run');
        var runs = content.runs || [{ t: content.t, cp: content.cp }];
        runs.forEach(function (r) {
          var run = protoRun ? protoRun.cloneNode(false) : doc.createElementNS(HP, 'hp:run');
          if (r.cp != null) run.setAttribute('charPrIDRef', String(r.cp)); else if (!protoRun) run.setAttribute('charPrIDRef', '0');
          var t = doc.createElementNS(HP, 'hp:t'), s = cleanText(r.t);
          if (s) t.appendChild(doc.createTextNode(s));
          run.appendChild(t); p.appendChild(run);
        });
        if (content.pp != null) p.setAttribute('paraPrIDRef', String(content.pp));
        p.setAttribute('pageBreak', content.pb ? '1' : '0');
        return p;
      }
      function setRunTexts(p, texts) {
        kids(p, 'hp:run').forEach(function (run, i) {
          if (i >= texts.length || texts[i] == null) return;
          kids(run, 'hp:t').forEach(rm);
          var t = doc.createElementNS(HP, 'hp:t'), s = cleanText(texts[i]);
          if (s) t.appendChild(doc.createTextNode(s));
          run.appendChild(t);
        });
      }
      function replaceText(node, from, to) {
        all(node, 'hp:t').forEach(function (t) {
          for (var c = t.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && c.data.indexOf(from) >= 0) c.data = c.data.split(from).join(cleanText(to));
        });
      }
      /* 셀 안 문단 목록을 {t, cp, pp} 로 확정 */
      function resolve(cell) {
        var proto = cell.pproto || firstP(cell.proto);
        var pcp = (kid(proto, 'hp:run') || { getAttribute: function () { return '0'; } }).getAttribute('charPrIDRef');
        var ppid = proto.getAttribute('paraPrIDRef');
        var src = cell.paras;
        if (src === undefined) {
          src = kids(kid(cell.proto, 'hp:subList'), 'hp:p').map(function (p) {
            return { runs: kids(p, 'hp:run').map(function (r) { return { t: all(r, 'hp:t').map(function (t) { return t.textContent; }).join(''), cp: r.getAttribute('charPrIDRef') }; }), pp: p.getAttribute('paraPrIDRef') };
          });
        }
        if (!src.length) src = [''];
        return src.map(function (c) {
          if (typeof c !== 'object') c = { t: c };
          var o = { pp: c.pp != null ? String(c.pp) : ppid, pb: c.pb };
          if (c.runs) o.runs = c.runs.map(function (r) { return { t: r.t, cp: String(r.cp != null ? r.cp : (cell.cp != null ? cell.cp : pcp)) }; });
          else o.runs = [{ t: c.t, cp: String(c.cp != null ? c.cp : (cell.cp != null ? cell.cp : pcp)) }];
          return o;
        });
      }
      /* 글자 크기 비율 적용 */
      function scaleParas(paras, s) {
        if (s === 1) return paras;
        return paras.map(function (p) {
          return { pp: p.pp, pb: p.pb, runs: p.runs.map(function (r) { var m = HK.cpm[r.cp] || { h: 1000 }; return { t: r.t, cp: HK.cpAt(r.cp, Math.max(700, m.h * s)) }; }) };
        });
      }
      /* 문단 높이 추정 */
      function paraH(p, width) {
        var pm = HK.ppm[p.pp] || { ls: 160, ind: 0, left: 0, right: 0, prev: 0, next: 0 };
        var W = Math.max(400, (width - pm.left - pm.right) * 0.96);
        var hMax = 0, linesN = 1, x = 0, first = true;
        var lim = function () { return first ? W - Math.max(0, pm.ind) : W - Math.max(0, -pm.ind); };
        p.runs.forEach(function (r) {
          var m = HK.cpm[r.cp] || { h: 1000, r: 100, s: 0 };
          hMax = Math.max(hMax, m.h);
          var words = String(r.t || '').split(/(\s+)/);
          words.forEach(function (w) {
            if (!w) return;
            var ww = 0;
            for (var i = 0; i < w.length; i++) ww += (charEm(w[i]) * m.r / 100 + m.s / 100) * m.h;
            if (x + ww <= lim() || /^\s+$/.test(w)) { x += ww; return; }
            if (ww <= lim()) { linesN++; first = false; x = ww; return; }
            for (var k = 0; k < w.length; k++) {
              var cw = (charEm(w[k]) * m.r / 100 + m.s / 100) * m.h;
              if (x + cw > lim()) { linesN++; first = false; x = 0; }
              x += cw;
            }
          });
        });
        if (!hMax) hMax = 1000;
        return linesN * hMax * pm.ls / 100 + pm.prev + pm.next;
      }
      function marginsOf(cell, tbl) {
        if (cell.margin) return cell.margin;
        var im = kid(tbl, 'hp:inMargin');
        return [+im.getAttribute('left'), +im.getAttribute('right'), +im.getAttribute('top'), +im.getAttribute('bottom')];
      }
      /* 행 높이 계산: 내용에 맞춘 높이(추정) */
      function layout(protoTbl, colW, rows) {
        var need = [];
        rows.forEach(function (row, ri) {
          row.cells.forEach(function (cell) {
            var w = 0, k, cs = cell.cs || 1;
            for (k = cell.c; k < cell.c + cs; k++) w += colW[k];
            var mg = marginsOf(cell, protoTbl);
            var h = mg[2] + mg[3];
            cell._paras = cell._paras || resolve(cell);
            cell._paras.forEach(function (p) { h += paraH(p, w - mg[0] - mg[1]); });
            need.push({ r: ri, rs: cell.rs || 1, h: h });
          });
        });
        var H = rows.map(function (r) { return r.min || 0; });
        need.filter(function (x) { return x.rs === 1; }).forEach(function (x) { H[x.r] = Math.max(H[x.r], x.h); });
        need.filter(function (x) { return x.rs > 1; }).sort(function (a, b) { return a.rs - b.rs; }).forEach(function (x) {
          var s = 0, k; for (k = x.r; k < x.r + x.rs; k++) s += H[k];
          if (s < x.h) { var add = (x.h - s) / x.rs; for (k = x.r; k < x.r + x.rs; k++) H[k] += add; }
        });
        H = H.map(function (h) { return Math.ceil(Math.max(h, 600)); });
        var om = kid(protoTbl, 'hp:outMargin');
        return { rows: H, total: H.reduce(function (a, b) { return a + b; }, 0) + (+om.getAttribute('top')) + (+om.getAttribute('bottom')) };
      }
      function fillParas(x, paras, va) {
        var sl = kid(x, 'hp:subList'), proto = kid(sl, 'hp:p');
        kids(sl, 'hp:p').forEach(rm);
        paras.forEach(function (p) { sl.appendChild(makeP(proto, { runs: p.runs, pp: p.pp })); });
        if (va) sl.setAttribute('vertAlign', va);
      }
      /* 표 만들기: rows = [{min, cells:[{c, rs, cs, proto, paras, cp, pproto, header, margin, va}]}] */
      function buildTable(protoTbl, colW, rows, opt) {
        opt = opt || {};
        var L = opt.layout || layout(protoTbl, colW, rows);
        var t = protoTbl.cloneNode(false);
        ['hp:sz', 'hp:pos', 'hp:outMargin', 'hp:inMargin'].forEach(function (n) { var e = kid(protoTbl, n); if (e) t.appendChild(e.cloneNode(true)); });
        rows.forEach(function (row, ri) {
          var tr = doc.createElementNS(HP, 'hp:tr');
          row.cells.forEach(function (cell) {
            var x = cell.proto.cloneNode(true);
            var rs = cell.rs || 1, cs = cell.cs || 1, w = 0, h = 0, k;
            for (k = cell.c; k < cell.c + cs; k++) w += colW[k];
            for (k = ri; k < ri + rs; k++) h += L.rows[k];
            kid(x, 'hp:cellAddr').setAttribute('colAddr', String(cell.c));
            kid(x, 'hp:cellAddr').setAttribute('rowAddr', String(ri));
            kid(x, 'hp:cellSpan').setAttribute('colSpan', String(cs));
            kid(x, 'hp:cellSpan').setAttribute('rowSpan', String(rs));
            kid(x, 'hp:cellSz').setAttribute('width', String(w));
            kid(x, 'hp:cellSz').setAttribute('height', String(h));
            x.setAttribute('header', cell.header ? '1' : '0');
            if (cell.margin) {
              x.setAttribute('hasMargin', '1');
              var cm = kid(x, 'hp:cellMargin');
              ['left', 'right', 'top', 'bottom'].forEach(function (s, i) { cm.setAttribute(s, String(cell.margin[i])); });
            }
            fillParas(x, cell._paras || resolve(cell), cell.va);
            tr.appendChild(x);
          });
          t.appendChild(tr);
        });
        t.setAttribute('rowCnt', String(rows.length));
        t.setAttribute('colCnt', String(colW.length));
        if (opt.pageBreak) t.setAttribute('pageBreak', opt.pageBreak);
        var sz = kid(t, 'hp:sz');
        sz.setAttribute('width', String(colW.reduce(function (a, b) { return a + b; }, 0)));
        sz.setAttribute('height', String(L.total));
        return t;
      }
      function wrapTable(protoP, tbl, pb) {
        var p = protoP.cloneNode(true), old = tblOf(p);
        old.parentNode.replaceChild(tbl, old);
        p.setAttribute('pageBreak', pb ? '1' : '0');
        return p;
      }
      function textOfRun(r) { return kids(r, 'hp:t').map(function (x) { return x.textContent; }).join(''); }
      /* 본문 문단(DOM) 높이 추정: 글자 줄 + 문단 안 표 */
      function domParaH(p, width) {
        var runs = [], tblH = 0;
        kids(p, 'hp:run').forEach(function (r) {
          runs.push({ t: textOfRun(r), cp: r.getAttribute('charPrIDRef') });
          kids(r, 'hp:tbl').forEach(function (t) {
            var sz = kid(t, 'hp:sz'), om = kid(t, 'hp:outMargin');
            tblH += (+sz.getAttribute('height')) + (om ? (+om.getAttribute('top')) + (+om.getAttribute('bottom')) : 0);
          });
        });
        var hasText = runs.some(function (r) { return r.t.trim(); });
        return tblH + (hasText || !tblH ? paraH({ pp: p.getAttribute('paraPrIDRef'), runs: runs }, width) : 0);
      }
      return { domParaH: domParaH, paraH: paraH, tblOf: tblOf, tcMap: tcMap, makeP: makeP, setRunTexts: setRunTexts, replaceText: replaceText, resolve: resolve, scaleParas: scaleParas, layout: layout, buildTable: buildTable, wrapTable: wrapTable, firstP: firstP };
    }

    async function packZip(zip, files, skip, extra) {
      var out = new JSZip();
      out.file('mimetype', await zip.file('mimetype').async('uint8array'), { compression: 'STORE' });
      var names = Object.keys(zip.files).filter(function (n) { return n !== 'mimetype' && !zip.files[n].dir; });
      for (var i = 0; i < names.length; i++) {
        var n = names[i];
        if (skip && skip.indexOf(n) >= 0) continue;
        if (files[n] != null) out.file(n, typeof files[n] === 'function' ? files[n](await zip.file(n).async('string')) : files[n]);
        else out.file(n, await zip.file(n).async('uint8array'));
      }
      (extra || []).forEach(function (x) { out.file(x.name, x.bytes); });
      return out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    }
    function serialize(rootClone) {
      all(rootClone, 'hp:tbl').forEach(function (t, k) { t.setAttribute('id', String(1900000000 + k)); t.setAttribute('zOrder', String(k)); });
      var xml = new XMLSerializerC().serializeToString(rootClone);
      return /^<\?xml/.test(xml) ? xml : '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>' + xml;
    }
    function plainText(nodes) {
      var s = '';
      nodes.forEach(function (n) { all(n, 'hp:t').forEach(function (t) { s += t.textContent; }); s += '\r\n'; });
      return s.replace(/(\r\n){3,}/g, '\r\n\r\n').slice(0, 2000);
    }
    function fixCommon(title) {
      return {
        'settings.xml': function (s) { return s.replace(/<ha:CaretPosition [^>]*\/>/, '<ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/>'); },
        'Contents/content.hpf': function (s) { return s.replace(/<opf:title([^>]*)>[\s\S]*?<\/opf:title>/, function (m, a) { return '<opf:title' + a + '>' + title.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</opf:title>'; }); }
      };
    }


    /* ---------- 표지·목차 양식의 글자/문단/테두리 모양을 평가계획서 머리에 합치기 ---------- */
    function blocks(xml, tag) {
      var m = {}, re = new RegExp('<hh:' + tag + ' id="(\\d+)"[\\s\\S]*?(?:</hh:' + tag + '>|/>(?=\\s*<))', 'g'), x;
      // 빈 요소(<hh:tabPr .../>)와 내용 있는 요소를 모두 잡는다
      var re2 = new RegExp('<hh:' + tag + ' id="(\\d+)"[^>]*?(?:/>|>[\\s\\S]*?</hh:' + tag + '>)', 'g');
      while ((x = re2.exec(xml))) m[x[1]] = x[0];
      return m;
    }
    function maxId(xml, tag) { var mx = -1; xml.replace(new RegExp('<hh:' + tag + ' id="(\\d+)"', 'g'), function (a, i) { mx = Math.max(mx, +i); return a; }); return mx; }
    function appendTo(xml, listTag, add, n) {
      xml = xml.replace('</hh:' + listTag + '>', add + '</hh:' + listTag + '>');
      return xml.replace(new RegExp('<hh:' + listTag + ' itemCnt="(\\d+)"'), function (a, c) { return '<hh:' + listTag + ' itemCnt="' + (+c + n) + '"'; });
    }
    function mergeCover(planXml, coverXml, coverDoc) {
      var usedCp = {}, usedPp = {}, usedBf = {};
      all(coverDoc, '*').forEach(function (e) {
        var a;
        if ((a = e.getAttribute('charPrIDRef')) != null) usedCp[a] = 1;
        if ((a = e.getAttribute('paraPrIDRef')) != null) usedPp[a] = 1;
        if ((a = e.getAttribute('borderFillIDRef')) != null) usedBf[a] = 1;
      });
      var CP = blocks(coverXml, 'charPr'), PP = blocks(coverXml, 'paraPr'), BF = blocks(coverXml, 'borderFill'), TB = blocks(coverXml, 'tabPr');
      Object.keys(usedCp).forEach(function (id) { var b = CP[id]; if (b) { var m = /borderFillIDRef="(\d+)"/.exec(b); if (m) usedBf[m[1]] = 1; } });
      Object.keys(usedPp).forEach(function (id) { var b = PP[id]; if (b) { var m = /<hh:border borderFillIDRef="(\d+)"/.exec(b); if (m) usedBf[m[1]] = 1; } });
      // 테두리/배경
      var bfMap = {}, nb = maxId(planXml, 'borderFill'), add = '', k = 0;
      Object.keys(usedBf).sort(function (a, b) { return a - b; }).forEach(function (id) {
        if (!BF[id]) return; var nid = String(++nb); bfMap[id] = nid; k++;
        add += BF[id].replace(/^<hh:borderFill id="\d+"/, '<hh:borderFill id="' + nid + '"');
      });
      planXml = appendTo(planXml, 'borderFills', add, k);
      // 탭
      var tabMap = { '0': '0' }, nt = maxId(planXml, 'tabPr'); add = ''; k = 0;
      Object.keys(usedPp).forEach(function (id) {
        var b = PP[id], m = b && /tabPrIDRef="(\d+)"/.exec(b);
        if (m && tabMap[m[1]] == null && TB[m[1]]) { var nid = String(++nt); tabMap[m[1]] = nid; k++; add += TB[m[1]].replace(/^<hh:tabPr id="\d+"/, '<hh:tabPr id="' + nid + '"'); }
      });
      planXml = appendTo(planXml, 'tabProperties', add, k);
      // 글꼴(이름이 같으면 재사용)
      var LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'], fontMap = {};
      function faces(xml, lang) {
        var m = new RegExp('<hh:fontface lang="' + lang + '"[^>]*>([\\s\\S]*?)</hh:fontface>').exec(xml), out = {};
        if (m) m[1].replace(/<hh:font id="(\d+)" face="([^"]*)"[\s\S]*?<\/hh:font>|<hh:font id="(\d+)" face="([^"]*)"[^>]*\/>/g, function (a, i1, f1, i2, f2) { out[i1 || i2] = { face: f1 || f2, xml: a }; return a; });
        return out;
      }
      LANGS.forEach(function (lang) {
        var pf = faces(planXml, lang), cf = faces(coverXml, lang), map = {}, byFace = {}, next = Object.keys(pf).length, addF = '', n = 0;
        Object.keys(pf).forEach(function (i) { byFace[pf[i].face] = i; });
        Object.keys(cf).forEach(function (i) {
          if (byFace[cf[i].face] != null) map[i] = byFace[cf[i].face];
          else { var nid = String(next++); map[i] = nid; n++; addF += cf[i].xml.replace(/^<hh:font id="\d+"/, '<hh:font id="' + nid + '"'); byFace[cf[i].face] = nid; }
        });
        fontMap[lang] = map;
        if (n) planXml = planXml.replace(new RegExp('(<hh:fontface lang="' + lang + '" fontCnt=")(\\d+)("[^>]*>)([\\s\\S]*?)(</hh:fontface>)'), function (a, p1, c, p3, body, p5) { return p1 + (+c + n) + p3 + body + addF + p5; });
      });
      // 글자 모양
      var cpMap = {}, nc = maxId(planXml, 'charPr'); add = ''; k = 0;
      Object.keys(usedCp).sort(function (a, b) { return a - b; }).forEach(function (id) {
        var b = CP[id]; if (!b) return; var nid = String(++nc); cpMap[id] = nid; k++;
        b = b.replace(/^<hh:charPr id="\d+"/, '<hh:charPr id="' + nid + '"').replace(/borderFillIDRef="(\d+)"/, function (a, x) { return 'borderFillIDRef="' + (bfMap[x] || x) + '"'; });
        b = b.replace(/<hh:fontRef ([^>]*)\/>/, function (a, attrs) {
          return '<hh:fontRef ' + attrs.replace(/(hangul|latin|hanja|japanese|other|symbol|user)="(\d+)"/g, function (q, lang, v) { var mm = fontMap[lang.toUpperCase()]; return lang + '="' + ((mm && mm[v]) || v) + '"'; }) + '/>';
        });
        add += b;
      });
      planXml = appendTo(planXml, 'charProperties', add, k);
      // 문단 모양
      var ppMap = {}, np = maxId(planXml, 'paraPr'); add = ''; k = 0;
      Object.keys(usedPp).sort(function (a, b) { return a - b; }).forEach(function (id) {
        var b = PP[id]; if (!b) return; var nid = String(++np); ppMap[id] = nid; k++;
        add += b.replace(/^<hh:paraPr id="\d+"/, '<hh:paraPr id="' + nid + '"').replace(/tabPrIDRef="(\d+)"/, function (a, x) { return 'tabPrIDRef="' + (tabMap[x] || '0') + '"'; })
          .replace(/<hh:border borderFillIDRef="(\d+)"/, function (a, x) { return '<hh:border borderFillIDRef="' + (bfMap[x] || x) + '"'; })
          .replace(/<hh:heading type="(\w+)" idRef="\d+"/g, '<hh:heading type="NONE" idRef="0"');
      });
      planXml = appendTo(planXml, 'paraProperties', add, k);
      // 표지 본문 참조 바꾸기
      all(coverDoc, '*').forEach(function (e) {
        var a;
        if ((a = e.getAttribute('charPrIDRef')) != null && cpMap[a]) e.setAttribute('charPrIDRef', cpMap[a]);
        if ((a = e.getAttribute('paraPrIDRef')) != null && ppMap[a]) e.setAttribute('paraPrIDRef', ppMap[a]);
        if ((a = e.getAttribute('borderFillIDRef')) != null && bfMap[a]) e.setAttribute('borderFillIDRef', bfMap[a]);
        if (e.getAttribute('styleIDRef') != null) e.setAttribute('styleIDRef', '0');
      });
      return planXml;
    }
    /* =================================================================
       평가계획서
       ================================================================= */
    async function load(buf, opts) {
      opts = opts || {};
      var zip = await JSZip.loadAsync(buf);
      var secXml = await zip.file('Contents/section0.xml').async('string');
      var headXml = await zip.file('Contents/header.xml').async('string');
      headXml = headXml.replace(/<hh:fontRef [^>]*\/>/g, '<hh:fontRef hangul="5" latin="5" hanja="5" japanese="5" other="5" symbol="5" user="5"/>')
        .replace(/textColor="#(0000FF|FF0000)"/gi, 'textColor="#000000"');
      var doc = new DOMParserC().parseFromString(secXml, 'application/xml');
      cleanSection(doc);
      var P = elems(doc.documentElement).filter(function (e) { return e.nodeName === 'hp:p'; });
      if (P.length < 141) throw new Error('평가계획서 양식 구조가 예상과 다릅니다(문단 ' + P.length + '개).');
      var cover = null;
      if (opts.cover) {
        var cz = await JSZip.loadAsync(opts.cover);
        var cdoc = new DOMParserC().parseFromString(await cz.file('Contents/section0.xml').async('string'), 'application/xml');
        cleanSection(cdoc);
        headXml = mergeCover(headXml, await cz.file('Contents/header.xml').async('string'), cdoc);
        var imgs = {};
        // 표지 그림을 새 이름으로 옮긴다
        var exist = Object.keys(zip.files).filter(function (n) { return /^BinData\//.test(n); }).length;
        for (var nm in cz.files) {
          var m = /^BinData\/(image\d+)\.(\w+)$/.exec(nm);
          if (m) { var nid = 'image' + (++exist); imgs[m[1]] = { id: nid, ext: m[2], path: 'BinData/' + nid + '.' + m[2], bytes: await cz.file(nm).async('uint8array') }; }
        }
        all(cdoc, 'hc:img').forEach(function (im) { var r = imgs[im.getAttribute('binaryItemIDRef')]; if (r) im.setAttribute('binaryItemIDRef', r.id); });
        var CP0 = elems(cdoc.documentElement).filter(function (e) { return e.nodeName === 'hp:p'; });
        cover = { paras: CP0.map(function (p) { return doc.importNode(p, true); }), imgs: imgs };
      }
      return planBuilder(zip, doc, P, headXml, cover);
    }

    function planBuilder(zip, doc, P, headXml, cover) {
      var HK = headerKit(headXml), K = kit(doc, HK);
      function T(i) { return P[i].cloneNode(true); }
      var TC = {}; [0, 1, 5, 11, 46, 52, 57, 61, 64, 67, 71, 92, 101].forEach(function (i) { TC[i] = K.tcMap(K.tblOf(P[i])); });
      function tc(i, r, c) { var x = TC[i][r + ',' + c]; if (!x) throw new Error('proto cell ' + i + ' ' + r + ',' + c); return x; }
      function heading(i, subject, pb) { var p = T(i); K.replaceText(p, '○○○', subject); if (pb != null) p.setAttribute('pageBreak', pb ? '1' : '0'); return p; }
      function wrap(i, tbl, pb) { return K.wrapTable(P[i], tbl, pb); }
      var CP9 = '128'; // 표 본문 9pt 기본 글자모양

      /* ---------- 머리 ---------- */
      function ctrlEl(name, attrs) {
        var c = doc.createElementNS(HP, 'hp:ctrl'), e = doc.createElementNS(HP, 'hp:' + name);
        Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        c.appendChild(e); return c;
      }
      // mode: 'first' 문서 처음 / 'afterCover' 표지·목차 다음 첫 과목 / 'next' 그 밖의 과목
      function partHead(pl, mode) {
        var out = [], p0 = T(0);
        if (mode !== 'first') { all(p0, 'hp:secPr').forEach(rm); p0.setAttribute('pageBreak', '1'); }
        if (mode === 'next') all(p0, 'hp:colPr').forEach(function (c) { rm(c.parentNode); });
        if (mode !== 'next') {
          var tb = K.tblOf(p0), ctrls = [];
          if (mode === 'afterCover') ctrls.push(ctrlEl('newNum', { num: '1', numType: 'PAGE' }));
          ctrls.push(ctrlEl('pageNum', { pos: 'BOTTOM_CENTER', formatType: 'DIGIT', sideChar: '-' }));
          ctrls.forEach(function (c) { tb.parentNode.insertBefore(c, tb); });
        }
        K.setRunTexts(K.firstP(K.tcMap(K.tblOf(p0))['0,0']), [pl.year + '학년도 ', String(pl.grade), '학년 ' + pl.sem + '학기 ', pl.subject, ' ']);
        out.push(p0);
        var teachers = (pl.teachers || []).filter(Boolean);
        var m = TC[1], rows = [
          { cells: [0, 1, 2, 3, 4, 5].map(function (c) { return { c: c, proto: m['0,' + c] }; }) },
          { cells: [
            { c: 0, proto: m['1,0'], paras: [pl.school || '정왕고'] },
            { c: 1, proto: m['1,1'], paras: [{ t: String(pl.grade), cp: 106 }] },
            { c: 2, proto: m['1,2'], paras: [{ t: pl.subject, cp: 106 }] },
            { c: 3, proto: m['1,3'], paras: [String(pl.sem)] },
            { c: 4, proto: m['1,4'], paras: [{ t: pl.credits + '단위', cp: 106 }] },
            { c: 5, proto: m['1,5'], paras: [{ t: teachers.length ? teachers.join(', ') + '(인)' : '', cp: 106 }] }
          ] }
        ];
        out.push(wrap(1, K.buildTable(K.tblOf(P[1]), [8021, 6606, 6889, 7172, 7172, 17643], rows), false));
        return out;
      }

      /* ---------- 1. 교수·학습 운영 계획 ---------- */
      // 주 칸을 넓혀 날짜를 한 줄로(성취기준 칸에서 가져옴)
      var MW = [2289, 4200, 9283, 18918, 7793, 10906];
      var NARROW = [140, 140, 141, 141];
      function monthTable(month, totalRow, pl) {
        var rows = [{ min: 2000, cells: [0, 1, 2, 3, 4, 5].map(function (c) { return { c: c, proto: tc(5, 0, c), header: true, margin: c === 1 ? NARROW : null }; }) }];
        var dateCp = HK.cpAt('125', 800);
        month.weeks.forEach(function (wk) {
          var meth = lines(wk.methods).filter(function (x) { return x.trim(); }).map(function (m) { return { t: m, cp: CP9 }; });
          (wk.stars || []).forEach(function (s) { meth.push({ t: '★ ' + s.label + (s.hours ? '(' + s.hours + '시간)' : ''), cp: 57 }); });
          var focus = lines(wk.focus).filter(function (x) { return x.trim(); }).map(function (x) { return { t: /^[･·•∙\-]/.test(x) ? x : '･ ' + x, cp: CP9 }; });
          var wkParas = [{ t: String(wk.w), cp: 125 }];
          if (wk.range) wkParas.push({ t: wk.range, cp: dateCp });
          rows.push({ min: 1600, cells: [
            { c: 0, proto: tc(5, 1, 0), paras: [String(month.m)] },
            { c: 1, proto: tc(5, 1, 1), paras: wkParas, margin: NARROW },
            { c: 2, proto: tc(5, 1, 2), paras: lines(wk.unit).map(function (u) { return { t: u, cp: CP9 }; }) },
            { c: 3, proto: tc(5, 1, 3), paras: lines(wk.std).map(function (u) { return { t: u, cp: CP9 }; }) },
            { c: 4, proto: tc(5, 1, 4), paras: meth, pproto: K.firstP(tc(5, 1, 4)) },
            { c: 5, proto: tc(5, 1, 5), paras: focus }
          ] });
        });
        if (totalRow) {
          rows.push({ min: 1500, cells: [
            { c: 0, cs: 4, proto: tc(11, 2, 0), paras: [pl.sem + '학기 디지털 기반 수업(에듀테크) 시수'] },
            { c: 4, proto: tc(11, 2, 4), paras: ['(' + fmtNum(pl.eduHours || 0) + ')/(' + fmtNum(pl.totalHours || 0) + ')'] },
            { c: 5, proto: tc(11, 2, 5), paras: [''] }
          ] });
        }
        return K.buildTable(K.tblOf(P[5]), MW, rows);
      }
      function part1(pl) {
        var out = [heading(2, pl.subject, false)];
        (pl.months || []).forEach(function (mo, i, arr) {
          var p = wrap(5, monthTable(mo, i === arr.length - 1, pl), false);
          var done = false;
          kids(p, 'hp:run').forEach(function (run) {
            if (done) return;
            kids(run, 'hp:t').forEach(function (t) { if (!done && /월/.test(t.textContent)) { while (t.firstChild) t.removeChild(t.firstChild); t.appendChild(doc.createTextNode(mo.label || (mo.m + '월'))); done = true; } });
          });
          out.push(p);
          out.push(T(6));
        });
        return out;
      }

      /* ---------- 2. 평가의 목적 / 기본 방향과 방침 ---------- */
      function part2(pl) {
        var out = [heading(13, pl.subject, true), T(14)];
        var g = pl.goal || {};
        if (g.intro) out.push(K.makeP(P[15], '  ' + g.intro));
        out.push(T(16));
        (g.items || []).forEach(function (it, i) { out.push(K.makeP(P[17 + Math.min(i, 5)], '  ' + (ORD[i] || (i + 1) + '번째') + ', ' + it)); });
        var p24 = T(24); p24.setAttribute('pageBreak', '1');
        out.push(p24, T(25));
        (pl.dir || []).forEach(function (d, i) { out.push(K.makeP(P[26], '  ' + (i + 1) + '. ' + d)); });
        out.push(T(32), T(33));
        (pl.pol || []).forEach(function (d, i) { out.push(K.makeP(P[34], (i + 1) + '. ' + d)); });
        return out;
      }

      /* ---------- 3. 성취기준 및 성취수준 ---------- */
      function levelRows(levels) {
        var res = [];
        levels.forEach(function (l) { var t = (l.text || '').trim(); if (!t && res.length) res[res.length - 1].span++; else res.push({ lv: l.lv, text: t, span: 1 }); });
        return res;
      }
      function stdTable(area) {
        var rows = [{ cells: [{ c: 0, proto: tc(46, 0, 0), header: true }, { c: 1, cs: 2, proto: tc(46, 0, 1), header: true }] }];
        area.standards.forEach(function (s) {
          var lv = s.levels, n = lv.length, groups = levelRows(lv), gi = 0, used = 0;
          lv.forEach(function (l, i) {
            var cells = [];
            if (i === 0) cells.push({ c: 0, rs: n, proto: tc(46, 1, 0), paras: ['[' + s.code + '] ' + s.text] });
            cells.push({ c: 1, proto: tc(46, 1, 1), paras: [{ t: l.lv, cp: 92 }] });
            if (i === used) { var g = groups[gi++]; cells.push({ c: 2, rs: g.span, proto: tc(46, 1, 2), paras: [g.text] }); used += g.span; }
            rows.push({ cells: cells });
          });
        });
        return K.buildTable(K.tblOf(P[46]), [11286, 3621, 37854], rows);
      }
      function semTable(sem) {
        var rows = [{ cells: [{ c: 0, cs: 3, proto: tc(52, 0, 0), header: true }] }];
        sem.scale.forEach(function (L) {
          CAT3.forEach(function (cat, k) {
            var cells = [];
            if (k === 0) cells.push({ c: 0, rs: 3, proto: tc(52, 1, 0), paras: [L] });
            cells.push({ c: 1, proto: tc(52, 1 + k, 1), paras: [{ t: cat, cp: CP9 }] });
            cells.push({ c: 2, proto: tc(52, 1, 2), paras: lines(((sem.rows || {})[L] || {})[cat] || '').map(function (x) { return { t: x, cp: CP9 }; }) });
            rows.push({ cells: cells });
          });
        });
        return K.buildTable(K.tblOf(P[52]), [2624, 5548, 44602], rows);
      }
      function minTable(mn) {
        var rows = [{ cells: [
          { c: 0, proto: tc(57, 0, 0), header: true },
          { c: 1, cs: 2, proto: tc(57, 0, 1), header: true, paras: ['영역별 성취수준 (' + mn.level + ')'] },
          { c: 3, proto: tc(57, 0, 3), header: true, paras: ['성취기준별 성취수준 (' + mn.level + ')'] },
          { c: 4, proto: tc(57, 0, 4), header: true }
        ] }];
        var catLabel = ['지식･이해', '과정･기능', '가치･태도'];
        mn.areas.forEach(function (a, ai) {
          var R = ai === 0 ? { area: [1, 0], c1: [1, 1], c2: [1, 2], c3: [1, 3], m0: [1, 4] } : { area: [10, 0], c1: [10, 1], c2: [10, 2], c3: [10, 3], m0: [10, 4] };
          var mp = (a.minimum_performance || []).filter(Boolean);
          var n = Math.max(3, mp.length), k3 = spread(n, 3), catStart = [0, k3[0], k3[0] + k3[1]];
          for (var r = 0; r < n; r++) {
            var cells = [];
            if (r === 0) cells.push({ c: 0, rs: n, proto: tc(57, R.area[0], R.area[1]), paras: ['[' + a.code + ']', a.area] });
            var ci = catStart.indexOf(r);
            if (ci >= 0) {
              var pr1 = ci === 0 ? R.c1 : (ci === 1 ? [3, 1] : [6, 1]), pr2 = ci === 0 ? R.c2 : (ci === 1 ? [3, 2] : [6, 2]), al = a.area_level || {};
              cells.push({ c: 1, rs: k3[ci], proto: tc(57, pr1[0], pr1[1]), paras: [catLabel[ci]] });
              cells.push({ c: 2, rs: k3[ci], proto: tc(57, pr2[0], pr2[1]), paras: [{ t: al[catLabel[ci]] || al[CAT3[ci]] || '', cp: 8 }] });
            }
            if (r === 0) cells.push({ c: 3, rs: n, proto: tc(57, R.c3[0], R.c3[1]), paras: (a.standard_level || []).map(function (x) { return { t: x, cp: 8 }; }) });
            if (r < mp.length || (mp.length === 0 && r === 0)) {
              var span = (r === mp.length - 1 || mp.length === 0) ? n - r : 1;
              var mpr = r === 0 ? R.m0 : (r + span >= n ? [9, 4] : [2, 4]);
              cells.push({ c: 4, rs: span, proto: tc(57, mpr[0], mpr[1]), paras: [{ t: mp[r] || '', cp: 8 }] });
            }
            rows.push({ cells: cells });
          }
        });
        return K.buildTable(K.tblOf(P[57]), [5100, 2975, 14027, 16435, 14450], rows);
      }
      function part3(pl) {
        var out = [heading(43, pl.subject, true), T(44)];
        (pl.areas || []).forEach(function (a, i) {
          out.push(K.makeP(P[45], ' ' + (i + 1) + '. ' + (a.title || '')));
          out.push(wrap(46, stdTable(a), false));
          out.push(T(47));
        });
        out.push(T(51));
        out.push(wrap(52, semTable(pl.semLevels), false));
        if (pl.minimum && pl.minimum.areas && pl.minimum.areas.length) {
          out.push(T(53), T(54));
          var p55 = T(55); K.replaceText(p55, '40%', (pl.minimum.rate || 40) + '%'); out.push(p55);
          out.push(T(56));
          out.push(wrap(57, minTable(pl.minimum), false));
        }
        return out;
      }

      /* ---------- 4. 평가의 종류와 반영 비율 ---------- */
      function part4(pl) {
        var exams = pl.exams || [], perf = pl.perf || [];
        var used = exams.filter(function (e) { return !e.skip; });
        var E = used.length, Pn = perf.length;
        var examTot = used.reduce(function (a, e) { return a + Number(e.pct || 0); }, 0);
        var perfTot = perf.reduce(function (a, e) { return a + Number(e.pct || 0); }, 0);
        var essTot = used.reduce(function (a, e) { return a + Number(e.pct || 0) * Number(e.ess || 0) / 100; }, 0) + perf.reduce(function (a, e) { return a + Number(e.essayPct || 0); }, 0);
        var codes = function (l) { return (l || []).map(function (c) { return /^\[/.test(c) ? c : '[' + c + ']'; }); };
        var bullets = function (l) { return (l || []).map(function (e) { return /^[•·∙]/.test(e) ? e : '• ' + e; }); };
        var rank = function (i) { var k = (pl.tie || []).indexOf(i); return k >= 0 ? (k + 1) + '순위' : '·'; };
        var rows, colW, W, totW = 5290;
        var r = function () { return { cells: [] }; };
        if (E > 0) {
          W = 53162;
          var ex = [exams[0] || { name: '1차', skip: true }, exams[1] || { name: '2차', skip: true }];
          colW = [6139, 4484, 4485, 4484, 4485].concat(spread(W - 6139 - 17938 - totW, Pn)).concat([totW]);
          var tc0 = 5 + Pn;
          rows = [r(), r(), r(), r(), r(), r(), r(), r(), r(), r()];
          ['평가 종류', '반영비율', '시기/영역', null, '영역 만점(반영비율)', '논술형 평가반영비율', '성취기준', '평가 요소', '평가 시기', '동점자 처리 우선순위']
            .forEach(function (t, i) { if (t) rows[i].cells.push({ c: 0, rs: i === 2 ? 2 : 1, proto: tc(61, i === 9 ? 8 : i, 0), paras: [t] }); });
          rows[0].cells.push({ c: 1, cs: 4, proto: tc(61, 0, 1), paras: ['정기시험'] });
          rows[1].cells.push({ c: 1, cs: 4, proto: tc(61, 1, 1), paras: [fmtNum(examTot) + '%'] });
          ex.forEach(function (e, k) {
            var c = 1 + 2 * k, pct = e.skip ? 0 : Number(e.pct || 0), sp = pct * Number(e.sel || 0) / 100, ep = pct * Number(e.ess || 0) / 100;
            rows[2].cells.push({ c: c, cs: 2, proto: tc(61, 2, 1), paras: [(e.name || (k + 1) + '차') + '(' + fmtNum(pct) + '%)'] });
            rows[3].cells.push({ c: c, proto: tc(61, 3, 1), paras: ['선택형'] }, { c: c + 1, proto: tc(61, 3, 2), paras: ['논술형'] });
            if (e.skip) {
              rows[4].cells.push({ c: c, cs: 2, rs: 3, proto: tc(64, 4, 1), paras: ['미실시'] });
              rows[7].cells.push({ c: c, cs: 2, proto: tc(64, 7, 1), paras: ['·'] });
              rows[8].cells.push({ c: c, cs: 2, proto: tc(64, 8, 1), paras: ['·'] });
            } else {
              rows[4].cells.push({ c: c, proto: tc(61, 4, 1), paras: [fmtNum(e.sel) + '점', '(' + fmtNum(sp) + '%)'] }, { c: c + 1, proto: tc(61, 4, 2), paras: [fmtNum(e.ess) + '점', '(' + fmtNum(ep) + '%)'] });
              rows[5].cells.push({ c: c, cs: 2, proto: tc(61, 5, 1), paras: [ep ? fmtNum(ep) + '%' : '·'] });
              rows[6].cells.push({ c: c, cs: 2, proto: tc(61, 6, 1), paras: codes(e.stds) });
              rows[7].cells.push({ c: c, cs: 2, proto: tc(61, 7, 1), paras: bullets(e.elems) });
              rows[8].cells.push({ c: c, cs: 2, proto: tc(61, 8, 1), paras: [e.when || ''] });
            }
            rows[9].cells.push({ c: c, cs: 2, proto: tc(61, 8, 1), paras: ['·'] });
          });
          rows[0].cells.push({ c: 5, cs: Math.max(Pn, 1), proto: tc(61, 0, 5), paras: ['수행평가'] });
          rows[1].cells.push({ c: 5, cs: Math.max(Pn, 1), proto: tc(61, 1, 5), paras: [fmtNum(perfTot) + '%'] });
          perf.forEach(function (p, k) {
            var c = 5 + k;
            rows[2].cells.push({ c: c, rs: 2, proto: tc(61, 2, 5), paras: [p.name] });
            rows[4].cells.push({ c: c, proto: tc(61, 4, 5), paras: [fmtNum(p.pct) + '점(' + fmtNum(p.pct) + '%)'] });
            rows[5].cells.push({ c: c, proto: tc(61, 5, 5), paras: [Number(p.essayPct) ? fmtNum(p.essayPct) + '%' : '·'] });
            rows[6].cells.push({ c: c, proto: tc(61, 6, 5), paras: codes(p.stds) });
            rows[7].cells.push({ c: c, proto: tc(61, 7, 5), paras: bullets(p.elems) });
            rows[8].cells.push({ c: c, proto: tc(61, 8, 5), paras: [p.when || ''] });
            rows[9].cells.push({ c: c, proto: tc(61, 8, 5), paras: [rank(k)] });
          });
          ['합계', '100%', '', null, '100%', fmtNum(essTot) + '%', '', '', '', ''].forEach(function (t, i) { if (t !== null) rows[i].cells.push({ c: tc0, rs: i === 2 ? 2 : 1, proto: tc(61, i === 9 ? 8 : i, 7), paras: [t] }); });
        } else {
          W = 53165;
          colW = [6139, 7184].concat(spread(W - 6139 - 7184 - totW, Pn)).concat([totW]);
          rows = [r(), r(), r(), r(), r(), r(), r(), r(), r()];
          ['평가 종류', '반영비율', '시기/영역', '영역 만점(반영비율)', '논술형 평가반영비율', '성취기준', '평가 요소', '평가 시기', '동점자 처리 우선순위']
            .forEach(function (t, i) { rows[i].cells.push({ c: 0, proto: tc(67, Math.min(i, 7), 0), paras: [t] }); });
          rows[0].cells.push({ c: 1, proto: tc(67, 0, 1), paras: ['정기시험'] });
          rows[1].cells.push({ c: 1, proto: tc(67, 1, 1), paras: ['0%'] });
          rows[2].cells.push({ c: 1, rs: 4, proto: tc(67, 2, 1), paras: ['미실시'] });
          [6, 7, 8].forEach(function (i) { rows[i].cells.push({ c: 1, proto: tc(67, Math.min(i, 7), 1), paras: ['·'] }); });
          rows[0].cells.push({ c: 2, cs: Math.max(Pn, 1), proto: tc(67, 0, 2), paras: ['수행평가'] });
          rows[1].cells.push({ c: 2, cs: Math.max(Pn, 1), proto: tc(67, 1, 2), paras: [fmtNum(perfTot) + '%'] });
          perf.forEach(function (p, k) {
            var c = 2 + k;
            rows[2].cells.push({ c: c, proto: tc(67, 2, 3), paras: [p.name] });
            rows[3].cells.push({ c: c, proto: tc(67, 3, 3), paras: [fmtNum(p.pct) + '점(' + fmtNum(p.pct) + '%)'] });
            rows[4].cells.push({ c: c, proto: tc(67, 4, 3), paras: [Number(p.essayPct) ? fmtNum(p.essayPct) + '%' : '·'] });
            rows[5].cells.push({ c: c, proto: tc(67, 5, 3), paras: codes(p.stds) });
            rows[6].cells.push({ c: c, proto: tc(67, 6, 3), paras: bullets(p.elems) });
            rows[7].cells.push({ c: c, proto: tc(67, 7, 3), paras: [p.when || ''] });
            rows[8].cells.push({ c: c, proto: tc(67, 7, 3), paras: [rank(k)] });
          });
          ['합계', '100%', '', '100%', fmtNum(essTot) + '%', '', '', '', ''].forEach(function (t, i) { rows[i].cells.push({ c: 2 + Pn, proto: tc(67, Math.min(i, 7), 6), paras: [t] }); });
        }
        return [heading(59, pl.subject, true), wrap(61, K.buildTable(K.tblOf(P[E > 0 ? 61 : 67]), colW, rows), false)];
      }

      /* ---------- 5. 기준 성취율과 성취도 ---------- */
      function part5(pl) {
        var g = pl.grading || {}, out = [heading(68, pl.subject, true)];
        lines(g.sentence).forEach(function (s) { out.push(K.makeP(P[74], /^-/.test(s) ? s : '- ' + s)); });
        if (g.rows && g.rows.length) {
          var rows = [{ cells: [{ c: 0, proto: tc(71, 0, 0), header: true }, { c: 1, proto: tc(71, 0, 1), header: true }] }];
          g.rows.forEach(function (x) { rows.push({ cells: [{ c: 0, proto: tc(71, 1, 0), paras: [x[0]] }, { c: 1, proto: tc(71, 1, 1), paras: [x[1]] }] }); });
          lines(g.note).forEach(function (n) { if (n.trim()) rows.push({ cells: [{ c: 0, cs: 2, proto: tc(71, 6, 0), paras: [n] }] }); });
          out.push(wrap(71, K.buildTable(K.tblOf(P[71]), [27495, 25894], rows), false));
        }
        return out;
      }

      /* ---------- 6. 수행평가 세부기준 (한 쪽에 맞추도록 글자 크기 자동 조정) ---------- */
      var W6 = [5116, 5116, 2569, 8220, 9260, 1529, 4248, 5777, 764, 5013, 204, 5573];
      var METH = [['논술', '구술･발표', '토의･토론', '프로젝트'], ['실험･실습', '포트폴리오', '기타', null], ['교사 관찰 및 기록', '자기평가', '동료평가', null]];
      function norm(s) { return String(s || '').replace(/[·･‧]/g, '･'); }
      function perfRows(pl, a) {
        var rows = [];
        var C = function (r, c) { return tc(92, r, c); };
        rows.push({ cells: [
          { c: 0, cs: 2, proto: C(0, 0), paras: ['평가영역명'] }, { c: 2, cs: 3, proto: C(0, 2), paras: [a.name] },
          { c: 5, cs: 2, proto: C(0, 5), paras: ['영역만점'] }, { c: 7, proto: C(0, 7), paras: [fmtNum(a.full) + '점'] },
          { c: 8, cs: 2, proto: C(0, 8), paras: ['학기'] }, { c: 10, cs: 2, proto: C(0, 10), paras: [pl.sem + '학기'] }
        ] });
        rows.push({ cells: [{ c: 0, cs: 2, proto: C(1, 0), paras: ['수행과제'] },
          { c: 2, cs: 10, proto: C(1, 2), paras: lines(a.tasks).filter(Boolean).map(function (t) { return /^[•·∙]/.test(t) ? t : '• ' + t; }) }] });
        rows.push({ cells: [{ c: 0, cs: 2, proto: C(2, 0), paras: ['성취기준'] }, { c: 2, cs: 10, proto: C(2, 2), paras: ['성취기준별 성취수준'] }] });
        var cpStd = HK.cpAt('118', 900);
        (a.standards || []).forEach(function (s) {
          var lv = s.levels, groups = levelRows(lv), gi = 0, used = 0;
          lv.forEach(function (l, i) {
            var cells = [];
            if (i === 0) cells.push({ c: 0, cs: 2, rs: lv.length, proto: C(3, 0), paras: ['[' + s.code + '] ' + s.text], cp: cpStd });
            cells.push({ c: 2, proto: C(3, 2), paras: [l.lv], cp: cpStd });
            if (i === used) { var g = groups[gi++]; cells.push({ c: 3, cs: 9, rs: g.span, proto: C(3, 3), paras: [g.text], cp: cpStd }); used += g.span; }
            rows.push({ cells: cells });
          });
        });
        var chosen = (a.methods || []).map(norm), colsAt = [[2, 2], [4, 2], [6, 3], [9, 3]];
        METH.forEach(function (line, li) {
          var cells = [];
          if (li === 0) cells.push({ c: 0, cs: 2, rs: 3, proto: C(8, 0), paras: ['평가방법'] });
          line.forEach(function (m, k) {
            var txt = '';
            if (m) { txt = (chosen.indexOf(norm(m)) >= 0 ? '■ ' : '□ ') + m; if (m === '기타' && a.methodEtc && chosen.indexOf('기타') >= 0) txt += '(' + a.methodEtc + ')'; }
            cells.push({ c: colsAt[k][0], cs: colsAt[k][1], proto: C(8 + li, colsAt[k][0]), paras: [{ t: txt, cp: 1 }] });
          });
          rows.push({ cells: cells });
        });
        rows.push({ cells: [{ c: 0, cs: 2, proto: C(11, 0), paras: ['학생 유의사항'] }, { c: 2, cs: 10, rs: 2, proto: C(11, 2), paras: lines(a.notice).filter(Boolean) }] });
        rows.push({ cells: [{ c: 0, proto: C(12, 0), paras: ['AI 사용'] }, { c: 1, proto: C(12, 1), paras: [a.ai ? '사용' : '미사용'] }] });
        if (a.ideas && a.ideas.length) rows.push({ cells: [{ c: 0, cs: 2, proto: C(13, 0), paras: [a.ideasLabel || '핵심 성취 아이디어'] }, { c: 2, cs: 10, proto: C(13, 2), paras: a.ideas.map(function (x) { return '∙' + x; }) }] });
        rows.push({ cells: [{ c: 0, cs: 2, proto: C(14, 0), paras: ['평가요소'] }, { c: 2, cs: 9, proto: C(14, 2), paras: ['수행수준(채점기준)'] }, { c: 11, proto: C(14, 11), paras: [a.scale ? '척도' : '배점'] }] });
        var mixed = a.elements.some(function (e) { return e.essay; }) && a.elements.some(function (e) { return !e.essay; });
        var baseSum = 0;
        function levelCells(levels, startCells) {
          levels.forEach(function (l, i) {
            var cells = i === 0 ? startCells : [], isBase = !a.scale && i === levels.length - 1, txt = l.text || '';
            if (isBase && !/\(기본점수\)\s*$/.test(txt)) txt += '(기본점수)';
            if (isBase) baseSum += Number(l.score || 0);
            cells.push({ c: 2, cs: 9, proto: C(isBase ? 17 : 15, 2), paras: [{ t: txt, cp: 64 }] });
            cells.push({ c: 11, proto: C(15, 11), paras: [{ t: String(l.score == null ? '' : l.score), cp: 64 }] });
            rows.push({ cells: cells });
          });
        }
        a.elements.forEach(function (e) {
          var head = [{ t: e.name + (a.scale ? '' : '(' + fmtNum(e.score) + '점)'), cp: 64 }];
          if (e.essay && mixed) head.push({ t: '<논술형>', cp: 64 });
          if (e.subs && e.subs.length) {
            var tot = e.subs.reduce(function (s, x) { return s + x.levels.length; }, 0);
            e.subs.forEach(function (sb, si) {
              var start = [];
              if (si === 0) start.push({ c: 0, rs: tot, proto: C(25, 0), paras: head });
              start.push({ c: 1, rs: sb.levels.length, proto: C(25, 1), paras: [{ t: sb.name, cp: 64 }] });
              levelCells(sb.levels, start);
            });
          } else levelCells(e.levels, [{ c: 0, cs: 2, rs: e.levels.length, proto: C(20, 0), paras: head }]);
        });
        if (!a.scale) {
          rows.push({ cells: [{ c: 0, cs: 11, proto: C(32, 0), paras: ['기본점수'] }, { c: 11, proto: C(32, 11), paras: [fmtNum(baseSum)] }] });
          rows.push({ cells: [{ c: 0, cs: 11, proto: C(33, 0), paras: ['장기 미인정 결석자'] }, { c: 11, proto: C(33, 11), paras: [fmtNum(baseSum - 1)] }] });
        }
        return rows;
      }
      var FIT = 70500; // 제목 한 줄을 뺀 한 쪽 표 높이 목표(여유 포함)
      var SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.72];
      function perfTable(pl, a) {
        var base = perfRows(pl, a), protoTbl = K.tblOf(P[92]);
        base.forEach(function (row) { row.cells.forEach(function (c) { c._base = K.resolve(c); }); });
        var pick = null, info = [];
        for (var i = 0; i < SCALES.length; i++) {
          var s = SCALES[i];
          base.forEach(function (row) { row.cells.forEach(function (c) { c._paras = K.scaleParas(c._base, s); }); });
          var L = K.layout(protoTbl, W6, base);
          info.push([s, L.total]);
          if (L.total <= FIT) { pick = { s: s, L: L }; break; }
        }
        if (!pick) { // 한 쪽에 안 들어가면 읽기 좋은 크기(90%)로 두고 다음 쪽으로 넘김
          base.forEach(function (row) { row.cells.forEach(function (c) { c._paras = K.scaleParas(c._base, 0.9); }); });
          pick = { s: 0.9, L: K.layout(protoTbl, W6, base), over: true };
        }
        var t = K.buildTable(protoTbl, W6, base, { layout: pick.L });
        t._fit = { scale: pick.s, height: pick.L.total, over: !!pick.over };
        return t;
      }
      function part6(pl, report) {
        var out = [heading(88, pl.subject, true)];
        (pl.perfDetail || []).forEach(function (a, i) {
          out.push(K.makeP(P[91], { runs: [{ t: (i + 1) + '. ' + a.name, cp: 113 }], pb: i > 0 }));
          var t = perfTable(pl, a);
          report.push({ subject: pl.subject, area: a.name, scale: t._fit.scale, pages: t._fit.over ? '2쪽 이상' : '1쪽', mm: Math.round(t._fit.height / 283.465) });
          out.push(wrap(92, t, false));
        });
        return out;
      }

      /* ---------- 7. 정의적 능력 평가 ---------- */
      function part7(pl) {
        var rows = [
          { cells: [{ c: 0, rs: 2, proto: tc(101, 0, 0), header: true }, { c: 1, cs: 2, proto: tc(101, 0, 1), header: true }] },
          { cells: [{ c: 1, proto: tc(101, 1, 1), header: true }, { c: 2, proto: tc(101, 1, 2), header: true }] }
        ];
        (pl.affective || []).forEach(function (x) {
          rows.push({ cells: [{ c: 0, proto: tc(101, 2, 0), paras: lines(x.elem) }, { c: 1, proto: tc(101, 2, 1), paras: lines(x.stds) }, { c: 2, proto: tc(101, 2, 2), paras: lines(x.method) }] });
        });
        return [heading(100, pl.subject, true), wrap(101, K.buildTable(K.tblOf(P[101]), [19005, 17193, 17193], rows), false)];
      }

      /* ---------- 8·9·10. 공통 문구 ---------- */
      function commonLines(arr, map) {
        var out = [], firstL0 = true;
        lines(arr).forEach(function (s) {
          if (!s.trim()) return;
          var k;
          if (/^[가-힣]\.\s/.test(s)) { k = 'L0'; if (!firstL0 && map.gap != null) out.push(T(map.gap)); firstL0 = false; }
          else if (/^\d+\.\s/.test(s)) k = 'L1';
          else if (/^※/.test(s)) k = 'note';
          else if (/^[가-힣]\)\s/.test(s)) k = 'L2';
          else k = 'L1';
          var m = map[k]; out.push(K.makeP(P[m[0]], m[1] + s));
        });
        return out;
      }
      function part8to10(pl) {
        var out = [heading(104, pl.subject, true)];
        out = out.concat(commonLines(pl.c8, { L0: [106, ''], L1: [115, ''], L2: [130, ' '], note: [122, '    '] }));
        out.push(heading(113, pl.subject, true));
        out = out.concat(commonLines(pl.c9, { L0: [114, ' '], L1: [115, ''], L2: [130, ' '], note: [122, '    '] }));
        out.push(heading(133, pl.subject, true));
        out = out.concat(commonLines(pl.c10, { L0: [134, ''], L1: [136, '  '], L2: [130, ' '], note: [122, '    '], gap: 137 }));
        return out;
      }

      /* 쪽수 추정: 강제 쪽 나눔 사이 구간마다 높이를 더해 쪽으로 나눈다 */
      var PAGE_EFF = PAGE_BODY * 0.95, BODY_W = 53858;
      function estPages(ps) {
        var pages = 0, h = 0;
        ps.forEach(function (p, i) {
          if (i > 0 && p.getAttribute('pageBreak') === '1') { pages += Math.max(1, Math.ceil(h / PAGE_EFF)); h = 0; }
          h += K.domParaH(p, BODY_W);
        });
        return pages + Math.max(1, Math.ceil(h / PAGE_EFF));
      }
      /* 표지 + 목차 */
      function setParaText(p, text) {
        var runs = kids(p, 'hp:run').filter(function (r) { return kids(r, 'hp:t').some(function (t) { return t.textContent.trim(); }); });
        if (!runs.length) return;
        runs.forEach(function (r, i) { kids(r, 'hp:t').forEach(function (t) { while (t.firstChild) t.removeChild(t.firstChild); if (i === 0) t.appendChild(doc.createTextNode(cleanText(text))); }); });
      }
      function textOf(p) { return all(p, 'hp:t').map(function (t) { return t.textContent; }).join(''); }
      function coverParas(o, entries) {
        var cp = cover.paras.map(function (p) { return p.cloneNode(true); });
        var ti = cp.findIndex(function (p) { return p.getAttribute('columnBreak') === '1'; });
        if (ti < 0) ti = cp.length;
        var front = cp.slice(0, ti), tocHead = cp[ti], rest = cp.slice(ti + 1);
        var csec = all(front[0], 'hp:secPr')[0];
        if (csec) csec.parentNode.replaceChild(all(P[0], 'hp:secPr')[0].cloneNode(true), csec);
        all(front[0], 'hp:pageNum').forEach(function (e) { rm(e.parentNode); });
        front.forEach(function (p) {
          var t = textOf(p);
          if (/\d{4}학년도/.test(t) && !all(p, 'hp:tbl').length) setParaText(p, '  ' + o.year + '학년도 ' + o.sem + '학기');
          else if (o.dept && t.trim() === '교육연구부') setParaText(p, o.dept);
        });
        if (o.school) front.forEach(function (p) { all(p, 'hp:t').forEach(function (t) { if (t.textContent.trim() === '정왕고등학교') { while (t.firstChild) t.removeChild(t.firstChild); t.appendChild(doc.createTextNode(o.school)); } }); });
        var out = front.slice();
        if (!tocHead) return out;
        out.push(tocHead);
        var entryProto = rest.filter(function (p) { return all(p, 'hp:tab').length; })[0];
        var blank = rest.filter(function (p) { return !textOf(p).trim(); })[0];
        if (blank) { out.push(blank.cloneNode(true), blank.cloneNode(true)); }
        if (entryProto) {
          var tabProto = all(entryProto, 'hp:tab')[0], runProto = kid(entryProto, 'hp:run');
          entries.forEach(function (e) {
            var p = entryProto.cloneNode(false), r = runProto.cloneNode(false), t = doc.createElementNS(HP, 'hp:t');
            t.appendChild(doc.createTextNode(cleanText(e.name)));
            t.appendChild(tabProto.cloneNode(false));
            t.appendChild(doc.createTextNode(String(e.page)));
            r.appendChild(t); p.appendChild(r);
            p.setAttribute('pageBreak', '0'); p.setAttribute('columnBreak', '0');
            out.push(p);
          });
        }
        return out;
      }
      var lastReport = [], lastPages = [];
      async function build(plans, o) {
        if (!Array.isArray(plans)) plans = [plans];
        o = o || {};
        var withCover = !!(o.cover && cover);
        lastReport = []; lastPages = [];
        var rootClone = doc.documentElement.cloneNode(false), paras = [], start = 1;
        var parts = plans.map(function (pl, i) {
          var mode = i === 0 ? (withCover ? 'afterCover' : 'first') : 'next';
          var ps = [].concat(partHead(pl, mode), part1(pl), part2(pl), part3(pl), part4(pl), part5(pl), part6(pl, lastReport), part7(pl), part8to10(pl));
          var est = estPages(ps), key = pl.grade + '|' + pl.subject;
          var n = (o.pageCounts && +o.pageCounts[key]) || est;
          lastPages.push({ grade: pl.grade, subject: pl.subject, estimated: est, pages: n, start: start });
          start += n;
          return ps;
        });
        if (withCover) paras = coverParas({ year: plans[0].year, sem: plans[0].sem, dept: o.dept, school: o.school }, lastPages.map(function (x) { return { name: x.subject, page: x.start }; }));
        parts.forEach(function (ps) { paras = paras.concat(ps); });
        paras.forEach(function (p) { rootClone.appendChild(p); });
        var pl0 = plans[0];
        var title = plans.length === 1 ? pl0.year + '학년도 ' + pl0.grade + '학년 ' + pl0.sem + '학기 ' + pl0.subject + ' 교수·학습 및 평가 운영 계획' : pl0.year + '학년도 ' + pl0.sem + '학기 교수·학습 및 평가 운영 계획(통합본)';
        var files = fixCommon(title);
        files['Contents/section0.xml'] = serialize(rootClone);
        files['Contents/header.xml'] = HK.out(headXml);
        files['Preview/PrvText.txt'] = plainText(paras.slice(0, 60));
        var extra = [];
        if (withCover) {
          var items = '';
          Object.keys(cover.imgs).forEach(function (k) { var im = cover.imgs[k]; extra.push({ name: im.path, bytes: im.bytes }); items += '<opf:item id="' + im.id + '" href="' + im.path + '" media-type="image/' + im.ext.toLowerCase() + '" isEmbeded="1"/>'; });
          var hpf = files['Contents/content.hpf'];
          files['Contents/content.hpf'] = function (s) { return hpf(s).replace('</opf:manifest>', items + '</opf:manifest>'); };
        }
        return packZip(zip, files, ['Preview/PrvImage.png'], extra);
      }
      return { build: build, report: function () { return lastReport; }, pages: function () { return lastPages; }, hasCover: !!cover };
    }

    /* =================================================================
       학년별 가정통신문
       ================================================================= */
    async function loadNotice(buf) {
      var zip = await JSZip.loadAsync(buf);
      var secXml = await zip.file('Contents/section0.xml').async('string');
      var headXml = await zip.file('Contents/header.xml').async('string');
      var doc = new DOMParserC().parseFromString(secXml, 'application/xml');
      cleanSection(doc);
      var top = elems(doc.documentElement).filter(function (e) { return e.nodeName === 'hp:p'; });
      if (top.length < 3) throw new Error('가정통신문 양식 구조가 예상과 다릅니다.');
      return noticeBuilder(zip, doc, top, headXml);
    }

    function noticeBuilder(zip, doc, top, headXml) {
      var HK = headerKit(headXml), K = kit(doc, HK);
      // 원본: 쪽 전체를 둘러싼 큰 상자(1x1 표) 안에 본문. 내용이 많으면 상자를 쪽마다 하나씩 만든다.
      var bodyRunTables = all(top[2], 'hp:tbl').filter(function (t) { return t.parentNode.parentNode === top[2]; });
      var box = bodyRunTables[0], titleTbl = bodyRunTables[1];
      var inner = kids(kid(all(box, 'hp:tc')[0], 'hp:subList'), 'hp:p');
      function findP(re) { for (var i = 0; i < inner.length; i++) if (re.test(all(inner[i], 'hp:t').map(function (t) { return t.textContent; }).join(''))) return inner[i]; return null; }
      var pDear = findP(/학부모님께/), pGreet = findP(/정왕교육에/), pH1 = findP(/^1\./);
      var pBullet = findP(/^∙\s*AI는/), pDate = findP(/^\d{4}\.\s*\d/), pBoss = findP(/학교장/);
      var pTbl = inner.filter(function (p) { return all(p, 'hp:tbl').length; })[0];
      var evalTbl = K.tblOf(pTbl), TCm = K.tcMap(evalTbl);
      var pBlank = inner.filter(function (p) { return !all(p, 'hp:t').some(function (t) { return t.textContent.trim(); }) && !all(p, 'hp:tbl').length; })[0];
      function C(r, c) { return TCm[r + ',' + c]; }
      // 쪽 크기: 본문 높이 = 용지 - 위·아래 여백
      var pm = all(top[0], 'hp:pagePr')[0], mg = kid(pm, 'hp:margin');
      var BODY_H = (+pm.getAttribute('height')) - (+mg.getAttribute('top')) - (+mg.getAttribute('bottom')) - (+mg.getAttribute('header')) - (+mg.getAttribute('footer'));
      var BOX1 = +kid(box, 'hp:sz').getAttribute('height');           // 첫 쪽 상자 높이(원본 그대로)
      var BOXN = Math.round(BODY_H - 900);                               // 둘째 쪽부터 상자 높이
      var boxTc = all(box, 'hp:tc')[0], bm = kid(boxTc, 'hp:cellMargin');
      var BOX_W = +kid(box, 'hp:sz').getAttribute('width');
      var INNER_W = BOX_W - (+bm.getAttribute('left')) - (+bm.getAttribute('right'));
      var PAD = (+bm.getAttribute('top')) + (+bm.getAttribute('bottom'));
      function hP(node) { return K.domParaH(node, INNER_W); }

      function colsOf(N) {
        var fixed = [8580, 2823, 2823, 2823, 2823, 2823, 2823], tail = [2649, 2529, 3416, 2827], W = 46351;
        var perfW = W - fixed.reduce(function (a, b) { return a + b; }, 0) - tail.reduce(function (a, b) { return a + b; }, 0);
        return fixed.concat(spread(perfW, N)).concat(tail);
      }
      function evalRows(subs, N) {
        var c0 = 7, cT = 7 + N;
        var h1 = { cells: [
          { c: 0, rs: 2, proto: C(0, 0), header: true }, { c: 1, cs: 3, proto: C(0, 1), header: true }, { c: 4, cs: 3, proto: C(0, 4), header: true },
          { c: 7, cs: N + 1, proto: C(0, 7), header: true }, { c: cT + 1, rs: 2, proto: C(0, 12), header: true },
          { c: cT + 2, rs: 2, proto: C(0, 13), header: true }, { c: cT + 3, rs: 2, proto: C(0, 14), header: true }
        ] };
        var h2 = { cells: [] };
        [1, 2, 3, 4, 5, 6].forEach(function (c) { h2.cells.push({ c: c, proto: C(1, c), header: true }); });
        for (var k = 0; k < N; k++) h2.cells.push({ c: c0 + k, proto: C(1, k === 0 ? 7 : 8), header: true, paras: [{ t: '영역' + (k + 1), cp: 16 }] });
        h2.cells.push({ c: cT, proto: C(1, 11), header: true });
        var rows = [h1, h2];
        subs.forEach(function (s, i) {
          var R = i === subs.length - 1 ? 11 : 2;
          var cells = [{ c: 0, proto: C(R, 0), paras: [s.subject + '(' + s.credits + ')'] }];
          s.exams.forEach(function (e, k) {
            var b = 1 + 3 * k;
            cells.push({ c: b, proto: C(R, 1), paras: [e.used ? fmtNum(e.selPct) : '-'] }, { c: b + 1, proto: C(R, 2), paras: [e.used ? fmtNum(e.essPct) : '-'] }, { c: b + 2, proto: C(R, 3), paras: [e.used ? fmtNum(e.totPct) : '-'] });
          });
          for (var k2 = 0; k2 < N; k2++) cells.push({ c: c0 + k2, proto: C(R, k2 === 0 ? 7 : 8), paras: [s.perf[k2] ? fmtNum(s.perf[k2].pct) : '-'] });
          cells.push({ c: cT, proto: C(R, 11), paras: [fmtNum(s.perfTot)] });
          cells.push({ c: cT + 1, proto: C(R, 12), paras: [fmtNum(s.essTot)] });
          cells.push({ c: cT + 2, proto: C(R, 13), paras: s.split === '이수(P)' ? ['이수(P)'] : [s.split, '(' + s.scale + ')'] });
          cells.push({ c: cT + 3, proto: C(R, 14), paras: [{ t: s.ai ? '○' : '', cp: 36 }] });
          rows.push({ cells: cells });
        });
        return { rows: rows, head: 2, colW: colsOf(N) };
      }
      function areaRows(subs, N) {
        var W = 46351, first = 8580, colW = [first].concat(spread(W - first, N));
        var rows = [{ cells: [{ c: 0, proto: C(0, 0), header: true, paras: [{ t: '과목', cp: 21 }] }] }];
        for (var k = 0; k < N; k++) rows[0].cells.push({ c: 1 + k, proto: C(0, 7), header: true, paras: [{ t: '영역' + (k + 1), cp: 16 }] });
        subs.forEach(function (s, i) {
          var R = i === subs.length - 1 ? 11 : 2, cells = [{ c: 0, proto: C(R, 0), paras: [s.subject] }];
          for (var k2 = 0; k2 < N; k2++) {
            var p = s.perf[k2];
            cells.push({ c: 1 + k2, proto: C(R, k2 === 0 ? 7 : 8), paras: p ? [p.name, { t: fmtNum(p.pct) + '% · ' + (p.when || ''), cp: 36 }] : ['-'] });
          }
          rows.push({ cells: cells });
        });
        return { rows: rows, head: 1, colW: colW };
      }
      function tableNode(spec) { return K.wrapTable(pTbl, K.buildTable(evalTbl, spec.colW, spec.rows, { pageBreak: 'CELL' }), false); }

      async function build(d) {
        var rootClone = doc.documentElement.cloneNode(false), out = [];
        var p0 = top[0].cloneNode(true);
        if (d.motto) K.replaceText(p0, all(p0, 'hp:t').map(function (t) { return t.textContent; }).join('').trim(), d.motto);
        out.push(p0);
        var p1 = top[1].cloneNode(true), hm = K.tcMap(all(p1, 'hp:tbl')[0]);
        K.setRunTexts(K.firstP(hm['0,3']), [d.sendDate || '']);
        if (d.dept) K.setRunTexts(K.firstP(hm['1,3']), [d.dept]);
        if (d.phone) K.setRunTexts(K.firstP(hm['2,3']), [d.phone]);
        out.push(p1);
        var tt = titleTbl.cloneNode(true);
        K.setRunTexts(K.firstP(K.tcMap(tt)['0,1']), [d.title]);
        var pt = top[2].cloneNode(false), run = kid(top[2], 'hp:run').cloneNode(false);
        run.appendChild(tt); pt.appendChild(run); out.push(pt);

        /* --- 상자 안에 넣을 내용을 쪽 단위로 나눈다 --- */
        var pages = [[]], used = 0;
        function cap() { return ((pages.length === 1 ? BOX1 : BOXN) - PAD) * 0.96; }
        function room() { return cap() - used; }
        function newPage() { pages.push([]); used = 0; }
        function put(nodes) { var h = nodes.reduce(function (a, n) { return a + hP(n); }, 0); if (h > room() && used > 0) newPage(); nodes.forEach(function (n) { pages[pages.length - 1].push(n); }); used += h; }
        function putTable(heading, make, subs, N, after) {
          var full = make(subs, N), L = K.layout(evalTbl, full.colW, full.rows);
          var headH = 0, k; for (k = 0; k < full.head; k++) headH += L.rows[k];
          var rowH = L.rows.slice(full.head), i = 0, first = true, hh = heading ? hP(heading) : 0;
          while (i < subs.length) {
            var need = (first ? hh : 0) + headH + rowH[i] + 600;
            if (need > room() && used > 0) newPage();
            var avail = room() - (first ? hh : 0) - headH - 600, j = i, sum = 0;
            while (j < subs.length && (j === i || sum + rowH[j] <= avail)) { sum += rowH[j]; j++; }
            if (first && heading) { pages[pages.length - 1].push(heading); used += hh; }
            var spec = make(subs.slice(i, j), N), node = tableNode(spec);
            pages[pages.length - 1].push(node); used += headH + sum + 600;
            i = j; first = false;
            if (i < subs.length) newPage();
          }
          if (after) put(after);
        }
        var N1 = Math.max(4, d.subjects.reduce(function (m, s) { return Math.max(m, s.perf.length); }, 0));
        var N2 = Math.max(1, d.subjects.reduce(function (m, s) { return Math.max(m, s.perf.length); }, 0));
        put([K.makeP(pBlank, ''), K.makeP(pDear, { t: '학부모님께', cp: 19 })].concat(lines(d.greeting).map(function (g) { return K.makeP(pGreet, { t: '  ' + g.trim(), cp: 20 }); })).concat([K.makeP(pBlank, '')]));
        var n = 1;
        putTable(K.makeP(pH1, { t: (n++) + '. ' + d.year + '학년도 ' + d.grade + '학년 ' + d.sem + '학기 평가 운영 계획', cp: 28 }), evalRows, d.subjects, N1,
          d.note1 ? [K.makeP(pBullet, { t: d.note1, cp: 36 })] : null);
        if (d.showAreas !== false) {
          put([K.makeP(pBlank, '')]);
          putTable(K.makeP(pH1, { t: (n++) + '. 과목별 수행평가 영역 및 평가 시기', cp: 28 }), areaRows, d.subjects, N2,
            [K.makeP(pBullet, { t: d.note2 || '※ 평가 시기는 학교 사정에 따라 조정될 수 있습니다.', cp: 36 })]);
        }
        var ai = lines(d.aiNotice).filter(function (x) { return x.trim(); }).map(function (x) { return K.makeP(pBullet, { t: /^[∙·•]/.test(x) ? x : '∙ ' + x, cp: 20 }); });
        put([K.makeP(pBlank, ''), K.makeP(pH1, { t: (n++) + '. AI 사용 평가 시 유의사항', cp: 28 })].concat(ai));
        put([K.makeP(pBlank, ''), K.makeP(pDate, { t: d.dateLine || '', cp: 32 }), K.makeP(pBoss, { t: d.principal || '정왕고등학교장', cp: 33 })]);

        /* --- 쪽마다 큰 상자 하나 --- */
        pages.forEach(function (nodes, pi) {
          var bx = box.cloneNode(true), pos = kid(bx, 'hp:pos');
          pos.setAttribute('treatAsChar', '1'); pos.setAttribute('flowWithText', '1'); pos.setAttribute('vertOffset', '0'); pos.setAttribute('horzOffset', '0');
          pos.setAttribute('vertRelTo', 'PARA'); pos.setAttribute('horzRelTo', 'PARA');
          bx.setAttribute('pageBreak', 'CELL');
          var h = pi === 0 ? BOX1 : BOXN;
          kid(bx, 'hp:sz').setAttribute('height', String(h));
          var tc = all(bx, 'hp:tc')[0], sl = kid(tc, 'hp:subList');
          kid(tc, 'hp:cellSz').setAttribute('height', String(h));
          sl.setAttribute('vertAlign', 'TOP');
          kids(sl, 'hp:p').forEach(rm);
          nodes.forEach(function (nd) { sl.appendChild(nd); });
          var holder = top[2].cloneNode(false), r = kid(top[2], 'hp:run').cloneNode(false);
          r.appendChild(bx); holder.appendChild(r);
          holder.setAttribute('pageBreak', pi === 0 ? '0' : '1');
          out.push(holder);
        });
        out.forEach(function (p) { rootClone.appendChild(p); });
        var files = fixCommon(d.title + ' (' + d.grade + '학년)');
        files['Contents/section0.xml'] = serialize(rootClone);
        files['Contents/header.xml'] = HK.out(headXml);
        files['Preview/PrvText.txt'] = plainText(out);
        lastPagesN = pages.length;
        return packZip(zip, files, ['Preview/PrvImage.png']);
      }
      var lastPagesN = 0;
      return { build: build, pages: function () { return lastPagesN; } };
    }

    return { load: load, loadNotice: loadNotice };
  }
  return { create: create };
});
