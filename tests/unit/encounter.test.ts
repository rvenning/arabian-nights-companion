import { describe, expect, it } from 'vitest';
import { chartCalculation, chartSubject, currentSex, destinyBonus, jailerSubject, loveStruckSubject, pursuerFinds, resolveSource } from '../../src/engine/encounter';
import { NO_CONDITIONS } from '../../src/engine/types';

describe('Destiny Point bonus (rulebook p.9)', () => {
  it.each([
    [0, 0], [1, 0], [2, 0], [3, 1], [4, 1], [5, 2], [6, 2], [9, 2], [20, 2],
  ])('%i Destiny Points → +%i', (dp, bonus) => expect(destinyBonus(dp)).toBe(bonus));

  it('rejects negative or fractional Destiny Points', () => {
    expect(() => destinyBonus(-1)).toThrow();
    expect(() => destinyBonus(2.5)).toThrow();
  });
});

describe('encounter chart calculation', () => {
  it('reproduces the rulebook worked example: die 6, gem 4, 9 Destiny Points → 12', () => {
    expect(chartCalculation(6, 4, 9)).toEqual({ die: 6, terrainModifier: 4, destinyPoints: 9, destinyBonus: 2, total: 12, index: 12, capped: false });
  });

  it('resolves any total above 12 as 12', () => {
    const c = chartCalculation(6, 6, 9);
    expect(c.total).toBe(14);
    expect(c.index).toBe(12);
    expect(c.capped).toBe(true);
  });

  it('handles every die face with no modifiers', () => {
    for (let d = 1; d <= 6; d++) expect(chartCalculation(d, 0, 0).index).toBe(d);
  });

  it('covers the Destiny Point boundaries 2/3/4/5 at the cap', () => {
    expect(chartCalculation(6, 5, 2).index).toBe(11);
    expect(chartCalculation(6, 5, 3).index).toBe(12);
    expect(chartCalculation(6, 5, 4).index).toBe(12);
    expect(chartCalculation(6, 5, 5)).toMatchObject({ total: 13, index: 12, capped: true });
  });

  it('rejects impossible inputs', () => {
    expect(() => chartCalculation(0, 0, 0)).toThrow();
    expect(() => chartCalculation(7, 0, 0)).toThrow();
    expect(() => chartCalculation(3, -1, 0)).toThrow();
    expect(() => chartCalculation(3, 7, 0)).toThrow();
    expect(() => chartCalculation(3.5, 0, 0)).toThrow();
  });

  it('finds the Terrible Storm of the worked example on chart 4', () => {
    expect(chartSubject(4, 12, null)).toMatchObject({ matrix: 'F', adjective: 'Terrible', noun: 'Storm', label: 'Terrible Storm', origin: 'Chart 4, entry 12' });
  });
});

describe('encounter sources', () => {
  it('routes a character card by time of day', () => {
    expect(resolveSource({ kind: 'characterCard', card: 'Prince', time: 'morning' })).toEqual({ route: 'chart', chart: 87, noun: 'Prince', nounOptions: ['Prince'] });
    expect(resolveSource({ kind: 'characterCard', card: 'Prince', time: 'night' })).toMatchObject({ chart: 102 });
  });

  it('routes a terrain card by terrain, including its Matrix N terrain', () => {
    expect(resolveSource({ kind: 'terrainCard', card: 'Magnetic Mountain', terrain: 'sea' })).toMatchObject({ route: 'chart', chart: 2 });
    const n = resolveSource({ kind: 'terrainCard', card: 'Magnetic Mountain', terrain: 'mountains' });
    expect(n).toMatchObject({ route: 'matrix', subject: { matrix: 'N', adjective: 'Magnetic Mountain' } });
  });

  it('routes a city card to its paragraph (rulebook: Bantus → 8)', () => {
    expect(resolveSource({ kind: 'cityCard', card: 'Bantus' })).toMatchObject({ route: 'chart', chart: 8 });
  });

  it('routes a chart number, picking the noun when only one card uses the chart', () => {
    expect(resolveSource({ kind: 'chart', chart: 87 })).toMatchObject({ noun: 'Prince' });
    expect(resolveSource({ kind: 'chart', chart: 97 })).toMatchObject({ noun: null, nounOptions: ["Ne'er-do-well", 'Slave', 'Thief'] });
    expect(resolveSource({ kind: 'chart', chart: 89 })).toMatchObject({ route: 'invalid' });
    expect(resolveSource({ kind: 'chart', chart: 122 })).toMatchObject({ route: 'invalid' });
  });

  it('routes direct matrix, paragraph and Place of Power entries', () => {
    expect(resolveSource({ kind: 'matrix', matrix: 'O', adjective: 'Mad', noun: 'Wizard' })).toMatchObject({ route: 'matrix', subject: { label: 'Mad Wizard' } });
    expect(resolveSource({ kind: 'matrix', matrix: 'O', adjective: 'Lovesick' })).toMatchObject({ route: 'invalid' });
    expect(resolveSource({ kind: 'paragraph', paragraph: 703 })).toEqual({ route: 'paragraph', paragraph: 703, label: 'Paragraph 703' });
    expect(resolveSource({ kind: 'paragraph', paragraph: 0 })).toMatchObject({ route: 'invalid' });
    expect(resolveSource({ kind: 'placeOfPower', place: 'Stonehenge' })).toMatchObject({ route: 'paragraph', paragraph: 174 });
  });

  it('sends Badly Lost to Matrix G', () => {
    expect(resolveSource({ kind: 'badlyLost' })).toMatchObject({ route: 'matrix', subject: { matrix: 'G', adjective: 'Badly' } });
  });
});

describe('status encounters', () => {
  it('chooses the jailer by die (Imprisoned card)', () => {
    expect([1, 2, 3, 4, 5, 6].map((d) => jailerSubject(d).adjective)).toEqual(['Friendly', 'Foolish', 'Ugly', 'Crafty', 'Mad', 'Wicked']);
    expect(jailerSubject(4).matrix).toBe('K');
    expect(() => jailerSubject(7)).toThrow();
  });

  it('chooses the beloved by die and sex, and forces Court (Love Struck card)', () => {
    expect(loveStruckSubject(1, 'male')).toMatchObject({ matrix: 'L', label: 'Beautiful Maiden', sex: 'female', mustCourt: true });
    expect(loveStruckSubject(3, 'female')).toMatchObject({ matrix: 'L', label: 'Handsome Soldier', sex: 'male' });
    expect(loveStruckSubject(4, 'male')).toMatchObject({ matrix: 'A', label: 'Beautiful Princess' });
    expect(loveStruckSubject(6, 'female')).toMatchObject({ matrix: 'A', label: 'Handsome Prince' });
  });

  it('finds you only on a 1 or 2 when Pursued', () => {
    expect([1, 2, 3, 4, 5, 6].map(pursuerFinds)).toEqual([true, true, false, false, false, false]);
  });

  it('flips the character sex while Sex-Changed', () => {
    expect(currentSex({ startingSex: 'male', conditions: NO_CONDITIONS })).toBe('male');
    expect(currentSex({ startingSex: 'male', conditions: { ...NO_CONDITIONS, sexChanged: true } })).toBe('female');
  });
});
