import { describe, expect, it } from 'vitest';
import { applyDestinyFace, candidateParagraphs, masterOutcome, masterSkillCheck } from '../../src/engine/master';
import { makeRng, scriptedSource, seededSource, uniformInt } from '../../src/engine/rng';
import { NO_CONDITIONS } from '../../src/engine/types';

describe('Destiny Die (rulebook p.10)', () => {
  it('reproduces the worked example: Pray 703 → 702 / 703 / 704', () => {
    expect([-1, 0, 1].map((f) => applyDestinyFace(703, f as -1 | 0 | 1))).toEqual([702, 703, 704]);
  });
  it('rejects anything that is not a die face', () => {
    expect(() => applyDestinyFace(703, 2 as never)).toThrow();
  });
});

describe('Master skills (rulebook p.13)', () => {
  const player = (skills: Record<string, 'talent' | 'master'>, c = {}) => ({ skills, conditions: { ...NO_CONDITIONS, ...c } });

  it('lists the three candidate paragraphs', () => {
    expect(candidateParagraphs(728)).toEqual([727, 728, 729]);
  });

  it('only counts Master-level skills', () => {
    expect(masterSkillCheck(player({ Magic: 'master', Luck: 'talent' })).usable).toEqual(['Magic']);
    expect(masterSkillCheck(player({ Luck: 'talent' })).usable).toEqual([]);
  });

  it('blocks Master skills while Grief Stricken, and specific skills while Wounded, Crippled or in Beast Form', () => {
    expect(masterSkillCheck(player({ Magic: 'master' }, { griefStricken: true }))).toMatchObject({ usable: [], blocked: [{ skill: 'Magic' }] });
    expect(masterSkillCheck(player({ Magic: 'master', Piety: 'master' }, { wounded: true })).usable).toEqual(['Piety']);
    expect(masterSkillCheck(player({ Seduction: 'master', Luck: 'master' }, { beastForm: true })).usable).toEqual(['Luck']);
    expect(masterSkillCheck(player({ Appearance: 'master' }, { crippled: true })).usable).toEqual([]);
  });

  it('reproduces the rulebook example: Mystic Fire 728, Magic listed only in 728 → single option', () => {
    expect(masterOutcome(728, [728])).toEqual({ kind: 'single', paragraph: 728 });
  });

  it('rolls normally when the Reader finds nothing, and offers a choice when several are marked', () => {
    expect(masterOutcome(728, [])).toEqual({ kind: 'none' });
    expect(masterOutcome(728, [729, 727])).toEqual({ kind: 'multiple', paragraphs: [727, 729] });
    expect(() => masterOutcome(728, [730])).toThrow();
  });
});

describe('random numbers', () => {
  it('rejects the biased tail of the 32-bit range', () => {
    // 2^32 % 6 = 4, so the last 4 values must be rejected.
    const top = 2 ** 32 - 1;
    expect(uniformInt(6, scriptedSource([top, top - 3, 7]))).toBe(7 % 6);
    expect(uniformInt(6, scriptedSource([top - 4]))).toBe((top - 4) % 6);
  });

  it('maps the Destiny Die to −1, 0, +1', () => {
    const rng = makeRng(scriptedSource([0, 1, 2]));
    expect([rng.destiny(), rng.destiny(), rng.destiny()]).toEqual([-1, 0, 1]);
  });

  it('produces a fair d6 and a fair Destiny Die (chi-square, 120 000 rolls each)', () => {
    const rng = makeRng(seededSource(20091231));
    const n = 120_000;
    const d6 = [0, 0, 0, 0, 0, 0];
    const dd = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const v = rng.d6();
      expect(v >= 1 && v <= 6).toBe(true);
      d6[v - 1]!++;
      dd[rng.destiny() + 1]!++;
    }
    const chi = (obs: number[]) => obs.reduce((s, o) => s + (o - n / obs.length) ** 2 / (n / obs.length), 0);
    expect(chi(d6)).toBeLessThan(20.5); // df=5, p≈0.001
    expect(chi(dd)).toBeLessThan(13.8); // df=2, p≈0.001
  });

  it('uses the platform CSPRNG by default', () => {
    const rng = makeRng();
    for (let i = 0; i < 100; i++) expect([1, 2, 3, 4, 5, 6]).toContain(rng.d6());
  });
});
