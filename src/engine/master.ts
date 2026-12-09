// Step 3 of the encounter procedure: determine your destiny — Master skills or the Destiny Die.
//
// Rulebook p.13 ("Master Skills"): if you have skills at Master level, do not immediately roll.
// The Reader checks all three possible paragraphs (base −1, base, base +1) for your Master
// skills. If none is listed, resolve normally (roll). If one is listed in any of the three, you
// may go directly to that paragraph without rolling (you may still roll instead). The Reader does
// not tell you the paragraph numbers unless there is more than one option for you to choose.
// The Reader does not tell you whether a listed skill is mandatory.
import type { Conditions, DestinyFace, Player } from './types';

/** Skills a status takes away while it lasts (status cards). */
export const SKILL_LOCKS: { condition: keyof Conditions; label: string; skills: string[] }[] = [
  { condition: 'wounded', label: 'Wounded', skills: ['Stealth and Stealing', 'Magic', 'Weapon Use', 'Seduction', 'Appearance'] },
  { condition: 'beastForm', label: 'Beast Form', skills: ['Seduction', 'Appearance'] },
  { condition: 'crippled', label: 'Crippled', skills: ['Seduction', 'Appearance'] },
];

export interface MasterSkillCheck {
  usable: string[];
  /** Master skills the player has but cannot use now, with the reason. */
  blocked: { skill: string; reason: string }[];
}

export function masterSkillCheck(player: Pick<Player, 'skills' | 'conditions'>): MasterSkillCheck {
  const masters = Object.entries(player.skills)
    .filter(([, level]) => level === 'master')
    .map(([s]) => s)
    .sort();
  const blocked: { skill: string; reason: string }[] = [];
  const usable: string[] = [];
  for (const skill of masters) {
    if (player.conditions.griefStricken) {
      blocked.push({ skill, reason: 'Grief Stricken: Master skills count only at Talent level' });
      continue;
    }
    const lock = SKILL_LOCKS.find((l) => player.conditions[l.condition] && l.skills.includes(skill));
    if (lock) blocked.push({ skill, reason: `${lock.label}: cannot use ${skill}` });
    else usable.push(skill);
  }
  return { usable, blocked };
}

export function candidateParagraphs(base: number): [number, number, number] {
  return [base - 1, base, base + 1];
}

export type MasterOutcome =
  | { kind: 'none' } // no Master skill listed → roll the Destiny Die
  | { kind: 'single'; paragraph: number } // offer "use your Master skill" without revealing the number
  | { kind: 'multiple'; paragraphs: number[] }; // the player chooses; numbers may be shown

export function masterOutcome(base: number, marked: number[]): MasterOutcome {
  const candidates = candidateParagraphs(base);
  for (const p of marked) if (!candidates.includes(p)) throw new RangeError(`Paragraph ${p} is not one of ${candidates.join(', ')}`);
  const unique = candidates.filter((p) => marked.includes(p));
  if (unique.length === 0) return { kind: 'none' };
  if (unique.length === 1) return { kind: 'single', paragraph: unique[0]! };
  return { kind: 'multiple', paragraphs: unique };
}

/** Rulebook p.10: minus → paragraph − 1, blank → the paragraph shown, plus → paragraph + 1. */
export function applyDestinyFace(base: number, face: DestinyFace): number {
  if (face !== -1 && face !== 0 && face !== 1) throw new RangeError(`Destiny face must be -1, 0 or +1 (got ${face})`);
  return base + face;
}

export const FACE_LABEL: Record<DestinyFace, string> = { [-1]: 'minus', 0: 'blank', 1: 'plus' };
export const FACE_SYMBOL: Record<DestinyFace, string> = { [-1]: '−', 0: '○', 1: '+' };
