// Turns a finished wizard draft into the history record, and labels sources for display.
import type { EncounterSource } from './encounter';
import type { EncounterRecord } from './game';
import type { EncounterDraft, Evaluation } from './wizard';

const TIME_LABEL = { morning: 'Morning', noon: 'Noon', night: 'Night' } as const;
const TERRAIN_LABEL = { mountains: 'Mountains', desert: 'Desert', sea: 'Sea', forest: 'Forest', city: 'City', island: 'Island' } as const;

export function sourceLabel(s: EncounterSource): string {
  switch (s.kind) {
    case 'characterCard':
      return `${s.card} card · ${TIME_LABEL[s.time]}`;
    case 'terrainCard':
      return `${s.card} card · ${TERRAIN_LABEL[s.terrain]}`;
    case 'cityCard':
      return `${s.card} city card`;
    case 'chart':
      return `Encounter chart ${s.chart}`;
    case 'matrix':
      return `Reaction Matrix ${s.matrix} · ${s.adjective}${s.noun ? ` ${s.noun}` : ''}`;
    case 'paragraph':
      return `Paragraph ${s.paragraph}`;
    case 'placeOfPower':
      return `Place of Power · ${s.place}`;
    case 'imprisoned':
      return 'Imprisoned · the Jailer';
    case 'badlyLost':
      return 'Lost · Badly Lost';
    case 'pursued':
      return 'Pursued · the Pursuer';
    case 'loveStruck':
      return 'Love Struck';
  }
}

export function buildRecord(playerId: string, draft: EncounterDraft, ev: Evaluation, followUps: number[] = []): EncounterRecord {
  if (ev.step !== 'result' || ev.final === undefined || !draft.source) throw new Error('The encounter is not finished');
  const r: EncounterRecord = {
    playerId,
    source: draft.source,
    sourceLabel: sourceLabel(draft.source),
    final: ev.final,
    finalVia: ev.finalVia!,
    followUps: [...followUps],
    notes: [...ev.notes],
  };
  if (ev.route?.route === 'chart') r.chart = ev.route.chart;
  if (ev.calc) r.calc = { ...ev.calc };
  if (draft.fated && draft.fatedEntry !== undefined) r.fatedEntry = draft.fatedEntry;
  if (draft.tableDie !== undefined) r.tableDie = draft.tableDie;
  if (ev.subject) {
    const { matrix, adjective, noun, label, origin } = ev.subject;
    r.subject = { matrix, adjective, noun, label, origin };
  }
  if (draft.reaction) r.reaction = draft.reaction;
  if (draft.override) r.override = true;
  if (draft.rejected?.length) r.rejected = draft.rejected.map((x) => ({ ...x }));
  if (ev.base !== undefined) r.base = ev.base;
  if (ev.master && ev.master.usable.length && draft.masterMarks !== undefined)
    r.master = { usable: [...ev.master.usable], marked: [...draft.masterMarks], decision: draft.masterDecision ?? 'roll' };
  if (draft.destinyFace !== undefined && ev.finalVia !== 'master') r.destinyFace = draft.destinyFace;
  if (draft.rerollFace !== undefined) r.rerollFace = draft.rerollFace;
  if (draft.modes) r.modes = { ...draft.modes };
  return r;
}
