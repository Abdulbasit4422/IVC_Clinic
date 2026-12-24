/* Reads the pharmacy's drug list from Excel (.xlsx), CSV, or cells pasted from a spreadsheet. */
var DrugImport = (function () {
  'use strict';
  var HEADS = {
    name: ['drug name', 'drug', 'name', 'medicine', 'medication', 'item', 'generic name', 'description', 'product'], strength: ['strength', 'dose', 'dosage', 'concentration'],
    form: ['form', 'dosage form', 'formulation', 'type'], category: ['category', 'class', 'drug class', 'group'], stock: ['quantity', 'qty', 'stock', 'in stock', 'available', 'balance', 'quantity available', 'amount'],
    unit: ['unit', 'units', 'pack', 'unit of issue'], reorder: ['reorder level', 'reorder', 'minimum', 'min', 'low level', 'alert level'], expiry: ['expiry', 'expiry date', 'exp', 'exp date', 'expires', 'expiration', 'expiration date'], note: ['note', 'notes', 'remark', 'remarks', 'comment']
  };
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function pad(n) { return ('0' + n).slice(-2); }
  function iso(y, m, d) { y = Number(y); m = Number(m); if (y < 100) y += 2000; var last = new Date(y, m, 0).getDate(); d = d ? Number(d) : last; return y >= 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= last ? y + '-' + pad(m) + '-' + pad(d) : null; }
  /* Day first, as written in Nigeria. A month and year alone means the end of that month. */
  function date(x) {
    x = String(x == null ? '' : x).trim(); if (!x) return ''; var m;
    if (/^\d{5}(\.\d+)?$/.test(x)) { var e = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(x)) * 864e5); return iso(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate()); }
    if ((m = x.match(/^(\d{4})[-\/.](\d{1,2})(?:[-\/.](\d{1,2}))?/))) return iso(m[1], m[2], m[3]);
    if ((m = x.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2,4})$/))) return iso(m[3], m[2], m[1]);
    if ((m = x.match(/^(\d{1,2})[-\/.](\d{2}|\d{4})$/))) return iso(m[2], m[1]);
    if ((m = x.match(/^(?:(\d{1,2})[-\s\/])?([a-z]{3})[a-z]*\.?[-\s,\/]+(\d{2,4})$/i)) && MON.indexOf(m[2].toLowerCase()) >= 0) return iso(m[3], MON.indexOf(m[2].toLowerCase()) + 1, m[1]);
    return null;
  }
  function csv(text) {
    text = text.replace(/^\uFEFF/, ''); var first = text.split('\n')[0], sep = first.indexOf('\t') >= 0 ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ','), rows = [], row = [], c = '', q = false;
    for (var i = 0; i < text.length; i++) { var ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"' && !c) q = true; else if (ch === sep) { row.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(c); rows.push(row); row = []; c = ''; } else c += ch; }
    if (c || row.length) { row.push(c); rows.push(row); } return rows;
  }
  /* An .xlsx file is a zip of XML. This opens just the first sheet, using the browser's own unzipper. */
  function xlsx(buf) {
    var v = new DataView(buf), u8 = new Uint8Array(buf), end = -1, i;
    for (i = buf.byteLength - 22; i >= 0 && i > buf.byteLength - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) return Promise.reject(new Error('This isn’t an Excel .xlsx file. Save it as .xlsx or CSV and try again.'));
    var n = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true), files = {}, dec = new TextDecoder();
    for (i = 0; i < n; i++) { var nl = v.getUint16(p + 28, true); files[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { m: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) }; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
    function open(name) {
      var f = files[name]; if (!f) return Promise.resolve(null); var s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u8.subarray(s, s + f.size);
      return (f.m === 0 ? Promise.resolve(dec.decode(raw)) : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()).then(function (t) { return new DOMParser().parseFromString(t, 'application/xml'); });
    }
    function els(d, t) { return Array.from(d.getElementsByTagNameNS('*', t)); }
    return Promise.all([open('xl/workbook.xml'), open('xl/_rels/workbook.xml.rels'), open('xl/sharedStrings.xml')]).then(function (a) {
      var strings = a[2] ? els(a[2], 'si').map(function (si) { return els(si, 't').map(function (t) { return t.textContent; }).join(''); }) : [], path = 'xl/worksheets/sheet1.xml';
      var sh = a[0] && els(a[0], 'sheet')[0], rid = sh && (sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      if (rid && a[1]) els(a[1], 'Relationship').forEach(function (r) { if (r.getAttribute('Id') === rid) { var t = r.getAttribute('Target'); path = t[0] === '/' ? t.slice(1) : 'xl/' + t; } });
      return open(path).then(function (d) {
        if (!d) throw new Error('No sheet was found in this file.');
        return els(d, 'row').map(function (r) {
          var out = []; els(r, 'c').forEach(function (c) { var ref = (c.getAttribute('r') || '').replace(/\d/g, ''), col = 0, k; for (k = 0; k < ref.length; k++) col = col * 26 + ref.charCodeAt(k) - 64; col = ref ? col - 1 : out.length; var t = c.getAttribute('t'), x = els(c, 'v')[0]; out[col] = t === 'inlineStr' ? els(c, 't').map(function (z) { return z.textContent; }).join('') : x ? (t === 's' ? strings[Number(x.textContent)] : x.textContent) : ''; });
          for (var j = 0; j < out.length; j++) if (out[j] === undefined) out[j] = ''; return out;
        });
      });
    });
  }
  /* Turns raw rows into drugs, with a plain note on anything that needs attention. */
  function toDrugs(rows, newId) {
    rows = rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); }); var map = null, at = -1;
    for (var i = 0; i < Math.min(rows.length, 10) && !map; i++) { var m = {}; rows[i].forEach(function (c, j) { var h = String(c).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(); Object.keys(HEADS).forEach(function (k) { if (m[k] === undefined && HEADS[k].indexOf(h) >= 0) m[k] = j; }); }); if (m.name !== undefined && (m.stock !== undefined || Object.keys(m).length > 2)) { map = m; at = i; } }
    if (!map) throw new Error('No “Drug name” heading was found. The first row should have headings such as Drug name, Strength, Form, Quantity and Expiry date. The template has them ready.');
    var seen = {};
    return rows.slice(at + 1).map(function (r, n) {
      var g = function (k) { return map[k] === undefined || r[map[k]] == null ? '' : String(r[map[k]]).trim(); }, d = { id: newId(), name: g('name'), strength: g('strength'), form: g('form'), category: g('category'), unit: g('unit'), note: g('note') }, warn = [], bad = '';
      var q = g('stock').replace(/,/g, ''), qn = q.match(/^\d+(\.\d+)?/), ro = g('reorder').replace(/,/g, ''), ex = date(g('expiry'));
      if (!d.name) bad = 'No drug name'; if (q === '') { d.stock = null; warn.push('No quantity'); } else if (qn) d.stock = Math.floor(Number(qn[0])); else { d.stock = null; bad = bad || 'Quantity “' + q + '” isn’t a number'; }
      d.reorder = /^\d+(\.\d+)?$/.test(ro) ? Number(ro) : ''; d.expiry = ex || ''; if (ex === null) warn.push('Expiry “' + g('expiry') + '” not understood');
      var k = CORE.drugKey(d); if (!bad && seen[k]) bad = 'Same drug as an earlier row'; seen[k] = 1; return { line: at + n + 2, drug: d, warn: warn, bad: bad };
    });
  }
  function read(file) { return /\.xls$/i.test(file.name) ? Promise.reject(new Error('This is the older .xls format. In Excel, use Save As and choose .xlsx or CSV.')) : /\.xlsx$/i.test(file.name) ? file.arrayBuffer().then(xlsx) : file.text().then(csv); }
  return { read: read, csv: csv, date: date, toDrugs: toDrugs };
})();
if (typeof module !== 'undefined') module.exports = DrugImport;
