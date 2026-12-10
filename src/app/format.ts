// Words for the screen: history lines, labels and the city card shorthand.
import { characterInfo } from '../engine/data';
import { describeSkillChange } from '../engine/game';
import type { EncounterRecord, GameEvent, GameState } from '../engine/game';
import { FACE_SYMBOL } from '../engine/master';
import type { Conditions, DestinyFace, TimeOfDay } from '../engine/types';

export const TIME_LABEL: Record<TimeOfDay, string> = { morning: 'Morning', noon: 'Noon', night: 'Night' };
export const TIME_ORDER: TimeOfDay[] = ['morning', 'noon', 'night'];

export const CONDITION_INFO: { key: keyof Conditions; label: string; effect: string }[] = [
  { key: 'envious', label: 'Envious', effect: 'Must choose Rob whenever it is offered' },
  { key: 'beastForm', label: 'Beast Form', effect: 'Cannot Court; loses Seduction and Appearance' },
  { key: 'insane', label: 'Insane', effect: 'Another player chooses the reaction' },
  { key: 'griefStricken', label: 'Grief Stricken', effect: 'No Talent skills; Master skills count only as Talent' },
  { key: 'wounded', label: 'Wounded', effect: 'Loses Stealth and Stealing, Magic, Weapon Use, Seduction, Appearance' },
  { key: 'crippled', label: 'Crippled', effect: 'Loses Seduction and Appearance' },
  { key: 'respected', label: 'Respected', effect: 'May re-roll the Destiny Die once; the second roll stands' },
  { key: 'determined', label: 'Determined', effect: 'Once per encounter, may reject the paragraph and react again' },
  { key: 'sexChanged', label: 'Sex-Changed', effect: 'Counts as the opposite sex (Court, Love Struck)' },
];

export const faceText = (f: DestinyFace) => (f === -1 ? 'minus' : f === 1 ? 'plus' : 'blank');
export const faceSymbol = (f: DestinyFace) => FACE_SYMBOL[f];

export function playerName(game: GameState, id: string | undefined): string {
  if (!id) return '—';
  return game.players[id]?.name ?? 'Unknown player';
}
export function playerTitle(game: GameState, id: string): string {
  const p = game.players[id];
  return p ? `${p.name} (${characterInfo(p.character).name})` : 'Unknown player';
}

export function recordSummary(r: EncounterRecord): string {
  const parts: string[] = [r.sourceLabel];
  if (r.subject) parts.push(r.subject.label);
  if (r.reaction) parts.push(r.reaction);
  return parts.join(' · ');
}

/**
 * How an encounter was resolved. Without reveal, base and paragraph numbers are left out: with
 * the subject and reaction, they would teach the table the Reaction Matrix (Matrix Reader only).
 */
export function recordHow(r: EncounterRecord, reveal = true): string {
  const bits: string[] = [];
  if (r.calc) bits.push(`d6 ${r.calc.die} + space ${r.calc.terrainModifier} + Destiny ${r.calc.destinyBonus} = ${r.calc.total}${r.calc.capped ? ' (counts as 12)' : ''}`);
  if (r.fatedEntry) bits.push(`Fated: entry ${r.fatedEntry} chosen`);
  if (r.tableDie) bits.push(`status die ${r.tableDie}`);
  if (r.rejected?.length) bits.push(`Determined: rejected ${r.rejected.map((x) => (reveal ? `${x.reaction} (${x.paragraph})` : x.reaction)).join(', ')}`);
  if (r.finalVia === 'master') bits.push(`Master skill (${r.master?.usable.join(', ')}), no roll`);
  if (r.base !== undefined && r.destinyFace !== undefined) {
    bits.push(reveal ? `base ${r.base}, Destiny Die ${faceSymbol(r.destinyFace)}` : `Destiny Die ${faceSymbol(r.destinyFace)}`);
    if (r.rerollFace !== undefined) bits.push(`Respected re-roll ${faceSymbol(r.rerollFace)}`);
  }
  if (r.override) bits.push('table override');
  return bits.join(' · ');
}

/** One line of history. Never includes story text: only what the table did. */
export function describeEvent(e: GameEvent, game: GameState, reveal = true): { who?: string; text: string; paragraph?: number; detail?: string } {
  const who = 'playerId' in e ? playerName(game, e.playerId) : undefined;
  switch (e.type) {
    case 'gameStarted':
      return { text: `A new tale begins: ${e.players.map((p) => `${p.name} as ${characterInfo(p.character).name}`).join(', ')}` };
    case 'encounterRecorded': {
      const r = e.record;
      const n = r.followUps.length;
      const follow = !n ? '' : reveal ? `sent on to ${r.followUps.join(', then ')}` : `sent on to ${n} more paragraph${n === 1 ? '' : 's'}`;
      return { who: playerName(game, r.playerId), text: recordSummary(r), paragraph: reveal ? r.final : undefined, detail: [recordHow(r, reveal), follow].filter(Boolean).join(' · ') };
    }
    case 'destinySet':
      return { who, text: `Destiny Points ${e.from} → ${e.to}` };
    case 'skillSet':
      return { who, text: `${e.skill}: ${describeSkillChange(e.from, e.to)}` };
    case 'conditionsSet': {
      const on = CONDITION_INFO.filter((c) => e.conditions[c.key]).map((c) => c.label);
      return { who, text: on.length ? `Statuses noted: ${on.join(', ')}` : 'Statuses cleared' };
    }
    case 'playerEdited': {
      const bits = [e.name !== undefined && `name ${e.name}`, e.character && `character ${characterInfo(e.character).name}`, e.startingSex && `sex ${e.startingSex}`].filter(Boolean);
      return { who, text: `Player edited: ${bits.join(', ')}` };
    }
    case 'turnEnded':
      return { who, text: 'Ended the turn' };
    case 'turnSkipped':
      return { who, text: 'Turn skipped' };
    case 'currentPlayerSet':
      return { who, text: 'Turn moved to this player' };
    case 'orderChanged':
      return { text: `Turn order: ${e.order.map((id) => playerName(game, id)).join(' → ')}` };
    case 'timeOfDaySet':
      return { text: `Time of day: ${TIME_LABEL[e.value]}` };
    case 'skipNextTurnSet':
      return { who, text: e.value ? 'Will lose the next turn' : 'Will not lose the next turn' };
    case 'victoryDeclared':
      return { who, text: 'Declared victory in Baghdad: everyone else has one more turn' };
    case 'cityCardPlayed':
      return { who, text: `City card ${e.card}: rolled ${e.die} — ${e.result}` };
    case 'pursuitChecked':
      return { who, text: `Pursued: rolled ${e.die}, ${e.found ? 'the pursuer finds you' : 'not found'}` };
    case 'eventVoided':
      return { text: 'Entry voided or restored' };
  }
}


// ------------------------------------------------------------- city card shorthand
const SKILL_SHORT: Record<string, string> = {
  'Acting & Disguise': 'Acting and Disguise',
  Acting: 'Acting and Disguise',
  Bargaining: 'Bargaining and Evaluation',
  Endurance: 'Enduring Hardship',
  Wilderness: 'Wilderness Lore',
};

/**
 * Spell out a city card result (spreadsheet legend: Dn gain n Destiny, Sn gain n Story,
 * W+n (max) gain n Wealth levels up to max, status, treasure, skill, encounter).
 */
export function explainCityResult(text: string, skills: string[]): string {
  const parts = text.split(/,\s*/);
  return parts
    .map((p) => {
      let m: RegExpMatchArray | null;
      if ((m = p.match(/^D(\d)$/))) return `Gain ${m[1]} Destiny Point${m[1] === '1' ? '' : 's'}`;
      if ((m = p.match(/^S(\d)$/))) return `Gain ${m[1]} Story Point${m[1] === '1' ? '' : 's'}`;
      if ((m = p.match(/^W\+(\d) \(max (\w+)\)$/))) return `Gain ${m[1]} Wealth level${m[1] === '1' ? '' : 's'}, up to ${m[2]}`;
      if ((m = p.match(/^(\d+) treasures?$/))) return `Gain ${m[1]} treasure`;
      // Wording corrected from the printed card (data/city-corrections.json).
      if (p === 'gain any 1 status') return 'Gain any one status';
      if (p === 'improve 1 Talent to Master') return 'Improve one of your Talent skills to Master';
      if (p === 'lose any statuses you wish') return 'Lose any statuses you wish';
      // Spreadsheet shorthand on cards not yet checked against a picture of the card.
      if (p === 'gain any skill' || p === 'gain any status' || p === 'lose any status' || p === 'Upgrade any skill') return p[0]!.toUpperCase() + p.slice(1);
      const skill = SKILL_SHORT[p] ?? (skills.includes(p) ? p : null);
      if (skill) return `Gain the skill ${skill}`;
      if ((m = p.match(/^([A-O]) (.+)$/))) return `Encounter: ${m[2]} (Matrix ${m[1]})`;
      if ((m = p.match(/^(\d+) (.+)$/))) return `Encounter: chart ${m[1]} (${m[2]})`;
      return `Gain the status ${p}`;
    })
    .join(', then ');
}
