/*
 * admin.js — 관리자 화면: 학기 설정 · 과목 · 자료 · 공통 문구 · 통계/검증 · 출력 · 이력/휴지통
 */
(function (root) {
  'use strict';
  var App = root.App, C = root.Core, S = App.S, esc = App.esc, $ = App.$;
  var A = App.Admin = {};
  var Z = A.Z = { tab: 'term', token: null, tk: null, term: null, subjects: null, plans: null, stats: null, order: null, filt: { tier: '', grade: 0, rule: '' } };
  var TABS = [['term', '학기 설정'], ['subj', '과목'], ['data', '성취기준·범교과 자료'], ['text', '공통 문구·기준'], ['stat', '통계/검증'], ['snap', '저장 기록'], ['out', '출력'], ['log', '이력·휴지통']];

  A.open = function () {
    if (Z.token) return A.render();
    var tk = sessionStorage.getItem('admTok'); if (tk) { Z.token = tk; return A.render(); }
    App.prompt('관리자', '관리자 비밀번호를 입력하세요.', 'password').then(function (pw) {
      if (pw == null) return;
      App.call('adminLogin', { pw: pw }).then(function (r) { if (!r.ok) return; Z.token = r.token; sessionStorage.setItem('admTok', r.token); A.render(); });
    });
  };
  function put(key, v) { return App.call('aPut', { token: Z.token, key: key, v: v }).then(function (r) { if (r.code === 'AUTH') { sessionStorage.removeItem('admTok'); Z.token = null; App.alert('관리자 로그인이 만료되었습니다. 다시 로그인하세요.'); } return r; }); }
  function get(key) { return App.call('aGet', { token: Z.token, key: key }).then(function (r) { if (r.code === 'AUTH') { sessionStorage.removeItem('admTok'); Z.token = null; } return r.ok ? r.v : null; }); }
  A.put = put; A.get = get;
  function ensureTerm() {
    var b = S.boot || {}, tk = Z.tk || b.tk;
    if (!tk) { var y = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0); tk = y + '-1'; }
    Z.tk = tk;
    return Promise.all([get('term:' + tk), get('subjects:' + tk), App.curriculum()]).then(function (x) {
      var p = tk.split('-');
      Z.rawTerm = x[0] || { year: +p[0], sem: +p[1] };
      Z.term = App.termCfg(Z.rawTerm); Z.subjects = x[1] || [];
      return App.loadBoot(tk);
    });
  }
  A.render = function () {
    S.view = 'admin';
    setTimeout(function () { App.Out.preload(true); }, 1000);
    ensureTerm().then(function () {
      if (!Z.token) return App.home();
      App.setTop('<b>관리자</b> · ' + Z.term.year + '학년도 ' + Z.term.sem + '학기' + (S.boot.active && S.boot.active.year + '-' + S.boot.active.sem === Z.tk ? ' <span class="tag">현재 학기</span>' : ' <span class="tag" style="background:#fde8e6;color:#9b1c14">현재 학기 아님</span>'),
        '<button data-act="aLogout">로그아웃</button> <button data-act="goHome">교사 화면</button>');
      $('app').innerHTML = '<div class="tabs">' + TABS.map(function (t) { return '<button data-act="aTab" data-t="' + t[0] + '" class="' + (Z.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div id="aBody"></div>';
      A['t_' + Z.tab]();
    });
  };
  App.ACT.aTab = function (el) { Z.tab = el.dataset.t; A.render(); };
  App.ACT.aLogout = function () { sessionStorage.removeItem('admTok'); Z.token = null; App.ACT.goHome(); };
  function saveTerm(msg) { return put('term:' + Z.tk, Z.rawTerm).then(function (r) { if (r.ok) { Z.term = App.termCfg(Z.rawTerm); if (S.tk === Z.tk) S.term = Z.term; App.toast(msg || '저장했습니다'); } return r; }); }
  A.saveTerm = saveTerm;
  function saveSubjects(msg) { return put('subjects:' + Z.tk, Z.subjects).then(function (r) { if (r.ok) App.toast(msg || '과목 목록을 저장했습니다'); return r; }); }

  /* ================= 학기 설정 ================= */
  A.t_term = function () {
    var t = Z.rawTerm, T = Z.term, W = t.weeks || [], terms = (S.boot.terms || []).slice();
    if (terms.indexOf(Z.tk) < 0) terms.push(Z.tk);
    var h = '<div class="sec"><h2>학년도·학기</h2><div class="row"><select id="tkSel" style="max-width:200px">' + terms.sort().map(function (k) { var p = k.split('-'); return '<option value="' + k + '" ' + (k === Z.tk ? 'selected' : '') + '>' + p[0] + '학년도 ' + p[1] + '학기</option>'; }).join('') + '</select>' +
      '<button data-act="aTkGo">열기</button><button data-act="aTkNew">새 학기 만들기</button><button class="pri" data-act="aActive">이 학기를 현재 학기로 (교사 화면에 표시)</button></div></div>';
    h += '<div class="sec"><h2>학사일정 <span class="note" style="font-weight:400">연간 학사일정 PDF를 올리면 주차·날짜·행사를 읽습니다</span></h2>' +
      '<div class="row"><input type="file" id="calFile" accept=".pdf" style="max-width:320px"><button data-act="aCal">읽기</button></div>' +
      (t.calDays ? '<div class="f2"><label>학기 시작</label><input type="date" id="semS" value="' + esc(t.semStart || '') + '" style="max-width:180px"></div><div class="f2"><label>학기 끝</label><input type="date" id="semE" value="' + esc(t.semEnd || '') + '" style="max-width:180px"></div>' +
        '<div class="f2"><label>주 번호 정하기</label><div class="seg"><button data-act="aRule" data-v="thu" class="' + ((t.weekRule || 'thu') === 'thu' ? 'on' : '') + '">목요일이 속한 달 (기본)</button><button data-act="aRule" data-v="first" class="' + (t.weekRule === 'first' ? 'on' : '') + '">1일이 속한 주 = 1주</button></div></div><button data-act="aRebuild">주차 다시 만들기</button>' : '') +
      (W.length ? '<div class="memo" style="margin-top:8px">' + W.length + '주 · 수업일 ' + C.schoolDays(W) + '일' + (t.pdfDays ? ' (학사일정 표기 ' + t.pdfDays + '일' + (t.pdfDays === C.schoolDays(W) ? ' · 일치' : ' · <b>다름 – 날짜와 휴일을 확인하세요</b>') + ')' : '') + '</div>' +
        '<div class="tw" style="max-height:340px;overflow:auto"><table class="t"><tr><th>주</th><th>기간</th><th>정기시험(1·2·3학년)</th><th>행사</th></tr>' + W.map(function (w) { var ev = []; w.days.forEach(function (d) { d.ev.forEach(function (e) { ev.push('<span class="ev ' + (e.h ? 'h' : '') + '">' + d.d + '일 ' + esc(e.t) + '</span>'); }); }); return '<tr><td>' + C.weekLabel(w) + '</td><td>' + esc(w.range) + '</td><td>' + [1, 2, 3].map(function (g) { return (w.examBy || {})[g] || '-'; }).join(' · ') + '</td><td><div class="evs">' + ev.join('') + '</div></td></tr>'; }).join('') + '</table></div>' : '<div class="note" style="margin-top:6px">아직 주차가 없습니다.</div>') + '</div>';
    h += '<div class="sec"><h2>수행평가 일정</h2><div class="f2"><label>실시 가능 기간</label><div class="row"><select id="pFrom" style="max-width:220px">' + weekOpts(t.perfFrom, '처음부터') + '</select> ~ <select id="pTo" style="max-width:220px">' + weekOpts(t.perfTo, '끝까지') + '</select></div></div>' +
      '<div class="f2"><label>일람표 제출일</label><input type="date" id="ilram" value="' + esc(t.ilram || '') + '" style="max-width:180px"></div></div>';
    h += '<div class="sec"><h2>검증 기준</h2><div class="grid2"><div>' +
      num('eduMult', '에듀테크 기준: 이수단위 ×', T.eduMult, '의 10%') + num('perfMin', '수행평가 최소', T.perfMin, '%') + num('essMin', '논술형 최소', T.essMin, '%') + num('essMinArt', '논술형 최소(예술·체육)', T.essMinArt, '%') + num('maxStd', '정기시험 성취기준 최대', T.maxStd, '개') +
      '</div><div>' + num('baseMin', '기본점수 합 최소', T.baseMin, '% (영역 만점 대비)') + num('baseMax', '기본점수 합 최대', T.baseMax, '%') +
      '<div class="f2"><label>공통과목 기본점수</label><label><input type="checkbox" id="baseLT" ' + (T.baseCommonLT40 ? 'checked' : '') + '> 최대값 미만(&lt;)으로 검사</label></div>' +
      '<div class="f2"><label>핵심 성취 아이디어</label><label><input type="checkbox" id="ideasOn" ' + (T.ideasOn !== false ? 'checked' : '') + '> 칸 사용</label></div>' +
      '<div class="f2"><label>학교 이름(표 칸)</label><input type="text" id="schoolShort" value="' + esc(T.schoolShort || '정왕고') + '" style="max-width:160px"></div></div></div>' +
      '<div class="f2"><label>수업 방법 목록</label><textarea id="methods">' + esc((T.methods || []).join('\n')) + '</textarea></div>' +
      '<div class="f2"><label>주차별 추가 칸</label><div><textarea id="extraF" placeholder="한 줄에 하나 (예: 수업 자료)">' + esc((T.extraFields || []).join('\n')) + '</textarea><div class="note">교사 화면 주차마다 칸이 생기고, 출력에서는 주안점 칸 아래에 [칸 이름] 내용으로 붙습니다.</div></div></div>' +
      '<button class="pri" data-act="aTermSave">학기 설정 저장</button></div>';
    $('aBody').innerHTML = h;
  };
  function num(id, label, v, unit) { return '<div class="f2"><label>' + label + '</label><div class="row"><input type="number" id="n_' + id + '" value="' + esc(v) + '">' + unit + '</div></div>'; }
  function weekOpts(sel, first) { return '<option value="">' + first + '</option>' + (Z.rawTerm.weeks || []).map(function (w) { return '<option value="' + w.id + '" ' + (w.id === sel ? 'selected' : '') + '>' + C.weekLabel(w) + ' (' + w.range + ')</option>'; }).join(''); }
  App.ACT.aTkGo = function () { Z.tk = $('tkSel').value; A.render(); };
  App.ACT.aTkNew = function () {
    App.prompt('새 학기', '학년도-학기를 입력하세요 (예: 2027-2).', 'text', (Z.term.sem === 1 ? Z.term.year + '-2' : (Z.term.year + 1) + '-1')).then(function (v) {
      if (!v) return; if (!/^\d{4}-[12]$/.test(v.trim())) return App.alert('형식: 2027-2');
      var p = v.trim().split('-'), prev = Z.rawTerm;
      var nt = { year: +p[0], sem: +p[1] };
      ['policy', 'c8', 'c9', 'c10', 'categories', 'fixedWarn', 'baseText', 'aiNotice', 'banned', 'eduMult', 'perfMin', 'essMin', 'essMinArt', 'baseMin', 'baseMax', 'baseCommonLT40', 'ideasOn', 'methods', 'extraFields', 'schoolShort', 'maxStd', 'notice'].forEach(function (k) { if (prev[k] != null) nt[k] = prev[k]; });
      if (prev.calDays && +p[0] === prev.year) { nt.calDays = prev.calDays; nt.pdfSem = prev.pdfSem; }
      put('term:' + v.trim(), nt).then(function () { Z.tk = v.trim(); A.render(); App.toast('새 학기를 만들었습니다. 학사일정과 과목을 정하세요.'); });
    });
  };
  App.ACT.aActive = function () {
    App.confirm(Z.term.year + '학년도 ' + Z.term.sem + '학기를 현재 학기로 정할까요? 교사 화면에 이 학기 과목이 나옵니다.').then(function (ok) {
      if (ok) put('active', { year: Z.term.year, sem: Z.term.sem }).then(function () { App.loadBoot().then(A.render); });
    });
  };
  App.ACT.aCal = function () {
    var f = $('calFile'); if (!f.files[0]) return App.alert('학사일정 PDF를 고르세요.');
    var done = App.busy('학사일정을 읽는 중…');
    Promise.all([App.readFile(f), App.Out.pdfjs()]).then(function (x) {
      return x[1].getDocument({ data: new Uint8Array(x[0].buf) }).promise.then(function (doc) {
        var pages = [], chain = Promise.resolve();
        for (var i = 1; i <= doc.numPages; i++) (function (n) {
          chain = chain.then(function () { return doc.getPage(n); }).then(function (pg) {
            var vp = pg.getViewport({ scale: 1 });
            return pg.getTextContent().then(function (tc) {
              pages.push({ width: vp.width, height: vp.height, items: tc.items.map(function (i) { return { str: i.str, x: i.transform[4], top: vp.height - i.transform[5] - i.height, w: i.width, h: i.height }; }) });
              var txt = tc.items.map(function (i) { return i.str; }).join('');
              var m = /\((\d)\s*학기\s*(\d+)\s*일\)/.exec(txt.replace(/\s+/g, ' ')) || /(\d)학기\s*(\d+)일/.exec(txt.replace(/\s+/g, ''));
              if (m) { Z.pdfDaysBySem = Z.pdfDaysBySem || {}; Z.pdfDaysBySem[m[1]] = +m[2]; }
            });
          });
        })(i);
        return chain.then(function () { return pages; });
      });
    }).then(function (pages) {
      var days = C.parseCalendarPages(pages, Z.term.year);
      if (!days.length) throw new Error('학사일정 표를 읽지 못했습니다. (날짜·요일 머리글이 있는 연간 학사일정 PDF인지 확인하세요)');
      var sems = C.guessSemesters(days), t = Z.rawTerm;
      t.calDays = days; t.semStart = sems[t.sem].start; t.semEnd = sems[t.sem].end; t.pdfDays = (Z.pdfDaysBySem || {})[t.sem] || null;
      t.weeks = C.buildWeeks(days, t.semStart, t.semEnd, t.weekRule || 'thu');
      done(); return saveTerm('학사일정을 읽었습니다 (' + t.weeks.length + '주)');
    }).then(function () { A.render(); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  App.ACT.aRule = function (el) { Z.rawTerm.weekRule = el.dataset.v; App.ACT.aRebuild(); };
  App.ACT.aRebuild = function () {
    var t = Z.rawTerm; if ($('semS')) { t.semStart = $('semS').value; t.semEnd = $('semE').value; }
    t.weeks = C.buildWeeks(t.calDays || [], t.semStart, t.semEnd, t.weekRule || 'thu');
    saveTerm('주차를 다시 만들었습니다').then(A.render);
  };
  App.ACT.aTermSave = function () {
    var t = Z.rawTerm, g = function (id) { var e = $('n_' + id); return e && e.value !== '' ? +e.value : undefined; };
    t.perfFrom = $('pFrom').value; t.perfTo = $('pTo').value; t.ilram = $('ilram').value;
    ['eduMult', 'perfMin', 'essMin', 'essMinArt', 'maxStd', 'baseMin', 'baseMax'].forEach(function (k) { var v = g(k); if (v != null) t[k] = v; });
    t.baseCommonLT40 = $('baseLT').checked; t.ideasOn = $('ideasOn').checked; t.schoolShort = $('schoolShort').value.trim() || '정왕고';
    t.methods = $('methods').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    t.extraFields = $('extraF').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    saveTerm().then(A.render);
  };

  /* ================= 과목 ================= */
  var CATS = ['공통과목', '과학탐구실험', '선택교과', '예술·체육', '교양', '기타'];
  A.t_subj = function () {
    var subs = Z.subjects.slice().sort(function (a, b) { return a.grade - b.grade || a.name.localeCompare(b.name, 'ko'); });
    var h = '<div class="sec"><h2>편제로 과목 만들기</h2><div class="note">교육과정 편제 업로드 양식(엑셀)을 올리면 이 학기(' + Z.term.year + '-' + Z.term.sem + ')에 맞는 과목을 학년별로 골라 목록을 만듭니다. (예: 1학기면 1학년 1-1, 2학년 2-1, 3학년 3-1 열 · 미개설 제외)</div>' +
      '<div class="row" style="margin-top:6px"><input type="file" id="pjFile" accept=".xlsx" style="max-width:320px"><button data-act="aPj">올려서 목록 만들기</button><button data-act="aPjStored">저장된 편제로 다시 만들기</button><a href="data/pyeonje_template.xlsx" download="교육과정_편제_업로드양식.xlsx">편제 양식 받기(2027 예시 포함)</a></div></div>';
    h += '<div class="sec"><h2>취합 과목 (' + subs.length + ') <button class="sm" data-act="aSubAdd">+ 과목 추가</button><button class="sm pri" data-act="aSubSave">변경 저장</button></h2>' +
      '<div class="note">분류는 5단계(기준 성취율) 표와 검증 기준에 쓰입니다. \'기타\'는 성취수준 단계와 성취율 표를 따로 고릅니다. 최소 성취수준 대상은 기본으로 1학년 공통과목·과학탐구실험입니다.</div>' +
      '<div class="tw"><table class="t"><tr><th>학년</th><th>과목</th><th>단위</th><th>분류</th><th>성취수준</th><th>최소 성취수준</th><th>자료</th><th>상태</th><th>관리</th></tr>' +
      subs.map(function (s) {
        var st = S.status[s.id] || {}, i = Z.subjects.indexOf(s);
        return '<tr><td><input type="number" min="1" max="3" style="width:52px" data-sub="' + i + '.grade" value="' + s.grade + '"></td><td><input type="text" data-sub="' + i + '.name" value="' + esc(s.name) + '" style="min-width:150px"></td>' +
          '<td><input type="number" min="0" style="width:56px" data-sub="' + i + '.credits" value="' + s.credits + '"></td>' +
          '<td><select data-sub="' + i + '.category">' + CATS.map(function (c) { return '<option ' + (c === s.category ? 'selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
          (s.category === '기타' ? '<div class="note">5번 표: <select data-sub="' + i + '.otherTable">' + CATS.filter(function (c) { return c !== '기타'; }).map(function (c) { return '<option ' + (c === (s.otherTable || '선택교과') ? 'selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' : '') + '</td>' +
          '<td><select data-sub="' + i + '.scale"><option value="ABCDE" ' + (s.scale === 'ABCDE' ? 'selected' : '') + '>A~E</option><option value="ABC" ' + (s.scale === 'ABC' ? 'selected' : '') + '>A~C</option></select></td>' +
          '<td class="c"><input type="checkbox" data-sub="' + i + '.minimum" ' + (s.minimum ? 'checked' : '') + '></td>' +
          '<td>' + (C.findSubject(S.cur, s.name) && (C.findSubject(S.cur, s.name).standards || []).length ? '<span class="tag">있음</span>' : ((S.boot.shared || []).indexOf(C.norm(s.name)) >= 0 ? '<span class="tag">공용</span>' : '<span class="tag" style="background:#fde8e6;color:#9b1c14">없음</span>')) + '</td>' +
          '<td><span class="st ' + App.stClass(st.state) + '">' + esc(st.state || '미작성') + '</span>' + (st.hasPw ? ' 🔒' : '') + '</td>' +
          '<td><button class="sm" data-act="aSubMenu" data-sid="' + s.id + '">…</button></td></tr>';
      }).join('') + '</table></div></div>';
    h += '<div class="sec"><h2>교사 명단 <span class="note" style="font-weight:400">지도교사 입력 칸에서 고를 수 있게 합니다 (한 줄에 한 명)</span></h2><textarea id="roster" style="min-height:90px">' + esc((S.boot.roster || []).join('\n')) + '</textarea><button data-act="aRoster">명단 저장</button></div>';
    $('aBody').innerHTML = h;
    document.querySelectorAll('[data-sub]').forEach(function (el) {
      el.addEventListener('change', function () {
        var p = el.dataset.sub.split('.'), s = Z.subjects[+p[0]], k = p[1];
        s[k] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? +el.value : el.value);
        if (k === 'category') A.t_subj();
      });
    });
  };
  function applyPyeonje(rows) {
    var gen = C.subjectsFromPyeonje(rows, Z.term.sem, S.cur), old = {}, html;
    Z.subjects.forEach(function (s) { old[s.id] = s; });
    var add = gen.filter(function (s) { return !old[s.id]; }), keep = gen.filter(function (s) { return old[s.id]; }), gone = Z.subjects.filter(function (s) { return !gen.some(function (g) { return g.id === s.id; }); });
    html = '<h3>편제로 만든 과목 (' + gen.length + ')</h3><div class="note">새로 생김 ' + add.length + ' · 그대로 ' + keep.length + ' · 편제에 없음 ' + gone.length + '</div>' +
      [1, 2, 3].map(function (g) { var L = gen.filter(function (s) { return s.grade === g; }); return '<div style="margin-top:6px"><b>' + g + '학년 (' + L.length + ')</b> ' + L.map(function (s) { return '<span class="tag" style="margin:1px;' + (old[s.id] ? '' : 'background:#e5f3ea;color:#24502c') + '">' + esc(s.name) + ' ' + s.credits + ' · ' + esc(s.category) + (s.hasData ? '' : ' · 자료없음') + '</span>'; }).join(' ') + '</div>'; }).join('') +
      (gone.length ? '<div class="memo" style="margin-top:8px">편제에 없는 기존 과목: ' + gone.map(function (s) { return esc(s.grade + '학년 ' + s.name); }).join(', ') + '<br><label><input type="checkbox" id="dropGone"> 목록에서 빼기 (작성한 내용은 지우지 않음)</label></div>' : '') +
      '<div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">적용</button></div>';
    App.modal(html, { wide: true, collect: function (bg) { return { drop: bg.querySelector('#dropGone') && bg.querySelector('#dropGone').checked }; } }).then(function (v) {
      if (!v) return;
      var list = gen.map(function (s) { return old[s.id] ? Object.assign({}, s, { category: old[s.id].category, minimum: old[s.id].minimum, scale: old[s.id].scale, credits: old[s.id].credits, otherTable: old[s.id].otherTable }) : s; });
      if (!v.drop) list = list.concat(gone);
      Z.subjects = list; saveSubjects('과목 ' + list.length + '개를 저장했습니다').then(function () { App.loadBoot(Z.tk).then(A.render); });
    });
  }
  App.ACT.aPj = function () {
    var f = $('pjFile'); if (!f.files[0]) return App.alert('편제 엑셀을 고르세요.');
    App.readFile(f).then(function (x) { return root.XlsxRead.read(root.JSZip, x.buf); }).then(function (sheets) {
      var name = Object.keys(sheets).filter(function (n) { return /편제/.test(n); })[0] || Object.keys(sheets)[0];
      var rows = C.pyeonjeFromSheet(sheets[name].rows);
      return put('pyeonje', rows).then(function () { applyPyeonje(rows); });
    }).catch(function (e) { App.alert(esc(e.message)); });
  };
  App.ACT.aPjStored = function () { get('pyeonje').then(function (rows) { if (!rows) return App.alert('저장된 편제가 없습니다. 편제 엑셀을 올리세요.'); applyPyeonje(rows); }); };
  App.ACT.aSubSave = function () { saveSubjects().then(function () { App.loadBoot(Z.tk).then(A.render); }); };
  App.ACT.aSubAdd = function () {
    App.prompt('과목 추가', '과목 이름').then(function (n) {
      if (!n) return; n = n.trim();
      Z.subjects.push({ id: 's' + 1 + '_' + C.norm(n).replace(/[^0-9A-Za-z가-힣I]/g, '') + '_' + C.uid().slice(0, 3), grade: 1, name: n, credits: 3, category: C.inferCategory(n, ''), minimum: false, scale: 'ABCDE' });
      A.t_subj(); App.toast('학년·단위·분류를 고친 뒤 [변경 저장]을 누르세요');
    });
  };
  App.ACT.aSubMenu = function (el) {
    var sid = el.dataset.sid, s = Z.subjects.filter(function (x) { return x.id === sid; })[0];
    App.modal('<h3>' + esc(s.grade + '학년 ' + s.name) + '</h3><div style="display:grid;gap:8px">' +
      '<button data-close="view">계획서 보기 (읽기 전용)</button><button data-close="pw">비밀번호 초기화 (비밀번호 없음으로 · 내용 유지)</button><button data-close="content">내용 초기화 (휴지통 보관)</button>' +
      '<button class="danger" data-close="all">전체 초기화 (비밀번호·지도교사·내용)</button><button class="danger" data-close="del">목록에서 빼기</button></div><div class="acts"><button data-close="cancel">닫기</button></div>').then(function (v) {
      if (!v) return;
      if (v === 'view') return A.view(sid);
      if (v === 'del') return App.confirm('목록에서 뺄까요? (작성 내용은 남습니다)').then(function (ok) { if (ok) { Z.subjects = Z.subjects.filter(function (x) { return x.id !== sid; }); saveSubjects().then(A.render); } });
      var label = { pw: '비밀번호를 초기화', content: '내용을 초기화', all: '전체 초기화' }[v];
      App.confirm(s.name + ' — ' + label + '할까요?', '확인', '진행', v !== 'pw').then(function (ok) {
        if (ok) App.call('aReset', { token: Z.token, tk: Z.tk, sid: sid, mode: v }).then(function (r) { if (r.ok) { App.toast('완료했습니다'); App.loadBoot(Z.tk).then(A.render); } });
      });
    });
  };
  App.ACT.aRoster = function () { put('roster', $('roster').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean)).then(function () { App.loadBoot(Z.tk); App.toast('명단을 저장했습니다'); }); };
  // 읽기 전용 보기
  A.view = function (sid, step) {
    var s = Z.subjects.filter(function (x) { return x.id === sid; })[0];
    App.call('load', { tk: Z.tk, sid: sid, token: Z.token }).then(function (r) {
      if (!r.ok) return;
      var plan = {}; Object.keys(r.sections).forEach(function (k) { plan[k] = r.sections[k].v; });
      return App.stdFor(s, plan).then(function (std) {
        var base = C.newPlan(s, std, ''); Object.keys(base).forEach(function (k) { if (plan[k] == null) plan[k] = base[k]; });
        var T = App.Teacher;
        T.X = { subj: s, token: null, plan: plan, ver: {}, dirty: {}, step: step != null ? step : 9, std: std, status: r.status || {}, needStd0: !C.standardsFor(s, null, S.cur, {}), month: 0, me: '관리자', readonly: true };
        T.openReadonly();
      });
    });
  };

  /* ================= 성취기준·범교과 자료 ================= */
  A.t_data = function () {
    var subs = Z.subjects.slice().sort(function (a, b) { return a.grade - b.grade || a.name.localeCompare(b.name, 'ko'); });
    var h = '<div class="sec"><h2>과목별 성취기준 자료</h2><div class="note">내장 자료(2022 개정 성취기준·성취수준)가 기본입니다. 자료가 없는 과목은 교사가 0단계에서 입력하며, 관리자가 확인 후 [공용 자료로 승인]하면 같은 과목·다음 학기에 그대로 씁니다.</div>' +
      '<div class="tw"><table class="t"><tr><th>학년</th><th>과목</th><th>내장 자료</th><th>공용(승인)</th><th>교사 입력</th><th></th></tr>' + subs.map(function (s) {
        var d = C.findSubject(S.cur, s.name), has = d && (d.standards || []).length, sh = (S.boot.shared || []).indexOf(C.norm(s.name)) >= 0;
        return '<tr><td>' + s.grade + '</td><td>' + esc(s.name) + '</td><td>' + (has ? '성취기준 ' + d.standards.length + '개 · ' + (d.scale || []).join('') : '<span style="color:#9b1c14">없음</span>') + '</td><td>' + (sh ? '<span class="tag">승인됨</span> <button class="sm" data-act="aShDel" data-n="' + esc(s.name) + '">취소</button>' : '-') + '</td>' +
          '<td>' + (has ? '-' : '<button class="sm" data-act="aShOk" data-sid="' + s.id + '">교사 입력 보기·승인</button>') + '</td><td></td></tr>';
      }).join('') + '</table></div></div>';
    h += '<div class="sec"><h2>성취기준 자료 바꾸기 (JSON)</h2><div class="note">성취기준_성취수준_데이터.json 형식 파일을 올리면 들어 있는 과목만 내장 자료 대신 씁니다. 지금: ' + (S.boot.curOverride ? '덮어쓰기 자료 있음' : '없음') + '</div>' +
      '<div class="row" style="margin-top:6px"><input type="file" id="curFile" accept=".json" style="max-width:320px"><button data-act="aCur">올리기</button>' + (S.boot.curOverride ? '<button class="danger" data-act="aCurDel">덮어쓰기 자료 지우기</button>' : '') + '</div></div>';
    var bg = Z.rawTerm.bg;
    h += '<div class="sec"><h2>범교과 요구 시수 (이 학기)</h2><div class="note">학년별 시트(1학년·2학년·3학년)가 있는 범교과 운영 엑셀을 올리면 과목별 요구 시수를 읽습니다. 여러 과목이 한 칸에 묶이면 각 과목에 같은 시수를 줍니다.</div>' +
      '<div class="row" style="margin-top:6px"><input type="file" id="bgFile" accept=".xlsx" style="max-width:320px"><button data-act="aBg">올리기</button></div>' +
      (bg ? '<div class="tw" style="margin-top:8px;max-height:320px;overflow:auto"><table class="t"><tr><th>학년</th><th>과목</th><th>요구 범교과(시간)</th></tr>' + subs.map(function (s) { var L = C.bgFor(bg, s.grade, Z.term.sem, s.name); return L.length ? '<tr><td>' + s.grade + '</td><td>' + esc(s.name) + '</td><td>' + L.map(function (x) { return esc(x.item) + ' ' + x.hours; }).join(' · ') + '</td></tr>' : ''; }).join('') + '</table></div><div class="note">목록에 없는 과목은 범교과 요구가 없거나 엑셀의 과목명과 다른 경우입니다.</div>' : '') + '</div>';
    $('aBody').innerHTML = h;
  };
  App.ACT.aShOk = function (el) {
    var sid = el.dataset.sid, s = Z.subjects.filter(function (x) { return x.id === sid; })[0];
    App.call('load', { tk: Z.tk, sid: sid, token: Z.token }).then(function (r) {
      var s0 = r.ok && r.sections.std0 ? r.sections.std0.v : null;
      if (!s0 || !(s0.standards || []).length) return App.alert('이 과목은 아직 교사가 성취기준을 입력하지 않았습니다.');
      var sc = s0.scale || ['A', 'B', 'C', 'D', 'E'];
      App.modal('<h3>' + esc(s.name) + ' · 교사 입력 성취기준</h3><div class="tw" style="max-height:55vh;overflow:auto"><table class="t"><tr><th>코드</th><th>성취기준</th>' + sc.map(function (L) { return '<th>' + L + '</th>'; }).join('') + '</tr>' + s0.standards.map(function (x) { return '<tr><td>' + esc(x.code) + '</td><td>' + esc(x.text) + '</td>' + sc.map(function (L) { return '<td style="font-size:12px">' + esc((x.levels || {})[L] || '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
        '<div class="note">승인하면 이 과목의 공용 자료가 되어 다른 선생님·다음 학기에 0단계 없이 씁니다.</div><div class="acts"><button data-close="cancel">닫기</button><button class="pri" data-close="ok">공용 자료로 승인</button></div>', { wide: true }).then(function (v) {
        if (v !== 'ok') return;
        var areas = {}; (s0.areas || []).forEach(function (a) { areas[a.no] = a.title; });
        var data = { name: s.name, scale: sc, standards: s0.standards.map(function (x) { return { code: x.code, areaNo: +x.areaNo || 1, area: areas[x.areaNo] || '', text: x.text, levels: x.levels || {} }; }), areaLevels: [], minimumLevels: [], source: '교사 입력 승인' };
        put('shared:' + C.norm(s.name), data).then(function () { S.shared = {}; App.loadBoot(Z.tk).then(A.render); });
      });
    });
  };
  App.ACT.aShDel = function (el) { App.confirm('공용 자료 승인을 취소할까요?').then(function (ok) { if (ok) put('shared:' + C.norm(el.dataset.n), null).then(function () { S.shared = {}; App.loadBoot(Z.tk).then(A.render); }); }); };
  App.ACT.aCur = function () {
    var f = $('curFile'); if (!f.files[0]) return App.alert('JSON 파일을 고르세요.');
    App.readFile(f).then(function (x) {
      var j = JSON.parse(new TextDecoder('utf-8').decode(x.buf)), subs = j.subjects || j;
      var n = Object.keys(subs).filter(function (k) { return (subs[k].standards || []).length; }).length;
      return App.confirm('성취기준이 있는 과목 ' + n + '개를 덮어쓰기 자료로 저장할까요?').then(function (ok) { if (ok) return put('curOverride', { subjects: subs }); });
    }).then(function (r) { if (r && r.ok) { S.cur = null; App.loadBoot(Z.tk).then(function () { return App.curriculum(); }).then(A.render); } }).catch(function (e) { App.alert('JSON을 읽지 못했습니다: ' + esc(e.message)); });
  };
  App.ACT.aCurDel = function () { App.confirm('덮어쓰기 자료를 지우고 내장 자료로 돌아갈까요?').then(function (ok) { if (ok) put('curOverride', null).then(function () { S.cur = null; App.loadBoot(Z.tk).then(function () { return App.curriculum(); }).then(A.render); }); }); };
  App.ACT.aBg = function () {
    var f = $('bgFile'); if (!f.files[0]) return App.alert('범교과 엑셀을 고르세요.');
    App.readFile(f).then(function (x) { return root.XlsxRead.read(root.JSZip, x.buf); }).then(function (sheets) {
      var bg = C.parseBeomgyogwa(sheets);
      if (!Object.keys(bg).length) throw new Error('\'1학년\' 같은 이름의 시트와 1학기·2학기 머리글을 찾지 못했습니다.');
      Z.rawTerm.bg = bg; return saveTerm('범교과 요구 시수를 저장했습니다');
    }).then(A.render).catch(function (e) { App.alert(esc(e.message)); });
  };

  /* ================= 공통 문구·기준 ================= */
  A.t_text = function () {
    var T = Z.term, cats = T.categories || C.DEFAULTS.categories;
    var ta = function (id, v, h) { return '<textarea id="' + id + '" style="min-height:' + (h || 120) + 'px">' + esc((v || []).join('\n')) + '</textarea>'; };
    var h = '<div class="memo">여기 문구는 모든 과목에 그대로 들어가며 교사는 고칠 수 없습니다. 고치면 이미 제출한 계획서도 다음 출력부터 바뀐 문구로 나옵니다(교사가 고친 기본점수 문구는 그대로).</div>' +
      '<div class="sec"><h2>2. 나. 방침 (한 줄에 하나 · 번호는 자동)</h2>' + ta('tPol', T.policy, 160) + '</div>' +
      '<div class="sec"><h2>8. 수행평가 미응시자 및 학적변동자 성적처리</h2><div class="note">\'가.\'로 시작하는 줄은 큰 항목, \'1.\'은 번호 항목, \'가)\'는 작은 항목, \'※\'는 주석으로 출력됩니다.</div>' + ta('tC8', T.c8, 200) + '</div>' +
      '<div class="sec"><h2>9. 평가 유의사항</h2>' + ta('tC9', T.c9, 220) + '</div><div class="sec"><h2>10. 평가 결과 분석 및 활용</h2>' + ta('tC10', T.c10, 120) + '</div>' +
      '<div class="sec"><h2>수행평가 학생 유의사항(AI)</h2>' + ta('tAi', T.aiNotice, 110) + '</div>' +
      '<div class="sec"><h2>기본점수 기본 문구</h2><textarea id="tBase">' + esc(T.baseText) + '</textarea><div class="note">교사가 영역별로 고칠 수 있으며, 고친 영역은 \'수정됨\'으로 표시됩니다.</div></div>' +
      '<div class="sec"><h2>채점기준 금지 표현 (쉼표로 구분)</h2><input type="text" id="tBan" value="' + esc((T.banned || []).join(', ')) + '"></div>' +
      '<div class="sec"><h2>5. 기준 성취율과 성취도 (분류별)</h2>' + Object.keys(cats).map(function (k) {
        var c = cats[k];
        return '<div class="card" data-cat="' + esc(k) + '"><div class="hd"><b>' + esc(k) + '</b><select class="cPol" style="max-width:220px"><option value="choose" ' + (c.policy === 'choose' ? 'selected' : '') + '>교사가 고정/추정 선택</option><option value="fixed" ' + (c.policy === 'fixed' ? 'selected' : '') + '>고정 분할 점수</option><option value="P" ' + (c.policy === 'P' ? 'selected' : '') + '>이수 여부(P)만</option></select></div>' +
          '<div class="note">성취율 | 성취도 (한 줄에 하나)</div><textarea class="cRows">' + esc((c.rows || []).map(function (r) { return r[0] + ' | ' + r[1]; }).join('\n')) + '</textarea><div class="note">표 아래 주석</div><input type="text" class="cNote" value="' + esc(c.note || '') + '"></div>';
      }).join('') + '<button class="sm" data-act="aCatAdd">+ 분류 추가</button><h3>공통·선택에서 \'고정\'을 고를 때 두 번 보여 줄 문구</h3><textarea id="tFix">' + esc(T.fixedWarn) + '</textarea></div>' +
      '<button class="pri" data-act="aTextSave">공통 문구·기준 저장</button>';
    $('aBody').innerHTML = h;
  };
  App.ACT.aCatAdd = function () { App.prompt('분류 추가', '분류 이름').then(function (n) { if (!n) return; var t = Z.rawTerm; t.categories = t.categories || App.clone(C.DEFAULTS.categories); t.categories[n.trim()] = App.clone(C.DEFAULTS.categories['선택교과']); saveTerm().then(A.render); }); };
  App.ACT.aTextSave = function () {
    var t = Z.rawTerm, L = function (id) { return $(id).value.split('\n').map(function (x) { return x.replace(/\s+$/, ''); }).filter(function (x) { return x.trim(); }); };
    t.policy = L('tPol').map(function (x) { return x.replace(/^\d+\.\s*/, ''); }); t.c8 = L('tC8'); t.c9 = L('tC9'); t.c10 = L('tC10'); t.aiNotice = L('tAi');
    t.baseText = $('tBase').value.trim(); t.banned = $('tBan').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); t.fixedWarn = $('tFix').value.trim();
    var cats = {};
    document.querySelectorAll('[data-cat]').forEach(function (c) {
      cats[c.dataset.cat] = { policy: c.querySelector('.cPol').value, rows: c.querySelector('.cRows').value.split('\n').map(function (r) { var p = r.split('|'); return p.length > 1 ? [p[0].trim(), p[1].trim()] : null; }).filter(Boolean), note: c.querySelector('.cNote').value.trim() };
    });
    t.categories = cats; saveTerm().then(A.render);
  };

  /* ================= 모든 계획서 불러오기 ================= */
  A.loadAll = function () {
    var done = App.busy('모든 계획서를 불러오는 중…');
    return App.call('aAll', { token: Z.token, tk: Z.tk }).then(function (r) {
      if (!r.ok) { done(); return null; }
      var items = {}, chain = Promise.resolve();
      Z.subjects.forEach(function (s) {
        chain = chain.then(function () {
          var rec = r.plans[s.id] || {}, plan = App.clone(rec.sections || {});
          return App.stdFor(s, plan).then(function (std) {
            var base = C.newPlan(s, std, ''); Object.keys(base).forEach(function (k) { if (plan[k] == null) plan[k] = base[k]; });
            var has = Object.keys(rec.sections || {}).length > 0;
            var M = has ? C.validate({ subject: s, term: Z.term, plan: plan, std: std }) : [];
            items[s.id] = { subj: s, plan: plan, std: std, has: has, status: rec.status || {}, M: M };
          });
        });
      });
      return chain.then(function () { done(); Z.plans = items; return items; });
    });
  };

  /* ================= 통계/검증 ================= */
  A.t_stat = function () {
    var P = Z.plans;
    var h = '<div class="sec"><h2>통계/검증 <button class="pri sm" data-act="aStatLoad">' + (P ? '다시 검사' : '모든 계획서 검사') + '</button></h2><div class="note">저장된 계획서를 모두 불러와 같은 기준으로 다시 검사합니다. 메시지를 누르면 그 과목의 해당 단계가 읽기 전용으로 열립니다.</div></div>';
    if (!P) { $('aBody').innerHTML = h; return; }
    var f = Z.filt, rules = {};
    Object.keys(P).forEach(function (k) { P[k].M.forEach(function (m) { rules[m.rule] = (rules[m.rule] || 0) + 1; }); });
    var all = Object.keys(P).map(function (k) { return P[k]; }).sort(function (a, b) { return a.subj.grade - b.subj.grade || a.subj.name.localeCompare(b.subj.name, 'ko'); });
    var tot = { p: 0, r: 0, y: 0 }; all.forEach(function (x) { var c = C.count(x.M); tot.p += c.p; tot.r += c.r; tot.y += c.y; });
    var cnt = function (st) { return all.filter(function (x) { return (x.status.state || '미작성') === st; }).length; };
    h += '<div class="sum"><span class="k">등록 ' + all.length + '</span><span class="k ok">제출 ' + cnt('제출') + '</span><span class="k mid">제출 후 수정됨 ' + cnt('제출 후 수정됨') + '</span><span class="k">작성 중 ' + cnt('작성 중') + '</span><span class="k">미작성 ' + all.filter(function (x) { return !x.has; }).length + '</span>' +
      '<span class="k bad">필수 ' + tot.p + '</span><span class="k mid">기준 미충족 ' + tot.r + '</span><span class="k mid">형식 주의 ' + tot.y + '</span></div>' +
      '<div class="row" style="margin-bottom:8px"><span class="seg">' + [['', '전체'], ['p', '필수'], ['r', '기준 미충족'], ['y', '형식 주의']].map(function (x) { return '<button data-act="aF" data-k="tier" data-v="' + x[0] + '" class="' + (f.tier === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</span>' +
      '<span class="seg">' + [0, 1, 2, 3].map(function (g) { return '<button data-act="aF" data-k="grade" data-v="' + g + '" class="' + (+f.grade === g ? 'on' : '') + '">' + (g ? g + '학년' : '전학년') + '</button>'; }).join('') + '</span>' +
      '<select id="ruleSel" style="max-width:260px"><option value="">규칙 전체</option>' + Object.keys(rules).sort().map(function (r) { return '<option value="' + r + '" ' + (f.rule === r ? 'selected' : '') + '>' + esc(RULE[r] || r) + ' (' + rules[r] + ')</option>'; }).join('') + '</select></div>';
    all.forEach(function (x) {
      if (f.grade && x.subj.grade !== +f.grade) return;
      var L = x.M.filter(function (m) { return (!f.tier || m.tier === f.tier) && (!f.rule || m.rule === f.rule); });
      if ((f.tier || f.rule) && !L.length) return;
      var c = C.count(x.M);
      h += '<div class="card"><div class="hd"><b>' + x.subj.grade + '학년 ' + esc(x.subj.name) + '</b><span class="st ' + App.stClass(x.status.state) + '">' + esc(x.status.state || (x.has ? '작성 중' : '미작성')) + '</span>' + App.wbadge(c) +
        '<span class="note">' + esc((x.status.teachers || []).join(', ')) + '</span><span style="flex:1"></span>' + (x.status.fixReq ? '<span class="tag" style="background:#fde8e6;color:#9b1c14">수정 요청 보냄</span>' : '') +
        (L.length ? '<button class="sm" data-act="aFix" data-sid="' + x.subj.id + '">수정 요청</button>' : '') + '</div>' +
        (x.has ? L.map(function (m) { return '<div class="msg ' + m.tier + '" data-act="aGoMsg" data-sid="' + x.subj.id + '" data-s="' + m.step + '">' + m.step + '단계 · ' + T_N[m.tier] + ' · ' + esc(m.msg) + '</div>'; }).join('') : '<div class="note">아직 작성하지 않았습니다.</div>') + '</div>';
    });
    $('aBody').innerHTML = h;
    $('ruleSel').onchange = function () { Z.filt.rule = this.value; A.t_stat(); };
  };
  var T_N = { p: '필수', r: '기준 미충족', y: '형식 주의' };
  var RULE = { 'std-missing': '성취기준 자료 없음', 'std-empty': '성취기준 빈칸', 'std-level': '성취수준 빈칸', teacher: '지도교사', 'week-cap': '주당 시수 초과', hagi: '~하기 표기', edu: '에듀테크 시수', career: '진로 시수', bg: '범교과 시수', 'std-cover': '미사용 성취기준', goal: '평가 목적', dir: '기본 방향', 'area-title': '영역 제목', 'sem-level': '학기 단위 성취수준', minimum: '최소 성취수준', 'exam-pct': '정기시험 비율', 'exam-std': '정기시험 성취기준', 'exam-max': '성취기준 9개 초과', 'exam-elem': '정기시험 평가요소', prior: '선행 평가', 'perf-name': '수행 영역명', 'perf-pct': '수행 비율', 'perf-essay': '수행 논술 비율', 'perf-week': '수행 시기', 'perf-period': '수행 기간 밖', 'perf-std': '수행 성취기준', total: '합계 100%', 'perf-min': '수행 최소 비율', 'essay-min': '논술형 최소 비율', perf4: '수행 4영역', tie: '동점자 순위', split: '분할점수 방식', task: '수행과제', method: '평가 방법', 'essay-check': '논술 체크', ideas: '핵심 아이디어 개수', elem: '평가 요소', levels: '수행수준 개수', 'level-text': '채점기준 빈칸', banned: '금지 표현', 'top-score': '최고 수준 점수', interval: '점수 간격', 'base-low': '기본점수 위치', 'sub-sum': '세부 요소 배점', 'score-sum': '배점 합', 'base-ratio': '기본점수 비율', units30: '30% 초과 영역 요소 수', affective: '정의적 능력' };
  App.ACT.aStatLoad = function () { A.loadAll().then(A.t_stat); };
  App.ACT.aF = function (el) { Z.filt[el.dataset.k] = el.dataset.k === 'grade' ? +el.dataset.v : el.dataset.v; A.t_stat(); };
  App.ACT.aGoMsg = function (el) { A.view(el.dataset.sid, +el.dataset.s); };
  App.ACT.aFix = function (el) {
    var x = Z.plans[el.dataset.sid], L = x.M;
    App.modal('<h3>' + esc(x.subj.name) + ' · 수정 요청</h3><div class="note">교사가 과목을 열면 맨 위에 보입니다. 보낼 항목을 고르세요.</div><div class="pick">' + L.map(function (m, i) { return '<label><input type="checkbox" value="' + i + '" ' + (m.tier !== 'y' ? 'checked' : '') + '><span>' + m.step + '단계 · ' + T_N[m.tier] + ' · ' + esc(m.msg) + '</span></label>'; }).join('') + '</div>' +
      '<div class="note" style="margin-top:6px">덧붙일 말</div><textarea id="fixMsg"></textarea><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">보내기</button></div>', {
      wide: true, collect: function (bg) { var sel = Array.prototype.slice.call(bg.querySelectorAll('input:checked')).map(function (i) { return L[+i.value]; }); return { sel: sel, msg: bg.querySelector('#fixMsg').value }; }
    }).then(function (v) {
      if (!v) return;
      var msg = (v.msg ? v.msg + '\n' : '') + v.sel.map(function (m) { return '· ' + m.step + '단계 ' + T_N[m.tier] + ': ' + m.msg; }).join('\n');
      App.call('aFix', { token: Z.token, tk: Z.tk, sid: x.subj.id, msg: msg }).then(function (r) { if (r.ok) { x.status.fixReq = { msg: msg, at: Date.now() }; App.toast('수정 요청을 보냈습니다'); A.t_stat(); } });
    });
  };


  /* ================= 저장 기록(과목별 세이브 파일) ================= */
  function stamp(ms) { var d = new Date(ms), p = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()); }
  A.t_snap = function () {
    App.call('aSnapAll', { token: Z.token, tk: Z.tk }).then(function (r) {
      if (!r.ok) return;
      Z.snapIdx = r.idx;
      var subs = Z.subjects.slice().sort(function (a, b) { return a.grade - b.grade || a.name.localeCompare(b.name, 'ko'); });
      var tot = 0, size = 0; Object.keys(r.idx).forEach(function (k) { tot += r.idx[k].length; r.idx[k].forEach(function (e) { size += e.size || 0; }); });
      var h = '<div class="sec"><h2>저장 기록 <span class="note" style="font-weight:400">교과마다 따로 남는 \'세이브 파일\'입니다. 한 교과를 되돌려도 다른 교과는 그대로입니다.</span></h2>' +
        '<div class="sum"><span class="k">기록 ' + tot + '개</span><span class="k">원본 약 ' + Math.round(size / 1024) + 'KB (서버에는 압축해서 보관)</span></div>' +
        '<div class="row"><input type="text" id="bulkMemo" placeholder="메모 (예: 1차 마감)" style="max-width:260px"><button class="pri" data-act="aSnapBulk">모든 교과 지금 상태 저장</button><button data-act="aBackup">전체 백업 파일(JSON) 받기</button></div>' +
        '<div class="note" style="margin-top:6px">일괄 저장한 기록은 \'관리자 저장\'으로 남습니다. 마감·심의 직전처럼 꼭 남길 기록은 [잠그기]를 누르면 보관 개수 정리에서 빠지고 교사가 지울 수 없습니다.</div></div>' +
        '<div class="sec"><div class="tw"><table class="t"><tr><th>학년</th><th>과목</th><th>지금 상태</th><th class="c">직접·관리자·제출</th><th class="c">자동</th><th class="c">잠금</th><th>최근 기록</th><th></th></tr>' +
        subs.map(function (sj) {
          var L = r.idx[sj.id] || [], st = S.status[sj.id] || {}, u = L.filter(function (e) { return /^(manual|admin|submit)$/.test(e.kind); }).length;
          return '<tr><td>' + sj.grade + '</td><td>' + esc(sj.name) + '</td><td><span class="st ' + App.stClass(st.state) + '">' + esc(st.state || '미작성') + '</span></td><td class="c">' + u + '</td><td class="c">' + (L.length - u) + '</td><td class="c">' + L.filter(function (e) { return e.locked; }).length + '</td>' +
            '<td>' + (L[0] ? App.fmtTime(L[0].at) + ' · ' + esc(App.Teacher.KIND[L[0].kind] || L[0].kind) : '-') + '</td><td>' + (L.length ? '<button class="sm" data-act="aSnapOpen" data-sid="' + sj.id + '">기록 보기</button>' : '') + '</td></tr>';
        }).join('') + '</table></div></div>';
      $('aBody').innerHTML = h;
    });
  };
  App.ACT.aSnapBulk = function () {
    var memo = $('bulkMemo').value;
    App.confirm('작성 내용이 있는 모든 교과의 지금 상태를 저장 기록으로 남길까요?').then(function (ok) {
      if (!ok) return; var done = App.busy('모든 교과를 저장하는 중…');
      App.call('aSnapBulk', { token: Z.token, tk: Z.tk, memo: memo || '관리자 일괄 저장' }).then(function (r) { done(); if (r.ok) { App.toast(r.count + '개 교과를 저장했습니다'); A.t_snap(); } });
    });
  };
  App.ACT.aBackup = function () {
    var done = App.busy('전체 내용을 모으는 중…');
    App.call('aAll', { token: Z.token, tk: Z.tk }).then(function (r) {
      done(); if (!r.ok) return;
      var data = { app: 'eval-plan', tk: Z.tk, at: Date.now(), term: Z.rawTerm, subjects: Z.subjects, plans: r.plans };
      App.download(new TextEncoder().encode(JSON.stringify(data)), Z.tk + '_평가계획서_전체백업_' + stamp(Date.now()) + '.json', 'application/json');
    });
  };
  App.ACT.aSnapOpen = function (el) {
    var sid = el.dataset.sid, sj = Z.subjects.filter(function (x) { return x.id === sid; })[0], base = { token: Z.token, tk: Z.tk, sid: sid };
    var items = Z.snapIdx[sid] || [];
    App.modal('<h3>' + esc(sj.grade + '학년 ' + sj.name) + ' · 저장 기록</h3><div class="row" style="margin-bottom:8px"><input type="text" id="snMemo" placeholder="메모" style="max-width:260px"><button data-snap="save">이 교과 지금 상태 저장</button></div><div id="snList">' + App.Teacher.snapTable(items, { admin: true }) + '</div><div class="acts"><button data-close="cancel">닫기</button></div>', {
      wide: true,
      onOpen: function (bg) {
        var refresh = function () { return App.call('snapList', base).then(function (x) { items = Z.snapIdx[sid] = x.items || []; bg.querySelector('#snList').innerHTML = App.Teacher.snapTable(items, { admin: true }); }); };
        bg.addEventListener('click', function (ev) {
          var b = ev.target.closest('[data-snap]'); if (!b) return;
          var act = b.dataset.snap, id = b.dataset.id, e = items.filter(function (x) { return x.id === id; })[0];
          if (act === 'save') return App.call('snapSave', Object.assign({ memo: bg.querySelector('#snMemo').value }, base)).then(function (x) { if (x.ok) { bg.querySelector('#snMemo').value = ''; refresh(); } });
          if (act === 'lock') return App.call('aSnapLock', Object.assign({ id: id, locked: !e.locked }, base)).then(function (x) { if (x.ok) refresh(); });
          if (act === 'prev' || act === 'json') {
            var d = App.busy(act === 'prev' ? '미리보기를 만드는 중…' : '파일을 만드는 중…');
            return App.call('snapGet', Object.assign({ id: id }, base)).then(function (x) {
              if (!x.ok) { d(); return; }
              if (act === 'json') { d(); return App.download(new TextEncoder().encode(JSON.stringify({ app: 'eval-plan', tk: Z.tk, sid: sid, subject: sj, meta: e, v: x.v })), Z.tk + '_' + sj.grade + '학년_' + sj.name + '_저장기록_' + stamp(e.at) + '.json', 'application/json'); }
              return withTermForOut(function () { return App.Teacher.previewSnap(sj, x.v.data, App.fmtTime(e.at) + ' 저장 기록 미리보기'); }).then(d, function (er) { d(); App.alert(esc(er.message)); });
            });
          }
          if (act === 'del') return App.confirm('이 저장 기록을 지울까요? 되살릴 수 없습니다.', '삭제', '지우기', true).then(function (ok) { if (ok) App.call('snapDel', Object.assign({ id: id }, base)).then(function (x) { if (x.ok) refresh(); }); });
          if (act === 'restore') return App.confirm(esc(sj.name) + '을(를) ' + App.fmtTime(e.at) + ' 상태로 되돌릴까요?\n지금 내용은 \'되돌리기 전 자동\' 기록으로 남습니다. 다른 교과에는 영향이 없습니다.', '되돌리기', '되돌리기').then(function (ok) {
            if (ok) App.call('snapRestore', Object.assign({ id: id }, base)).then(function (x) { if (x.ok) { App.toast('되돌렸습니다'); Z.plans = null; refresh(); App.loadBoot(Z.tk); } });
          });
        });
      }
    }).then(function () { if (Z.tab === 'snap') A.t_snap(); });
  };

  /* ================= 출력 ================= */
  A.t_out = function () {
    var P = Z.plans, N = Z.rawTerm.notice || {};
    if (!P) { $('aBody').innerHTML = '<div class="sec"><h2>출력</h2><div class="note">출력하려면 먼저 모든 계획서를 불러옵니다.</div><button class="pri" data-act="aOutLoad">계획서 불러오기</button></div>'; return; }
    var list = Object.keys(P).map(function (k) { return P[k]; });
    var auto = function (a, b) { return a.subj.grade - b.subj.grade || a.subj.name.localeCompare(b.subj.name, 'ko'); };
    if (!Z.order) Z.order = list.slice().sort(auto).map(function (x) { return x.subj.id; });
    Z.order = Z.order.filter(function (id) { return P[id]; }).concat(list.map(function (x) { return x.subj.id; }).filter(function (id) { return Z.order.indexOf(id) < 0; }));
    if (!Z.ck) { Z.ck = {}; list.forEach(function (x) { Z.ck[x.subj.id] = x.has && /제출/.test(x.status.state || ''); }); }
    var man = Z.manual;
    var view = man ? Z.order.map(function (id) { return P[id]; }) : list.slice().sort(auto);
    var h = '<div class="sec"><h2>출력 대상 <button class="sm" data-act="aOutLoad">다시 불러오기</button></h2><div class="row" style="margin-bottom:6px"><span class="note">순서</span><span class="seg"><button data-act="aOrd" data-v="0" class="' + (man ? '' : 'on') + '">기본(학년→과목명 가나다)</button><button data-act="aOrd" data-v="1" class="' + (man ? 'on' : '') + '">직접 지정</button></span>' +
      '<label class="note"><input type="checkbox" id="ckAll"> 모두</label><span class="note">기본으로 제출한 과목만 체크됩니다.</span></div>' +
      '<div class="tw"><table class="t"><tr><th></th><th>순서</th><th>학년</th><th>과목</th><th>지도교사</th><th>상태</th><th>검증</th><th>과목별</th></tr>' + view.map(function (x, i) {
        var c = C.count(x.M);
        return '<tr><td class="c"><input type="checkbox" data-ck="' + x.subj.id + '" ' + (Z.ck[x.subj.id] ? 'checked' : '') + ' ' + (x.has ? '' : 'disabled') + '></td><td>' + (man ? '<button class="sm" data-act="aMv" data-id="' + x.subj.id + '" data-d="-1">▲</button><button class="sm" data-act="aMv" data-id="' + x.subj.id + '" data-d="1">▼</button>' : i + 1) + '</td><td>' + x.subj.grade + '</td><td>' + esc(x.subj.name) + '</td><td>' + esc(((x.plan.head || {}).teachers || []).filter(Boolean).join(', ')) + '</td>' +
          '<td><span class="st ' + App.stClass(x.status.state) + '">' + esc(x.status.state || (x.has ? '작성 중' : '미작성')) + '</span></td><td>' + (x.has ? App.wbadge(c) || '<span class="note">이상 없음</span>' : '') + '</td><td>' + (x.has ? '<button class="sm" data-act="aOne" data-id="' + x.subj.id + '">HWPX</button>' : '') + '</td></tr>';
      }).join('') + '</table></div></div>';
    h += '<div class="sec"><h2>평가계획서</h2><div class="row"><label><input type="checkbox" id="cvOn" ' + (Z.cover !== false ? 'checked' : '') + '> 통합본에 표지·목차 넣기</label><span class="note">표지 부서명</span><input type="text" id="cvDept" value="' + esc(N.coverDept || '교육연구부') + '" style="max-width:140px"><button class="sm" data-act="aPages">목차 쪽수 확인·수정</button></div>' +
      '<div id="pgBox"></div><div class="row" style="margin-top:8px"><button class="pri" data-act="aComb">통합본 HWPX</button><button data-act="aZip">과목별 HWPX 묶음(ZIP)</button><button data-act="aPrev">PDF용 인쇄 미리보기</button></div>' +
      '<div class="note" style="margin-top:6px">PDF: ① HWPX를 한글에서 [PDF로 저장](또는 HWP 일괄 인쇄 도구) — 한글과 똑같음 · ② 인쇄 미리보기에서 \'PDF로 저장\' — 한글이 없는 기기용, 줄 바꿈이 조금 다를 수 있음</div></div>';
    h += '<div class="sec"><h2>심의 엑셀</h2><div class="note">심의표(과목당 한 줄·점검 수식) · 수행평가 영역 · 수행평가 시기 분포 · 제출 현황. 다 취합되지 않아도 지금 자료로 만듭니다.</div><button class="pri" data-act="aXlsx">심의 엑셀 받기</button></div>';
    h += '<div class="sec"><h2>학년별 가정통신문 (HWPX)</h2><div class="grid2"><div><div class="f2"><label>발송일</label><input type="text" id="nDate" value="' + esc(N.sendDate || Z.term.year + '-03-00') + '"></div><div class="f2"><label>날짜 줄</label><input type="text" id="nLine" value="' + esc(N.dateLine || Z.term.year + '. 3.  .') + '"></div></div>' +
      '<div><div class="f2"><label>담당부서</label><input type="text" id="nDept" value="' + esc(N.dept || '교육연구부') + '"></div><div class="f2"><label>문의처</label><input type="text" id="nTel" value="' + esc(N.phone || '488-5342') + '"></div></div></div>' +
      '<label><input type="checkbox" id="nAreas" ' + (N.showAreas !== false ? 'checked' : '') + '> \'과목별 수행평가 영역 및 평가 시기\' 표 넣기</label> <label><input type="checkbox" id="nDraft"> 작성 중인 과목도 넣기</label>' +
      '<div class="row" style="margin-top:8px">' + [1, 2, 3].map(function (g) { return '<button data-act="aNote" data-g="' + g + '">' + g + '학년</button>'; }).join('') + '<button class="pri" data-act="aNote" data-g="all">학년별 모두(ZIP)</button><button data-act="aNotePv">1학년 미리보기</button></div></div>';
    $('aBody').innerHTML = h;
    document.querySelectorAll('[data-ck]').forEach(function (el) { el.onchange = function () { Z.ck[el.dataset.ck] = el.checked; }; });
    $('ckAll').onchange = function () { var v = this.checked; list.forEach(function (x) { if (x.has) Z.ck[x.subj.id] = v; }); A.t_out(); };
  };
  App.ACT.aOutLoad = function () { Z.ck = null; A.loadAll().then(A.t_out); };
  App.ACT.aOrd = function (el) { Z.manual = el.dataset.v === '1'; A.t_out(); };
  App.ACT.aMv = function (el) { var a = Z.order, i = a.indexOf(el.dataset.id), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return; var t = a[i]; a[i] = a[j]; a[j] = t; A.t_out(); };
  function chosen() {
    var P = Z.plans, ids = Z.manual ? Z.order : Object.keys(P).sort(function (a, b) { return P[a].subj.grade - P[b].subj.grade || P[a].subj.name.localeCompare(P[b].subj.name, 'ko'); });
    return ids.filter(function (id) { return Z.ck[id] && P[id].has; }).map(function (id) { return P[id]; });
  }
  function combOpts() { Z.cover = $('cvOn').checked; return { cover: Z.cover, dept: $('cvDept').value, pageCounts: Z.pageCounts || {} }; }
  function withTermForOut(fn) { var keep = S.term; S.term = Z.term; return Promise.resolve().then(fn).then(function (v) { S.term = keep; return v; }, function (e) { S.term = keep; throw e; }); }
  App.ACT.aOne = function (el) {
    var x = Z.plans[el.dataset.id], done = App.busy('만드는 중…');
    withTermForOut(function () { return App.Out.planBytes([x]); }).then(function (b) { done(); App.download(b, Z.term.year + '-' + Z.term.sem + '_' + x.subj.grade + '학년_' + x.subj.name + '_평가계획서.hwpx'); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  App.ACT.aComb = function () {
    var c = chosen(); if (!c.length) return App.alert('체크한 과목이 없습니다.');
    var done = App.busy('통합본을 만드는 중… (' + c.length + '과목)'), o = combOpts();
    saveNoticeCfg();
    withTermForOut(function () { return App.Out.planBytes(c, o); }).then(function (b) { done(); App.download(b, Z.term.year + '-' + Z.term.sem + '_평가계획서_통합본_' + c.length + '과목.hwpx'); if ($('pgBox').innerHTML) A.pageTable(); })
      .catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  App.ACT.aPages = function () {
    var c = chosen(); if (!c.length) return App.alert('체크한 과목이 없습니다.');
    var done = App.busy('쪽수를 계산하는 중…');
    withTermForOut(function () { return App.Out.planBytes(c, combOpts()); }).then(function () { done(); A.pageTable(); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  A.pageTable = function () {
    var P = App.Out.lastGen.pages(), L = P[P.length - 1];
    $('pgBox').innerHTML = '<div class="note" style="margin:6px 0">목차 쪽 번호는 각 과목 쪽수를 <b>추정</b>해서 매깁니다. 한글에서 과목별 파일을 열어 실제 쪽수가 다르면 \'실제 쪽수\'에 적고 통합본을 다시 받으세요. (본문 추정 ' + (L.start + L.pages - 1) + '쪽)</div><div class="tw"><table class="t" style="max-width:640px"><tr><th>순서</th><th>과목</th><th class="c">추정</th><th class="c">실제 쪽수</th><th class="c">시작 쪽</th></tr>' +
      P.map(function (x, i) { var k = x.grade + '|' + x.subject; return '<tr><td>' + (i + 1) + '</td><td>' + x.grade + '학년 ' + esc(x.subject) + '</td><td class="c">' + x.estimated + '</td><td class="c"><input type="number" min="1" data-pg="' + esc(k) + '" value="' + ((Z.pageCounts || {})[k] || '') + '" placeholder="' + x.estimated + '"></td><td class="c">' + x.start + '</td></tr>'; }).join('') + '</table></div>';
    document.querySelectorAll('[data-pg]').forEach(function (el) { el.onchange = function () { Z.pageCounts = Z.pageCounts || {}; if (+el.value > 0) Z.pageCounts[el.dataset.pg] = +el.value; else delete Z.pageCounts[el.dataset.pg]; App.ACT.aPages(); }; });
  };
  App.ACT.aZip = function () {
    var c = chosen(); if (!c.length) return App.alert('체크한 과목이 없습니다.');
    var done = App.busy('과목별 파일을 만드는 중…'), z = new root.JSZip(), chain = Promise.resolve();
    withTermForOut(function () {
      c.forEach(function (x) { chain = chain.then(function () { return App.Out.planBytes([x]); }).then(function (b) { z.file(Z.term.year + '-' + Z.term.sem + '_' + x.subj.grade + '학년_' + x.subj.name + '_평가계획서.hwpx', b); }); });
      return chain.then(function () { return z.generateAsync({ type: 'uint8array' }); });
    }).then(function (b) { done(); App.download(b, Z.term.year + '-' + Z.term.sem + '_과목별_평가계획서_' + c.length + '개.zip', 'application/zip'); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  App.ACT.aPrev = function () {
    var c = chosen(); if (!c.length) return App.alert('체크한 과목이 없습니다.');
    var done = App.busy('미리보기를 만드는 중…');
    withTermForOut(function () { return App.Out.planBytes(c, combOpts()); }).then(function (b) { return root.HwpxPreview.render(root.JSZip, b, { title: '평가계획서' }); })
      .then(function (html) { done(); App.preview(html, '평가계획서 인쇄 미리보기'); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  function statusOf(x) { return x.status.state || (x.has ? '작성 중' : '미작성'); }
  App.ACT.aXlsx = function () {
    var done = App.busy('엑셀을 만드는 중…');
    withTermForOut(function () {
      var items = Z.subjects.map(function (s) {
        var x = Z.plans[s.id] || { has: false, status: {}, M: [] }, c = C.count(x.M || []);
        var memo = (x.M || []).filter(function (m) { return m.tier !== 'y'; }).slice(0, 4).map(function (m) { return T_N[m.tier] + ': ' + m.msg; }).join(' / ');
        return { grade: s.grade, subject: s.name, credits: s.credits, category: s.category, teachers: x.has ? ((x.plan.head || {}).teachers || []).filter(Boolean) : [], status: statusOf(x), updated: x.status.updated ? App.fmtTime(x.status.updated) : '', warn: c, memo: memo, sum: x.has ? App.Out.summary(x) : null };
      });
      var weeks = (Z.term.weeks || []).map(function (w) { var e = [1, 2, 3].map(function (g) { return (w.examBy || {})[g]; }).filter(Boolean); return { m: w.m, w: w.w, range: w.range, note: e.length ? e[0] + ' 정기시험' + (e.length < 3 ? '(' + [1, 2, 3].filter(function (g) { return (w.examBy || {})[g]; }).join(',') + '학년)' : '') : '' }; });
      return App.Out.excel().then(function (ExcelJS) { return root.XlsxGen.build(ExcelJS, { year: Z.term.year, sem: Z.term.sem, generatedAt: App.fmtTime(Date.now()), items: items, weeks: weeks }); });
    }).then(function (b) { done(); App.download(b, Z.term.year + '-' + Z.term.sem + '_교과목별_평가운영계획_심의.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  function saveNoticeCfg() {
    if (!$('nDate')) return;
    var n = { sendDate: $('nDate').value, dateLine: $('nLine').value, dept: $('nDept').value, phone: $('nTel').value, showAreas: $('nAreas').checked, coverDept: $('cvDept') ? $('cvDept').value : '교육연구부' };
    if (JSON.stringify(n) !== JSON.stringify(Z.rawTerm.notice || {})) { Z.rawTerm.notice = n; saveTerm('출력 설정을 저장했습니다'); }
  }
  function noticeData(g) {
    var draft = $('nDraft').checked;
    var sums = Object.keys(Z.plans).map(function (k) { return Z.plans[k]; }).filter(function (x) { return x.has && (/제출/.test(x.status.state || '') || draft); }).map(function (x) { return App.Out.summary(x); });
    return root.EvalSum.noticeData(sums, { year: Z.term.year, sem: Z.term.sem, grade: g, sendDate: $('nDate').value, dateLine: $('nLine').value, dept: $('nDept').value, phone: $('nTel').value, showAreas: $('nAreas').checked, aiNotice: Z.term.aiNotice });
  }
  App.ACT.aNote = function (el) {
    saveNoticeCfg();
    var done = App.busy('가정통신문을 만드는 중…');
    withTermForOut(function () {
      return App.Out.noticeGen().then(function (gen) {
        if (el.dataset.g !== 'all') {
          var g = +el.dataset.g, d = noticeData(g); if (!d.subjects.length) throw new Error(g + '학년은 넣을 계획서가 없습니다(제출된 과목 기준).');
          return gen.build(d).then(function (b) { return { b: b, n: Z.term.year + '-' + Z.term.sem + '_' + g + '학년_평가_가정통신문.hwpx' }; });
        }
        var z = new root.JSZip(), chain = Promise.resolve(), cnt = 0;
        [1, 2, 3].forEach(function (g) { chain = chain.then(function () { var d = noticeData(g); if (!d.subjects.length) return; cnt++; return gen.build(d).then(function (b) { z.file(Z.term.year + '-' + Z.term.sem + '_' + g + '학년_평가_가정통신문.hwpx', b); }); }); });
        return chain.then(function () { if (!cnt) throw new Error('넣을 계획서가 없습니다.'); return z.generateAsync({ type: 'uint8array' }); }).then(function (b) { return { b: b, n: Z.term.year + '-' + Z.term.sem + '_학년별_평가_가정통신문.zip', zip: true }; });
      });
    }).then(function (r) { done(); App.download(r.b, r.n, r.zip ? 'application/zip' : null); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };
  App.ACT.aNotePv = function () {
    var done = App.busy('미리보기를 만드는 중…');
    withTermForOut(function () { return App.Out.noticeGen().then(function (gen) { var d = noticeData(1); if (!d.subjects.length) throw new Error('1학년은 넣을 계획서가 없습니다.'); return gen.build(d); }); })
      .then(function (b) { return root.HwpxPreview.render(root.JSZip, b, { title: '가정통신문' }); }).then(function (html) { done(); App.preview(html, '1학년 가정통신문 미리보기'); }).catch(function (e) { done(); App.alert(esc(e.message)); });
  };

  /* ================= 이력·휴지통 ================= */
  A.t_log = function () {
    Promise.all([App.call('aTrash', { token: Z.token }), App.call('aLog', { token: Z.token, limit: 300 })]).then(function (x) {
      var tr = x[0].items || [], lg = x[1].items || [], sn = {}; (Z.subjects || []).forEach(function (s) { sn[s.id] = s.grade + '학년 ' + s.name; });
      var h = '<div class="sec"><h2>휴지통 (30일 보관)</h2>' + (tr.length ? '<div class="tw"><table class="t"><tr><th>지운 때</th><th>학기</th><th>과목</th><th>항목</th><th>이유</th><th>누가</th><th></th></tr>' + tr.map(function (t) { return '<tr><td>' + App.fmtTime(t.at) + '</td><td>' + esc(t.tk) + '</td><td>' + esc(sn[t.sid] || t.sid) + '</td><td>' + esc(t.secs.join(', ')) + '</td><td>' + esc(t.reason) + '</td><td>' + esc(t.by) + '</td><td><button class="sm" data-act="aRestore" data-id="' + esc(t.id) + '">되살리기</button></td></tr>'; }).join('') + '</table></div>' : '<div class="note">비어 있습니다.</div>') + '</div>' +
        '<div class="sec"><h2>이력 (최근 300건)</h2><div class="tw" style="max-height:420px;overflow:auto"><table class="t"><tr><th>때</th><th>누가</th><th>무엇</th><th>학기</th><th>과목</th><th>비고</th></tr>' + lg.map(function (l) { return '<tr><td>' + App.fmtTime(l.t) + '</td><td>' + esc(l.actor) + '</td><td>' + esc(l.action) + '</td><td>' + esc(l.tk) + '</td><td>' + esc(sn[l.sid] || l.sid) + '</td><td>' + esc(l.note) + '</td></tr>'; }).join('') + '</table></div></div>' +
        '<div class="sec"><h2>관리자 비밀번호 바꾸기</h2><button data-act="aPw">바꾸기</button>' + (root.Api.mode === 'local' ? ' <button class="danger" data-act="aWipe">체험 자료 모두 지우기</button>' : '') + '</div>';
      $('aBody').innerHTML = h;
    });
  };
  App.ACT.aRestore = function (el) { App.confirm('되살리면 지금 내용 위에 덮어씁니다. 되살릴까요?').then(function (ok) { if (ok) App.call('aRestore', { token: Z.token, id: el.dataset.id }).then(function (r) { if (r.ok) { App.toast('되살렸습니다'); A.t_log(); } }); }); };
  App.ACT.aPw = function () {
    App.modal('<h3>관리자 비밀번호 바꾸기</h3><div class="f2"><label>지금 비밀번호</label><input id="o" type="password"></div><div class="f2"><label>새 비밀번호</label><input id="n1" type="password"></div><div class="f2"><label>확인</label><input id="n2" type="password"></div><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">바꾸기</button></div>',
      { collect: function (bg) { if (bg.querySelector('#n1').value !== bg.querySelector('#n2').value) { App.toast('새 비밀번호가 다릅니다'); return false; } return { o: bg.querySelector('#o').value, n: bg.querySelector('#n1').value }; } })
      .then(function (v) { if (v) App.call('aChangePw', { token: Z.token, oldPw: v.o, newPw: v.n }).then(function (r) { if (r.ok) App.toast('바꿨습니다'); }); });
  };
  App.ACT.aWipe = function () { App.confirm('이 브라우저의 체험 자료를 모두 지울까요?', '체험 자료 지우기', '모두 지우기', true).then(function (ok) { if (ok) { root.Api.resetLocal(); sessionStorage.clear(); location.reload(); } }); };
})(window);
