// The encounter wizard as a pure state machine.
//
// A draft holds only the table's inputs. evaluate() derives everything else (chart entry,
// subject, legal reactions, paragraph) and names the next step. Inputs are ordered: changing
// one clears every input after it, so "back" can never leave a stale die roll or reaction
// behind — dependent results are invalidated, never silently re-rolled.
import { chartCalculation, chartSubject, currentSex, jailerSubject, loveStruckSubject, pursuerFinds, pursuerSubject, resolveSource } from './encounter';
import type { ChartCalculation, EncounterSource, Route, Subject } from './encounter';
import { applyDestinyFace, candidateParagraphs, masterOutcome, masterSkillCheck } from './master';
import type { MasterOutcome, MasterSkillCheck } from './master';
import { baseParagraph, reactionMenu } from './reactions';
import type { ReactionMenu } from './reactions';
import { dataset } from './data';
import type { DestinyFace, DiceMode, Player } from './types';

export interface Rejection {
  reaction: string;
  paragraph: number;
}

export interface EncounterDraft {
  source?: EncounterSource;
  /** Which being, when a character chart is shared (e.g. chart 97: Ne'er-do-well, Slave or Thief). */
  noun?: string | null;
  /** d6 for a status table: jailer, Love Struck, pursuit. */
  tableDie?: number;
  terrainModifier?: number;
  /** Destiny Points used for the bonus (a snapshot; editable before rolling). */
  destinyPoints?: number;
  /** Fated: another player picks the chart entry instead of a roll. */
  fated?: boolean;
  die?: number;
  fatedEntry?: number;
  /** Determined: reactions rejected earlier in this encounter. */
  rejected?: Rejection[];
  override?: boolean;
  reaction?: string;
  /** Candidate paragraphs the Reader found listing one of the player's Master skills ([] = none). */
  masterMarks?: number[];
  masterDecision?: 'roll' | number;
  destinyFace?: DestinyFace;
  /** Respected: the second roll, which stands. */
  rerollFace?: DestinyFace;
  modes?: { chartDie?: DiceMode; tableDie?: DiceMode; destinyDie?: DiceMode; reroll?: DiceMode };
}

export const DRAFT_ORDER = [
  'source',
  'tableDie',
  'terrainModifier',
  'destinyPoints',
  'fated',
  'die',
  'fatedEntry',
  'noun',
  'rejected',
  'override',
  'reaction',
  'masterMarks',
  'masterDecision',
  'destinyFace',
  'rerollFace',
] as const satisfies readonly (keyof EncounterDraft)[];
type OrderedKey = (typeof DRAFT_ORDER)[number];

/**
 * Apply a change. Every ordered input after the earliest changed one is cleared, unless the
 * same patch sets it. Returns the new draft and the names of inputs that were invalidated.
 */
export function setInputs(draft: EncounterDraft, patch: Partial<EncounterDraft>): { draft: EncounterDraft; cleared: OrderedKey[] } {
  const keys = (Object.keys(patch) as (keyof EncounterDraft)[]).filter((k): k is OrderedKey => (DRAFT_ORDER as readonly string[]).includes(k));
  const next: EncounterDraft = { ...draft, ...patch };
  if (patch.modes) next.modes = { ...draft.modes, ...patch.modes };
  const cleared: OrderedKey[] = [];
  if (keys.length) {
    const first = Math.min(...keys.map((k) => DRAFT_ORDER.indexOf(k)));
    for (let i = first + 1; i < DRAFT_ORDER.length; i++) {
      const k = DRAFT_ORDER[i]!;
      if (k in patch) continue;
      if (next[k] !== undefined) cleared.push(k);
      delete next[k];
    }
  }
  return { draft: next, cleared };
}

export type Step =
  | 'source'
  | 'tableRoll'
  | 'chartRoll'
  | 'reaction'
  | 'readerCheck'
  | 'masterChoice'
  | 'destiny'
  | 'result'
  | 'pursuitEscaped';

export interface Evaluation {
  step: Step;
  route?: Route;
  error?: string;
  calc?: ChartCalculation;
  entryIndex?: number;
  subject?: Subject;
  menu?: ReactionMenu;
  /** Base paragraph of the chosen reaction. Show it only to the Reader. */
  base?: number;
  candidates?: number[];
  master?: MasterSkillCheck;
  outcome?: MasterOutcome;
  final?: number;
  finalVia?: 'direct' | 'destiny' | 'master' | 'reroll';
  notes: string[];
  canRespected: boolean;
  canDetermined: boolean;
}

type PlayerView = Pick<Player, 'startingSex' | 'conditions' | 'skills' | 'destiny'>;

export function evaluate(draft: EncounterDraft, player: PlayerView): Evaluation {
  const ev: Evaluation = { step: 'source', notes: [], canRespected: false, canDetermined: false };
  if (!draft.source) return ev;
  const route = resolveSource(draft.source);
  ev.route = route;
  if (route.route === 'invalid') {
    ev.error = route.reason;
    return ev;
  }
  if (route.route === 'paragraph') {
    ev.final = route.paragraph;
    ev.finalVia = 'direct';
    ev.step = 'result';
    addParagraphNotes(ev);
    return ev;
  }

  let subject: Subject;
  if (route.route === 'tableRoll') {
    if (draft.tableDie === undefined) return { ...ev, step: 'tableRoll' };
    if (route.table === 'jailer') subject = jailerSubject(draft.tableDie);
    else if (route.table === 'loveStruck') subject = loveStruckSubject(draft.tableDie, currentSex(player));
    else {
      if (!pursuerFinds(draft.tableDie)) return { ...ev, step: 'pursuitEscaped' };
      subject = pursuerSubject(draft.tableDie);
    }
  } else if (route.route === 'chart') {
    const noun = draft.noun !== undefined ? draft.noun : route.noun;
    if (draft.fated) {
      if (draft.fatedEntry === undefined) return { ...ev, step: 'chartRoll' };
      ev.entryIndex = draft.fatedEntry;
    } else {
      if (draft.die === undefined || draft.terrainModifier === undefined || draft.destinyPoints === undefined) return { ...ev, step: 'chartRoll' };
      ev.calc = chartCalculation(draft.die, draft.terrainModifier, draft.destinyPoints);
      ev.entryIndex = ev.calc.index;
    }
    subject = chartSubject(route.chart, ev.entryIndex, noun);
  } else {
    subject = route.subject;
  }
  ev.subject = subject;

  ev.menu = reactionMenu(subject, {
    playerSex: currentSex(player),
    conditions: player.conditions,
    rejected: (draft.rejected ?? []).map((r) => r.reaction),
    override: !!draft.override,
  });
  const chosen = ev.menu.options.find((o) => o.reaction === draft.reaction);
  if (!draft.reaction || !chosen?.available) return { ...ev, step: 'reaction' };

  const base = baseParagraph(subject, draft.reaction);
  ev.base = base;
  ev.candidates = candidateParagraphs(base);
  ev.master = masterSkillCheck(player);

  let roll = true;
  if (ev.master.usable.length > 0) {
    if (draft.masterMarks === undefined) return { ...ev, step: 'readerCheck' };
    ev.outcome = masterOutcome(base, draft.masterMarks);
    if (ev.outcome.kind !== 'none') {
      if (draft.masterDecision === undefined) return { ...ev, step: 'masterChoice' };
      if (draft.masterDecision !== 'roll') {
        const allowed = ev.outcome.kind === 'single' ? [ev.outcome.paragraph] : ev.outcome.paragraphs;
        if (!allowed.includes(draft.masterDecision)) throw new RangeError(`Paragraph ${draft.masterDecision} was not marked by the Reader`);
        ev.final = draft.masterDecision;
        ev.finalVia = 'master';
        roll = false;
      }
    }
  }

  if (roll) {
    if (draft.destinyFace === undefined) return { ...ev, step: 'destiny' };
    if (draft.rerollFace !== undefined) {
      ev.final = applyDestinyFace(base, draft.rerollFace);
      ev.finalVia = 'reroll';
    } else {
      ev.final = applyDestinyFace(base, draft.destinyFace);
      ev.finalVia = 'destiny';
    }
  }

  ev.step = 'result';
  ev.canRespected = player.conditions.respected && ev.finalVia === 'destiny';
  ev.canDetermined = player.conditions.determined && (draft.rejected ?? []).length === 0;
  addParagraphNotes(ev);
  return ev;
}

function addParagraphNotes(ev: Evaluation) {
  const p = ev.final!;
  if (p === 2557 || p === 2257)
    ev.notes.push('Errata (FAQ): on page 293 the heading printed "2257" is really paragraph 2557. Make sure you read the right one.');
  if (p === 613)
    ev.notes.push('FAQ note (unconfirmed): if the NO SKILL section of 613 sends you to a Reaction Matrix, the FAQ suggests Matrix I.');
  for (const t of dataset.errata.rewardTypos) if (t.paragraph === p) ev.notes.push(`Errata for the Reader (FAQ, p.${t.page}): ${t.note}.`);
}

/** Determined: reject the paragraph just read and go back to choose a different reaction. */
export function rejectWithDetermined(draft: EncounterDraft, ev: Evaluation): EncounterDraft {
  if (!ev.canDetermined || ev.final === undefined || !draft.reaction) throw new Error('Determined cannot be used now');
  return setInputs(draft, { rejected: [...(draft.rejected ?? []), { reaction: draft.reaction, paragraph: ev.final }] }).draft;
}

/** Respected: roll the Destiny Die a second time; the second roll stands. */
export function rerollWithRespected(draft: EncounterDraft, ev: Evaluation, face: DestinyFace, mode: DiceMode): EncounterDraft {
  if (!ev.canRespected) throw new Error('Respected re-roll is not available now');
  return setInputs(draft, { rerollFace: face, modes: { reroll: mode } }).draft;
}
