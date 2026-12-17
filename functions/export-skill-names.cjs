#!/usr/bin/env node
'use strict';

/**
 * export-skill-names.cjs — READ-ONLY export of every agent/skill name on prod → .xlsx
 *
 * What it does:
 *   - Pulls ALL docs from `agents` (project wolfy-481609, Firestore named DB `ai-agent-lib`).
 *     Read-only: nothing is ever written back to Firestore.
 *   - Writes skill-file-names.xlsx with 9 columns, including a DRAFT
 *     "Suggested File Name" column (proposal only — no rename happens here).
 *   - Rows whose NAME contains special characters or non-English script are
 *     highlighted red (Excel "Bad" style). Display names are pulled as-is,
 *     never modified.
 *
 * Usage:
 *   node functions/export-skill-names.cjs             # real pull (needs ADC)
 *   node functions/export-skill-names.cjs --sample   # built-in sample docs, no Firestore
 *
 * Draft naming standard (PROPOSAL — to be decided with the team):
 *   - lowercase; runs of anything that is not a letter/digit → single "-"
 *   - apostrophes dropped ("Kob's" → "kobs"); spaces → "-"
 *   - Thai script kept as-is (row flagged red for a human decision)
 *   - attached file's extension preserved ("tc writer (1).zip" → "tc-writer.zip")
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PROJECT_ID = 'wolfy-481609';
const DB_NAME = 'ai-agent-lib';
const MAX_NAME_LEN = 120; // mirrors the safeName() cap in functions/endpointFileRules.js
const THAI_RE = /[฀-๿]/;

// ---------------------------------------------------------------- name analysis

function slugify(raw) {
  return String(raw || '')
    .replace(/['’']/g, '')
    .replace(/[^0-9A-Za-z฀-๿]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, MAX_NAME_LEN);
}

function extOf(fileName) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(fileName || ''));
  return m ? m[1].toLowerCase() : '';
}

// Red rule: the NAME contains anything beyond English letters, digits, spaces, hyphens.
function nameIssues(name) {
  if (!name || !String(name).trim()) return ['missing name'];
  const issues = [];
  if (THAI_RE.test(name)) issues.push('Thai script');
  const specials = [...new Set((name.match(/[^A-Za-z0-9 -]/g) || []).filter((ch) => !THAI_RE.test(ch)))];
  if (specials.length) issues.push('special: ' + specials.join(' '));
  return issues;
}

function typeLabel(d) {
  if (d.isWorkflow === true) return 'Workflow';
  if (d.aiAgent === false && d.skillMd === true) return 'Skill';
  return 'Agent';
}

function statusLabel(d) {
  if (d.archived === true) return 'Archived';
  if (d.approvalStatus === 'approved') return 'Live';
  if (d.approvalStatus === 'rejected') return 'Rejected';
  if (d.approvalStatus === 'pending') return 'Pending';
  return d.approvalStatus || '—';
}

function endpointKind(d) {
  if (d.endpointFile && d.endpointFile.storagePath) return 'File';
  if (d.endpoint) return 'URL';
  return '—';
}

function buildRows(docs) {
  const nameCount = new Map();
  for (const d of docs) {
    const key = String(d.agentName || d.name || '').trim().toLowerCase();
    nameCount.set(key, (nameCount.get(key) || 0) + 1);
  }
  const rows = docs.map((d) => {
    const name = String(d.agentName || d.name || '');
    const issues = nameIssues(name);
    const red = issues.length > 0; // red = special chars / non-English in the NAME only
    const kind = endpointKind(d);
    const currentFile = (d.endpointFile && d.endpointFile.name) || '';
    const slug = slugify(name);
    let suggested = '';
    if (slug) {
      suggested = slug;
      if (kind === 'File') {
        const ext = extOf(currentFile);
        if (ext) suggested += '.' + ext;
      }
    } else if (name) {
      issues.push('empty slug');
    }
    const dup = nameCount.get(name.trim().toLowerCase()) || 0;
    if (dup > 1) issues.push('duplicate name (' + dup + ' docs)');
    return {
      name,
      type: typeLabel(d),
      status: statusLabel(d),
      endpoint: kind,
      currentFile,
      suggested,
      issues,
      red,
      id: d.id || '',
    };
  });
  const order = { Live: 0, Pending: 1, Rejected: 2, Archived: 3 };
  rows.sort((a, b) => ((order[a.status] ?? 9) - (order[b.status] ?? 9)) || a.name.localeCompare(b.name));
  return rows;
}

// ---------------------------------------------------------------- minimal xlsx writer (no dependencies)

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function zipFiles(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const local = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const comp = zlib.deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); // local file header signature
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0, 6); // flags
    lh.writeUInt16LE(8, 8); // method: deflate
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28); // extra len
    local.push(lh, nameBuf, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); // central directory signature
    ch.writeUInt16LE(0x0314, 4); // version made by
    ch.writeUInt16LE(20, 6); // version needed
    ch.writeUInt16LE(0, 8); // flags
    ch.writeUInt16LE(8, 10); // method
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30); // extra len
    ch.writeUInt16LE(0, 32); // comment len
    ch.writeUInt16LE(0, 34); // disk start
    ch.writeUInt16LE(0, 36); // internal attrs
    ch.writeUInt32LE(0, 38); // external attrs
    ch.writeUInt32LE(offset, 42); // local header offset
    central.push(Buffer.concat([ch, nameBuf]));

    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk
  eocd.writeUInt16LE(0, 6); // cd disk
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len
  return Buffer.concat([...local, cd, eocd]);
}

// ---------------------------------------------------------------- OOXML parts

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function esc(s) {
  return String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const HEADERS = ['No.', 'Agent/Skill Name', 'Type', 'Status', 'Endpoint', 'Current File Name', 'Suggested File Name', 'Issue', 'Doc ID'];
const COL_WIDTHS = [5, 46, 10, 10, 12, 34, 42, 36, 22];

function colLetter(i) {
  return String.fromCharCode(65 + i); // A..I (9 columns)
}

function cellXml(ref, style, value) {
  if (value === null || value === undefined || value === '') {
    return '<c r="' + ref + '" s="' + style + '"/>';
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
  }
  return '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t xml:space="preserve">' + esc(value) + '</t></is></c>';
}

function sheetXml(rows) {
  const cols = COL_WIDTHS.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('');
  const head = HEADERS.map((h, i) => cellXml(colLetter(i) + '1', 1, h)).join('');
  const body = rows
    .map((r, idx) => {
      const rn = idx + 2;
      const s = r.red ? 3 : 2;
      const vals = [idx + 1, r.name, r.type, r.status, r.endpoint, r.currentFile, r.suggested, r.issues.join('; '), r.id];
      const cells = vals.map((v, i) => cellXml(colLetter(i) + rn, s, v)).join('');
      return '<row r="' + rn + '">' + cells + '</row>';
    })
    .join('');
  const last = rows.length + 1;
  return (
    XML_HEAD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<dimension ref="A1:I' + last + '"/>' +
    '<sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    '<cols>' + cols + '</cols>' +
    '<sheetData><row r="1">' + head + '</row>' + body + '</sheetData>' +
    '<autoFilter ref="A1:I' + last + '"/>' +
    '</worksheet>'
  );
}

// Excel "Bad" style for red rows: fill FFC7CE + font 9C0006.
const STYLES_XML =
  XML_HEAD +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="3">' +
  '<font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
  '<font><sz val="11"/><color rgb="FF9C0006"/><name val="Calibri"/></font>' +
  '</fonts>' +
  '<fills count="4">' +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF44546A"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFC7CE"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="2">' +
  '<border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left style="thin"><color rgb="FFD9D9D9"/></left><right style="thin"><color rgb="FFD9D9D9"/></right><top style="thin"><color rgb="FFD9D9D9"/></top><bottom style="thin"><color rgb="FFD9D9D9"/></bottom><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

const CONTENT_TYPES_XML =
  XML_HEAD +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
  '</Types>';

const ROOT_RELS_XML =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '</Relationships>';

const WORKBOOK_XML =
  XML_HEAD +
  '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
  '<sheets><sheet name="Skill Names" sheetId="1" r:id="rId1"/></sheets>' +
  '</workbook>';

const WORKBOOK_RELS_XML =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

function buildWorkbook(rows) {
  return zipFiles([
    { name: '[Content_Types].xml', data: CONTENT_TYPES_XML },
    { name: '_rels/.rels', data: ROOT_RELS_XML },
    { name: 'xl/workbook.xml', data: WORKBOOK_XML },
    { name: 'xl/_rels/workbook.xml.rels', data: WORKBOOK_RELS_XML },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml(rows) },
    { name: 'xl/styles.xml', data: STYLES_XML },
  ]);
}

// ---------------------------------------------------------------- prod pull (read-only)

async function pullDocs() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('FIRESTORE_EMULATOR_HOST is set — refusing to "pull prod" from the emulator. Unset it and retry.');
  }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  console.log('Pulling agents from project ' + PROJECT_ID + ', Firestore DB "' + DB_NAME + '" (read-only)...');
  const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore(app, DB_NAME);
  const snap = await db.collection('agents').get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---------------------------------------------------------------- sample docs (offline demo)

const SAMPLE_DOCS = [
  { id: 'agent_0001', agentName: 'TC Writer', aiAgent: false, skillMd: true, approvalStatus: 'approved', endpointFile: { name: 'tc writer (1).zip', storagePath: 'endpointFiles/agent_0001/v2/tc writer (1).zip' } },
  { id: 'agent_0002', agentName: 'TDG – Test-Driven Generation', aiAgent: true, skillMd: false, approvalStatus: 'approved', endpoint: 'https://gitdev.example.com/tdg' },
  { id: 'agent_0003', agentName: 'ช่วยเขียนเทสเคส', aiAgent: false, skillMd: true, approvalStatus: 'approved', endpointFile: { name: 'help-testcase.md', storagePath: 'endpointFiles/agent_0003/help-testcase.md' } },
  { id: 'agent_0004', agentName: 'Q&A Checker (v2)', aiAgent: false, skillMd: true, approvalStatus: 'approved', endpointFile: { name: 'qna_checker_v2.zip', storagePath: 'endpointFiles/agent_0004/v1/qna_checker_v2.zip' } },
  { id: 'agent_0005', agentName: 'DailySync.md', aiAgent: false, skillMd: true, approvalStatus: 'approved', internalTool: true },
  { id: 'agent_0006', agentName: 'RCA Fix Assistant', aiAgent: true, skillMd: false, approvalStatus: 'approved' },
  { id: 'agent_0007', agentName: 'AI Writer', aiAgent: true, skillMd: false, approvalStatus: 'approved', endpointFile: { name: 'AI Writer.zip', storagePath: 'endpointFiles/agent_0007/v1/AI Writer.zip' } },
  { id: 'agent_0008', agentName: 'AI Writer', aiAgent: true, skillMd: false, approvalStatus: 'rejected' },
  { id: 'agent_0009', agentName: 'AQM Architecture Quality Advisory', aiAgent: true, skillMd: false, approvalStatus: 'approved', archived: true, endpoint: 'https://wolfy-ai-library.web.app/f/agent_0009' },
];

// ---------------------------------------------------------------- main

async function main() {
  const sample = process.argv.includes('--sample');
  const docs = sample ? SAMPLE_DOCS : await pullDocs();
  const rows = buildRows(docs);
  const buf = buildWorkbook(rows);
  const outName = sample ? 'skill-file-names-sample.xlsx' : 'skill-file-names.xlsx';
  const outPath = path.resolve(outName);
  fs.writeFileSync(outPath, buf);

  const byStatus = {};
  for (const r of rows) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  const byEndpoint = {};
  for (const r of rows) byEndpoint[r.endpoint] = (byEndpoint[r.endpoint] || 0) + 1;
  const red = rows.filter((r) => r.red);
  const dupNames = new Set(rows.filter((r) => r.issues.some((i) => i.startsWith('duplicate'))).map((r) => r.name.trim().toLowerCase()));

  console.log('Wrote ' + outPath);
  console.log('Rows: ' + rows.length + (sample ? ' (SAMPLE — not prod data)' : ''));
  console.log('Status: ' + Object.entries(byStatus).map(([k, v]) => k + ' ' + v).join(' · '));
  console.log('Endpoint: ' + Object.entries(byEndpoint).map(([k, v]) => k + ' ' + v).join(' · '));
  console.log('Duplicate names: ' + dupNames.size);
  console.log('RED rows (special chars / non-English in name): ' + red.length);
  for (const r of red.slice(0, 40)) console.log('  - ' + r.name + '  [' + r.issues.join('; ') + ']');
  if (red.length > 40) console.log('  ... and ' + (red.length - 40) + ' more (see the Excel file)');
}

main().catch((err) => {
  console.error('ERROR:', err && err.message ? err.message : err);
  if (/application.default|credential/i.test(String(err && err.message))) {
    console.error('Hint: ADC required — run `gcloud auth application-default login` first.');
  }
  process.exitCode = 1;
});
