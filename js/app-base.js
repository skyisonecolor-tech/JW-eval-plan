/*
 * app-base.js — 화면 공통: 상태, 도구, 창(모달), 자료 불러오기, 첫 화면
 */
(function (root) {
  'use strict';
  var C = root.Core;
  var App = root.App = {};
  var S = App.S = { view: 'home', boot: null, cur: null, shared: {}, grade: 0 };

  /* ---------- 작은 도구 ---------- */
  var esc = App.esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  App.$ = function (id) { return document.getElementById(id); };
  App.toast = function (msg, ms) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
  };
  App.fmtTime = function (ms) { if (!ms) return ''; var d = new Date(ms), z = function (n) { return (n < 10 ? '0' : '') + n; }; return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); };
  App.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  App.stClass = function (s) { return s === '제출' ? 's1' : (s === '제출 후 수정됨' ? 's2' : 's3'); };
  App.wbadge = function (w) { if (!w) return ''; return '<span class="wb">' + (w.p ? '<span class="p">필수 ' + w.p + '</span>' : '') + (w.r ? '<span class="r">기준 ' + w.r + '</span>' : '') + (w.y ? '<span class="y">형식 ' + w.y + '</span>' : '') + '</span>'; };
  App.download = function (bytes, name, type) {
    var b = new Blob([bytes], { type: type || 'application/octet-stream' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  };
  App.readFile = function (input) { return new Promise(function (res, rej) { var f = input.files[0]; if (!f) return rej(new Error('파일을 고르세요')); var r = new FileReader(); r.onload = function () { res({ name: f.name, buf: r.result }); }; r.onerror = rej; r.readAsArrayBuffer(f); }); };
  var loaded = {};
  App.loadScript = function (src) {
    if (loaded[src]) return loaded[src];
    return (loaded[src] = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error(src + ' 를 불러오지 못했습니다')); }; document.head.appendChild(s); }));
  };
  var jcache = {};
  App.VERSION = '1.5'; // 화면 파일 버전(바뀌면 브라우저가 새 자료·양식을 받음)
  function vq(url) { return url + (url.indexOf('?') < 0 ? '?' : '&') + 'v=' + App.VERSION; }
  // 오류가 나면 서버 이력에 자동으로 남긴다(원인 찾기용). 같은 오류는 한 번만.
  var reported = {};
  App.report = function (where, e) {
    try {
      if (e && e.offline || !navigator.onLine) return; // 인터넷이 끊긴 경우는 기록하지 않음
      var X = App.Teacher && App.Teacher.X, msg = 'v' + App.VERSION + ' · ' + where + ' · ' + (e && e.message || e) + '\n' + String(e && e.stack || '').split('\n').slice(0, 6).join('\n') +
        '\n과목: ' + (X ? X.subj.grade + '학년 ' + X.subj.name + ' / 단계 ' + X.step : (S.view || '')) + ' · ' + navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 120);
      if (reported[msg]) return; reported[msg] = 1;
      root.Api.call('clientError', { tk: S.tk, sid: X ? X.subj.id : '', by: X ? X.me : '', msg: msg });
    } catch (x) {}
  };
  root.addEventListener('error', function (ev) { if (ev.error) App.report('화면 오류', ev.error); });
  root.addEventListener('unhandledrejection', function (ev) { App.report('처리 안 된 오류', ev.reason); });
  // 한 번 실패한 요청을 계속 기억하지 않도록, 실패하면 캐시를 비운다
  function cached(key, make) {
    if (!jcache[key]) jcache[key] = make().catch(function (e) { delete jcache[key]; throw e; });
    return jcache[key];
  }
  App.getJSON = function (url) { return cached(url, function () { return fetch(vq(url)).then(function (r) { if (!r.ok) throw new Error('자료 파일을 받지 못했습니다(' + url + ', ' + r.status + ')'); return r.json(); }); }); };
  App.OFFLINE_MSG = '인터넷 연결이 끊겨 한글 양식 파일을 받지 못했습니다.\n인터넷에 연결된 뒤 다시 눌러 주세요. (작성한 내용은 이 컴퓨터에 저장되어 있습니다)';
  function netFail(e) { if (!navigator.onLine || /Failed to fetch|NetworkError|Load failed|network/i.test(String(e && e.message))) { var x = new Error(App.OFFLINE_MSG); x.offline = true; throw x; } throw e; }
  App.getBin = function (url) { return cached('b:' + url, function () { return fetch(vq(url)).catch(netFail).then(function (r) { if (!r.ok) throw new Error('양식 파일을 받지 못했습니다(' + url + ', ' + r.status + ')'); return r.arrayBuffer(); }); }); };

  /* ---------- 창 ---------- */
  App.modal = function (html, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      var bg = document.createElement('div'); bg.className = 'modalbg';
      bg.innerHTML = '<div class="modal ' + (opt.wide ? 'wide' : '') + '">' + html + '</div>';
      App.$('modals').appendChild(bg);
      var close = function (v) { bg.remove(); resolve(v); };
      bg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-close]');
        if (b) { var v = b.dataset.close; if (opt.collect && v === 'ok') { var r = opt.collect(bg); if (r === false) return; close(r); } else close(v === 'cancel' ? null : v); }
        else if (e.target === bg && !opt.sticky) close(null);
      });
      if (opt.onOpen) opt.onOpen(bg);
      var f = bg.querySelector('input,textarea'); if (f) setTimeout(function () { f.focus(); }, 30);
    });
  };
  App.alert = function (msg, title) { return App.modal('<h3>' + esc(title || '알림') + '</h3><div style="white-space:pre-line">' + msg + '</div><div class="acts"><button class="pri" data-close="ok">확인</button></div>'); };
  App.confirm = function (msg, title, okText, danger) { return App.modal('<h3>' + esc(title || '확인') + '</h3><div style="white-space:pre-line">' + msg + '</div><div class="acts"><button data-close="cancel">취소</button><button class="' + (danger ? 'danger' : 'pri') + '" data-close="ok">' + esc(okText || '확인') + '</button></div>').then(function (v) { return v === 'ok'; }); };
  App.prompt = function (title, label, type, val) {
    return App.modal('<h3>' + esc(title) + '</h3><div class="note" style="margin-bottom:6px">' + label + '</div><input id="mpIn" type="' + (type || 'text') + '" value="' + esc(val || '') + '"><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">확인</button></div>',
      { collect: function (bg) { return bg.querySelector('#mpIn').value; }, onOpen: function (bg) { bg.querySelector('#mpIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') bg.querySelector('[data-close=ok]').click(); }); } });
  };
  App.busy = function (msg) {
    var bg = document.createElement('div'); bg.className = 'modalbg'; bg.innerHTML = '<div class="modal" style="max-width:360px;text-align:center">' + esc(msg || '처리 중…') + '</div>';
    App.$('modals').appendChild(bg); return function () { bg.remove(); };
  };
  App.preview = function (html, title) {
    var bg = document.createElement('div'); bg.className = 'pvw';
    bg.innerHTML = '<div class="pvbox"><div class="pvbar"><b>' + esc(title || '인쇄 미리보기') + '</b><span class="note">한글 화면과 줄 바꿈·쪽 나눔이 조금 다를 수 있습니다. 정확한 PDF는 HWPX를 한글에서 저장하세요.</span><span style="flex:1"></span><button class="pri" data-pv="print">인쇄 / PDF로 저장</button><button data-pv="close">닫기</button></div><iframe></iframe></div>';
    document.body.appendChild(bg);
    var fr = bg.querySelector('iframe'); fr.srcdoc = html;
    bg.addEventListener('click', function (e) { var b = e.target.closest('[data-pv]'); if (!b) return; if (b.dataset.pv === 'print') fr.contentWindow.print(); else bg.remove(); });
  };

  /* ---------- 서버 ---------- */
  App.call = function (action, data, quiet) {
    return root.Api.call(action, data).then(function (r) {
      if (!r.ok && !quiet) App.alert(esc(r.error || '오류가 났습니다.'), '알림');
      return r;
    });
  };
  App.loadBoot = function (tk) {
    return App.call('boot', tk ? { tk: tk } : {}).then(function (r) {
      if (!r.ok) return r;
      S.boot = r; S.tk = r.tk; S.term = App.termCfg(r.term); S.subjects = r.subjects || []; S.status = r.status || {};
      return r;
    });
  };
  App.termCfg = function (t) {
    if (!t) return null;
    var o = App.clone(C.DEFAULTS);
    Object.keys(t).forEach(function (k) { if (t[k] !== undefined && t[k] !== null) o[k] = t[k]; });
    return o;
  };
  /* 성취기준 자료: 내장 JSON + 관리자 덮어쓰기 */
  App.curriculum = function () {
    if (S.cur) return Promise.resolve(S.cur);
    return App.getJSON('data/curriculum.json').then(function (base) {
      var cur = { subjects: Object.assign({}, base.subjects) };
      if (S.boot && S.boot.curOverride) {
        return App.call('getData', { key: 'curOverride' }, true).then(function (r) {
          var ov = r.ok && r.v ? (r.v.subjects || r.v) : {};
          Object.keys(ov).forEach(function (k) { cur.subjects[k] = ov[k]; });
          return (S.cur = cur);
        });
      }
      return (S.cur = cur);
    });
  };
  App.sharedFor = function (name) {
    var k = C.norm(name);
    if (S.shared[k] !== undefined) return Promise.resolve(S.shared[k]);
    if (!S.boot || (S.boot.shared || []).indexOf(k) < 0) { S.shared[k] = null; return Promise.resolve(null); }
    return App.call('getData', { key: 'shared:' + k }, true).then(function (r) { S.shared[k] = r.ok ? r.v : null; return S.shared[k]; });
  };
  App.stdFor = function (subj, plan) {
    return Promise.all([App.curriculum(), App.sharedFor(subj.name)]).then(function (x) {
      var sh = {}; if (x[1]) sh[C.norm(subj.name)] = x[1];
      return C.standardsFor(subj, plan, x[0], sh);
    });
  };

  /* ---------- 첫 화면 ---------- */
  App.start = function () {
    if (root.Api.mode === 'local') App.$('modeTag').classList.remove('hide');
    App.getJSON('data/defaults.json').then(function (d) { ['c8', 'c9', 'c10'].forEach(function (k) { C.DEFAULTS[k] = d[k]; }); }).catch(function () {})
      .then(function () { return App.loadBoot(); })
      .then(function () { App.home(); });
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]'); if (!el) return;
      var f = App.ACT[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); }
    });
  };
  App.ACT = {};
  App.setTop = function (info, acts) { App.$('topInfo').innerHTML = info || ''; App.$('topActs').innerHTML = acts || ''; App.$('saveTag').textContent = ''; };
  App.home = function () {
    S.view = 'home';
    var b = S.boot || {}, t = S.term;
    App.setTop(t ? t.year + '학년도 ' + t.sem + '학기' : '', '<button data-act="goAdmin">관리자</button>');
    var h = '';
    if (!b.ok) h += '<div class="banner">서버에 연결하지 못했습니다. config.js의 주소를 확인하세요.</div>';
    if (!t) {
      h += '<div class="sec"><h2>아직 학년도·학기가 설정되지 않았습니다</h2><div class="note">관리자가 [관리자 → 학기 설정]에서 학년도·학기, 학사일정, 취합 과목을 먼저 정해야 합니다.</div>' +
        (root.Api.mode === 'local' ? '<div class="memo" style="margin-top:10px">체험 모드입니다. 아래 단추로 2027학년도 1학기 예시(학사일정·편제 반영)를 바로 만들어 둘러볼 수 있습니다.</div><button class="pri" data-act="demoSetup">체험용 예시 만들기</button>' : '') + '</div>';
      App.$('app').innerHTML = h; return;
    }
    var subs = S.subjects.slice().sort(function (a, c) { return a.grade - c.grade || a.name.localeCompare(c.name, 'ko'); });
    var G = S.grade;
    h += '<div class="sec"><h2>과목을 고르세요 <span class="note" style="font-weight:400">처음 작성하는 과목은 비밀번호를 정하고 시작합니다</span></h2>' +
      '<div class="row" style="margin-bottom:10px"><span class="seg">' + [0, 1, 2, 3].map(function (g) { return '<button data-act="grade" data-g="' + g + '" class="' + (G === g ? 'on' : '') + '">' + (g ? g + '학년' : '전체') + '</button>'; }).join('') + '</span>' +
      '<input type="text" id="subjSearch" placeholder="과목 이름 찾기" style="max-width:220px"></div><div class="subjgrid" id="subjList"></div></div>';
    App.$('app').innerHTML = h;
    var draw = function () {
      var q = C.norm(App.$('subjSearch').value || '');
      App.$('subjList').innerHTML = subs.filter(function (s) { return (!G || s.grade === G) && (!q || C.norm(s.name).indexOf(q) >= 0); }).map(function (s) {
        var st = S.status[s.id] || {};
        return '<button class="subj" data-act="openSubj" data-sid="' + s.id + '"><div class="row"><b>' + esc(s.name) + '</b><span class="tag">' + s.grade + '학년</span></div>' +
          '<div class="row" style="margin-top:4px"><span class="st ' + App.stClass(st.state) + '">' + esc(st.state || '미작성') + '</span>' + App.wbadge(st.warn) + '</div>' +
          '<div class="note" style="margin-top:3px">' + esc((st.teachers || []).filter(Boolean).join(', ') || '지도교사 미입력') + (st.updated ? ' · ' + App.fmtTime(st.updated) : '') + '</div>' +
          (st.fixReq ? '<div class="note" style="color:#9b1c14">관리자 수정 요청 있음</div>' : '') + '</button>';
      }).join('') || '<div class="note">해당 과목이 없습니다.</div>';
    };
    App.$('subjSearch').addEventListener('input', draw); draw();
  };
  App.ACT.grade = function (el) { S.grade = +el.dataset.g; App.home(); };
  App.ACT.goHome = function () { App.loadBoot(S.tk).then(App.home); };
  App.ACT.goAdmin = function () { App.Admin.open(); };
  App.ACT.openSubj = function (el) { App.Teacher.open(el.dataset.sid); };

  /* ---------- 체험용 예시 ---------- */
  App.ACT.demoSetup = function () {
    var done = App.busy('예시 학기를 만드는 중…');
    var tok;
    Promise.all([App.getJSON('data/demo-term.json'), App.getJSON('data/pyeonje_2027.json'), App.curriculum()]).then(function (x) {
      var demo = x[0], pj = x[1];
      return App.call('adminLogin', { pw: '0000' }).then(function (r) {
        tok = r.token;
        var term = Object.assign({}, demo.term1);
        var subs = C.subjectsFromPyeonje(pj.rows, 1, x[2]);
        return App.call('aPut', { token: tok, key: 'pyeonje', v: pj.rows })
          .then(function () { return App.call('aPut', { token: tok, key: 'term:2027-1', v: term }); })
          .then(function () { return App.call('aPut', { token: tok, key: 'subjects:2027-1', v: subs }); })
          .then(function () { return App.call('aPut', { token: tok, key: 'active', v: { year: 2027, sem: 1 } }); })
          .then(function () { return App.call('aPut', { token: tok, key: 'roster', v: ['홍길동', '김영희', '이과학', '박문학'] }); });
      });
    }).then(function () { return App.loadBoot(); }).then(function () { done(); App.home(); App.toast('2027학년도 1학기 예시를 만들었습니다. 체험 모드 관리자 비밀번호: 0000'); })
      .catch(function (e) { done(); App.alert(esc(e.message)); });
  };
})(window);
