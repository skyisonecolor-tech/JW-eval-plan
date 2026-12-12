/*
 * core.js — 평가계획서 웹앱 공용 로직 (화면과 무관한 계산)
 *   학사일정 해석 · 주차 만들기 · 편제 → 취합 과목 · 범교과 요구 시수 · 성취기준 자료 · 검증 · HWPX 출력용 변환
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var C = {};
  var norm = C.norm = function (s) { return String(s || '').replace(/\s+/g, '').replace(/Ⅰ/g, 'I').replace(/Ⅱ/g, 'II').replace(/[·･‧・]/g, '·'); };
  var r2 = function (v) { return Math.round(Number(v || 0) * 100) / 100; };
  C.r2 = r2;
  var LV5 = ['A', 'B', 'C', 'D', 'E'], LV3 = ['A', 'B', 'C'];
  C.CAT3 = ['지식·이해', '과정·기능', '가치·태도'];

  /* ======================= 기본값 ======================= */
  C.DEFAULTS = {
    methods: ['강의법', '문답법', '토의·토론', '협동학습', '프로젝트 학습', '문제해결학습', '탐구학습', '플립드러닝', '블렌디드 러닝', '실험·실습', '하브루타', '역할극', '개별화 학습', '게임 기반 학습'],
    perfMethods: ['논술', '구술･발표', '토의･토론', '프로젝트', '실험･실습', '포트폴리오', '기타'],
    perfWho: ['교사 관찰 및 기록', '자기평가', '동료평가'],
    banned: ['수행률', '%', '분량', '감점', '지적 횟수', '출석률'],
    eduMult: 16, perfMin: 30, essMin: 30, essMinArt: 20, baseMin: 20, baseMax: 40, baseCommonLT40: false, ideasOn: true, maxStd: 9,
    baseText: '수행 활동에 참여하였으나 수행 결과물을 제출(백지활동지 제출, 자발적 미참여 포함)하지 않은 경우',
    aiNotice: ['∙ AI는 허용된 범위 내에서만 활용해야 하며, 그 외에 수행평가 과제를 수행하는 시간에는 모든 전자기기와 인터넷 사용이 금지되며, 적발 시 부정행위로 간주함.',
      '∙ AI 입력창에 본인이나 타인의 학번, 이름, 학교명 등 개인정보를 입력해서는 안 됨.',
      '∙ AI 활용 시에는 수행평가 과제 활동지의 서식에 맞게 활용 과정을 표기해야 함.',
      '∙ AI 생성물을 출처 표기없이 그대로 제출하거나, 결과물의 내용을 묻는 교사의 질의에 적절한 답변을 하지 못하는 경우, 해당 내용은 채점에서 제외될 수 있음'],
    fixedWarn: '성취평가제는 학생이 성취기준에 얼마나 도달했는지를 평가하는 제도입니다. 추정 분할 점수는 평가 문항의 난이도와 성취수준을 고려해 분할 점수를 정하므로 이 취지에 더 가깝습니다. 고정 분할 점수를 선택할지 다시 한번 고민해 보세요.',
    categories: {
      '공통과목': { policy: 'choose', scale: 'A~E', rows: [['90% 이상', 'A'], ['80% 이상 ~ 90% 미만', 'B'], ['70% 이상 ~ 80% 미만', 'C'], ['60% 이상 ~ 70% 미만', 'D'], ['40% 이상 ~ 60% 미만', 'E']], note: '※ 성취율 40% 미도달자 중 최소 성취수준 보장지도 이수 시 성취도 ‘E’ 부여' },
      '과학탐구실험': { policy: 'fixed', scale: 'A~C', rows: [['80% 이상 ~ 100%', 'A'], ['60% 이상 ~ 80% 미만', 'B'], ['40% 이상 ~ 60% 미만', 'C']], note: '※ 성취율 40% 미도달자 중 최소 성취수준 보장지도 이수 시 성취도 ‘C’ 부여' },
      '선택교과': { policy: 'choose', scale: 'A~E', rows: [['90% 이상', 'A'], ['80% 이상 ~ 90% 미만', 'B'], ['70% 이상 ~ 80% 미만', 'C'], ['60% 이상 ~ 70% 미만', 'D'], ['60% 미만', 'E']], note: '' },
      '예술·체육': { policy: 'fixed', scale: 'A~C', rows: [['80% 이상 ~ 100%', 'A'], ['60% 이상 ~ 80% 미만', 'B'], ['60% 미만', 'C']], note: '' },
      '교양': { policy: 'P', scale: 'A~C', rows: [], note: '' },
      '기타': { policy: 'choose', scale: 'A~E', rows: [['90% 이상', 'A'], ['80% 이상 ~ 90% 미만', 'B'], ['70% 이상 ~ 80% 미만', 'C'], ['60% 이상 ~ 70% 미만', 'D'], ['60% 미만', 'E']], note: '' }
    },
    policy: ['교과학습의 평가 및 관리의 투명성･공정성을 제고하여, 학교교육의 공공성과 신뢰성을 확보하기 위해 노력한다.',
      '학교생활기록 작성 및 관리지침(교육부훈령 제555호, 시행 2026.3.1.), 경기도교육청 고등학교 학업성적관리 시행지침에 따라 학교 학업성적관리규정을 제･개정하여 활용하고 모든 교직원이 학업성적관리규정을 숙지하고 준수하도록 교직원 연수를 학기별로 1회 이상 실시한다.',
      '교과학습의 평가 및 관리의 객관성･공정성･투명성과 신뢰도를 높이기 위하여 학교별 각 교과협의회와 학업성적관리위원회를 구성하고, 그 기능을 강화한다.',
      '교과협의회, 학습공동체 등 교과 모임을 활성화하여 교사의 평가 전문성을 신장한다.',
      '자율과 자치에 기반한 민주적 소통과 참여의 평가 문화를 조성하기 위해 노력한다.',
      '경기도교육청 고등학교 학업성적관리 시행지침과 학교 학업성적관리규정에 명시되지 않은 사항은 학교 학업성적관리위원회의 심의를 거쳐 학교장이 결정한다.',
      '평가로 인한 학생의 부담이 과중되지 않도록 평가 유형별 시행 비율, 운영 시기 등을 적절하게 조정한다.',
      '모든 수행평가는 수업 중 실시하는 것을 원칙으로 하며, 수업시간 외 가정 등에서 이루어지는 ‘과제형 수행평가’는 실시하지 않는다.(과제형 수행평가 금지는 사전 준비가 필요한 암기식 수행평가 등이 포함된다.)'],
    c8: [], c9: [], c10: [], // 앱 시작 때 data/defaults.json 으로 채움
    noticeGreeting: '', school: '정왕고등학교', schoolShort: '정왕고'
  };

  /* ======================= 학사일정 PDF 해석 ======================= */
  // pages: [{width, height, items:[{str, x, top, w, h}]}]  (pdf.js 텍스트 조각)
  function words(items) {
    var it = items.filter(function (i) { return i.str !== ''; }).map(function (i) { return { s: i.str, x: i.x, top: i.top, x1: i.x + i.w, h: i.h }; });
    it.sort(function (a, b) { return (Math.round(a.top) - Math.round(b.top)) || (a.x - b.x); });
    var out = [], cur = null;
    it.forEach(function (i) {
      if (/^\s+$/.test(i.s)) { cur = null; return; }
      if (cur && Math.abs(cur.top - i.top) < 1.6 && i.x - cur.x1 < 1.2 && i.x - cur.x1 > -0.6) { cur.s += i.s; cur.x1 = i.x1; }
      else { cur = { s: i.s.trim(), x: i.x, top: i.top, x1: i.x1, h: i.h }; out.push(cur); }
    });
    return out.filter(function (w) { return w.s; });
  }
  C._words = words;
  C.parseCalendarPages = function (pages, year) {
    var res = []; // [{y,m,d,ev:[text]}]
    pages.forEach(function (pg) {
      var W = words(pg.items);
      var heads = W.filter(function (w) { return w.s === '날짜'; }).sort(function (a, b) { return a.x - b.x; });
      var yo = W.filter(function (w) { return w.s === '요일'; }).sort(function (a, b) { return a.x - b.x; });
      var months = W.filter(function (w) { return /^\d{1,2}월$/.test(w.s) && w.top < 80; }).sort(function (a, b) { return a.x - b.x; });
      if (!heads.length || heads.length !== months.length) return;
      var htop = heads[0].top + heads[0].h;
      heads.forEach(function (h, bi) {
        var x0 = h.x - 3, x1 = bi + 1 < heads.length ? heads[bi + 1].x - 3 : pg.width;
        var m = parseInt(months[bi].s, 10);
        var evx = (yo[bi] ? yo[bi].x1 : h.x1 + 10) + 2;
        var rows = W.filter(function (w) { return w.x >= x0 && w.x < h.x1 + 2 && w.top > htop && /^\d{1,2}$/.test(w.s) && +w.s <= 31; }).sort(function (a, b) { return a.top - b.top; });
        var seen = {}; rows = rows.filter(function (r) { if (seen[r.s]) return false; seen[r.s] = 1; return true; });
        var evs = W.filter(function (w) { return w.x >= evx && w.x < x1 && w.top > htop && !/^수업일/.test(w.s) && !/^\d+일$/.test(w.s) && !/^\d{1,2}$/.test(w.s) && !/^[월화수목금토일]$/.test(w.s); });
        var map = {};
        rows.forEach(function (r) { map[r.s] = []; });
        evs.forEach(function (e) {
          if (!rows.length) return;
          var best = rows[0], bd = 1e9;
          rows.forEach(function (r) { var d = Math.abs((r.top + r.h / 2) - (e.top + e.h / 2)); if (d < bd) { bd = d; best = r; } });
          if (bd < 12) map[best.s].push(e);
        });
        Object.keys(map).forEach(function (d) {
          var ws = map[d].sort(function (a, b) { return (a.top - b.top) || (a.x - b.x); }), lines = [], cl = null;
          ws.forEach(function (w) { if (cl && Math.abs(w.top - cl.top) <= 2) cl.t.push(w.s); else { cl = { top: w.top, t: [w.s] }; lines.push(cl); } });
          var yy = (m >= 3 ? year : year + 1);
          res.push({ y: yy, m: m, d: +d, ev: lines.map(function (l) { return l.t.join(' '); }) });
        });
      });
    });
    // 같은 날짜가 두 쪽에 나오면 합친다
    var byKey = {};
    res.forEach(function (r) { var k = r.y + '-' + r.m + '-' + r.d; if (!byKey[k]) byKey[k] = r; else r.ev.forEach(function (e) { if (byKey[k].ev.indexOf(e) < 0) byKey[k].ev.push(e); }); });
    return Object.keys(byKey).map(function (k) { return byKey[k]; }).sort(function (a, b) { return (a.y - b.y) || (a.m - b.m) || (a.d - b.d); });
  };
  var HOLI = /(삼일절|어린이날|석가|부처님|현충일|광복절|추석|개천절|한글날|성탄|기독탄신|신정|설날|설 연휴|연휴|대체공휴일|대체휴일|선거|임시공휴일|재량휴업|개교기념|휴업일|대학수학능력시험)/;
  C.eventInfo = function (t) {
    var g = [], m = /\(([\d,\s]+)\)\s*$/.exec(t);
    if (m) g = m[1].split(',').map(function (x) { return +x; }).filter(Boolean);
    var hol = HOLI.test(t) || (/방학/.test(t) && !/방학식/.test(t));
    return { t: t, g: g, h: hol };
  };
  function ymd(y, m, d) { return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d; }
  C.ymd = ymd;
  // 학기 범위 추정: 1학기 = 개학(입학) ~ 방학식, 2학기 = 개학 ~ 종업식
  C.guessSemesters = function (days) {
    var f = function (re, after) { return days.filter(function (d) { return d.ev.some(function (e) { return re.test(e); }) && (!after || ymd(d.y, d.m, d.d) > after); })[0]; };
    var s1 = f(/입학|개학/), e1 = s1 && f(/방학식/, ymd(s1.y, s1.m, s1.d));
    var s2 = e1 && f(/개학/, ymd(e1.y, e1.m, e1.d)), e2 = s2 && (f(/종업식/, ymd(s2.y, s2.m, s2.d)) || f(/방학식/, ymd(s2.y, s2.m, s2.d)));
    var k = function (d) { return d ? ymd(d.y, d.m, d.d) : ''; };
    return { 1: { start: k(s1), end: k(e1) }, 2: { start: k(s2), end: k(e2) } };
  };
  // 주차 만들기 (월~금). rule: 'thu' 목요일이 속한 달, 'first' 1일이 속한 주=1주
  C.buildWeeks = function (days, start, end, rule) {
    if (!start || !end) return [];
    var ev = {};
    days.forEach(function (d) { ev[ymd(d.y, d.m, d.d)] = d.ev.map(C.eventInfo); });
    var p = start.split('-').map(Number), cur = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    while (cur.getUTCDay() !== 1) cur = new Date(cur.getTime() - 86400000);
    var weeks = [], last = end, wkByMonth = {};
    var label = function (dt) { return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()); };
    while (label(cur) <= last) {
      var ds = [];
      for (var i = 0; i < 5; i++) {
        var dt = new Date(cur.getTime() + i * 86400000), key = label(dt), e = ev[key] || [];
        var inSem = key >= start && key <= end, hol = e.some(function (x) { return x.h; });
        ds.push({ date: key, y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: '월화수목금'[i], in: inSem && !hol, ev: e });
      }
      var anchor = rule === 'first' ? ds[0] : ds[3];
      var m = anchor.m, y = anchor.y;
      if (rule === 'first') { // 1일이 속한 주=1주: 그 주에 다음 달 1일이 있으면 다음 달
        var f1 = ds.filter(function (d) { return d.d === 1; })[0]; if (f1) { m = f1.m; y = f1.y; }
      }
      var mk = y + '-' + m; wkByMonth[mk] = (wkByMonth[mk] || 0) + 1;
      var inDays = ds.filter(function (d) { return d.in; });
      var examBy = { 1: '', 2: '', 3: '' };
      ds.forEach(function (d) { d.ev.forEach(function (x) {
        var n = /1차\s*정기|중간고사/.test(x.t) ? '1차' : (/2차\s*정기|기말고사/.test(x.t) ? '2차' : '');
        if (n) (x.g.length ? x.g : [1, 2, 3]).forEach(function (g) { examBy[g] = n; });
      }); });
      weeks.push({ id: 'w' + (weeks.length + 1), m: m, y: y, w: wkByMonth[mk], range: inDays.length ? inDays[0].d + '일~' + inDays[inDays.length - 1].d + '일' : '', days: ds, examBy: examBy });
      cur = new Date(cur.getTime() + 7 * 86400000);
    }
    return weeks.filter(function (w) { return w.days.some(function (d) { return d.in; }); });
  };
  C.weekLabel = function (w) { return w ? w.m + '월 ' + w.w + '주' : ''; };
  C.schoolDays = function (weeks) { return weeks.reduce(function (a, w) { return a + w.days.filter(function (d) { return d.in; }).length; }, 0); };

  /* ======================= 편제 → 취합 과목 ======================= */
  var COMMON = ['공통국어1', '공통국어2', '공통수학1', '공통수학2', '공통영어1', '공통영어2', '한국사1', '한국사2', '통합사회1', '통합사회2', '통합과학1', '통합과학2'];
  C.inferCategory = function (name, area) {
    var n = norm(name);
    if (/^과학탐구실험/.test(n)) return '과학탐구실험';
    if (COMMON.indexOf(n) >= 0) return '공통과목';
    if (area === '교양') return '교양';
    if (/(체육|스포츠|운동과건강|음악|미술)/.test(n)) return '예술·체육';
    return '선택교과';
  };
  // rows: [{cohortGrade, term:'1-1', subject, credits, kind, area, group, open}]
  C.subjectsFromPyeonje = function (rows, sem, curriculum) {
    var out = [];
    [1, 2, 3].forEach(function (g) {
      rows.filter(function (r) { return +r.cohortGrade === g && r.term === g + '-' + sem && r.open !== false; }).forEach(function (r) {
        var cat = C.inferCategory(r.subject, r.area), d = C.findSubject(curriculum, r.subject);
        out.push({ id: 's' + g + '_' + norm(r.subject).replace(/[^0-9A-Za-z가-힣I]/g, ''), grade: g, name: r.subject, credits: +r.credits || 0, category: cat,
          minimum: g === 1 && (cat === '공통과목' || cat === '과학탐구실험'), scale: d && d.scale ? d.scale.join('') : (cat === '과학탐구실험' || cat === '예술·체육' || cat === '교양' ? 'ABC' : 'ABCDE'),
          kind: r.kind || '', group: r.group || '', hasData: !!(d && d.standards && d.standards.length) });
      });
    });
    return out;
  };
  // 편제 엑셀(업로드 양식) 행 → rows
  C.pyeonjeFromSheet = function (grid) {
    var hi = grid.findIndex(function (r) { return r.some(function (c) { return /과목명/.test(c); }); });
    if (hi < 0) throw new Error('편제 양식에서 "과목명" 머리글을 찾지 못했습니다.');
    var H = grid[hi].map(function (c) { return String(c || '').trim(); });
    var col = function (re) { return H.findIndex(function (h) { return re.test(h); }); };
    var cg = col(/^학년/), ct = col(/^학기/), cs = col(/과목명/), cc = col(/학점/), ck = col(/구분/), ca = col(/교과영역|영역/), cgr = col(/선택군/), co = col(/개설/);
    return grid.slice(hi + 1).filter(function (r) { return r[cs]; }).map(function (r) {
      return { cohortGrade: +String(r[cg]).replace(/\D/g, ''), term: String(r[ct]).trim(), subject: String(r[cs]).trim(), credits: +r[cc] || 0, kind: r[ck] || '', area: r[ca] || '', group: r[cgr] || '', open: !/미개설/.test(String(r[co] || '')) };
    });
  };

  /* ======================= 범교과 요구 시수 ======================= */
  // sheets: {이름: {rows: [[...]], merges:[{r0,c0,r1,c1}]}} → {grade:{sem:{normSubject:[{item, hours}]}}}
  C.parseBeomgyogwa = function (sheets) {
    var out = {};
    Object.keys(sheets).forEach(function (name) {
      var g = (/(\d)\s*학년/.exec(name) || [])[1]; if (!g) return;
      var sh = sheets[name], R = sh.rows;
      var semRow = R.findIndex(function (r) { return r.filter(function (c) { return /^\d학기$/.test(String(c).trim()); }).length >= 2; });
      if (semRow < 1) return;
      var headRow = semRow - 1;
      var headerAt = function (c) {
        var mg = (sh.merges || []).filter(function (m) { return m.r0 <= headRow && headRow <= m.r1 && m.c0 <= c && c <= m.c1; })[0];
        return String((R[headRow] || [])[mg ? mg.c0 : c] || '').trim();
      };
      var itemCol = R.slice(semRow + 1).length ? 2 : 2;
      out[g] = out[g] || { 1: {}, 2: {} };
      for (var c = 0; c < (R[semRow] || []).length; c++) {
        var sm = /^(\d)학기$/.exec(String(R[semRow][c] || '').trim()); if (!sm) continue;
        var sem = +sm[1], h = headerAt(c); if (!h || /창체/.test(h)) continue;
        var toks = h.split(/[\n\/]/).map(function (t) { return t.trim(); }).filter(Boolean), names = [];
        toks.forEach(function (t) { var mm = /^(.*?)\s*\((\d)학기\)\s*$/.exec(t); if (mm) { if (+mm[2] === sem) names.push(mm[1]); } else names.push(t); });
        for (var r = semRow + 1; r < R.length; r++) {
          var v = +R[r][c]; if (!v) continue;
          var item = String(R[r][itemCol] || '').replace(/★?범교과\s*교육/, '').replace(/^\s*[\n(（]+/, '').replace(/[)）]\s*$/, '').replace(/\s+/g, ' ').trim();
          if (!item || /합계/.test(String(R[r][0]))) continue;
          names.forEach(function (n) { var k = norm(n); (out[g][sem][k] = out[g][sem][k] || []).push({ item: item, hours: v }); });
        }
      }
    });
    return out;
  };
  C.bgFor = function (bg, grade, sem, subject) {
    var L = ((bg || {})[grade] || {})[sem] || {}, k = norm(subject);
    var m = {};
    Object.keys(L).forEach(function (key) { if (key === k) L[key].forEach(function (x) { m[x.item] = (m[x.item] || 0) + x.hours; }); });
    return Object.keys(m).map(function (i) { return { item: i, hours: m[i] }; });
  };

  /* ======================= 성취기준 자료 ======================= */
  C.findSubject = function (cur, name) {
    if (!cur) return null;
    var subs = cur.subjects || cur, k = norm(name);
    if (subs[name]) return subs[name];
    for (var n in subs) if (norm(n) === k) return subs[n];
    return null;
  };
  C.scaleOf = function (subj) { return String(subj.scale || 'ABCDE').split('').filter(function (x) { return /[A-E]/.test(x); }); };
  // 과목에 쓸 성취기준: 교사 입력(std0) > 관리자 공용 자료 > 내장 자료
  C.standardsFor = function (subj, plan, cur, shared) {
    var s0 = plan && plan.std0;
    if (s0 && s0.use && s0.standards && s0.standards.length) return { source: 'teacher', areas: s0.areas || [], standards: s0.standards, areaLevels: [], minimumLevels: [], scale: s0.scale || C.scaleOf(subj) };
    var d = (shared && shared[norm(subj.name)]) || C.findSubject(cur, subj.name);
    if (!d || !d.standards || !d.standards.length) return null;
    var areas = [], seen = {};
    d.standards.forEach(function (s) { if (!seen[s.areaNo]) { seen[s.areaNo] = 1; areas.push({ no: s.areaNo, title: s.area || '' }); } });
    return { source: shared && shared[norm(subj.name)] ? 'shared' : 'data', areas: areas, standards: d.standards, areaLevels: d.areaLevels || [], minimumLevels: d.minimumLevels || [], scale: d.scale || C.scaleOf(subj), goal: d.goal, evalDirection: d.evalDirection };
  };
  C.stdText = function (std, code) { var s = (std.standards || []).filter(function (x) { return x.code === code; })[0]; return s ? '[' + s.code + '] ' + s.text : '[' + code + ']'; };
  // 붙여넣기(엑셀·한글 표) 해석: 탭 구분, 코드/성취기준/A~E
  /* ---------- 성취기준 표 붙여넣기 ----------
   * 한글·엑셀·PDF 에서 복사한 성취기준 표를 읽는다.
   *  · 세로형: [코드] 성취기준 | A | 문장  (수준마다 한 줄, 성취기준 칸은 세로 병합)
   *  · 가로형: [코드] 성취기준 | A문장 | B문장 | … (머리글에 A B C D E)
   *  · 수준 칸이 병합(예: A·B 한 칸)이면 첫 수준에만 문장을 넣고 나머지는 비워 둔다(출력 때 위 수준과 합쳐짐) */
  var CODE_RE = /^\s*\[\s*([0-9]{1,2}[^\]\s]*?[0-9]{2}(?:-[0-9]{2}){1,2})\s*\]\s*/;
  var CODE_RE2 = /^\s*([0-9]{1,2}[가-힣A-Za-zⅠⅡⅢⅣ]+[0-9]*(?:-[0-9]{2}){1,2})\s+/;
  function codeOf(t) { var m = CODE_RE.exec(t) || CODE_RE2.exec(t); return m ? { code: m[1].replace(/\s+/g, ''), rest: t.slice(m[0].length).trim() } : null; }
  function lvOf(t, scale) { var m = /^\s*([A-E])\s*(?:수준)?\s*$/.exec(t || ''); return m && scale.indexOf(m[1]) >= 0 ? m[1] : null; }
  C.areaNoOf = function (code) { var m = /([0-9]{2})-[0-9]{2}$/.exec(code || ''); return m ? +m[1] : 1; };
  // grid: [[{t, cont}]] — cont 는 위·왼쪽 병합으로 생긴 칸
  C.parseStandardsGrid = function (grid, scale) {
    var out = [], cur = null, wide = null;
    grid.forEach(function (row) {
      var cells = row.map(function (c) { return typeof c === 'string' ? { t: c.trim(), cont: !c.trim() } : { t: String(c.t || '').trim(), cont: !!c.cont || !String(c.t || '').trim() }; });
      // 가로형 머리글(A B C D E)
      var lvCols = {}; cells.forEach(function (c, i) { var L = !c.cont && lvOf(c.t, scale); if (L) lvCols[L] = i; });
      if (Object.keys(lvCols).length >= 3 && !cells.some(function (c) { return codeOf(c.t); })) { wide = lvCols; return; }
      var ci = -1, cd = null;
      cells.some(function (c, i) { if (!c.cont) { var x = codeOf(c.t); if (x) { ci = i; cd = x; return true; } } return false; });
      if (cd) { cur = { code: cd.code, areaNo: C.areaNoOf(cd.code), area: '', text: cd.rest, levels: {} }; out.push(cur); }
      if (!cur) return;
      if (wide && cd) {
        var cols = Object.keys(wide).map(function (k) { return wide[k]; });
        if (!cur.text) { var tx = cells.filter(function (c, i) { return i > ci && !c.cont && cols.indexOf(i) < 0; })[0]; if (tx) cur.text = tx.t; }
        scale.forEach(function (L) { var c = cells[wide[L]]; cur.levels[L] = c && !c.cont ? c.t : ''; }); return;
      }
      // 세로형: 수준 글자 칸 + 바로 다음 칸
      var li = -1, L = null;
      cells.some(function (c, i) { if (i !== ci) { var x = lvOf(c.t, scale); if (x) { li = i; L = x; return true; } } return false; });
      if (L) { var tc = cells[li + 1]; cur.levels[L] = tc && !tc.cont ? tc.t : ''; return; }
      // 머리글 없이 한 줄에 [코드] 성취기준 | A문장 | B문장 | … 인 경우
      if (cd) {
        var rest = cells.slice(ci + 1).filter(function (c) { return !c.cont; }).map(function (c) { return c.t; });
        if (!cur.text && rest.length) cur.text = rest.shift();
        if (rest.length >= scale.length) scale.forEach(function (L, i) { cur.levels[L] = rest[i]; });
      }
    });
    return out.filter(function (s) { return s.text || Object.keys(s.levels).some(function (L) { return s.levels[L]; }); });
  };
  // 칸마다 한 줄씩 나온 글(PDF·한글 일반 텍스트): [코드] 문장 / A / 문장 / B / 문장 …, 병합이면 A / B / 문장
  C.parseStandardsLines = function (text, scale) {
    var out = [], cur = null, pend = [], last = null;
    String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/\t+/g, ' ').trim(); }).filter(Boolean).forEach(function (l) {
      var cd = codeOf(l);
      if (cd) { cur = { code: cd.code, areaNo: C.areaNoOf(cd.code), area: '', text: cd.rest, levels: {} }; out.push(cur); pend = []; last = 'std'; return; }
      if (!cur) return;
      var L = lvOf(l, scale);
      if (L) { pend.push(L); cur.levels[L] = ''; last = null; return; }
      var m = /^([A-E])[\s.:)]+(.+)$/.exec(l); // "A 문장" 한 줄
      if (m && scale.indexOf(m[1]) >= 0 && !pend.length) { cur.levels[m[1]] = m[2].trim(); last = m[1]; return; }
      if (pend.length) { cur.levels[pend[0]] = l; last = pend[0]; pend = []; return; }
      if (last === 'std') cur.text = (cur.text + ' ' + l).trim();
      else if (last) cur.levels[last] = (cur.levels[last] + ' ' + l).trim();
    });
    return out;
  };
  // HTML(한글·엑셀·웹 복사)의 표 → 병합을 펼친 grid
  C.htmlTablesToGrids = function (html, DP) {
    var doc = new (DP || (typeof DOMParser !== 'undefined' ? DOMParser : null))().parseFromString(String(html || ''), 'text/html'), grids = [];
    Array.prototype.forEach.call(doc.querySelectorAll('table'), function (tb) {
      if (tb.querySelector('table')) return; // 바깥 틀 표는 건너뜀(안쪽 표를 따로 읽음)
      var grid = [], trs = tb.querySelectorAll('tr');
      Array.prototype.forEach.call(trs, function (tr, r) {
        grid[r] = grid[r] || []; var c = 0;
        Array.prototype.forEach.call(tr.children, function (td) {
          if (!/^T[DH]$/i.test(td.tagName)) return;
          while (grid[r][c]) c++;
          var ps = td.querySelectorAll('p'), t = ps.length ? Array.prototype.map.call(ps, function (p) { return p.textContent; }).join(' ') : td.textContent;
          t = t.replace(/[\s ]+/g, ' ').trim();
          var rs = Math.max(1, +td.getAttribute('rowspan') || 1), cs = Math.max(1, +td.getAttribute('colspan') || 1);
          for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) { grid[r + i] = grid[r + i] || []; grid[r + i][c + j] = { t: t, cont: i > 0 || j > 0 }; }
          c += cs;
        });
      });
      grids.push(grid.map(function (row) { return Array.prototype.slice.call(row).map(function (x) { return x || { t: '', cont: true }; }); }));
    });
    return grids;
  };
  function score(list) { var n = 0; list.forEach(function (s) { n += 2 + Object.keys(s.levels).filter(function (L) { return s.levels[L]; }).length; }); return n; }
  // 붙여넣은 내용 하나로 가장 잘 읽히는 방법을 고른다. src: 글자 또는 {text, html}
  C.parsePastedStandards = function (src, scale, DP) {
    var text = typeof src === 'string' ? src : (src.text || ''), html = typeof src === 'string' ? '' : (src.html || '');
    var cands = [];
    if (html && /<table/i.test(html)) { try { var all = []; C.htmlTablesToGrids(html, DP).forEach(function (g) { all = all.concat(C.parseStandardsGrid(g, scale)); }); cands.push(all); } catch (e) {} }
    if (/\t/.test(text)) cands.push(C.parseStandardsGrid(String(text).split(/\r?\n/).map(function (l) { return l.split('\t'); }), scale));
    cands.push(C.parseStandardsLines(text, scale));
    var best = cands[0]; cands.forEach(function (c) { if (score(c) > score(best)) best = c; });
    return best || [];
  };

  /* ======================= 수업 주차 관련 ======================= */
  C.firstTaught = function (plan, weeks) {
    var ft = {}, W = (plan.weeks || {});
    weeks.forEach(function (w, i) { ((W[w.id] || {}).std || []).forEach(function (c) { if (ft[c] == null) ft[c] = i; }); });
    return ft;
  };
  C.weekIndex = function (weeks, id) { for (var i = 0; i < weeks.length; i++) if (weeks[i].id === id) return i; return -1; };
  C.examWeeks = function (weeks, n, grade) { var out = []; weeks.forEach(function (w, i) { if ((w.examBy || {})[grade || 1] === n + '차') out.push(i); }); return out; };

  /* ======================= 검증 ======================= */
  // tier: p 필수(제출 불가) / r 기준 미충족 / y 형식 주의
  function endsHagi(s) { return /하기\s*[.。]?\s*$/.test(String(s || '').trim()); }
  C.validate = function (ctx) {
    var subj = ctx.subject, term = ctx.term, plan = ctx.plan || {}, std = ctx.std, weeks = term.weeks || [], M = [];
    var add = function (tier, step, loc, msg, rule) { M.push({ tier: tier, step: step, loc: loc || '', msg: msg, rule: rule || '' }); };
    var cfg = function (k) { return term[k] != null ? term[k] : C.DEFAULTS[k]; };
    var credits = +subj.credits || 0, cat = subj.category;
    var scale = std ? (std.scale || C.scaleOf(subj)) : C.scaleOf(subj);
    // 0 성취기준
    if (!std) add('p', 0, 'std0', '성취기준 자료가 없습니다. 0단계에서 성취기준을 먼저 입력하세요.', 'std-missing');
    else if (std.source === 'teacher') {
      std.standards.forEach(function (s, i) {
        if (!s.code || !s.text) add('p', 0, 'std0:' + i, (i + 1) + '번째 성취기준: 코드와 문장을 모두 입력하세요.', 'std-empty');
        var low = scale[scale.length - 1];
        if (!(s.levels || {})[scale[0]] || !(s.levels || {})[low]) add('p', 0, 'std0:' + i, '[' + (s.code || (i + 1)) + '] 성취수준 ' + scale[0] + '와 ' + low + '는 반드시 입력해야 합니다.', 'std-level');
      });
    }
    // 1 머리
    var head = plan.head || {};
    if (!(head.teachers || []).filter(Boolean).length) add('p', 1, 'teachers', '지도교사를 1명 이상 입력하세요.', 'teacher');
    // 2 교수·학습 운영 계획
    var W = plan.weeks || {}, edu = 0, career = 0, bgDone = {}, used = {};
    weeks.forEach(function (w) {
      var x = W[w.id] || {};
      edu += +x.edu || 0; career += +x.career || 0;
      (x.bg || []).forEach(function (b) { bgDone[b.item] = (bgDone[b.item] || 0) + (+b.hours || 0); });
      (x.std || []).forEach(function (c) { used[c] = 1; });
      if (credits && (+x.edu || 0) > credits) add('p', 2, 'w:' + w.id, C.weekLabel(w) + ': 디지털 기반 수업 시수가 이수단위(' + credits + ')를 넘습니다.', 'week-cap');
      if (credits && (+x.career || 0) > credits) add('p', 2, 'w:' + w.id, C.weekLabel(w) + ': 진로 연계 시수가 이수단위(' + credits + ')를 넘습니다.', 'week-cap');
      var bgw = (x.bg || []).reduce(function (a, b) { return a + (+b.hours || 0); }, 0);
      if (credits && bgw > credits) add('p', 2, 'w:' + w.id, C.weekLabel(w) + ': 범교과 시수가 이수단위(' + credits + ')를 넘습니다.', 'week-cap');
      String(x.focus || '').split('\n').filter(function (l) { return l.trim(); }).forEach(function (l) { if (!endsHagi(l)) add('y', 2, 'w:' + w.id, C.weekLabel(w) + ' 주안점: \'' + l.trim().slice(0, 20) + '…\' → \'~하기\'로 끝나게 써 주세요.', 'hagi'); });
    });
    var needEdu = Math.ceil(credits * cfg('eduMult') * 0.1);
    if (edu < needEdu) add('r', 2, 'sum:edu', '디지털 기반 수업(에듀테크)이 ' + edu + '시간입니다. 기준 ' + needEdu + '시간(이수단위×' + cfg('eduMult') + '의 10%) 이상이어야 합니다.', 'edu');
    if (career < 2) add('r', 2, 'sum:career', '진로 연계 수업이 ' + career + '차시입니다. 학기당 2차시 이상이어야 합니다.', 'career');
    C.bgFor(term.bg, subj.grade, term.sem, subj.name).forEach(function (b) { if ((bgDone[b.item] || 0) < b.hours) add('r', 2, 'sum:bg', '범교과 \'' + b.item + '\' ' + (bgDone[b.item] || 0) + '/' + b.hours + '시간 (부족)', 'bg'); });
    if (std) {
      var miss = std.standards.filter(function (s) { return !used[s.code]; });
      if (miss.length) add('r', 2, 'sum:std', '수업 계획에 한 번도 쓰지 않은 성취기준 ' + miss.length + '개: ' + miss.slice(0, 6).map(function (s) { return s.code; }).join(', ') + (miss.length > 6 ? ' 외' : ''), 'std-cover');
    }
    // 3
    var pu = plan.purpose || {};
    if (!(pu.goals || []).filter(Boolean).length) add('p', 3, 'goals', '평가의 목적(교과 목표)을 입력하세요.', 'goal');
    if (!(pu.dirs || []).filter(Boolean).length) add('p', 3, 'dirs', '평가의 기본 방향을 입력하세요.', 'dir');
    // 4
    var lv = plan.levels || {};
    if (std) {
      std.areas.forEach(function (a) { var t = (lv.areaTitles || {})[a.no]; if (!(t != null ? t : a.title)) add('y', 4, 'area:' + a.no, a.no + '번 영역 제목이 비어 있습니다.', 'area-title'); });
      var sem = C.semLevels(subj, plan, std);
      Object.keys(sem).forEach(function (L) { C.CAT3.forEach(function (cat3) { if (!((sem[L] || {})[cat3] || '').trim()) add('p', 4, 'sem:' + L, '학기 단위 성취수준 ' + L + ' · ' + cat3 + '이(가) 비어 있습니다.', 'sem-level'); }); });
      if (subj.minimum && !(std.minimumLevels || []).length && !(lv.minimumText || '').trim()) add('p', 4, 'minimum', '최소 성취수준 진술문을 입력하세요.', 'minimum');
    }
    // 5 평가 종류와 반영 비율
    var ev = plan.eval || {}, exams = C.activeExams(ev), perf = ev.perf || [];
    var ft = C.firstTaught(plan, weeks), ex = 0, pt = 0, es = 0;
    exams.forEach(function (e) {
      ex += +e.pct || 0; es += (+e.pct || 0) * (100 - (+e.sel || 0)) / 100;
      var nm = e.name + ' 정기시험';
      if (!(+e.pct > 0)) add('p', 5, 'exam:' + e.k, nm + ': 반영비율을 입력하세요.', 'exam-pct');
      if (!(e.stds || []).length) add('p', 5, 'exam:' + e.k, nm + ': 성취기준을 고르세요.', 'exam-std');
      if ((e.stds || []).length > cfg('maxStd')) add('p', 5, 'exam:' + e.k, nm + ': 성취기준은 ' + cfg('maxStd') + '개까지입니다.', 'exam-max');
      if (!(e.elems || []).filter(Boolean).length) add('p', 5, 'exam:' + e.k, nm + ': 평가 요소를 입력하세요.', 'exam-elem');
      (e.elems || []).filter(Boolean).forEach(function (el) { if (!endsHagi(el)) add('y', 5, 'exam:' + e.k, nm + ' 평가 요소 \'' + el + '\' → \'~하기\'로 끝나게 써 주세요.', 'hagi'); });
      var ew = C.examWeeks(weeks, e.n, subj.grade), last = ew.length ? ew[ew.length - 1] : weeks.length - 1;
      (e.stds || []).forEach(function (c) { if (ft[c] == null || ft[c] > last) add('p', 5, 'exam:' + e.k, nm + ': [' + c + ']은(는) 시험 전에 가르치지 않은 성취기준입니다(선행 평가).', 'prior'); });
    });
    perf.forEach(function (p, i) {
      var nm = '수행평가 ' + (i + 1) + (p.name ? '(' + p.name + ')' : '');
      pt += +p.pct || 0; es += +p.essay || 0;
      if (!String(p.name || '').trim()) add('p', 5, 'perf:' + p.id, nm + ': 영역명을 입력하세요.', 'perf-name');
      if (!(+p.pct > 0)) add('p', 5, 'perf:' + p.id, nm + ': 반영비율을 입력하세요.', 'perf-pct');
      if ((+p.essay || 0) > (+p.pct || 0)) add('p', 5, 'perf:' + p.id, nm + ': 논술형 비율이 영역 비율보다 큽니다.', 'perf-essay');
      if (!p.week) add('p', 5, 'perf:' + p.id, nm + ': 평가 시기를 고르세요.', 'perf-week');
      var wi = C.weekIndex(weeks, p.week);
      var lo = C.weekIndex(weeks, term.perfFrom), hi = C.weekIndex(weeks, term.perfTo);
      if (p.week && ((lo >= 0 && wi < lo) || (hi >= 0 && wi > hi))) add('p', 5, 'perf:' + p.id, nm + ': 수행평가 실시 기간 밖의 주입니다.', 'perf-period');
      if (!(p.stds || []).length) add('p', 5, 'perf:' + p.id, nm + ': 성취기준을 고르세요.', 'perf-std');
      (p.stds || []).forEach(function (c) { if (ft[c] == null || (wi >= 0 && ft[c] > wi)) add('p', 5, 'perf:' + p.id, nm + ': [' + c + ']은(는) 평가 주 이전에 가르치지 않은 성취기준입니다(선행 평가).', 'prior'); });
      (p.elements || []).forEach(function (e) { if (e.name && !endsHagi(e.name)) add('y', 5, 'perf:' + p.id, nm + ' 평가 요소 \'' + e.name + '\' → \'~하기\'로 끝나게 써 주세요.', 'hagi'); });
    });
    if (r2(ex + pt) !== 100) add('p', 5, 'sum', '정기시험(' + r2(ex) + '%) + 수행평가(' + r2(pt) + '%) = ' + r2(ex + pt) + '% → 100%가 되어야 합니다.', 'total');
    if (pt < cfg('perfMin')) add('p', 5, 'sum', '수행평가 비율이 ' + r2(pt) + '%입니다. ' + cfg('perfMin') + '% 이상이어야 합니다.', 'perf-min');
    var essMin = cat === '예술·체육' ? cfg('essMinArt') : cfg('essMin');
    if (r2(es) < essMin) add('p', 5, 'sum', '논술형 반영비율이 ' + r2(es) + '%입니다. ' + essMin + '% 이상이어야 합니다.', 'essay-min');
    if (!exams.length && perf.length < 4) add('p', 5, 'sum', '정기시험이 없으면 수행평가를 4개 영역 이상 두어야 합니다.', 'perf4');
    var tie = ev.tie || [];
    if (perf.length && perf.some(function (p) { return tie.indexOf(p.id) < 0; })) add('p', 5, 'tie', '동점자 처리 우선순위를 모든 수행평가 영역에 매기세요.', 'tie');
    // 6
    var cc = C.catConf(term, cat);
    if (cc.policy === 'choose' && !(plan.grading || {}).split) add('p', 6, 'split', '분할점수 산출 방식(고정/추정)을 고르세요.', 'split');
    // 7 수행평가 세부기준
    var banned = cfg('banned');
    perf.forEach(function (p, i) {
      var nm = '수행평가 ' + (i + 1) + (p.name ? '(' + p.name + ')' : ''), loc = 'p7:' + p.id;
      if (!(p.tasks || []).filter(Boolean).length) add('p', 7, loc, nm + ': 수행과제를 입력하세요.', 'task');
      if (!(p.methods || []).length) add('p', 7, loc, nm + ': 평가 방법을 고르세요.', 'method');
      if ((+p.essay || 0) > 0 && (p.methods || []).indexOf('논술') < 0) add('y', 7, loc, nm + ': 논술형이 있는데 평가 방법에 \'논술\'이 체크되지 않았습니다(구술 형태면 그대로 두어도 됨).', 'essay-check');
      if (cfg('ideasOn')) { var ni = (p.ideas || []).filter(Boolean).length; if (ni < 2 || ni > 4) add('y', 7, loc, nm + ': 핵심 성취 아이디어는 2~4개 적습니다(현재 ' + ni + '개).', 'ideas'); }
      var els = p.elements || [];
      if (!els.length) { add('p', 7, loc, nm + ': 평가 요소를 1개 이상 만드세요.', 'elem'); return; }
      var units = 0, sum = 0, base = 0;
      els.forEach(function (e, ei) {
        var lst = (e.subs && e.subs.length) ? e.subs : [e];
        sum += +e.score || 0;
        lst.forEach(function (u) {
          units++;
          var L = u.levels || [], en = nm + ' · ' + (u.name || e.name || ('요소 ' + (ei + 1)));
          if (L.length < 2) { add('p', 7, loc, en + ': 수행수준을 2개 이상 두세요.', 'levels'); return; }
          L.forEach(function (l, li) {
            if (!String(l.text || '').trim() && (p.scale || li < L.length - 1)) add('p', 7, loc, en + ' ' + (li + 1) + '번째 수준: 채점기준을 입력하세요.', 'level-text');
            var hit = banned.filter(function (b) { return String(l.text || '').indexOf(b) >= 0; });
            if (hit.length && li < L.length - 1) add('r', 7, loc, en + ' ' + (li + 1) + '번째 수준: \'' + hit.join(', ') + '\' 표현은 채점기준으로 쓸 수 없습니다.', 'banned');
          });
          if (p.scale) return;
          var sc = L.map(function (l) { return +l.score; });
          var umax = (e.subs && e.subs.length) ? +u.score : +e.score;
          if (sc[0] !== umax) add('p', 7, loc, en + ': 맨 위 수준 점수(' + sc[0] + ')가 배점(' + umax + ')과 다릅니다.', 'top-score');
          var d = sc[0] - sc[1], eq = sc.every(function (v, k) { return k === 0 || r2(sc[k - 1] - v) === r2(d); });
          if (!eq || d <= 0) add('p', 7, loc, en + ': 수준 사이 점수 간격이 같아야 합니다(' + sc.join('·') + ').', 'interval');
          var min = Math.min.apply(null, sc);
          if (sc[sc.length - 1] !== min || sc.filter(function (v) { return v === min; }).length > 1) add('p', 7, loc, en + ': 기본점수(맨 아래)가 가장 낮은 수준이어야 합니다.', 'base-low');
          base += sc[sc.length - 1] || 0;
        });
        if (e.subs && e.subs.length && r2(e.subs.reduce(function (a, s) { return a + (+s.score || 0); }, 0)) !== r2(+e.score || 0)) add('p', 7, loc, nm + ' · ' + e.name + ': 세부 요소 배점 합이 요소 배점과 다릅니다.', 'sub-sum');
      });
      if (!p.scale) {
        if (r2(sum) !== r2(+p.pct || 0)) add('p', 7, loc, nm + ': 평가 요소 배점 합(' + r2(sum) + ')이 영역 만점(' + r2(p.pct) + ')과 다릅니다.', 'score-sum');
        var ratio = p.pct ? base / p.pct * 100 : 0, lo2 = cfg('baseMin'), hi2 = cfg('baseMax');
        var bad = ratio < lo2 || (cat === '공통과목' && cfg('baseCommonLT40') ? ratio >= hi2 : ratio > hi2);
        if (bad) add('p', 7, loc, nm + ': 기본점수 합(' + r2(base) + '점)이 만점의 ' + r2(ratio) + '%입니다. ' + lo2 + '~' + hi2 + '% 범위여야 합니다.', 'base-ratio');
      }
      if ((+p.pct || 0) > 30 && units < 2) add('p', 7, loc, nm + ': 비율이 30%를 넘는 영역은 평가 요소(세부 요소)를 2개 이상 두어야 합니다.', 'units30');
    });
    // 8
    var af = (plan.affective || {}).rows || [];
    var okAf = af.filter(function (r) { return String(r.elem || '').trim() && (r.stds || []).length && String(r.method || '').trim(); }).length;
    if (okAf < 2) add('p', 8, 'aff', '정의적 능력 평가 요소를 2개 이상(요소·성취기준·평가 방법 모두) 작성하세요.', 'affective');
    return M;
  };
  C.count = function (M) { var c = { p: 0, r: 0, y: 0 }; M.forEach(function (m) { c[m.tier]++; }); return c; };
  C.activeExams = function (ev) {
    var n = +(ev.examCount != null ? ev.examCount : 2), E = ev.exams || [{}, {}], out = [];
    if (n === 2) [0, 1].forEach(function (k) { out.push(Object.assign({ k: k, n: k + 1, name: (k + 1) + '차' }, E[k] || {})); });
    else if (n === 1) { var k = (+ev.examOne || 2) - 1; out.push(Object.assign({ k: k, n: k + 1, name: (k + 1) + '차' }, E[k] || {})); }
    return out;
  };
  C.catConf = function (term, cat) {
    var cs = (term.categories || C.DEFAULTS.categories);
    return cs[cat] || cs['기타'] || C.DEFAULTS.categories['기타'];
  };
  // 학기 단위 성취수준: 직접 입력 > 자료의 영역별 성취수준 이어 붙이기
  C.semLevels = function (subj, plan, std) {
    var lv = (plan.levels || {}), own = lv.semLevels || {}, scale = std.scale || C.scaleOf(subj), out = {};
    // 교양처럼 학기 단위 성취수준이 'P' 하나뿐인 자료는 그 단계를 따른다
    var k0 = (std.areaLevels || [])[0] && Object.keys(std.areaLevels[0].levels || {});
    if (k0 && k0.length && k0.every(function (k) { return scale.indexOf(k) < 0; })) scale = k0;
    var alt = { '지식·이해': '지식･이해', '과정·기능': '과정･기능', '가치·태도': '가치･태도' };
    scale.forEach(function (L) {
      out[L] = {};
      C.CAT3.forEach(function (c) {
        var mine = ((own[L] || {})[c]);
        if (mine != null && mine !== '') { out[L][c] = mine; return; }
        out[L][c] = (std.areaLevels || []).map(function (a) { var x = (a.levels || {})[L] || {}; return x[c] || x[alt[c]] || ''; }).filter(Boolean).join(' ');
      });
    });
    return out;
  };

  /* ======================= HWPX 출력용 변환 ======================= */
  C.toExport = function (ctx) {
    var subj = ctx.subject, term = ctx.term, plan = ctx.plan || {}, std = ctx.std || { areas: [], standards: [], scale: C.scaleOf(subj) };
    var weeks = term.weeks || [], W = plan.weeks || {}, ev = plan.eval || {}, perf = ev.perf || [];
    var scale = std.scale || C.scaleOf(subj), byCode = {};
    std.standards.forEach(function (s) { byCode[s.code] = s; });
    var lvList = function (s) { return scale.map(function (L) { var ov = ((plan.levels || {}).override || {})[s.code] || {}; return { lv: L, text: ov[L] != null ? ov[L] : ((s.levels || {})[L] || '') }; }); };
    var cfg = function (k) { return term[k] != null ? term[k] : C.DEFAULTS[k]; };
    // 주차 → 달
    var months = [], mk = {};
    var perfByWeek = {};
    perf.forEach(function (p) { if (p.week) (perfByWeek[p.week] = perfByWeek[p.week] || []).push(p.name); });
    weeks.forEach(function (w) {
      var key = w.y + '-' + w.m;
      if (!mk[key]) { mk[key] = { m: w.m, label: (w.y !== term.year && w.m < 3 ? String(w.y).slice(2) + '년 ' : '') + w.m + '월', weeks: [] }; months.push(mk[key]); }
      var x = W[w.id] || {}, stars = [];
      if (+x.edu) stars.push({ label: '디지털 기반 수업(에듀테크)', hours: +x.edu });
      if (+x.career) stars.push({ label: '진로 연계 수업', hours: +x.career });
      (x.bg || []).forEach(function (b) { if (b.item) stars.push({ label: '범교과 학습: ' + b.item, hours: +b.hours || 1 }); });
      (perfByWeek[w.id] || []).forEach(function (n) { stars.push({ label: '수행평가 연계(' + n + ')' }); });
      var focus = String(x.focus || '').split('\n').filter(function (l) { return l.trim(); });
      (term.extraFields || []).forEach(function (f, fi) { var v = ((x.extra || {})[fi] || '').trim(); if (v) focus.push('[' + f + '] ' + v); });
      mk[key].weeks.push({ w: w.w, range: w.range, unit: String(x.unit || '').split('\n').filter(function (l) { return l.trim(); }),
        std: (x.std || []).map(function (c) { return byCode[c] ? '[' + c + '] ' + byCode[c].text : '[' + c + ']'; }).concat(String(x.stdFree || '').split('\n').filter(function (l) { return l.trim(); })),
        methods: (x.methods || []).filter(Boolean), stars: stars, focus: focus });
    });
    var eduHours = weeks.reduce(function (a, w) { return a + (+(W[w.id] || {}).edu || 0); }, 0);
    var pu = plan.purpose || {};
    var lv = plan.levels || {};
    var areas = std.areas.map(function (a) {
      var t = (lv.areaTitles || {})[a.no]; return { title: t != null ? t : a.title, standards: std.standards.filter(function (s) { return (s.areaNo || 1) === a.no; }).map(function (s) { return { code: s.code, text: s.text, levels: lvList(s) }; }) };
    });
    if (!areas.length && std.standards.length) areas = [{ title: '', standards: std.standards.map(function (s) { return { code: s.code, text: s.text, levels: lvList(s) }; }) }];
    var minimum = null;
    if (subj.minimum) {
      if ((std.minimumLevels || []).length) minimum = { level: scale[scale.length - 1], rate: 40, areas: std.minimumLevels };
      else if ((lv.minimumText || '').trim()) minimum = { level: scale[scale.length - 1], rate: 40, areas: [{ code: '', area: '', area_level: {}, standard_level: lv.minimumText.split('\n'), minimum_performance: [] }] };
    }
    var weekOf = function (id) { return weeks[C.weekIndex(weeks, id)]; };
    var examWhen = function (n) { var ix = C.examWeeks(weeks, n, subj.grade); if (!ix.length) return ''; var a = C.weekLabel(weeks[ix[0]]), b = C.weekLabel(weeks[ix[ix.length - 1]]); return a === b ? a : a + ' ~ ' + b; };
    var n = +(ev.examCount != null ? ev.examCount : 2), E = ev.exams || [{}, {}], exams = [];
    [0, 1].forEach(function (k) {
      var on = n === 2 || (n === 1 && (+ev.examOne || 2) === k + 1);
      var e = E[k] || {};
      if (n === 0) return;
      exams.push(on ? { name: (k + 1) + '차', pct: +e.pct || 0, sel: +e.sel || 0, ess: 100 - (+e.sel || 0), stds: e.stds || [], elems: (e.elems || []).filter(Boolean), when: examWhen(k + 1) } : { name: (k + 1) + '차', skip: true });
    });
    var cc = C.catConf(term, subj.category), g = plan.grading || {}, grading;
    if (cc.policy === 'P') grading = { sentence: '교양 과목으로 성취도 표시는 하지 않고 이수 여부(P)만을 학교생활기록부에 기록한다.', rows: [] };
    else {
      var split = cc.policy === 'fixed' ? '고정' : (g.split || '추정');
      grading = { sentence: '기준 성취율에 따른 분할점수는 성취수준별 ' + split + ' 분할 점수를 적용한다.', rows: cc.rows || [], note: cc.note || '' };
    }
    var notice = cfg('aiNotice');
    var perfDetail = perf.map(function (p) {
      var els = (p.elements || []).map(function (e) {
        var mapLv = function (L) { return (L || []).map(function (l, li, arr) { var base = !p.scale && li === arr.length - 1; return { text: base ? (l.text || cfg('baseText')) : l.text, score: p.scale ? (l.mark || l.score || '') : +l.score }; }); };
        return e.subs && e.subs.length ? { name: e.name, score: +e.score || 0, essay: !!e.essay, subs: e.subs.map(function (s) { return { name: s.name, levels: mapLv(s.levels) }; }) } : { name: e.name, score: +e.score || 0, essay: !!e.essay, levels: mapLv(e.levels) };
      });
      return { name: p.name, full: +p.pct || 0, tasks: (p.tasks || []).filter(Boolean), standards: (p.stds || []).map(function (c) { var s = byCode[c] || { code: c, text: '' }; return { code: c, text: s.text, levels: lvList(s) }; }),
        methods: (p.methods || []), methodEtc: p.etc || '', notice: notice, ai: !!p.ai, ideas: cfg('ideasOn') ? (p.ideas || []).filter(Boolean) : [], ideasLabel: '핵심 성취 아이디어', scale: !!p.scale, elements: els };
    });
    var af = ((plan.affective || {}).rows || []).filter(function (r) { return r.elem; }).map(function (r) { return { elem: r.elem, stds: (r.stds || []).map(function (c) { return byCode[c] ? '[' + c + '] ' + byCode[c].text : '[' + c + ']'; }).join('\n'), method: r.method || '' }; });
    return {
      year: term.year, sem: term.sem, grade: subj.grade, subject: subj.name, credits: subj.credits, category: subj.category, school: cfg('schoolShort'),
      teachers: ((plan.head || {}).teachers || []).filter(Boolean), months: months, eduHours: eduHours, totalHours: (+subj.credits || 0) * cfg('eduMult'),
      goal: { intro: pu.goalIntro || '', items: (pu.goals || []).filter(Boolean) }, dir: (pu.dirs || []).filter(Boolean), pol: cfg('policy'),
      areas: areas, semLevels: (function () { var rows = C.semLevels(subj, plan, std); return { scale: Object.keys(rows), rows: rows }; })(), minimum: minimum,
      exams: exams, perf: perf.map(function (p) { return { name: p.name, pct: +p.pct || 0, essayPct: +p.essay || 0, stds: p.stds || [], elems: (p.elements || []).map(function (e) { return e.name; }).filter(Boolean), when: C.weekLabel(weekOf(p.week)) }; }),
      tie: (ev.tie || []).map(function (id) { return C.indexById(perf, id); }).filter(function (i) { return i >= 0; }),
      grading: grading, perfDetail: perfDetail, affective: af, c8: cfg('c8'), c9: cfg('c9'), c10: cfg('c10')
    };
  };
  C.indexById = function (arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return i; return -1; };

  /* ======================= 기본 계획서(처음 열 때) ======================= */
  C.newPlan = function (subj, std, teacherName) {
    var ev = { examCount: 2, examOne: 2, exams: [{ pct: 0, sel: 70, stds: [], elems: [''] }, { pct: 0, sel: 70, stds: [], elems: [''] }], perf: [], tie: [] };
    if (subj.category === '예술·체육' || subj.category === '과학탐구실험' || subj.category === '교양') ev.examCount = 0;
    var goal = (std && std.goal) || {}, dir = ((std && std.evalDirection) || {}).items || [];
    return {
      head: { teachers: [teacherName || ''] },
      weeks: {},
      purpose: { goalIntro: goal.intro || '', goals: (goal.items || []).slice(), dirs: dir.map(function (d) { return d.text + (d.sub && d.sub.length ? ' ' + d.sub.join(' ') : ''); }) },
      levels: { areaTitles: {}, semLevels: {}, override: {}, minimumText: '' },
      eval: ev, grading: {}, affective: { rows: [{ elem: '', stds: [], method: '' }, { elem: '', stds: [], method: '' }] }
    };
  };
  C.uid = function () { return Math.random().toString(36).slice(2, 9); };
  return C;
});
