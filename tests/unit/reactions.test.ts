import { describe, expect, it } from 'vitest';
import { dataset, getMatrix } from '../../src/engine/data';
import { chartSubject, loveStruckSubject, resolveSource } from '../../src/engine/encounter';
import type { Subject } from '../../src/engine/encounter';
import { baseParagraph, reactionMenu } from '../../src/engine/reactions';
import type { ReactionContext } from '../../src/engine/reactions';
import { NO_CONDITIONS } from '../../src/engine/types';
import type { Conditions, MatrixId } from '../../src/engine/types';

const ctx = (over: Partial<ReactionContext> & { c?: Partial<Conditions> } = {}): ReactionContext => ({
  playerSex: over.playerSex ?? 'male',
  conditions: { ...NO_CONDITIONS, ...over.c },
  rejected: over.rejected ?? [],
  override: over.override ?? false,
});
const subj = (matrix: MatrixId, adjective: string, noun: string | null): Subject => {
  const r = resolveSource({ kind: 'matrix', matrix, adjective, noun });
  if (r.route !== 'matrix') throw new Error('bad subject');
  return r.subject;
};
const opt = (menu: ReturnType<typeof reactionMenu>, name: string) => menu.options.find((o) => o.reaction === name)!;

describe('reaction menu basics', () => {
  it('offers exactly the reactions with a paragraph on every line of every matrix', () => {
    for (const m of dataset.matrices) for (const row of m.rows) {
      const s: Subject = { matrix: m.id, adjective: row.adjective, noun: null, label: row.adjective, sex: 'none', origin: 'test' };
      const menu = reactionMenu(s, ctx());
      expect(menu.options.map((o) => o.reaction)).toEqual(m.reactions);
      menu.options.forEach((o, i) => {
        if (o.reaction === 'Court') return; // depends on who is met
        expect(o.available, `${m.id}/${row.adjective}/${o.reaction}`).toBe(row.cells[i] !== null);
      });
    }
  });

  it('never exposes paragraph numbers before the choice', () => {
    const menu = reactionMenu(chartSubject(4, 12, null), ctx());
    for (const o of menu.options) expect(Object.keys(o).sort()).toEqual(['available', 'forced', 'reaction', 'reasons'].sort());
    expect(JSON.stringify(menu)).not.toMatch(/\b(703|2171|701|2174|2183|713|2189|699)\b/);
  });

  it('marks cells printed as N/A unavailable (Matrix D, Destitute, Buy)', () => {
    expect(opt(reactionMenu(subj('D', 'Destitute', 'Thief'), ctx()), 'Buy (slave)').available).toBe(false);
  });

  it('gives the base paragraph only once a reaction is chosen', () => {
    expect(baseParagraph(chartSubject(4, 12, null), 'Pray')).toBe(703);
    expect(() => baseParagraph(subj('D', 'Destitute', 'Thief'), 'Buy (slave)')).toThrow();
  });
});

describe('Court (rulebook p.10: only with the opposite sex)', () => {
  it('lets a male character court a Princess but not a Prince', () => {
    expect(opt(reactionMenu(subj('A', 'Beautiful', 'Princess'), ctx({ playerSex: 'male' })), 'Court').available).toBe(true);
    const prince = opt(reactionMenu(subj('A', 'Lonely', 'Prince'), ctx({ playerSex: 'male' })), 'Court');
    expect(prince.available).toBe(false);
    expect(prince.reasons.join()).toMatch(/opposite sex/);
  });

  it('lets a female character court a Prince, a Wizard or a Soldier', () => {
    expect(opt(reactionMenu(subj('A', 'Lonely', 'Prince'), ctx({ playerSex: 'female' })), 'Court').available).toBe(true);
    expect(opt(reactionMenu(subj('B', 'Learned', 'Wizard'), ctx({ playerSex: 'female' })), 'Court').available).toBe(true);
    expect(opt(reactionMenu(subj('L', 'Handsome', 'Soldier'), ctx({ playerSex: 'female' })), 'Court').available).toBe(true);
  });

  it('asks the table when the app does not know who was met', () => {
    const o = opt(reactionMenu(subj('A', 'Wise', null), ctx()), 'Court');
    expect(o.available).toBe(true);
    expect(o.caution).toMatch(/opposite sex/);
  });

  it('forbids Court in Beast Form', () => {
    const o = opt(reactionMenu(subj('A', 'Beautiful', 'Princess'), ctx({ c: { beastForm: true } })), 'Court');
    expect(o.available).toBe(false);
    expect(o.reasons.join()).toMatch(/Beast Form/);
  });

  it('forces Court when Love Struck, warning of Scorned in Beast Form', () => {
    const menu = reactionMenu(loveStruckSubject(5, 'male'), ctx({ c: { beastForm: true } }));
    const court = opt(menu, 'Court');
    expect(court.forced && court.available).toBe(true);
    expect(court.reasons.join()).toMatch(/Scorned/);
    expect(menu.options.filter((o) => o.available).map((o) => o.reaction)).toEqual(['Court']);
  });
});

describe('status restrictions', () => {
  it('forces Rob when Envious and Rob is possible', () => {
    const menu = reactionMenu(chartSubject(4, 3, null), ctx({ c: { envious: true } })); // Mad Slave, Matrix D
    expect(menu.options.filter((o) => o.available).map((o) => o.reaction)).toEqual(['Rob']);
    expect(opt(menu, 'Rob').forced).toBe(true);
  });

  it('does nothing for Envious where Rob is not a reaction (Matrix F)', () => {
    const menu = reactionMenu(chartSubject(4, 12, null), ctx({ c: { envious: true } }));
    expect(menu.options.filter((o) => o.available)).toHaveLength(8);
  });

  it('flags a conflict when Envious meets Love Struck', () => {
    const menu = reactionMenu(loveStruckSubject(2, 'male'), ctx({ c: { envious: true } }));
    expect(menu.conflict).toBe(true);
    expect(menu.options.filter((o) => o.available).map((o) => o.reaction).sort()).toEqual(['Court', 'Rob']);
  });

  it('notes that another player chooses when Insane', () => {
    expect(reactionMenu(chartSubject(4, 12, null), ctx({ c: { insane: true } })).notes.join()).toMatch(/another player chooses/);
  });

  it('removes reactions rejected with Determined', () => {
    expect(opt(reactionMenu(chartSubject(4, 12, null), ctx({ rejected: ['Pray'] })), 'Pray').available).toBe(false);
  });

  it('turns restrictions into warnings under a table override, but never invents a paragraph', () => {
    const menu = reactionMenu(subj('A', 'Beautiful', 'Princess'), ctx({ c: { beastForm: true, envious: true }, override: true }));
    const court = opt(menu, 'Court');
    expect(court.available).toBe(true);
    expect(court.caution).toMatch(/override/);
    const dMenu = reactionMenu(subj('D', 'Destitute', 'Thief'), ctx({ override: true }));
    expect(opt(dMenu, 'Buy (slave)').available).toBe(false);
  });
});

describe('matrix shapes', () => {
  it('matches the reaction lists of the 2009 Reaction Matrix', () => {
    expect(getMatrix('A').reactions).toEqual(['Grovel', 'Aid', 'Rob', 'Avoid', 'Converse', 'Attack', 'Court', 'Abduct', 'Honor']);
    expect(getMatrix('K').reactions).toHaveLength(8);
    expect(getMatrix('M').reactions).toEqual(['Grovel', 'Aid', 'Avoid', 'Bargain', 'Attack', 'Trick']);
  });
});
