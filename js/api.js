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
  Api.call = function (action, data) {
    var req = Object.assign({ action: action }, data || {});
    if (Api.mode === 'local') {
      LC = LC || localCore();
      return new Promise(function (res) { setTimeout(function () { res(LC.handle(JSON.parse(JSON.stringify(req)))); }, 30); });
    }
    return fetch(URL, { method: 'POST', body: JSON.stringify(req) }) // text/plain → 사전 요청 없이 Apps Script 호출
      .then(function (r) { if (!r.ok) throw new Error('서버 응답 ' + r.status); return r.json(); })
      .catch(function (e) { return { ok: false, error: '서버에 연결하지 못했습니다: ' + e.message, code: 'NET' }; });
  };
  Api.resetLocal = function () {
    var del = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('epc:') === 0) del.push(k); }
    del.forEach(function (k) { localStorage.removeItem(k); }); LC = null;
  };
  root.Api = Api;
})(typeof self !== 'undefined' ? self : this);
