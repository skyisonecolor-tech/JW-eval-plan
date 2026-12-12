/*
 * evalsum.js — 평가계획서 1건을 심의표·가정통신문용 요약으로 바꾼다.
 *   EvalSum.summarize(plan) → {grade, subject, credits, category, exams[2], perf[], perfTot, essTot, total, split, scale, ai, ...}
 *   EvalSum.noticeData(summaries, opts) → 가정통신문 생성기에 넣을 학년 자료
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EvalSum = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function r2(v) { return Math.round(Number(v || 0) * 100) / 100; }
  function summarize(pl) {
    var ex = pl.exams || [];
    var exams = [0, 1].map(function (k) {
      var e = ex[k];
      if (!e || e.skip || !Number(e.pct)) return { name: (k + 1) + '차', used: false, selPct: 0, essPct: 0, totPct: 0 };
      var pct = Number(e.pct);
      return { name: e.name || (k + 1) + '차', used: true, selPct: r2(pct * Number(e.sel || 0) / 100), essPct: r2(pct * Number(e.ess || 0) / 100), totPct: r2(pct), when: e.when || '', stds: e.stds || [], elems: e.elems || [] };
    });
    var det = pl.perfDetail || [];
    var perf = (pl.perf || []).map(function (p, i) {
      var k = (pl.tie || []).indexOf(i);
      var d = det[i] || {};
      return { no: i + 1, name: p.name, pct: r2(p.pct), essayPct: r2(p.essayPct), when: p.when || '', rank: k >= 0 ? k + 1 : null, stds: p.stds || [], elems: p.elems || [], ai: !!d.ai, methods: d.methods || [] };
    });
    var examTot = r2(exams[0].totPct + exams[1].totPct);
    var perfTot = r2(perf.reduce(function (a, p) { return a + p.pct; }, 0));
    var essTot = r2(exams[0].essPct + exams[1].essPct + perf.reduce(function (a, p) { return a + p.essayPct; }, 0));
    var g = pl.grading || {}, sent = String(g.sentence || '');
    var split = /추정/.test(sent) ? '추정분할' : (/고정/.test(sent) ? '고정분할' : ((g.rows && g.rows.length) ? '고정분할' : '이수(P)'));
    var scale = (g.rows && g.rows.length) ? g.rows[0][1] + '~' + g.rows[g.rows.length - 1][1] : '';
    return {
      year: pl.year, sem: pl.sem, grade: pl.grade, subject: pl.subject, credits: pl.credits, category: pl.category || '',
      teachers: pl.teachers || [], exams: exams, examCount: exams.filter(function (e) { return e.used; }).length,
      perf: perf, examTot: examTot, perfTot: perfTot, total: r2(examTot + perfTot), essTot: essTot,
      essMin: /예술|체육/.test(pl.category || '') ? 20 : 30, perfMin: 30,
      split: split, scale: scale, ai: perf.some(function (p) { return p.ai; })
    };
  }
  function byGradeSubject(a, b) { return a.grade - b.grade || String(a.subject).localeCompare(String(b.subject), 'ko'); }
  function noticeData(sums, o) {
    o = o || {};
    return {
      year: o.year, sem: o.sem, grade: o.grade,
      title: o.year + '학년도 ' + o.sem + '학기 평가 운영 계획 안내',
      sendDate: o.sendDate || '', dept: o.dept, phone: o.phone, motto: o.motto,
      greeting: o.greeting || ('정왕교육에 관심과 사랑을 갖고 응원해주시는 학부모님 가정에 건강과 행복이 가득하시길 빕니다.\n' +
        o.year + '학년도 ' + o.sem + '학기 평가계획을 안내해 드리오니 자녀교육에 참고하여 주시기 바랍니다. 본교는 ' + o.year + '년 경기도교육청의 고등학교 학업성적관리 시행지침 및 ' + o.year + '년 정왕고등학교 학업성적관리규정을 반영한 평가계획을 수립하고 시행할 예정입니다.'),
      subjects: sums.filter(function (s) { return s.grade === o.grade; }).sort(byGradeSubject),
      showAreas: o.showAreas !== false,
      note1: o.note1 || '※ 표의 숫자는 학기 성적에 반영되는 비율(%)이며, 논술형 비율은 정기시험 논술형과 수행평가 논술형을 합한 값입니다.',
      aiNotice: o.aiNotice || [], dateLine: o.dateLine || '', principal: o.principal || '정왕고등학교장'
    };
  }
  return { summarize: summarize, noticeData: noticeData, byGradeSubject: byGradeSubject };
});
