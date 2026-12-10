// Step 2 of the encounter procedure: which reactions may this player choose?
// Only reaction NAMES leave this module before the choice is made — never paragraph numbers.
import { findMatrixRow, getMatrix } from './data';
import type { Subject } from './encounter';
import type { Conditions, Sex } from './types';

export interface ReactionOption {
  reaction: string;
  available: boolean;
  /** This reaction is compulsory (Envious → Rob, Love Struck → Court). */
  forced: boolean;
  /** Why it is unavailable or forced. */
  reasons: string[];
  /** Allowed, but the table must confirm a condition the app cannot know. */
  caution?: string;
}

export interface ReactionContext {
  playerSex: Sex;
  conditions: Conditions;
  /** Reactions already rejected this encounter through the Determined status. */
  rejected: string[];
  /** The table has decided to ignore the app's restrictions for this encounter. */
  override: boolean;
}

export interface ReactionMenu {
  options: ReactionOption[];
  notes: string[];
  /** More than one compulsory reaction applies; the table must decide (Golden Rule). */
  conflict: boolean;
}

const COURT = 'Court';
const ROB = 'Rob';

export function reactionMenu(subject: Subject, ctx: ReactionContext): ReactionMenu {
  const matrix = getMatrix(subject.matrix);
  const row = findMatrixRow(subject.matrix, subject.adjective);
  if (!row) throw new Error(`Matrix ${subject.matrix} has no line ${subject.adjective}`);
  const notes: string[] = [];

  const options: ReactionOption[] = matrix.reactions.map((reaction, i) => {
    const o: ReactionOption = { reaction, available: true, forced: false, reasons: [] };
    if (row.cells[i] == null) {
      o.available = false;
      o.reasons.push('Not offered on this line of the matrix');
    }
    if (reaction === COURT && o.available) {
      if (subject.mustCourt) {
        o.forced = true;
        o.reasons.push('Love Struck: you must choose Court');
        if (ctx.conditions.beastForm) o.reasons.push('Beast Form and forced to Court: you immediately gain Scorned');
      } else if (ctx.conditions.beastForm) {
        o.available = false;
        o.reasons.push('Beast Form: you cannot choose Court');
      } else if (subject.sex === 'male' || subject.sex === 'female') {
        if (subject.sex === ctx.playerSex) {
          o.available = false;
          o.reasons.push(`Court needs the opposite sex; the ${subject.noun ?? 'other'} is ${subject.sex} like you`);
        }
      } else if (subject.sex === 'unknown') {
        o.caution = 'Only if the one you meet is of the opposite sex to your character';
      } else {
        o.available = false;
        o.reasons.push('Court is only possible with a person');
      }
    }
    return o;
  });

  // Compulsory reactions are worked out before Determined rejections: rejecting a compulsory
  // reaction never frees the other reactions (Determined needs a *different* legal reaction).
  // Envious: in any encounter where Rob is a possible reaction, you must choose it.
  const rob = options.find((o) => o.reaction === ROB);
  if (ctx.conditions.envious && rob?.available) {
    rob.forced = true;
    rob.reasons.push('Envious: you must choose Rob');
  }

  const forced = options.filter((o) => o.forced);
  const conflict = forced.length > 1;
  if (forced.length === 1) {
    for (const o of options) if (!o.forced && o.available) {
      o.available = false;
      o.reasons.push(`${forced[0]!.reasons[0]!.split(':')[0]} requires ${forced[0]!.reaction}`);
    }
  } else if (conflict) {
    for (const o of options) if (!o.forced && o.available) {
      o.available = false;
      o.reasons.push('A status forces another reaction');
    }
    notes.push(`${forced.map((f) => f.reasons[0]).join(' and ')} — both are compulsory. Agree at the table which applies (the Golden Rule).`);
  }

  for (const o of options) if (ctx.rejected.includes(o.reaction)) {
    if (o.available) o.available = false;
    o.reasons.push('Already rejected this encounter (Determined)');
  }

  if (ctx.conditions.insane) notes.push('Insane: another player chooses this reaction for you.');
  if (ctx.conditions.insane && ctx.conditions.envious && rob?.available) notes.push('Envious and Insane: the other player must still choose Rob (FAQ).');

  if (ctx.override) {
    for (const o of options) {
      const offered = row.cells[matrix.reactions.indexOf(o.reaction)] != null && !ctx.rejected.includes(o.reaction);
      if (offered && !o.available) {
        o.available = true;
        o.caution = `Table override: ${o.reasons.join('; ')}`;
      }
    }
    notes.push('Table override is on: status restrictions are shown as warnings only.');
  }

  if (!options.some((o) => o.available)) notes.push('No reaction is available. Check the statuses set for this player, or use the table override.');
  return { options, notes, conflict };
}

/** Base Result Paragraph for a chosen reaction. Only called after the choice is made. */
export function baseParagraph(subject: Subject, reaction: string): number {
  const matrix = getMatrix(subject.matrix);
  const row = findMatrixRow(subject.matrix, subject.adjective);
  const i = matrix.reactions.indexOf(reaction);
  const p = i >= 0 ? row?.cells[i] : undefined;
  if (p == null) throw new Error(`No paragraph for ${reaction} on ${subject.matrix}/${subject.adjective}`);
  return p;
}
