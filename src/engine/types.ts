// Core types shared by the rules engine and the UI. The engine is pure and deterministic:
// randomness is injected (see rng.ts) and nothing here touches the DOM or storage.

export type MatrixId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M' | 'N' | 'O';
export type Sex = 'male' | 'female';
export type NounSex = Sex | 'unknown' | 'none';
export type SkillLevel = 'talent' | 'master';
export type TimeOfDay = 'morning' | 'noon' | 'night';
export type Terrain = 'mountains' | 'desert' | 'sea' | 'forest' | 'city' | 'island';
export type DestinyFace = -1 | 0 | 1;
export type DiceMode = 'physical' | 'digital';

export interface MatrixRow {
  adjective: string;
  /** Base paragraph per reaction, aligned with Matrix.reactions; null = not available. */
  cells: (number | null)[];
}
export interface Matrix {
  id: MatrixId;
  reactions: string[];
  rows: MatrixRow[];
}
export interface ChartRow {
  roll: number;
  adjective: string;
  /** Null on character charts (84+), where the encounter card supplies the noun. */
  noun: string | null;
  matrix: MatrixId;
}
export interface Chart {
  id: number;
  rows: ChartRow[];
  /** Character charts only. */
  matrix?: MatrixId;
  characterNouns?: string[];
}
export type CardTarget = { kind: 'chart'; chart: number } | { kind: 'matrixN'; place: string };
export interface CharacterCard { name: string; charts: Record<TimeOfDay, number> }
export interface TerrainCard { name: string; byTerrain: Record<Terrain, CardTarget> }
export type EncounterRef =
  | { kind: 'chart'; chart: number; noun: string | null }
  | { kind: 'matrix'; matrix: MatrixId; adjective: string; noun: string | null };
export interface CityCard { name: string; chart: number; results: { text: string; encounter: EncounterRef | null }[] }
export interface PlaceOfPower { name: string; paragraph: number }
export interface ErrataPatch {
  id: string;
  status: 'official' | 'unconfirmed';
  target: { kind: string; [k: string]: unknown };
  printed: string | number | null;
  corrected: string | number;
  source: string;
  printing: string;
  confidence: string;
  rationale: string;
}
export interface Dataset {
  meta: { edition: string; datasetVersion: number; chartGaps: number[]; sources: { id: string; title: string; usedFor: string; file?: string; sha256?: string }[] };
  skills: string[];
  matrices: Matrix[];
  charts: Chart[];
  nouns: Record<string, NounSex>;
  cards: { character: CharacterCard[]; terrain: TerrainCard[]; city: CityCard[] };
  placesOfPower: PlaceOfPower[];
  errata: { patches: ErrataPatch[]; log: { id: string; outcome: string }[]; rewardTypos: { paragraph: number; page: number; note: string }[] };
  /** City card wording corrected from pictures of the printed cards (data/city-corrections.json). */
  cityCorrections: { id: string; card: string; face: number; sourceText: string; corrected: string; evidence: string; outcome?: string }[];
}

/**
 * Statuses the table may tell the app about because they change how an encounter is
 * resolved. Statuses stay on the physical cards; these flags are only context.
 */
export interface Conditions {
  beastForm: boolean; // cannot Court; cannot use Seduction/Appearance
  envious: boolean; // must choose Rob when it is available
  insane: boolean; // another player chooses the reaction
  griefStricken: boolean; // no Talent skills; Master skills only at Talent level
  wounded: boolean; // lose Stealth and Stealing, Magic, Weapon Use, Seduction, Appearance
  crippled: boolean; // cannot use Seduction/Appearance
  respected: boolean; // may re-roll the Destiny Die once after hearing the paragraph
  determined: boolean; // once per encounter, may reject the paragraph and choose another reaction
  sexChanged: boolean; // current sex is the opposite of the starting sex
}
export const NO_CONDITIONS: Conditions = {
  beastForm: false,
  envious: false,
  insane: false,
  griefStricken: false,
  wounded: false,
  crippled: false,
  respected: false,
  determined: false,
  sexChanged: false,
};

export type CharacterId = 'aladdin' | 'ali-baba' | 'maaruf' | 'scheherazade' | 'sindbad' | 'zumurrud';

export interface Player {
  id: string;
  name: string;
  character: CharacterId;
  /** Sex the player chose at the start (FAQ: either sex regardless of character). */
  startingSex: Sex;
  destiny: number;
  skills: Record<string, SkillLevel>;
  conditions: Conditions;
  skipNextTurn: boolean;
}
