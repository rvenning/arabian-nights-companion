// The game session as an append-only event log. State is always recomputed by folding the
// log, so undoing or voiding any entry leaves every total, skill and turn consistent.
import type { EncounterSource } from './encounter';
import type { Rejection } from './wizard';
import type { CharacterId, Conditions, DestinyFace, DiceMode, MatrixId, Player, Sex, SkillLevel, TimeOfDay } from './types';
import { NO_CONDITIONS } from './types';

export interface EncounterRecord {
  playerId: string;
  source: EncounterSource;
  sourceLabel: string;
  chart?: number;
  calc?: { die: number; terrainModifier: number; destinyPoints: number; destinyBonus: number; total: number; index: number; capped: boolean };
  fatedEntry?: number;
  tableDie?: number;
  subject?: { matrix: MatrixId; adjective: string; noun: string | null; label: string; origin: string };
  reaction?: string;
  override?: boolean;
  rejected?: Rejection[];
  base?: number;
  master?: { usable: string[]; marked: number[]; decision: 'roll' | number };
  destinyFace?: DestinyFace;
  rerollFace?: DestinyFace;
  modes?: { chartDie?: DiceMode; tableDie?: DiceMode; destinyDie?: DiceMode; reroll?: DiceMode };
  final: number;
  finalVia: 'direct' | 'destiny' | 'master' | 'reroll';
  /** Paragraphs the Reader was sent on to afterwards ("go to paragraph …"). */
  followUps: number[];
  notes: string[];
}

type EventBody =
  | { type: 'gameStarted'; players: Player[]; timeOfDay: TimeOfDay }
  | { type: 'encounterRecorded'; record: EncounterRecord }
  | { type: 'destinySet'; playerId: string; from: number; to: number }
  | { type: 'skillSet'; playerId: string; skill: string; from: SkillLevel | null; to: SkillLevel | null }
  | { type: 'conditionsSet'; playerId: string; conditions: Conditions }
  | { type: 'playerEdited'; playerId: string; name?: string; character?: CharacterId; startingSex?: Sex }
  | { type: 'turnEnded'; playerId: string }
  | { type: 'turnSkipped'; playerId: string }
  | { type: 'currentPlayerSet'; playerId: string }
  | { type: 'orderChanged'; order: string[] }
  | { type: 'timeOfDaySet'; value: TimeOfDay }
  | { type: 'skipNextTurnSet'; playerId: string; value: boolean }
  | { type: 'victoryDeclared'; playerId: string }
  | { type: 'cityCardPlayed'; playerId: string; card: string; die: number; mode: DiceMode; result: string }
  | { type: 'pursuitChecked'; playerId: string; die: number; found: boolean }
  | { type: 'eventVoided'; targetId: string };

export type GameEvent = EventBody & { id: string; at: number };
export type GameEventType = GameEvent['type'];

export interface LogLine {
  eventId: string;
  at: number;
  type: GameEventType | 'autoSkipped';
  playerId?: string;
  round: number;
  voided: boolean;
}

export interface GameState {
  players: Record<string, Player>;
  order: string[];
  currentIndex: number;
  round: number;
  timeOfDay: TimeOfDay;
  /** Encounters recorded in the current player's turn. */
  encountersThisTurn: number;
  finalRound: { declaredBy: string; remaining: string[] } | null;
  gameOver: boolean;
  voided: Set<string>;
  /** Derived chronological log (including voided entries, flagged) for the History screen. */
  log: LogLine[];
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const STARTING_SKILLS = 3;

export function emptyState(): GameState {
  return { players: {}, order: [], currentIndex: 0, round: 1, timeOfDay: 'morning', encountersThisTurn: 0, finalRound: null, gameOver: false, voided: new Set(), log: [] };
}

export function currentPlayerId(s: GameState): string | undefined {
  return s.order[s.currentIndex];
}

/** Reader = player on your left (next clockwise); Matrix Reader = player on your right. 2 players: the same person. */
export function readers(s: GameState, playerId = currentPlayerId(s)): { reader?: string; matrixReader?: string } {
  if (!playerId || s.order.length < 2) return {};
  const i = s.order.indexOf(playerId);
  const n = s.order.length;
  return { reader: s.order[(i + 1) % n], matrixReader: s.order[(i - 1 + n) % n] };
}

export function validateSetup(players: Pick<Player, 'id' | 'name' | 'character' | 'skills' | 'destiny'>[]): string[] {
  const errors: string[] = [];
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) errors.push(`Tales is for ${MIN_PLAYERS}–${MAX_PLAYERS} players.`);
  const chars = players.map((p) => p.character);
  if (new Set(chars).size !== chars.length) errors.push('Each player needs a different character.');
  const ids = players.map((p) => p.id);
  if (new Set(ids).size !== ids.length) errors.push('Duplicate player id.');
  players.forEach((p, i) => {
    const label = p.name.trim() || `Player ${i + 1}`;
    if (!p.name.trim()) errors.push(`Player ${i + 1} needs a name.`);
    const skills = Object.keys(p.skills);
    if (skills.length !== STARTING_SKILLS) errors.push(`${label} needs exactly ${STARTING_SKILLS} different starting skills (has ${skills.length}).`);
    if (Object.values(p.skills).some((l) => l !== 'talent')) errors.push(`${label}: starting skills begin at Talent level.`);
    if (!Number.isInteger(p.destiny) || p.destiny < 0) errors.push(`${label}: Destiny Points must be a whole number of 0 or more.`);
  });
  const names = players.map((p) => p.name.trim().toLowerCase()).filter(Boolean);
  if (new Set(names).size !== names.length) errors.push('Two players have the same name.');
  return errors;
}

/** Voids toggle: voiding a voided entry restores it. The opening of the game and the voids themselves cannot be voided. */
function voidedSet(events: GameEvent[]): Set<string> {
  const v = new Set<string>();
  const protectedIds = new Set(events.filter((e) => e.type === 'gameStarted' || e.type === 'eventVoided').map((e) => e.id));
  for (const e of events) if (e.type === 'eventVoided' && !protectedIds.has(e.targetId)) {
    if (v.has(e.targetId)) v.delete(e.targetId);
    else v.add(e.targetId);
  }
  return v;
}

function clonePlayer(p: Player): Player {
  return { ...p, skills: { ...p.skills }, conditions: { ...p.conditions } };
}

export function fold(events: GameEvent[]): GameState {
  const s = emptyState();
  s.voided = voidedSet(events);
  for (const e of events) {
    const isVoid = s.voided.has(e.id);
    if (e.type !== 'eventVoided') s.log.push({ eventId: e.id, at: e.at, type: e.type, playerId: 'playerId' in e ? e.playerId : undefined, round: s.round, voided: isVoid });
    if (isVoid || e.type === 'eventVoided') continue;
    applyEvent(s, e);
  }
  return s;
}

function advance(s: GameState, fromId: string) {
  const n = s.order.length;
  if (!n) return;
  let i = s.order.indexOf(fromId);
  if (i < 0) i = s.currentIndex;
  if (s.finalRound) {
    s.finalRound.remaining = s.finalRound.remaining.filter((id) => id !== fromId);
    if (s.finalRound.remaining.length === 0) s.gameOver = true;
  }
  for (let step = 0; step < n; step++) {
    i = (i + 1) % n;
    if (i === 0) s.round += 1;
    const id = s.order[i]!;
    const p = s.players[id]!;
    if (p.skipNextTurn) {
      p.skipNextTurn = false;
      s.log.push({ eventId: `auto-${id}-${s.round}-${s.log.length}`, at: 0, type: 'autoSkipped', playerId: id, round: s.round, voided: false });
      if (s.finalRound) {
        s.finalRound.remaining = s.finalRound.remaining.filter((x) => x !== id);
        if (s.finalRound.remaining.length === 0) s.gameOver = true;
      }
      continue;
    }
    break;
  }
  s.currentIndex = i;
  s.encountersThisTurn = 0;
}

function applyEvent(s: GameState, e: GameEvent) {
  const player = (id: string) => {
    const p = s.players[id];
    if (!p) throw new Error(`Unknown player ${id}`);
    return p;
  };
  switch (e.type) {
    case 'gameStarted':
      s.players = Object.fromEntries(e.players.map((p) => [p.id, clonePlayer({ ...p, conditions: { ...NO_CONDITIONS, ...p.conditions } })]));
      s.order = e.players.map((p) => p.id);
      s.currentIndex = 0;
      s.round = 1;
      s.timeOfDay = e.timeOfDay;
      break;
    case 'encounterRecorded':
      player(e.record.playerId);
      if (e.record.playerId === currentPlayerId(s)) s.encountersThisTurn += 1;
      break;
    case 'destinySet':
      if (!Number.isInteger(e.to) || e.to < 0) throw new RangeError('Destiny Points cannot drop below 0');
      player(e.playerId).destiny = e.to;
      break;
    case 'skillSet': {
      const p = player(e.playerId);
      if (e.to === null) delete p.skills[e.skill];
      else p.skills[e.skill] = e.to;
      break;
    }
    case 'conditionsSet':
      player(e.playerId).conditions = { ...NO_CONDITIONS, ...e.conditions };
      break;
    case 'playerEdited': {
      const p = player(e.playerId);
      if (e.name !== undefined) p.name = e.name;
      if (e.character !== undefined) p.character = e.character;
      if (e.startingSex !== undefined) p.startingSex = e.startingSex;
      break;
    }
    case 'turnEnded':
    case 'turnSkipped':
      advance(s, e.playerId);
      break;
    case 'currentPlayerSet': {
      const i = s.order.indexOf(e.playerId);
      if (i < 0) throw new Error(`Unknown player ${e.playerId}`);
      s.currentIndex = i;
      s.encountersThisTurn = 0;
      break;
    }
    case 'orderChanged': {
      const cur = currentPlayerId(s);
      if (e.order.length !== s.order.length || !e.order.every((id) => s.players[id])) throw new Error('Turn order must contain every player once');
      s.order = [...e.order];
      s.currentIndex = cur ? s.order.indexOf(cur) : 0;
      break;
    }
    case 'timeOfDaySet':
      s.timeOfDay = e.value;
      break;
    case 'skipNextTurnSet':
      player(e.playerId).skipNextTurn = e.value;
      break;
    case 'victoryDeclared': {
      const i = s.order.indexOf(e.playerId);
      const n = s.order.length;
      const others = Array.from({ length: n - 1 }, (_, k) => s.order[(i + 1 + k) % n]!);
      s.finalRound = { declaredBy: e.playerId, remaining: [e.playerId, ...others] };
      break;
    }
    case 'cityCardPlayed':
    case 'pursuitChecked':
      player(e.playerId);
      break;
  }
}

// ------------------------------------------------------------------ event construction
let counter = 0;
export function makeId(): string {
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function makeEvent<T extends EventBody>(body: T, idGen: () => string = makeId, now: () => number = Date.now): T & { id: string; at: number } {
  return { ...body, id: idGen(), at: now() };
}

/** Undo the most recent action. The opening of the game cannot be undone (use New Game). */
export function undoLast(events: GameEvent[]): GameEvent[] {
  if (events.length <= 1) return events;
  return events.slice(0, -1);
}

export function findEvent(events: GameEvent[], id: string): GameEvent | undefined {
  return events.find((e) => e.id === id);
}

/** Skills ordered for display; null = not held. */
export function skillLevel(p: Player, skill: string): SkillLevel | null {
  return p.skills[skill] ?? null;
}

/** Status-card style label for history lines. */
export function describeSkillChange(from: SkillLevel | null, to: SkillLevel | null): string {
  const name = (l: SkillLevel | null) => (l === null ? 'none' : l === 'talent' ? 'Talent' : 'Master');
  return `${name(from)} → ${name(to)}`;
}
