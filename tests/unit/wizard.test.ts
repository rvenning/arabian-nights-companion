import { describe, expect, it } from 'vitest';
import { dataset } from '../../src/engine/data';
import { baseParagraph } from '../../src/engine/reactions';
import { evaluate, rejectWithDetermined, rerollWithRespected, setInputs } from '../../src/engine/wizard';
import type { EncounterDraft } from '../../src/engine/wizard';
import { NO_CONDITIONS } from '../../src/engine/types';
import type { Conditions, DestinyFace, Player } from '../../src/engine/types';

type PV = Pick<Player, 'startingSex' | 'conditions' | 'skills' | 'destiny'>;
const pv = (over: { skills?: Player['skills']; c?: Partial<Conditions>; sex?: 'male' | 'female'; destiny?: number } = {}): PV => ({
  startingSex: over.sex ?? 'male',
  conditions: { ...NO_CONDITIONS, ...over.c },
  skills: over.skills ?? { Luck: 'talent', Piety: 'talent', Wisdom: 'talent' },
  destiny: over.destiny ?? 0,
});
const apply = (d: EncounterDraft, patch: Partial<EncounterDraft>) => setInputs(d, patch).draft;

const WORKED: EncounterDraft = { source: { kind: 'chart', chart: 4 }, terrainModifier: 4, destinyPoints: 9, die: 6 };

describe('rulebook worked example (p.10)', () => {
  it('walks chart 4 → Terrible Storm → Pray 703 → 702/703/704', () => {
    let d: EncounterDraft = {};
    expect(evaluate(d, pv()).step).toBe('source');
    d = apply(d, { source: { kind: 'chart', chart: 4 } });
    expect(evaluate(d, pv()).step).toBe('chartRoll');
    d = apply(d, { terrainModifier: 4, destinyPoints: 9, die: 6 });
    const atReaction = evaluate(d, pv());
    expect(atReaction.step).toBe('reaction');
    expect(atReaction.calc).toMatchObject({ total: 12, index: 12 });
    expect(atReaction.subject?.label).toBe('Terrible Storm');
    expect(atReaction.subject?.matrix).toBe('F');
    expect(atReaction.base).toBeUndefined();
    d = apply(d, { reaction: 'Pray' });
    const atDestiny = evaluate(d, pv());
    expect(atDestiny.step).toBe('destiny');
    expect(atDestiny.base).toBe(703);
    const finals = ([-1, 0, 1] as DestinyFace[]).map((f) => evaluate(apply(d, { destinyFace: f }), pv()));
    expect(finals.map((e) => e.final)).toEqual([702, 703, 704]);
    expect(finals.every((e) => e.step === 'result' && e.finalVia === 'destiny')).toBe(true);
  });
});

describe('ordered inputs', () => {
  it('clears every later input when an earlier one changes, and reports what it cleared', () => {
    const full = apply(WORKED, { reaction: 'Pray', destinyFace: 1 });
    const { draft, cleared } = setInputs(full, { die: 5 });
    expect(cleared).toEqual(['reaction', 'destinyFace']);
    expect(draft).toMatchObject({ die: 5, terrainModifier: 4, destinyPoints: 9 });
    expect(evaluate(draft, pv()).step).toBe('reaction');
  });

  it('keeps the dice when only the noun of a shared character chart changes', () => {
    const d = apply({ source: { kind: 'chart', chart: 97 }, terrainModifier: 0, destinyPoints: 0, die: 3 }, { noun: 'Thief' });
    expect(d.die).toBe(3);
    expect(evaluate(d, pv()).subject?.noun).toBe('Thief');
  });

  it('wipes everything when the source changes', () => {
    const { draft } = setInputs(apply(WORKED, { reaction: 'Pray' }), { source: { kind: 'chart', chart: 5 } });
    expect(draft).toEqual({ source: { kind: 'chart', chart: 5 } });
  });

  it('merges dice modes rather than replacing them', () => {
    const d = apply(apply({}, { modes: { chartDie: 'digital' } }), { modes: { destinyDie: 'physical' } });
    expect(d.modes).toEqual({ chartDie: 'digital', destinyDie: 'physical' });
  });
});

describe('every chart entry and reaction resolves to base ± 1', () => {
  it('holds for all 115 charts × 12 entries × every reaction × every face', () => {
    let checked = 0;
    for (const chart of dataset.charts) for (let die = 1; die <= 6; die++) for (const tm of [0, 6]) {
      // Shared character charts need the card drawn (the noun) before rolling.
      const noun = (chart.characterNouns?.length ?? 0) > 1 ? { noun: chart.characterNouns![0]! } : {};
      const d0: EncounterDraft = { source: { kind: 'chart', chart: chart.id }, ...noun, terrainModifier: tm, destinyPoints: 0, die };
      const ev0 = evaluate(d0, pv());
      expect(ev0.step, `chart ${chart.id}`).toBe('reaction');
      for (const o of ev0.menu!.options) {
        if (!o.available) continue;
        const base = baseParagraph(ev0.subject!, o.reaction);
        for (const f of [-1, 0, 1] as DestinyFace[]) {
          const ev = evaluate({ ...d0, reaction: o.reaction, destinyFace: f }, pv());
          expect(ev.final).toBe(base + f);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(9000);
  });
});

describe('other sources', () => {
  it('sends a paragraph or a Place of Power straight to the result', () => {
    expect(evaluate({ source: { kind: 'paragraph', paragraph: 1234 } }, pv())).toMatchObject({ step: 'result', final: 1234, finalVia: 'direct' });
    expect(evaluate({ source: { kind: 'placeOfPower', place: 'Sepulchre of Solomon' } }, pv())).toMatchObject({ final: 1400 });
  });

  it('skips the chart roll for a direct matrix line', () => {
    const ev = evaluate({ source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible', noun: 'Storm' } }, pv());
    expect(ev.step).toBe('reaction');
    expect(ev.subject?.label).toBe('Terrible Storm');
  });

  it('reports an invalid source rather than guessing', () => {
    const ev = evaluate({ source: { kind: 'chart', chart: 104 } }, pv());
    expect(ev.step).toBe('source');
    expect(ev.error).toMatch(/no encounter chart 104/);
  });

  it('rolls for the jailer, the beloved and the pursuer', () => {
    expect(evaluate({ source: { kind: 'imprisoned' } }, pv()).step).toBe('tableRoll');
    expect(evaluate({ source: { kind: 'imprisoned' }, tableDie: 2 }, pv()).subject?.label).toBe('Foolish Jailer');
    expect(evaluate({ source: { kind: 'loveStruck' }, tableDie: 6 }, pv({ sex: 'female' })).subject?.label).toBe('Handsome Prince');
    expect(evaluate({ source: { kind: 'loveStruck' }, tableDie: 6 }, pv({ sex: 'female', c: { sexChanged: true } })).subject?.label).toBe('Beautiful Princess');
    expect(evaluate({ source: { kind: 'pursued' }, tableDie: 5 }, pv()).step).toBe('pursuitEscaped');
    expect(evaluate({ source: { kind: 'pursued' }, tableDie: 1 }, pv()).subject?.matrix).toBe('H');
  });

  it('lets another player pick the entry when Fated, without a roll', () => {
    const d: EncounterDraft = { source: { kind: 'chart', chart: 4 }, fated: true };
    expect(evaluate(d, pv()).step).toBe('chartRoll');
    const ev = evaluate({ ...d, fatedEntry: 12 }, pv());
    expect(ev.calc).toBeUndefined();
    expect(ev.subject?.label).toBe('Terrible Storm');
  });

  it('will not accept a reaction the menu forbids', () => {
    expect(evaluate({ ...WORKED, reaction: 'Court' }, pv()).step).toBe('reaction');
    expect(evaluate({ ...WORKED, reaction: 'Dance' }, pv()).step).toBe('reaction');
  });
});

describe('Master skills in the wizard', () => {
  const master = pv({ skills: { Magic: 'master', Luck: 'talent', Piety: 'talent' } });
  const atReaction = apply(WORKED, { reaction: 'Pray' });

  it('passes to the Reader before any roll', () => {
    const ev = evaluate(atReaction, master);
    expect(ev.step).toBe('readerCheck');
    expect(ev.candidates).toEqual([702, 703, 704]);
    expect(ev.master?.usable).toEqual(['Magic']);
  });

  it('rolls as usual when the Reader finds nothing', () => {
    const d = apply(atReaction, { masterMarks: [] });
    expect(evaluate(d, master).step).toBe('destiny');
    expect(evaluate(apply(d, { destinyFace: -1 }), master).final).toBe(702);
  });

  it('offers go-or-roll for a single listing, keeping the number hidden until chosen', () => {
    const d = apply(atReaction, { masterMarks: [704] });
    const ev = evaluate(d, master);
    expect(ev.step).toBe('masterChoice');
    expect(ev.outcome).toEqual({ kind: 'single', paragraph: 704 });
    expect(evaluate(apply(d, { masterDecision: 704 }), master)).toMatchObject({ step: 'result', final: 704, finalVia: 'master' });
    const rolled = apply(d, { masterDecision: 'roll' });
    expect(evaluate(rolled, master).step).toBe('destiny');
    expect(evaluate(apply(rolled, { destinyFace: 0 }), master).final).toBe(703);
  });

  it('lets the player choose between several listings', () => {
    const d = apply(atReaction, { masterMarks: [702, 704] });
    expect(evaluate(d, master).outcome).toEqual({ kind: 'multiple', paragraphs: [702, 704] });
    expect(evaluate(apply(d, { masterDecision: 702 }), master).final).toBe(702);
    expect(() => evaluate(apply(d, { masterDecision: 703 }), master)).toThrow();
  });

  it('skips the Reader when the only Master skill is blocked', () => {
    const ev = evaluate(atReaction, pv({ skills: { Magic: 'master' }, c: { wounded: true } }));
    expect(ev.step).toBe('destiny');
    expect(ev.master?.blocked).toHaveLength(1);
  });
});

describe('Respected and Determined', () => {
  it('lets a Respected player re-roll the Destiny Die once; the second roll stands', () => {
    const respected = pv({ c: { respected: true } });
    const d = apply(WORKED, { reaction: 'Pray', destinyFace: -1 });
    const ev = evaluate(d, respected);
    expect(ev.canRespected).toBe(true);
    const d2 = rerollWithRespected(d, ev, 1, 'digital');
    const ev2 = evaluate(d2, respected);
    expect(ev2).toMatchObject({ final: 704, finalVia: 'reroll', canRespected: false });
    expect(d2.modes?.reroll).toBe('digital');
    expect(() => rerollWithRespected(d2, ev2, 0, 'digital')).toThrow();
    expect(evaluate(d, pv()).canRespected).toBe(false);
  });

  it('lets a Determined player reject one paragraph and choose a different reaction', () => {
    const determined = pv({ c: { determined: true } });
    const d = apply(WORKED, { reaction: 'Pray', destinyFace: 0 });
    const ev = evaluate(d, determined);
    expect(ev.canDetermined).toBe(true);
    const d2 = rejectWithDetermined(d, ev);
    expect(d2.rejected).toEqual([{ reaction: 'Pray', paragraph: 703 }]);
    expect(d2.reaction).toBeUndefined();
    const ev2 = evaluate(d2, determined);
    expect(ev2.step).toBe('reaction');
    expect(ev2.menu?.options.find((o) => o.reaction === 'Pray')?.available).toBe(false);
    const ev3 = evaluate(apply(d2, { reaction: 'Wait', destinyFace: 0 }), determined);
    expect(ev3.step).toBe('result');
    expect(ev3.canDetermined).toBe(false);
    expect(() => rejectWithDetermined(d, evaluate(d, pv()))).toThrow();
  });
});

describe('errata notes on the result', () => {
  it('warns about the misprinted 2257 heading', () => {
    expect(evaluate({ source: { kind: 'paragraph', paragraph: 2557 } }, pv()).notes.join()).toMatch(/2257/);
  });
  it('carries the unconfirmed 613 advice, marked unconfirmed', () => {
    expect(evaluate({ source: { kind: 'paragraph', paragraph: 613 } }, pv()).notes.join()).toMatch(/unconfirmed/);
  });
  it('flags every reward typo paragraph', () => {
    for (const t of dataset.errata.rewardTypos) expect(evaluate({ source: { kind: 'paragraph', paragraph: t.paragraph } }, pv()).notes.length).toBeGreaterThan(0);
    expect(evaluate({ source: { kind: 'paragraph', paragraph: 703 } }, pv()).notes).toEqual([]);
  });
});
