import raw from '../data/generated/dataset.json';
import type { Chart, ChartRow, CharacterId, Dataset, Matrix, MatrixId, MatrixRow, NounSex, Sex } from './types';

export const dataset = raw as unknown as Dataset;

const matrixMap = new Map(dataset.matrices.map((m) => [m.id, m]));
const chartMap = new Map(dataset.charts.map((c) => [c.id, c]));
const norm = (s: string) => s.toLowerCase().replace(/[`'’]/g, "'").trim();

export function getMatrix(id: MatrixId): Matrix {
  const m = matrixMap.get(id);
  if (!m) throw new Error(`Unknown matrix ${id}`);
  return m;
}
export function findMatrixRow(id: MatrixId, adjective: string): MatrixRow | undefined {
  return matrixMap.get(id)?.rows.find((r) => norm(r.adjective) === norm(adjective));
}
export function getChart(id: number): Chart | undefined {
  return chartMap.get(id);
}
export function chartRow(id: number, roll: number): ChartRow | undefined {
  return chartMap.get(id)?.rows.find((r) => r.roll === roll);
}
export const chartIds = dataset.charts.map((c) => c.id);
export const isChartId = (n: number) => chartMap.has(n);
export const MATRIX_IDS = dataset.matrices.map((m) => m.id);

/** Sex of the being named by an encounter noun ("Prince", "Hag" ...). */
export function nounSex(noun: string | null | undefined): NounSex {
  if (!noun) return 'unknown';
  const exact = dataset.nouns[noun];
  if (exact) return exact;
  const last = noun.split(' ').pop()!;
  return dataset.nouns[last] ?? 'unknown';
}

/** Nouns that appear with a given matrix on the charts or character cards (for the "who is it?" picker). */
export function nounsForMatrix(id: MatrixId): string[] {
  const set = new Set<string>();
  for (const c of dataset.charts) {
    for (const r of c.rows) if (r.matrix === id && r.noun) set.add(r.noun);
    if (c.matrix === id) for (const n of c.characterNouns ?? []) set.add(n);
  }
  return [...set].sort();
}

export interface CharacterInfo {
  id: CharacterId;
  name: string;
  arabic: string;
  defaultSex: Sex;
  epithet: string;
}
// Names as printed on the 2009 stand-ups, with conventional Arabic spellings for ornament.
export const CHARACTERS: CharacterInfo[] = [
  { id: 'aladdin', name: 'Aladdin', arabic: 'علاء الدين', defaultSex: 'male', epithet: 'Keeper of the Lamp' },
  { id: 'ali-baba', name: 'Ali Baba', arabic: 'علي بابا', defaultSex: 'male', epithet: 'Woodcutter of Persia' },
  { id: 'maaruf', name: "Ma'aruf", arabic: 'معروف', defaultSex: 'male', epithet: 'Cobbler of Cairo' },
  { id: 'scheherazade', name: 'Scheherazade', arabic: 'شهرزاد', defaultSex: 'female', epithet: 'Teller of Tales' },
  { id: 'sindbad', name: 'Sindbad', arabic: 'سندباد', defaultSex: 'male', epithet: 'Sailor of Basra' },
  { id: 'zumurrud', name: 'Zumurrud', arabic: 'زمرد', defaultSex: 'female', epithet: 'Reader of the Sand' },
];
export const characterInfo = (id: CharacterId) => CHARACTERS.find((c) => c.id === id)!;

export const CHART_GAPS = dataset.meta.chartGaps;
