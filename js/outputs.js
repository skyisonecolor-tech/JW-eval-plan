/*
 * outputs.js — HWPX(과목별·통합본·가정통신문), 심의 엑셀, 인쇄 미리보기
 */
(function (root) {
  'use strict';
  var App = root.App, C = root.Core, S = App.S;
  var Out = App.Out = {};
  var G = null, N = null;
  Out.gen = function () {
    if (G) return G;
    var H = root.HwpxGen.create({ JSZip: root.JSZip, DOMParser: root.DOMParser, XMLSerializer: root.XMLSerializer });
    return (G = Promise.all([App.getBin('templates/plan.hwpx'), App.getBin('templates/cover.hwpx')]).then(function (x) { return H.load(x[0], { cover: x[1] }); })
      .catch(function (e) { G = null; throw e; })); // 실패하면 다음에 다시 불러온다
  };
  Out.noticeGen = function () {
    if (N) return N;
    var H = root.HwpxGen.create({ JSZip: root.JSZip, DOMParser: root.DOMParser, XMLSerializer: root.XMLSerializer });
    return (N = App.getBin('templates/notice.hwpx').then(function (b) { return H.loadNotice(b); }).catch(function (e) { N = null; throw e; }));
  };
  // 인터넷이 될 때 양식을 미리 받아 둔다 → 작성 중 인터넷이 끊겨도 HWPX·미리보기 가능
  Out.preload = function (withNotice) {
    if (!navigator.onLine) return;
    Out.gen().catch(function () {});
    if (withNotice) Out.noticeGen().catch(function () {});
  };
  root.addEventListener('online', function () { if (App.Teacher && App.Teacher.X || S.view === 'admin') Out.preload(S.view === 'admin'); });
  Out.excel = function () { return App.loadScript('lib/exceljs.min.js').then(function () { return root.ExcelJS; }); };
  Out.pdfjs = function () {
    return App.loadScript('lib/pdf.min.js').then(function () { var p = root.pdfjsLib; p.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; return p; });
  };
  Out.exportOf = function (it) { return C.toExport({ subject: it.subj, term: S.term, plan: it.plan, std: it.std }); };
  // items: [{subj, plan, std}]
  // 출력기는 하나를 같이 쓰므로, 두 번 눌러도 차례로 만든다
  var queue = Promise.resolve();
  Out.planBytes = function (items, opts) {
    var job = queue.then(function () { return Out.gen(); }).then(function (g) { Out.lastGen = g; return g.build(items.map(Out.exportOf), opts || {}); });
    queue = job.catch(function () {});
    return job;
  };
  Out.summary = function (it) { return root.EvalSum.summarize(Out.exportOf(it)); };
  Out.fileName = function (subj) { return S.term.year + '-' + S.term.sem + '_' + subj.grade + '학년_' + subj.name + '_평가계획서.hwpx'; };
})(window);
