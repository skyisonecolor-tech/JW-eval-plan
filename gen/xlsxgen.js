/*
 * xlsxgen.js — 교과(목)별 교수·학습 및 평가 운영 계획 심의 엑셀(ExcelJS, 브라우저/Node 공용)
 *   XlsxGen.build(ExcelJS, input) → Promise<Uint8Array>
 *   input = { year, sem, school, generatedAt, items:[{grade, subject, teachers, status, updated, warn:{p,r,y}, memo, sum}], weeks:[{m,w,range,note}] }
 *   sum = EvalSum.summarize(plan) (미제출이면 null)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XlsxGen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FONT = '맑은 고딕';
  var C = { head: 'FFE9EEF5', head2: 'FFF3F6FA', title: 'FF1F3A5F', grey: 'FF8A8A8A', ok: 'FF1E6B34', warn: 'FFB3261E', mod: 'FF9A5B00', band: 'FFFAFAF7' };
  var thin = { style: 'thin', color: { argb: 'FFB8BCC4' } }, med = { style: 'medium', color: { argb: 'FF4A5568' } };
  function colL(n) { var s = ''; n++; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function r2(v) { return Math.round(Number(v || 0) * 100) / 100; }
  function byGS(a, b) { return a.grade - b.grade || String(a.subject).localeCompare(String(b.subject), 'ko'); }
  function fill(argb) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } }; }
  function box(cell, top) { cell.border = { top: top || thin, left: thin, bottom: thin, right: thin }; }
  function headCell(cell, text, bg) {
    cell.value = text; cell.font = { name: FONT, size: 9.5, bold: true, color: { argb: 'FF1F2937' } };
    cell.fill = fill(bg || C.head); cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; box(cell);
  }
  function body(cell, v, o) {
    o = o || {};
    cell.value = v;
    cell.font = { name: FONT, size: o.size || 10, bold: !!o.bold, color: { argb: o.color || 'FF111111' } };
    cell.alignment = { horizontal: o.h || 'center', vertical: 'middle', wrapText: !!o.wrap };
    if (o.fmt) cell.numFmt = o.fmt;
    if (o.bg) cell.fill = fill(o.bg);
    box(cell, o.top);
  }
  function statusColor(s) { return s === '제출' ? C.ok : (s === '제출 후 수정됨' ? C.mod : C.grey); }
  function title(ws, text, sub, lastCol) {
    ws.mergeCells(1, 1, 1, lastCol); ws.mergeCells(2, 1, 2, lastCol);
    var a = ws.getCell(1, 1); a.value = text; a.font = { name: FONT, size: 16, bold: true, color: { argb: C.title } }; a.alignment = { horizontal: 'center', vertical: 'middle' };
    var b = ws.getCell(2, 1); b.value = sub; b.font = { name: FONT, size: 9.5, color: { argb: 'FF555555' } }; b.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    ws.getRow(1).height = 30; ws.getRow(2).height = 30;
  }
  function pageSetup(ws, rows) {
    ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 }, printTitlesRow: rows };
    ws.headerFooter = { oddFooter: '&C&8&P / &N' };
  }

  async function build(ExcelJS, inp) {
    var wb = new ExcelJS.Workbook();
    wb.creator = inp.school || '정왕고등학교'; wb.created = new Date();
    var items = inp.items.slice().sort(byGS);
    var done = items.filter(function (x) { return x.sum; });
    var N = Math.max(4, done.reduce(function (m, x) { return Math.max(m, x.sum.perf.length); }, 0));
    var nSub = items.filter(function (x) { return x.status === '제출' || x.status === '제출 후 수정됨'; }).length;
    var stamp = inp.generatedAt || '';
    var head = inp.year + '학년도 ' + inp.sem + '학기';

    /* ===== 1. 심의표 ===== */
    var ws = wb.addWorksheet('심의표', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5, zoomScale: 100 }] });
    var col = { g: 1, s: 2, u: 3, cat: 4, t: 5, e1: 6, e2: 9, p0: 12 };
    col.pT = col.p0 + N; col.tot = col.pT + 1; col.ess = col.tot + 1; col.split = col.ess + 1; col.ai = col.split + 1; col.st = col.ai + 1; col.chk = col.st + 1; col.memo = col.chk + 1;
    var last = col.memo;
    var widths = {}; widths[col.g] = 5; widths[col.s] = 17; widths[col.u] = 5; widths[col.cat] = 10; widths[col.t] = 15;
    for (var k = col.e1; k < col.p0; k++) widths[k] = 7.2;
    for (k = col.p0; k <= col.pT; k++) widths[k] = 6.8;
    widths[col.tot] = 7; widths[col.ess] = 8.5; widths[col.split] = 11; widths[col.ai] = 6.5; widths[col.st] = 11; widths[col.chk] = 12; widths[col.memo] = 34;
    for (k = 1; k <= last; k++) ws.getColumn(k).width = widths[k];
    title(ws, head + ' 교과(목)별 교수·학습 및 평가 운영 계획 심의',
      '취합 현황: 제출 ' + nSub + ' / 등록 ' + items.length + '과목' + (items.length - nSub ? ' (미제출 ' + (items.length - nSub) + ')' : '') + (stamp ? '  ·  작성 ' + stamp : '') +
      '\n※ 숫자는 학기 성적 반영 비율(%) · 점검(자동): 합계 100%, 수행평가 30% 이상, 논술형 30% 이상(예술·체육 20% 이상) · 값을 고치면 점검이 다시 계산됩니다.', last);
    ws.getRow(3).height = 4;
    var R1 = 4, R2 = 5;
    function vmerge(c, text) { ws.mergeCells(R1, c, R2, c); headCell(ws.getCell(R1, c), text); headCell(ws.getCell(R2, c), text); }
    vmerge(col.g, '학년'); vmerge(col.s, '과목'); vmerge(col.u, '단위'); vmerge(col.cat, '분류'); vmerge(col.t, '지도교사');
    [['1차 정기시험', col.e1], ['2차 정기시험', col.e2]].forEach(function (x) {
      ws.mergeCells(R1, x[1], R1, x[1] + 2); headCell(ws.getCell(R1, x[1]), x[0]);
      ['선택형', '논술형', '계'].forEach(function (t, i) { headCell(ws.getCell(R2, x[1] + i), t, C.head2); });
    });
    ws.mergeCells(R1, col.p0, R1, col.pT); headCell(ws.getCell(R1, col.p0), '수행평가');
    for (k = 0; k < N; k++) headCell(ws.getCell(R2, col.p0 + k), '영역' + (k + 1), C.head2);
    headCell(ws.getCell(R2, col.pT), '계', C.head2);
    vmerge(col.tot, '합계'); vmerge(col.ess, '논술형\n반영비율'); vmerge(col.split, '분할점수\n(성취도)'); vmerge(col.ai, '수행평가\nAI 활용');
    vmerge(col.st, '제출 상태'); vmerge(col.chk, '점검(자동)'); vmerge(col.memo, '검증 메모(웹앱)');
    ws.getRow(R1).height = 22; ws.getRow(R2).height = 22;
    var r = R2 + 1, prevG = null;
    items.forEach(function (x) {
      var s = x.sum, top = prevG !== null && prevG !== x.grade ? med : null, grey = !s;
      prevG = x.grade;
      var o = function (extra) { var b = { top: top, color: grey ? C.grey : null, fmt: '0.##' }; for (var q in extra) b[q] = extra[q]; return b; };
      body(ws.getCell(r, col.g), x.grade, o());
      body(ws.getCell(r, col.s), x.subject, o({ h: 'left', bold: true }));
      body(ws.getCell(r, col.u), s ? s.credits : (x.credits || ''), o());
      body(ws.getCell(r, col.cat), s ? s.category : (x.category || ''), o({ size: 9 }));
      body(ws.getCell(r, col.t), (x.teachers || (s && s.teachers) || []).join(', '), o({ size: 9, h: 'left', wrap: true }));
      [col.e1, col.e2].forEach(function (c, i) {
        var e = s && s.exams[i];
        if (e && e.used) {
          body(ws.getCell(r, c), e.selPct, o()); body(ws.getCell(r, c + 1), e.essPct, o());
          body(ws.getCell(r, c + 2), { formula: 'SUM(' + colL(c - 1) + r + ':' + colL(c) + r + ')', result: e.totPct }, o({ bold: true }));
        } else for (var q = 0; q < 3; q++) body(ws.getCell(r, c + q), s ? '-' : '', o({ color: C.grey }));
      });
      for (var j = 0; j < N; j++) {
        var p = s && s.perf[j];
        body(ws.getCell(r, col.p0 + j), p ? p.pct : (s ? '-' : ''), o(p ? {} : { color: C.grey }));
      }
      var rng = function (a, b) { return colL(a - 1) + r + ':' + colL(b - 1) + r; };
      if (s) {
        body(ws.getCell(r, col.pT), { formula: 'SUM(' + rng(col.p0, col.pT - 1) + ')', result: s.perfTot }, o({ bold: true }));
        body(ws.getCell(r, col.tot), { formula: 'SUM(' + colL(col.e1 + 1) + r + ',' + colL(col.e2 + 1) + r + ',' + colL(col.pT - 1) + r + ')', result: s.total }, o({ bold: true }));
        body(ws.getCell(r, col.ess), s.essTot, o());
        body(ws.getCell(r, col.split), s.split === '이수(P)' ? '이수(P)' : s.split + ' (' + s.scale + ')', o({ size: 9 }));
        body(ws.getCell(r, col.ai), s.ai ? '○' : '', o());
        var T = colL(col.tot - 1) + r, PT = colL(col.pT - 1) + r, ES = colL(col.ess - 1) + r;
        var res = Math.round(s.total * 100) / 100 !== 100 ? '합계 ' + s.total + '%' : (s.perfTot < s.perfMin ? '수행 ' + s.perfTot + '%' : (s.essTot < s.essMin ? '논술형 ' + s.essTot + '%' : 'OK'));
        body(ws.getCell(r, col.chk), { formula: 'IF(ROUND(' + T + ',2)<>100,"합계 "&' + T + '&"%",IF(' + PT + '<' + s.perfMin + ',"수행 "&' + PT + '&"%",IF(' + ES + '<' + s.essMin + ',"논술형 "&' + ES + '&"%","OK")))', result: res }, o({ bold: true, size: 9.5 }));
      } else {
        [col.pT, col.tot, col.ess, col.split, col.ai].forEach(function (c) { body(ws.getCell(r, c), '', o()); });
        body(ws.getCell(r, col.chk), '-', o());
      }
      body(ws.getCell(r, col.st), x.status, o({ color: statusColor(x.status), bold: true, size: 9.5 }));
      body(ws.getCell(r, col.memo), x.memo || '', o({ h: 'left', wrap: true, size: 9, color: x.memo ? C.warn : null }));
      ws.getRow(r).height = Math.max(22, 13 * Math.ceil(String(x.memo || '').length / 30) + 6, 13 * Math.ceil(String((x.teachers || []).join(', ')).length / 9) + 6);
      r++;
    });
    var lastRow = r - 1;
    if (lastRow > R2) {
      ws.autoFilter = { from: { row: R2, column: 1 }, to: { row: lastRow, column: last } };
      var chk = colL(col.chk - 1);
      ws.addConditionalFormatting({ ref: chk + (R2 + 1) + ':' + chk + lastRow, rules: [
        { type: 'containsText', operator: 'containsText', text: 'OK', priority: 2, style: { font: { color: { argb: C.ok } }, fill: fill('FFE6F4EA') } },
        { type: 'expression', formulae: ['AND(' + chk + (R2 + 1) + '<>"OK",' + chk + (R2 + 1) + '<>"-",' + chk + (R2 + 1) + '<>"")'], priority: 1, style: { font: { color: { argb: C.warn }, bold: true }, fill: fill('FFFDE8E6') } }
      ] });
    }
    pageSetup(ws, R1 + ':' + R2);

    /* ===== 2. 수행평가 영역 ===== */
    var w2 = wb.addWorksheet('수행평가 영역', { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
    var H2 = ['학년', '과목', '영역', '영역명', '반영\n비율(%)', '논술형\n(%)', '평가 시기', '동점자\n순위', '평가 방법', 'AI\n활용', '성취기준', '평가 요소'];
    var W2 = [5, 16, 5, 26, 7.5, 7.5, 10, 7, 24, 5.5, 34, 40];
    W2.forEach(function (w, i) { w2.getColumn(i + 1).width = w; });
    title(w2, head + ' 수행평가 영역별 현황', '과목별 수행평가 영역의 비율·시기·동점자 처리 순위·성취기준·평가 요소 (정렬·필터 사용 가능)', H2.length);
    w2.getRow(3).height = 4;
    H2.forEach(function (h, i) { headCell(w2.getCell(4, i + 1), h); });
    w2.getRow(4).height = 30;
    r = 5; var prevS = null;
    done.forEach(function (x) {
      x.sum.perf.forEach(function (p, i) {
        var top = prevS !== null && prevS !== x.subject && i === 0 ? med : null;
        var v = [x.grade, x.subject, p.no, p.name, p.pct, p.essayPct || '-', p.when, p.rank ? p.rank + '순위' : '-', (p.methods || []).join(', '), p.ai ? '○' : '', (p.stds || []).map(function (c) { return /^\[/.test(c) ? c : '[' + c + ']'; }).join(' '), (p.elems || []).join(' / ')];
        v.forEach(function (val, ci) {
          body(w2.getCell(r, ci + 1), val, { top: top, fmt: '0.##', h: [1, 3, 8, 10, 11].indexOf(ci) >= 0 ? 'left' : 'center', wrap: [3, 8, 10, 11].indexOf(ci) >= 0, size: ci >= 8 ? 9 : 10, bold: ci === 1 });
        });
        w2.getRow(r).height = 30;
        prevS = x.subject; r++;
      });
    });
    if (r > 5) w2.autoFilter = { from: { row: 4, column: 1 }, to: { row: r - 1, column: H2.length } };
    pageSetup(w2, '4:4');

    /* ===== 3. 수행평가 시기 분포 ===== */
    var w3 = wb.addWorksheet('수행평가 시기 분포', { views: [{ state: 'frozen', ySplit: 5 }] });
    var grades = [1, 2, 3];
    var H3w = [6, 6, 13, 14];
    grades.forEach(function () { H3w.push(6, 34); });
    H3w.forEach(function (w, i) { w3.getColumn(i + 1).width = w; });
    title(w3, head + ' 수행평가 시기 분포', '학년별로 같은 주에 몰린 수행평가를 확인합니다. 색이 진할수록 많음(4건 이상은 빨강). 정기시험 주는 회색.', H3w.length);
    w3.getRow(3).height = 4;
    ['월', '주', '기간', '비고'].forEach(function (h, i) { w3.mergeCells(4, i + 1, 5, i + 1); headCell(w3.getCell(4, i + 1), h); headCell(w3.getCell(5, i + 1), h); });
    grades.forEach(function (g, gi) {
      var c = 5 + gi * 2;
      w3.mergeCells(4, c, 4, c + 1); headCell(w3.getCell(4, c), g + '학년');
      headCell(w3.getCell(5, c), '건수', C.head2); headCell(w3.getCell(5, c + 1), '과목(영역)', C.head2);
    });
    var shades = ['', 'FFE8F1FB', 'FFC6DBF3', 'FF94BCE6', 'FFF4B6B6'];
    r = 6;
    (inp.weeks || []).forEach(function (wk) {
      var rowN = 1, label = wk.m + '월 ' + wk.w + '주', exam = wk.note && /정기시험|고사/.test(wk.note);
      body(w3.getCell(r, 1), wk.m + '월', { bg: exam ? 'FFEDEDED' : null });
      body(w3.getCell(r, 2), wk.w + '주', { bg: exam ? 'FFEDEDED' : null });
      body(w3.getCell(r, 3), wk.range || '', { size: 9, bg: exam ? 'FFEDEDED' : null });
      body(w3.getCell(r, 4), wk.note || '', { size: 9, bold: !!exam, bg: exam ? 'FFEDEDED' : null });
      grades.forEach(function (g, gi) {
        var c = 5 + gi * 2, list = [];
        done.filter(function (x) { return x.grade === g; }).forEach(function (x) {
          x.sum.perf.forEach(function (p) { if (String(p.when).replace(/\s/g, '').indexOf(label.replace(/\s/g, '')) === 0) list.push(x.subject + '(' + p.name + ')'); });
        });
        var n = list.length;
        body(w3.getCell(r, c), n || '', { bold: n >= 3, bg: shades[Math.min(n, 4)] || (exam ? 'FFEDEDED' : null), color: n >= 4 ? C.warn : null });
        body(w3.getCell(r, c + 1), list.join('\n'), { h: 'left', wrap: true, size: 9, bg: exam ? 'FFEDEDED' : null });
        rowN = Math.max(rowN, list.length);
      });
      w3.getRow(r).height = Math.max(20, 13.5 * rowN + 6);
      r++;
    });
    body(w3.getCell(r, 1), '합계', { bold: true, top: med }); w3.mergeCells(r, 1, r, 4);
    grades.forEach(function (g, gi) {
      var c = 5 + gi * 2, L = colL(c - 1);
      body(w3.getCell(r, c), { formula: 'SUM(' + L + '6:' + L + (r - 1) + ')', result: done.filter(function (x) { return x.grade === g; }).reduce(function (a, x) { return a + x.sum.perf.length; }, 0) }, { bold: true, top: med });
      body(w3.getCell(r, c + 1), '', { top: med });
    });
    pageSetup(w3, '4:5');

    /* ===== 4. 제출 현황 ===== */
    var w4 = wb.addWorksheet('제출 현황', { views: [{ state: 'frozen', ySplit: 4 }] });
    var H4 = ['학년', '과목', '지도교사', '상태', '최종 수정', '필수', '기준 미충족', '형식 주의', '검증 메모'];
    [5, 17, 18, 13, 17, 6, 9, 8, 50].forEach(function (w, i) { w4.getColumn(i + 1).width = w; });
    var cnt = function (s) { return items.filter(function (x) { return x.status === s; }).length; };
    title(w4, head + ' 평가계획서 제출 현황', '등록 ' + items.length + ' · 제출 ' + cnt('제출') + ' · 제출 후 수정됨 ' + cnt('제출 후 수정됨') + ' · 작성 중 ' + cnt('작성 중') + ' · 미작성 ' + cnt('미작성') + (stamp ? '  ·  기준 ' + stamp : ''), H4.length);
    w4.getRow(3).height = 4;
    H4.forEach(function (h, i) { headCell(w4.getCell(4, i + 1), h); });
    r = 5; prevG = null;
    items.forEach(function (x) {
      var top = prevG !== null && prevG !== x.grade ? med : null; prevG = x.grade;
      var w = x.warn || {};
      [x.grade, x.subject, (x.teachers || []).join(', '), x.status, x.updated || '', w.p || 0, w.r || 0, w.y || 0, x.memo || ''].forEach(function (v, ci) {
        body(w4.getCell(r, ci + 1), v, { top: top, h: [1, 2, 8].indexOf(ci) >= 0 ? 'left' : 'center', wrap: ci === 8, size: ci >= 4 ? 9 : 10,
          color: ci === 3 ? statusColor(x.status) : (ci === 5 && v ? C.warn : (ci === 6 && v ? C.mod : null)), bold: ci === 3 || ci === 1 });
      });
      w4.getRow(r).height = 20; r++;
    });
    if (r > 5) w4.autoFilter = { from: { row: 4, column: 1 }, to: { row: r - 1, column: H4.length } };
    pageSetup(w4, '4:4');

    var buf = await wb.xlsx.writeBuffer();
    return new Uint8Array(buf);
  }
  return { build: build };
});
