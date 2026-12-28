(function () {
  'use strict';
  var C = window.CLINIC_CONFIG, St = Store.S, UI = { clinic: 'all', stage: null, qday: 'today', drafts: {}, rx: null, q: {}, day: null, drugFilter: 'all', imp: null, staff: null, stale: false, menu: false };
  var $ = function (q, r) { return (r || document).querySelector(q); }, app = $('#app'), modal = $('#modal');

  /* ---------- templating: everything put into the page is escaped unless it was made by html`` ---------- */
  function Safe(x) { this.x = x; } Safe.prototype.toString = function () { return this.x; };
  function esc(v) { if (v == null || v === false || v === true) return ''; if (v instanceof Safe) return v.x; if (Array.isArray(v)) return v.map(esc).join(''); return String(v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function html(p) { var o = p[0]; for (var i = 1; i < p.length; i++) o += esc(arguments[i]) + p[i]; return new Safe(o); }
  var I = { queue: 'M4 6h16M4 12h16M4 18h10', add: 'M12 5v14M5 12h14', people: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 11a3 3 0 1 0-1-5.8M17 14c2.900.4 5 2.800 5 6', lab: 'M9 3h6M10 3v6L4.500 18.500A1.700 1.700 0 0 0 6 21h12a1.700 1.700 0 0 0 1.500-2.500L14 9V3M7.500 15h9', rx: 'M10.500 20.500 3.500 13.500a4.900 4.900 0 0 1 7-7l7 7a4.900 4.900 0 0 1-7 7ZM7 17l7-7', box: 'M3 8l9-5 9 5v9l-9 5-9-5V8ZM3 8l9 5 9-5M12 13v9', chart: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6', badge: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.500-7 8-7s8 3 8 7', back: 'M15 5l-7 7 7 7' };
  function icon(n) { return new Safe('<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' + I[n] + '"/></svg>'); }
  function tent(c) { return html`<svg class="tent c-${c}" viewBox="0 0 24 20" aria-hidden="true"><path d="M12 1 23 19H1Z"/><path class="door" d="M12 9l4 10H8Z"/></svg>`; }

  /* ---------- small helpers ---------- */
  var get = function (t, id) { return St.view[t].get(id); }, all = function (t) { return Array.from(St.view[t].values()); };
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function today() { return dayKey(Date.now()); }
  function clock(t) { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function dayName(t) { var k = dayKey(t); return k === today() ? 'Today' : k === dayKey(Date.now() - 864e5) ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function when(t) { return dayName(t) + ', ' + clock(t); }
  function dmy(k) { return k ? new Date(k + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function wait(t) { var m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + (m < 2880 ? ' day' : ' days'); }
  function can(t) { return CORE.can(St.user, t); }
  function inClinic(o) { return UI.clinic === 'all' || o.clinic === UI.clinic; }
  function no(p) { return p.no || 'Number coming'; }
  function sexAge(p) { return (p.sex === 'F' ? 'Female' : 'Male') + ', ' + CORE.ageText(p); }
  function dname(d) { return [d.name, d.strength, d.form].filter(Boolean).join(' '); }
  function plural(n, w) { return n + ' ' + (n === 1 ? w : w + 's'); }
  function openVisit(pid) { return all('visit').find(function (v) { return v.patientId === pid && v.stage !== 'done'; }); }
  function visitsOf(pid) { return all('visit').filter(function (v) { return v.patientId === pid; }).sort(function (a, b) { return b.started - a.started; }); }
  function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, bad ? 6000 : 2600); }
  function go(h) { if (location.hash === '#/' + h) { render(); scrollTo(0, 0); } else location.hash = '#/' + h; }
  function route() { return location.hash.replace(/^#\/?/, '').split('/'); }
  /* Runs an entry through the rules, and shows the reason if it is refused. */
  function act(type, data, done) { try { Store.act(type, data); } catch (e) { toast(e.message, true); return false; } if (done) toast(done); return true; }

  /* ---------- forms ---------- */
  function read(f) { var o = {}; Array.from(f.elements).forEach(function (e) { if (!e.name) return; if (e.type === 'checkbox' && e.dataset.list != null) { o[e.name] = o[e.name] || []; if (e.checked) o[e.name].push(e.value); } else if (e.type === 'checkbox') o[e.name] = e.checked; else if (e.type === 'radio') { if (e.checked) o[e.name] = e.value; else if (!(e.name in o)) o[e.name] = ''; } else o[e.name] = e.value; }); return o; }
  function fill(f, o) { Array.from(f.elements).forEach(function (e) { if (!e.name || !(e.name in o)) return; var v = o[e.name]; if (e.type === 'checkbox') e.checked = e.dataset.list != null ? (v || []).indexOf(e.value) >= 0 : !!v; else if (e.type === 'radio') e.checked = e.value === v; else e.value = v; }); }
  function field(label, name, o) {
    o = o || {}; var id = 'f-' + name + (o.k || ''), v = o.value == null ? '' : o.value, a = html`id="${id}" name="${name}" ${o.req ? new Safe('required') : ''} ${o.ph ? html`placeholder="${o.ph}"` : ''}`;
    var ctl = o.options ? html`<select ${a}>${o.blank != null ? html`<option value="">${o.blank}</option>` : ''}${o.options.map(function (x) { var k = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return html`<option value="${k}" ${k === v ? new Safe('selected') : ''}>${t}</option>`; })}</select>`
      : o.area ? html`<textarea ${a} rows="${o.area}">${v}</textarea>`
        : html`<input ${a} type="${o.type || 'text'}" value="${v}" autocomplete="${o.ac || 'off'}" ${o.mode ? html`inputmode="${o.mode}"` : ''} ${o.list ? html`list="${o.list}"` : ''} ${o.min != null ? html`min="${o.min}"` : ''} ${o.max != null ? html`max="${o.max}"` : ''} ${o.type === 'number' ? html`step="${o.step || 'any'}"` : ''} ${o.cap ? html`autocapitalize="words"` : ''}>`;
    return html`<div class="f ${o.cls || ''}"><label for="${id}">${label}</label>${o.unit ? html`<span class="withunit">${ctl}<i>${o.unit}</i></span>` : ctl}${o.hint ? html`<small>${o.hint}</small>` : ''}</div>`;
  }
  function pick(legend, name, opts, val, o) { o = o || {}; var many = Array.isArray(val); return html`<fieldset class="pick ${o.cls || ''}"><legend>${legend}</legend><div>${opts.map(function (x) { var k = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x, on = many ? val.indexOf(k) >= 0 : val === k; return html`<label class="chip ${name}-${k.replace(/[^\w]+/g, '-')}"><input type="${many ? 'checkbox' : 'radio'}" name="${name}" value="${k}" ${many ? new Safe('data-list') : ''} ${on ? new Safe('checked') : ''} ${o.req ? new Safe('required') : ''}><span>${t}</span></label>`; })}</div></fieldset>`; }

  /* ---------- frame ---------- */
  var NAV = [['queue', 'Queue', 'queue', ['desk', 'nurse', 'doctor', 'physio']], ['new', 'Register', 'add', ['desk']],['lab', 'Lab', 'lab', ['lab']], ['dispense', 'Dispense', 'rx', ['pharmacy']], ['drugs', 'Drugs', 'box', ['nurse', 'doctor', 'pharmacy']], ['patients', 'Patients', 'people', ['desk', 'nurse', 'doctor', 'lab', 'pharmacy']], ['reports', 'Reports', 'chart', ['doctor']], ['staff', 'Staff', 'badge', []]];
  function nav() { return NAV.filter(function (n) { return St.user.role === 'admin' || n[3].indexOf(St.user.role) >= 0; }); }
  function badge(k) { var vs = all('visit').filter(inClinic).filter(function (v) { return dayKey(v.started) === today(); }); if (k === 'lab') return vs.filter(function (v) { return v.tests.some(function (t) { return t.status === 'requested'; }); }).length; if (k === 'dispense') return vs.filter(function (v) { return v.rx.some(function (r) { return r.status === 'pending'; }); }).length; if (k === 'queue') { var r = St.user.role; return vs.filter(function (v) { return r === 'nurse' ? v.stage === 'triage' : r === 'doctor' ? v.stage === 'doctor' : r === 'physio' ? v.stage === 'physio' : v.stage !== 'done'; }).length; } return 0; }
  function syncText() {
    var n = Store.mine().length, f = St.failed.length;
    if (St.practice) return ['practice', 'Practice mode']; if (f) return ['bad', plural(f, 'entry').replace('entrys', 'entries') + ' refused'];
    if (St.expired) return ['bad', 'Sign in again to send']; if (n && !St.online) return ['wait', 'Offline, ' + n + ' waiting to send']; if (n) return ['wait', 'Sending ' + n]; if (!St.online) return ['wait', 'Offline']; if (St.problem) return ['wait', 'Google is slow, retrying'];
    return ['ok', St.lastSync ? 'Saved to clinic record' : 'Connecting'];
  }
  function statusBtn() { var s = syncText(); return html`<button class="sync ${s[0]}" data-act="sync" id="sync"><b></b>${s[1]}</button>`; }
  function frame(body, r) {
    var u = St.user, multiCl = u.clinic === 'all' || Array.isArray(u.clinic), here = r === 'visit' ? (u.role === 'lab' ? 'lab' : u.role === 'pharmacy' ? 'dispense' : 'queue') : r === 'patient' ? 'patients' : r === 'import' ? 'drugs' : r;
    var visibleClinics = u.clinic === 'all' ? Object.keys(CORE.CLINICS) : Array.isArray(u.clinic) ? u.clinic : [u.clinic];
    return html`<a class="skip" href="#main">Skip to content</a>
    <header class="top"><div class="brand"><svg class="brand-cres" viewBox="0 0 36 24" fill="none" aria-hidden="true"><defs><mask id="hcm"><rect width="36" height="24" fill="white"/><circle cx="20" cy="11" r="9" fill="black"/></mask></defs><circle cx="14" cy="12" r="11" fill="white" mask="url(#hcm)"/><polygon fill="#c8a84b" points="30,4 31.2,6.9 34.3,7.1 31.9,9.1 32.7,12.1 30,10.5 27.4,12.1 28.1,9.1 25.7,7.1 28.8,6.9"/></svg><span><b>IVC Clinic</b><small>MSSN B-Zone, ${C.centre}</small></span></div>
      ${multiCl ? html`<div class="clinics" role="group" aria-label="Clinic">${[['all', 'All']].concat(visibleClinics.map(function (k) { return [k, CORE.CLINICS[k].short]; })).map(function (k) { return html`<button data-act="clinic" data-k="${k[0]}" class="c-${k[0]}" aria-pressed="${String(UI.clinic === k[0])}">${k[0] !== 'all' ? tent(k[0]) : ''}${k[1]}</button>`; })}</div>` : html`<div class="clinics one c-${visibleClinics[0]}">${tent(visibleClinics[0])}${CORE.CLINICS[visibleClinics[0]].name}</div>`}
      <div class="me">${statusBtn()}<button class="who" data-act="account" aria-label="Your account, ${u.name}"><b>${u.name}</b><small>${CORE.ROLES[u.role]}</small></button></div></header>
    <nav class="nav" aria-label="Main">${nav().map(function (n) { var c = badge(n[0]); return html`<a href="#/${n[0]}" ${here === n[0] ? new Safe('aria-current="page"') : ''}>${icon(n[2])}<span>${n[1]}</span>${c ? html`<em>${c}</em>` : ''}</a>`; })}</nav>
    <main id="main" tabindex="-1">${St.practice ? html`<p class="banner">Practice mode: these people are made up and nothing you type is kept. Don't enter real patients.</p>` : ''}${St.expired ? html`<p class="banner bad">Your sign-in has ended. <button class="link" data-act="relogin">Sign in again</button> to keep sending entries. Nothing you typed is lost.</p>` : ''}${body}</main>`;
  }

  /* ---------- sign in ---------- */
  function mssnEmblem(maskId) { return new Safe('<svg class="gate-emblem" viewBox="0 0 110 60" fill="none" aria-hidden="true"><defs><mask id="' + maskId + '"><rect width="110" height="80" fill="white"/><circle cx="38" cy="24" r="18" fill="black"/></mask></defs><circle cx="25" cy="30" r="22" fill="white" mask="url(#' + maskId + ')"/><polygon fill="#c8a84b" points="78,15 80.7,22.4 88.5,22.6 82.3,27.4 84.5,34.9 78,30.5 71.5,34.9 73.7,27.4 67.5,22.6 75.4,22.4"/></svg>'); }
  function gateBrand(maskId) { return html`<div class="gate-brand" aria-hidden="true">${mssnEmblem(maskId)}<div class="gate-brand-text"><strong>MSSN B-Zone</strong><span class="gate-tagline">Hope of the Ummah</span></div></div>`; }
  function signIn() {
    var pr = St.practice;
    return html`<div class="gate">${gateBrand('login-cm')}
    <div class="gatebox"><p class="salaam">Assalāmu ʿalaykum</p><h1>IVC Clinic Records</h1><p class="sub">${C.event} · ${C.centre}</p>
    ${pr ? html`<h2>Practice mode</h2><p>Google isn't connected yet, so the app is running with made-up patients. Choose who to be:</p><div class="roles">${window.PRACTICE_STAFF.map(function (s) { return html`<button data-act="practice" data-u="${s[0]}">${CORE.ROLES[s[2]]}${s[3] !== 'all' ? html`<small>${CORE.CLINICS[s[3]].name}</small>` : html`<small>${s[2] === 'admin' ? 'Sees everything' : 'All clinics'}</small>`}</button>`; })}</div>`
      : html`<form data-form="login">${field('Email address', 'username', { req: 1, type: 'email', ac: 'email' })}${field('Passcode', 'passcode', { req: 1, type: 'password', ac: 'current-password' })}<p class="err" role="alert"></p><button class="btn big">Sign in</button></form><p class="hint">No account or forgot your passcode? Ask the clinic lead.</p>`}</div></div>`;
  }
  function newPass(forced) { return html`<div class="gate">${gateBrand('pass-cm')}<div class="gatebox"><h1>Choose your own passcode</h1><p>${forced ? 'You signed in with a starter passcode. Choose one only you know.' : ''}</p>${passForm()}</div></div>`; }
  function passForm() { return html`<form data-form="passcode">${field('Current passcode', 'old', { req: 1, type: 'password', ac: 'current-password' })}${field('New passcode', 'next', { req: 1, type: 'password', ac: 'new-password', hint: 'At least 6 characters.' })}<p class="err" role="alert"></p><button class="btn">Save passcode</button></form>`; }

  /* ---------- queue ---------- */
  function queue() {
    var role = St.user.role, qd = UI.qday || 'today';
    var vs = all('visit').filter(inClinic).filter(function (v) { return qd === 'today' ? dayKey(v.started) === today() : qd === 'yesterday' ? dayKey(v.started) === dayKey(Date.now() - 864e5) : true; });
    var stages = Object.keys(CORE.STAGES), cur = UI.stage || (role === 'nurse' ? 'triage' : role === 'doctor' ? 'doctor' : role === 'physio' ? 'physio' : 'here');
    var inStage = function (k) { return vs.filter(function (v) { return k === 'here' ? v.stage !== 'done' : k === 'done' ? v.stage === 'done' : v.stage === k; }); };
    var rank = { emergency: 0, urgent: 1, routine: 2 }, rows = inStage(cur).sort(cur === 'done' ? function (a, b) { return b.updated - a.updated; } : function (a, b) { return rank[a.urgency] - rank[b.urgency] || a.started - b.started; });
    return html`<div class="head"><h1>Queue</h1>${can('patient.save') ? html`<a class="btn" href="#/new">${icon('add')}Register patient</a>` : ''}</div>
    <div class="stages" role="group" aria-label="Day">${[['today', 'Today'], ['yesterday', 'Yesterday'], ['all', 'Whole camp']].map(function (d) { return html`<button data-act="qday" data-k="${d[0]}" aria-pressed="${String(qd === d[0])}">${d[1]}</button>`; })}</div>
    <div class="stages" role="group" aria-label="Show patients who are">${[['here', 'Here now']].concat(stages.map(function (s) { return [s, s === 'done' ? 'Finished' : CORE.STAGES[s]]; })).map(function (s) { return html`<button data-act="stage" data-k="${s[0]}" aria-pressed="${String(cur === s[0])}"><b>${inStage(s[0]).length}</b>${s[1]}</button>`; })}</div>
    ${rows.length ? html`<ul class="rows">${rows.map(function (v) { return row(v, cur); })}</ul>` : html`<div class="empty"><p>${cur === 'here' ? 'No patients are here right now.' : cur === 'done' ? 'Nobody finished in this period.' : 'Nobody is in this step.'}</p>${can('patient.save') && cur !== 'done' ? html`<a class="btn quiet" href="#/new">Register patient</a>` : ''}</div>`}`;
  }
  function row(v, cur) {
    var p = get('patient', v.patientId) || { name: 'Loading', sex: 'M', age: 0 }, res = v.stage === 'doctor' && v.tests.some(function (t) { return t.status === 'done'; });
    return html`<li><a class="row u-${v.urgency}" href="#/visit/${v.id}"><span class="r1">${tent(v.clinic)}<b>${p.name}</b>${v.urgency !== 'routine' ? html`<em class="tag ${v.urgency}">${CORE.URGENCY[v.urgency]}</em>` : ''}${res ? html`<em class="tag ready">Results ready</em>` : ''}</span><span class="r2">${no(p)}, ${sexAge(p)}</span><span class="r3">${v.complaint || 'No complaint written'}</span><span class="r4">${cur === 'here' ? html`<b>${CORE.STAGES[v.stage]}</b>` : ''}<span class="${cur !== 'done' && v.stage !== 'observe' && Date.now() - v.started > 36e5 ? 'late' : ''}">${cur === 'done' ? clock(v.closed || v.updated) : 'Here ' + wait(v.started)}</span></span></a></li>`;
  }

  /* ---------- registration ---------- */
  function register(id) {
    var p = id ? get('patient', id) : null, u = St.user, e = p || {}; if (id && !p) return missing('patient');
    return html`<div class="head"><h1>${p ? 'Edit ' + p.name : 'Register patient'}</h1></div>
    <form data-form="patient" data-draft="patient-${id || 'new'}" data-id="${id || ''}" class="sheet">
      ${p ? '' : html`<p class="hint">Been here before? Type the name and check the matches, so nobody gets two cards.</p>`}
      <div class="grid">${field('Full name', 'name', { req: 1, value: e.name, cap: 1, cls: 'wide' })}</div><div id="dupes"></div>
      <div class="grid"><div class="f age"><label for="f-age">Age</label><span class="two"><input id="f-age" name="age" type="number" min="0" max="120" step="1" inputmode="numeric" required value="${e.age == null ? '' : e.age}"><select name="ageUnit" aria-label="Age in years or months"><option value="years">years</option><option value="months" ${e.ageUnit === 'months' ? new Safe('selected') : ''}>months</option></select></span></div>
      ${pick('Sex', 'sex', [['M', 'Male'], ['F', 'Female']], e.sex || (u.clinic === 'male' ? 'M' : u.clinic === 'female' ? 'F' : ''), { req: 1 })}</div>
      ${pick('Clinic', 'clinic', Object.keys(CORE.CLINICS).filter(function (k) { return CORE.seesClinic(u, k); }).map(function (k) { return [k, CORE.CLINICS[k].name]; }), e.clinic || (typeof u.clinic === 'string' && u.clinic !== 'all' ? u.clinic : ''), { req: 1, cls: 'clinicpick' })}
      <p class="hint" id="clinichint">Chosen from age and sex. Ages 0 to ${C.kiddieMaxAge} go to the Kiddie Clinic.</p>
      <div class="kidonly grid">${field('Parent or guardian', 'guardian', { value: e.guardian, cap: 1 })}${field("Guardian's phone", 'guardianPhone', { value: e.guardianPhone, type: 'tel' })}</div>
      ${p ? '' : html`<h2>Today's visit</h2><div class="grid">${field('What is the problem?', 'complaint', { area: 2, cls: 'wide', ph: "In the patient's own words" })}</div>${pick('How urgent?', 'urgency', [['routine', 'Routine'], ['urgent', 'Urgent'], ['emergency', 'Emergency']], 'routine', { cls: 'urg' })}<p class="hint">Emergency patients skip the nurse's queue and go to the top of the doctor's list.</p>`}
      <h2>Safety</h2><div class="grid">${field('Drug or food allergies', 'allergies', { value: e.allergies, ph: 'Write “None” if none', cls: 'wide' })}${field('Regular medicines', 'meds', { value: e.meds, cls: 'wide' })}</div>
      ${pick('Known conditions', 'conditions', C.conditions, e.conditions || [])}<div class="femonly"><label class="check"><input type="checkbox" name="pregnant" ${e.pregnant ? new Safe('checked') : ''}>Pregnant</label></div>
      <h2>Camp details</h2><div class="grid">${field('Delegate category', 'category', { value: e.category, options: C.categories, blank: 'Choose' })}${field('Camp tag number', 'tag', { value: e.tag })}${field('Phone', 'phone', { value: e.phone, type: 'tel' })}${field('Hostel or tent', 'hostel', { value: e.hostel })}${field('State', 'state', { value: e.state, options: C.states, blank: 'Choose' })}</div>
      <div class="actions"><button class="btn big">${p ? 'Save changes' : 'Register and add to queue'}</button><button type="button" class="btn quiet" data-act="cancelform">Cancel</button></div></form>`;}
  function wireRegister() {
    var f = $('form[data-form=patient]'); if (!f) return; var manual = !!f.dataset.id;
    function upd(e) {
      var o = read(f), kid = o.age !== '' && (o.ageUnit === 'months' || Number(o.age) <= C.kiddieMaxAge);
      if (e && e.target.name === 'clinic') manual = true;
      if (!manual && St.user.clinic === 'all' && o.age !== '' && o.sex) fill(f, { clinic: kid ? 'kiddie' : o.sex === 'F' ? 'female' : 'male' });
      o = read(f); f.classList.toggle('is-kid', o.clinic === 'kiddie' || kid); f.classList.toggle('is-f', o.sex === 'F' && !kid);
      if (!f.dataset.id && (!e || e.target.name === 'name' || e.target.name === 'phone' || e.target.name === 'tag')) { var m = search(o.name.length > 2 ? o.name : o.phone.length > 6 ? o.phone : o.tag.length > 2 ? o.tag : '').slice(0, 4); $('#dupes').innerHTML = m.length ? html`<div class="dupes"><b>Already registered?</b>${m.map(function (p) { return html`<a href="#/patient/${p.id}">${p.name}<small>${no(p)}, ${sexAge(p)}${p.tag ? ', tag ' + p.tag : ''}</small></a>`; })}</div>` : ''; }
    }
    f.addEventListener('input', upd); upd();
  }

  /* ---------- patients ---------- */
  function search(q) { q = q.toLowerCase().trim(); if (!q) return []; var w = q.split(/\s+/); return all('patient').filter(function (p) { var h = [p.name, p.no, (p.no || '').replace('-', ''), p.tag, p.phone, (p.phone || '').replace(/\D/g, ''), p.guardian].join(' ').toLowerCase(); return w.every(function (x) { return h.indexOf(x) >= 0; }); }); }
  function patients() { return html`<div class="head"><h1>Patients</h1>${can('patient.save') ? html`<a class="btn" href="#/new">${icon('add')}Register patient</a>` : ''}</div><div class="find"><label for="pq">Find by name, number, camp tag or phone</label><input id="pq" type="search" data-live="patients" value="${UI.q.patients || ''}" autocomplete="off"></div><div id="live-patients">${patientList()}</div>`; }
  function patientList() {
    var q = UI.q.patients || '', l = (q ? search(q) : all('patient')).filter(inClinic).sort(function (a, b) { return b.updated - a.updated; });
    if (!l.length) return html`<div class="empty"><p>${q ? 'No patient matches “' + q + '”. Check the spelling, or search by phone or tag.' : 'No patients registered yet.'}</p></div>`;
    return html`<p class="count">${q ? plural(l.length, 'match').replace('matchs', 'matches') : plural(l.length, 'patient')}${l.length > 60 ? ', newest 60 shown' : ''}</p><ul class="rows">${l.slice(0, 60).map(function (p) { var v = openVisit(p.id); return html`<li><a class="row" href="#/patient/${p.id}"><span class="r1">${tent(p.clinic)}<b>${p.name}</b></span><span class="r2">${no(p)}, ${sexAge(p)}</span><span class="r3">${[p.category, p.tag && 'Tag ' + p.tag, p.phone].filter(Boolean).join(', ')}</span><span class="r4">${v ? html`<b>${CORE.STAGES[v.stage]}</b>` : ''}</span></a></li>`; })}</ul>`;
  }
  function card(p, v, opts) {
    var none = /^(none|nil|no|nkda)\b/i.test(p.allergies || ''), cl = (v && v.clinic) || p.clinic, full = St.user.role !== 'desk' || true;
    return html`<section class="pcard c-${cl}" aria-label="Patient card"><div class="tab">${tent(cl)}${CORE.CLINICS[cl].name}</div><div class="in"><div class="nm"><h1>${p.name}</h1><p><b class="no">${no(p)}</b>${sexAge(p)}${p.pregnant ? html`<em class="tag urgent">Pregnant</em>` : ''}</p></div>
      <div class="alg ${p.allergies && !none ? 'yes' : ''}"><b>${p.allergies ? (none ? 'No known allergies' : 'Allergy: ' + p.allergies) : 'Allergies not asked yet'}</b>${full && p.conditions.length ? html`<span>${p.conditions.join(', ')}</span>` : ''}${p.meds ? html`<span>Takes ${p.meds}</span>` : ''}</div>
      <p class="more">${[p.category, p.tag && 'Tag ' + p.tag, p.phone, p.hostel, p.state, p.guardian && 'Guardian: ' + p.guardian + ' ' + p.guardianPhone].filter(Boolean).join(', ')}</p>${opts || ''}</div></section>`;
  }
  function patient(id) {
    var p = get('patient', id); if (!p) return missing('patient'); var o = openVisit(id), vs = visitsOf(id);
    return html`${card(p, null, html`<div class="cardacts">${o ? html`<a class="btn" href="#/visit/${o.id}">Open today's visit</a>` : can('visit.start') ? html`<button class="btn" data-act="startvisit" data-id="${id}">Start a new visit</button>` : ''}${can('patient.save') ? html`<a class="btn quiet" href="#/edit/${id}">Edit details</a>` : ''}</div>`)}
    <h2>Visits</h2>${vs.length ? html`<ul class="rows">${vs.map(function (v) { return html`<li><a class="row" href="#/visit/${v.id}"><span class="r1"><b>${when(v.started)}</b></span><span class="r2">${v.complaint}</span><span class="r3">${v.consult && v.consult.diagnoses.length ? v.consult.diagnoses.join(', ') : ''}</span><span class="r4"><b>${v.outcome ? CORE.OUTCOMES[v.outcome.type] : CORE.STAGES[v.stage]}</b></span></a></li>`; })}</ul>` : html`<div class="empty"><p>No visits yet.</p></div>`}`;
  }
  function missing(w) { return html`<div class="empty"><p>This ${w} isn't on this device yet, or belongs to a clinic you aren't assigned to.</p><button class="btn quiet" data-act="syncnow">Check again</button></div>`; }

  /* ---------- visit ---------- */
  var VIT = [['temp', 'Temperature', '°C'], ['bp', 'Blood pressure', 'mmHg'], ['pulse', 'Pulse', '/min'], ['rr', 'Breathing rate', '/min'], ['spo2', 'Oxygen', '%'], ['weight', 'Weight', 'kg'], ['rbs', 'Blood sugar', 'mg/dL']];
  function track(v) {
    var o = ['triage'].concat(v.physioRoute ? ['physio'] : []).concat(['doctor', 'lab', 'pharmacy', 'done']);
    var done = { triage: v.vitals.length > 0, physio: v.physioRoute === 'done', doctor: !!v.outcome, lab: v.tests.length > 0 && !v.tests.some(function (t) { return t.status === 'requested'; }), pharmacy: v.rx.length > 0 && !v.rx.some(function (r) { return r.status === 'pending'; }) };
    var nm = { triage: 'Nurse', physio: 'Physio', doctor: 'Doctor', lab: 'Lab', pharmacy: 'Pharmacy', done: 'Finished' };
    return html`<ol class="track" aria-label="Where this visit is">${o.map(function (k) { var here = v.stage === k || (k === 'done' && v.stage === 'observe'); return html`<li class="${here ? 'here' : done[k] ? 'past' : ''}" ${here ? new Safe('aria-current="step"') : ''}>${k === 'done' && v.stage === 'observe' ? 'Observation' : nm[k]}</li>`; })}</ol>`;
  }
  function vitalsView(r, y) { var f = CORE.flags(r, y); return html`<dl class="vit">${VIT.map(function (k) { var x = k[0] === 'bp' ? (r.sys != null || r.dia != null ? (r.sys == null ? '?' : r.sys) + '/' + (r.dia == null ? '?' : r.dia) : null) : r[k[0]]; return x == null ? '' : html`<div class="${f[k[0]] || ''}"><dt>${k[1]}</dt><dd>${x}<small>${k[2]}</small></dd>${f[k[0]] ? html`<i>${f[k[0]] === 'high' ? 'Act now' : 'Check'}</i>` : ''}</div>`; })}</dl>${r.note ? html`<p>${r.note}</p>` : ''}<p class="by">${r.by}, ${when(r.at)}</p>`; }
  function sec(id, title, body, extra) { return html`<section class="sec" id="s-${id}"><div class="sh"><h2>${title}</h2>${extra || ''}</div>${body}</section>`; }
  function visit(id) {
    var v = get('visit', id); if (!v) return missing('visit'); var p = get('patient', v.patientId); if (!p) return missing('patient');
    var y = CORE.years(p), lim = v.consult && v.consult.limited, role = St.user.role, edit = UI.edit || {}, desk = role === 'desk', lastV = v.vitals[v.vitals.length - 1];
    var k = v.consult || { history: '', exam: '', diagnoses: [], plan: '' }, custom = k.diagnoses.filter(function (d) { return C.diagnoses.indexOf(d) < 0; }), old = visitsOf(p.id).filter(function (o) { return o.id !== v.id; });
    var showV = can('visit.vitals') && (!lastV || edit.vitals === id);
    var out = [card(p, v, html`${track(v)}<div class="cardacts"><p class="cc"><b>${v.complaint || 'No complaint written'}</b><small>${CORE.URGENCY[v.urgency]}, arrived ${when(v.started).replace(/^(Today|Yesterday)/, function (d) { return d.toLowerCase(); })}</small></p><button class="btn quiet" data-act="visitmenu" data-id="${id}">More</button></div>`)];

    if (!desk) out.push(sec('vitals', 'Vital signs', html`${v.vitals.length ? vitalsView(lastV, y) : ''}
      ${showV ? html`<form data-form="vitals" data-id="${id}" data-draft="vit-${id}"><div class="grid vitals">${field('Temperature', 'temp', { unit: '°C', type: 'number', mode: 'decimal', min: 25, max: 45 })}<div class="f"><label for="f-sys">Blood pressure</label><span class="withunit bp"><input id="f-sys" name="sys" type="number" inputmode="numeric" min="30" max="300" aria-label="Upper blood pressure"><b>/</b><input name="dia" type="number" inputmode="numeric" min="10" max="200" aria-label="Lower blood pressure"><i>mmHg</i></span></div>${field('Pulse', 'pulse', { unit: '/min', type: 'number', mode: 'numeric', min: 10, max: 300 })}${field('Breathing rate', 'rr', { unit: '/min', type: 'number', mode: 'numeric', min: 3, max: 150 })}${field('Oxygen (SpO₂)', 'spo2', { unit: '%', type: 'number', mode: 'numeric', min: 30, max: 100 })}${field(y < 13 ? 'Weight (needed for doses)' : 'Weight', 'weight', { unit: 'kg', type: 'number', mode: 'decimal', min: 0.5, max: 300 })}${field('Blood sugar', 'rbs', { unit: 'mg/dL', type: 'number', mode: 'numeric', min: 10, max: 1000 })}</div>${field("Nurse's note", 'note', { cls: 'wide' })}${pick('Urgency', 'urgency', [['routine', 'Routine'], ['urgent', 'Urgent'], ['emergency', 'Emergency']], v.urgency, { cls: 'urg' })}<div class="actions"><button class="btn">Save vital signs</button>${lastV ? html`<button type="button" class="btn quiet" data-act="edit" data-k="">Cancel</button>` : ''}</div></form>` : v.vitals.length ? '' : html`<p class="none">Not taken yet.</p>`}
      ${v.vitals.length > 1 ? html`<div class="scroll"><table class="tbl"><thead><tr><th>Earlier readings</th><th>Temp</th><th>BP</th><th>Pulse</th><th>Breathing</th><th>Oxygen</th></tr></thead><tbody>${v.vitals.slice(0, -1).reverse().map(function (r) { return html`<tr><td>${when(r.at)}</td><td>${r.temp}</td><td>${r.sys ? r.sys + '/' + r.dia : ''}</td><td>${r.pulse}</td><td>${r.rr}</td><td>${r.spo2}</td></tr>`; })}</tbody></table></div>` : ''}`, lastV && !showV && can('visit.vitals') ? html`<button class="btn quiet sm" data-act="edit" data-k="vitals" data-id="${id}">Take again</button>` : ''));

    if (!desk) out.push(sec('physio', 'Physiotherapy', (function () {
      var ph = v.physio, showForm = can('visit.physio') && (!ph || edit.physio === id), routeBtn = !v.physioRoute && can('visit.physioRoute') ? html`<button class="btn quiet sm" data-act="physioRoute" data-id="${id}">Send to Physiotherapy</button>` : '';
      var body = showForm && v.physioRoute === 'pending' ? html`<form data-form="physio" data-id="${id}" data-draft="phy-${id}">
        <div class="grid">${field('History & mechanism', 'history', { area: 3, value: ph && ph.history || v.complaint, hint: 'How did it happen? When did it start? Any previous treatment?' })}${field('Pain score (0 = none, 10 = worst)', 'painScore', { type: 'number', mode: 'numeric', min: 0, max: 10, value: ph && ph.painScore != null ? ph.painScore : '' })}</div>
        ${field('Functional limitations', 'limitations', { value: ph && ph.limitations, hint: "What can't the patient do because of this?" })}
        ${field('Objective findings', 'objective', { area: 4, value: ph && ph.objective, hint: 'Posture, range of motion (degrees), muscle strength (MRC 0-5), special tests, palpation' })}
        ${field('Physiotherapy diagnosis / assessment', 'assessment', { req: 1, value: ph && ph.assessment })}
        ${pick('Treatment modalities used', 'modalities', C.physioModalities, ph && ph.modalities || [])}
        ${field('Session notes', 'treatNotes', { area: 2, value: ph && ph.treatNotes, hint: 'What was done, patient response' })}
        ${field('Home exercise program', 'homeEx', { area: 2, value: ph && ph.homeEx })}
        ${pick('Recommendation', 'recommendation', Object.keys(CORE.PHYSIO_REC).map(function (k) { return [k, CORE.PHYSIO_REC[k]]; }), ph ? ph.recommendation : 'doctor')}
        <div class="actions"><button class="btn">Save physiotherapy assessment</button>${ph ? html`<button type="button" class="btn quiet" data-act="edit" data-k="">Cancel</button>` : ''}</div>
      </form>`
        : ph ? html`<dl class="notes"><dt>History / mechanism</dt><dd>${ph.history || '—'}</dd>${ph.painScore != null ? html`<dt>Pain score</dt><dd>${ph.painScore}/10</dd>` : ''}<dt>Objective findings</dt><dd>${ph.objective || '—'}</dd><dt>Physiotherapy diagnosis</dt><dd>${ph.assessment}</dd>${ph.modalities && ph.modalities.length ? html`<dt>Modalities</dt><dd>${ph.modalities.join(', ')}</dd>` : ''}${ph.treatNotes ? html`<dt>Session notes</dt><dd>${ph.treatNotes}</dd>` : ''}${ph.homeEx ? html`<dt>Home exercises</dt><dd>${ph.homeEx}</dd>` : ''}<dt>Recommendation</dt><dd>${CORE.PHYSIO_REC[ph.recommendation] || ph.recommendation}</dd></dl><p class="by">${ph.by}, ${when(ph.at)}</p>`
        : v.physioRoute === 'pending' ? html`<p class="none">Waiting for physiotherapist.</p>`
        : html`<p class="none">Not referred to physiotherapy.</p>`;
      return html`${body}`;
    }()), v.physioRoute === 'pending' && can('visit.physio') && !edit.physio ? html`<button class="btn quiet sm" data-act="edit" data-k="physio" data-id="${id}">Edit</button>` : (v.physio && can('visit.physio') ? html`<button class="btn quiet sm" data-act="edit" data-k="physio" data-id="${id}">Edit</button>` : '')));

    if (!desk) out.push(sec('consult', 'Consultation', can('visit.consult') && (!v.consult || edit.consult === id || UI.drafts['con-' + id]) ? html`<form data-form="consult" data-id="${id}" data-draft="con-${id}">${field('History', 'history', { area: 4, value: k.history })}${field('Examination', 'exam', { area: 3, value: k.exam })}${pick('Diagnosis', 'diagnoses', C.diagnoses, k.diagnoses.slice(), { cls: 'dx' })}${field('Other diagnosis', 'other', { value: custom.join('; '), hint: 'Separate more than one with a semicolon.' })}${field('Management', 'plan', { area: 3, value: k.plan, ph: 'Procedures, fluids, dressing, advice. Medicines go under Prescription.' })}<div class="actions"><button class="btn">Save consultation</button>${v.consult ? html`<button type="button" class="btn quiet" data-act="edit" data-k="" data-drop="con-${id}">Cancel</button>` : ''}</div></form>`
      : v.consult ? html`${k.diagnoses.length ? html`<p class="dxs">${k.diagnoses.map(function (d) { return html`<em class="tag dx">${d}</em>`; })}</p>` : html`<p class="none">No diagnosis recorded.</p>`}${lim ? html`<p class="hint">Only the doctor and nurses can read the full notes.</p>` : html`<dl class="notes">${[['History', k.history], ['Examination', k.exam], ['Management', k.plan]].map(function (z) { return z[1] ? html`<dt>${z[0]}</dt><dd>${z[1]}</dd>` : ''; })}</dl>`}<p class="by">${k.by}, ${when(k.at)}</p>` : html`<p class="none">Not seen by a doctor yet.</p>`, v.consult && can('visit.consult') && edit.consult !== id && !UI.drafts['con-' + id] ? html`<button class="btn quiet sm" data-act="edit" data-k="consult" data-id="${id}">Edit</button>` : ''));

    var tests = v.tests.filter(function (t) { return t.status !== 'cancelled'; });
    if (!desk) out.push(sec('tests', 'Investigations', html`${tests.length ? html`<ul class="items">${tests.map(function (t) { return testItem(v, t); })}</ul>` : html`<p class="none">None requested.</p>`}
      ${can('visit.tests') ? html`<form data-form="tests" data-id="${id}" data-draft="tests-${id}">${pick(tests.length ? 'Request more' : 'Request', 'tests', C.tests.map(function (t) { return t.name; }), [])}<div class="inline">${field('Another test', 'other', {})}<button class="btn">Request tests</button></div></form>` : ''}`));

    var rx = v.rx.filter(function (r) { return r.status !== 'cancelled'; });
    if (!desk) out.push(sec('rx', 'Prescription', html`${rx.length ? html`<ul class="items">${rx.map(function (r) { return rxItem(v, r); })}</ul>` : html`<p class="none">Nothing prescribed.</p>`}${can('visit.rx') ? html`<div id="rxbox">${rxBox(v, p)}</div>` : ''}${can('visit.dispense') && rx.some(function (r) { return r.status === 'pending'; }) ? html`<p><a class="btn" href="#/dispense/${id}">Dispense these</a></p>` : ''}`));

    var o = v.outcome;
    out.push(sec('outcome', 'Outcome', can('visit.outcome') && (!o || edit.outcome === id) ? html`<form data-form="outcome" data-id="${id}" data-draft="out-${id}" class="outcome">${pick('What happens next?', 'type', ['home', 'observe', 'refer'].map(function (x) { return [x, CORE.OUTCOMES[x]]; }), o ? o.type : '')}<div class="refonly">${field('Hospital', 'referTo', { value: o && o.referTo })}${field('Reason and what has been done', 'referWhy', { area: 3, value: o && o.referWhy, hint: 'Printed on the referral letter.' })}</div>${field('Advice given', 'advice', { area: 2, value: o && o.advice })}${field('Come back for review', 'review', { value: o && o.review, ph: 'For example: tomorrow after Fajr, or if fever returns' })}<div class="actions"><button class="btn">Save outcome</button>${o ? html`<button type="button" class="btn quiet" data-act="edit" data-k="">Cancel</button>` : ''}</div></form>`
      : o ? html`<p><b>${CORE.OUTCOMES[o.type]}${o.referTo ? ': ' + o.referTo : ''}</b></p>${[o.referWhy, o.advice && 'Advice: ' + o.advice, o.review && 'Review: ' + o.review].filter(Boolean).map(function (x) { return html`<p>${x}</p>`; })}<p class="by">${o.by}, ${when(o.at)}</p>${o.type === 'refer' && !desk && !lim ? html`<button class="btn" data-act="print" data-k="refer" data-id="${id}">Print referral letter</button>` : ''}` : html`<p class="none">The doctor hasn't closed this visit.</p>`, o && o.type !== 'left' && can('visit.outcome') && edit.outcome !== id ? html`<button class="btn quiet sm" data-act="edit" data-k="outcome" data-id="${id}">Change</button>` : ''));

    if (can('visit.note')) out.push(sec('notes', 'Progress notes', html`${v.notes.length ? html`<ul class="log">${v.notes.slice().reverse().map(function (n) { return html`<li><p>${n.text}</p><p class="by">${n.by}, ${when(n.at)}</p></li>`; })}</ul>` : ''}<form data-form="note" data-id="${id}" data-draft="note-${id}">${field('Add a note', 'text', { area: 2 })}<button class="btn quiet">Add note</button></form>`));
    if (old.length && !desk) out.push(sec('old', 'Earlier visits', html`<ul class="log">${old.slice(0, 6).map(function (x) { return html`<li><a href="#/visit/${x.id}">${when(x.started)}</a><p>${[x.consult && x.consult.diagnoses.join(', ') || x.complaint, x.rx.filter(function (r) { return r.status === 'given'; }).map(function (r) { return r.name; }).join(', ')].filter(Boolean).join('. Given: ')}</p></li>`; })}</ul>`));
    var side = function (l) { return out.filter(function (x) { return l.some(function (k) { return x.x.indexOf('id="s-' + k + '"') >= 0; }); }); };
    return html`${out[0]}<div class="visit"><div>${side(['vitals', 'physio', 'consult', 'notes', 'old'])}</div><div>${side(['tests', 'rx', 'outcome'])}</div></div>`;
  }
  function testDef(n) { return C.tests.find(function (t) { return t.name === n; }) || { type: 'text' }; }
  function testItem(v, t) {
    var done = t.status === 'done', isImg = done && t.value && /^data:image/.test(t.value);
    return html`<li class="${done ? (t.flag === 'abnormal' ? 'abn' : 'fin') : ''}"><div class="it"><b>${t.name}</b><small>Asked by ${t.by}, ${when(t.at)}</small>${isImg ? html`<img src="${t.value}" alt="Result image" style="display:block;max-width:100%;max-height:200px;border-radius:4px;margin-top:6px">` : ''}</div><div class="res">${done ? html`${isImg ? '' : html`<b class="val">${t.value}</b>`}<small>${t.flag === 'abnormal' ? 'Abnormal. ' : ''}${t.doneBy}, ${clock(t.doneAt)}</small>` : html`<em class="tag wait">Waiting</em>`}</div><div class="ia">${can('visit.result') ? html`<button class="btn sm ${done ? 'quiet' : ''}" data-act="result" data-v="${v.id}" data-t="${t.id}">${done ? 'Correct' : 'Enter result'}</button>` : ''}${!done && can('visit.testCancel') ? html`<button class="btn quiet sm" data-act="testcancel" data-v="${v.id}" data-t="${t.id}">Cancel</button>` : ''}</div></li>`;
  }
  var RXS = { pending: ['wait', 'Waiting for pharmacy'], given: ['good', 'Given'], unavailable: ['urgent', "Pharmacy couldn't supply"], outside: ['', 'Buy outside'] };
  function rxLine(r) { return [r.dose && (/^\d+(\.\d+)?$/.test(r.dose) && r.unit ? r.dose + ' ' + (r.dose === '1' ? r.unit.replace(/s$/, '') : r.unit) : r.dose), r.freq && r.freq.toLowerCase(), r.days && 'for ' + r.days].filter(Boolean).join(', '); }
  function rxItem(v, r) {
    var admins = r.admins || [];
    return html`<li><div class="it"><b>${r.name}</b><small>${rxLine(r)}${r.qty ? '. Supply ' + r.qty : ''}${r.note ? '. ' + r.note : ''}</small>${admins.length ? html`<ul class="admins">${admins.map(function (a) { return html`<li><small>${clock(a.at)}, ${dayName(a.at)} — ${a.by}${a.note ? ' · ' + a.note : ''}</small></li>`; })}</ul>` : ''}</div><div class="res"><em class="tag ${RXS[r.status][0]}">${RXS[r.status][1]}${r.status === 'given' ? ' ' + r.given : ''}</em></div><div class="ia">${can('visit.administer') && r.status !== 'cancelled' ? html`<button class="btn quiet sm" data-act="administer" data-v="${v.id}" data-r="${r.id}">Record dose</button>` : ''}${(r.status === 'pending' || r.status === 'outside') && can('visit.rxCancel') ? html`<button class="btn quiet sm" data-act="rxcancel" data-v="${v.id}" data-r="${r.id}">Cancel</button>` : ''}</div></li>`;
  }

  /* ---------- prescribing ---------- */
  var FREQ = [['Once daily', 1], ['Twice daily', 2], ['Three times daily', 3], ['Four times daily', 4], ['At night', 1], ['Once only, now', 0], ['When needed', null]];
  function stockTag(d) { var s = CORE.drugStatus(d, today()); return html`<em class="stock ${s}">${s === 'expired' ? 'Expired' : s === 'out' ? 'Out of stock' : (s === 'low' ? 'Low: ' : '') + d.stock.toLocaleString() + ' ' + (d.unit || 'left')}</em>`; }
  function usable(d) { var s = CORE.drugStatus(d, today()); return s === 'ok' || s === 'low'; }
  function drugHits(q) { q = q.toLowerCase().trim(); if (!q) return []; return all('drug').filter(function (d) { return d.active && q.split(/\s+/).every(function (w) { return (dname(d) + ' ' + d.category).toLowerCase().indexOf(w) >= 0; }); }).sort(function (a, b) { return usable(b) - usable(a) || a.name.localeCompare(b.name); }); }
  function rxHits(p) {
    var q = UI.q.rx || '', h = drugHits(q); if (!q) return '';
    return html`<ul class="hits">${h.slice(0, 8).map(function (d) { var a = CORE.allergyHit(p.allergies, d), ok = usable(d); return html`<li><button type="button" data-act="rxpick" data-id="${d.id}" ${ok ? '' : new Safe('disabled')}><span><b>${d.name}</b> ${d.strength} ${d.form}<small>${d.category}${a ? html` <em class="tag emergency">Allergy: ${a}</em>` : ''}</small></span>${stockTag(d)}</button></li>`; })}<li><button type="button" class="other" data-act="rxoutside"><span>${h.length ? 'Not what you want?' : 'The pharmacy has no “' + q + '”.'} Write “${q}” to buy outside</span></button></li></ul>`;
  }
  function rxBox(v, p) {
    var r = UI.rx; if (!r || r.v !== v.id) return html`<div class="find"><label for="rxq">Add a medicine</label><input id="rxq" type="search" data-live="rx" data-p="${p.id}" value="${UI.q.rx || ''}" placeholder="Search the pharmacy's stock" autocomplete="off"></div><div id="live-rx">${rxHits(p)}</div><div class="rxunlisted"><form data-form="rxcustom" data-id="${v.id}"><label for="rxcust">Drug not in stock? Enter name to prescribe directly</label><span class="rx-row"><input id="rxcust" name="name" type="text" placeholder="e.g. Metronidazole 400 mg tablet" autocomplete="off"><button class="btn quiet">Prescribe</button></span></form></div>`;
    var d = r.drug ? get('drug', r.drug) : null, a = CORE.allergyHit(p.allergies, d || { name: r.name }), w = v.vitals.slice().reverse().find(function (x) { return x.weight; }), alt = [];
    return html`<form data-form="rx" data-id="${v.id}" data-draft="rx-${v.id}" class="rxform"><div class="rxhead"><b>${d ? dname(d) : r.name}</b>${d ? stockTag(d) : html`<em class="tag">Buy outside</em>`}<button type="button" class="btn quiet sm" data-act="rxback">Change</button></div>
      ${a ? html`<div class="alert"><b>This patient has an allergy that matches ${a}.</b><label class="check"><input type="checkbox" name="allergyOk" required>I have checked, and I still want to prescribe it</label></div>` : ''}
      ${CORE.years(p) < 13 ? html`<p class="hint">${w ? 'Weight ' + w.weight + ' kg. Work out the dose from the weight.' : 'No weight recorded. Weigh the child before working out the dose.'}</p>` : ''}
      <div class="grid">${field('Each dose', 'dose', { req: 1, value: '', ph: 'e.g. 2 or 10 ml', unit: d && d.unit && /tab|cap/i.test(d.unit) ? d.unit : '' })}${field('How often', 'freq', { options: FREQ.map(function (f) { return f[0]; }), value: 'Twice daily' })}${field('For how many days', 'days', { type: 'number', mode: 'numeric', min: 1, max: 90 })}${field('Quantity to supply', 'qty', { type: 'number', mode: 'numeric', min: 1, req: !!d, max: d ? d.stock : 10000, unit: d ? d.unit : '', hint: d ? 'Worked out for tablets and capsules. Change it if needed.' : '' })}</div>${field('Instruction', 'note', { ph: 'e.g. after food' })}<button class="btn">Add to prescription</button></form>`;
  }
  function wireRx() { var f = $('form[data-form=rx]'); if (!f) return; var own = !!f.elements.qty.value, r = UI.rx, d = r.drug && get('drug', r.drug); f.addEventListener('input', function (e) { if (e.target.name === 'qty') { own = true; return; } if (own || !d || !/tab|cap/i.test(d.unit || '')) return; var o = read(f), fr = FREQ.find(function (x) { return x[0] === o.freq; })[1], n = Number(o.dose), q = !n || fr === null ? 0 : fr === 0 ? n : n * fr * Number(o.days || 0); f.elements.qty.value = q ? Math.ceil(q) : ''; UI.drafts['rx-' + r.v] = read(f); }); }

  /* ---------- lab ---------- */
  function lab() {
    var vs = all('visit').filter(inClinic), w = vs.filter(function (v) { return v.tests.some(function (t) { return t.status === 'requested'; }); }).sort(function (a, b) { return (a.urgency === 'routine') - (b.urgency === 'routine') || a.started - b.started; });
    var done = []; vs.forEach(function (v) { v.tests.forEach(function (t) { if (t.status === 'done' && dayKey(t.doneAt) === today()) done.push([v, t]); }); }); done.sort(function (a, b) { return b[1].doneAt - a[1].doneAt; });
    return html`<div class="head"><h1>Laboratory</h1></div>${w.length ? w.map(function (v) { return html`<section class="sec">${mini(v)}<ul class="items">${v.tests.filter(function (t) { return t.status !== 'cancelled'; }).map(function (t) { return testItem(v, t); })}</ul></section>`; }) : html`<div class="empty"><p>No tests are waiting. New requests appear here on their own.</p></div>`}
    ${done.length ? html`<h2>Done today</h2><div class="scroll"><table class="tbl"><thead><tr><th>Time</th><th>Patient</th><th>Test</th><th>Result</th></tr></thead><tbody>${done.slice(0, 80).map(function (d) { var p = get('patient', d[0].patientId) || {}; return html`<tr class="${d[1].flag === 'abnormal' ? 'abn' : ''}"><td>${clock(d[1].doneAt)}</td><td>${p.name} <small>${p.no}</small></td><td>${d[1].name}</td><td>${d[1].value}</td></tr>`; })}</tbody></table></div>` : ''}`;
  }
  function mini(v) { var p = get('patient', v.patientId) || { name: 'Loading', sex: 'M', age: 0, conditions: [] }, none = /^(none|nil|no|nkda)\b/i.test(p.allergies || ''); return html`<div class="mini">${tent(v.clinic)}<div><h2><a href="#/visit/${v.id}">${p.name}</a></h2><p>${no(p)}, ${sexAge(p)}${v.urgency !== 'routine' ? html` <em class="tag ${v.urgency}">${CORE.URGENCY[v.urgency]}</em>` : ''}${p.pregnant ? html` <em class="tag urgent">Pregnant</em>` : ''}${p.allergies && !none ? html` <em class="tag emergency">Allergy: ${p.allergies}</em>` : ''}</p></div></div>`; }
  function resultModal(vid, tid) {
    var v = get('visit', vid), t = v.tests.find(function (x) { return x.id === tid; }), d = testDef(t.name), p = get('patient', v.patientId) || {};
    var imgVal = t.value && /^data:image/.test(t.value);
    openModal(html`<h2>${t.name}</h2><p>${p.name}, ${p.no}</p><form data-form="result" data-v="${vid}" data-t="${tid}">${d.type === 'posneg' ? pick('Result', 'value', ['Negative', 'Positive', 'Invalid, repeat'], t.value || '', { req: 1, cls: 'pn' }) : d.type === 'number' ? field('Result', 'num', { type: 'number', mode: 'decimal', min: 0, unit: d.unit, req: 1, value: parseFloat(t.value) || '' }) : field('Result', 'value', { area: 4, value: imgVal ? '' : (t.value || '') })}${d.image ? html`<div class="f"><label>Upload image of result</label><input type="file" id="result-img-file" accept="image/*"><input type="hidden" name="imgdata" id="result-imgdata"></div>${imgVal ? html`<div class="f"><img src="${t.value}" alt="Uploaded result" style="max-width:100%;border-radius:4px;margin-top:4px"><small>Previously uploaded. Upload a new image to replace it.</small></div>` : ''}` : ''}${d.type !== 'posneg' ? html`<label class="check"><input type="checkbox" name="abn" ${t.flag === 'abnormal' ? new Safe('checked') : ''}>This result is abnormal</label>` : ''}<div class="actions"><button class="btn">Save result</button><button type="button" class="btn quiet" data-act="close">Cancel</button></div></form>`);
    var fi = $('#result-img-file');
    if (fi) fi.addEventListener('change', function () {
      if (!this.files[0]) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var maxW = 320, maxH = 320, w = img.width, h = img.height;
          if (w > maxW || h > maxH) { var sc = Math.min(maxW / w, maxH / h); w = Math.round(w * sc); h = Math.round(h * sc); }
          var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          $('#result-imgdata').value = cv.toDataURL('image/jpeg', 0.65);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(this.files[0]);
    });
  }

  /* ---------- pharmacy ---------- */
  function dispense(only) {
    var vs = all('visit').filter(function (v) { return (only ? v.id === only : inClinic(v)) && v.rx.some(function (r) { return r.status === 'pending'; }); }).sort(function (a, b) { return (a.urgency === 'routine') - (b.urgency === 'routine') || a.started - b.started; });
    return html`<div class="head"><h1>Dispense</h1>${only ? html`<a class="btn quiet" href="#/dispense">Show everyone waiting</a>` : ''}</div>${vs.length ? vs.map(function (v) { var pt = get('patient', v.patientId) || {}; return html`<section class="sec">${mini(v)}<form data-form="dispense" data-id="${v.id}" data-draft="dis-${v.id}"><ul class="items disp">${v.rx.filter(function (r) { return r.status === 'pending'; }).map(function (r) { var d = r.drugId && get('drug', r.drugId), have = d ? (usable(d) ? d.stock : 0) : 0, a = CORE.allergyHit(pt.allergies, d || r); return html`<li><div class="it"><b>${r.name}</b><small>${rxLine(r)}${r.note ? '. ' + r.note : ''}</small><small>Prescribed by ${r.by}, ${clock(r.at)}</small>${a ? html`<small class="algw">Allergy match: ${a}. ${r.allergyOk ? 'The doctor confirmed it.' : 'Check with the doctor.'}</small>` : ''}</div><div class="res">${d ? stockTag(d) : ''}</div><div class="give"><label class="check"><input type="checkbox" name="g-${r.id}" ${have > 0 ? new Safe('checked') : new Safe('disabled')}>Give</label><input type="number" name="q-${r.id}" aria-label="Quantity to give" inputmode="numeric" min="1" max="${have}" value="${Math.min(r.qty || 1, have) || ''}" ${have > 0 ? '' : new Safe('disabled')}></div></li>`; })}</ul><p class="hint">Untick anything you can't supply. The doctor will see that it wasn't given.</p><div class="actions"><button class="btn">Record as dispensed</button></div></form></section>`; }) : html`<div class="empty"><p>No prescriptions are waiting. New ones appear here on their own.</p></div>`}`;
  }
  function drugs() {
    var l = all('drug').filter(function (d) { return d.active; }), n = { all: l.length, low: 0, out: 0, soon: 0, expired: 0 }, soon = dayKey(Date.now() + 90 * 864e5), t = today();
    l.forEach(function (d) { var s = CORE.drugStatus(d, t); if (s === 'low' || s === 'out' || s === 'expired') n[s]++; if (d.expiry && d.expiry >= t && d.expiry <= soon) n.soon++; });
    return html`<div class="head"><h1>Drugs</h1>${can('drug.save') ? html`<div class="btns"><a class="btn" href="#/import">Upload drug list</a><button class="btn quiet" data-act="drugedit">Add one drug</button></div>` : ''}</div>
    ${l.length ? html`<div class="stages five" role="group" aria-label="Show">${[['all', 'All drugs'], ['low', 'Running low'], ['out', 'Out of stock'], ['soon', 'Expire in 90 days'], ['expired', 'Expired']].map(function (s) { return html`<button data-act="drugfilter" data-k="${s[0]}" aria-pressed="${String(UI.drugFilter === s[0])}"><b>${n[s[0]]}</b>${s[1]}</button>`; })}</div><div class="find"><label for="dq">Find a drug by name or type</label><input id="dq" type="search" data-live="drugs" value="${UI.q.drugs || ''}" autocomplete="off"></div><div id="live-drugs">${drugTable()}</div>` : html`<div class="empty"><p>The pharmacy hasn't uploaded its drug list yet.</p>${can('drug.import') ? html`<a class="btn" href="#/import">Upload drug list</a>` : ''}</div>`}`;
  }
  function drugTable() {
    var t = today(), soon = dayKey(Date.now() + 90 * 864e5), q = UI.q.drugs || '', f = UI.drugFilter, edit = can('drug.stock');
    var l = (q ? drugHits(q) : all('drug').filter(function (d) { return d.active; })).filter(function (d) { return f === 'all' || (f === 'soon' ? d.expiry && d.expiry >= t && d.expiry <= soon : CORE.drugStatus(d, t) === f); }).sort(function (a, b) { return (a.category || 'zz').localeCompare(b.category || 'zz') || a.name.localeCompare(b.name) || a.strength.localeCompare(b.strength); }), last = null;
    if (!l.length) return html`<div class="empty"><p>${q ? 'No drug here matches “' + q + '”.' : 'Nothing in this group.'}</p></div>`;
    return html`<ul class="druglist">${l.map(function (d) { var h = d.category !== last ? html`<li class="cat"><h2>${d.category || 'Other'}</h2></li>` : ''; last = d.category; return html`${h}<li class="drug"><div><b>${d.name}</b> ${d.strength}<small>${[d.form, d.expiry && 'expires ' + dmy(d.expiry), d.note].filter(Boolean).join(', ')}</small></div>${stockTag(d)}${edit ? html`<div class="ia"><button class="btn quiet sm" data-act="stock" data-id="${d.id}">Change stock</button><button class="btn quiet sm" data-act="drugedit" data-id="${d.id}">Edit</button></div>` : ''}</li>`; })}</ul>`;
  }
  function drugModal(id) { var d = id ? get('drug', id) : {}, cats = Array.from(new Set(all('drug').map(function (x) { return x.category; }).filter(Boolean))); openModal(html`<h2>${id ? 'Edit drug' : 'Add one drug'}</h2><form data-form="drug" data-id="${id || ''}"><div class="grid">${field('Drug name', 'name', { req: 1, value: d.name, cls: 'wide' })}${field('Strength', 'strength', { value: d.strength, ph: '500 mg' })}${field('Form', 'form', { value: d.form, ph: 'Tablet' })}${field('Type', 'category', { value: d.category, ph: 'Antibiotic', list: 'cats' })}${field('Counted in', 'unit', { value: d.unit, ph: 'tablets' })}${id ? '' : field('Quantity in stock', 'stock', { type: 'number', mode: 'numeric', min: 0, req: 1 })}${field('Warn when below', 'reorder', { type: 'number', mode: 'numeric', min: 0, value: d.reorder })}${field('Expiry date', 'expiry', { type: 'date', value: d.expiry })}${field('Note', 'note', { value: d.note, cls: 'wide' })}</div><datalist id="cats">${cats.map(function (c) { return html`<option value="${c}">`; })}</datalist><div class="actions"><button class="btn">Save drug</button><button type="button" class="btn quiet" data-act="close">Cancel</button>${id ? html`<button type="button" class="btn quiet danger" data-act="drugoff" data-id="${id}">Take off the list</button>` : ''}</div></form>`); }
  function stockModal(id) { var d = get('drug', id); openModal(html`<h2>Change stock</h2><p><b>${dname(d)}</b>, ${d.stock} ${d.unit} now</p><form data-form="stock" data-id="${id}">${pick('What happened?', 'mode', [['in', 'New stock arrived'], ['out', 'Damaged, expired or removed'], ['set', 'I counted the shelf']], 'in')}${field('Quantity', 'qty', { type: 'number', mode: 'numeric', min: 0, req: 1, unit: d.unit })}<div class="actions"><button class="btn">Save stock</button><button type="button" class="btn quiet" data-act="close">Cancel</button></div></form>`); }
  function importPage() {
    var m = UI.imp;
    if (!m) return html`<div class="head"><h1>Upload drug list</h1></div><div class="sheet"><p>Use an Excel (.xlsx) or CSV file with one drug on each row. Doctors see the new stock straight after you save it.</p><p><button class="btn quiet" data-act="template">Download the template</button></p><label class="drop" id="drop"><input type="file" id="file" accept=".xlsx,.csv,.txt,.tsv"><b>Choose a file</b><span>or drop it here</span></label><form data-form="paste">${field('Or paste rows copied from Excel or Google Sheets', 'text', { area: 4, hint: 'Include the row of headings.' })}<button class="btn quiet">Check pasted rows</button></form><h2>Headings it understands</h2><p>Drug name, Strength, Form, Category, Quantity, Unit, Reorder level, Expiry date, Notes. Only the drug name and quantity are essential.</p></div>`;
    var good = m.rows.filter(function (r) { return !r.bad; }), keys = {}; all('drug').forEach(function (d) { keys[CORE.drugKey(d)] = d; });
    return html`<div class="head"><h1>Check before saving</h1></div><p>${plural(good.length, 'drug')} ready from ${m.name}${m.rows.length > good.length ? '. ' + plural(m.rows.length - good.length, 'row') + ' will be left out' : ''}.</p><form data-form="import">${pick('For drugs already on the list', 'mode', [['set', 'Replace the quantity (this is a full count)'], ['add', 'Add to the quantity (this is a new delivery)']], 'set')}<div class="actions"><button class="btn big" ${good.length ? '' : new Safe('disabled')}>Save ${plural(good.length, 'drug')}</button><button type="button" class="btn quiet" data-act="impreset">Choose another file</button></div></form>
    <div class="scroll"><table class="tbl"><thead><tr><th>Row</th><th>Drug</th><th>Type</th><th class="n">Quantity</th><th>Expiry</th><th>Check</th></tr></thead><tbody>${m.rows.slice(0, 400).map(function (r) { var d = r.drug, ex = keys[CORE.drugKey(d)]; return html`<tr class="${r.bad ? 'bad' : ''}"><td>${r.line}</td><td>${dname(d) || '(blank)'}</td><td>${d.category}</td><td class="n">${d.stock} ${d.unit}</td><td>${dmy(d.expiry)}</td><td>${r.bad ? 'Left out: ' + r.bad : r.warn.concat(ex ? 'On the list, ' + ex.stock + ' now' : 'New').join('. ')}</td></tr>`; })}</tbody></table></div>`;
  }
  function loadRows(p, name) { p.then(function (rows) { UI.imp = { name: name, rows: DrugImport.toDrugs(rows, Store.newId) }; render(); scrollTo(0, 0); }).catch(function (e) { toast(e.message || 'That file could not be read.', true); }); }

  /* ---------- reports ---------- */
  function tally(list) { var m = {}; list.forEach(function (x) { m[x] = (m[x] || 0) + 1; }); return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); }); }
  function reports() {
    var day = UI.day || today(), vs = all('visit').filter(inClinic), days = Array.from(new Set(vs.map(function (v) { return dayKey(v.started); }).concat(today()))).sort().reverse(), on = vs.filter(function (v) { return day === 'all' || dayKey(v.started) === day; });
    var dx = tally([].concat.apply([], on.map(function (v) { return v.consult ? v.consult.diagnoses : []; }))), rx = {}, ts = {}, last = days.slice(0, 7).reverse();
    on.forEach(function (v) { v.rx.forEach(function (r) { if (r.status === 'given') rx[r.name] = (rx[r.name] || 0) + r.given; }); v.tests.forEach(function (t) { if (t.status === 'cancelled') return; var x = ts[t.name] = ts[t.name] || [0, 0, 0]; x[0]++; if (t.status === 'done') x[1]++; if (t.flag === 'abnormal') x[2]++; }); });
    var cnt = function (f) { return on.filter(f).length; }, cl = Object.keys(CORE.CLINICS).filter(function (k) { return CORE.seesClinic(St.user, k) && (UI.clinic === 'all' || UI.clinic === k); });
    return html`<div class="head"><h1>Clinic report</h1><div class="btns"><button class="btn quiet" data-act="printpage">Print</button><button class="btn quiet" data-act="csv">Download as CSV</button></div></div><div class="inline day">${field('Day', 'day', { options: [['all', 'Whole camp']].concat(days.map(function (d) { return [d, dayName(d + 'T12:00') + (d === today() ? '' : '')]; })), value: day })}</div>
    <div class="scroll"><table class="tbl big"><thead><tr><th>Clinic</th><th class="n">Visits</th><th class="n">Treated, back to camp</th><th class="n">Observation</th><th class="n">Referred</th><th class="n">Left unseen</th><th class="n">Still open</th></tr></thead><tbody>${cl.concat(cl.length > 1 ? ['all'] : []).map(function (k) { var c = function (f) { return cnt(function (v) { return (k === 'all' || v.clinic === k) && f(v); }); }, o = function (t) { return c(function (v) { return v.outcome && v.outcome.type === t; }); }; return html`<tr class="${k === 'all' ? 'total' : ''}"><td>${k === 'all' ? 'All clinics' : html`${tent(k)}${CORE.CLINICS[k].name}`}</td><td class="n">${c(function () { return true; })}</td><td class="n">${o('home')}</td><td class="n">${o('observe')}</td><td class="n">${o('refer')}</td><td class="n">${o('left')}</td><td class="n">${c(function (v) { return !v.outcome; })}</td></tr>`; })}</tbody></table></div>
    <h2>Illnesses to watch, day by day</h2><p class="hint">A sudden rise in one row, such as gastroenteritis, is worth telling the camp organisers about early.</p><div class="scroll"><table class="tbl"><thead><tr><th>Diagnosis</th>${last.map(function (d) { return html`<th class="n">${new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</th>`; })}</tr></thead><tbody>${C.watch.map(function (w) { return html`<tr><td>${w}</td>${last.map(function (d) { return html`<td class="n">${vs.filter(function (v) { return dayKey(v.started) === d && v.consult && v.consult.diagnoses.indexOf(w) >= 0; }).length || '–'}</td>`; })}</tr>`; })}</tbody></table></div>
    <div class="cols"><div><h2>Diagnoses</h2>${tab2(dx, 'No diagnoses recorded.')}</div><div><h2>Investigations</h2>${Object.keys(ts).length ? html`<table class="tbl"><thead><tr><th>Test</th><th class="n">Asked</th><th class="n">Done</th><th class="n">Abnormal</th></tr></thead><tbody>${Object.keys(ts).sort().map(function (k) { return html`<tr><td>${k}</td>${ts[k].map(function (n) { return html`<td class="n">${n}</td>`; })}</tr>`; })}</tbody></table>` : html`<p class="none">No tests requested.</p>`}</div><div><h2>Medicines given</h2>${tab2(Object.keys(rx).map(function (k) { return [k, rx[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), 'Nothing dispensed.')}</div></div>
    <h2>Download by unit</h2><p class="hint">Each CSV covers only the data entered by that unit, for the day selected above.</p><div class="btns">${[['nursing', 'Nursing / Triage'], ['doctor', 'Consultations'], ['physio', 'Physiotherapy'], ['lab', 'Laboratory'], ['pharmacy', 'Pharmacy']].map(function (u) { return html`<button class="btn quiet" data-act="csvunit" data-k="${u[0]}">${u[1]}</button>`; })}</div>`;
  }
  function tab2(l, none) { return l.length ? html`<table class="tbl"><tbody>${l.map(function (r) { return html`<tr><td>${r[0]}</td><td class="n">${r[1]}</td></tr>`; })}</tbody></table>` : html`<p class="none">${none}</p>`; }
  function download(name, text) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
  function csvLine(a) { return a.map(function (x) { x = x == null ? '' : String(x); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; }).join(','); }
  function exportCsv() {
    var day = UI.day || today(), l = all('visit').filter(inClinic).filter(function (v) { return day === 'all' || dayKey(v.started) === day; }).sort(function (a, b) { return a.started - b.started; });
    download('ivc-clinic-visits-' + (day === 'all' ? 'whole-camp' : day) + '.csv', [csvLine(['Patient number', 'Name', 'Sex', 'Age', 'Clinic', 'Category', 'Arrived', 'Urgency', 'Complaint', 'Diagnosis', 'Investigations', 'Prescription', 'Management', 'Outcome'])].concat(l.map(function (v) { var p = get('patient', v.patientId) || {}; return csvLine([p.no, p.name, p.sex, p.name && CORE.ageText(p), CORE.CLINICS[v.clinic].name, p.category, dayKey(v.started) + ' ' + clock(v.started), CORE.URGENCY[v.urgency], v.complaint, v.consult && v.consult.diagnoses.join('; '), v.tests.filter(function (t) { return t.status !== 'cancelled'; }).map(function (t) { return t.name + ': ' + (t.value || 'waiting'); }).join('; '), v.rx.filter(function (r) { return r.status !== 'cancelled'; }).map(function (r) { return r.name + ' (' + (r.given ? r.given + ' given' : r.status) + ')'; }).join('; '), v.consult && v.consult.plan, v.outcome && CORE.OUTCOMES[v.outcome.type]]); })).join('\r\n'));
  }

  function exportCsvUnit(unit) {
    var day = UI.day || today(), vs = all('visit').filter(inClinic).filter(function (v) { return day === 'all' || dayKey(v.started) === day; }).sort(function (a, b) { return a.started - b.started; });
    var tag = day === 'all' ? 'whole-camp' : day, name, rows;
    if (unit === 'nursing') {
      name = 'nursing-triage-' + tag + '.csv';
      rows = [csvLine(['Patient No.', 'Name', 'Sex', 'Age', 'Clinic', 'Date', 'Time', 'Temp (°C)', 'BP (mmHg)', 'Pulse (/min)', 'Breathing (/min)', 'SpO2 (%)', 'Weight (kg)', 'Blood sugar (mg/dL)', 'Urgency', "Nurse's note"])];
      vs.forEach(function (v) { var p = get('patient', v.patientId) || {}; v.vitals.forEach(function (r) { rows.push(csvLine([p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[v.clinic] && CORE.CLINICS[v.clinic].name, dayKey(r.at), clock(r.at), r.temp, r.sys != null ? r.sys + '/' + r.dia : '', r.pulse, r.rr, r.spo2, r.weight, r.rbs, CORE.URGENCY[v.urgency], r.note])); }); });
    } else if (unit === 'doctor') {
      name = 'consultation-' + tag + '.csv';
      rows = [csvLine(['Patient No.', 'Name', 'Sex', 'Age', 'Clinic', 'Date', 'Arrived', 'Complaint', 'Diagnosis', 'History', 'Examination', 'Management', 'Outcome', 'Referred to'])];
      vs.filter(function (v) { return v.consult; }).forEach(function (v) { var p = get('patient', v.patientId) || {}, c = v.consult, o = v.outcome || {}; rows.push(csvLine([p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[v.clinic] && CORE.CLINICS[v.clinic].name, dayKey(v.started), clock(v.started), v.complaint, c.diagnoses.join('; '), c.history, c.exam, c.plan, o.type && CORE.OUTCOMES[o.type], o.referTo])); });
    } else if (unit === 'physio') {
      name = 'physiotherapy-' + tag + '.csv';
      rows = [csvLine(['Patient No.', 'Name', 'Sex', 'Age', 'Clinic', 'Date', 'Time', 'Complaint', 'Assessment', 'Modalities', 'Session notes', 'Home exercises', 'Recommendation', 'Physio'])];
      vs.filter(function (v) { return v.physio; }).forEach(function (v) { var p = get('patient', v.patientId) || {}, ph = v.physio; rows.push(csvLine([p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[v.clinic] && CORE.CLINICS[v.clinic].name, dayKey(v.started), clock(ph.at), v.complaint, ph.assessment, (ph.modalities || []).join('; '), ph.treatNotes, ph.homeEx, CORE.PHYSIO_REC[ph.recommendation] || ph.recommendation, ph.by])); });
    } else if (unit === 'lab') {
      name = 'laboratory-' + tag + '.csv';
      rows = [csvLine(['Patient No.', 'Name', 'Sex', 'Age', 'Clinic', 'Date', 'Test', 'Result', 'Flag', 'Requested by', 'Done by'])];
      vs.forEach(function (v) { var p = get('patient', v.patientId) || {}; v.tests.filter(function (t) { return t.status !== 'cancelled'; }).forEach(function (t) { rows.push(csvLine([p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[v.clinic] && CORE.CLINICS[v.clinic].name, dayKey(v.started), t.name, t.value || '', t.flag || '', t.by, t.doneBy || ''])); }); });
    } else if (unit === 'pharmacy') {
      name = 'pharmacy-' + tag + '.csv';
      rows = [csvLine(['Patient No.', 'Name', 'Sex', 'Age', 'Clinic', 'Date', 'Drug', 'Dose', 'Frequency', 'Duration', 'Qty given', 'Status', 'Prescribed by'])];
      vs.forEach(function (v) { var p = get('patient', v.patientId) || {}; v.rx.filter(function (r) { return r.status !== 'cancelled'; }).forEach(function (r) { rows.push(csvLine([p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[v.clinic] && CORE.CLINICS[v.clinic].name, dayKey(v.started), r.name, r.dose, r.freq, r.days, r.given || '', RXS[r.status] && RXS[r.status][1], r.by])); }); });
    }
    if (rows) download(name, rows.join('\r\n'));
  }

  /* ---------- staff ---------- */
  function staff() {
    if (!UI.staff) { Store.request({ action: 'staff.list', token: St.token }).then(function (r) { UI.staff = r.ok ? r.staff : { error: r.error }; if (route()[0] === 'staff') render(); }); return html`<div class="head"><h1>Staff</h1></div><p class="none">Loading staff…</p>`; }
    if (UI.staff.error) return html`<div class="head"><h1>Staff</h1></div><div class="empty"><p>${UI.staff.error}</p><button class="btn quiet" data-act="staffreload">Try again</button></div>`;
    return html`<div class="head"><h1>Staff</h1><button class="btn" data-act="staffedit">${icon('add')}Add staff</button></div><p class="hint">Doctors, nurses and desk staff see only the clinic you assign them to. Laboratory and pharmacy serve all three.</p><div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Clinic</th><th></th></tr></thead><tbody>${UI.staff.slice().sort(function (a, b) { return b.active - a.active || a.name.localeCompare(b.name); }).map(function (s) { return html`<tr class="${s.active ? '' : 'off'}"><td>${s.name}${s.active ? '' : ' (stopped)'}</td><td>${s.username}</td><td>${CORE.ROLES[s.role]}</td><td>${s.clinic === 'all' ? 'All' : Array.isArray(s.clinic) ? s.clinic.map(function(k) { return CORE.CLINICS[k] ? CORE.CLINICS[k].short : k; }).join(', ') : (CORE.CLINICS[s.clinic] ? CORE.CLINICS[s.clinic].name : s.clinic)}</td><td><button class="btn quiet sm" data-act="staffedit" data-id="${s.id}">Edit</button></td></tr>`; })}</tbody></table></div>`;
  }
  function staffModal(id) {
    var s = id ? UI.staff.find(function (x) { return x.id === id; }) : { role: 'doctor', clinic: [], active: true };
    var autoAllRole = ['lab', 'pharmacy', 'admin'].indexOf(s.role) >= 0;
    var clinicVal = s.clinic === 'all' ? ['male', 'female', 'kiddie'] : Array.isArray(s.clinic) ? s.clinic : (s.clinic ? [s.clinic] : []);
    openModal(html`<h2>${id ? 'Edit ' + s.name : 'Add staff'}</h2><form data-form="staff" data-id="${id || ''}">${field('Full name', 'name', { req: 1, value: s.name, cap: 1 })}${field('Email address', 'username', { req: 1, type: 'email', value: s.username, hint: 'Their email address — this is what they use to sign in.' })}${pick('Role', 'role', Object.keys(CORE.ROLES).map(function (k) { return [k, CORE.ROLES[k]]; }), s.role)}${autoAllRole ? '' : pick('Clinics', 'clinic', Object.keys(CORE.CLINICS).map(function (k) { return [k, CORE.CLINICS[k].name]; }), clinicVal, { cls: 'staffclinic' })}${field(id ? 'New passcode (leave empty to keep the old one)' : 'Starter passcode', 'passcode', { req: !id, hint: 'At least 6 characters. They choose their own when they first sign in.' })}${id ? html`<label class="check"><input type="checkbox" name="active" ${s.active ? new Safe('checked') : ''}>Can sign in</label>` : ''}<p class="err" role="alert"></p><div class="actions"><button class="btn">Save</button><button type="button" class="btn quiet" data-act="close">Cancel</button></div></form>`);
  }

  /* ---------- print ---------- */
  function printDoc(k, id) {
    var v = get('visit', id), p = get('patient', v.patientId), c = v.consult || { diagnoses: [] }, o = v.outcome || {}, r = v.vitals[v.vitals.length - 1], ref = k === 'refer';
    var line = function (a, b) { return b ? html`<tr><th>${a}</th><td>${b}</td></tr>` : ''; };
    $('#print').innerHTML = html`<h1>MSSN B-Zone IVC Clinic</h1><p>${C.event}, ${C.centre}</p><h2>${ref ? 'Referral letter' : 'Visit summary'}</h2><p>${when(Date.now()).replace('Today', dmy(today()))}</p>${ref ? html`<p>To: <b>${o.referTo}</b></p><p>Dear Doctor,</p><p>Please see and continue the care of this patient.</p>` : ''}<table>${line('Patient', p.name + ' (' + p.no + ')')}${line('Sex and age', sexAge(p) + (p.pregnant ? ', pregnant' : ''))}${line('Phone', p.phone)}${line('Guardian', p.guardian && p.guardian + ' ' + p.guardianPhone)}${line('Allergies', p.allergies || 'Not recorded')}${line('Known conditions', p.conditions.join(', '))}${line('Regular medicines', p.meds)}${line('Seen', when(v.started).replace('Today', dmy(dayKey(v.started))))}${line('Complaint', v.complaint)}${line('Vital signs', r && [r.temp && 'Temp ' + r.temp + '°C', r.sys && 'BP ' + r.sys + '/' + r.dia, r.pulse && 'Pulse ' + r.pulse, r.rr && 'Breathing ' + r.rr, r.spo2 && 'SpO₂ ' + r.spo2 + '%', r.weight && 'Weight ' + r.weight + ' kg', r.rbs && 'Blood sugar ' + r.rbs + ' mg/dL'].filter(Boolean).join(', '))}${line('History', c.history)}${line('Examination', c.exam)}${line('Investigations', v.tests.filter(function (t) { return t.status !== 'cancelled'; }).map(function (t) { return t.name + ': ' + (t.value || 'result not ready'); }).join('; '))}${line('Diagnosis', c.diagnoses.join(', '))}${line('Management', c.plan)}${line('Medicines', v.rx.filter(function (x) { return x.status !== 'cancelled'; }).map(function (x) { return x.name + ', ' + rxLine(x) + ' (' + RXS[x.status][1].toLowerCase() + (x.given ? ' ' + x.given : '') + ')'; }).join('; '))}${line('Outcome', o.type && CORE.OUTCOMES[o.type])}${ref ? line('Reason for referral', o.referWhy) : ''}${line('Advice', o.advice)}${line('Review', o.review)}</table><p class="sign">Doctor: ${o.by || c.by || ''}<br><br>Signature: ______________________</p>`.x;
    document.body.classList.add('printdoc'); window.print();
  }
  window.addEventListener('afterprint', function () { document.body.classList.remove('printdoc'); $('#print').innerHTML = ''; });

  /* ---------- render ---------- */
  function openModal(b) { modal.innerHTML = b.x; if (!modal.open) modal.showModal(); }
  modal.addEventListener('close', function () { modal.innerHTML = ''; if (UI.stale) render(); });
  function render() {
    UI.stale = false; if (!St.user) { UI.staff = null; app.innerHTML = signIn().x; document.title = 'IVC Clinic Records'; return; }
    if (St.user.mustChange) { app.innerHTML = newPass(true).x; return; }
    if (typeof St.user.clinic === 'string' && St.user.clinic !== 'all') UI.clinic = St.user.clinic;
    var r = route(), k = r[0], allowed = nav().map(function (n) { return n[0]; }), pages = { queue: queue, new: function () { return register(); }, edit: register, patients: patients, patient: patient, visit: visit, lab: lab, dispense: dispense, drugs: drugs, import: importPage, reports: reports, staff: staff };
    var ok = allowed.indexOf(k) >= 0 || k === 'visit' || k === 'patient' || (k === 'edit' && can('patient.save')) || (k === 'import' && can('drug.import'));
    if (!pages[k] || !ok) { location.replace('#/' + allowed[0]); return; }
    app.innerHTML = frame(pages[k](r[1]), k).x;
    document.title = (NAV.find(function (n) { return n[0] === k; }) || [0, k === 'visit' ? 'Visit' : 'Patient'])[1] + ' | IVC Clinic';
    app.querySelectorAll('form[data-draft]').forEach(function (f) { var d = UI.drafts[f.dataset.draft]; if (d) fill(f, d); });
    wireRegister(); wireRx(); wireDrop();
  }
  /* New information never redraws the page under someone who is typing. */
  function busy() { var a = document.activeElement; return modal.open || (a && app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); }
  Store.on(function (why) {
    if (why === 'user') { UI.drafts = {}; UI.stage = null; UI.qday = 'today'; UI.clinic = 'all'; UI.rx = null; UI.q = {}; UI.staff = null; UI.edit = null; UI.imp = null; if (modal.open) modal.close(); return render(); }
    if (why === 'failed') toast('The clinic record refused an entry. Tap the status at the top to see why.', true);
    if (why === 'data' || St.expired !== UI.wasExpired) { UI.wasExpired = St.expired; if (busy()) UI.stale = true; else render(); }
    var b = $('#sync'); if (b && St.user) b.outerHTML = statusBtn().x;
  });
  document.addEventListener('focusout', function () { setTimeout(function () { if (UI.stale && !busy()) render(); }, 500); });
  setInterval(function () { if (St.user && route()[0] === 'queue' && !busy()) render(); }, 60000);
  window.addEventListener('hashchange', function () { UI.edit = null; UI.rx = null; UI.q.rx = ''; render(); scrollTo(0, 0); var m = $('#main'); if (m) m.focus({ preventScroll: true }); });
  window.addEventListener('beforeunload', function (e) { if (Object.keys(UI.drafts).length) { e.preventDefault(); e.returnValue = ''; } });

  /* Saves the consultation if the doctor typed in it and then used another button. */
  function flushConsult(id) { var d = UI.drafts['con-' + id]; if (!d) return true; return saveConsult(id, d); }
  function saveConsult(id, o) { var ok = act('visit.consult', { visitId: id, consult: { history: o.history, exam: o.exam, plan: o.plan, diagnoses: (o.diagnoses || []).concat((o.other || '').split(';').map(function (x) { return x.trim(); }).filter(Boolean)) } }); if (ok) { delete UI.drafts['con-' + id]; UI.edit = null; } return ok; }

  document.addEventListener('input', function (e) {
    var t = e.target, f = t.closest && t.closest('form[data-draft]'); if (f) UI.drafts[f.dataset.draft] = read(f);
    if (t.dataset && t.dataset.live) { UI.q[t.dataset.live] = t.value; var box = $('#live-' + t.dataset.live); box.innerHTML = esc(t.dataset.live === 'patients' ? patientList() : t.dataset.live === 'drugs' ? drugTable() : rxHits(get('patient', t.dataset.p))); }
    if (t.name === 'day') { UI.day = t.value; t.blur(); render(); }
  });
  function wireDrop() { var z = $('#drop'); if (!z) return; $('#file').onchange = function () { if (this.files[0]) loadRows(DrugImport.read(this.files[0]), this.files[0].name); }; ['dragover', 'dragleave', 'drop'].forEach(function (n) { z.addEventListener(n, function (e) { e.preventDefault(); z.classList.toggle('over', n === 'dragover'); if (n === 'drop' && e.dataTransfer.files[0]) loadRows(DrugImport.read(e.dataTransfer.files[0]), e.dataTransfer.files[0].name); }); }); }

  var FORMS = {
    login: function (o, f) { var b = $('button', f); b.disabled = true; b.textContent = 'Signing in…'; Store.login(o.username, o.passcode).then(function (r) { if (!r.ok) { b.disabled = false; b.textContent = 'Sign in'; $('.err', f).textContent = r.error; } else if (modal.open) modal.close(); }); },
    passcode: function (o, f) { var b = $('button', f); b.disabled = true; Store.changePass(o.old, o.next).then(function (r) { b.disabled = false; if (r.ok) toast('Passcode saved'); else $('.err', f).textContent = r.error; }); },
    patient: function (o, f) {
      var id = f.dataset.id || Store.newId(), nw = !f.dataset.id, dk = f.dataset.draft; o.id = id; o.pregnant = o.sex === 'F' && o.pregnant;
      if (!act('patient.save', { patient: o }, nw ? '' : 'Changes saved')) return; delete UI.drafts[dk]; if (!nw) return go('patient/' + id);
      var vid = Store.newId(); if (!act('visit.start', { visit: { id: vid, patientId: id, clinic: o.clinic, complaint: o.complaint, urgency: o.urgency } }, o.name + ' is in the ' + CORE.CLINICS[o.clinic].name + ' queue')) return;
      go(St.user.role === 'desk' ? 'queue' : 'visit/' + vid);
    },
    start: function (o, f) { var vid = Store.newId(); if (act('visit.start', { visit: { id: vid, patientId: f.dataset.id, complaint: o.complaint, urgency: o.urgency } }, 'Added to the queue')) { modal.close(); go(St.user.role === 'desk' ? 'queue' : 'visit/' + vid); } },
    rxcustom: function (o, f) { if (!(o.name || '').trim()) return toast('Enter the drug name.', true); UI.rx = { v: f.dataset.id, name: o.name.trim() }; render(); var d = $('#f-dose'); if (d) d.focus({ preventScroll: true }); },
    vitals: function (o, f) { if (!['temp', 'sys', 'dia', 'pulse', 'rr', 'spo2', 'weight', 'rbs'].some(function (k) { return o[k] !== ''; })) return toast('Enter at least one reading.', true); if (!!o.sys !== !!o.dia) return toast('Enter both blood pressure numbers.', true); var u = o.urgency; delete o.urgency; if (act('visit.vitals', { visitId: f.dataset.id, vitals: o, urgency: u }, 'Vital signs saved')) { delete UI.drafts[f.dataset.draft]; UI.edit = null; render(); } },
    consult: function (o, f) { if (saveConsult(f.dataset.id, o)) { toast('Consultation saved'); render(); } },
    tests: function (o, f) { var l = o.tests.concat(o.other.trim() ? [o.other.trim()] : []); if (!l.length) return toast('Choose a test first.', true); if (!flushConsult(f.dataset.id)) return; if (act('visit.tests', { visitId: f.dataset.id, tests: l.map(function (n) { return { id: Store.newId(), name: n }; }) }, plural(l.length, 'test') + ' requested')) { delete UI.drafts[f.dataset.draft]; render(); } },
    result: function (o, f) { var v = get('visit', f.dataset.v), t = v.tests.find(function (x) { return x.id === f.dataset.t; }), d = testDef(t.name), val = o.imgdata || (d.type === 'number' ? o.num + ' ' + d.unit : o.value); if (!val) return toast('Enter a result or upload an image.', true); if (act('visit.result', { visitId: v.id, testId: t.id, value: val, flag: o.value === 'Positive' && d.type === 'posneg' || o.abn ? 'abnormal' : 'normal' }, 'Result saved')) { UI.stale = true; modal.close(); } },
    rx: function (o, f) {
      var r = UI.rx, d = r.drug && get('drug', r.drug), id = f.dataset.id; if (!flushConsult(id)) return;
      if (act('visit.rx', { visitId: id, items: [{ id: Store.newId(), drugId: d ? d.id : null, name: d ? dname(d) : r.name, unit: d ? d.unit : '', dose: o.dose, freq: o.freq, days: o.days ? plural(Number(o.days), 'day') : '', qty: o.qty, note: o.note, outside: !d, allergyOk: !!o.allergyOk }] }, 'Added to prescription')) { delete UI.drafts[f.dataset.draft]; UI.rx = null; UI.q.rx = ''; render(); var q = $('#rxq'); if (q) q.focus({ preventScroll: true }); }
    },
    outcome: function (o, f) {
      var id = f.dataset.id; if (!o.type) return toast('Choose what happens next.', true); if (UI.rx && UI.drafts['rx-' + id]) return toast('Finish adding the medicine first, or tap Change to drop it.', true); if (!flushConsult(id)) return; var v = get('visit', id);
      if (!v.consult || !v.consult.diagnoses.length) { toast('Add a diagnosis in the consultation first. A working diagnosis is fine.', true); UI.edit = { consult: id }; UI.drafts[f.dataset.draft] = o; render(); $('#s-consult').scrollIntoView(); return; }
      if (act('visit.outcome', { visitId: id, outcome: o }, 'Outcome saved')) { delete UI.drafts[f.dataset.draft]; UI.edit = null; render(); }
    },
    physio: function (o, f) { if (!o.assessment) return toast('Enter a physiotherapy diagnosis/assessment.', true); if (act('visit.physio', { visitId: f.dataset.id, physio: o }, 'Physiotherapy assessment saved')) { delete UI.drafts[f.dataset.draft]; UI.edit = null; render(); } },
    administer: function (o, f) { if (act('visit.administer', { visitId: f.dataset.v, rxId: f.dataset.r, admin: { note: o.note || '' } }, 'Dose recorded')) { UI.stale = true; modal.close(); } },
    note: function (o, f) { if (act('visit.note', { visitId: f.dataset.id, text: o.text }, 'Note added')) { delete UI.drafts[f.dataset.draft]; render(); } },
    dispense: function (o, f) { var v = get('visit', f.dataset.id), lines = v.rx.filter(function (r) { return r.status === 'pending' && ('g-' + r.id) in o; }).map(function (r) { return { rxId: r.id, status: o['g-' + r.id] ? 'given' : 'unavailable', qty: o['q-' + r.id] }; }); if (act('visit.dispense', { visitId: v.id, lines: lines }, 'Dispensing recorded')) { delete UI.drafts[f.dataset.draft]; render(); } },
    drug: function (o, f) { o.id = f.dataset.id || Store.newId(); if (act('drug.save', { drug: o }, 'Drug saved')) { UI.stale = true; modal.close(); } },
    stock: function (o, f) { var q = Number(o.qty), m = o.mode; if (act('drug.stock', { drugId: f.dataset.id, mode: m === 'set' ? 'set' : 'change', qty: m === 'out' ? -q : q, reason: { in: 'new stock', out: 'removed', set: 'counted' }[m] }, 'Stock saved')) { UI.stale = true; modal.close(); } },
    paste: function (o) { loadRows(Promise.resolve().then(function () { return DrugImport.csv(o.text); }), 'the pasted rows'); },
    import: function (o) { var g = UI.imp.rows.filter(function (r) { return !r.bad; }).map(function (r) { return r.drug; }); for (var i = 0; i < g.length; i += 50) if (!act('drug.import', { mode: o.mode, rows: g.slice(i, i + 50) })) return; UI.imp = null; toast(plural(g.length, 'drug') + ' saved'); go('drugs'); },
    staff: function (o, f) { var b = $('button.btn', f); b.disabled = true; if (['lab', 'pharmacy', 'admin'].indexOf(o.role) >= 0) o.clinic = 'all'; o.id = f.dataset.id; if (!o.id) { o.newId = Store.newId(); o.active = true; } Store.request({ action: 'staff.save', token: St.token, staff: o }).then(function (r) { b.disabled = false; if (!r.ok) return void ($('.err', f).textContent = r.error); UI.staff = r.staff || null; UI.stale = true; modal.close(); toast('Staff saved'); }); }
  };
  document.addEventListener('submit', function (e) { var f = e.target, k = f.dataset.form; if (!k) return; e.preventDefault(); if (document.activeElement) document.activeElement.blur(); FORMS[k](read(f), f); });

  var ACTS = {
    practice: function (b) { Store.login(b.dataset.u, 'practice'); }, clinic: function (b) { UI.clinic = b.dataset.k; render(); }, stage: function (b) { UI.stage = b.dataset.k; render(); }, qday: function (b) { UI.qday = b.dataset.k; render(); }, drugfilter: function (b) { UI.drugFilter = b.dataset.k; render(); },
    close: function () { modal.close(); }, syncnow: function () { Store.syncNow(); toast('Checking for updates'); }, cancelform: function () { delete UI.drafts['patient-' + ($('form[data-form=patient]').dataset.id || 'new')]; history.length > 1 ? history.back() : go('queue'); },
    edit: function (b) { if (b.dataset.drop) delete UI.drafts[b.dataset.drop]; UI.edit = {}; if (b.dataset.k) UI.edit[b.dataset.k] = b.dataset.id; render(); },
    result: function (b) { resultModal(b.dataset.v, b.dataset.t); }, testcancel: function (b) { if (act('visit.testCancel', { visitId: b.dataset.v, testId: b.dataset.t }, 'Test cancelled')) render(); }, rxcancel: function (b) { if (act('visit.rxCancel', { visitId: b.dataset.v, rxId: b.dataset.r }, 'Medicine cancelled')) render(); },
    rxpick: function (b) { UI.rx = { v: route()[1], drug: b.dataset.id }; render(); $('#f-dose').focus({ preventScroll: true }); }, rxoutside: function () { UI.rx = { v: route()[1], name: (UI.q.rx || '').trim() }; render(); $('#f-dose').focus({ preventScroll: true }); }, rxback: function () { delete UI.drafts['rx-' + UI.rx.v]; UI.rx = null; render(); $('#rxq').focus({ preventScroll: true }); },
    startvisit: function (b) { openModal(html`<h2>Start a new visit</h2><form data-form="start" data-id="${b.dataset.id}">${field('What is the problem?', 'complaint', { area: 3 })}${pick('How urgent?', 'urgency', [['routine', 'Routine'], ['urgent', 'Urgent'], ['emergency', 'Emergency']], 'routine', { cls: 'urg' })}<div class="actions"><button class="btn">Add to queue</button><button type="button" class="btn quiet" data-act="close">Cancel</button></div></form>`); },
    visitmenu: function (b) { var id = b.dataset.id, v = get('visit', id), u = St.user, full = ['admin', 'doctor', 'nurse'].indexOf(u.role) >= 0; openModal(html`<h2>This visit</h2><div class="menu">${full ? html`<button class="btn quiet" data-act="print" data-k="summary" data-id="${id}">Print visit summary</button>` : ''}<a class="btn quiet" href="#/patient/${v.patientId}" data-act="close">Open patient's record</a>${can('patient.save') ? html`<a class="btn quiet" href="#/edit/${v.patientId}" data-act="close">Edit patient's details</a>` : ''}${can('visit.transfer') && v.stage !== 'done' ? Object.keys(CORE.CLINICS).filter(function (k) { return k !== v.clinic; }).map(function (k) { return html`<button class="btn quiet" data-act="transfer" data-id="${id}" data-k="${k}">Move to ${CORE.CLINICS[k].name}</button>`; }) : ''}${can('visit.left') && !v.seen && v.stage !== 'done' ? html`<button class="btn quiet danger" data-act="left" data-id="${id}">Patient left before being seen</button>` : ''}</div><div class="actions"><button class="btn quiet" data-act="close">Close</button></div>`); },
    administer: function (b) { openModal(html`<h2>Record dose given</h2><form data-form="administer" data-v="${b.dataset.v}" data-r="${b.dataset.r}">${field('Note (optional)', 'note', { ph: 'e.g. IV running, 2nd dose, tolerated well' })}<div class="actions"><button class="btn">Record — ${clock(Date.now())}, ${St.user.name}</button><button type="button" class="btn quiet" data-act="close">Cancel</button></div></form>`); },
    physioRoute: function (b) { if (act('visit.physioRoute', { visitId: b.dataset.id }, 'Sent to physiotherapy')) render(); },
    transfer: function (b) { if (act('visit.transfer', { visitId: b.dataset.id, clinic: b.dataset.k }, 'Moved to ' + CORE.CLINICS[b.dataset.k].name)) { modal.close(); if (CORE.seesClinic(St.user, b.dataset.k)) render(); else go('queue'); } }, left: function (b) { if (act('visit.left', { visitId: b.dataset.id }, 'Visit closed')) { modal.close(); go('queue'); } },
    print: function (b) { if (modal.open) modal.close(); printDoc(b.dataset.k, b.dataset.id); }, printpage: function () { window.print(); }, csv: exportCsv, csvunit: function (b) { exportCsvUnit(b.dataset.k); },
    drugedit: function (b) { drugModal(b.dataset.id); }, stock: function (b) { stockModal(b.dataset.id); }, drugoff: function (b) { var d = get('drug', b.dataset.id); if (act('drug.save', { drug: Object.assign({}, d, { active: false }) }, 'Taken off the list. Upload or add it again to bring it back.')) { UI.stale = true; modal.close(); } },
    template: function () { download('ivc-drug-list-template.csv', 'Drug name,Strength,Form,Category,Quantity,Unit,Reorder level,Expiry date,Notes\r\nParacetamol,500 mg,Tablet,Pain and fever,1000,tablets,200,12/2027,\r\nArtemether/Lumefantrine,80/480 mg,Tablet,Antimalarial,240,tablets,60,30/06/2027,Example rows: replace with your own\r\n'); }, impreset: function () { UI.imp = null; render(); },
    staffedit: function (b) { staffModal(b.dataset.id); }, staffreload: function () { UI.staff = null; render(); },
    account: function () { var u = St.user, n = Store.mine().length, cl = u.clinic === 'all' ? 'all clinics' : Array.isArray(u.clinic) ? u.clinic.map(function (k) { return CORE.CLINICS[k] ? CORE.CLINICS[k].short : k; }).join(', ') : CORE.CLINICS[u.clinic] ? CORE.CLINICS[u.clinic].name : u.clinic; openModal(html`<h2>${u.name}</h2><p>${CORE.ROLES[u.role]}, ${cl}</p>${St.practice ? '' : html`<h3>Change passcode</h3>${passForm()}<hr>`}${n ? html`<p class="alert">${n} of your entries haven't reached the clinic record yet. They'll stay on this device and send when you sign in here again.</p>` : ''}<p class="hint">Signing out removes patient records from this device.</p><div class="actions"><button class="btn" data-act="signout">Sign out</button><button class="btn quiet" data-act="close">Close</button></div>`); },
    signout: function () { UI.drafts = {}; history.replaceState(null, '', location.pathname); Store.logout(); },
    relogin: function () { openModal(html`<h2>Sign in again</h2><form data-form="login">${field('Email address', 'username', { req: 1, type: 'email', value: St.user.username, ac: 'email' })}${field('Passcode', 'passcode', { req: 1, type: 'password', ac: 'current-password' })}<p class="err" role="alert"></p><button class="btn">Sign in</button></form>`); },
    sync: function () { var n = Store.mine().length; openModal(html`<h2>Saving</h2>${St.practice ? html`<p>Practice mode keeps nothing. Connect the Google backend to start keeping records.</p>` : html`<p>${n ? n + ' waiting to send. Keep this page open; they go on their own when the network returns.' : St.lastSync ? 'Everything you entered is in the clinic record. Last checked ' + clock(St.lastSync) + '.' : 'Connecting to the clinic record.'}</p>${St.problem ? html`<p class="alert">${St.problem}</p>` : ''}`}${St.failed.length ? html`<h3>Refused entries</h3><ul class="log">${St.failed.map(function (f) { var d = CORE.describe({ get: function (t, i) { return get(t, i) || (t === 'visit' ? { tests: [], rx: [] } : { name: '', no: '', conditions: [], age: 0 }); } }, f.op); return html`<li><p><b>${d.what}</b> ${d.patient}</p><p>${d.details}</p><p class="algw">${f.why}</p><div class="actions"><button class="btn sm" data-act="retry" data-id="${f.op.id}">Send again</button><button class="btn quiet sm" data-act="discard" data-id="${f.op.id}">Discard</button></div></li>`; })}</ul>` : ''}<div class="actions"><button class="btn" data-act="syncclose">Check now</button><button class="btn quiet" data-act="close">Close</button></div>`); },
    syncclose: function () { Store.syncNow(); modal.close(); }, retry: function (b) { Store.retryFailed(b.dataset.id); modal.close(); }, discard: function (b) { Store.discardFailed(b.dataset.id); modal.close(); }
  };
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b && ACTS[b.dataset.act]) { if (b.tagName !== 'A') e.preventDefault(); ACTS[b.dataset.act](b); } });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  Store.start();
})();
