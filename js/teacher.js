/*
 * teacher.js — 교사 화면: 과목 로그인, 단계별 작성, 자동 저장, 검증, 제출
 */
(function (root) {
  'use strict';
  var App = root.App, C = root.Core, S = App.S, esc = App.esc, $ = App.$;
  var T = App.Teacher = {};
  var STEPS = [
    { n: 0, t: '성취기준 준비' }, { n: 1, t: '기본 정보' }, { n: 2, t: '교수·학습 운영 계획' }, { n: 3, t: '평가 목적·기본 방향' },
    { n: 4, t: '성취기준·성취수준' }, { n: 5, t: '평가 종류와 반영 비율' }, { n: 6, t: '기준 성취율과 성취도' }, { n: 7, t: '수행평가 세부기준' },
    { n: 8, t: '정의적 능력·공통 문구' }, { n: 9, t: '검토 · 제출 · 출력' }];
  var SEC_OF_STEP = { 0: 'std0', 1: 'head', 2: 'weeks', 3: 'purpose', 4: 'levels', 5: 'eval', 6: 'grading', 7: 'eval', 8: 'affective' };
  var X = T.X = null; // 현재 작업

  /* ================= 로그인 ================= */
  T.open = function (sid) {
    var subj = S.subjects.filter(function (s) { return s.id === sid; })[0]; if (!subj) return;
    var st = S.status[sid] || {}, saved = sessionStorage.getItem('tok:' + S.tk + ':' + sid);
    if (saved) return T.enter(subj, saved);
    if (!st.hasPw) {
      return App.modal('<h3>' + esc(subj.grade + '학년 ' + subj.name) + ' · 처음 작성</h3><div class="note">이 과목을 처음 여는 선생님이 비밀번호를 정합니다. 같은 과목 선생님들과 공유하세요(관리자가 초기화할 수 있음).</div>' +
        '<div class="f2"><label>선생님 이름</label><input id="nm" type="text" list="roster"></div><div class="f2"><label>비밀번호</label><input id="p1" type="password"></div><div class="f2"><label>비밀번호 확인</label><input id="p2" type="password"></div>' +
        '<datalist id="roster">' + (S.boot.roster || []).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
        '<div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">시작</button></div>', {
        collect: function (bg) {
          var nm = bg.querySelector('#nm').value.trim(), p1 = bg.querySelector('#p1').value, p2 = bg.querySelector('#p2').value;
          if (!nm) { App.toast('이름을 입력하세요'); return false; }
          if (p1.length < 4) { App.toast('비밀번호는 4자 이상'); return false; }
          if (p1 !== p2) { App.toast('두 비밀번호가 다릅니다'); return false; }
          return { nm: nm, pw: p1 };
        }
      }).then(function (v) {
        if (!v) return;
        App.call('setup', { tk: S.tk, sid: sid, pw: v.pw, by: v.nm }).then(function (r) {
          if (!r.ok) return; sessionStorage.setItem('me', v.nm); sessionStorage.setItem('tok:' + S.tk + ':' + sid, r.token); T.enter(subj, r.token, v.nm);
        });
      });
    }
    App.modal('<h3>' + esc(subj.grade + '학년 ' + subj.name) + '</h3><div class="f2"><label>선생님 이름</label><input id="nm" type="text" list="roster" value="' + esc(sessionStorage.getItem('me') || '') + '"></div><div class="f2"><label>과목 비밀번호</label><input id="pw" type="password"></div>' +
      '<datalist id="roster">' + (S.boot.roster || []).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<div class="note">비밀번호를 잊었으면 관리자에게 초기화를 요청하세요.</div><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">열기</button></div>', {
      collect: function (bg) { return { nm: bg.querySelector('#nm').value.trim(), pw: bg.querySelector('#pw').value }; },
      onOpen: function (bg) { bg.querySelector('#pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') bg.querySelector('[data-close=ok]').click(); }); }
    }).then(function (v) {
      if (!v) return;
      App.call('auth', { tk: S.tk, sid: sid, pw: v.pw, by: v.nm }).then(function (r) {
        if (!r.ok) return;
        if (r.needSetup) return T.open(sid);
        if (v.nm) sessionStorage.setItem('me', v.nm);
        sessionStorage.setItem('tok:' + S.tk + ':' + sid, r.token); T.enter(subj, r.token, v.nm);
      });
    });
  };
  T.enter = function (subj, token, me) {
    var done = App.busy('불러오는 중…');
    App.call('load', { tk: S.tk, sid: subj.id, token: token }, true).then(function (r) {
      if (!r.ok) { done(); sessionStorage.removeItem('tok:' + S.tk + ':' + subj.id); if (r.code === 'AUTH') return T.open(subj.id); return App.alert(esc(r.error)); }
      var plan = {}, ver = {};
      Object.keys(r.sections).forEach(function (k) { plan[k] = r.sections[k].v; ver[k] = r.sections[k].ver; });
      return App.stdFor(subj, plan).then(function (std) {
        var fresh = !Object.keys(plan).length;
        var sh = {}, shv = S.shared[C.norm(subj.name)]; if (shv) sh[C.norm(subj.name)] = shv;
        var dataStd = C.standardsFor(subj, null, S.cur, sh);
        var base = C.newPlan(subj, std || dataStd, me || sessionStorage.getItem('me') || '');
        Object.keys(base).forEach(function (k) { if (plan[k] == null) plan[k] = base[k]; });
        if (!dataStd) {
          plan.std0 = plan.std0 || { use: true, scale: C.scaleOf(subj), areas: [{ no: 1, title: '' }], standards: [] };
          plan.std0.use = true;
          if (fresh) base.std0 = plan.std0;
        }
        X = T.X = { subj: subj, token: token, plan: plan, ver: ver, dirty: {}, step: 1, std: std, status: r.status || {}, needStd0: !dataStd, month: 0, me: me || sessionStorage.getItem('me') || '' };
        if (X.needStd0 && !(plan.std0.standards || []).length) X.step = 0;
        if (!X.me) X.me = ((plan.head || {}).teachers || []).filter(Boolean)[0] || '';
        if (fresh) { Object.keys(base).forEach(function (k) { X.dirty[k] = 1; }); if (plan.std0) X.dirty.std0 = 1; }
        done(); T.render();
        T.mergeDraft().then(function () { if (fresh) T.save(); T.showSave(); });
        setTimeout(function () { App.Out.preload(); }, 800); // 양식 미리 받기
      });
    });
  };

  /* ================= 화면 틀 ================= */
  function locked(n) { return X.needStd0 && !(X.std && X.std.standards.length) && [2, 4, 5, 7, 8].indexOf(n) >= 0; }
  T.render = function () {
    var subj = X.subj, st = S.status[subj.id] || {};
    App.setTop(S.term.year + '학년도 ' + S.term.sem + '학기 · <b>' + subj.grade + '학년 ' + esc(subj.name) + '</b> · ' + subj.credits + '단위 · ' + esc(subj.category),
      X.readonly ? '<span class="tag" style="background:#fff3cd;color:#7a5a00">관리자 · 읽기 전용</span> <button data-act="roBack">관리자 화면으로</button>' :
      '<span class="st ' + App.stClass(st.state) + '" id="stTag">' + esc(st.state || '작성 중') + '</span> <button class="pri" data-act="tSave" title="서버에 바로 저장 (Ctrl+S)">저장</button> <button data-act="tFinish">작업 마치기</button> <button data-act="tSnaps">저장 기록</button> <button data-act="tMenu">메뉴 ▾</button> <button data-act="goHome">과목 목록</button>');
    var steps = STEPS.filter(function (s) { return s.n !== 0 || X.needStd0; });
    var h = '';
    var fr = (X.status || {}).fixReq || st.fixReq;
    if (fr && fr.msg) h += '<div class="banner"><b>관리자 수정 요청</b> (' + App.fmtTime(fr.at) + ')<br>' + esc(fr.msg).replace(/\n/g, '<br>') + '</div>';
    h += '<div class="layout"><div class="steps" id="stepNav">' + steps.map(function (s) {
      return '<button data-act="step" data-n="' + s.n + '" class="' + (X.step === s.n ? 'on ' : '') + (locked(s.n) ? 'lock' : '') + '"><span>' + (s.n === 9 ? '' : s.n + '. ') + s.t + '</span><span data-badge="' + s.n + '"></span></button>';
    }).join('') + '</div><div id="stepBody"></div></div>';
    $('app').innerHTML = h;
    T.renderStep();
  };
  T.renderStep = function () {
    var n = X.step, body = '';
    if (locked(n)) body = '<div class="sec"><h2>' + STEPS[n].t + '</h2><div class="banner info">이 과목은 관리자 성취기준 자료가 없습니다. <b>0단계 · 성취기준 준비</b>에서 성취기준을 먼저 입력하면 열립니다.</div><button class="pri" data-act="step" data-n="0">0단계로</button></div>';
    else body = T['s' + n]();
    $('stepBody').innerHTML = '<div id="stepMsgs"></div>' + body;
    $('stepBody').classList.toggle('ro', !!X.readonly);
    if (X.readonly) $('stepBody').querySelectorAll('input,textarea,select,button').forEach(function (e) { if (!/^(jump|step|s2m|tHwpx|tPrev)$/.test(e.dataset.act || '')) e.disabled = true; });
    document.querySelectorAll('#stepNav button').forEach(function (b) { b.classList.toggle('on', +b.dataset.n === n); });
    T.refresh();
    window.scrollTo(0, 0);
  };
  T.openReadonly = function () { X = T.X; T.render(); };
  App.ACT.roBack = function () { X = T.X = null; App.Admin.render(); };
  App.ACT.step = function (el) { X.step = +el.dataset.n; T.renderStep(); };

  /* ================= 값 연결·저장 ================= */
  function getPath(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function setPath(o, path, v) {
    var ks = path.split('.'), cur = o;
    for (var i = 0; i < ks.length - 1; i++) { if (cur[ks[i]] == null) cur[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; cur = cur[ks[i]]; }
    cur[ks[ks.length - 1]] = v;
  }
  T.get = function (sec, path) { return path ? getPath(X.plan[sec] || {}, path) : X.plan[sec]; };
  T.set = function (sec, path, v, noRender) {
    if (X.plan[sec] == null) X.plan[sec] = {};
    if (path) setPath(X.plan[sec], path, v); else X.plan[sec] = v;
    T.dirty(sec); if (!noRender) T.renderStep();
  };
  T.dirty = function (sec) { if (X.readonly) return; X.dirty[sec] = 1; T.scheduleSave(); T.scheduleRefresh(); };
  document.addEventListener('input', onInput); document.addEventListener('change', onInput);
  function onInput(e) {
    var el = e.target; if (!X || !el.dataset || !el.dataset.b) return;
    if (e.type === 'change' && el.tagName !== 'SELECT' && el.type !== 'checkbox' && el.type !== 'radio') return;
    var p = el.dataset.b.split(':'), sec = p[0], path = p.slice(1).join(':'), t = el.dataset.t, v;
    if (el.type === 'checkbox') v = el.checked;
    else if (t === 'num') v = el.value === '' ? '' : +el.value;
    else if (t === 'lines') v = el.value.split('\n');
    else v = el.value;
    if (t === 'num' && el.max !== '' && el.max != null && +v > +el.max) { v = +el.max; el.value = v; App.toast('최대 ' + el.max + '까지 입력할 수 있습니다'); }
    if (X.plan[sec] == null) X.plan[sec] = {};
    setPath(X.plan[sec], path, v);
    T.dirty(sec);
    if (el.dataset.rr) T.renderStep(); // 구조가 바뀌는 입력
    else if (el.dataset.live) T.liveUpdate();
  }
  /* ================= 저장: 이 컴퓨터에 먼저 → 서버에는 모아서 =================
   * · 입력하면 곧바로 이 브라우저(localStorage)에 저장한다 → 창이 갑자기 닫혀도 남는다
   * · 서버에는 변경이 있을 때만 2분마다, 또는 [저장]·Ctrl+S·[작업 마치기]·다른 창으로 갈 때 한 번에 보낸다
   * · 창을 닫으면 브라우저 기본 경고를 띄우고, 닫히는 순간에도 서버로 한 번 더 보낸다 */
  var SYNC_MS = 2 * 60 * 1000;
  var saveTimer = null, refTimer = null, stashTimer = null, syncing = null;
  function draftKey() { return 'epc:draft:' + S.tk + ':' + X.subj.id; }
  T.stash = function () {
    if (!X || X.readonly) return;
    try {
      if (Object.keys(X.dirty).length) localStorage.setItem(draftKey(), JSON.stringify({ plan: X.plan, ver: X.ver, dirty: X.dirty, at: Date.now(), me: X.me }));
      else localStorage.removeItem(draftKey());
      X.stashFail = false;
    } catch (e) { X.stashFail = true; } // 저장 공간이 없으면 서버 저장으로 바로 넘어간다
  };
  T.dirty = function (sec) {
    if (X.readonly) return;
    X.dirty[sec] = 1;
    clearTimeout(stashTimer); stashTimer = setTimeout(function () { T.stash(); if (X.stashFail) T.save(); T.showSave(); }, 300);
    T.showSave(); T.scheduleRefresh();
    if (!saveTimer) saveTimer = setTimeout(function () { saveTimer = null; T.save(); }, SYNC_MS);
  };
  T.scheduleSave = function () { if (!saveTimer) saveTimer = setTimeout(function () { saveTimer = null; T.save(); }, SYNC_MS); };
  T.scheduleRefresh = function () { clearTimeout(refTimer); refTimer = setTimeout(T.refresh, 350); };
  T.showSave = function (fail) {
    var tg = $('saveTag'); if (!tg || !X || X.readonly) return;
    var n = Object.keys(X.dirty).length;
    if (syncing) { tg.className = 'save ing'; tg.textContent = '서버에 저장 중…'; return; }
    if (fail) { tg.className = 'save err'; tg.textContent = (fail === 'BUSY' ? '서버가 바빠 잠시 뒤 다시 저장' : fail === 'NET' ? '연결 끊김 · 이 컴퓨터에는 저장됨' : fail === 'AUTH' ? '로그인 만료 · 이 컴퓨터에는 저장됨' : '서버 저장 실패 · 이 컴퓨터에는 저장됨'); return; }
    if (n) { tg.className = 'save ing'; tg.textContent = '이 컴퓨터에 저장됨 · 서버 저장 대기'; tg.title = '변경이 있으면 2분마다 서버에 저장합니다. 바로 저장하려면 [저장] 또는 Ctrl+S'; return; }
    tg.className = 'save'; tg.textContent = X.lastSync ? '서버에 저장됨 ' + App.fmtTime(X.lastSync).split(' ')[1] : '모두 저장됨';
  };
  function payload(secs, force) {
    var M = T.validate(), o = {};
    secs.forEach(function (sec) { o[sec] = { v: X.plan[sec], baseVer: X.ver[sec] || 0, force: !!(force && force[sec]) }; });
    return { tk: S.tk, sid: X.subj.id, token: X.token, secs: o, warn: C.count(M), msgs: M.map(function (m) { return { t: m.tier, s: m.step, m: m.msg }; }), teachers: (X.plan.head || {}).teachers, by: X.me };
  }
  // 서버 저장. 진행 중이면 그 저장이 끝난 뒤 한 번 더 확인한다.
  T.save = function (force) {
    if (!X || X.readonly) return Promise.resolve(true);
    if (syncing) return syncing.then(function () { return Object.keys(X.dirty).length ? T.save(force) : !X.syncFail; });
    clearTimeout(saveTimer); saveTimer = null;
    var secs = Object.keys(X.dirty);
    if (!secs.length) { X.syncFail = null; T.showSave(); return Promise.resolve(true); }
    var sent = {}; secs.forEach(function (k) { sent[k] = JSON.stringify(X.plan[k]); });
    X.dirty = {};
    var subj = X.subj, my = X;
    syncing = App.call('saveMany', payload(secs, force), true).then(function (r) {
      if (X !== my) return; // 다른 과목으로 옮긴 경우
      var fail = null;
      if (!r.ok) {
        fail = r.code || 'ERR'; secs.forEach(function (k) { X.dirty[k] = 1; });
      } else {
        Object.keys(r.vers || {}).forEach(function (k) { X.ver[k] = r.vers[k]; if (JSON.stringify(X.plan[k]) !== sent[k]) X.dirty[k] = 1; }); // 보내는 사이 또 고친 것은 다음에
        var st = S.status[subj.id] = S.status[subj.id] || {}; st.state = r.state;
        var tg = $('stTag'); if (tg) { tg.textContent = r.state; tg.className = 'st ' + App.stClass(r.state); }
        X.lastSync = Date.now();
        var cf = Object.keys(r.conflicts || {});
        if (cf.length) { cf.forEach(function (k) { X.dirty[k] = 1; }); X.pendingConflicts = r.conflicts; }
      }
      X.syncFail = fail; T.stash();
      return fail;
    }).then(function (fail) {
      syncing = null; if (X !== my) return false;
      T.showSave(fail);
      if (fail === 'AUTH') { T.relogin(); return false; }
      if (fail) { X.retry = Math.min((X.retry || 0) + 1, 4); saveTimer = setTimeout(function () { saveTimer = null; T.save(); }, 5000 * Math.pow(2, X.retry - 1)); return false; }
      X.retry = 0;
      if (X.pendingConflicts) { var c = X.pendingConflicts; X.pendingConflicts = null; return T.resolveConflicts(c).then(function () { return true; }); }
      if (Object.keys(X.dirty).length) T.scheduleSave();
      return true;
    });
    T.showSave();
    return syncing;
  };
  // 같은 과목을 다른 곳에서 먼저 고친 항목: 하나씩 어느 쪽을 남길지 묻는다
  T.resolveConflicts = function (conf, fromDraft) {
    var keys = Object.keys(conf), force = {}, chain = Promise.resolve();
    keys.forEach(function (sec) {
      chain = chain.then(function () {
        var server = conf[sec];
        return App.modal('<h3>' + (fromDraft ? '이 컴퓨터에 서버에 올리지 못한 내용이 있습니다' : '다른 곳에서 먼저 고쳤습니다') + '</h3><div>\'' + esc(secName(sec)) + '\' 항목을 ' + esc(server.by || '다른 선생님') + '이(가) ' + App.fmtTime(server.upd) + '에 서버에 저장했습니다.' +
          (fromDraft ? '<br>이 컴퓨터에는 그보다 앞서 고친 뒤 서버에 올리지 못한 내용(' + App.fmtTime(fromDraft) + ')이 남아 있습니다.' : '') + '<br>어느 내용을 남길까요?</div>' +
          '<div class="acts"><button data-close="server">서버 내용으로</button><button class="pri" data-close="mine">' + (fromDraft ? '이 컴퓨터 내용으로' : '내 내용으로 덮어쓰기') + '</button></div>', { sticky: true }).then(function (v) {
          if (v === 'mine') { force[sec] = 1; X.dirty[sec] = 1; }
          else { X.plan[sec] = server.v; X.ver[sec] = server.ver; delete X.dirty[sec]; }
        });
      });
    });
    return chain.then(function () { T.stash(); T.renderStep(); if (Object.keys(force).length) return T.save(force); T.showSave(); });
  };
  // 로그인(6시간)이 끝났을 때: 비밀번호만 다시 넣고 이어서 저장
  T.relogin = function () {
    if (X.reloginOpen) return; X.reloginOpen = true;
    App.modal('<h3>로그인이 끝났습니다</h3><div class="note">작성한 내용은 이 컴퓨터에 저장되어 있습니다. 과목 비밀번호를 다시 넣으면 서버에 이어서 저장합니다.</div><div class="f2" style="margin-top:8px"><label>과목 비밀번호</label><input id="rpw" type="password"></div><div class="acts"><button data-close="cancel">나중에</button><button class="pri" data-close="ok">확인</button></div>',
      { collect: function (bg) { return bg.querySelector('#rpw').value; } }).then(function (pw) {
      X.reloginOpen = false; if (pw == null) return;
      App.call('auth', { tk: S.tk, sid: X.subj.id, pw: pw, by: X.me }).then(function (r) {
        if (!r.ok || !r.token) return; X.token = r.token; sessionStorage.setItem('tok:' + S.tk + ':' + X.subj.id, r.token); T.save();
      });
    });
  };
  // [작업 마치기]: 서버 저장을 확인하고 닫아도 된다고 알려 준다
  App.ACT.tFinish = function () {
    var done = App.busy('서버에 저장하는 중…');
    T.save().then(function () {
      done();
      if (!Object.keys(X.dirty).length && !X.syncFail) App.modal('<h3>저장을 마쳤습니다</h3><div>모든 내용이 서버에 저장되었습니다(' + App.fmtTime(X.lastSync || Date.now()) + ').<br>이제 창을 닫아도 됩니다. 다른 컴퓨터에서 열어도 이어서 쓸 수 있습니다.</div><div class="acts"><button data-close="home">과목 목록으로</button><button class="pri" data-close="ok">확인</button></div>').then(function (v) { if (v === 'home') App.ACT.goHome(); });
      else App.alert('아직 서버에 저장하지 못한 내용이 있습니다(' + esc(String(X.syncFail || '대기')) + ').\n내용은 이 컴퓨터에 남아 있으니 인터넷 연결을 확인한 뒤 [저장]을 다시 눌러 주세요.\n이 컴퓨터에서 다시 열면 자동으로 서버에 올립니다.');
    });
  };
  // 과목 목록으로 나갈 때도 서버에 저장
  var goHome0 = App.ACT.goHome;
  App.ACT.goHome = function (el) { if (X && !X.readonly && Object.keys(X.dirty).length) { T.stash(); T.save(); } return goHome0(el); };
  App.ACT.tSave = function () { T.save().then(function (ok) { if (ok && !Object.keys(X.dirty).length) App.toast('서버에 저장했습니다'); }); };
  // 일정 시간 동안 다른 탭·창으로 가면(최소화 포함) 그때도 서버에 저장
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && X && !X.readonly) { T.stash(); if (Object.keys(X.dirty).length) T.save(); } });
  window.addEventListener('pagehide', function () {
    if (!X || X.readonly) return;
    T.stash();
    if (Object.keys(X.dirty).length && X.token) root.Api.beacon('saveMany', payload(Object.keys(X.dirty)));
  });
  // 이 컴퓨터에 남은 작업(서버에 못 올린 것)을 불러온 서버 내용과 합친다
  T.mergeDraft = function () {
    var d; try { d = JSON.parse(localStorage.getItem(draftKey()) || 'null'); } catch (e) { d = null; }
    if (!d || !d.dirty || !Object.keys(d.dirty).length) return Promise.resolve();
    var conf = {}, took = 0;
    Object.keys(d.dirty).forEach(function (sec) {
      if (d.plan[sec] == null) return;
      var same = JSON.stringify(d.plan[sec]) === JSON.stringify(X.plan[sec]);
      if (same) return;                                        // 이미 서버에 올라간 내용(닫을 때 보낸 것 등)
      if ((d.ver[sec] || 0) === (X.ver[sec] || 0)) { X.plan[sec] = d.plan[sec]; X.dirty[sec] = 1; took++; } // 그 사이 서버는 그대로 → 이 컴퓨터 내용 사용
      else conf[sec] = { v: X.plan[sec], ver: X.ver[sec], by: (X.status.by || '다른 선생님'), upd: X.status.updated || 0, mine: d.plan[sec] };
    });
    var ks = Object.keys(conf);
    if (took) App.toast('이 컴퓨터에 남아 있던 작업 ' + took + '개 항목을 이어서 불러왔습니다');
    if (!ks.length) { T.stash(); if (took) T.save(); return Promise.resolve(); }
    // 충돌: 화면의 값을 이 컴퓨터 내용으로 두고, 서버 내용과 비교해 고르게 한다
    var server = {};
    ks.forEach(function (k) { server[k] = { v: X.plan[k], ver: X.ver[k], by: conf[k].by, upd: conf[k].upd }; X.plan[k] = conf[k].mine; X.dirty[k] = 1; });
    return T.resolveConflicts(server, d.at);
  };
  function secName(sec) { return { head: '기본 정보', std0: '성취기준 준비', weeks: '교수·학습 운영 계획', purpose: '평가 목적·방향', levels: '성취기준·성취수준', eval: '평가 종류·수행평가', grading: '성취율·성취도', affective: '정의적 능력' }[sec] || sec; }

  /* ================= 검증 표시 ================= */
  T.validate = function () {
    X.std = C.standardsFor(X.subj, X.plan, S.cur, (function () { var o = {}; var sh = S.shared[C.norm(X.subj.name)]; if (sh) o[C.norm(X.subj.name)] = sh; return o; })()) || null;
    return (X.M = C.validate({ subject: X.subj, term: S.term, plan: X.plan, std: X.std }));
  };
  T.refresh = function () {
    if (!X) return;
    var M = T.validate();
    document.querySelectorAll('#stepNav button').forEach(function (b) { b.classList.toggle('lock', locked(+b.dataset.n)); });
    STEPS.forEach(function (s) {
      var el = document.querySelector('[data-badge="' + s.n + '"]'); if (!el) return;
      var c = C.count(M.filter(function (m) { return m.step === s.n; }));
      el.innerHTML = s.n === 9 ? App.wbadge(C.count(M)) : App.wbadge(c);
    });
    document.querySelectorAll('[data-w]').forEach(function (el) {
      var loc = el.dataset.w, L = M.filter(function (m) { return m.loc === loc; });
      el.innerHTML = L.map(function (m) { return '<div class="msg ' + m.tier + '">' + esc(m.msg) + '</div>'; }).join('');
    });
    var box = $('stepMsgs');
    if (box && X.step !== 9) {
      var L = M.filter(function (m) { return m.step === X.step; });
      box.innerHTML = L.length ? '<div class="sec" style="padding:10px 14px"><div class="row" style="margin-bottom:4px"><b>이 단계 확인할 것</b>' + App.wbadge(C.count(L)) + '<span class="note">누르면 해당 칸으로 이동</span></div>' +
        L.slice(0, 40).map(function (m) { return '<div class="msg ' + m.tier + '" data-act="jump" data-loc="' + esc(m.loc) + '" data-s="' + m.step + '">' + tierName(m.tier) + ' · ' + esc(m.msg) + '</div>'; }).join('') + (L.length > 40 ? '<div class="note">… 외 ' + (L.length - 40) + '건</div>' : '') + '</div>' : '';
    }
    if (T.onRefresh) T.onRefresh(M);
  };
  function tierName(t) { return { p: '필수', r: '기준 미충족', y: '형식 주의' }[t]; }
  T.tierName = tierName;
  App.ACT.jump = function (el) {
    var n = +el.dataset.s, loc = el.dataset.loc;
    var go = function () {
      var target = document.querySelector('[data-w="' + loc + '"]') || document.querySelector('[data-anchor="' + loc + '"]');
      if (target) { var card = target.closest('.card') || target; card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('hl'); setTimeout(function () { card.classList.remove('hl'); }, 2200); }
    };
    if (X.step !== n) { X.step = n; if (n === 2) { var wid = loc.split(':')[1]; T.monthOfWeek(wid); } T.renderStep(); setTimeout(go, 60); } else go();
  };
  T.liveUpdate = function () { if (T.live) T.live(); };

  /* ================= 공통 조각 ================= */
  var stdList = function () { return (X.std && X.std.standards) || []; };
  T.stdText = function (c) { var s = stdList().filter(function (x) { return x.code === c; })[0]; return s ? s.text : ''; };
  // 성취기준 고르기 창. allowed(code)→{ok, note}
  T.pickStd = function (title, selected, opts) {
    opts = opts || {};
    var sel = (selected || []).slice(), max = opts.max || 999;
    var list = stdList();
    var html = '<h3>' + esc(title) + '</h3>' + (opts.note ? '<div class="note" style="margin-bottom:6px">' + opts.note + '</div>' : '') +
      '<div class="pick">' + list.map(function (s) {
        var a = opts.allowed ? opts.allowed(s.code) : { ok: true };
        return '<label class="' + (a.ok ? '' : 'dis') + '"><input type="checkbox" value="' + esc(s.code) + '" ' + (sel.indexOf(s.code) >= 0 ? 'checked' : '') + ' ' + (a.ok ? '' : 'disabled') + '><span><b>[' + esc(s.code) + ']</b> ' + esc(s.text) + (a.note ? ' <span class="tag">' + esc(a.note) + '</span>' : '') + '</span></label>';
      }).join('') + '</div><div class="note" id="pkMsg" style="margin-top:6px"></div><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">고르기</button></div>';
    return App.modal(html, {
      wide: true,
      collect: function (bg) { return Array.prototype.slice.call(bg.querySelectorAll('input:checked')).map(function (i) { return i.value; }); },
      onOpen: function (bg) {
        bg.addEventListener('change', function (e) {
          var n = bg.querySelectorAll('input:checked').length;
          if (n > max) { e.target.checked = false; bg.querySelector('#pkMsg').innerHTML = '<span style="color:#9b1c14">중요한 성취기준 위주로 ' + max + '개까지만 고를 수 있습니다.</span>'; }
        });
      }
    });
  };
  T.stdChips = function (codes, act, extra) {
    return '<div class="chips">' + (codes || []).map(function (c) { return '<span class="chip" title="' + esc(T.stdText(c)) + '">[' + esc(c) + ']</span>'; }).join('') +
      '<button class="sm" data-act="' + act + '" ' + (extra || '') + '>성취기준 고르기' + (codes && codes.length ? ' (' + codes.length + ')' : '') + '</button></div>';
  };
  T.weeks = function () { return S.term.weeks || []; };
  T.monthOfWeek = function (wid) { var ms = monthKeys(), w = T.weeks()[C.weekIndex(T.weeks(), wid)]; if (w) X.month = ms.indexOf(w.y + '-' + w.m); };
  function monthKeys() { var ks = []; T.weeks().forEach(function (w) { var k = w.y + '-' + w.m; if (ks.indexOf(k) < 0) ks.push(k); }); return ks; }
  T.weekOpts = function (sel, lo, hi, extra) {
    var W = T.weeks(), a = lo == null ? 0 : Math.max(0, lo), b = hi == null || hi < 0 ? W.length - 1 : hi;
    return '<option value="">' + (extra || '주 고르기') + '</option>' + W.map(function (w, i) { return i < a || i > b ? '' : '<option value="' + w.id + '" ' + (w.id === sel ? 'selected' : '') + '>' + C.weekLabel(w) + ' (' + w.range + ')</option>'; }).join('');
  };

  /* ================= 메뉴: 비밀번호·초기화 ================= */
  App.ACT.tMenu = function () {
    App.modal('<h3>메뉴</h3><div style="display:grid;gap:8px">' +
      '<button data-close="pw">과목 비밀번호 바꾸기</button>' +
      '<button data-close="sec" ' + (X.step === 9 ? 'disabled' : '') + '>지금 단계(' + esc(STEPS[X.step].t) + ') 내용 비우기</button>' +
      '<button class="danger" data-close="all">전체 초기화 (지도교사·모든 내용·비밀번호)</button>' +
      '<button data-close="out">로그아웃</button></div><div class="note" style="margin-top:8px">지운 내용은 30일 동안 휴지통에 남아 관리자가 되살릴 수 있습니다.</div><div class="acts"><button data-close="cancel">닫기</button></div>').then(function (v) {
      if (v === 'pw') changePw(); else if (v === 'sec') resetSec(); else if (v === 'all') resetAll();
      else if (v === 'out') { sessionStorage.removeItem('tok:' + S.tk + ':' + X.subj.id); X = T.X = null; App.ACT.goHome(); }
    });
  };
  function changePw() {
    App.modal('<h3>비밀번호 바꾸기</h3><div class="f2"><label>지금 비밀번호</label><input id="o" type="password"></div><div class="f2"><label>새 비밀번호</label><input id="n1" type="password"></div><div class="f2"><label>새 비밀번호 확인</label><input id="n2" type="password"></div><div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">바꾸기</button></div>',
      { collect: function (bg) { var a = bg.querySelector('#n1').value; if (a !== bg.querySelector('#n2').value) { App.toast('새 비밀번호가 서로 다릅니다'); return false; } return { o: bg.querySelector('#o').value, n: a }; } })
      .then(function (v) { if (v) App.call('changePw', { tk: S.tk, sid: X.subj.id, token: X.token, oldPw: v.o, newPw: v.n, by: X.me }).then(function (r) { if (r.ok) App.toast('비밀번호를 바꿨습니다'); }); });
  }
  function resetSec() {
    var n = X.step, sec = SEC_OF_STEP[n];
    var what = n === 7 ? '모든 수행평가 영역의 세부기준(과제·방법·채점기준)' : (n === 5 ? '정기시험·수행평가 비율 전체(7단계 세부기준 포함)' : '\'' + STEPS[n].t + '\' 내용');
    App.confirm(what + '을(를) 비울까요?\n휴지통에 30일 동안 보관됩니다.', '이 단계 비우기', '비우기', true).then(function (ok) {
      if (!ok) return;
      if (n === 7) { (X.plan.eval.perf || []).forEach(function (p) { p.tasks = []; p.methods = []; p.etc = ''; p.ai = false; p.ideas = []; (p.elements || []).forEach(function (e) { e.levels = []; e.subs = []; }); }); T.dirty('eval'); T.renderStep(); return; }
      App.call('reset', { tk: S.tk, sid: X.subj.id, token: X.token, scope: 'sec', sec: sec, by: X.me }).then(function (r) {
        if (!r.ok) return;
        var base = C.newPlan(X.subj, X.std, X.me); X.plan[sec] = base[sec] || {}; X.ver[sec] = 0; X.dirty[sec] = 1; T.save(); T.renderStep(); App.toast('비웠습니다');
      });
    });
  }
  function resetAll() {
    var expect = X.subj.name + ' 초기화';
    App.modal('<h3>전체 초기화</h3><div class="banner">지도교사, 모든 단계 내용, 과목 비밀번호가 지워집니다. (내용은 휴지통에 30일 보관)</div><div class="f2"><label>과목 비밀번호</label><input id="pw" type="password"></div><div class="f2"><label>확인 문구</label><input id="cf" type="text" placeholder="' + esc(expect) + '"></div><div class="note">확인 문구 칸에 <b>' + esc(expect) + '</b> 라고 입력하세요.</div><div class="acts"><button data-close="cancel">취소</button><button class="danger" data-close="ok">전체 초기화</button></div>',
      { collect: function (bg) { return { pw: bg.querySelector('#pw').value, cf: bg.querySelector('#cf').value }; } }).then(function (v) {
      if (!v) return;
      App.call('reset', { tk: S.tk, sid: X.subj.id, token: X.token, scope: 'all', pw: v.pw, confirm: v.cf, expect: expect, by: X.me }).then(function (r) {
        if (!r.ok) return; sessionStorage.removeItem('tok:' + S.tk + ':' + X.subj.id); X = T.X = null; App.toast('초기화했습니다'); App.ACT.goHome();
      });
    });
  }


  /* ================= 저장 기록(세이브 파일) ================= */
  var KIND = { manual: '직접 저장', admin: '관리자 저장', submit: '제출 시 자동', daily: '하루 첫 수정 전 자동', 'before-restore': '되돌리기 전 자동' };
  T.KIND = KIND;
  // 저장 기록 목록 표(교사·관리자 공용). opts: {admin, onAct(act, item)}
  T.snapTable = function (items, opts) {
    if (!items.length) return '<div class="note">아직 저장 기록이 없습니다.</div>';
    return '<div class="tw" style="max-height:52vh;overflow:auto"><table class="t"><tr><th>때</th><th>종류</th><th>누가</th><th>메모</th><th>그때 상태</th><th></th></tr>' + items.map(function (e) {
      var canDel = opts.admin || (e.kind === 'manual' && !e.locked);
      return '<tr><td style="white-space:nowrap">' + App.fmtTime(e.at) + '</td><td>' + esc(KIND[e.kind] || e.kind) + (e.locked ? ' 🔒' : '') + '</td><td>' + esc(e.by) + '</td><td>' + esc(e.memo) + '</td>' +
        '<td><span class="st ' + App.stClass(e.state) + '">' + esc(e.state) + '</span> ' + (e.warn ? App.wbadge(e.warn) : '') + '</td><td style="white-space:nowrap">' +
        '<button class="sm" data-snap="prev" data-id="' + e.id + '">미리보기</button> <button class="sm" data-snap="restore" data-id="' + e.id + '">되돌리기</button>' +
        (opts.admin ? ' <button class="sm" data-snap="lock" data-id="' + e.id + '">' + (e.locked ? '잠금 해제' : '잠그기') + '</button> <button class="sm" data-snap="json" data-id="' + e.id + '">파일</button>' : '') +
        (canDel ? ' <button class="sm danger" data-snap="del" data-id="' + e.id + '">삭제</button>' : '') + '</td></tr>';
    }).join('') + '</table></div>';
  };
  // 저장 기록 하나를 인쇄 미리보기로
  T.previewSnap = function (subj, data, title) {
    var plan = App.clone(data || {});
    return App.stdFor(subj, plan).then(function (std) {
      var base = C.newPlan(subj, std, ''); Object.keys(base).forEach(function (k) { if (plan[k] == null) plan[k] = base[k]; });
      return App.Out.planBytes([{ subj: subj, plan: plan, std: std }]);
    }).then(function (b) { return root.HwpxPreview.render(root.JSZip, b, { title: subj.name }); }).then(function (html) { App.preview(html, title); });
  };
  App.ACT.tSnaps = function () {
    var subj = X.subj, base = { tk: S.tk, sid: subj.id, token: X.token };
    T.save().then(function () { return App.call('snapList', base); }).then(function (r) {
      if (!r.ok) return;
      App.modal('<h3>' + esc(subj.grade + '학년 ' + subj.name) + ' · 저장 기록</h3>' +
        '<div class="memo">➤ 입력한 내용은 <b>자동으로 바로 저장</b>됩니다(따로 저장 버튼을 누를 필요 없음).<br>➤ 저장 기록은 <b>나중에 돌아올 수 있는 지점</b>입니다. 이 과목 내용만 담기며 다른 교과에는 영향이 없습니다.<br>➤ 제출할 때, 하루 처음 고치기 전, 되돌리기 직전에는 자동으로 남습니다. 직접 남긴 기록은 20개, 자동 기록은 10개까지 보관합니다(오래된 것부터 정리, 관리자가 잠근 기록은 보관).</div>' +
        '<div class="row" style="margin:8px 0"><input type="text" id="snMemo" placeholder="메모 (예: 5단계까지 완성)" style="max-width:340px"><button class="pri" data-snap="save">지금 상태 저장 기록 남기기</button></div>' +
        '<div id="snList">' + T.snapTable(r.items, {}) + '</div><div class="acts"><button data-close="cancel">닫기</button></div>', {
        wide: true,
        onOpen: function (bg) {
          var items = r.items, refresh = function () { return App.call('snapList', base).then(function (x) { items = x.items || []; bg.querySelector('#snList').innerHTML = T.snapTable(items, {}); }); };
          bg.addEventListener('click', function (ev) {
            var b = ev.target.closest('[data-snap]'); if (!b) return;
            var act = b.dataset.snap, id = b.dataset.id, e = items.filter(function (x) { return x.id === id; })[0];
            if (act === 'save') return T.save().then(function () { return App.call('snapSave', Object.assign({ memo: bg.querySelector('#snMemo').value, by: X.me }, base)); }).then(function (x) { if (x.ok) { bg.querySelector('#snMemo').value = ''; App.toast('저장 기록을 남겼습니다'); refresh(); } });
            if (act === 'prev') { var d = App.busy('미리보기를 만드는 중…'); return App.call('snapGet', Object.assign({ id: id }, base)).then(function (x) { if (!x.ok) { d(); return; } return T.previewSnap(subj, x.v.data, App.fmtTime(e.at) + ' 저장 기록 미리보기').then(d, function (er) { d(); App.alert(esc(er.message)); }); }); }
            if (act === 'del') return App.confirm('이 저장 기록을 지울까요?').then(function (ok) { if (ok) App.call('snapDel', Object.assign({ id: id, by: X.me }, base)).then(function (x) { if (x.ok) refresh(); }); });
            if (act === 'restore') return App.confirm(App.fmtTime(e.at) + ' (' + (KIND[e.kind] || '') + ') 상태로 되돌릴까요?\n지금 내용은 \'되돌리기 전 자동\' 기록으로 남으므로 다시 돌아올 수 있습니다.', '되돌리기', '되돌리기').then(function (ok) {
              if (!ok) return;
              App.call('snapRestore', Object.assign({ id: id, by: X.me }, base)).then(function (x) {
                if (!x.ok) return; bg.remove(); App.toast('되돌렸습니다');
                var st = S.status[subj.id] = S.status[subj.id] || {}; st.state = x.state;
                T.enter(subj, X.token, X.me);
              });
            });
          });
        }
      });
    });
  };
  // Ctrl+S 또는 저장 표시를 누르면 바로 저장
  document.addEventListener('keydown', function (e) { if (X && !X.readonly && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); App.ACT.tSave(); } });
  document.addEventListener('click', function (e) { if (X && !X.readonly && e.target.id === 'saveTag') App.ACT.tSave(); });

  /* ================= 0. 성취기준 준비 ================= */
  T.s0 = function () {
    var s0 = X.plan.std0 = X.plan.std0 || { use: true, scale: C.scaleOf(X.subj), areas: [{ no: 1, title: '' }], standards: [] };
    var sc = s0.scale || ['A', 'B', 'C', 'D', 'E'];
    var h = '<div class="sec"><h2>0. 성취기준 준비 <span class="tag">관리자 자료 없음</span></h2>' +
      '<div class="memo">이 과목은 관리자가 올린 성취기준 자료가 없어, 먼저 성취기준과 성취수준을 넣어야 다른 단계가 열립니다.<br>➤ <b>붙여넣기</b>: 한글·PDF·엑셀의 표를 복사해 붙이면 코드·성취기준·수준별 칸으로 나눠 보여 줍니다. 나눈 결과를 확인하고 고치세요.<br>➤ <b>엑셀 양식</b>: 양식을 받아 채워 올리면 정확히 인식합니다.<br>➤ 성취수준 ' + sc[0] + '와 ' + sc[sc.length - 1] + '는 꼭 넣어야 제출할 수 있습니다(비운 수준은 위 수준과 합쳐 출력).</div>' +
      '<div class="row" style="margin-bottom:8px"><span class="note">성취수준 단계</span><span class="seg"><button data-act="s0scale" data-v="ABCDE" class="' + (sc.length === 5 ? 'on' : '') + '">A~E</button><button data-act="s0scale" data-v="ABC" class="' + (sc.length === 3 ? 'on' : '') + '">A~C</button></span>' +
      '<button data-act="s0paste">표 붙여넣기</button><button data-act="s0tpl">엑셀 양식 받기</button><label class="chip" style="padding:4px 10px">엑셀 올리기<input type="file" accept=".xlsx" id="s0file" class="hide" data-act2="s0file"></label></div>' +
      '<h3>영역</h3>' + (s0.areas || []).map(function (a, i) {
        return '<div class="row" style="margin:3px 0"><span class="note">영역 ' + a.no + '</span><input type="text" style="max-width:320px" data-b="std0:areas.' + i + '.title" value="' + esc(a.title) + '" placeholder="예: 이해"><button class="sm" data-act="s0delArea" data-i="' + i + '">삭제</button></div>';
      }).join('') + '<button class="sm" data-act="s0addArea">+ 영역</button>' +
      '<h3>성취기준 (' + (s0.standards || []).length + '개)</h3>' +
      (s0.standards || []).map(function (s, i) {
        return '<div class="card" data-w="std0:' + i + '"></div><div class="card" style="margin-top:-6px"><div class="hd"><b>' + (i + 1) + '</b><input type="text" style="max-width:170px" placeholder="코드 예: 12생한01-01" data-b="std0:standards.' + i + '.code" value="' + esc(s.code) + '">' +
          '<select style="max-width:150px" data-b="std0:standards.' + i + '.areaNo" data-t="num">' + (s0.areas || []).map(function (a) { return '<option value="' + a.no + '" ' + (+s.areaNo === a.no ? 'selected' : '') + '>영역 ' + a.no + ' ' + esc(a.title) + '</option>'; }).join('') + '</select>' +
          '<span class="sp" style="flex:1"></span><button class="sm" data-act="s0del" data-i="' + i + '">삭제</button></div>' +
          '<textarea data-b="std0:standards.' + i + '.text" placeholder="성취기준 문장">' + esc(s.text) + '</textarea>' +
          sc.map(function (L) { return '<div class="lvl" style="grid-template-columns:34px minmax(0,1fr)"><span class="lv">' + L + '</span><textarea style="min-height:40px" data-b="std0:standards.' + i + '.levels.' + L + '">' + esc((s.levels || {})[L] || '') + '</textarea></div>'; }).join('') + '</div>';
      }).join('') + '<button data-act="s0add">+ 성취기준 추가</button></div>';
    setTimeout(function () { var f = $('s0file'); if (f) f.onchange = s0upload; }, 0);
    return h;
  };
  App.ACT.s0scale = function (el) { X.plan.std0.scale = el.dataset.v.split(''); T.dirty('std0'); T.renderStep(); };
  App.ACT.s0addArea = function () { var a = X.plan.std0.areas; a.push({ no: a.length ? a[a.length - 1].no + 1 : 1, title: '' }); T.dirty('std0'); T.renderStep(); };
  App.ACT.s0delArea = function (el) { X.plan.std0.areas.splice(+el.dataset.i, 1); T.dirty('std0'); T.renderStep(); };
  App.ACT.s0add = function () { X.plan.std0.standards.push({ code: '', areaNo: (X.plan.std0.areas[0] || { no: 1 }).no, text: '', levels: {} }); T.dirty('std0'); T.renderStep(); };
  App.ACT.s0del = function (el) { App.confirm('이 성취기준을 지울까요?').then(function (ok) { if (ok) { X.plan.std0.standards.splice(+el.dataset.i, 1); T.dirty('std0'); T.renderStep(); } }); };
  // 표 붙여넣기: 한글·엑셀에서 복사하면 표 모양(HTML)을 그대로 읽어 병합 칸까지 맞춘다
  App.ACT.s0paste = function () {
    var sc = X.plan.std0.scale || ['A', 'B', 'C', 'D', 'E'], htmlSrc = '';
    var parse = function (bg) { return C.parsePastedStandards({ text: bg.querySelector('#pt').value, html: htmlSrc }, sc); };
    var preview = function (bg) {
      var r = parse(bg);
      bg.querySelector('#pv').innerHTML = r.length ? '<div class="note" style="margin-bottom:4px">' + r.length + '개 인식' + (htmlSrc ? ' (표 모양 그대로 읽음)' : '') + ' · 빈칸은 위 수준과 합쳐 출력됩니다(병합 칸)</div><table class="t"><tr><th>코드</th><th class="c">영역</th><th>성취기준</th>' + sc.map(function (L) { return '<th class="c">' + L + '</th>'; }).join('') + '</tr>' +
        r.map(function (s) { return '<tr><td style="white-space:nowrap">' + esc(s.code) + '</td><td class="c">' + s.areaNo + '</td><td>' + esc(s.text.slice(0, 50)) + (s.text.length > 50 ? '…' : '') + '</td>' + sc.map(function (L) { var t = (s.levels[L] || '').trim(); return '<td class="c" title="' + esc(t) + '">' + (t ? '○' : '<span style="color:#8a877f">병합</span>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>' : '<div class="note">인식된 성취기준이 없습니다. [코드]가 들어 있는 표인지 확인하세요.</div>';
    };
    App.modal('<h3>성취기준 표 붙여넣기</h3><div class="note">교육과정 문서(한글·PDF)나 엑셀에서 성취기준 표를 <b>머리글째 통째로 복사</b>해 아래 칸에 붙이세요(Ctrl+V).<br>' +
      '· 성취기준 칸이 세로로 병합되고 수준(' + sc.join('·') + ')마다 한 줄인 표, 수준이 가로로 늘어선 표 모두 읽습니다.<br>· 수준 칸이 병합된 경우(예: A·B 한 칸) 첫 수준에만 문장이 들어가고 나머지는 위 수준과 합쳐 출력됩니다.</div>' +
      '<textarea id="pt" style="min-height:180px" placeholder="여기에 붙여넣기"></textarea><div id="pv" class="tw" style="margin-top:8px;max-height:40vh;overflow:auto"></div>' +
      '<div class="row" style="margin-top:8px"><label><input type="radio" name="md" value="add" checked> 뒤에 추가</label><label><input type="radio" name="md" value="rep"> 모두 바꾸기</label></div>' +
      '<div class="acts"><button data-close="cancel">취소</button><button class="pri" data-close="ok">넣기</button></div>', {
      wide: true,
      collect: function (bg) { return { list: parse(bg), mode: bg.querySelector('input[name=md]:checked').value }; },
      onOpen: function (bg) {
        var ta = bg.querySelector('#pt');
        ta.addEventListener('paste', function (e) {
          var cd = e.clipboardData; if (!cd) return;
          var h = cd.getData('text/html') || '';
          htmlSrc = /<table/i.test(h) ? h : '';
          setTimeout(function () { preview(bg); }, 0);
        });
        ta.addEventListener('input', function (e) { if (e.inputType !== 'insertFromPaste') htmlSrc = ''; preview(bg); });
      }
    }).then(function (v) {
      if (!v || !v.list.length) return;
      var s0 = X.plan.std0, have = {};
      (s0.areas || []).forEach(function (a) { have[a.no] = 1; });
      v.list.forEach(function (s) { if (!have[s.areaNo]) { (s0.areas = s0.areas || []).push({ no: s.areaNo, title: '' }); have[s.areaNo] = 1; } });
      s0.areas = s0.areas.filter(function (a) { return a.title || v.list.some(function (s) { return s.areaNo === a.no; }) || (v.mode === 'add' && s0.standards.some(function (s) { return +s.areaNo === a.no; })); }).sort(function (x, y) { return x.no - y.no; });
      s0.standards = v.mode === 'rep' ? v.list : s0.standards.concat(v.list);
      T.dirty('std0'); T.renderStep(); App.toast(v.list.length + '개를 넣었습니다. 영역 제목과 내용을 확인하세요.');
    });
  };
  App.ACT.s0tpl = function () {
    App.Out.excel().then(function (ExcelJS) {
      var sc = X.plan.std0.scale || ['A', 'B', 'C', 'D', 'E'], wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('성취기준');
      ws.addRow(['코드', '영역번호', '영역명', '성취기준'].concat(sc));
      (X.plan.std0.standards.length ? X.plan.std0.standards : [{ code: '예) 12생한01-01', areaNo: 1, text: '성취기준 문장', levels: {} }]).forEach(function (s) {
        var a = (X.plan.std0.areas || []).filter(function (x) { return x.no === +s.areaNo; })[0] || {};
        ws.addRow([s.code, s.areaNo, a.title || '', s.text].concat(sc.map(function (L) { return (s.levels || {})[L] || ''; })));
      });
      ws.columns.forEach(function (c, i) { c.width = i < 3 ? 14 : 40; });
      ws.getRow(1).font = { bold: true };
      return wb.xlsx.writeBuffer();
    }).then(function (b) { App.download(new Uint8Array(b), X.subj.name + '_성취기준_양식.xlsx'); });
  };
  function s0upload(e) {
    App.readFile(e.target).then(function (f) { return root.XlsxRead.read(root.JSZip, f.buf); }).then(function (sheets) {
      var name = Object.keys(sheets)[0], R = sheets[name].rows, H = (R[0] || []).map(function (c) { return String(c).trim(); });
      var ci = function (re) { return H.findIndex(function (h) { return re.test(h); }); };
      var cc = ci(/코드/), ca = ci(/영역번호/), cn = ci(/영역명/), ct = ci(/성취기준/);
      if (cc < 0 || ct < 0) return App.alert('양식의 첫 줄(코드·성취기준 머리글)을 찾지 못했습니다. [엑셀 양식 받기]로 받은 파일을 쓰세요.');
      var lvCols = {}; H.forEach(function (h, i) { if (/^[A-E]$/.test(h)) lvCols[h] = i; });
      var areas = {}, list = [];
      R.slice(1).forEach(function (r) {
        if (!String(r[cc] || '').trim() || /^예\)/.test(r[cc])) return;
        var no = +r[ca] || 1; if (cn >= 0 && r[cn]) areas[no] = r[cn]; else areas[no] = areas[no] || '';
        var lv = {}; Object.keys(lvCols).forEach(function (L) { lv[L] = String(r[lvCols[L]] || '').trim(); });
        list.push({ code: String(r[cc]).replace(/[\[\]]/g, '').trim(), areaNo: no, text: String(r[ct] || '').trim(), levels: lv });
      });
      if (!list.length) return App.alert('읽은 성취기준이 없습니다.');
      X.plan.std0.areas = Object.keys(areas).map(function (n) { return { no: +n, title: areas[n] }; });
      X.plan.std0.standards = list; X.plan.std0.scale = Object.keys(lvCols).sort();
      T.dirty('std0'); T.renderStep(); App.toast(list.length + '개를 읽었습니다');
    }).catch(function (er) { App.alert(esc(er.message)); });
  }

  /* ================= 1. 기본 정보 ================= */
  T.s1 = function () {
    var hd = X.plan.head = X.plan.head || { teachers: [''] }, t = hd.teachers || [''];
    return '<div class="sec"><h2>1. 기본 정보</h2><div class="tw"><table class="t"><tr><th>학교명</th><th>학년</th><th>과목</th><th>학기</th><th>이수단위</th></tr><tr><td>' + esc(S.term.schoolShort || '정왕고') + '</td><td>' + X.subj.grade + '</td><td>' + esc(X.subj.name) + '</td><td>' + S.term.sem + '</td><td>' + X.subj.credits + '단위</td></tr></table></div>' +
      '<h3>지도교사</h3><div class="note">처음 연 선생님이 맨 앞에 들어갑니다. 출력: \'' + esc(t.filter(Boolean).join(', ') || '이름') + '(인)\'</div>' +
      t.map(function (n, i) { return '<div class="row" style="margin:4px 0"><span class="note" style="width:20px">' + (i + 1) + '</span><input type="text" list="roster2" style="max-width:220px" data-b="head:teachers.' + i + '" data-live="1" value="' + esc(n) + '">' + (i ? '<button class="sm" data-act="tDel" data-i="' + i + '">빼기</button>' : '') + (i > 0 ? '<button class="sm" data-act="tUp" data-i="' + i + '">▲</button>' : '') + '</div>'; }).join('') +
      '<datalist id="roster2">' + (S.boot.roster || []).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<button class="sm" data-act="tAdd">+ 지도교사 추가</button><div data-w="teachers"></div></div>';
  };
  App.ACT.tAdd = function () { X.plan.head.teachers.push(''); T.dirty('head'); T.renderStep(); };
  App.ACT.tDel = function (el) { X.plan.head.teachers.splice(+el.dataset.i, 1); T.dirty('head'); T.renderStep(); };
  App.ACT.tUp = function (el) { var a = X.plan.head.teachers, i = +el.dataset.i, t = a[i]; a[i] = a[i - 1]; a[i - 1] = t; T.dirty('head'); T.renderStep(); };

  /* ================= 2. 교수·학습 운영 계획 ================= */
  T.s2 = function () {
    var W = T.weeks(), mks = monthKeys(), mi = Math.min(X.month || 0, mks.length - 1);
    if (!W.length) return '<div class="sec"><h2>2. 교수·학습 운영 계획</h2><div class="banner">관리자가 학사일정을 아직 올리지 않았습니다.</div></div>';
    var plan = X.plan.weeks = X.plan.weeks || {}, credits = +X.subj.credits || 0, term = S.term;
    var req = C.bgFor(term.bg, X.subj.grade, term.sem, X.subj.name);
    var perfWeeks = {}; ((X.plan.eval || {}).perf || []).forEach(function (p) { if (p.week) (perfWeeks[p.week] = perfWeeks[p.week] || []).push(p.name || '이름 없음'); });
    var h = '<div class="sec"><h2>2. 교수·학습 운영 계획</h2><div class="sum" id="s2sum"></div>' +
      '<div class="memo">➤ 주 번호 아래 날짜는 출력에도 그대로 들어갑니다. 노란 칸은 학사일정(우리 학년 일정만)입니다.<br>➤ ★ 디지털 기반 수업·진로·범교과 시수는 한 주에 각각 이수단위(' + credits + ')를 넘을 수 없습니다.<br>➤ 수업·평가 연계의 주안점은 한 줄에 하나씩, \'~하기\'로 끝나게 씁니다.</div>' +
      '<div class="tabs">' + mks.map(function (k, i) { var m = +k.split('-')[1]; return '<button data-act="s2m" data-i="' + i + '" class="' + (i === mi ? 'on' : '') + '">' + m + '월</button>'; }).join('') + '</div>';
    W.forEach(function (w) {
      if (w.y + '-' + w.m !== mks[mi]) return;
      var x = plan[w.id] = plan[w.id] || {}, b = 'weeks:' + w.id + '.';
      var evs = []; w.days.forEach(function (d) { d.ev.forEach(function (e) { if (!e.g.length || e.g.indexOf(X.subj.grade) >= 0) evs.push('<span class="ev ' + (e.h ? 'h' : '') + '">' + d.d + '일 ' + esc(e.t) + '</span>'); }); });
      var ex = (w.examBy || {})[X.subj.grade];
      h += '<div class="card" data-anchor="w:' + w.id + '"><div class="hd"><b>' + C.weekLabel(w) + '</b><span class="note">' + esc(w.range) + '</span>' + (ex ? '<span class="ev x">' + ex + ' 정기시험</span>' : '') + '<div class="evs">' + evs.join('') + '</div></div>' +
        '<div class="grid2"><div><div class="note">단원명(영역명)</div><textarea data-b="' + b + 'unit" placeholder="' + (ex ? ex + ' 정기시험' : '예: Lesson 1\nA Better Life') + '">' + esc(x.unit || '') + '</textarea>' +
        '<div class="note" style="margin-top:6px">성취기준</div>' + T.stdChips(x.std, 's2std', 'data-w2="' + w.id + '"') +
        '<textarea style="margin-top:4px;min-height:34px" data-b="' + b + 'stdFree" placeholder="(선택) 성취기준 직접 입력">' + esc(x.stdFree || '') + '</textarea></div>' +
        '<div><div class="note">수업 방법</div><div class="chips">' + (term.methods || C.DEFAULTS.methods).concat((x.methods || []).filter(function (m) { return (term.methods || C.DEFAULTS.methods).indexOf(m) < 0; })).map(function (m) {
          return '<span class="chip ' + ((x.methods || []).indexOf(m) >= 0 ? 'on' : '') + '" data-act="s2meth" data-w2="' + w.id + '" data-m="' + esc(m) + '">' + esc(m) + '</span>'; }).join('') + '<span class="chip" data-act="s2methAdd" data-w2="' + w.id + '">+ 직접</span></div>' +
        '<div class="row" style="margin-top:6px"><span class="note">★ 디지털 기반 수업</span><input type="number" min="0" max="' + credits + '" data-t="num" data-live="1" data-b="' + b + 'edu" value="' + (x.edu || '') + '"><span class="note">시간 · ★ 진로</span><input type="number" min="0" max="' + credits + '" data-t="num" data-live="1" data-b="' + b + 'career" value="' + (x.career || '') + '"><span class="note">시간</span></div>' +
        '<div class="note" style="margin-top:6px">★ 범교과</div>' + (x.bg || []).map(function (g, gi) {
          return '<div class="row" style="margin:2px 0"><select style="max-width:260px" data-b="' + b + 'bg.' + gi + '.item" data-live="1"><option value="">항목 고르기</option>' + bgItems(req).map(function (it) { return '<option ' + (it === g.item ? 'selected' : '') + '>' + esc(it) + '</option>'; }).join('') + '</select><input type="number" min="1" max="' + credits + '" data-t="num" data-live="1" data-b="' + b + 'bg.' + gi + '.hours" value="' + (g.hours || 1) + '"><span class="note">시간</span><button class="sm" data-act="s2bgDel" data-w2="' + w.id + '" data-i="' + gi + '">빼기</button></div>';
        }).join('') + '<button class="sm" data-act="s2bgAdd" data-w2="' + w.id + '">+ 범교과</button>' +
        (perfWeeks[w.id] ? '<div class="note" style="margin-top:6px">★ 수행평가 연계(5단계에서 자동): <b>' + esc(perfWeeks[w.id].join(', ')) + '</b></div>' : '') + '</div></div>' +
        '<div class="note" style="margin-top:6px">수업·평가 연계의 주안점 <span class="tag">한 줄에 하나 · ~하기</span></div><textarea data-t="text" data-b="' + b + 'focus" placeholder="예: 주제와 요지를 근거를 들어 설명하기">' + esc(x.focus || '') + '</textarea>' +
        (term.extraFields || []).map(function (f, fi) { return '<div class="note" style="margin-top:6px">' + esc(f) + '</div><input type="text" data-b="' + b + 'extra.' + fi + '" value="' + esc(((x.extra || {})[fi]) || '') + '">'; }).join('') +
        '<div data-w="w:' + w.id + '"></div></div>';
    });
    T.live = s2sum;
    setTimeout(s2sum, 0);
    return h + '</div>';
  };
  function bgItems(req) { var a = req.map(function (r) { return r.item; }); return a.length ? a : ['안전·건강 교육', '인성 교육', '진로 교육', '민주시민 교육', '인권 교육', '다문화 교육', '통일 교육', '독도 교육', '경제·금융 교육', '환경·지속가능발전 교육']; }
  function s2sum() {
    var el = $('s2sum'); if (!el) return;
    var W = T.weeks(), P = X.plan.weeks || {}, edu = 0, car = 0, done = {}, used = {};
    W.forEach(function (w) { var x = P[w.id] || {}; edu += +x.edu || 0; car += +x.career || 0; (x.bg || []).forEach(function (b) { done[b.item] = (done[b.item] || 0) + (+b.hours || 0); }); (x.std || []).forEach(function (c) { used[c] = 1; }); });
    var need = Math.ceil((+X.subj.credits || 0) * (S.term.eduMult || 16) * 0.1);
    var req = C.bgFor(S.term.bg, X.subj.grade, S.term.sem, X.subj.name), ok = req.filter(function (r) { return (done[r.item] || 0) >= r.hours; }).length;
    var total = stdList().length, u = stdList().filter(function (s) { return used[s.code]; }).length;
    el.innerHTML = '<span class="k ' + (edu >= need ? 'ok' : 'mid') + '" data-anchor="sum:edu">★ 디지털 ' + edu + ' / ' + need + '시간</span><span class="k ' + (car >= 2 ? 'ok' : 'mid') + '">★ 진로 ' + car + ' / 2차시</span>' +
      '<span class="k ' + (ok === req.length ? 'ok' : 'mid') + '" title="' + esc(req.map(function (r) { return r.item + ' ' + (done[r.item] || 0) + '/' + r.hours; }).join('\n')) + '">★ 범교과 ' + ok + ' / ' + req.length + '항목</span>' +
      '<span class="k ' + (u === total ? 'ok' : 'mid') + '">성취기준 사용 ' + u + ' / ' + total + '</span>' + (req.length ? '<button class="sm" data-act="s2bgInfo">범교과 요구 보기</button>' : '');
  }
  App.ACT.s2bgInfo = function () {
    var P = X.plan.weeks || {}, done = {};
    T.weeks().forEach(function (w) { ((P[w.id] || {}).bg || []).forEach(function (b) { done[b.item] = (done[b.item] || 0) + (+b.hours || 0); }); });
    var req = C.bgFor(S.term.bg, X.subj.grade, S.term.sem, X.subj.name);
    App.alert('<table class="t"><tr><th>범교과 항목</th><th class="c">요구</th><th class="c">계획</th></tr>' + req.map(function (r) { var d = done[r.item] || 0; return '<tr><td>' + esc(r.item) + '</td><td class="c">' + r.hours + '</td><td class="c" style="color:' + (d >= r.hours ? '#24502c' : '#9b1c14') + '">' + d + '</td></tr>'; }).join('') + '</table>', '범교과 요구 시수');
  };
  App.ACT.s2m = function (el) { X.month = +el.dataset.i; T.renderStep(); };
  App.ACT.s2std = function (el) {
    var wid = el.dataset.w2, x = X.plan.weeks[wid] = X.plan.weeks[wid] || {};
    T.pickStd('이 주에 다루는 성취기준', x.std).then(function (v) { if (v) { x.std = v; T.dirty('weeks'); T.renderStep(); } });
  };
  App.ACT.s2meth = function (el) { var x = X.plan.weeks[el.dataset.w2] = X.plan.weeks[el.dataset.w2] || {}, a = x.methods = x.methods || [], m = el.dataset.m, i = a.indexOf(m); if (i >= 0) a.splice(i, 1); else a.push(m); T.dirty('weeks'); el.classList.toggle('on'); };
  App.ACT.s2methAdd = function (el) { App.prompt('수업 방법 직접 입력', '목록에 없는 수업 방법을 적으세요.').then(function (v) { if (!v) return; var x = X.plan.weeks[el.dataset.w2] = X.plan.weeks[el.dataset.w2] || {}; (x.methods = x.methods || []).push(v.trim()); T.dirty('weeks'); T.renderStep(); }); };
  App.ACT.s2bgAdd = function (el) { var x = X.plan.weeks[el.dataset.w2] = X.plan.weeks[el.dataset.w2] || {}; (x.bg = x.bg || []).push({ item: '', hours: 1 }); T.dirty('weeks'); T.renderStep(); };
  App.ACT.s2bgDel = function (el) { X.plan.weeks[el.dataset.w2].bg.splice(+el.dataset.i, 1); T.dirty('weeks'); T.renderStep(); };

  /* ================= 3. 평가 목적·기본 방향 ================= */
  T.s3 = function () {
    var p = X.plan.purpose = X.plan.purpose || {};
    var lines = function (a) { return (a || []).join('\n'); };
    return '<div class="sec"><h2>1) 평가의 목적 <button class="sm" data-act="s3reset">교육과정 추천 문구로 되돌리기</button></h2><div class="note">교육과정(목표) 원문을 그대로 추천합니다. 번호(첫째, 둘째…)는 출력할 때 붙습니다.</div>' +
      '<div class="note" style="margin-top:6px">도입 문장</div><textarea data-b="purpose:goalIntro">' + esc(p.goalIntro || '') + '</textarea>' +
      '<div class="note" style="margin-top:6px">목표 (한 줄에 하나)</div><textarea style="min-height:140px" data-t="lines" data-b="purpose:goals">' + esc(lines(p.goals)) + '</textarea><div data-w="goals"></div></div>' +
      '<div class="sec"><h2>2) 평가의 기본 방향</h2><div class="note">교육과정 \'평가 방향\' 원문 추천 · 한 줄에 하나(번호 1. 2.는 출력할 때 붙음)</div><textarea style="min-height:160px" data-t="lines" data-b="purpose:dirs">' + esc(lines(p.dirs)) + '</textarea><div data-w="dirs"></div></div>' +
      '<div class="sec"><h2>3) 방침 <span class="tag">학교 공통 · 관리자 문구</span></h2>' + (S.term.policy || []).map(function (l, i) { return '<div style="margin:3px 0">' + (i + 1) + '. ' + esc(l) + '</div>'; }).join('') + '</div>';
  };
  App.ACT.s3reset = function () {
    App.confirm('목적·기본 방향을 교육과정 추천 문구로 되돌릴까요?').then(function (ok) {
      if (!ok) return; var b = C.newPlan(X.subj, X.std, X.me); X.plan.purpose = b.purpose; T.dirty('purpose'); T.renderStep();
    });
  };

  /* ================= 4. 성취기준·성취수준 ================= */
  T.s4 = function () {
    var std = X.std, lv = X.plan.levels = X.plan.levels || {}, sc = std.scale || C.scaleOf(X.subj);
    var src = { data: '관리자 성취기준 자료', shared: '관리자 공용 자료(승인된 교사 입력)', teacher: '0단계에서 입력한 자료' }[std.source];
    var h = '<div class="sec"><h2>가. 성취기준별 성취수준 <span class="tag">' + esc(src) + '</span></h2><div class="note">영역 제목은 선생님이 정합니다. 성취수준 문장을 고쳐야 하면 [고치기]를 누르세요(원 자료는 그대로).</div>';
    std.areas.forEach(function (a) {
      var t = (lv.areaTitles || {})[a.no];
      h += '<h3 data-anchor="area:' + a.no + '">' + a.no + '. <input type="text" style="max-width:360px" data-b="levels:areaTitles.' + a.no + '" value="' + esc(t != null ? t : a.title) + '" placeholder="영역 제목"></h3><div data-w="area:' + a.no + '"></div>';
      h += '<div class="tw"><table class="t"><tr><th style="width:26%">성취기준</th><th class="c" style="width:38px">수준</th><th>성취기준별 성취수준</th></tr>';
      std.standards.filter(function (s) { return (s.areaNo || 1) === a.no; }).forEach(function (s) {
        var ov = (lv.override || {})[s.code], edit = !!ov;
        sc.forEach(function (L, i) {
          var txt = edit ? (ov[L] != null ? ov[L] : (s.levels || {})[L] || '') : ((s.levels || {})[L] || '');
          h += '<tr>' + (i === 0 ? '<td rowspan="' + sc.length + '"><b>[' + esc(s.code) + ']</b> ' + esc(s.text) + '<div style="margin-top:4px"><button class="sm" data-act="s4edit" data-c="' + esc(s.code) + '">' + (edit ? '원 자료로' : '고치기') + '</button></div></td>' : '') +
            '<td class="c">' + L + '</td><td>' + (edit ? '<textarea style="min-height:38px" data-b="levels:override.' + s.code + '.' + L + '">' + esc(txt) + '</textarea>' : (txt ? esc(txt) : '<span class="note">(위 수준과 합쳐 출력)</span>')) + '</td></tr>';
        });
      });
      h += '</table></div>';
    });
    h += '</div>';
    var sem = C.semLevels(X.subj, X.plan, std), own = lv.semLevels && Object.keys(lv.semLevels).length;
    h += '<div class="sec"><h2>나. 학기 단위 성취수준 ' + ((std.areaLevels || []).length ? '<button class="sm" data-act="s4semEdit">' + (own ? '자료(영역 이어 붙이기)로 되돌리기' : '직접 고치기') + '</button>' : '') + '</h2>' +
      '<div class="note">' + ((std.areaLevels || []).length ? '자료의 영역별 성취수준을 이어 붙여 만듭니다.' : '자료에 학기 단위 성취수준이 없어 직접 작성합니다.') + '</div><div class="tw"><table class="t"><tr><th class="c" style="width:38px">수준</th><th style="width:90px">범주</th><th>내용</th></tr>';
    Object.keys(sem).forEach(function (L) {
      C.CAT3.forEach(function (c, i) {
        var editable = own || !(std.areaLevels || []).length;
        h += '<tr>' + (i === 0 ? '<td class="c" rowspan="3" data-anchor="sem:' + L + '">' + L + '</td>' : '') + '<td>' + c + '</td><td>' + (editable ? '<textarea style="min-height:40px" data-b="levels:semLevels.' + L + '.' + c + '">' + esc(sem[L][c] || '') + '</textarea>' : esc(sem[L][c] || '')) + '</td></tr>';
      });
    });
    h += '</table></div>' + Object.keys(sem).map(function (L) { return '<div data-w="sem:' + L + '"></div>'; }).join('') + '</div>';
    if (X.subj.minimum) {
      h += '<div class="sec"><h2>다. 최소 성취수준 진술문 <span class="tag">관리자 지정 과목</span></h2><div class="note">최소 성취수준 도달 기준: 학업 성취율 40% · 기준 수준 ' + sc[sc.length - 1] + '</div>';
      if ((std.minimumLevels || []).length) h += '<div class="tw"><table class="t"><tr><th>영역</th><th>성취기준별 성취수준</th><th>최소 능력의 수행 특성</th></tr>' + std.minimumLevels.map(function (m) { return '<tr><td>[' + esc(m.code) + '] ' + esc(m.area) + '</td><td>' + esc((m.standard_level || []).join(' / ')) + '</td><td>' + esc((m.minimum_performance || []).join(' / ')) + '</td></tr>'; }).join('') + '</table></div>';
      else h += '<textarea style="min-height:120px" data-b="levels:minimumText" data-anchor="minimum">' + esc(lv.minimumText || '') + '</textarea>';
      h += '<div data-w="minimum"></div></div>';
    }
    return h;
  };
  App.ACT.s4edit = function (el) {
    var lv = X.plan.levels, c = el.dataset.c; lv.override = lv.override || {};
    if (lv.override[c]) delete lv.override[c];
    else { var s = stdList().filter(function (x) { return x.code === c; })[0]; lv.override[c] = Object.assign({}, s.levels || {}); }
    T.dirty('levels'); T.renderStep();
  };
  App.ACT.s4semEdit = function () {
    var lv = X.plan.levels;
    if (lv.semLevels && Object.keys(lv.semLevels).length) lv.semLevels = {};
    else lv.semLevels = C.semLevels(X.subj, { levels: {} }, X.std);
    T.dirty('levels'); T.renderStep();
  };

  /* ================= 5. 평가 종류와 반영 비율 ================= */
  function ev() { var e = X.plan.eval = X.plan.eval || {}; e.exams = e.exams || [{}, {}]; e.perf = e.perf || []; e.tie = e.tie || []; return e; }
  T.s5 = function () {
    var e = ev(), W = T.weeks(), n = +(e.examCount != null ? e.examCount : 2), ft = C.firstTaught(X.plan, W), term = S.term;
    var lo = C.weekIndex(W, term.perfFrom), hi = C.weekIndex(W, term.perfTo);
    var h = '<div class="sec"><h2>4. 평가의 종류와 반영 비율</h2><div class="sum" id="s5sum"></div>' +
      '<div class="memo">➤ 정기시험 + 수행평가 = 100% · 수행평가 ' + (term.perfMin || 30) + '% 이상 · 논술형 ' + (X.subj.category === '예술·체육' ? (term.essMinArt || 20) : (term.essMin || 30)) + '% 이상 · 정기시험이 없으면 수행평가 4개 영역 이상<br>➤ 성취기준은 평가하는 주(그 주 포함)까지 2단계에서 가르친 것만 고를 수 있습니다(선행 평가 금지).' +
      (term.perfFrom || term.perfTo ? '<br>➤ 수행평가 실시 가능 기간: ' + esc(C.weekLabel(W[lo]) || '처음') + ' ~ ' + esc(C.weekLabel(W[hi]) || '끝') : '') + (term.ilram ? ' · 수행평가 일람표 제출일: <b>' + esc(term.ilram) + '</b>' : '') + '<br>➤ 수행평가는 최대한 분산해서 실시하세요.</div>' +
      '<div class="row"><b>정기시험</b><span class="seg">' + [2, 1, 0].map(function (k) { return '<button data-act="s5n" data-v="' + k + '" class="' + (n === k ? 'on' : '') + '">' + (k ? k + '회' : '없음') + '</button>'; }).join('') + '</span>' +
      (n === 1 ? '<span class="seg">' + [1, 2].map(function (k) { return '<button data-act="s5one" data-v="' + k + '" class="' + ((+e.examOne || 2) === k ? 'on' : '') + '">' + k + '차</button>'; }).join('') + '</span>' : '') + '</div>';
    C.activeExams(e).forEach(function (x) {
      var E = e.exams[x.k] = e.exams[x.k] || {}, b = 'eval:exams.' + x.k + '.';
      var ew = C.examWeeks(W, x.n, X.subj.grade), last = ew.length ? ew[ew.length - 1] : W.length - 1, sel = +(E.sel != null ? E.sel : 70);
      h += '<div class="card" data-anchor="exam:' + x.k + '"><div class="hd"><b>' + x.name + ' 정기시험</b><span class="note">시기: ' + (ew.length ? esc(C.weekLabel(W[ew[0]])) + (ew.length > 1 ? ' ~ ' + esc(C.weekLabel(W[last])) : '') : '학사일정에 없음') + '</span></div>' +
        '<div class="row"><span class="note">반영비율</span><input type="number" min="0" max="100" data-t="num" data-live="1" data-b="' + b + 'pct" value="' + (E.pct || '') + '">%<span class="note" style="margin-left:10px">선택형</span><input type="number" min="0" max="100" data-t="num" data-live="1" data-b="' + b + 'sel" value="' + sel + '">점 · 논술형 <b id="ess' + x.k + '">' + (100 - sel) + '</b>점 (100점 만점) → <span class="note" id="essp' + x.k + '"></span></div>' +
        '<div class="note" style="margin-top:6px">성취기준 (9개까지)</div>' + T.stdChips(E.stds, 's5examStd', 'data-k="' + x.k + '"') +
        '<div class="note" style="margin-top:6px">평가 요소 (한 줄에 하나 · ~하기)</div><textarea data-t="lines" data-b="' + b + 'elems">' + esc((E.elems || []).join('\n')) + '</textarea><div data-w="exam:' + x.k + '"></div></div>';
    });
    h += '<div class="row" style="margin:12px 0 6px"><b>수행평가</b><button class="sm" data-act="s5addPerf">+ 영역 추가</button></div>';
    e.perf.forEach(function (p, i) {
      var b = 'eval:perf.' + i + '.', wi = C.weekIndex(W, p.week);
      h += '<div class="card" data-anchor="perf:' + p.id + '"><div class="hd"><b>수행평가 ' + (i + 1) + '</b><input type="text" style="max-width:320px" placeholder="영역명" data-b="' + b + 'name" data-live="1" value="' + esc(p.name || '') + '"><span style="flex:1"></span>' +
        (i ? '<button class="sm" data-act="s5mv" data-i="' + i + '" data-d="-1">▲</button>' : '') + (i < e.perf.length - 1 ? '<button class="sm" data-act="s5mv" data-i="' + i + '" data-d="1">▼</button>' : '') + '<button class="sm danger" data-act="s5delPerf" data-i="' + i + '">삭제</button></div>' +
        '<div class="row"><span class="note">반영비율(=영역 만점)</span><input type="number" min="0" max="100" data-t="num" data-live="1" data-b="' + b + 'pct" value="' + (p.pct || '') + '">%<span class="note" style="margin-left:8px">그중 논술형</span><input type="number" min="0" max="100" data-t="num" data-live="1" data-b="' + b + 'essay" value="' + (p.essay || '') + '">%' +
        '<span class="note" style="margin-left:8px">평가 시기</span><select style="max-width:210px" data-b="' + b + 'week" data-rr="1">' + T.weekOpts(p.week, lo < 0 ? null : lo, hi < 0 ? null : hi) + '</select></div>' +
        '<div class="note" style="margin-top:6px">성취기준</div>' + (p.week ? T.stdChips(p.stds, 's5perfStd', 'data-i="' + i + '"') : '<div class="note">평가 시기를 먼저 고르세요.</div>') +
        '<div class="note" style="margin-top:6px">평가 요소 <span class="tag">7단계 채점기준과 연결</span></div>' + (p.elements || []).map(function (el, ei) {
          return '<div class="row" style="margin:2px 0"><input type="text" style="max-width:420px" data-b="' + b + 'elements.' + ei + '.name" value="' + esc(el.name || '') + '" placeholder="~하기"><button class="sm" data-act="s5elDel" data-i="' + i + '" data-e="' + ei + '">빼기</button></div>';
        }).join('') + '<button class="sm" data-act="s5elAdd" data-i="' + i + '">+ 평가 요소</button><div data-w="perf:' + p.id + '"></div></div>';
    });
    // 동점자 처리
    var tie = e.tie.filter(function (id) { return C.indexById(e.perf, id) >= 0; });
    e.perf.forEach(function (p) { if (tie.indexOf(p.id) < 0) tie.push(p.id); }); e.tie = tie;
    h += '<div class="card" data-anchor="tie"><div class="hd"><b>동점자 처리 우선순위 (수행평가 영역 간)</b><span class="note">학기말 성적 처리 때 동점이면 이 순서로 비교합니다</span></div>' +
      tie.map(function (id, k) { var p = e.perf[C.indexById(e.perf, id)]; return '<div class="row" style="margin:2px 0"><b>' + (k + 1) + '순위</b> ' + esc(p.name || '(이름 없음)') + (k ? '<button class="sm" data-act="s5tie" data-k="' + k + '">▲</button>' : '') + '</div>'; }).join('') + '<div data-w="tie"></div></div></div>';
    T.live = s5sum; setTimeout(s5sum, 0);
    return h;
  };
  function s5sum() {
    var e = ev(), el = $('s5sum'); if (!el) return;
    var ex = 0, pt = 0, es = 0;
    C.activeExams(e).forEach(function (x) { var E = e.exams[x.k] || {}, sel = +(E.sel != null ? E.sel : 70); ex += +E.pct || 0; es += (+E.pct || 0) * (100 - sel) / 100; var a = $('ess' + x.k); if (a) a.textContent = 100 - sel; var b = $('essp' + x.k); if (b) b.textContent = '선택형 ' + C.r2((+E.pct || 0) * sel / 100) + '% · 논술형 ' + C.r2((+E.pct || 0) * (100 - sel) / 100) + '%'; });
    e.perf.forEach(function (p) { pt += +p.pct || 0; es += +p.essay || 0; });
    var tot = C.r2(ex + pt), em = X.subj.category === '예술·체육' ? (S.term.essMinArt || 20) : (S.term.essMin || 30);
    el.innerHTML = '<span class="k ' + (tot === 100 ? 'ok' : 'bad') + '" data-anchor="sum">합계 ' + tot + '%</span><span class="k">정기시험 ' + C.r2(ex) + '%</span><span class="k ' + (pt >= (S.term.perfMin || 30) ? 'ok' : 'bad') + '">수행평가 ' + C.r2(pt) + '%</span><span class="k ' + (C.r2(es) >= em ? 'ok' : 'bad') + '">논술형 ' + C.r2(es) + '%</span>' +
      '<div data-w="sum" style="width:100%"></div>';
  }
  App.ACT.s5n = function (el) { ev().examCount = +el.dataset.v; T.dirty('eval'); T.renderStep(); };
  App.ACT.s5one = function (el) { ev().examOne = +el.dataset.v; T.dirty('eval'); T.renderStep(); };
  App.ACT.s5examStd = function (el) {
    var k = +el.dataset.k, e = ev(), E = e.exams[k], W = T.weeks(), ft = C.firstTaught(X.plan, W), ew = C.examWeeks(W, k + 1, X.subj.grade), last = ew.length ? ew[ew.length - 1] : W.length - 1;
    T.pickStd((k + 1) + '차 정기시험 성취기준', E.stds, { max: S.term.maxStd || 9, note: '시험 주까지 가르친 성취기준만 고를 수 있습니다. 회색은 아직 가르치지 않은 것입니다.',
      allowed: function (c) { var f = ft[c]; return f != null && f <= last ? { ok: true, note: '첫 수업 ' + C.weekLabel(W[f]) } : { ok: false, note: f == null ? '수업 계획에 없음' : '첫 수업 ' + C.weekLabel(W[f]) }; } })
      .then(function (v) { if (v) { E.stds = v; T.dirty('eval'); T.renderStep(); } });
  };
  App.ACT.s5perfStd = function (el) {
    var p = ev().perf[+el.dataset.i], W = T.weeks(), ft = C.firstTaught(X.plan, W), wi = C.weekIndex(W, p.week);
    T.pickStd('수행평가 ' + (+el.dataset.i + 1) + ' 성취기준', p.stds, { note: '평가 주(' + C.weekLabel(W[wi]) + ')까지 가르친 성취기준만 고를 수 있습니다.',
      allowed: function (c) { var f = ft[c]; return f != null && f <= wi ? { ok: true, note: '첫 수업 ' + C.weekLabel(W[f]) } : { ok: false, note: f == null ? '수업 계획에 없음' : '첫 수업 ' + C.weekLabel(W[f]) }; } })
      .then(function (v) { if (v) { p.stds = v; T.dirty('eval'); T.renderStep(); } });
  };
  App.ACT.s5addPerf = function () {
    var e = ev(), id = C.uid();
    e.perf.push({ id: id, name: '', pct: 0, essay: 0, week: '', stds: [], elements: [{ id: C.uid(), name: '', score: 0, essay: false, levels: [] }], tasks: [''], methods: ['교사 관찰 및 기록'], ai: false, ideas: ['', ''] });
    e.tie.push(id); T.dirty('eval'); T.renderStep();
  };
  App.ACT.s5delPerf = function (el) { App.confirm('이 수행평가 영역(7단계 세부기준 포함)을 지울까요?', '삭제', '지우기', true).then(function (ok) { if (!ok) return; var e = ev(), p = e.perf.splice(+el.dataset.i, 1)[0]; e.tie = e.tie.filter(function (x) { return x !== p.id; }); T.dirty('eval'); T.renderStep(); }); };
  App.ACT.s5mv = function (el) { var a = ev().perf, i = +el.dataset.i, j = i + (+el.dataset.d), t = a[i]; a[i] = a[j]; a[j] = t; T.dirty('eval'); T.renderStep(); };
  App.ACT.s5tie = function (el) { var a = ev().tie, k = +el.dataset.k, t = a[k]; a[k] = a[k - 1]; a[k - 1] = t; T.dirty('eval'); T.renderStep(); };
  App.ACT.s5elAdd = function (el) { var p = ev().perf[+el.dataset.i]; (p.elements = p.elements || []).push({ id: C.uid(), name: '', score: 0, essay: false, levels: [] }); T.dirty('eval'); T.renderStep(); };
  App.ACT.s5elDel = function (el) { var p = ev().perf[+el.dataset.i]; p.elements.splice(+el.dataset.e, 1); T.dirty('eval'); T.renderStep(); };

  /* ================= 6. 기준 성취율과 성취도 ================= */
  T.s6 = function () {
    var cc = C.catConf(S.term, X.subj.category), g = X.plan.grading = X.plan.grading || {};
    var h = '<div class="sec"><h2>5. 기준 성취율과 성취도 <span class="tag">' + esc(X.subj.category) + '</span></h2>';
    if (cc.policy === 'P') h += '<div>- 교양 과목으로 성취도 표시는 하지 않고 이수 여부(P)만을 학교생활기록부에 기록한다.</div>';
    else {
      if (cc.policy === 'choose') h += '<div class="row" data-anchor="split"><span>분할점수 산출 방식</span><span class="seg"><button data-act="s6split" data-v="추정" class="' + (g.split === '추정' ? 'on' : '') + '">성취수준별 추정 분할 점수</button><button data-act="s6split" data-v="고정" class="' + (g.split === '고정' ? 'on' : '') + '">성취수준별 고정 분할 점수</button></span></div><div data-w="split"></div>';
      else h += '<div class="note">이 분류는 고정 분할 점수를 씁니다.</div>';
      var split = cc.policy === 'fixed' ? '고정' : (g.split || '○○');
      h += '<div style="margin:10px 0">- 기준 성취율에 따른 분할점수는 성취수준별 ' + split + ' 분할 점수를 적용한다.</div>' +
        '<table class="t" style="max-width:520px"><tr><th class="c">성취율</th><th class="c">성취도</th></tr>' + (cc.rows || []).map(function (r) { return '<tr><td class="c">' + esc(r[0]) + '</td><td class="c">' + esc(r[1]) + '</td></tr>'; }).join('') +
        (cc.note ? '<tr><td colspan="2" class="c">' + esc(cc.note) + '</td></tr>' : '') + '</table>';
    }
    return h + '</div>';
  };
  App.ACT.s6split = function (el) {
    var v = el.dataset.v, g = X.plan.grading;
    if (v === '추정' || g.split === '고정') { g.split = v; T.dirty('grading'); return T.renderStep(); }
    var warn = S.term.fixedWarn || C.DEFAULTS.fixedWarn;
    App.confirm(warn, '다시 생각해 보세요 (1/2)', '그래도 고정').then(function (a) {
      if (!a) return; return App.confirm(warn, '다시 생각해 보세요 (2/2)', '고정으로 정하기').then(function (b) { if (b) { g.split = '고정'; T.dirty('grading'); T.renderStep(); } });
    });
  };

  /* ================= 7. 수행평가 세부기준 ================= */
  T.s7 = function () {
    var e = ev(), term = S.term;
    if (!e.perf.length) return '<div class="sec"><h2>6. 수행평가 세부기준</h2><div class="note">5단계에서 수행평가 영역을 먼저 만드세요.</div></div>';
    var h = '<div class="sec"><h2>6. 수행평가 세부기준</h2><div class="memo">➤ 평가 요소 배점 합 = 영역 만점 · 한 요소 안에서 수준 사이 점수 간격은 같게 · 맨 아래(기본점수)가 가장 낮은 수준<br>➤ 기본점수 합은 영역 만점의 ' + (term.baseMin || 20) + '~' + (term.baseMax || 40) + '% · 비율이 30%를 넘는 영역은 평가 요소(세부 요소)를 2개 이상<br>➤ 채점기준에 \'' + (term.banned || C.DEFAULTS.banned).join('\', \'') + '\' 같은 표현은 쓸 수 없습니다.</div></div>';
    e.perf.forEach(function (p, i) {
      var b = 'eval:perf.' + i + '.', full = +p.pct || 0, mixed = (+p.essay || 0) > 0 && (+p.essay || 0) < full;
      var sum = (p.elements || []).reduce(function (a, x) { return a + (+x.score || 0); }, 0);
      var base = 0; (p.elements || []).forEach(function (x) { ((x.subs && x.subs.length) ? x.subs : [x]).forEach(function (u) { var L = u.levels || []; if (L.length) base += +L[L.length - 1].score || 0; }); });
      h += '<div class="sec card" data-anchor="p7:' + p.id + '"><div class="hd"><b>' + (i + 1) + '. ' + esc(p.name || '(영역명 없음)') + '</b><span class="tag">만점 ' + full + '점</span><span class="tag">' + (mixed ? '논술혼합형' : ((+p.essay || 0) >= full && full ? '논술형' : '서술형')) + '</span>' +
        (X.subj.category === '교양' ? '<span class="seg"><button data-act="s7scale" data-i="' + i + '" data-v="0" class="' + (p.scale ? '' : 'on') + '">배점</button><button data-act="s7scale" data-i="' + i + '" data-v="1" class="' + (p.scale ? 'on' : '') + '">척도</button></span>' : '') + '</div>' +
        '<div class="sum">' + (p.scale ? '<span class="k">척도 사용 · 배점 검사 없음</span>' : '<span class="k ' + (C.r2(sum) === full ? 'ok' : 'bad') + '">배점 합 ' + C.r2(sum) + ' / ' + full + '</span><span class="k ' + (full && base / full * 100 >= (term.baseMin || 20) && base / full * 100 <= (term.baseMax || 40) ? 'ok' : 'bad') + '">기본점수 합 ' + C.r2(base) + '점 (' + (full ? C.r2(base / full * 100) : 0) + '%)</span><span class="k">장기 미인정 결석자 ' + C.r2(base - 1) + '점</span>') + '</div>' +
        '<div class="f2"><label>수행과제</label><textarea data-t="lines" data-b="' + b + 'tasks">' + esc((p.tasks || []).join('\n')) + '</textarea></div>' +
        '<div class="f2"><label>평가 방법</label><div><div class="chips">' + (term.perfMethods || C.DEFAULTS.perfMethods).map(function (m) { return '<span class="chip ' + ((p.methods || []).indexOf(m) >= 0 ? 'on' : '') + '" data-act="s7m" data-i="' + i + '" data-m="' + esc(m) + '">' + esc(m) + '</span>'; }).join('') + '</div>' +
        ((p.methods || []).indexOf('기타') >= 0 ? '<input type="text" style="margin-top:4px;max-width:300px" placeholder="기타 내용" data-b="' + b + 'etc" value="' + esc(p.etc || '') + '">' : '') +
        '<div class="chips" style="margin-top:6px">' + (term.perfWho || C.DEFAULTS.perfWho).map(function (m) { return '<span class="chip ' + ((p.methods || []).indexOf(m) >= 0 ? 'on' : '') + '" data-act="s7m" data-i="' + i + '" data-m="' + esc(m) + '">' + esc(m) + '</span>'; }).join('') + '</div></div></div>' +
        '<div class="f2"><label>AI 사용</label><div><span class="seg"><button data-act="s7ai" data-i="' + i + '" data-v="1" class="' + (p.ai ? 'on' : '') + '">사용</button><button data-act="s7ai" data-i="' + i + '" data-v="0" class="' + (p.ai ? '' : 'on') + '">미사용</button></span></div></div>' +
        (term.ideasOn !== false ? '<div class="f2"><label>핵심 성취 아이디어</label><div>' + (p.ideas || []).map(function (x, k) { return '<div class="row" style="margin:2px 0"><input type="text" style="max-width:360px" data-b="' + b + 'ideas.' + k + '" value="' + esc(x) + '">' + ((p.ideas || []).length > 2 ? '<button class="sm" data-act="s7idDel" data-i="' + i + '" data-k="' + k + '">빼기</button>' : '') + '</div>'; }).join('') + ((p.ideas || []).length < 4 ? '<button class="sm" data-act="s7idAdd" data-i="' + i + '">+ 추가</button>' : '') + ' <span class="note">2~4개</span></div></div>' : '') +
        '<h3>평가 요소와 수행수준(채점기준)</h3>' + (p.elements || []).map(function (el, ei) { return elemHtml(p, i, el, ei); }).join('') +
        '<button class="sm" data-act="s5elAdd" data-i="' + i + '">+ 평가 요소</button><div data-w="p7:' + p.id + '"></div></div>';
    });
    return h;
  };
  function elemHtml(p, i, el, ei) {
    var b = 'eval:perf.' + i + '.elements.' + ei + '.', hasSub = el.subs && el.subs.length;
    var h = '<div class="card" style="background:#fff"><div class="hd"><b>요소 ' + (ei + 1) + '</b><input type="text" style="max-width:340px" data-b="' + b + 'name" value="' + esc(el.name || '') + '" placeholder="평가 요소(~하기)">' +
      (p.scale ? '' : '<span class="note">배점</span><input type="number" min="0" data-t="num" data-rr="1" data-b="' + b + 'score" value="' + (el.score || '') + '">점') +
      '<label class="note"><input type="checkbox" data-b="' + b + 'essay" ' + (el.essay ? 'checked' : '') + '> 논술형</label><span style="flex:1"></span>' +
      '<button class="sm" data-act="s7sub" data-i="' + i + '" data-e="' + ei + '">' + (hasSub ? '세부 요소 없애기' : '세부 요소로 나누기') + '</button></div>';
    if (hasSub) {
      h += el.subs.map(function (s, si) {
        return '<div style="border-left:3px solid #dcdad3;padding-left:10px;margin:6px 0"><div class="row"><span class="note">세부 ' + (si + 1) + '</span><input type="text" style="max-width:300px" data-b="' + b + 'subs.' + si + '.name" value="' + esc(s.name || '') + '">' +
          (p.scale ? '' : '<span class="note">배점</span><input type="number" min="0" data-t="num" data-rr="1" data-b="' + b + 'subs.' + si + '.score" value="' + (s.score || '') + '">') + (el.subs.length > 1 ? '<button class="sm" data-act="s7subDel" data-i="' + i + '" data-e="' + ei + '" data-s="' + si + '">빼기</button>' : '') + '</div>' +
          levelsHtml(p, b + 'subs.' + si + '.', s, i, ei, si) + '</div>';
      }).join('') + '<button class="sm" data-act="s7subAdd" data-i="' + i + '" data-e="' + ei + '">+ 세부 요소</button>';
    } else h += levelsHtml(p, b, el, i, ei, -1);
    return h + (ei > 0 || (p.elements || []).length > 1 ? '<div style="text-align:right"><button class="sm" data-act="s5elDel" data-i="' + i + '" data-e="' + ei + '">이 요소 빼기</button></div>' : '') + '</div>';
  }
  function levelsHtml(p, b, u, i, ei, si) {
    var L = u.levels || [], n = L.length, def = S.term.baseText || C.DEFAULTS.baseText;
    var h = '<div class="row" style="margin:4px 0"><span class="note">수준 개수</span><select data-act2="lvN" style="width:70px" onchange="App.Teacher.setLevels(' + i + ',' + ei + ',' + si + ',+this.value)">' + [0, 2, 3, 4, 5, 6].map(function (k) { return '<option value="' + k + '" ' + (k === n ? 'selected' : '') + '>' + (k || '-') + '</option>'; }).join('') + '</select>' +
      (p.scale ? '' : '<button class="sm" onclick="App.Teacher.autoScore(' + i + ',' + ei + ',' + si + ')">점수 같은 간격으로 채우기</button>') + '</div>';
    L.forEach(function (l, li) {
      var isBase = !p.scale && li === n - 1, txt = isBase && (l.text == null || l.text === '') ? def : (l.text || '');
      h += '<div class="lvl"><span class="lv">' + (li + 1) + '</span><div><textarea style="min-height:38px" data-b="' + b + 'levels.' + li + '.text">' + esc(txt) + '</textarea>' +
        (isBase ? '<div class="note">(기본점수) 자동으로 붙음' + (txt !== def ? ' · <b>수정됨</b> <button class="sm" onclick="App.Teacher.resetBase(' + i + ',' + ei + ',' + si + ')">기본 문구로</button>' : '') + '</div>' : '') + '</div>' +
        (p.scale ? '<input type="text" placeholder="척도" data-b="' + b + 'levels.' + li + '.mark" value="' + esc(l.mark || '') + '">' : '<input type="number" min="0" data-t="num" data-rr="1" data-b="' + b + 'levels.' + li + '.score" value="' + (l.score != null ? l.score : '') + '">') + '<span></span></div>';
    });
    return h;
  }
  function unitOf(i, ei, si) { var el = ev().perf[i].elements[ei]; return si >= 0 ? el.subs[si] : el; }
  T.setLevels = function (i, ei, si, n) {
    var u = unitOf(i, ei, si), L = u.levels = u.levels || [], def = S.term.baseText || C.DEFAULTS.baseText;
    var old = L.slice(); u.levels = [];
    for (var k = 0; k < n; k++) u.levels.push(k === n - 1 ? { text: (old[old.length - 1] && old[old.length - 1].text) || def, score: '' } : { text: (old[k] && k < old.length - 1 ? old[k].text : ''), score: '' });
    T.autoScore(i, ei, si, true);
    T.dirty('eval'); T.renderStep();
  };
  T.autoScore = function (i, ei, si, quiet) {
    var u = unitOf(i, ei, si), L = u.levels || [], n = L.length, top = +u.score || 0; if (n < 2 || !top) { if (!quiet) App.toast('배점과 수준 개수를 먼저 정하세요'); return; }
    var d = Math.max(1, Math.floor((top - Math.round(top * 0.3)) / (n - 1)));
    L.forEach(function (l, k) { l.score = Math.max(0, top - d * k); });
    if (!quiet) { T.dirty('eval'); T.renderStep(); }
  };
  T.resetBase = function (i, ei, si) { var u = unitOf(i, ei, si), L = u.levels; L[L.length - 1].text = S.term.baseText || C.DEFAULTS.baseText; T.dirty('eval'); T.renderStep(); };
  App.ACT.s7m = function (el) { var p = ev().perf[+el.dataset.i], a = p.methods = p.methods || [], m = el.dataset.m, k = a.indexOf(m); if (k >= 0) a.splice(k, 1); else a.push(m); T.dirty('eval'); T.renderStep(); };
  App.ACT.s7ai = function (el) { ev().perf[+el.dataset.i].ai = el.dataset.v === '1'; T.dirty('eval'); T.renderStep(); };
  App.ACT.s7scale = function (el) { ev().perf[+el.dataset.i].scale = el.dataset.v === '1'; T.dirty('eval'); T.renderStep(); };
  App.ACT.s7idAdd = function (el) { var p = ev().perf[+el.dataset.i]; (p.ideas = p.ideas || []).push(''); T.dirty('eval'); T.renderStep(); };
  App.ACT.s7idDel = function (el) { ev().perf[+el.dataset.i].ideas.splice(+el.dataset.k, 1); T.dirty('eval'); T.renderStep(); };
  App.ACT.s7sub = function (el) {
    var x = ev().perf[+el.dataset.i].elements[+el.dataset.e];
    if (x.subs && x.subs.length) { x.subs = []; } else { x.subs = [{ id: C.uid(), name: '', score: x.score || 0, levels: x.levels || [] }]; x.levels = []; }
    T.dirty('eval'); T.renderStep();
  };
  App.ACT.s7subAdd = function (el) { ev().perf[+el.dataset.i].elements[+el.dataset.e].subs.push({ id: C.uid(), name: '', score: 0, levels: [] }); T.dirty('eval'); T.renderStep(); };
  App.ACT.s7subDel = function (el) { ev().perf[+el.dataset.i].elements[+el.dataset.e].subs.splice(+el.dataset.s, 1); T.dirty('eval'); T.renderStep(); };

  /* ================= 8. 정의적 능력·공통 ================= */
  T.s8 = function () {
    var a = X.plan.affective = X.plan.affective || { rows: [] }, rows = a.rows = a.rows || [];
    var h = '<div class="sec" data-anchor="aff"><h2>7. 정의적 능력 평가</h2><div class="memo">➤ 영역 특성상 성취기준에 \'가치·태도\'가 드러나지 않아도 교육과정 취지를 살려 반영합니다.<br>➤ 정의적 능력 평가 요소는 2개 이상 작성합니다(필수).</div>' +
      rows.map(function (r, i) {
        var b = 'affective:rows.' + i + '.';
        return '<div class="card"><div class="hd"><b>요소 ' + (i + 1) + '</b><input type="text" style="max-width:360px" placeholder="정의적 능력 평가 요소" data-b="' + b + 'elem" value="' + esc(r.elem || '') + '"><span style="flex:1"></span><button class="sm" data-act="s8del" data-i="' + i + '">빼기</button></div>' +
          '<div class="note">관련 성취기준</div>' + T.stdChips(r.stds, 's8std', 'data-i="' + i + '"') + '<div class="note" style="margin-top:6px">평가 방법</div><textarea data-b="' + b + 'method">' + esc(r.method || '') + '</textarea></div>';
      }).join('') + '<button class="sm" data-act="s8add">+ 요소 추가</button><div data-w="aff"></div></div>';
    var block = function (t, L) { return '<div class="sec"><h2>' + t + ' <span class="tag">학교 공통 · 관리자 문구</span></h2>' + (L || []).map(function (l) { return '<div style="margin:2px 0;padding-left:' + (/^\d+\./.test(l) ? '1.2em' : /^[가-힣]\)/.test(l) ? '2.2em' : '0') + '">' + esc(l) + '</div>'; }).join('') + '</div>'; };
    return h + block('8. 수행평가 미응시자(결시자) 및 학적변동자 성적처리', S.term.c8) + block('9. 평가 유의사항', S.term.c9) + block('10. 평가 결과 분석 및 활용', S.term.c10);
  };
  App.ACT.s8add = function () { X.plan.affective.rows.push({ elem: '', stds: [], method: '' }); T.dirty('affective'); T.renderStep(); };
  App.ACT.s8del = function (el) { X.plan.affective.rows.splice(+el.dataset.i, 1); T.dirty('affective'); T.renderStep(); };
  App.ACT.s8std = function (el) { var r = X.plan.affective.rows[+el.dataset.i]; T.pickStd('관련 성취기준', r.stds).then(function (v) { if (v) { r.stds = v; T.dirty('affective'); T.renderStep(); } }); };

  /* ================= 9. 검토·제출·출력 ================= */
  T.s9 = function () {
    var M = T.validate(), c = C.count(M), st = S.status[X.subj.id] || {};
    var h = '<div class="sec"><h2>검토 · 제출</h2><div class="sum"><span class="k ' + (c.p ? 'bad' : 'ok') + '">필수 ' + c.p + '건</span><span class="k ' + (c.r ? 'mid' : 'ok') + '">기준 미충족 ' + c.r + '건</span><span class="k ' + (c.y ? 'mid' : 'ok') + '">형식 주의 ' + c.y + '건</span><span class="k">상태: ' + esc(st.state || '작성 중') + '</span></div>' +
      '<div class="note">필수는 해결해야 제출할 수 있습니다. 기준 미충족·형식 주의는 확인 후 그대로 제출할 수 있습니다. 문장을 누르면 그 칸으로 이동합니다.</div>';
    [1, 2, 3, 4, 5, 6, 7, 8, 0].forEach(function (n) {
      var L = M.filter(function (m) { return m.step === n; }); if (!L.length) return;
      h += '<h3>' + (n === 0 ? '0. ' : n + '. ') + STEPS[n].t + ' ' + App.wbadge(C.count(L)) + '</h3>' + L.map(function (m) { return '<div class="msg ' + m.tier + '" data-act="jump" data-loc="' + esc(m.loc) + '" data-s="' + m.step + '">' + tierName(m.tier) + ' · ' + esc(m.msg) + '</div>'; }).join('');
    });
    if (!M.length) h += '<div class="msg i">확인할 것이 없습니다.</div>';
 if (!X.readonly) h += '<div class="row" style="margin-top:12px"><button class="pri" data-act="tSubmit" ' + (c.p ? 'disabled' : '') + '>' + (st.state === '제출' ? '다시 제출' : '제출') + '</button>' + (c.p ? '<span class="note">필수 ' + c.p + '건을 먼저 해결하세요.</span>' : '') + '</div>';
    h += '</div><div class="sec"><h2>계획서 출력</h2><div class="row"><button data-act="tHwpx">HWPX 받기</button><button data-act="tPrev">인쇄 미리보기 (PDF 저장)</button></div><div class="note" style="margin-top:6px">PDF는 HWPX를 한글에서 [PDF로 저장]하면 가장 정확합니다. 한글이 없는 기기에서는 인쇄 미리보기에서 \'PDF로 저장\'을 고르세요.</div></div>';
    return h;
  };
  App.ACT.tSubmit = function () {
    T.save().then(function () {
      var M = T.validate(), c = C.count(M);
      var list = M.filter(function (m) { return m.tier !== 'p'; });
      App.confirm((list.length ? '확인하지 않은 경고 ' + list.length + '건이 있습니다:\n' + list.slice(0, 12).map(function (m) { return '· ' + tierName(m.tier) + ' — ' + m.msg; }).join('\n') + (list.length > 12 ? '\n…' : '') + '\n\n그래도 제출할까요?' : '제출할까요? 제출 뒤에도 고칠 수 있으며, 고치면 \'제출 후 수정됨\'으로 바뀝니다.'), '제출', '제출').then(function (ok) {
        if (!ok) return;
        App.call('submit', { tk: S.tk, sid: X.subj.id, token: X.token, warn: c, msgs: M.map(function (m) { return { t: m.tier, s: m.step, m: m.msg }; }), by: X.me }).then(function (r) {
          if (!r.ok) return; S.status[X.subj.id] = Object.assign(S.status[X.subj.id] || {}, { state: '제출', warn: c, fixReq: null }); X.status.fixReq = null; App.toast('제출했습니다'); T.render(); X.step = 9; T.renderStep();
        });
      });
    });
  };
  // 출력 오류: 내용을 보여 주고 서버 이력에 남긴다
  T.outError = function (what, e) {
    if (e && e.offline) return App.alert(esc(App.OFFLINE_MSG).replace(/\n/g, '<br>'), '인터넷 연결 끊김');
    App.report(what, e);
    App.alert(esc(what) + ' 중 오류가 났습니다.<br><span class="note">' + esc(e && e.message || e) + '</span><br><br>이 내용은 관리자 이력에 자동으로 기록되었습니다. 작성한 내용은 그대로 저장되어 있습니다.<br>페이지를 새로고침(F5)한 뒤 다시 시도해 보세요.');
  };
  App.ACT.tHwpx = function () {
    var done = App.busy('HWPX를 만드는 중…');
    App.Out.planBytes([{ subj: X.subj, plan: X.plan, std: X.std }]).then(function (b) { done(); App.download(b, S.term.year + '-' + S.term.sem + '_' + X.subj.grade + '학년_' + X.subj.name + '_평가계획서.hwpx'); })
      .catch(function (e) { done(); T.outError('HWPX 만들기', e); });
  };
  App.ACT.tPrev = function () {
    var done = App.busy('미리보기를 만드는 중…');
    App.Out.planBytes([{ subj: X.subj, plan: X.plan, std: X.std }]).then(function (b) { return root.HwpxPreview.render(root.JSZip, b, { title: X.subj.name }); })
      .then(function (html) { done(); App.preview(html, X.subj.name + ' 인쇄 미리보기'); }).catch(function (e) { done(); T.outError('인쇄 미리보기', e); });
  };
  // 서버에 아직 안 올라간 내용이 있을 때만 브라우저 기본 경고(문구·버튼은 브라우저가 정함)
  window.addEventListener('beforeunload', function (e) { if (X && !X.readonly && (Object.keys(X.dirty).length || syncing)) { T.stash(); e.preventDefault(); e.returnValue = ''; } });
})(window);
