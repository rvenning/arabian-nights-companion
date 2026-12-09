// Step 1 of the rulebook's encounter procedure: discover who or what you meet.
import { chartRow, dataset, findMatrixRow, getChart, getMatrix, nounSex } from './data';
import type { CardTarget, ChartRow, MatrixId, NounSex, Player, Sex, Terrain, TimeOfDay } from './types';

/** Rulebook p.9: +1 with 3 or 4 Destiny Points, +2 with 5 or more. */
export function destinyBonus(destinyPoints: number): 0 | 1 | 2 {
  if (!Number.isInteger(destinyPoints) || destinyPoints < 0) throw new RangeError(`Destiny Points must be a whole number ≥ 0 (got ${destinyPoints})`);
  if (destinyPoints >= 5) return 2;
  if (destinyPoints >= 3) return 1;
  return 0;
}

export interface ChartCalculation {
  die: number;
  terrainModifier: number;
  destinyPoints: number;
  destinyBonus: 0 | 1 | 2;
  total: number;
  /** The entry looked up on the chart: totals above 12 are resolved as 12. */
  index: number;
  capped: boolean;
}

export const MAX_TERRAIN_MODIFIER = 6;

/** Rulebook p.9: die + number in the gem or city icon + Destiny bonus, capped at 12. */
export function chartCalculation(die: number, terrainModifier: number, destinyPoints: number): ChartCalculation {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`Die must be 1–6 (got ${die})`);
  if (!Number.isInteger(terrainModifier) || terrainModifier < 0 || terrainModifier > MAX_TERRAIN_MODIFIER)
    throw new RangeError(`Terrain modifier must be 0–${MAX_TERRAIN_MODIFIER} (got ${terrainModifier})`);
  const bonus = destinyBonus(destinyPoints);
  const total = die + terrainModifier + bonus;
  return { die, terrainModifier, destinyPoints, destinyBonus: bonus, total, index: Math.min(total, 12), capped: total > 12 };
}

/** What the drawn card, a paragraph or a status tells you to do. */
export type EncounterSource =
  | { kind: 'characterCard'; card: string; time: TimeOfDay }
  | { kind: 'terrainCard'; card: string; terrain: Terrain }
  | { kind: 'cityCard'; card: string }
  | { kind: 'chart'; chart: number; noun?: string | null }
  | { kind: 'matrix'; matrix: MatrixId; adjective: string; noun?: string | null }
  | { kind: 'paragraph'; paragraph: number }
  | { kind: 'placeOfPower'; place: string }
  | { kind: 'imprisoned' }
  | { kind: 'badlyLost' }
  | { kind: 'pursued' }
  | { kind: 'loveStruck' };

/** Where a source leads before any reaction is chosen. */
export type Route =
  | { route: 'chart'; chart: number; noun: string | null; nounOptions: string[] }
  | { route: 'matrix'; subject: Subject }
  | { route: 'paragraph'; paragraph: number; label: string }
  | { route: 'tableRoll'; table: 'jailer' | 'loveStruck' | 'pursuer' }
  | { route: 'invalid'; reason: string };

export interface Subject {
  matrix: MatrixId;
  adjective: string;
  noun: string | null;
  /** Human label, e.g. "Terrible Storm", "Crafty Jailer", "Magnetic Mountain". */
  label: string;
  sex: NounSex;
  /** Love Struck: the Court option is compulsory. */
  mustCourt?: boolean;
  /** Where it came from, for history: e.g. "Chart 4, entry 12". */
  origin: string;
}

export function currentSex(player: Pick<Player, 'startingSex' | 'conditions'>): Sex {
  return player.conditions.sexChanged ? (player.startingSex === 'male' ? 'female' : 'male') : player.startingSex;
}

export function subjectLabel(adjective: string, noun: string | null): string {
  return noun ? `${adjective} ${noun}` : adjective;
}

function matrixSubject(matrix: MatrixId, adjective: string, noun: string | null, origin: string, extra: Partial<Subject> = {}): Subject | null {
  const row = findMatrixRow(matrix, adjective);
  if (!row) return null;
  return { matrix, adjective: row.adjective, noun, label: subjectLabel(row.adjective, noun), sex: nounSex(noun), origin, ...extra };
}

export function resolveSource(source: EncounterSource): Route {
  switch (source.kind) {
    case 'characterCard': {
      const card = dataset.cards.character.find((c) => c.name === source.card);
      if (!card) return { route: 'invalid', reason: `Unknown character card ${source.card}` };
      return { route: 'chart', chart: card.charts[source.time], noun: card.name, nounOptions: [card.name] };
    }
    case 'terrainCard': {
      const card = dataset.cards.terrain.find((c) => c.name === source.card);
      if (!card) return { route: 'invalid', reason: `Unknown terrain card ${source.card}` };
      const target: CardTarget = card.byTerrain[source.terrain];
      if (target.kind === 'matrixN') {
        const s = matrixSubject('N', target.place, null, `${card.name} card (${source.terrain}) → Reaction Matrix N`);
        return s ? { route: 'matrix', subject: s } : { route: 'invalid', reason: `Matrix N has no ${target.place}` };
      }
      return { route: 'chart', chart: target.chart, noun: null, nounOptions: [] };
    }
    case 'cityCard': {
      const card = dataset.cards.city.find((c) => c.name === source.card);
      if (!card) return { route: 'invalid', reason: `Unknown city card ${source.card}` };
      return { route: 'chart', chart: card.chart, noun: null, nounOptions: [] };
    }
    case 'chart': {
      const chart = getChart(source.chart);
      if (!chart) return { route: 'invalid', reason: `There is no encounter chart ${source.chart} in the Book of Tales` };
      const options = chart.characterNouns ?? [];
      const noun = source.noun ?? (options.length === 1 ? options[0]! : null);
      return { route: 'chart', chart: chart.id, noun, nounOptions: options };
    }
    case 'matrix': {
      const s = matrixSubject(source.matrix, source.adjective, source.noun ?? null, `Reaction Matrix ${source.matrix}, directly`);
      return s ? { route: 'matrix', subject: s } : { route: 'invalid', reason: `Matrix ${source.matrix} has no line "${source.adjective}"` };
    }
    case 'paragraph':
      if (!Number.isInteger(source.paragraph) || source.paragraph < 1 || source.paragraph > 2700) return { route: 'invalid', reason: 'Paragraph numbers run from 1 to about 2600' };
      return { route: 'paragraph', paragraph: source.paragraph, label: `Paragraph ${source.paragraph}` };
    case 'placeOfPower': {
      const p = dataset.placesOfPower.find((x) => x.name === source.place);
      if (!p) return { route: 'invalid', reason: `Unknown Place of Power ${source.place}` };
      return { route: 'paragraph', paragraph: p.paragraph, label: p.name };
    }
    case 'imprisoned':
      return { route: 'tableRoll', table: 'jailer' };
    case 'loveStruck':
      return { route: 'tableRoll', table: 'loveStruck' };
    case 'pursued':
      return { route: 'tableRoll', table: 'pursuer' };
    case 'badlyLost': {
      const s = matrixSubject('G', 'Badly', 'Lost', 'Lost status: Badly Lost encounter on Reaction Matrix G');
      return s ? { route: 'matrix', subject: s } : { route: 'invalid', reason: 'Matrix G is missing the Badly line' };
    }
  }
}

/** Imprisoned status card: 1 Friendly, 2 Foolish, 3 Ugly, 4 Crafty, 5 Mad, 6 Wicked — on Matrix K. */
export function jailerSubject(die: number): Subject {
  const row = getMatrix('K').rows[die - 1];
  if (!row || die < 1 || die > 6) throw new RangeError(`Jailer die must be 1–6 (got ${die})`);
  return { matrix: 'K', adjective: row.adjective, noun: 'Jailer', label: `${row.adjective} Jailer`, sex: 'unknown', origin: `Imprisoned: jailer die ${die} → Reaction Matrix K` };
}

/**
 * Love Struck status card: 1–3 Beautiful Maiden / Handsome Soldier (Matrix L),
 * 4–6 Beautiful Princess / Handsome Prince (Matrix A). You must choose Court.
 * The beloved is of the opposite sex to the character's current sex.
 */
export function loveStruckSubject(die: number, playerSex: Sex): Subject {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`Love Struck die must be 1–6 (got ${die})`);
  const onL = die <= 3;
  const matrix: MatrixId = onL ? 'L' : 'A';
  const wantsFemale = playerSex === 'male';
  const adjective = wantsFemale ? 'Beautiful' : 'Handsome';
  const noun = onL ? (wantsFemale ? 'Maiden' : 'Soldier') : wantsFemale ? 'Princess' : 'Prince';
  return {
    matrix,
    adjective,
    noun,
    label: `${adjective} ${noun}`,
    sex: wantsFemale ? 'female' : 'male',
    mustCourt: true,
    origin: `Love Struck: die ${die} → Reaction Matrix ${matrix}`,
  };
}

/** Pursued status card: before your encounter roll a die; on 1 or 2 your pursuer finds you (Matrix H, Pursuing). */
export function pursuerFinds(die: number): boolean {
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`Pursuit die must be 1–6 (got ${die})`);
  return die <= 2;
}
export function pursuerSubject(die: number): Subject {
  const row = getMatrix('H').rows.find((r) => r.adjective === 'Pursuing')!;
  return { matrix: 'H', adjective: row.adjective, noun: null, label: 'Your Pursuer', sex: 'unknown', origin: `Pursued: die ${die} → Reaction Matrix H (Pursuing)` };
}

export function chartSubject(chartId: number, index: number, noun: string | null): Subject {
  const row: ChartRow | undefined = chartRow(chartId, index);
  if (!row) throw new RangeError(`Chart ${chartId} has no entry ${index}`);
  const n = row.noun ?? noun;
  const s = matrixSubject(row.matrix, row.adjective, n, `Chart ${chartId}, entry ${index}`);
  if (!s) throw new Error(`Chart ${chartId}/${index} points to a missing matrix line`);
  return s;
}

