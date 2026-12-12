#!/usr/bin/env node
/*
 * Imports the Strongman Results open data files into
 * data/external/strongmanresults/.
 *
 * Source: https://strongmanresults.com/data/ (CC BY 4.0).
 * Download the nine CSVs from that page into one folder, then run:
 *
 *   node scripts/import-strongmanresults.js <folder-with-downloaded-csvs>
 *
 * Every kept row is copied byte for byte as published. Rows are only removed,
 * never edited, for three reasons:
 *   1. Children's divisions (see KIDS_DIVISION below). Teen divisions are kept.
 *   2. Team divisions (see TEAM_DIVISION below). OpenStrongman tracks
 *      individual results only.
 *   3. Rows where any field contains an email address (an email typed into the
 *      athlete name field at the source).
 *
 * Writes the cleaned files plus SOURCE.json, which records the download's
 * checksums and how many rows were removed and why. No dependencies.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'external', 'strongmanresults');
const FILES = ['placements.csv'].concat(
  [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y) => 'results-' + y + '.csv')
);

// Children's divisions as named at the source. Teen divisions are kept.
const KIDS_DIVISION = /\bkids?\b|junior titans/i;
// Team divisions as named at the source, such as "Open T HW (+)" or
// "Open co-ed team LW (370-)".
const TEAM_DIVISION = /\bteams?\b|co-?ed|team_null|^\w+\s+T\b/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;

// Splits CSV text into records, keeping each record's exact original text
// (quotes, embedded newlines and line ending included).
function records(text) {
  const out = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === '\n' && !inQuotes) {
      out.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

// Parses one record's text into field values.
function fields(rec) {
  const line = rec.replace(/\r?\n$/, '');
  const vals = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else cur += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { vals.push(cur); cur = ''; }
    else cur += c;
  }
  vals.push(cur);
  return vals;
}

const src = process.argv[2];
if (!src) {
  console.error('Usage: node scripts/import-strongmanresults.js <folder-with-downloaded-csvs>');
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });
const report = {
  source: 'https://strongmanresults.com/data/',
  license: 'CC BY 4.0',
  attribution: 'Strongman Results (strongmanresults.com); original scoring source: Iron Podium (ironpodium.com)',
  imported: new Date().toISOString().slice(0, 10),
  files: {},
};

for (const name of FILES) {
  const buf = fs.readFileSync(path.join(src, name));
  const text = buf.toString('utf8');
  const recs = records(text);
  const header = fields(recs[0]).map((h) => h.replace(/^﻿/, ''));
  const divCol = header.indexOf('division');
  if (divCol < 0) throw new Error(name + ': no "division" column');

  const kept = [recs[0]];
  let kids = 0;
  let teams = 0;
  let emails = 0;
  for (const rec of recs.slice(1)) {
    if (!rec.trim()) continue;
    const vals = fields(rec);
    if (KIDS_DIVISION.test(vals[divCol] || '')) { kids++; continue; }
    if (TEAM_DIVISION.test(vals[divCol] || '')) { teams++; continue; }
    if (vals.some((v) => EMAIL.test(v))) { emails++; continue; }
    kept.push(rec);
  }
  fs.writeFileSync(path.join(OUT, name), kept.join(''));
  report.files[name] = {
    source_sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    source_rows: recs.length - 1,
    kept_rows: kept.length - 1,
    removed_kids_divisions: kids,
    removed_team_divisions: teams,
    removed_email_in_field: emails,
  };
  console.log(name + ': kept ' + (kept.length - 1) + ', removed ' + kids + ' kids rows, ' + teams + ' team rows, ' + emails + ' email rows');
}

fs.writeFileSync(path.join(OUT, 'SOURCE.json'), JSON.stringify(report, null, 2) + '\n');
