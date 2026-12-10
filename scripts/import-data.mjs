#!/usr/bin/env node
// Builds src/data/generated/dataset.json from the raw sources, reconciling two independent
// chart transcriptions, applying the errata manifest exactly once, and refusing to write
// anything if a single reference fails to resolve. Run: npm run import-data
// Source directory: $TOTAN_SOURCE_DIR (default ../_src_arabian). The sources are never
// copied into this repository.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as S from './lib/read-sources.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const sourceDir = path.resolve(root, process.env.TOTAN_SOURCE_DIR ?? '../_src_arabian');
const outFile = path.join(root, 'src/data/generated/dataset.json');
const reportFile = path.join(root, 'docs/DATA_REPORT.md');

const errata = JSON.parse(fs.readFileSync(path.join(root, 'data/errata.json'), 'utf8'));
const adjudications = JSON.parse(fs.readFileSync(path.join(root, 'data/chart-adjudications.json'), 'utf8')).entries;
const nounTable = JSON.parse(fs.readFileSync(path.join(root, 'data/nouns.json'), 'utf8')).nouns;
const cityCorrections = JSON.parse(fs.readFileSync(path.join(root, 'data/city-corrections.json'), 'utf8')).corrections;

const problems = [];
const notes = [];
const fail = (msg) => problems.push(msg);

const CHART_GAPS = [89, 96, 103, 104, 111, 112]; // Book of Tales prints no chart at these numbers.
const MAX_PARAGRAPH = 2700;

// ---------------------------------------------------------------- canonical names
const ADJECTIVE_CANON = { 'all-powerful': 'All-Powerful' };
const canonAdj = (s) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return ADJECTIVE_CANON[t.toLowerCase()] ?? t;
};
const key = (s) => s.toLowerCase().replace(/[`'’]/g, "'").replace(/\s+/g, ' ').trim();

// Matrix N rows are named after the terrain cards; the spreadsheet abbreviates a few.
const PLACE_CANON = {
  'lslands of camphor': 'Islands of Camphor',
  pearldiving: 'Pearl Diving',
  rhino: 'Rhinoceros',
  'valley of dogs': 'Valley of the Dogs',
};
const PLACE_ALIASES = {
  'magnetic mt.': 'Magnetic Mountain',
  'pavilion of black giant': 'Pavilion of the Black Giant',
  'palace 100 closets': 'Palace of 100 Closets',
  rhino: 'Rhinoceros',
  'valley of dogs': 'Valley of the Dogs',
};
const POWER_CANON = { 'selpuchre of solomon': 'Sepulchre of Solomon' };

// ---------------------------------------------------------------- load
const wb = await S.loadWorkbook(sourceDir);
const rawMatrices = S.readMatrices(wb);
const rawCharts = S.readChartsSheet(wb);
const uhCharts = S.readUniversalHeadCharts(sourceDir);
const rawCards = S.readEncounterCards(wb);
const rawPower = S.readPlacesOfPower(wb);

// ---------------------------------------------------------------- matrices
const matrices = rawMatrices.map((m) => {
  const rows = m.rows.map((r) => {
    let adjective = canonAdj(r.adjective);
    if (m.id === 'N') adjective = PLACE_CANON[key(adjective)] ?? adjective;
    const cells = r.values.map((v, i) => {
      if (v.paragraph == null) {
        if (!/^(n\/a|N\/A)$/.test(v.raw)) fail(`Matrix ${m.id} ${adjective}/${m.reactions[i].name}: unexpected non-numeric cell '${v.raw}'`);
        return null;
      }
      return v.paragraph;
    });
    return { adjective, cells, newIn2009: r.values.map((v) => v.newIn2009), sheetRow: r.sheetRow };
  });
  return { id: m.id, reactions: m.reactions.map((r) => r.name), rows, skippedRows: m.skippedRows };
});
const matrixById = new Map(matrices.map((m) => [m.id, m]));
const findRow = (matrixId, adjective) => matrixById.get(matrixId)?.rows.find((r) => key(r.adjective) === key(adjective));

// ---------------------------------------------------------------- errata: manifest checks
// Every patch must have a unique id, and no two patches may change the same thing; otherwise a
// patch could be "applied" and then logged a second time as already corrected.
const errataTarget = (t) => JSON.stringify(t.kind === 'matrix-cell' ? [t.kind, t.matrix, key(t.adjective), t.reaction] : t.kind === 'chart-entry' ? [t.kind, t.chart, t.roll, t.field] : [t.kind, t.paragraph ?? null]);
{
  const ids = new Set();
  const targets = new Map();
  for (const p of errata.patches) {
    if (ids.has(p.id)) fail(`Errata manifest: duplicate patch id ${p.id}`);
    ids.add(p.id);
    if (p.target.kind === 'matrix-cell' || p.target.kind === 'chart-entry') {
      const t = errataTarget(p.target);
      if (targets.has(t)) fail(`Errata manifest: ${p.id} and ${targets.get(t)} change the same ${p.target.kind}`);
      targets.set(t, p.id);
    }
  }
}
if (problems.length) {
  console.error(`\nImport FAILED with ${problems.length} problem(s):\n - ` + problems.join('\n - '));
  process.exit(1);
}

// ---------------------------------------------------------------- errata (matrix cells)
const errataLog = [];
for (const p of errata.patches) {
  if (p.target.kind !== 'matrix-cell') continue;
  const m = matrixById.get(p.target.matrix);
  const row = findRow(p.target.matrix, p.target.adjective);
  const ri = m?.reactions.indexOf(p.target.reaction) ?? -1;
  if (!row || ri < 0) { fail(`Errata ${p.id}: target not found`); continue; }
  const current = row.cells[ri];
  if (current === p.printed) {
    row.cells[ri] = p.corrected;
    errataLog.push({ id: p.id, outcome: 'applied', sourceValue: current, finalValue: p.corrected });
  } else if (current === p.corrected) {
    errataLog.push({ id: p.id, outcome: 'already-corrected-in-source', sourceValue: current, finalValue: p.corrected });
  } else {
    fail(`Errata ${p.id}: source holds ${current}, expected printed ${p.printed} or corrected ${p.corrected}`);
  }
}

// ---------------------------------------------------------------- charts: reconcile two transcriptions
const sheetByCell = new Map(rawCharts.map((r) => [`${r.chart}/${r.roll}`, r]));
const adjByCell = new Map(adjudications.map((a) => [`${a.chart}/${a.roll}`, a]));
const usedAdjudications = new Set();
const charts = [];
const chartIds = [...uhCharts.keys()].sort((a, b) => a - b);
for (let id = 1; id <= 121; id++) {
  if (CHART_GAPS.includes(id)) {
    if (uhCharts.has(id) || rawCharts.some((r) => r.chart === id)) fail(`Chart ${id} should not exist (no chart printed) but a source lists it`);
    continue;
  }
  if (!uhCharts.has(id)) fail(`Chart ${id} missing from Universal Head transcription`);
}
for (const id of chartIds) {
  const uh = uhCharts.get(id);
  const rows = [];
  for (let roll = 1; roll <= 12; roll++) {
    const u = uh.rows.find((r) => r.roll === roll);
    const s = sheetByCell.get(`${id}/${roll}`);
    if (!u || !s) { fail(`Chart ${id}/${roll}: missing in ${!u ? 'Universal Head' : 'spreadsheet'}`); continue; }
    let name = u.name;
    let matrix = u.matrix;
    const agree = key(u.name) === key(s.name) && u.matrix === s.matrix;
    const adj = adjByCell.get(`${id}/${roll}`);
    if (adj) {
      usedAdjudications.add(`${id}/${roll}`);
      if (agree) notes.push(`Chart ${id}/${roll}: adjudication present but sources already agree`);
      name = adj.value.name;
      matrix = adj.value.matrix;
    } else if (!agree) {
      fail(`Chart ${id}/${roll}: sources disagree (spreadsheet '${s.name}' [${s.matrix}] vs Universal Head '${u.name}' [${u.matrix}]) and no adjudication`);
    }
    rows.push({ roll, name: name.replace(/`/g, "'"), matrix });
  }
  charts.push({ id, rows });
}
for (const a of adjudications) if (!usedAdjudications.has(`${a.chart}/${a.roll}`)) fail(`Unused adjudication ${a.chart}/${a.roll}`);

// errata (chart entries)
for (const p of errata.patches) {
  if (p.target.kind !== 'chart-entry') continue;
  const row = charts.find((c) => c.id === p.target.chart)?.rows.find((r) => r.roll === p.target.roll);
  if (!row) { fail(`Errata ${p.id}: chart cell not found`); continue; }
  if (key(row.name) === key(p.printed)) {
    row.name = p.corrected;
    errataLog.push({ id: p.id, outcome: 'applied', sourceValue: p.printed, finalValue: p.corrected });
  } else if (key(row.name) === key(p.corrected)) {
    errataLog.push({ id: p.id, outcome: 'already-corrected-in-source', sourceValue: row.name, finalValue: p.corrected });
  } else fail(`Errata ${p.id}: chart holds '${row.name}', expected '${p.printed}' or '${p.corrected}'`);
}
for (const p of errata.patches) if (p.target.kind === 'paragraph-note') errataLog.push({ id: p.id, outcome: p.status === 'unconfirmed' ? 'advisory-only (unconfirmed)' : 'advisory-note' });

// ---------------------------------------------------------------- character cards → nouns for charts 84+
const characterCards = rawCards.character.map((c) => ({
  name: c.name === "Ne'er-do-Well" ? "Ne'er-do-well" : c.name,
  charts: { morning: c.morning, noon: c.noon, night: c.night },
}));
const nounsByChart = new Map();
for (const c of characterCards) for (const t of ['morning', 'noon', 'night']) {
  const id = c.charts[t];
  if (!nounsByChart.has(id)) nounsByChart.set(id, new Set());
  nounsByChart.get(id).add(c.name);
}

// split "Adjective Noun" using the matrix's own adjective list (longest match wins)
function splitEntry(name, matrixId) {
  const m = matrixById.get(matrixId);
  if (!m) return null;
  const candidates = m.rows.filter((r) => key(name) === key(r.adjective) || key(name).startsWith(key(r.adjective) + ' '));
  if (!candidates.length) return null;
  const best = candidates.sort((a, b) => b.adjective.length - a.adjective.length)[0];
  const noun = name.slice(best.adjective.length).trim();
  return { adjective: best.adjective, noun: noun || null };
}

for (const chart of charts) {
  for (const row of chart.rows) {
    const parts = splitEntry(row.name, row.matrix);
    if (!parts) { fail(`Chart ${chart.id}/${row.roll}: '${row.name}' has no row on matrix ${row.matrix}`); continue; }
    row.adjective = parts.adjective;
    if (chart.id >= 84) {
      if (parts.noun) fail(`Chart ${chart.id}/${row.roll}: character chart entry should be an adjective only, got '${row.name}'`);
      row.noun = null; // supplied by the character card
    } else {
      if (!parts.noun) fail(`Chart ${chart.id}/${row.roll}: '${row.name}' has no noun`);
      row.noun = parts.noun;
      const lastWord = parts.noun.split(' ').pop();
      if (!(parts.noun in nounTable) && !(lastWord in nounTable)) fail(`Chart ${chart.id}/${row.roll}: noun '${parts.noun}' missing from data/nouns.json`);
    }
  }
  if (chart.id >= 84) {
    const nouns = nounsByChart.get(chart.id);
    if (!nouns) fail(`Chart ${chart.id}: no character card points to it`);
    chart.characterNouns = nouns ? [...nouns].sort() : [];
    const letters = new Set(chart.rows.map((r) => r.matrix));
    if (letters.size !== 1) fail(`Chart ${chart.id}: character chart uses several matrices`);
    chart.matrix = [...letters][0];
  }
}
for (const [id] of nounsByChart) if (!charts.some((c) => c.id === id)) fail(`Character card points to missing chart ${id}`);

// ---------------------------------------------------------------- terrain + city cards
const TERRAINS = ['mountains', 'desert', 'sea', 'forest', 'city', 'island'];
const nPlaces = matrixById.get('N').rows.map((r) => r.adjective);
const terrainCards = rawCards.terrain.map((t) => {
  const byTerrain = {};
  let nCount = 0;
  for (const tr of TERRAINS) {
    const v = t.byTerrain[tr];
    if (v === 'N') { byTerrain[tr] = { kind: 'matrixN', place: t.name }; nCount++; }
    else if (/^\d+$/.test(v)) {
      const chart = Number(v);
      if (!charts.some((c) => c.id === chart) || chart > 83) fail(`Terrain card ${t.name}/${tr}: chart ${chart} invalid`);
      byTerrain[tr] = { kind: 'chart', chart };
    } else fail(`Terrain card ${t.name}/${tr}: bad value '${v}'`);
  }
  if (nCount !== 1) fail(`Terrain card ${t.name}: expected exactly one Matrix N terrain (rulebook p.8), found ${nCount}`);
  if (!nPlaces.includes(t.name)) fail(`Terrain card ${t.name}: no Matrix N row with that name`);
  return { name: t.name, byTerrain };
});
for (const p of nPlaces) if (!terrainCards.some((t) => t.name === p)) fail(`Matrix N row '${p}' has no terrain card`);

function parseCityResult(text, cardName, index) {
  const parts = text.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
  const out = { text, encounter: null };
  for (const part of parts) {
    let m;
    if (/^\d+ treasures?$/i.test(part)) continue; // an award ("1 treasure"), not an encounter
    if ((m = part.match(/^(\d{1,3}) (.+)$/))) {
      const chart = Number(m[1]);
      if (chart < 84) { fail(`City card ${cardName} result ${index}: '${part}' looks like a chart reference below 84`); continue; }
      const c = charts.find((x) => x.id === chart);
      if (!c) { fail(`City card ${cardName} result ${index}: chart ${chart} missing`); continue; }
      let noun = m[2].trim();
      if (/^efriteh$/i.test(noun)) noun = "'Efreeteh";
      const match = (c.characterNouns ?? []).find((n) => key(n) === key(noun));
      if (c.id >= 84 && !match) fail(`City card ${cardName} result ${index}: '${noun}' does not use chart ${chart}`);
      out.encounter = { kind: 'chart', chart, noun: match ?? noun };
    } else if ((m = part.match(/^N (.+)$/))) {
      const raw = m[1].trim();
      const place = PLACE_ALIASES[key(raw)] ?? nPlaces.find((p) => key(p) === key(raw));
      if (!place || !nPlaces.includes(place)) { fail(`City card ${cardName} result ${index}: unknown place '${raw}'`); continue; }
      out.encounter = { kind: 'matrix', matrix: 'N', adjective: place, noun: null };
    } else if ((m = part.match(/^([A-O]) (.+)$/))) {
      const letter = m[1];
      const parts2 = splitEntry(m[2].trim(), letter);
      if (!parts2) { fail(`City card ${cardName} result ${index}: '${m[2]}' not on matrix ${letter}`); continue; }
      let noun = parts2.noun ? parts2.noun.replace(/^Ghouleh$/i, 'Gooleh') : null;
      if (noun) noun = noun.charAt(0).toUpperCase() + noun.slice(1);
      out.encounter = { kind: 'matrix', matrix: letter, adjective: parts2.adjective, noun };
    }
  }
  return out;
}
// City card wording corrected from pictures of printed cards (data/city-corrections.json).
const cityCorrectionLog = [];
{
  const ids = new Set();
  const targets = new Set();
  for (const k of cityCorrections) {
    if (ids.has(k.id)) fail(`City correction: duplicate id ${k.id}`);
    if (targets.has(`${k.card}/${k.face}`)) fail(`City correction: ${k.card} result ${k.face} corrected twice`);
    ids.add(k.id);
    targets.add(`${k.card}/${k.face}`);
    const res = rawCards.cityResults.get(k.card);
    const current = res?.results[k.face - 1];
    if (current === undefined) { fail(`City correction ${k.id}: ${k.card} result ${k.face} not found`); continue; }
    if (current === k.sourceText) {
      res.results[k.face - 1] = k.corrected;
      cityCorrectionLog.push({ id: k.id, outcome: 'applied' });
    } else if (current === k.corrected) {
      cityCorrectionLog.push({ id: k.id, outcome: 'already-corrected-in-source' });
    } else fail(`City correction ${k.id}: source holds '${current}', expected '${k.sourceText}' or '${k.corrected}'`);
  }
}
const cityCards = rawCards.city.map((c) => {
  const res = rawCards.cityResults.get(c.name);
  if (!res) fail(`City card ${c.name}: no results row`);
  else if (res.chart !== c.chart) fail(`City card ${c.name}: chart ${c.chart} disagrees with results table ${res.chart}`);
  if (!charts.some((x) => x.id === c.chart) || c.chart > 83) fail(`City card ${c.name}: chart ${c.chart} invalid`);
  return {
    name: c.name,
    chart: c.chart,
    results: res ? res.results.map((t, i) => parseCityResult(t, c.name, i + 1)) : [],
  };
});

// ---------------------------------------------------------------- places of power
const placesOfPower = rawPower.map((p) => ({ name: POWER_CANON[key(p.name)] ?? p.name, paragraph: p.paragraph }));
if (placesOfPower.length !== 10) fail(`Expected 10 Places of Power (rulebook p.7), found ${placesOfPower.length}`);

// ---------------------------------------------------------------- skills (2009 names as printed in the Book of Tales)
const skills = [
  'Acting and Disguise', 'Appearance', 'Bargaining and Evaluation', 'Beguiling', 'Courtly Graces', 'Enduring Hardship',
  'Luck', 'Magic', 'Piety', 'Quick Thinking', 'Scholarship', 'Seamanship', 'Seduction', 'Stealth and Stealing',
  'Storytelling', 'Weapon Use', 'Wilderness Lore', 'Wisdom',
];

// ---------------------------------------------------------------- global validation
for (const m of matrices) {
  if (new Set(m.reactions).size !== m.reactions.length) fail(`Matrix ${m.id}: duplicate reaction`);
  if (new Set(m.rows.map((r) => key(r.adjective))).size !== m.rows.length) fail(`Matrix ${m.id}: duplicate adjective`);
  for (const r of m.rows) r.cells.forEach((p, i) => {
    if (p != null && (p < 2 || p > MAX_PARAGRAPH)) fail(`Matrix ${m.id} ${r.adjective}/${m.reactions[i]}: paragraph ${p} out of range`);
  });
}
// Rulebook fixtures (p.9–10): chart 4 as printed, and the Terrible row of matrix F.
const RULEBOOK_CHART_4 = ['Lost Merchant/L', 'Wicked Hag/C', 'Mad Slave/D', 'Friendly Merman/I', 'Mild Storm/F', 'Malicious Merman/I', 'Malicious Merman/I', 'Fearful Captain/I', 'Beautiful Shoals/F', 'Treacherous Shoals/F', 'Mad Captain/I', 'Terrible Storm/F'];
const c4 = charts.find((c) => c.id === 4);
RULEBOOK_CHART_4.forEach((exp, i) => {
  const got = `${c4.rows[i].name}/${c4.rows[i].matrix}`;
  if (got !== exp) fail(`Rulebook fixture chart 4 roll ${i + 1}: expected ${exp}, got ${got}`);
});
const F = matrixById.get('F');
const terrible = findRow('F', 'Terrible').cells;
const RULEBOOK_F_TERRIBLE = [703, 2171, 701, 2174, 2183, 713, 2189, 699];
if (JSON.stringify(terrible) !== JSON.stringify(RULEBOOK_F_TERRIBLE)) fail(`Rulebook fixture F/Terrible: got ${terrible}`);
if (JSON.stringify(F.reactions) !== JSON.stringify(['Pray', 'Avoid', 'Wait', 'Cry Out', 'Drink', 'Examine', 'Travel', 'Hide'])) fail(`Rulebook fixture F reactions: ${F.reactions}`);
// Status card fixtures: Imprisoned jailer die order maps onto matrix K rows.
const K_ORDER = ['Friendly', 'Foolish', 'Ugly', 'Crafty', 'Mad', 'Wicked'];
if (JSON.stringify(matrixById.get('K').rows.map((r) => r.adjective)) !== JSON.stringify(K_ORDER)) fail('Matrix K rows do not match the Imprisoned status card die order');
for (const [m, a] of [['G', 'Badly'], ['H', 'Pursuing'], ['L', 'Beautiful'], ['L', 'Handsome'], ['A', 'Beautiful'], ['A', 'Handsome']])
  if (!findRow(m, a)) fail(`Status card fixture: matrix ${m} lacks '${a}'`);

if (problems.length) {
  console.error(`\nImport FAILED with ${problems.length} problem(s):\n - ` + problems.join('\n - '));
  process.exit(1);
}

// ---------------------------------------------------------------- write
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(sourceDir, f))).digest('hex').slice(0, 16);
const dataset = {
  meta: {
    edition: 'Tales of the Arabian Nights — Z-Man Games 2009 English edition (ZMG 7031), 15-matrix Reaction Matrix (A–O)',
    generatedBy: 'scripts/import-data.mjs',
    datasetVersion: 1,
    sources: [
      { id: 'spreadsheet', file: S.SPREADSHEET, sha256: sha(S.SPREADSHEET), title: 'BGG file 298254 "Tales of the Arabian Nights Encounter Spreadsheet" (happylion, 2025)', usedFor: 'reaction matrices A–O, encounter cards, Places of Power; second chart transcription' },
      { id: 'universal-head', file: S.UH_PDF, sha256: sha(S.UH_PDF), title: 'Universal Head / Esoteric Order of Gamers, Tales of the Arabian Nights Encounter Charts v1.2 (May 2018)', usedFor: 'first chart transcription' },
      { id: 'book-scan', title: 'Book of Tales encounter charts scan (BGG file 45156, Typhon) and Book of Tales scan (Scribd 414746987)', usedFor: 'adjudicating chart disagreements; errata confirmation; skill names' },
      { id: 'rulebook', title: 'Z-Man rulebook (2009)', usedFor: 'procedures, worked example fixtures' },
      { id: 'faq', title: 'Z-Man FAQ v1.0', usedFor: 'errata' },
      { id: 'status-summary', title: 'BGG file 45581 Status Card Summary (LindyBurger)', usedFor: 'status-driven special encounters and reaction restrictions' },
    ],
    chartGaps: CHART_GAPS,
  },
  skills,
  matrices: matrices.map(({ id, reactions, rows }) => ({ id, reactions, rows: rows.map(({ adjective, cells }) => ({ adjective, cells })) })),
  charts: charts.map((c) => ({ id: c.id, ...(c.matrix ? { matrix: c.matrix, characterNouns: c.characterNouns } : {}), rows: c.rows.map(({ roll, adjective, noun, matrix }) => ({ roll, adjective, noun, matrix })) })),
  nouns: nounTable,
  cards: { character: characterCards, terrain: terrainCards, city: cityCards },
  placesOfPower,
  errata: { patches: errata.patches, log: errataLog, rewardTypos: errata.rewardTypos.entries },
  cityCorrections: cityCorrections.map((k) => ({ ...k, outcome: cityCorrectionLog.find((l) => l.id === k.id)?.outcome })),
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(dataset, null, 1) + '\n');

// ---------------------------------------------------------------- report
const cellCount = matrices.reduce((n, m) => n + m.rows.length * m.reactions.length, 0);
const nullCount = matrices.reduce((n, m) => n + m.rows.reduce((k, r) => k + r.cells.filter((c) => c == null).length, 0), 0);
const lines = [];
lines.push('# Data report', '', `Generated by \`npm run import-data\`. Do not edit by hand.`, '');
lines.push('## Coverage', '');
lines.push(`- Encounter charts: **${charts.length}** (1–121 except ${CHART_GAPS.join(', ')}, which the Book of Tales does not print as charts), ${charts.length * 12} entries.`);
lines.push(`- Reaction matrices: **${matrices.length}** (${matrices.map((m) => `${m.id}: ${m.rows.length}×${m.reactions.length}`).join(', ')}), ${cellCount} cells, ${nullCount} marked not available (N/A).`);
lines.push(`- Encounter cards: ${characterCards.length} character, ${terrainCards.length} terrain, ${cityCards.length} city = ${characterCards.length + terrainCards.length + cityCards.length} (FAQ: 55).`);
lines.push(`- Places of Power: ${placesOfPower.length}. Skills: ${skills.length}.`, '');
lines.push('## Cross-checks that passed', '');
lines.push('- Two independent chart transcriptions (BGG spreadsheet, Universal Head v1.2) compared cell by cell; all disagreements adjudicated against the Book of Tales scan (below).');
lines.push('- Every chart entry resolves to a row of its matrix; every character chart is used by a character card and uses a single matrix; every terrain card has exactly one Matrix N terrain (rulebook p.8); every Matrix N place has a terrain card.');
lines.push('- Rulebook fixtures: chart 4 as printed on p.9; Matrix F reactions and Terrible row (703 2171 701 2174 2183 713 2189 699) on p.10.');
lines.push('- Status-card fixtures: Matrix K rows follow the Imprisoned jailer die order; G/Badly, H/Pursuing, A and L Beautiful/Handsome rows exist.');
lines.push(`- Paragraph numbers all within 2–${MAX_PARAGRAPH}.`, '');
lines.push('## Chart adjudications', '', '| Chart/roll | Book of Tales prints | Evidence |', '|---|---|---|');
for (const a of adjudications) lines.push(`| ${a.chart}/${a.roll} | ${a.value.name} (${a.value.matrix}) | ${a.evidence} |`);
lines.push('', '## Errata', '', '| Patch | Status | Printed → corrected | Outcome |', '|---|---|---|---|');
for (const p of errata.patches) {
  const log = errataLog.find((l) => l.id === p.id);
  lines.push(`| ${p.id} | ${p.status} | ${p.printed ?? '—'} → ${p.corrected} | ${log?.outcome ?? '—'} |`);
}
lines.push('', '## City card wording', '', 'Corrected from a picture of the printed card; the spreadsheet shorthand loses the scope of these awards.', '', '| Card/result | Spreadsheet | Printed card | Evidence | Outcome |', '|---|---|---|---|---|');
for (const k of cityCorrections) lines.push(`| ${k.card}/${k.face} | ${k.sourceText} | ${k.corrected} | ${k.evidence} | ${cityCorrectionLog.find((l) => l.id === k.id)?.outcome ?? '—'} |`);
lines.push('', 'Other city cards use the same shorthand ("lose any status", "Upgrade any skill") and have not been checked against a picture of the card: Balts/2, Gaya/5, Leon/4 and Rome/5 (how many statuses), Su-Chou/2 (Talent to Master). The companion shows those as transcribed.');
lines.push('', '## Normalisations', '');
lines.push(`- Matrix N rows renamed to the terrain-card names: ${Object.entries(PLACE_CANON).map(([a, b]) => `${a} → ${b}`).join('; ')}.`);
lines.push('- "All-powerful" → "All-Powerful"; "Selpuchre of Solomon" → "Sepulchre of Solomon"; back-ticks in \'Efreet names → apostrophes.');
lines.push('- 1985-only matrix rows and columns (green in the spreadsheet) are excluded: ' + matrices.flatMap((m) => m.skippedRows.filter((s) => s.adjective).map((s) => `${m.id}/${s.adjective}`)).join(', ') + '.');
lines.push('', '## Single-source data (verify against the physical game)', '');
lines.push('- **Reaction matrices A–O**: only the BGG spreadsheet transcribes them. Checked against the rulebook sample row, both official matrix errata, the status cards and structural rules above; not yet compared cell-by-cell with a physical Reaction Matrix booklet.');
lines.push('- **Encounter card tables** (character/terrain/city): spreadsheet only; checked by the structural rules above and the rulebook examples (Magnetic Mountain sea → 2, mountains → Matrix N; Bantus → paragraph 8, card roll 2 → two wealth levels).');
lines.push('- **Places of Power paragraphs**: spreadsheet only.');
if (notes.length) lines.push('', '## Notes', '', ...notes.map((n) => `- ${n}`));
fs.mkdirSync(path.dirname(reportFile), { recursive: true });
fs.writeFileSync(reportFile, lines.join('\n') + '\n');

console.log(`OK: ${charts.length} charts, ${matrices.length} matrices (${cellCount} cells), ${characterCards.length + terrainCards.length + cityCards.length} cards, ${placesOfPower.length} Places of Power.`);
console.log('Errata:', errataLog.map((l) => `${l.id}=${l.outcome}`).join(', '));
if (notes.length) console.log('Notes:\n - ' + notes.join('\n - '));
