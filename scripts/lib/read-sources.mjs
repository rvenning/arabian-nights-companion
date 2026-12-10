// Reads the raw source files (kept OUTSIDE this repository) into plain JS structures.
// Nothing here decides game data on its own: scripts/import-data.mjs reconciles,
// validates and records provenance for everything these readers return.
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const SPREADSHEET = 'bgg/spreadsheet.xlsx';
export const UH_PDF = 'zip/TalesEncounterCharts.pdf';

const FONT = { RED: 'FFFF0000', BLUE: 'FF00B0F0', GREEN: 'FF00B050' };
const YELLOW = 'FFFFFF00';

function cellText(cell) {
  let v = cell.value;
  if (v && typeof v === 'object') {
    if ('result' in v) v = v.result;
    else if (v.richText) v = v.richText.map((t) => t.text).join('');
    else v = null;
  }
  return v == null ? '' : String(v);
}
function fontColour(cell) {
  return cell.font?.color?.argb ?? null;
}
function fillColour(cell) {
  const f = cell.fill;
  return f && f.type === 'pattern' && f.pattern === 'solid' ? f.fgColor?.argb ?? null : null;
}

export async function loadWorkbook(sourceDir) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(sourceDir, SPREADSHEET));
  return wb;
}

/**
 * Reaction matrices. The sheet lays the 15 matrices out as blocks: a header row whose
 * first cell is the matrix letter followed by reaction names, then one row per adjective.
 * Colour legend (row 1 of the sheet): green font = only in 1985, red font = reaction not
 * allowed in 1985 (new in 2009), blue font = no encounter in 1985, yellow fill = number
 * differs from 1985. Cells after the last 2009 reaction hold 1985 notes and are ignored.
 */
export function readMatrices(wb) {
  const ws = wb.getWorksheet('Reaction Matrix');
  const blocks = [];
  let current = null;
  const maxCol = 12;
  for (let r = 2; r <= 300; r++) {
    const row = ws.getRow(r);
    const first = cellText(row.getCell(1)).trim();
    const cells = [];
    for (let c = 2; c <= maxCol; c++) {
      const cell = row.getCell(c);
      cells.push({ text: cellText(cell).trim(), font: fontColour(cell), fill: fillColour(cell), col: c });
    }
    if (/^[A-O]$/.test(first)) {
      // Header row. 2009 reactions are the non-green, non-empty header cells.
      const reactions = [];
      for (const h of cells) {
        if (!h.text) break;
        if (h.font === FONT.GREEN) continue; // 1985-only reaction or a "was X" note
        reactions.push({ name: h.text, col: h.col });
      }
      current = { id: first, sheetRow: r, reactions, rows: [], skippedRows: [] };
      blocks.push(current);
      continue;
    }
    if (first === 'Power') {
      current = null; // Places of Power table handled by readPlacesOfPower
      continue;
    }
    if (!current) continue;
    if (!first) {
      if (cells.some((c) => c.text)) current.skippedRows.push({ sheetRow: r, reason: 'continuation row without adjective (1985 values)' });
      continue;
    }
    const adjCell = row.getCell(1);
    if (fontColour(adjCell) === FONT.GREEN) {
      current.skippedRows.push({ sheetRow: r, adjective: first, reason: 'row only in 1985 edition (green)' });
      continue;
    }
    const values = current.reactions.map((rx) => {
      const c = cells[rx.col - 2];
      const raw = c.text;
      const n = /^\d+$/.test(raw) ? Number(raw) : null;
      return {
        raw,
        paragraph: n,
        newIn2009: c.font === FONT.RED,
        noEncounterIn1985: c.font === FONT.BLUE,
        differsFrom1985: c.fill === YELLOW,
      };
    });
    current.rows.push({ adjective: first, sheetRow: r, values });
  }
  return blocks;
}

export function readPlacesOfPower(wb) {
  const ws = wb.getWorksheet('Reaction Matrix');
  const out = [];
  let inTable = false;
  for (let r = 2; r <= 320; r++) {
    const row = ws.getRow(r);
    const first = cellText(row.getCell(1)).trim();
    if (first === 'Power') { inTable = true; continue; }
    if (!inTable) continue;
    if (!first) break;
    const start = cellText(row.getCell(3)).trim();
    out.push({ name: first, paragraph: Number(start), sheetRow: r, newIn2009: fontColour(row.getCell(3)) === FONT.RED });
  }
  return out;
}

export function readChartsSheet(wb) {
  const ws = wb.getWorksheet('Encounter Charts');
  const out = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const chart = Number(cellText(row.getCell(2)));
    const roll = Number(cellText(row.getCell(3)));
    const matrix = cellText(row.getCell(4)).trim();
    const name = cellText(row.getCell(5)).replace(/\s+/g, ' ').trim();
    if (!chart || !roll) return;
    out.push({ chart, roll, matrix, name, sheetRow: r });
  });
  return out;
}

export function readEncounterCards(wb) {
  const ws = wb.getWorksheet('Encounter Cards');
  const character = [];
  const city = [];
  const terrain = [];
  const cityResults = new Map();
  ws.eachRow((row, r) => {
    if (r <= 2) return;
    const name = cellText(row.getCell(1)).trim();
    const type = cellText(row.getCell(2)).trim();
    const v = (c) => cellText(row.getCell(c)).trim();
    if (type === 'character') character.push({ name, morning: Number(v(3)), noon: Number(v(4)), night: Number(v(5)), sheetRow: r });
    else if (type === 'city') city.push({ name, chart: Number(v(3)), sheetRow: r });
    else if (type === 'terrain')
      terrain.push({
        name,
        sheetRow: r,
        byTerrain: { mountains: v(3), desert: v(4), sea: v(5), forest: v(6), city: v(7), island: v(8) },
      });
    // City card award table (2009): columns 22..29 = Number, Name, results 1..6.
    const cName = v(23);
    if (cName && /^\d+$/.test(v(22))) {
      cityResults.set(cName, { chart: Number(v(22)), results: [v(24), v(25), v(26), v(27), v(28), v(29)], sheetRow: r });
    }
  });
  return { character, city, terrain, cityResults };
}

export function readMap(wb) {
  const ws = wb.getWorksheet('Map');
  const out = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const v = (c) => cellText(row.getCell(c)).trim();
    if (!v(1)) return;
    out.push({ grid: v(1), terrain: v(2), number: v(3), name: v(4), region: v(5) });
  });
  return out;
}

/**
 * Universal Head "Encounter Charts" reference sheet (v1.2, May 2018) — an independent
 * transcription of the Book of Tales charts, used to cross-check every chart cell.
 */
export function readUniversalHeadCharts(sourceDir) {
  const pdf = path.join(sourceDir, UH_PDF);
  // Pin the output encoding: pdftotext's default differs between Xpdf and Poppler builds, and
  // curly quotes then decode differently. ASCII7 turns them into plain apostrophes everywhere.
  const text = execFileSync('pdftotext', ['-enc', 'ASCII7', '-layout', pdf, '-'], { encoding: 'latin1' });
  const lines = text.split(/\r?\n/);
  const charts = new Map();
  let header = null;
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    // Header lines: chart numbers optionally followed by "(Matrix X)".
    const headerTokens = t.split(/\s{2,}/);
    if (headerTokens.every((tok) => /^\d{1,3}( \(Matrix [A-O]\))?$/.test(tok))) {
      header = headerTokens.map((tok) => {
        const m = tok.match(/^(\d+)(?: \(Matrix ([A-O])\))?$/);
        return { chart: Number(m[1]), matrix: m[2] ?? null };
      });
      for (const h of header) if (!charts.has(h.chart)) charts.set(h.chart, { chart: h.chart, matrix: h.matrix, rows: [] });
      continue;
    }
    if (!header) continue;
    // Entry lines: "<roll> <text>" repeated once per header column.
    const re = /(\d{1,2}) (.+?)(?=\s{2,}\d{1,2} |\s*$)/g;
    const entries = [];
    let m;
    while ((m = re.exec(t))) entries.push({ roll: Number(m[1]), text: m[2].trim() });
    if (entries.length !== header.length) {
      throw new Error(`UH parse: expected ${header.length} entries, got ${entries.length} in line: ${t}`);
    }
    entries.forEach((e, i) => {
      const chart = charts.get(header[i].chart);
      const mm = e.text.match(/^(.*?)\s*\(([A-O])\)$/);
      chart.rows.push({ roll: e.roll, name: mm ? mm[1] : e.text, matrix: mm ? mm[2] : header[i].matrix });
    });
  }
  return charts;
}

export function fileExists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}
