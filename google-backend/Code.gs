/* MSSN B-Zone IVC Clinic: Google backend.
   1. Signed in as mssnbzoneclinic@gmail.com, paste this whole file into a new project at https://script.google.com
   2. Choose "setup" in the toolbar and press Run. Approve the access Google asks for.
   3. Open the execution log: it shows your sign-in details and the links to your Form and Sheet.
   4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
   5. Copy the web app URL into site/config.js

   How data is kept
   - Google Form: every entry is submitted as one form response. It is the permanent log and nothing in it is overwritten.
   - Google Sheet: "Form Responses" is Google's own copy of that log. The Patients, Visits and Drugs tabs
     hold the latest version of each record, which is what the app reads. Don't edit those tabs by hand.
   - rebuildFromForm() recreates those tabs from the Form if they are ever damaged. */

// The Form and Sheet must belong to this account. setup() stops if you are signed in as anyone else.
var CLINIC_ACCOUNT = 'mssnbzoneclinic@gmail.com';
var TITLE = 'MSSN B-Zone IVC Clinic records';
var QUESTIONS = ['What was recorded', 'Patient number', 'Patient name', 'Clinic', 'Details', 'Recorded by', 'Time', 'Record data (used by the app)', 'Check code'];
var TABS = {
  patient: { name: 'Patients', cols: ['Number', 'Name', 'Sex', 'Age', 'Clinic', 'Category', 'Camp tag', 'Phone', 'Hostel', 'State', 'Guardian', 'Guardian phone', 'Allergies', 'Conditions'],
    row: function (p) { return [p.no, p.name, p.sex, CORE.ageText(p), CORE.CLINICS[p.clinic].name, p.category, p.tag, p.phone, p.hostel, p.state, p.guardian, p.guardianPhone, p.allergies, p.conditions.join(', ')]; } },
  visit: { name: 'Visits', cols: ['Patient number', 'Patient', 'Clinic', 'Started', 'Urgency', 'Complaint', 'Diagnosis', 'Investigations and results', 'Prescription', 'Management', 'Outcome', 'Status'],
    row: function (v, db) {
      var p = db.get('patient', v.patientId) || {}, c = v.consult || {};
      return [p.no, p.name, CORE.CLINICS[v.clinic].name, stamp_(v.started), CORE.URGENCY[v.urgency], v.complaint, (c.diagnoses || []).join(', '),
        v.tests.filter(function (t) { return t.status !== 'cancelled'; }).map(function (t) { return t.name + ': ' + (t.value || 'waiting'); }).join('\n'),
        v.rx.filter(function (r) { return r.status !== 'cancelled'; }).map(function (r) { return [r.name, r.dose, r.freq, r.days].filter(String).join(', ') + ' [' + (r.status === 'given' ? r.given + ' given' : r.status) + ']'; }).join('\n'),
        c.plan || '', v.outcome ? CORE.OUTCOMES[v.outcome.type] + (v.outcome.referTo ? ': ' + v.outcome.referTo : '') : '', CORE.STAGES[v.stage]];
    } },
  drug: { name: 'Drugs', cols: ['Drug', 'Strength', 'Form', 'Category', 'In stock', 'Unit', 'Reorder level', 'Expiry', 'Listed'],
    row: function (d) { return [d.name, d.strength, d.form, d.category, d.stock, d.unit, d.reorder, d.expiry, d.active ? 'Yes' : 'No']; } }
};
var STAFF_COLS = ['ID', 'Username', 'Name', 'Role', 'Clinic', 'Active', 'Data (do not edit)'];

/* ---------------- run these from the script editor ---------------- */
function setup() {
  var who = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (who && who !== CLINIC_ACCOUNT) throw new Error('You are signed in as ' + who + '. Nothing was created. Open script.google.com in a private window, sign in as ' + CLINIC_ACCOUNT + ', and run setup there.');
  var P = PropertiesService.getScriptProperties();
  if (!P.getProperty('SECRET')) P.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!P.getProperty('SHEET')) P.setProperty('SHEET', SpreadsheetApp.create(TITLE).getId());
  var ss = SpreadsheetApp.openById(P.getProperty('SHEET'));
  if (!P.getProperty('FORM')) {
    var f = FormApp.create(TITLE);
    f.setDescription('Filled in automatically by the clinic app. Please do not share this link or fill it in by hand.');
    QUESTIONS.forEach(function (q, i) { (i === 4 || i === 7 ? f.addParagraphTextItem() : f.addTextItem()).setTitle(q); });
    f.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    P.setProperty('FORM', f.getId());
  }
  var form = FormApp.openById(P.getProperty('FORM'));
  if (form.setPublished) form.setPublished(true); // forms made by a script start unpublished since mid-2026
  form.setAcceptingResponses(true);
  Object.keys(TABS).forEach(function (k) { tab_(ss, TABS[k].name, ['ID', 'Rev'].concat(TABS[k].cols, 'Data (do not edit)')); });
  tab_(ss, 'Staff', STAFF_COLS);
  var be = backend_();
  if (!be.staff.all().length) { newLead_(be); } else Logger.log('Staff already set up. Run resetLeadPasscode if you are locked out.');
  Logger.log('Google Sheet: ' + ss.getUrl()); Logger.log('Google Form: ' + form.getEditUrl());
  Logger.log('Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone), then put the URL in site/config.js');
}
function resetLeadPasscode() { newLead_(backend_()); }
function newLead_(be) {
  var un = CLINIC_ACCOUNT.toLowerCase();
  var pass = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  var m = be.staff.all().filter(function (x) { return x.username === un || x.username === 'lead'; })[0] || { id: Utilities.getUuid() };
  m.username = un; m.name = 'Clinic lead'; m.role = 'admin'; m.clinic = 'all'; m.active = true;
  m.salt = Utilities.getUuid(); m.hash = be.hash(m.salt + pass); m.mustChange = true;
  be.staff.save(m); be.fails(un, 0);
  Logger.log('SIGN IN WITH  email: ' + un + '   passcode: ' + pass + '   (you will choose your own passcode straight away)');
}
function rebuildFromForm() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var P = PropertiesService.getScriptProperties(), be = backend_(), mem = CORE.memory(), skipped = 0;
    FormApp.openById(P.getProperty('FORM')).getResponses().forEach(function (r) {
      var a = r.getItemResponses().map(function (i) { return i.getResponse(); }), json = a[a.length - 2], code = a[a.length - 1];
      if (be.sign(String(json)) !== code) { skipped++; return; } // not written by the app
      try { var tx = CORE.overlay(mem.db); CORE.apply(tx, JSON.parse(json)); mem.commit(tx.changed); } catch (e) { skipped++; }
    });
    var ss = SpreadsheetApp.openById(P.getProperty('SHEET')), rev = Number(P.getProperty('REV') || 0) + 1, max = { male: 0, female: 0, kiddie: 0 };
    Object.keys(TABS).forEach(function (k) {
      var sh = ss.getSheetByName(TABS[k].name), rows = mem.db.all(k).map(function (o) { o.rev = rev; return line_(k, o, mem.db); });
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
      if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    });
    mem.db.all('patient').forEach(function (p) { Object.keys(max).forEach(function (c) { if (p.no.charAt(0) === CORE.CLINICS[c].prefix) max[c] = Math.max(max[c], Number(p.no.slice(2)) || 0); }); });
    Object.keys(max).forEach(function (c) { P.setProperty('NO_' + c, String(Math.max(max[c], Number(P.getProperty('NO_' + c) || 0)))); });
    SpreadsheetApp.flush(); P.setProperty('REV', String(rev)); CacheService.getScriptCache().put('REV', String(rev), 600);
    Logger.log('Rebuilt ' + mem.db.all('patient').length + ' patients, ' + mem.db.all('visit').length + ' visits, ' + mem.db.all('drug').length + ' drugs. Skipped ' + skipped + ' responses.');
  } finally { lock.releaseLock(); }
}

/* ---------------- called by the website ---------------- */
function doPost(e) {
  var out; try { out = CORE.handle(backend_(), JSON.parse(e.postData.contents)); } catch (err) { console.error(err); out = { ok: false, code: 'server', error: 'The clinic record could not be reached. Try again in a moment.' }; }
  if (out.detail) { console.error(out.detail); delete out.detail; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('The IVC clinic backend is running.'); }

/* ---------------- storage ---------------- */
function tab_(ss, name, head) {
  if (ss.getSheetByName(name)) return;
  var sh = ss.insertSheet(name); sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); sh.hideColumns(head.length);
}
function stamp_(t) { return Utilities.formatDate(new Date(t), 'Africa/Lagos', 'yyyy-MM-dd HH:mm'); }
// Text that starts like a formula is stored as plain text, so nothing typed in the app can run inside the Sheet.
function cell_(x) { x = x == null ? '' : String(x); return /^[=+\-@']/.test(x) ? "'" + x : x; }
function line_(k, o, db) { return [o.id, o.rev].concat(TABS[k].row(o, db).map(cell_), JSON.stringify(o)); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

function backend_() {
  // Google allows a limited number of property reads a day, and every phone checks for updates often, so
  // settings and the change counter are read from the cache and only fall back to properties.
  var P = PropertiesService.getScriptProperties(), C = CacheService.getScriptCache(), book, cache = {}, kept = C.get('props'), props = kept ? JSON.parse(kept) : null;
  if (!props || !props.SHEET || !props.FORM) { var all = P.getProperties(); props = { SHEET: all.SHEET, FORM: all.FORM, SECRET: all.SECRET }; if (props.SHEET && props.FORM) C.put('props', JSON.stringify(props), 21600); }
  if (!props.SHEET) throw new Error('Run setup first');
  var ss = function () { return book || (book = SpreadsheetApp.openById(props.SHEET)); };
  function load(k) {
    if (cache[k]) return cache[k];
    var sh = ss().getSheetByName(TABS[k].name), n = sh.getLastRow() - 1, w = TABS[k].cols.length + 3, t = { sh: sh, n: Math.max(0, n), by: {}, row: {} };
    if (n > 0) sh.getRange(2, w, n, 1).getValues().forEach(function (r, i) { if (!r[0]) return; var o = JSON.parse(r[0]); t.by[o.id] = o; t.row[o.id] = i + 2; });
    return (cache[k] = t);
  }
  var sign = function (x) { return hex_(Utilities.computeHmacSha256Signature(String(x), props.SECRET, Utilities.Charset.UTF_8)); };
  var staffRows;
  function staffAll() {
    if (staffRows) return staffRows;
    var hit = C.get('staff'); if (hit) return (staffRows = JSON.parse(hit));
    var sh = ss().getSheetByName('Staff'), n = sh.getLastRow() - 1;
    staffRows = n > 0 ? sh.getRange(2, 7, n, 1).getValues().filter(function (r) { return r[0]; }).map(function (r) { return JSON.parse(r[0]); }) : [];
    C.put('staff', JSON.stringify(staffRows), 300); return staffRows;
  }
  var db = {
    get: function (k, id) { var b = load(k).by; return Object.prototype.hasOwnProperty.call(b, id) ? b[id] : null; },
    all: function (k) { var b = load(k).by; return Object.keys(b).map(function (i) { return b[i]; }); },
    nextNo: function (c) { var n = Number(P.getProperty('NO_' + c) || 0) + 1; P.setProperty('NO_' + c, String(n)); return CORE.noFrom(c, n); }
  };
  return {
    now: function () { return Date.now(); }, db: db, sign: sign, hash: function (x) { for (var i = 0; i < 50; i++) x = sign(x); return x; },
    rev: function () { var r = C.get('REV'); if (r === null) { r = P.getProperty('REV') || '0'; C.put('REV', r, 600); } return Number(r); },
    lock: function (fn) { var l = LockService.getScriptLock(); if (!l.tryLock(25000)) { var e = new Error('The clinic is very busy. Your entry will be sent again shortly.'); e.code = 'busy'; e.ours = true; throw e; } try { cache = {}; staffRows = null; C.remove('staff'); return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } },
    logOp: function (op, d) {
      var form = FormApp.openById(props.FORM), items = form.getItems(), json = JSON.stringify(op), r = form.createResponse();
      [d.what, d.patientNo, d.patient, d.clinic, d.details, op.by.name + ' (' + CORE.ROLES[op.by.role] + ')', stamp_(op.at), json, sign(json)].forEach(function (a, i) {
        r.withItemResponse((i === 4 || i === 7 ? items[i].asParagraphTextItem() : items[i].asTextItem()).createResponse(String(a == null ? '' : a)));
      });
      r.submit();
    },
    commit: function (changed) {
      var rev = Number(P.getProperty('REV') || 0) + 1;
      changed.forEach(function (c) {
        var k = c[0], o = c[1], t = load(k); o.rev = rev; t.by[o.id] = o; if (!t.row[o.id]) t.row[o.id] = ++t.n + 1;
        if (t.row[o.id] > t.sh.getMaxRows()) t.sh.insertRowsAfter(t.sh.getMaxRows(), 500);
        var L = line_(k, o, db); t.sh.getRange(t.row[o.id], 1, 1, L.length).setValues([L]);
      });
      SpreadsheetApp.flush(); P.setProperty('REV', String(rev)); C.put('REV', String(rev), 600); // written last, so a reader never skips a half-saved entry
    },
    staff: { all: staffAll, save: function (m) {
      var all = staffAll(), i = all.map(function (x) { return x.id; }).indexOf(m.id); if (i < 0) { all.push(m); i = all.length - 1; } else all[i] = m;
      var clinicDisp = Array.isArray(m.clinic) ? m.clinic.map(function(k) { return (CORE.CLINICS[k] || {}).name || k; }).join(', ') : m.clinic;
      ss().getSheetByName('Staff').getRange(i + 2, 1, 1, 7).setValues([[m.id, m.username, cell_(m.name), CORE.ROLES[m.role], clinicDisp, m.active ? 'Yes' : 'No', JSON.stringify(m)]]); C.remove('staff');
    } },
    fails: function (u, n) { var k = 'f_' + sign(u).slice(0, 20); if (n === undefined) return Number(C.get(k) || 0); if (n) C.put(k, String(n), 600); else C.remove(k); return n; }
  };
}

/* ================= shared clinic rules (same file as site/core.js) ================= */
/* Clinic rules shared by the website and the Google backend.
   Every change (register, vitals, prescription, dispensing...) is an "operation" that runs
   through apply() here. Running the same operation twice has no extra effect, so a retry
   on a bad network can never dispense a drug or record a note twice. */
var CORE = (function () {
  'use strict';

  var CLINICS = { male: { name: 'Male Clinic', short: 'Male', prefix: 'M' }, female: { name: 'Female Clinic', short: 'Female', prefix: 'F' }, kiddie: { name: 'Kiddie Clinic', short: 'Kiddie', prefix: 'K' } };
  var ROLES = { admin: 'Clinic lead', doctor: 'Doctor', nurse: 'Nurse', physio: 'Physiotherapist', desk: 'Records desk', lab: 'Laboratory', pharmacy: 'Pharmacy' };
  var STAGES = { triage: 'Waiting for nurse', doctor: 'Waiting for doctor', physio: 'At physiotherapy', lab: 'At the lab', pharmacy: 'At pharmacy', observe: 'Under observation', done: 'Finished' };
  var OUTCOMES = { home: 'Treated, back to camp', observe: 'Keep under observation', refer: 'Refer to hospital', left: 'Left before being seen' };
  var URGENCY = { emergency: 'Emergency', urgent: 'Urgent', routine: 'Routine' };

  // Who may do what. The clinic lead (admin) may do everything.
  var PERM = {
    'patient.save': ['desk'], 'visit.start': ['desk'], 'visit.transfer': ['desk', 'nurse', 'doctor'], 'visit.left': ['desk', 'nurse', 'doctor'],
    'visit.vitals': ['nurse', 'doctor'], 'visit.note': ['nurse', 'doctor', 'physio'],
    'visit.physioRoute': ['desk', 'nurse', 'doctor'], 'visit.physio': ['physio'],
    'visit.consult': ['doctor'], 'visit.tests': ['doctor'], 'visit.testCancel': ['doctor'], 'visit.rx': ['doctor'], 'visit.rxCancel': ['doctor'], 'visit.outcome': ['doctor'],
    'visit.result': ['lab', 'nurse', 'doctor'], 'visit.dispense': ['pharmacy'], 'visit.administer': ['nurse', 'doctor'],
    'drug.save': ['pharmacy'], 'drug.stock': ['pharmacy'], 'drug.import': ['pharmacy']
  };
  function can(user, type) { return !!user && !!PERM[type] && (user.role === 'admin' || PERM[type].indexOf(user.role) >= 0); }
  function seesClinic(user, clinic) { if (!user) return false; if (user.clinic === 'all') return true; if (Array.isArray(user.clinic)) return user.clinic.indexOf(clinic) >= 0; return user.clinic === clinic; }

  var PHYSIO_REC = { doctor: 'Return to doctor', continue: 'More physio sessions needed', home: 'Back to camp', refer: 'Refer to hospital' };

  function fail(msg, code) { var e = new Error(msg); e.code = code || 'rejected'; e.ours = true; throw e; }
  function s(x, max) { return x == null ? '' : String(x).replace(/\u0000/g, '').trim().slice(0, max || 200); }
  function num(x, lo, hi) { if (x === '' || x == null) return null; var n = Number(x); return isFinite(n) && n >= lo && n <= hi ? n : null; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function list(x) { return Array.isArray(x) ? x : []; }
  function needId(x) { x = s(x, 60); if (!/^[\w-]{4,60}$/.test(x)) fail('This entry has no valid reference.'); return x; }
  function drugKey(d) { return [d.name, d.strength, d.form].map(function (x) { return s(x).toLowerCase().replace(/\s+/g, ''); }).join('|'); }

  function stageOf(v) {
    var pendingTests = v.tests.some(function (t) { return t.status === 'requested'; });
    var pendingRx = v.rx.some(function (r) { return r.status === 'pending'; });
    if (v.outcome && v.outcome.type === 'left') return 'done';
    if (!v.outcome) {
      if (pendingTests) return 'lab';
      if (v.physioRoute === 'pending') return 'physio';
      return v.vitals.length || v.seen || v.tests.length || v.rx.length || v.urgency === 'emergency' ? 'doctor' : 'triage';
    }
    if (v.outcome.type === 'observe') return pendingRx ? 'pharmacy' : 'observe';
    return pendingRx ? 'pharmacy' : 'done';
  }

  /* db: get(type,id), put(type,obj), all(type), nextNo(clinic) -> string or null */
  function apply(db, op) {
    var d = op.data || {}, u = op.by, at = op.at, stamp = { at: at, by: u.name };
    if (!PERM[op.type]) fail('Unknown entry type.');
    if (!can(u, op.type)) fail("Your role (" + (ROLES[u.role] || '?') + ") can't do this.");
    needId(op.id);

    function visit() {
      var v = db.get('visit', s(d.visitId, 60));
      if (!v) fail('That visit could not be found.');
      if (!seesClinic(u, v.clinic)) fail('That patient belongs to another clinic.');
      return clone(v);
    }
    function save(v) { v.stage = stageOf(v); v.updated = at; if (v.stage === 'done') { v.closed = v.closed || at; } else v.closed = null; db.put('visit', v); }
    function cleanDrug(x, base) {
      var o = base || { id: needId(x.id), stock: 0, active: true, log: [] };
      o.name = s(x.name, 120); if (!o.name) fail('The drug needs a name.');
      o.strength = s(x.strength, 60); o.form = s(x.form, 40); o.category = s(x.category, 60);
      o.unit = s(x.unit, 30); o.reorder = num(x.reorder, 0, 1e6) || 0; o.expiry = /^\d{4}-\d\d-\d\d$/.test(x.expiry || '') ? x.expiry : ''; o.note = s(x.note, 200);
      if (x.active === false) o.active = false; else o.active = true;
      o.updated = at; o.updatedBy = u.name; return o;
    }
    function logged(o) { return (o.log || []).indexOf(op.id) >= 0; }
    function log(o) { o.log = (o.log || []).concat(op.id).slice(-40); }

    switch (op.type) {
      case 'patient.save': {
        var x = d.patient || {}, id = needId(x.id), old = db.get('patient', id), p = old ? clone(old) : { id: id, created: at, createdBy: u.name };
        if (!CLINICS[x.clinic]) fail('Choose a clinic for this patient.');
        if (!seesClinic(u, x.clinic) || (old && !seesClinic(u, old.clinic))) fail('You are not assigned to that clinic.');
        p.name = s(x.name, 100); if (p.name.length < 2) fail("Enter the patient's name.");
        p.sex = x.sex === 'F' ? 'F' : x.sex === 'M' ? 'M' : fail('Choose male or female.');
        p.age = num(x.age, 0, 120); if (p.age === null) fail("Enter the patient's age.");
        p.ageUnit = x.ageUnit === 'months' ? 'months' : 'years'; p.clinic = x.clinic;
        ['tag', 'phone', 'category', 'state', 'hostel', 'guardian', 'guardianPhone'].forEach(function (k) { p[k] = s(x[k], 100); });
        p.allergies = s(x.allergies, 300); p.conditions = list(x.conditions).slice(0, 15).map(function (c) { return s(c, 60); }).filter(Boolean); p.meds = s(x.meds, 300);
        p.pregnant = p.sex === 'F' && !!x.pregnant; p.updated = at;
        if (!p.no) p.no = d.no || db.nextNo(p.clinic) || '';
        d.no = p.no; // kept with the logged entry, so a rebuild gives the same number
        db.put('patient', p); break;
      }
      case 'visit.start': {
        var y = d.visit || {}, vid = needId(y.id); if (db.get('visit', vid)) break;
        var pt = db.get('patient', s(y.patientId, 60)); if (!pt) fail('Register the patient first.');
        var c = CLINICS[y.clinic] ? y.clinic : pt.clinic; if (!seesClinic(u, c)) fail('You are not assigned to that clinic.');
        save({ id: vid, patientId: pt.id, clinic: c, started: at, startedBy: u.name, complaint: s(y.complaint, 500), urgency: URGENCY[y.urgency] ? y.urgency : 'routine', vitals: [], consult: null, seen: false, tests: [], rx: [], notes: [], outcome: null, physioRoute: null, physio: null });
        break;
      }
      case 'visit.vitals': {
        var v = visit(); if (find(v.vitals, op.id)) break; var q = d.vitals || {};
        var r = { id: op.id, at: at, by: u.name, temp: num(q.temp, 25, 45), sys: num(q.sys, 30, 300), dia: num(q.dia, 10, 200), pulse: num(q.pulse, 10, 300), rr: num(q.rr, 3, 150), spo2: num(q.spo2, 30, 100), weight: num(q.weight, 0.5, 300), rbs: num(q.rbs, 10, 1000), note: s(q.note, 300) };
        v.vitals.push(r);
        if (URGENCY[d.urgency]) v.urgency = d.urgency; if (d.complaint != null) v.complaint = s(d.complaint, 500);
        save(v); break;
      }
      case 'visit.consult': {
        var v1 = visit(), k = d.consult || {};
        v1.consult = { history: s(k.history, 4000), exam: s(k.exam, 4000), diagnoses: list(k.diagnoses).slice(0, 12).map(function (z) { return s(z, 80); }).filter(Boolean), plan: s(k.plan, 3000), at: at, by: u.name };
        v1.seen = true; save(v1); break;
      }
      case 'visit.tests': {
        var v2 = visit();
        list(d.tests).slice(0, 20).forEach(function (t) { var tid = needId(t.id), n = s(t.name, 80); if (n && !find(v2.tests, tid)) v2.tests.push({ id: tid, name: n, note: s(t.note, 200), status: 'requested', at: at, by: u.name }); });
        save(v2); break;
      }
      case 'visit.testCancel': { var v3 = visit(), t3 = find(v3.tests, d.testId); if (t3 && t3.status === 'requested') t3.status = 'cancelled'; save(v3); break; }
      case 'visit.result': {
        var v4 = visit(), t4 = find(v4.tests, d.testId); if (!t4) fail('That test request could not be found.');
        var isImg4 = d.value && /^data:image/.test(d.value);
        if (!isImg4 && !s(d.value)) fail('Enter the result.');
        t4.value = isImg4 ? s(d.value, 150000) : s(d.value, 1500); t4.flag = d.flag === 'abnormal' ? 'abnormal' : 'normal'; t4.status = 'done'; t4.doneAt = at; t4.doneBy = u.name; save(v4); break;
      }
      case 'visit.rx': {
        var v5 = visit();
        list(d.items).slice(0, 20).forEach(function (i) {
          var rid = needId(i.id), n = s(i.name, 160); if (!n || find(v5.rx, rid)) return;
          v5.rx.push({ id: rid, drugId: i.drugId ? s(i.drugId, 60) : null, name: n, unit: s(i.unit, 30), dose: s(i.dose, 80), freq: s(i.freq, 60), days: s(i.days, 30), qty: num(i.qty, 0, 10000) || 0, note: s(i.note, 200), outside: !!i.outside, allergyOk: !!i.allergyOk, status: i.outside ? 'outside' : 'pending', at: at, by: u.name });
        });
        save(v5); break;
      }
      case 'visit.rxCancel': { var v6 = visit(), r6 = find(v6.rx, d.rxId); if (r6 && (r6.status === 'pending' || r6.status === 'outside')) r6.status = 'cancelled'; save(v6); break; }
      case 'visit.dispense': {
        var v7 = visit();
        list(d.lines).forEach(function (l) {
          var r7 = find(v7.rx, l.rxId); if (!r7 || r7.status !== 'pending') return;
          if (l.status === 'given') {
            var qty = num(l.qty, 1, 10000); if (!qty) fail('Enter how many were given.');
            r7.status = 'given'; r7.given = qty;
            var dr = r7.drugId && db.get('drug', r7.drugId);
            if (dr) { dr = clone(dr); dr.stock = Math.max(0, dr.stock - qty); dr.updated = at; db.put('drug', dr); }
          } else r7.status = 'unavailable';
          r7.doneAt = at; r7.doneBy = u.name;
        });
        save(v7); break;
      }
      case 'visit.outcome': {
        var v8 = visit(), o = d.outcome || {}; if (!OUTCOMES[o.type]) fail('Choose what happens next.');
        if (o.type === 'refer' && !s(o.referTo)) fail('Enter the hospital you are referring to.');
        v8.outcome = { type: o.type, advice: s(o.advice, 1000), referTo: s(o.referTo, 120), referWhy: s(o.referWhy, 1500), review: s(o.review, 100), at: at, by: u.name };
        v8.seen = true; save(v8); break;
      }
      case 'visit.left': { var v9 = visit(); if (v9.seen) fail('A doctor has already seen this patient. Ask the doctor to close the visit.'); v9.outcome = { type: 'left', at: at, by: u.name }; save(v9); break; }
      case 'visit.note': { var va = visit(); if (find(va.notes, op.id)) break; var tx = s(d.text, 2000); if (!tx) fail('Write the note first.'); va.notes.push({ id: op.id, at: at, by: u.name, text: tx }); save(va); break; }
      case 'visit.administer': {
        var vad = visit(), ritem = find(vad.rx, d.rxId); if (!ritem) fail('That prescription item could not be found.');
        ritem.admins = ritem.admins || []; if (find(ritem.admins, op.id)) break;
        var aobj = d.admin || {}; ritem.admins.push({ id: op.id, at: at, by: u.name, note: s(aobj.note, 200) });
        save(vad); break;
      }
      case 'visit.physioRoute': { var vpr = visit(); vpr.physioRoute = 'pending'; save(vpr); break; }
      case 'visit.physio': {
        var vph = visit(), ph = d.physio || {};
        if (!s(ph.assessment)) fail('Enter a physiotherapy diagnosis or assessment.');
        vph.physio = {
          history: s(ph.history, 2000), painScore: num(ph.painScore, 0, 10), limitations: s(ph.limitations, 500),
          objective: s(ph.objective, 3000), assessment: s(ph.assessment, 500),
          modalities: list(ph.modalities).map(function (m) { return s(m, 80); }).filter(Boolean),
          treatNotes: s(ph.treatNotes, 2000), homeEx: s(ph.homeEx, 1000),
          recommendation: PHYSIO_REC[ph.recommendation] ? ph.recommendation : 'doctor',
          at: at, by: u.name
        };
        vph.physioRoute = 'done'; vph.seen = true; save(vph); break;
      }
      case 'visit.transfer': {
        var vb = visit(); if (!CLINICS[d.clinic]) fail('Choose a clinic.');
        vb.clinic = d.clinic; vb.updated = at; db.put('visit', vb);
        var pp = db.get('patient', vb.patientId); if (pp) { pp = clone(pp); pp.clinic = d.clinic; pp.updated = at; db.put('patient', pp); } break;
      }
      case 'drug.save': {
        var g = d.drug || {}, ex = db.get('drug', needId(g.id)), n1 = cleanDrug(g, ex ? clone(ex) : null);
        if (!ex) { n1.stock = num(g.stock, 0, 1e6) || 0; } db.put('drug', n1); break; // stock of an existing drug only moves through drug.stock / import / dispense
      }
      case 'drug.stock': {
        var ds = db.get('drug', s(d.drugId, 60)); if (!ds) fail('That drug could not be found.'); if (logged(ds)) break; ds = clone(ds);
        if (d.mode === 'set') { var a = num(d.qty, 0, 1e6); if (a === null) fail('Enter the counted quantity.'); ds.stock = a; }
        else { var b = num(d.qty, -1e6, 1e6); if (!b) fail('Enter a quantity.'); ds.stock = Math.max(0, ds.stock + b); }
        ds.updated = at; ds.updatedBy = u.name; log(ds); db.put('drug', ds); break;
      }
      case 'drug.import': {
        var byKey = {}; db.all('drug').forEach(function (z) { byKey[drugKey(z)] = z.id; });
        list(d.rows).slice(0, 100).forEach(function (row) {
          var ek = byKey[drugKey(row)], cur = ek ? clone(db.get('drug', ek)) : null, qn = num(row.stock, 0, 1e6);
          if (cur && logged(cur) && d.mode === 'add') return;
          var before = cur ? cur.stock : 0, nw;
          if (cur) { var m = clone(cur); ['category', 'unit', 'reorder', 'expiry', 'note'].forEach(function (f) { if (row[f] !== '' && row[f] != null) m[f] = row[f]; }); nw = cleanDrug(m, cur); }
          else nw = cleanDrug(row, null);
          if (qn !== null) nw.stock = d.mode === 'add' ? before + qn : qn;
          log(nw); byKey[drugKey(nw)] = nw.id; db.put('drug', nw);
        }); break;
      }
    }
  }

  /* What each role is sent. Lab, pharmacy and the desk do not need the doctor's private notes. */
  function viewFor(user, type, o) {
    if (type !== 'visit' || user.role === 'admin' || user.role === 'doctor' || user.role === 'nurse' || user.role === 'physio') return o;
    var v = clone(o); v.notes = [];
    if (v.consult) v.consult = { diagnoses: user.role === 'desk' ? [] : v.consult.diagnoses, history: '', exam: '', plan: '', at: v.consult.at, by: v.consult.by, limited: true };
    if (user.role === 'desk') { v.tests.forEach(function (t) { delete t.value; delete t.flag; }); v.rx.forEach(function (r) { r.name = 'Medicine'; r.dose = r.note = ''; }); if (v.outcome) { v.outcome.referWhy = ''; } }
    return v;
  }
  function scope(user, type, o) { return type === 'drug' || seesClinic(user, o.clinic) ? viewFor(user, type, o) : { id: o.id, rev: o.rev, gone: true }; }

  /* One-line, human-readable description. This is what people read in the Google Form responses. */
  function describe(db, op) {
    var d = op.data, v = d.visitId && db.get('visit', d.visitId), pid = (d.patient && d.patient.id) || (d.visit && d.visit.patientId) || (v && v.patientId), p = pid && db.get('patient', pid), t, L = {};
    var j = function (a) { return a.filter(Boolean).join('; '); };
    switch (op.type) {
      case 'patient.save': L = ['Patient registered or updated', j([p.name, ageText(p), p.sex === 'F' ? 'Female' : 'Male', p.category, p.tag && 'Tag ' + p.tag, p.phone && 'Phone ' + p.phone, p.hostel && 'Hostel ' + p.hostel, p.state, p.guardian && 'Guardian ' + p.guardian + ' ' + p.guardianPhone, 'Allergies: ' + (p.allergies || 'none recorded'), p.conditions.length && 'Conditions: ' + p.conditions.join(', '), p.meds && 'Regular medicines: ' + p.meds, p.pregnant && 'Pregnant'])]; break;
      case 'visit.start': L = ['Visit started', j([URGENCY[d.visit.urgency] || 'Routine', d.visit.complaint])]; break;
      case 'visit.vitals': t = d.vitals; L = ['Vital signs', j([t.temp && 'Temp ' + t.temp + '°C', t.sys && 'BP ' + t.sys + '/' + t.dia, t.pulse && 'Pulse ' + t.pulse, t.rr && 'Resp ' + t.rr, t.spo2 && 'SpO2 ' + t.spo2 + '%', t.weight && 'Weight ' + t.weight + ' kg', t.rbs && 'RBS ' + t.rbs + ' mg/dL', t.note])]; break;
      case 'visit.consult': t = d.consult; L = ['Consultation', j([list(t.diagnoses).length && 'Diagnosis: ' + t.diagnoses.join(', '), t.history && 'History: ' + t.history, t.exam && 'Examination: ' + t.exam, t.plan && 'Management: ' + t.plan])]; break;
      case 'visit.tests': L = ['Investigations requested', list(d.tests).map(function (z) { return z.name; }).join(', ')]; break;
      case 'visit.testCancel': t = find(v.tests, d.testId) || {}; L = ['Investigation cancelled', t.name]; break;
      case 'visit.result': t = find(v.tests, d.testId) || {}; L = ['Investigation result', t.name + ': ' + d.value + (d.flag === 'abnormal' ? ' (abnormal)' : '')]; break;
      case 'visit.rx': L = ['Prescription', list(d.items).map(function (z) { return j([z.name, z.dose, z.freq, z.days, z.qty && 'qty ' + z.qty, z.outside && 'buy outside']); }).join('\n')]; break;
      case 'visit.rxCancel': t = find(v.rx, d.rxId) || {}; L = ['Prescription item cancelled', t.name]; break;
      case 'visit.dispense': L = ['Dispensing', list(d.lines).map(function (z) { t = find(v.rx, z.rxId) || {}; return t.name + ': ' + (z.status === 'given' ? z.qty + ' given' : 'not available'); }).join('\n')]; break;
      case 'visit.outcome': t = d.outcome; L = ['Outcome', j([OUTCOMES[t.type], t.referTo && 'To: ' + t.referTo, t.referWhy, t.advice, t.review && 'Review: ' + t.review])]; break;
      case 'visit.left': L = ['Outcome', OUTCOMES.left]; break;
      case 'visit.administer': { var rxd = v && find(v.rx, d.rxId) || {}; L = ['Dose administered', j([rxd.name, d.admin && d.admin.note])]; break; }
      case 'visit.note': L = ['Progress note', d.text]; break;
      case 'visit.physioRoute': L = ['Routed to physiotherapy', '']; break;
      case 'visit.physio': t = d.physio; L = ['Physiotherapy assessment', j([t.assessment, t.modalities && t.modalities.length && 'Modalities: ' + t.modalities.join(', '), t.homeEx && 'HEP: ' + t.homeEx])]; break;
      case 'visit.transfer': L = ['Moved to another clinic', CLINICS[d.clinic].name]; break;
      case 'drug.save': L = ['Drug details saved', j([d.drug.name, d.drug.strength, d.drug.form])]; break;
      case 'drug.stock': t = db.get('drug', d.drugId) || {}; L = ['Drug stock changed', t.name + ' ' + (t.strength || '') + ': ' + (d.mode === 'set' ? 'counted ' + d.qty : (d.qty > 0 ? '+' : '') + d.qty) + (d.reason ? ' (' + d.reason + ')' : '')]; break;
      case 'drug.import': L = ['Drug list uploaded', list(d.rows).map(function (z) { return j([z.name, z.strength, z.form]) + ': ' + (z.stock == null ? '' : z.stock); }).join('\n')]; break;
    }
    var cl = (v && v.clinic) || (p && p.clinic);
    return { what: L[0], details: s(L[1], 8000), patientNo: p ? p.no : '', patient: p ? p.name : '', clinic: cl ? CLINICS[cl].name : 'Pharmacy' };
  }

  /* Vital-sign prompts. They only draw the eye; they do not diagnose. Clinic lead: check these before camp.
     Fever 37.5 °C and child fast-breathing cut-offs follow WHO IMCI. Adult red limits for pulse, breathing,
     oxygen and low BP follow the NEWS2 score's highest band. */
  function flags(r, years) {
    var f = {}, adult = years >= 13;
    if (r.temp != null) { if (r.temp >= 39 || r.temp <= 35) f.temp = 'high'; else if (r.temp >= 37.5) f.temp = 'mid'; }
    if (r.spo2 != null) { if (r.spo2 <= 91) f.spo2 = 'high'; else if (r.spo2 <= 94) f.spo2 = 'mid'; }
    if (r.rbs != null) { if (r.rbs < 54 || r.rbs >= 300) f.rbs = 'high'; else if (r.rbs < 70 || r.rbs >= 200) f.rbs = 'mid'; }
    if (r.rr != null) { if (adult) { if (r.rr >= 25 || r.rr <= 8) f.rr = 'high'; else if (r.rr > 20) f.rr = 'mid'; } else if (years < 5 && r.rr >= (years < 1 / 6 ? 60 : years < 1 ? 50 : 40)) f.rr = 'high'; }
    if (adult) {
      if (r.pulse != null) { if (r.pulse >= 131 || r.pulse <= 40) f.pulse = 'high'; else if (r.pulse > 100 || r.pulse <= 50) f.pulse = 'mid'; }
      if (r.sys != null || r.dia != null) { if (r.sys >= 180 || r.dia >= 120 || (r.sys != null && r.sys <= 90)) f.bp = 'high'; else if (r.sys >= 140 || r.dia >= 90) f.bp = 'mid'; }
    }
    return f;
  }
  function years(p) { return p.ageUnit === 'months' ? p.age / 12 : p.age; }
  function ageText(p) { return p.ageUnit === 'months' ? p.age + (p.age === 1 ? ' month' : ' months') : p.age + (p.age === 1 ? ' year' : ' years'); }

  function drugStatus(d, today) {
    if (d.expiry && d.expiry < today) return 'expired';
    if (d.stock <= 0) return 'out';
    return d.stock <= d.reorder ? 'low' : 'ok';
  }
  // A safety net only: catches the common family names, never a full allergy check.
  var FAMILIES = [
    { words: ['penicillin', 'amoxicillin', 'amoxil', 'ampicillin', 'ampiclox', 'augmentin', 'cloxacillin', 'flucloxacillin', 'clavulan', 'amoxiclav', 'co-amoxiclav'], name: 'penicillin' },
    { words: ['sulfa', 'sulpha', 'sulphonamide', 'sulfonamide', 'cotrimoxazole', 'co-trimoxazole', 'septrin', 'bactrim', 'sulfadoxine', 'sulphadoxine', 'fansidar', 'sulfamethoxazole'], name: 'sulfa' },
    { words: ['nsaid', 'ibuprofen', 'diclofenac', 'aspirin', 'naproxen', 'piroxicam', 'ketoprofen', 'cataflam', 'felvin'], name: 'NSAID' },
    { words: ['quinolone', 'ciprofloxacin', 'levofloxacin', 'ofloxacin'], name: 'quinolone' },
    { words: ['chloroquine', 'amodiaquine', 'camoquine', 'hydroxychloroquine'], name: 'chloroquine' },
    { words: ['cephalosporin', 'cefuroxime', 'ceftriaxone', 'cefixime', 'cefalexin', 'cephalexin'], name: 'cephalosporin' }
  ];
  function allergyHit(allergies, drug) {
    var a = s(allergies, 300).toLowerCase(), n = (drug.name + ' ' + (drug.category || '')).toLowerCase(); if (!a || /^(no|none|nil|nkda|n\/a)\b/.test(a)) return '';
    for (var i = 0; i < FAMILIES.length; i++) { var has = function (t) { return FAMILIES[i].words.some(function (w) { return t.indexOf(w) >= 0; }); }; if (has(a) && has(n)) return FAMILIES[i].name; }
    var hit = a.split(/[^a-z0-9-]+/).filter(function (w) { return w.length > 4 && ['allergy', 'allergic', 'drugs', 'tablet', 'tablets', 'injection', 'syrup'].indexOf(w) < 0 && n.indexOf(w) >= 0; });
    return hit[0] || '';
  }

  /* ---------- request handling, shared by the Google backend and practice mode ----------
     be: {now, lock(fn), rev(), db, logOp(op,desc), commit(), staff:{all,save}, hash(text), sign(text), fails(username[,n])} */
  var SESSION = 14 * 3600e3;
  function publicStaff(x) { return { id: x.id, username: x.username, name: x.name, role: x.role, clinic: x.clinic, active: x.active, mustChange: !!x.mustChange }; }
  function sameText(a, b) { if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
  function passOk(p) { if (typeof p !== 'string' || p.length < 6 || p.length > 60) fail('Use a passcode of at least 6 characters.'); return p; }

  function handle(be, req) {
    try { return Object.assign({ ok: true }, route(be, req || {})); }
    catch (e) { if (!e.ours) { return { ok: false, code: 'server', error: 'The clinic record could not be reached. Try again in a moment.', detail: String(e && e.message || e).slice(0, 200) }; } return { ok: false, code: e.code, error: e.message }; }
  }
  function token(be, m) { var body = m.id + '.' + (be.now() + SESSION) + '.' + be.sign('v' + m.hash).slice(0, 10); return body + '.' + be.sign(body); }
  function auth(be, t) {
    var a = String(t || '').split('.'), m;
    if (a.length === 4 && sameText(be.sign(a.slice(0, 3).join('.')), a[3]) && Number(a[1]) > be.now()) m = find(be.staff.all(), a[0]);
    if (!m || !m.active || be.sign('v' + m.hash).slice(0, 10) !== a[2]) fail('Please sign in again.', 'auth');
    return m;
  }
  function route(be, req) {
    if (req.action === 'ping') return { app: 'ivc-clinic' };
    if (req.action === 'login') {
      var name = s(req.username, 100).toLowerCase(), n = be.fails(name);
      if (n >= 5) fail('Too many wrong tries. Wait 10 minutes, or ask the clinic lead to reset your passcode.', 'login');
      var m = be.staff.all().filter(function (x) { return x.username === name && x.active; })[0];
      if (!m || !sameText(be.hash(m.salt + s(req.passcode, 60)), m.hash)) { be.fails(name, n + 1); fail("That email and passcode don't match.", 'login'); }
      be.fails(name, 0); return { token: token(be, m), user: publicStaff(m) };
    }
    var me = auth(be, req.token);
    if (req.action === 'passcode') return be.lock(function () {
      if (!sameText(be.hash(me.salt + s(req.old, 60)), me.hash)) fail('Your current passcode is not right.');
      me.hash = be.hash(me.salt + s(passOk(req.next), 60)); me.mustChange = false; be.staff.save(me); return { token: token(be, me), user: publicStaff(me) };
    });
    if (me.mustChange) fail('Choose your own passcode first.', 'mustChange');
    if (req.action === 'sync') {
      var rev = be.rev(), since = Number(req.since) || 0, out = { rev: rev, user: publicStaff(me), patient: [], visit: [], drug: [] };
      if (since > rev) { since = 0; out.reset = true; } if (since === rev) return out;
      ['patient', 'visit', 'drug'].forEach(function (t) { be.db.all(t).forEach(function (o) { if (o.rev > since) { var x = scope(me, t, o); if (!x.gone || since) out[t].push(x); } }); });
      return out;
    }
    if (req.action === 'push') return be.lock(function () {
      var results = list(req.ops).slice(0, 15).map(function (raw) {
        try {
          var tx = overlay(be.db), at = Number(raw.at), now = be.now();
          var op = { id: s(raw.id, 60), type: s(raw.type, 30), at: at > now - 30 * 864e5 && at < now + 3e5 ? at : now, by: { id: me.id, name: me.name, role: me.role, clinic: me.clinic }, data: raw.data || {} };
          apply(tx, op);
          if (tx.changed.length) { be.logOp(op, describe(tx, op)); be.commit(tx.changed); }
          return { id: op.id, ok: true, entities: tx.changed.map(function (c) { return { type: c[0], o: scope(me, c[0], c[1]) }; }) };
        } catch (e) { if (!e.ours) throw e; return { id: raw && raw.id, ok: false, error: e.message }; }
      });
      return { results: results };
    });
    if (me.role !== 'admin') fail('Only the clinic lead can manage staff.');
    if (req.action === 'staff.list') return { staff: be.staff.all().map(publicStaff) };
    if (req.action === 'staff.save') return be.lock(function () {
      var x = req.staff || {}, all = be.staff.all(), o = x.id ? find(all, x.id) : null, un = s(x.username, 100).toLowerCase();
      if (x.id && !o) fail('That staff member could not be found.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(un)) fail('Enter a valid email address for this staff member.');
      if (all.some(function (z) { return z.id !== (o ? o.id : '') && z.username.toLowerCase() === un; })) fail('That email address is already registered.');
      var autoAll = ['lab', 'pharmacy', 'admin'].indexOf(x.role) >= 0;
      var clinicOk = autoAll || (Array.isArray(x.clinic) ? x.clinic.length > 0 && x.clinic.every(function(k) { return !!CLINICS[k]; }) : !!CLINICS[x.clinic]);
      if (!s(x.name) || !ROLES[x.role] || !clinicOk) fail('Fill in the name, role and at least one clinic.');
      if (o && o.id === me.id && (x.role !== 'admin' || x.active === false)) fail("You can't remove your own clinic lead access.");
      if (!o) { o = { id: needId(x.newId), salt: be.sign('salt' + x.newId + be.now()).slice(0, 16) }; passOk(x.passcode); if (find(all, o.id)) return {}; }
      o.username = un; o.name = s(x.name, 80); o.role = x.role; o.clinic = autoAll ? 'all' : x.clinic; o.active = x.active !== false;
      if (x.passcode) { o.hash = be.hash(o.salt + s(passOk(x.passcode), 60)); o.mustChange = o.id !== me.id; be.fails(un, 0); }
      be.staff.save(o); return { staff: be.staff.all().map(publicStaff) };
    });
    fail('Unknown request.');
  }

  function overlay(base) {
    var m = {}, tx = { changed: [], get: function (t, id) { return m[t + id] || base.get(t, id); }, nextNo: function (c) { return base.nextNo(c); },
      put: function (t, o) { if (m[t + o.id]) { tx.changed = tx.changed.filter(function (c) { return !(c[0] === t && c[1].id === o.id); }); } m[t + o.id] = o; tx.changed.push([t, o]); },
      all: function (t) { var seen = {}, out = tx.changed.filter(function (c) { return c[0] === t; }).map(function (c) { seen[c[1].id] = 1; return c[1]; }); base.all(t).forEach(function (o) { if (!seen[o.id]) out.push(o); }); return out; } };
    return tx;
  }
  function noFrom(clinic, n) { return CLINICS[clinic].prefix + '-' + ('000' + n).slice(-Math.max(4, String(n).length)); }

  /* In-memory store: practice mode, rebuilds and tests. */
  function memory(opts) {
    opts = opts || {}; var t = { patient: {}, visit: {}, drug: {} }, staff = [], rev = 0, nos = { male: 0, female: 0, kiddie: 0 }, fails = {};
    var h = function (x) { var a = 5381, b = 52711; x = String(x); for (var i = 0; i < x.length; i++) { a = (a * 33) ^ x.charCodeAt(i); b = (b * 31) ^ x.charCodeAt(i); } return ((a >>> 0).toString(36) + (b >>> 0).toString(36) + 'xxxxxxxxxxxxxxxx').slice(0, 16); };
    var be = { now: opts.now || Date.now, lock: function (f) { return f(); }, rev: function () { return rev; }, tables: t, nos: nos, logOp: opts.logOp || function () {},
      db: { get: function (k, id) { return Object.prototype.hasOwnProperty.call(t[k], id) ? t[k][id] : null; }, all: function (k) { return Object.keys(t[k]).map(function (i) { return t[k][i]; }); }, nextNo: function (c) { return noFrom(c, ++nos[c]); } },
      commit: function (ch) { ch.forEach(function (c) { c[1].rev = ++rev; t[c[0]][c[1].id] = c[1]; }); },
      staff: { all: function () { return staff; }, save: function (o) { if (staff.indexOf(o) < 0) staff.push(o); } },
      hash: opts.hash || h, sign: opts.sign || h, fails: function (n, v) { if (v !== undefined) fails[n] = v; return fails[n] || 0; } };
    return be;
  }

  return { CLINICS: CLINICS, ROLES: ROLES, STAGES: STAGES, OUTCOMES: OUTCOMES, URGENCY: URGENCY, can: can, seesClinic: seesClinic, apply: apply, overlay: overlay, handle: handle, memory: memory, describe: describe, flags: flags, years: years, ageText: ageText, drugStatus: drugStatus, drugKey: drugKey, allergyHit: allergyHit, noFrom: noFrom, stageOf: stageOf };
})();
