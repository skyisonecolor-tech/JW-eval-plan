/*
 * server-core.js — 저장소 규칙(권한·버전·휴지통·이력). Apps Script(Code.gs)와 브라우저 체험 모드가 함께 쓴다.
 *   var core = ServerCore.create(store, env);  core.handle(req) → 응답 객체
 *   store: get(k)→{v,ver,upd,by}|null · put(k,v,by)→rec · del(k) · keys(prefix)→[k] · log(entry) · readLog(n)
 *   env: now()→ms · rand()→문자열 · tokens{get,put,del} · adminPw()→설정된 관리자 비밀번호(초기값)
 */
var ServerCore = (function () {
  'use strict';
  /* ---- SHA-256 (UTF-8) ---- */
  function sha256(str) {
    var utf8 = unescape(encodeURIComponent(str)), i, j;
    var K = [], H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var primes = [], n = 2;
    while (primes.length < 64) { var p = true; for (j = 2; j * j <= n; j++) if (n % j === 0) { p = false; break; } if (p) primes.push(n); n++; }
    primes.forEach(function (q, k) { K[k] = (Math.pow(q, 1 / 3) % 1) * 4294967296 | 0; });
    var bytes = []; for (i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));
    var l = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (l >>> (i * 8)) & 255);
    for (i = 0; i < bytes.length; i += 64) {
      var w = [], a = H.slice();
      for (j = 0; j < 64; j++) {
        if (j < 16) w[j] = (bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3];
        else {
          var s0 = ((w[j - 15] >>> 7) | (w[j - 15] << 25)) ^ ((w[j - 15] >>> 18) | (w[j - 15] << 14)) ^ (w[j - 15] >>> 3);
          var s1 = ((w[j - 2] >>> 17) | (w[j - 2] << 15)) ^ ((w[j - 2] >>> 19) | (w[j - 2] << 13)) ^ (w[j - 2] >>> 10);
          w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
        }
        var S1 = ((a[4] >>> 6) | (a[4] << 26)) ^ ((a[4] >>> 11) | (a[4] << 21)) ^ ((a[4] >>> 25) | (a[4] << 7));
        var ch = (a[4] & a[5]) ^ (~a[4] & a[6]);
        var t1 = (a[7] + S1 + ch + K[j] + w[j]) | 0;
        var S0 = ((a[0] >>> 2) | (a[0] << 30)) ^ ((a[0] >>> 13) | (a[0] << 19)) ^ ((a[0] >>> 22) | (a[0] << 10));
        var mj = (a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]);
        var t2 = (S0 + mj) | 0;
        a = [(t1 + t2) | 0, a[0], a[1], a[2], (a[3] + t1) | 0, a[4], a[5], a[6]];
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + a[j]) | 0;
    }
    return H.map(function (h) { return ('00000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }

  var SECS = ['head', 'std0', 'weeks', 'purpose', 'levels', 'eval', 'grading', 'affective'];
  var ADMIN_KEYS = /^(active|term:\d{4}-[12]|subjects:\d{4}-[12]|curOverride|shared:.+|pyeonje|roster)$/;

  function create(store, env) {
    function err(msg, code) { return { ok: false, error: msg, code: code || 'ERR' }; }
    function ok(o) { o = o || {}; o.ok = true; return o; }
    function val(k, d) { var r = store.get(k); return r ? r.v : d; }
    function hashPw(pw, salt) { return sha256(salt + '|' + pw); }
    function tk(req) { return String(req.tk || ''); }
    function newToken(obj) { var t = env.rand() + env.rand(); env.tokens.put(t, obj, 6 * 3600); return t; }
    function who(req) { return String(req.by || '').slice(0, 40); }
    function log(actor, action, req, note) { store.log({ t: env.now(), actor: actor, action: action, tk: tk(req), sid: req.sid || '', sec: req.sec || '', note: note || '' }); }
    function adminOk(req) { var t = env.tokens.get(String(req.token || '')); return t && t.admin; }
    function teacherOk(req) { var t = env.tokens.get(String(req.token || '')); return t && t.sid === req.sid && t.tk === tk(req) ? t : null; }
    function checkAdminPw(pw) {
      var rec = val('adminpw', null);
      if (rec) return hashPw(pw, rec.salt) === rec.hash;
      var init = env.adminPw();
      if (init == null || String(init) === '') return false; // 관리자 비밀번호가 설정되지 않음
      return String(pw) === String(init);
    }
    function statusKey(t, sid) { return 'st:' + t + ':' + sid; }
    function trash(req, sid, secs, reason, actor) {
      var t = tk(req), data = {};
      secs.forEach(function (s) { var r = store.get('plan:' + t + ':' + sid + ':' + s); if (r) { data[s] = r.v; store.del('plan:' + t + ':' + sid + ':' + s); } });
      if (!Object.keys(data).length) return null;
      var id = 'trash:' + env.now() + ':' + env.rand().slice(0, 6);
      store.put(id, { at: env.now(), tk: t, sid: sid, data: data, reason: reason, by: actor }, actor);
      return id;
    }

    /* ---------- 저장 기록(과목별 세이브 파일) ---------- */
    var SNAP_KEEP = { user: 20, auto: 10 };          // 과목마다 보관 개수 (잠근 기록은 개수에서 빼고 지우지 않음)
    var SNAP_USER = { manual: 1, admin: 1, submit: 1 }; // 나머지(daily, before-restore)는 자동 기록
    function idxKey(t, sid) { return 'snapidx:' + t + ':' + sid; }
    function snapKey(t, sid, id) { return 'snap:' + t + ':' + sid + ':' + id; }
    function kst(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 10); }
    function readPlan(t, sid) { var d = {}; SECS.forEach(function (s) { var r = store.get('plan:' + t + ':' + sid + ':' + s); if (r) d[s] = r.v; }); return d; }
    function makeSnap(t, sid, kind, memo, actor) {
      var data = readPlan(t, sid); if (!Object.keys(data).length) return null;
      var st = val(statusKey(t, sid), null) || {}, now = env.now(), id = now + '-' + env.rand().slice(0, 5);
      store.put(snapKey(t, sid, id), { data: data, status: { state: st.state || '작성 중', warn: st.warn || null, teachers: st.teachers || [] } }, actor);
      var idx = val(idxKey(t, sid), []);
      idx.unshift({ id: id, at: now, by: actor, kind: kind, memo: String(memo || '').slice(0, 120), state: st.state || '작성 중', warn: st.warn || null, teachers: st.teachers || [], size: JSON.stringify(data).length, locked: false });
      var cnt = { user: 0, auto: 0 }, keep = [];
      idx.forEach(function (e) {
        if (e.locked) return keep.push(e);
        var g = SNAP_USER[e.kind] ? 'user' : 'auto';
        if (++cnt[g] > SNAP_KEEP[g]) store.del(snapKey(t, sid, e.id)); else keep.push(e);
      });
      store.put(idxKey(t, sid), keep, actor);
      return keep[0];
    }
    function restoreSnap(t, sid, id, actor) {
      var r = store.get(snapKey(t, sid, id)); if (!r) return err('저장 기록을 찾지 못했습니다.');
      makeSnap(t, sid, 'before-restore', '되돌리기 직전 상태', actor);
      SECS.forEach(function (s) { var k = 'plan:' + t + ':' + sid + ':' + s; if (r.v.data[s] != null) store.put(k, r.v.data[s], actor); else if (store.get(k)) store.del(k); });
      var st = val(statusKey(t, sid), null) || {};
      st.state = /제출/.test(st.state || '') ? '제출 후 수정됨' : '작성 중';
      st.warn = r.v.status.warn; st.teachers = r.v.status.teachers; st.updated = env.now(); st.by = actor;
      store.put(statusKey(t, sid), st, actor);
      return ok({ state: st.state });
    }
    var A = {};
    /* ---------- 공개 ---------- */
    A.boot = function (req) {
      var active = val('active', null), t = req.tk || (active ? active.year + '-' + active.sem : '');
      var subs = t ? val('subjects:' + t, []) : [], st = {};
      subs.forEach(function (s) {
        var r = val(statusKey(t, s.id), null), a = val('auth:' + t + ':' + s.id, null);
        st[s.id] = { state: r ? r.state : '미작성', warn: r ? r.warn : null, teachers: r ? r.teachers : [], updated: r ? r.updated : 0, hasPw: !!a, fixReq: r ? r.fixReq : null };
      });
      var terms = store.keys('term:').map(function (k) { return k.slice(5); }).sort();
      return ok({ active: active, tk: t, term: t ? val('term:' + t, null) : null, subjects: subs, status: st, terms: terms,
        curOverride: store.keys('curOverride').indexOf('curOverride') >= 0 ? 1 : 0, shared: store.keys('shared:').map(function (k) { return k.slice(7); }), roster: val('roster', []) });
    };
    // 화면에서 난 오류를 이력(LOG)에 남긴다 — 원인 찾기용(내용은 1,500자까지)
    A.clientError = function (req) {
      var msg = String(req.msg || '').slice(0, 1500);
      if (!msg) return ok();
      log(String(req.by || '화면').slice(0, 30), 'client-error', req, msg);
      return ok();
    };
    A.getData = function (req) {
      var k = String(req.key || '');
      if (!/^(curOverride|shared:.+|pyeonje)$/.test(k)) return err('읽을 수 없는 자료입니다.');
      var r = store.get(k); return ok({ v: r ? r.v : null, ver: r ? r.ver : 0 });
    };
    A.auth = function (req) {
      var a = val('auth:' + tk(req) + ':' + req.sid, null);
      if (!a) return ok({ needSetup: true });
      if (hashPw(String(req.pw || ''), a.salt) !== a.hash) { log(who(req), 'auth-fail', req); return err('비밀번호가 맞지 않습니다.', 'PW'); }
      return ok({ token: newToken({ sid: req.sid, tk: tk(req) }) });
    };
    A.setup = function (req) {
      var k = 'auth:' + tk(req) + ':' + req.sid;
      if (store.get(k)) return err('이미 비밀번호가 설정된 과목입니다.', 'EXISTS');
      if (String(req.pw || '').length < 4) return err('비밀번호는 4자 이상으로 정하세요.');
      var salt = env.rand(); store.put(k, { salt: salt, hash: hashPw(String(req.pw), salt) }, who(req));
      var st = val(statusKey(tk(req), req.sid), null) || { state: '작성 중' };
      st.state = st.state === '미작성' ? '작성 중' : st.state; st.teachers = [who(req)]; st.updated = env.now();
      store.put(statusKey(tk(req), req.sid), st, who(req));
      log(who(req), 'setup', req);
      return ok({ token: newToken({ sid: req.sid, tk: tk(req) }) });
    };
    /* ---------- 교사 ---------- */
    A.load = function (req) {
      if (!teacherOk(req) && !adminOk(req)) return err('로그인이 필요합니다.', 'AUTH');
      var out = {};
      SECS.forEach(function (s) { var r = store.get('plan:' + tk(req) + ':' + req.sid + ':' + s); if (r) out[s] = r; });
      return ok({ sections: out, status: val(statusKey(tk(req), req.sid), null) });
    };
    A.save = function (req) {
      if (!teacherOk(req)) return err('로그인이 필요합니다.', 'AUTH');
      if (SECS.indexOf(req.sec) < 0) return err('알 수 없는 항목입니다.');
      var k = 'plan:' + tk(req) + ':' + req.sid + ':' + req.sec, cur = store.get(k);
      if (cur && !req.force && +req.baseVer !== +cur.ver) return ok({ conflict: true, server: cur });
      var st = val(statusKey(tk(req), req.sid), null) || { state: '작성 중' }, today = kst(env.now());
      if (st.dailySnap !== today) { makeSnap(tk(req), req.sid, 'daily', '그날 처음 고치기 전 상태', '자동'); st = val(statusKey(tk(req), req.sid), null) || st; st.dailySnap = today; }
      var r = store.put(k, req.v, who(req));
      if (st.state === '제출') st.state = '제출 후 수정됨';
      if (st.state === '미작성') st.state = '작성 중';
      if (req.warn) { st.warn = req.warn; st.msgs = req.msgs || []; }
      if (req.teachers) st.teachers = req.teachers;
      st.updated = env.now(); st.by = who(req);
      store.put(statusKey(tk(req), req.sid), st, who(req));
      return ok({ ver: r.ver, state: st.state });
    };
    // 여러 항목을 한 번에 저장(교사 화면은 이 컴퓨터에 먼저 저장해 두었다가 모아서 보낸다)
    A.saveMany = function (req) {
      if (!teacherOk(req)) return err('로그인이 필요합니다.', 'AUTH');
      var t = tk(req), secs = req.secs || {}, names = Object.keys(secs).filter(function (s) { return SECS.indexOf(s) >= 0; });
      if (!names.length) return err('저장할 항목이 없습니다.');
      var st = val(statusKey(t, req.sid), null) || { state: '작성 중' }, today = kst(env.now());
      if (st.dailySnap !== today) { makeSnap(t, req.sid, 'daily', '그날 처음 고치기 전 상태', '자동'); st.dailySnap = today; }
      var vers = {}, conflicts = {}, saved = 0;
      names.forEach(function (s) {
        var k = 'plan:' + t + ':' + req.sid + ':' + s, cur = store.get(k), x = secs[s] || {};
        if (cur && !x.force && +x.baseVer !== +cur.ver) {
          if (JSON.stringify(cur.v) === JSON.stringify(x.v)) { vers[s] = cur.ver; return; } // 이미 같은 내용(닫을 때 보낸 것 등)
          conflicts[s] = cur; return;
        }
        vers[s] = store.put(k, x.v, who(req)).ver; saved++;
      });
      if (saved) {
        if (st.state === '제출') st.state = '제출 후 수정됨';
        if (!st.state || st.state === '미작성') st.state = '작성 중';
      }
      if (req.warn) { st.warn = req.warn; st.msgs = req.msgs || []; }
      if (req.teachers) st.teachers = req.teachers;
      st.updated = env.now(); st.by = who(req);
      store.put(statusKey(t, req.sid), st, who(req));
      return ok({ vers: vers, conflicts: conflicts, state: st.state });
    };
    A.submit = function (req) {
      if (!teacherOk(req)) return err('로그인이 필요합니다.', 'AUTH');
      var st = val(statusKey(tk(req), req.sid), null) || {};
      if (req.warn && req.warn.p > 0) return err('필수 항목 ' + req.warn.p + '건을 먼저 해결해야 제출할 수 있습니다.', 'BLOCK');
      st.state = '제출'; st.warn = req.warn; st.msgs = req.msgs || []; st.submitted = env.now(); st.updated = env.now(); st.by = who(req); st.fixReq = null;
      store.put(statusKey(tk(req), req.sid), st, who(req));
      makeSnap(tk(req), req.sid, 'submit', '제출한 상태', who(req));
      log(who(req), 'submit', req);
      return ok({ state: st.state });
    };
    A.changePw = function (req) {
      if (!teacherOk(req)) return err('로그인이 필요합니다.', 'AUTH');
      var k = 'auth:' + tk(req) + ':' + req.sid, a = val(k, null);
      if (a && hashPw(String(req.oldPw || ''), a.salt) !== a.hash) return err('지금 비밀번호가 맞지 않습니다.', 'PW');
      if (String(req.newPw || '').length < 4) return err('비밀번호는 4자 이상으로 정하세요.');
      var salt = env.rand(); store.put(k, { salt: salt, hash: hashPw(String(req.newPw), salt) }, who(req));
      log(who(req), 'change-pw', req); return ok();
    };
    A.reset = function (req) {
      var t = teacherOk(req); if (!t) return err('로그인이 필요합니다.', 'AUTH');
      if (req.scope === 'sec') {
        if (SECS.indexOf(req.sec) < 0) return err('알 수 없는 항목입니다.');
        var id = trash(req, req.sid, [req.sec], '교사 항목 초기화', who(req));
        log(who(req), 'reset-sec', req, id || ''); return ok({ trash: id });
      }
      var a = val('auth:' + tk(req) + ':' + req.sid, null);
      if (a && hashPw(String(req.pw || ''), a.salt) !== a.hash) return err('비밀번호가 맞지 않습니다.', 'PW');
      if (String(req.confirm || '').replace(/\s/g, '') !== String(req.expect || '').replace(/\s/g, '')) return err('확인 문구가 다릅니다.');
      var id2 = trash(req, req.sid, SECS, '교사 전체 초기화', who(req));
      store.del('auth:' + tk(req) + ':' + req.sid); store.del(statusKey(tk(req), req.sid));
      env.tokens.del(String(req.token)); log(who(req), 'reset-all', req, id2 || '');
      return ok({ trash: id2 });
    };

    /* ---------- 저장 기록 ---------- */
    function snapAuth(req) { return teacherOk(req) ? 'teacher' : (adminOk(req) ? 'admin' : null); }
    A.snapList = function (req) {
      if (!snapAuth(req)) return err('로그인이 필요합니다.', 'AUTH');
      return ok({ items: val(idxKey(tk(req), req.sid), []) });
    };
    A.snapGet = function (req) {
      if (!snapAuth(req)) return err('로그인이 필요합니다.', 'AUTH');
      var r = store.get(snapKey(tk(req), req.sid, String(req.id || ''))); if (!r) return err('저장 기록을 찾지 못했습니다.');
      return ok({ v: r.v });
    };
    A.snapSave = function (req) {
      var a = snapAuth(req); if (!a) return err('로그인이 필요합니다.', 'AUTH');
      var e = makeSnap(tk(req), req.sid, a === 'admin' ? 'admin' : 'manual', req.memo, a === 'admin' ? '관리자' : who(req));
      if (!e) return err('아직 작성한 내용이 없어 저장할 것이 없습니다.');
      log(a === 'admin' ? '관리자' : who(req), 'snap-save', req, e.id); return ok({ item: e });
    };
    A.snapRestore = function (req) {
      var a = snapAuth(req); if (!a) return err('로그인이 필요합니다.', 'AUTH');
      var actor = a === 'admin' ? '관리자' : who(req), r = restoreSnap(tk(req), req.sid, String(req.id || ''), actor);
      if (r.ok) log(actor, 'snap-restore', req, req.id); return r;
    };
    A.snapDel = function (req) {
      var a = snapAuth(req); if (!a) return err('로그인이 필요합니다.', 'AUTH');
      var t = tk(req), idx = val(idxKey(t, req.sid), []), e = idx.filter(function (x) { return x.id === req.id; })[0];
      if (!e) return err('저장 기록을 찾지 못했습니다.');
      if (a === 'teacher' && (e.locked || e.kind !== 'manual')) return err('직접 남긴 저장 기록만 지울 수 있습니다(잠긴 기록·자동 기록은 관리자만).');
      store.del(snapKey(t, req.sid, e.id)); store.put(idxKey(t, req.sid), idx.filter(function (x) { return x !== e; }), a === 'admin' ? '관리자' : who(req));
      log(a === 'admin' ? '관리자' : who(req), 'snap-del', req, e.id); return ok();
    };
    A.aSnapLock = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var t = tk(req), idx = val(idxKey(t, req.sid), []), e = idx.filter(function (x) { return x.id === req.id; })[0];
      if (!e) return err('저장 기록을 찾지 못했습니다.');
      e.locked = !!req.locked; store.put(idxKey(t, req.sid), idx, '관리자'); return ok();
    };
    A.aSnapAll = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var t = tk(req), out = {};
      val('subjects:' + t, []).forEach(function (s) { out[s.id] = val(idxKey(t, s.id), []); });
      return ok({ idx: out });
    };
    A.aSnapBulk = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var t = tk(req), n = 0;
      val('subjects:' + t, []).forEach(function (s) { if (makeSnap(t, s.id, 'admin', req.memo || '관리자 일괄 저장', '관리자')) n++; });
      log('관리자', 'snap-bulk', req, n + '과목'); return ok({ count: n });
    };
    /* ---------- 관리자 ---------- */
    A.adminLogin = function (req) {
      if (!checkAdminPw(String(req.pw || ''))) { log('?', 'admin-fail', req); return err('관리자 비밀번호가 맞지 않습니다.', 'PW'); }
      log('관리자', 'admin-login', req); return ok({ token: newToken({ admin: true }) });
    };
    A.aChangePw = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      if (!checkAdminPw(String(req.oldPw || ''))) return err('지금 비밀번호가 맞지 않습니다.', 'PW');
      if (String(req.newPw || '').length < 5) return err('5자 이상으로 정하세요.');
      var salt = env.rand(); store.put('adminpw', { salt: salt, hash: hashPw(String(req.newPw), salt) }, '관리자'); log('관리자', 'admin-pw', req); return ok();
    };
    A.aGet = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      if (!ADMIN_KEYS.test(String(req.key))) return err('읽을 수 없는 키입니다.');
      var r = store.get(String(req.key)); return ok({ v: r ? r.v : null, ver: r ? r.ver : 0 });
    };
    A.aPut = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var k = String(req.key);
      if (!ADMIN_KEYS.test(k)) return err('저장할 수 없는 키입니다.');
      if (req.v === null) { store.del(k); log('관리자', 'delete', req, k); return ok(); }
      var r = store.put(k, req.v, '관리자'); log('관리자', 'put', req, k); return ok({ ver: r.ver });
    };
    A.aAll = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var t = tk(req), out = {};
      val('subjects:' + t, []).forEach(function (s) {
        var secs = {};
        SECS.forEach(function (x) { var r = store.get('plan:' + t + ':' + s.id + ':' + x); if (r) secs[x] = r.v; });
        out[s.id] = { sections: secs, status: val(statusKey(t, s.id), null) };
      });
      return ok({ plans: out });
    };
    A.aReset = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var t = tk(req), sid = req.sid, id = null;
      if (req.mode === 'pw' || req.mode === 'all') store.del('auth:' + t + ':' + sid);
      if (req.mode === 'content' || req.mode === 'all') id = trash(req, sid, SECS, req.mode === 'all' ? '관리자 전체 초기화' : '관리자 내용 초기화', '관리자');
      if (req.mode === 'all') store.del(statusKey(t, sid));
      else if (req.mode === 'content') { var st = val(statusKey(t, sid), null); if (st) { st.state = '작성 중'; st.warn = null; st.msgs = []; store.put(statusKey(t, sid), st, '관리자'); } }
      log('관리자', 'reset-' + req.mode, req, id || ''); return ok({ trash: id });
    };
    A.aFix = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var k = statusKey(tk(req), req.sid), st = val(k, null) || { state: '작성 중' };
      st.fixReq = { msg: String(req.msg || ''), items: req.items || [], at: env.now() };
      store.put(k, st, '관리자'); log('관리자', 'fix-request', req, String(req.msg || '').slice(0, 60)); return ok();
    };
    A.aTrash = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var lim = env.now() - 30 * 86400000, list = [];
      store.keys('trash:').forEach(function (k) {
        var r = store.get(k); if (!r) return;
        if (r.v.at < lim) { store.del(k); return; }
        list.push({ id: k, at: r.v.at, tk: r.v.tk, sid: r.v.sid, secs: Object.keys(r.v.data), reason: r.v.reason, by: r.v.by });
      });
      list.sort(function (a, b) { return b.at - a.at; });
      return ok({ items: list });
    };
    A.aRestore = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      var r = store.get(String(req.id)); if (!r) return err('휴지통에 없는 항목입니다.');
      Object.keys(r.v.data).forEach(function (s) { store.put('plan:' + r.v.tk + ':' + r.v.sid + ':' + s, r.v.data[s], '관리자(복원)'); });
      store.del(String(req.id)); log('관리자', 'restore', { tk: r.v.tk, sid: r.v.sid }, String(req.id)); return ok();
    };
    A.aLog = function (req) {
      if (!adminOk(req)) return err('관리자 로그인이 필요합니다.', 'AUTH');
      return ok({ items: store.readLog(+req.limit || 300) });
    };
    function handle(req) {
      try {
        var f = A[req && req.action];
        if (!f) return err('알 수 없는 요청입니다: ' + (req && req.action));
        return f(req);
      } catch (e) { return err('서버 오류: ' + (e && e.message || e)); }
    }
    return { handle: handle };
  }
  return { create: create, sha256: sha256, SECS: SECS };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ServerCore;
