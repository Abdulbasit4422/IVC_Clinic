/* Practice mode: made-up patients and drugs, held in memory only. Used while config.js has no web app URL. */
window.PRACTICE_STAFF = [
  ['doctor.m', 'Dr Practice (Male)', 'doctor', 'male'], ['doctor.f', 'Dr Practice (Female)', 'doctor', 'female'], ['doctor.k', 'Dr Practice (Kiddie)', 'doctor', 'kiddie'],
  ['nurse', 'Nurse Practice', 'nurse', 'all'], ['desk', 'Desk Practice', 'desk', 'all'], ['lab', 'Lab Practice', 'lab', 'all'], ['pharmacy', 'Pharmacist Practice', 'pharmacy', 'all'], ['lead', 'Clinic Lead Practice', 'admin', 'all']
];
window.makePractice = function () {
  'use strict';
  var clock = Date.now(), be = CORE.memory({ now: function () { return clock; } });
  window.PRACTICE_STAFF.forEach(function (s, i) { be.staff.save({ id: 'staff' + i, username: s[0], name: s[1], role: s[2], clinic: s[3], active: true, salt: 's', hash: be.hash('s' + 'practice') }); });
  var lead = { id: 'staff7', name: 'Clinic Lead Practice', role: 'admin', clinic: 'all' }, n = 0;
  function go(minsAgo, type, data) { var tx = CORE.overlay(be.db), op = { id: 'seed' + (++n), type: type, at: Date.now() - minsAgo * 6e4, by: lead, data: data }; CORE.apply(tx, op); be.commit(tx.changed); return op.id; }
  var y = new Date().getFullYear(), exp = function (m) { var d = new Date(); d.setMonth(d.getMonth() + m, 28); return d.toISOString().slice(0, 10); };
  go(3000, 'drug.import', { mode: 'set', rows: [
    ['Artemether/Lumefantrine', '20/120 mg', 'Tablet', 'Antimalarial', 1440, 'tablets', 200, 14], ['Artemether/Lumefantrine', '80/480 mg', 'Tablet', 'Antimalarial', 312, 'tablets', 120, 16], ['Artesunate', '60 mg', 'Injection', 'Antimalarial', 24, 'vials', 20, 9],
    ['Paracetamol', '500 mg', 'Tablet', 'Pain and fever', 2300, 'tablets', 500, 20], ['Paracetamol', '120 mg/5 ml', 'Syrup', 'Pain and fever', 38, 'bottles', 15, 8], ['Ibuprofen', '400 mg', 'Tablet', 'Pain and fever', 460, 'tablets', 100, 12],
    ['Amoxicillin', '500 mg', 'Capsule', 'Antibiotic', 540, 'capsules', 150, 7], ['Amoxicillin', '125 mg/5 ml', 'Syrup', 'Antibiotic', 6, 'bottles', 10, 6], ['Ciprofloxacin', '500 mg', 'Tablet', 'Antibiotic', 210, 'tablets', 60, 18], ['Metronidazole', '400 mg', 'Tablet', 'Antibiotic', 390, 'tablets', 100, 11], ['Azithromycin', '500 mg', 'Tablet', 'Antibiotic', 0, 'tablets', 30, 10],
    ['Oral rehydration salts', '', 'Sachet', 'Stomach', 260, 'sachets', 80, 22], ['Zinc sulphate', '20 mg', 'Tablet', 'Stomach', 180, 'tablets', 50, 15], ['Omeprazole', '20 mg', 'Capsule', 'Stomach', 42, 'capsules', 60, 5], ['Antacid suspension', '200 ml', 'Suspension', 'Stomach', 19, 'bottles', 10, 13],
    ['Salbutamol', '100 mcg', 'Inhaler', 'Breathing', 7, 'inhalers', 5, 17], ['Loratadine', '10 mg', 'Tablet', 'Allergy', 150, 'tablets', 40, 19], ['Cough syrup (expectorant)', '100 ml', 'Syrup', 'Breathing', 28, 'bottles', 12, -1], ['Vitamin C', '100 mg', 'Tablet', 'Supplement', 900, 'tablets', 200, 24], ['Normal saline', '0.9% 500 ml', 'Infusion', 'Fluids', 32, 'bags', 12, 21]
  ].map(function (r, i) { return { id: 'drug' + i, name: r[0], strength: r[1], form: r[2], category: r[3], stock: r[4], unit: r[5], reorder: r[6], expiry: exp(r[7]) }; }) });
  function pt(id, name, sex, age, clinic, x) { go(400 - n, 'patient.save', { patient: Object.assign({ id: 'pt-' + id, name: name, sex: sex, age: age, clinic: clinic }, x || {}) }); }
  function visit(id, mins, complaint, urgency) { go(mins, 'visit.start', { visit: { id: 'vis-' + id, patientId: 'pt-' + id, complaint: complaint, urgency: urgency || 'routine' } }); return 'vis-' + id; }
  pt('a', 'Sample Yusuf Adewale', 'M', 21, 'male', { category: 'Undergraduate', tag: '2041', state: 'Oyo', hostel: 'Tent B4', conditions: ['Asthma'], allergies: 'Penicillin' });
  pt('b', 'Sample Ibrahim Salami', 'M', 17, 'male', { category: 'Secondary school', tag: '0873', state: 'Osun', hostel: 'Tent A2' });
  pt('c', 'Sample Abdullah Bello', 'M', 45, 'male', { category: 'Adult / worker', tag: '3310', state: 'Lagos', conditions: ['Hypertension'], meds: 'Amlodipine 5 mg daily' });
  pt('d', 'Sample Maryam Ogunleye', 'F', 19, 'female', { category: 'Undergraduate', tag: '1520', state: 'Ogun', hostel: 'Hall F1', conditions: ['Peptic ulcer'] });
  pt('e', 'Sample Khadijah Lawal', 'F', 28, 'female', { category: 'Adult / worker', tag: '2977', state: 'Ekiti', pregnant: true });
  pt('f', 'Sample Rukayat Alabi', 'F', 16, 'female', { category: 'Secondary school', tag: '0412', state: 'Ondo', conditions: ['Sickle cell disease'] });
  pt('g', 'Sample Hamzah Oyelade', 'M', 6, 'kiddie', { category: 'Kiddies', tag: 'K118', state: 'Oyo', guardian: 'Sample Mrs Oyelade', guardianPhone: '0800 000 0001' });
  pt('h', 'Sample Sumayyah Raji', 'F', 3, 'kiddie', { category: 'Kiddies', tag: 'K054', state: 'Lagos', guardian: 'Sample Mr Raji', guardianPhone: '0800 000 0002' });
  pt('i', 'Sample Usman Tijani', 'M', 23, 'male', { category: 'Organiser / volunteer', state: 'Edo' });
  var v = visit('a', 14, 'Wheezing and tight chest since Subh', 'urgent');
  visit('b', 6, 'Fever and headache for 2 days');
  v = visit('c', 52, 'Dizziness'); go(44, 'visit.vitals', { visitId: v, vitals: { temp: 36.6, sys: 168, dia: 98, pulse: 88, spo2: 98 } });
  v = visit('d', 38, 'Burning upper stomach pain'); go(30, 'visit.vitals', { visitId: v, vitals: { temp: 36.8, sys: 112, dia: 70, pulse: 84 } }); go(20, 'visit.consult', { visitId: v, consult: { history: 'Burning pain before meals for 3 days. No vomiting of blood, no black stool.', exam: 'Mild tenderness in the upper abdomen.', diagnoses: ['Peptic ulcer disease'], plan: 'Regular meals. Avoid NSAIDs.' } });
  go(19, 'visit.rx', { visitId: v, items: [{ id: 'rx-d1', drugId: 'drug13', name: 'Omeprazole 20 mg Capsule', unit: 'capsules', dose: '1', freq: 'Twice daily', days: '7 days', qty: 14 }, { id: 'rx-d2', drugId: 'drug14', name: 'Antacid suspension 200 ml Suspension', unit: 'bottles', dose: '10 ml', freq: 'Three times daily', days: '5 days', qty: 1 }] }); go(18, 'visit.outcome', { visitId: v, outcome: { type: 'home', advice: 'Come back at once if you vomit blood or pass black stool.' } });
  v = visit('f', 95, 'Pain in both legs and lower back', 'urgent'); go(90, 'visit.vitals', { visitId: v, vitals: { temp: 37.9, sys: 108, dia: 66, pulse: 112, spo2: 95 } }); go(80, 'visit.consult', { visitId: v, consult: { history: 'Started last night after a cold bath. Known HbSS.', exam: 'Pale, not jaundiced. Chest clear.', diagnoses: ['Sickle cell crisis'], plan: 'Fluids, pain relief, keep warm.' } }); go(78, 'visit.outcome', { visitId: v, outcome: { type: 'observe', advice: 'Vital signs every hour.' } }); go(20, 'visit.note', { visitId: v, text: 'Pain better after fluids. Drinking well.' });
  v = visit('g', 41, 'Fever, not eating'); go(35, 'visit.vitals', { visitId: v, vitals: { temp: 38.7, pulse: 124, rr: 26, weight: 19.5 } }); go(26, 'visit.tests', { visitId: v, tests: [{ id: 'test-g1', name: 'Malaria RDT' }, { id: 'test-g2', name: 'PCV' }] });
  v = visit('h', 22, 'Watery stool 4 times today'); go(12, 'visit.vitals', { visitId: v, vitals: { temp: 37.2, rr: 30, weight: 13.2 } });
  v = visit('i', 1500, 'Cut on right foot'); go(1490, 'visit.consult', { visitId: v, consult: { diagnoses: ['Wound or injury'], history: 'Stepped on a tent peg.', exam: '2 cm shallow cut.', plan: 'Cleaned and dressed.' } }); go(1488, 'visit.outcome', { visitId: v, outcome: { type: 'home', advice: 'Keep dry. Change dressing daily.' } });
  be.now = Date.now; return be;
};
