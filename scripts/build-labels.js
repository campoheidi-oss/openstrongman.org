#!/usr/bin/env node
/*
 * Builds the label table for the Strongman Results data:
 *
 *   data/external/strongmanresults/division-labels.csv
 *
 * The source names divisions as free text (over 700 spellings, such as
 * "Open M MW (220-)" or "Novice Women (Single Class)"). This script maps each
 * (sanction, division) pair to one shared set of labels so every row can be
 * filtered the same way:
 *
 *   level           Elite, Pro or Amateur (see data/labels/README.md)
 *   division_group  Open, Novice, Masters, Teen, Adaptive or Team
 *   sex             M or F, blank when mixed or unknown
 *   age_group       Age band named in the division, such as 40+ (else blank)
 *
 * Weight class is not in this table. The same division name can carry a
 * different weight class at different meets, so use each row's own
 * weight_class column from the source.
 *
 * The source files are never edited. Rows that need a human decision are
 * marked needs_review = yes with the reason. No dependencies.
 *
 *   node scripts/build-labels.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'data', 'external', 'strongmanresults');
const OUT = path.join(DIR, 'division-labels.csv');

// Quote-aware CSV parser returning arrays of field values.
function parse(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

function csvField(v) {
  v = String(v);
  return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function majority(counter) {
  let best = '';
  let n = -1;
  for (const [k, v] of counter) if (v > n) { best = k; n = v; }
  return best;
}

const GROUPS = {
  open: 'Open', novice: 'Novice', masters: 'Masters', teen: 'Teen',
  adaptive: 'Adaptive', team: 'Team', };

// Division group from the text, used when the source's class_kind is blank.
function groupFromText(d) {
  if (/\bteam\b|co-?ed|\bT\b/i.test(d)) return 'Team';
  if (/adaptive/i.test(d)) return 'Adaptive';
  if (/teen/i.test(d)) return 'Teen';
  if (/masters/i.test(d)) return 'Masters';
  if (/novice/i.test(d)) return 'Novice';
  if (/\bopen\b|\bpro\b/i.test(d)) return 'Open';
  return '';
}

function sexFromText(d) {
  if (/co-?ed|mixed/i.test(d)) return '';
  const m = /\b(m|men|mens|male)\b|^[A-Z]*WM\b|^[A-Z]*M\b/i.test(d) && !/^[A-Z]*WW\b/.test(d);
  const f = /\b(w|women|womens|female)\b|^[A-Z]*W\b/i.test(d);
  if (m && !f) return 'M';
  if (f && !m) return 'F';
  return '';
}

// Age band such as "50+" or "40 +", outside any parentheses (those hold weights).
function ageFromText(d) {
  const outside = d.replace(/\([^)]*\)/g, ' ');
  const m = outside.match(/\b(\d{2})\s*\+(?!\s*(lb|kg))/i) || outside.match(/\b(\d{2})\s*-\s*(\d{2})\b/);
  if (!m) return '';
  return m[2] && /^\d+$/.test(m[2]) ? m[1] + '-' + m[2] : m[1] + '+';
}

// ---- Read the placements file (every division in results also appears here).
const rows = parse(fs.readFileSync(path.join(DIR, 'placements.csv'), 'utf8'));
const head = rows.shift();
const col = (name) => head.indexOf(name);
const I = { sanction: col('sanction'), division: col('division'), sex: col('sex'),
  kind: col('class_kind') };

const keys = new Map();
for (const r of rows) {
  if (r.length < head.length) continue;
  const key = r[I.sanction] + '\u0000' + r[I.division];
  let k = keys.get(key);
  if (!k) {
    k = { sanction: r[I.sanction], division: r[I.division], n: 0,
      sex: new Map(), kind: new Map() };
    keys.set(key, k);
  }
  k.n++;
  for (const [m, v] of [[k.sex, r[I.sex]], [k.kind, r[I.kind]]]) {
    m.set(v, (m.get(v) || 0) + 1);
  }
}

const out = [['sanction', 'division', 'rows', 'level', 'division_group', 'sex', 'age_group',
  'needs_review', 'review_reason']];

const list = [...keys.values()].sort((a, b) =>
  a.sanction.localeCompare(b.sanction) || b.n - a.n || a.division.localeCompare(b.division));

for (const k of list) {
  const why = [];
  const kind = majority(k.kind);
  if (k.kind.size > 1) why.push('source class_kind varies');

  // Pro only when the source tags it pro AND the name says Pro. When the two
  // disagree the level is left blank for the maintainer (blank beats a guess).
  const namedPro = /\bpro\b/i.test(k.division);
  let level = 'Amateur';
  if (kind === 'pro' && namedPro) level = 'Pro';
  else if (kind === 'pro' || namedPro) { level = ''; why.push('source tag and name disagree on Pro'); }

  // Pro divisions can be masters or open; read which from the name.
  let group = kind === 'pro' ? (groupFromText(k.division) || 'Open') : (GROUPS[kind] || groupFromText(k.division));
  if (!group) why.push('division group unclear');
  if (!kind && group) why.push('group read from name');

  let sex = majority(k.sex);
  if (k.sex.size > 1) why.push('sex varies within division');
  if (!sex) {
    sex = sexFromText(k.division);
    if (sex) why.push('sex read from name');
    else why.push('sex unknown or mixed');
  }

  out.push([k.sanction, k.division, k.n, level, group, sex, ageFromText(k.division),
    why.length ? 'yes' : 'no', why.join('; ')]);
}

fs.writeFileSync(OUT, out.map((r) => r.map(csvField).join(',')).join('\n') + '\n');

const review = out.slice(1).filter((r) => r[7] === 'yes');
console.log('Wrote ' + path.relative(ROOT, OUT) + ': ' + (out.length - 1) + ' divisions, ' +
  review.length + ' marked for review (' +
  review.reduce((s, r) => s + r[2], 0) + ' of ' + rows.length + ' placement rows).');
