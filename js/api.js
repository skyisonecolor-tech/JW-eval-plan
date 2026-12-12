/*
 * api.js — 서버 호출. config.js 의 API_URL 이 있으면 Apps Script, 없으면 이 브라우저 안 '체험 모드'(localStorage).
 */
(function (root) {
  'use strict';
  var cfg = root.APP_CONFIG || {};
  var URL = String(cfg.API_URL || '').trim();
  var Api = { mode: URL ? 'server' : 'local' };

  /* ---------- 체험 모드: localStorage 저장소 ---------- */
  function localCore() {
    var P = 'epc:';
    var LS = root.localStorage;
    var store = {
      get: function (k) { var s = LS.getItem(P + 'kv:' + k); return s ? JSON.parse(s) : null; },
      put: function (k, v, by) { var cur = store.get(k), rec = { v: v, ver: (cur ? cur.ver : 0) + 1, upd: Date.now(), by: by || '' }; LS.setItem(P + 'kv:' + k, JSON.stringify(rec)); return rec; },
      del: function (k) { LS.removeItem(P + 'kv:' + k); },
      keys: function (prefix) { var out = []; for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k.indexOf(P + 'kv:' + prefix) === 0) out.push(k.slice((P + 'kv:').length)); } return out.sort(); },
      log: function (e) { var a = JSON.parse(LS.getItem(P + 'log') || '[]'); a.push(e); if (a.length > 1500) a = a.slice(-1500); LS.setItem(P + 'log', JSON.stringify(a)); },
      readLog: function (n) { return JSON.parse(LS.getItem(P + 'log') || '[]').slice(-n).reverse(); }
    };
    var tok = JSON.parse(LS.getItem(P + 'tokens') || '{}');
    var env = {
      now: function () { return Date.now(); },
      rand: function () { return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2, 6); },
      tokens: {
        get: function (t) { var x = tok[t]; return x && x.exp > Date.now() ? x.o : null; },
        put: function (t, o, ttl) { tok[t] = { o: o, exp: Date.now() + ttl * 1000 }; LS.setItem(P + 'tokens', JSON.stringify(tok)); },
        del: function (t) { delete tok[t]; LS.setItem(P + 'tokens', JSON.stringify(tok)); }
      },
      adminPw: function () { return '0000'; } // 체험 모드 전용 비밀번호. 실제 관리자 비밀번호는 Apps Script 스크립트 속성에만 둔다
    };
    return root.ServerCore.create(store, env);
  }
  var LC = null;
  var NO_RETRY = { setup: 1, snapSave: 1, aSnapBulk: 1, snapRestore: 1, reset: 1, aReset: 1, aRestore: 1, changePw: 1, aChangePw: 1 };
  var ACT_NAME = { boot: '처음 불러오기', load: '계획서 불러오기', save: '자동 저장', submit: '제출', auth: '로그인', setup: '비밀번호 설정', adminLogin: '관리자 로그인',
    aGet: '관리자 자료 읽기', aPut: '관리자 설정 저장', aAll: '모든 계획서 불러오기', getData: '자료 불러오기', snapList: '저장 기록 목록', snapSave: '저장 기록 남기기', snapRestore: '되돌리기', saveMany: '서버 저장', aSnapAll: '저장 기록 현황', aSnapBulk: '일괄 저장' };
  Api.call = function (action, data) {
    var req = Object.assign({ action: action }, data || {});
    if (Api.mode === 'local') {
      LC = LC || localCore();
      return new Promise(function (res) { setTimeout(function () { res(LC.handle(JSON.parse(JSON.stringify(req)))); }, 30); });
    }
    // 연결이 잠깐 끊긴 경우 두 번까지 다시 보낸다(되풀이하면 안 되는 요청은 제외)
    var tries = NO_RETRY[action] ? 1 : 3, body = JSON.stringify(req);
    function attempt(n) {
      return fetch(URL, { method: 'POST', body: body, redirect: 'follow' }) // text/plain → 사전 요청 없이 Apps Script 호출
        .then(function (r) { if (!r.ok) throw new Error('서버 응답 ' + r.status); return r.text(); })
        .then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('서버가 JSON 이 아닌 응답을 보냄'); } })
        .catch(function (e) {
          if (n < tries) return new Promise(function (res) { setTimeout(res, 700 * n * n); }).then(function () { return attempt(n + 1); });
          return { ok: false, code: 'NET', error: '서버에 연결하지 못했습니다(' + (ACT_NAME[action] || action) + ').\n' +
            '· 인터넷 연결을 확인하고 잠시 뒤 다시 해 보세요.\n· 계속되면 Apps Script 편집기 왼쪽 [실행] 메뉴에서 이 시각의 doPost 오류를 확인하세요.\n(' + e.message + ')' };
        });
    }
    return attempt(1);
  };
  // 창을 닫는 순간 보내기: 응답을 기다리지 않는다(브라우저가 창을 닫은 뒤에도 전송을 마무리)
  Api.beacon = function (action, data) {
    var body = JSON.stringify(Object.assign({ action: action }, data || {}));
    if (Api.mode === 'local') { LC = LC || localCore(); try { LC.handle(JSON.parse(body)); } catch (e) {} return true; }
    if (body.length > 60000) return false; // keepalive 전송은 64KB 까지
    try { fetch(URL, { method: 'POST', body: body, keepalive: true, mode: 'no-cors' }); return true; } catch (e) { return false; }
  };
  Api.resetLocal = function () {
    var del = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('epc:') === 0) del.push(k); }
    del.forEach(function (k) { localStorage.removeItem(k); }); LC = null;
  };
  root.Api = Api;
})(typeof self !== 'undefined' ? self : this);
