/* Keeps this device in step with the clinic record.
   Entries are applied on screen at once, queued on the device, and sent to Google in the background. */
var Store = (function () {
  'use strict';
  var cfg = window.CLINIC_CONFIG || {}, KINDS = ['patient', 'visit', 'drug'];
  var S = { user: null, token: '', rev: 0, base: blank(), view: blank(), queue: [], failed: [], online: true, lastSync: 0, syncing: false, expired: false, practice: !cfg.apiUrl };
  var listeners = [], timer, tries = 0, practiceBackend = null;

  function blank() { return { patient: new Map(), visit: new Map(), drug: new Map() }; }
  function emit(why) { listeners.forEach(function (f) { f(why); }); }

  /* small key-value store on the device; falls back to memory if the browser refuses */
  var mem = {}, dbp = null;
  function idb() { return dbp || (dbp = new Promise(function (res) { try { var r = indexedDB.open('ivc-clinic', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); } })); }
  function kvGet(k) { if (S.practice) return Promise.resolve(mem[k]); return idb().then(function (d) { return !d ? mem[k] : new Promise(function (res) { var q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(mem[k]); }; }); }); }
  function kvSet(k, v) { mem[k] = v; if (S.practice) return Promise.resolve(true); return idb().then(function (d) { return d && new Promise(function (res) { try { var t = d.transaction('kv', 'readwrite'); if (v === undefined) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = function () { res(true); }; t.onerror = t.onabort = function () { res(false); }; } catch (e) { res(false); } }); }); }

  function request(body) {
    if (S.practice) { practiceBackend = practiceBackend || window.makePractice(); return new Promise(function (res) { setTimeout(function () { res(JSON.parse(JSON.stringify(CORE.handle(practiceBackend, JSON.parse(JSON.stringify(body)))))); }, 40); }); }
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 60000);
    // text/plain keeps this a "simple" request, which is what Google Apps Script accepts from another site
    return fetch(cfg.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal, credentials: 'omit' })
      .then(function (r) { return r.text(); }).then(function (x) { try { return JSON.parse(x); } catch (e) { return { ok: false, code: 'server', error: 'Google sent back something unexpected. Check that the web app is deployed with access set to "Anyone".' }; } })
      .catch(function () { return { ok: false, code: 'network', error: 'No connection to the clinic record.' }; }).then(function (r) { clearTimeout(t); return r; });
  }

  function dbOf(maps) { return { get: function (t, id) { return maps[t].get(id) || null; }, all: function (t) { return Array.from(maps[t].values()); }, nextNo: function () { return ''; } }; }
  function runOn(maps, op) { var tx = CORE.overlay(dbOf(maps)); CORE.apply(tx, op); tx.changed.forEach(function (c) { maps[c[0]].set(c[1].id, c[1]); }); }
  function mine() { return S.queue.filter(function (o) { return o.by.id === S.user.id; }); }
  function rebuild() {
    S.view = { patient: new Map(S.base.patient), visit: new Map(S.base.visit), drug: new Map(S.base.drug) };
    if (S.user) mine().forEach(function (op) { try { runOn(S.view, JSON.parse(JSON.stringify(op))); } catch (e) { /* the server gives the final answer */ } });
  }
  var saveT; function keep() { clearTimeout(saveT); saveT = setTimeout(function () { if (S.user) kvSet('cache', { user: S.user.id, rev: S.rev, patient: Array.from(S.base.patient.values()), visit: Array.from(S.base.visit.values()), drug: Array.from(S.base.drug.values()) }); }, 800); }
  function keepQueue() { return Promise.all([kvSet('queue', S.queue), kvSet('failed', S.failed)]); }
  function merge(type, o) { if (o.gone) S.base[type].delete(o.id); else { var cur = S.base[type].get(o.id); if (!cur || !(cur.rev > o.rev)) S.base[type].set(o.id, o); } }

  /* Record something. Throws straight away if the rules refuse it, so the form can show why. */
  function act(type, data) {
    var id = newId(), op = { id: id, type: type, at: Date.now(), by: { id: S.user.id, name: S.user.name, role: S.user.role, clinic: S.user.clinic }, data: data };
    runOn(S.view, JSON.parse(JSON.stringify(op)));
    S.queue.push(op); keepQueue(); emit('local'); kick(0); return op;
  }
  function newId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }

  function kick(ms) { clearTimeout(timer); timer = setTimeout(cycle, ms); }
  function cycle() {
    if (!S.user || S.syncing || S.expired) return;
    S.syncing = true; emit('status'); var changed = false, uid = S.user.id;
    push().then(function (r) { return r.stop ? r : request({ action: 'sync', token: S.token, since: S.rev }); }).then(function (r) {
      if (!S.user || S.user.id !== uid) return;
      if (r.ok && !r.stop) {
        if (r.reset) { S.base = blank(); changed = true; }
        KINDS.forEach(function (k) { r[k].forEach(function (o) { merge(k, o); changed = true; }); });
        S.rev = r.rev; S.lastSync = Date.now(); S.online = true; tries = 0;
        if (JSON.stringify(r.user) !== JSON.stringify(S.user)) { S.user = r.user; saveSession(); changed = true; }
        if (changed) { rebuild(); keep(); }
      } else trouble(r);
    }).then(function () { S.syncing = false; emit(changed ? 'data' : 'status'); if (S.user && S.user.id === uid) kick(mine().length ? Math.min(60000, 1500 * Math.pow(2, tries)) : document.hidden ? 180000 : 25000 + Math.random() * 8000); });
  }
  function trouble(r) { if (r.code === 'auth' || r.code === 'mustChange') S.expired = true; else { S.online = r.code !== 'network'; S.problem = r.code === 'network' ? '' : r.error; tries = Math.min(tries + 1, 6); } }
  function push() {
    var q = mine(); if (!q.length) return Promise.resolve({ ok: true });
    var ops = q.slice(0, tries > 1 ? 1 : 8); // after repeated trouble send one at a time, so one bad entry can't hold up the rest
    return request({ action: 'push', token: S.token, ops: ops }).then(function (r) {
      if (!r.ok) {
        if (r.code === 'server') { ops[0].tries = (ops[0].tries || 0) + 1; if (ops.length === 1 && ops[0].tries >= 8) { drop(ops[0], r.error); return keepQueue().then(function () { rebuild(); return push(); }); } }
        r.stop = true; return r;
      }
      S.problem = '';
      r.results.forEach(function (x) { var op = ops.find(function (o) { return o.id === x.id; }); if (!op) return; if (x.ok) { x.entities.forEach(function (e) { merge(e.type, e.o); }); S.queue.splice(S.queue.indexOf(op), 1); } else drop(op, x.error); });
      rebuild(); keep(); return keepQueue().then(function () { emit('data'); return push(); });
    });
  }
  function drop(op, why) { S.queue.splice(S.queue.indexOf(op), 1); S.failed.push({ op: op, why: why }); emit('failed'); }
  function retryFailed(id) { var i = S.failed.findIndex(function (f) { return f.op.id === id; }); if (i < 0) return; var f = S.failed.splice(i, 1)[0]; f.op.tries = 0; S.queue.push(f.op); keepQueue(); rebuild(); emit('data'); kick(0); }
  function discardFailed(id) { S.failed = S.failed.filter(function (f) { return f.op.id !== id; }); keepQueue(); emit('status'); }

  function saveSession() { return kvSet('session', S.user ? { user: S.user, token: S.token } : undefined); }
  function begin(r) { S.user = r.user; S.token = r.token; S.expired = false; saveSession(); if (!r.user.mustChange) { return kvGet('cache').then(function (c) { if (c && c.user === S.user.id) { S.rev = c.rev; S.base = blank(); KINDS.forEach(function (k) { c[k].forEach(function (o) { S.base[k].set(o.id, o); }); }); } else { S.rev = 0; S.base = blank(); } rebuild(); emit('user'); kick(0); }); } emit('user'); }
  function login(u, p) { return request({ action: 'login', username: u, passcode: p }).then(function (r) { if (!r.ok) return r; return Promise.resolve(begin(r)).then(function () { return r; }); }); }
  function changePass(o, n) { return request({ action: 'passcode', token: S.token, old: o, next: n }).then(function (r) { if (r.ok) begin(r); return r; }); }
  /* Signing out removes patient records from this device. Unsent entries stay, and send when the same person signs in again. */
  function logout() { S.user = null; S.token = ''; S.rev = 0; S.base = blank(); S.view = blank(); clearTimeout(timer); clearTimeout(saveT); return Promise.all([kvSet('session'), kvSet('cache')]).then(function () { emit('user'); }); }
  function start() {
    return Promise.all([kvGet('session'), kvGet('queue'), kvGet('failed')]).then(function (a) { S.queue = a[1] || []; S.failed = a[2] || []; if (a[0]) return begin(a[0]); emit('user'); });
  }
  window.addEventListener('online', function () { tries = 0; kick(0); }); document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - S.lastSync > 10000) kick(0); });
  return { S: S, act: act, on: function (f) { listeners.push(f); }, request: request, login: login, logout: logout, changePass: changePass, start: start, syncNow: function () { tries = 0; kick(0); }, retryFailed: retryFailed, discardFailed: discardFailed, newId: newId, mine: mine };
})();
