import { describe, expect, it } from 'vitest';
import { CHART_GAPS, chartRow, dataset, findMatrixRow, getChart, getMatrix } from '../../src/engine/data';
import type { MatrixId } from '../../src/engine/types';

const cell = (m: MatrixId, adjective: string, reaction: string) => {
  const matrix = getMatrix(m);
  return findMatrixRow(m, adjective)!.cells[matrix.reactions.indexOf(reaction)];
};

describe('dataset coverage', () => {
  it('has the 115 encounter charts of the Book of Tales and nothing at the six gaps', () => {
    expect(dataset.charts).toHaveLength(115);
    expect(CHART_GAPS).toEqual([89, 96, 103, 104, 111, 112]);
    for (let id = 1; id <= 121; id++) expect(!!getChart(id)).toBe(!CHART_GAPS.includes(id));
  });

  it('gives every chart exactly twelve entries numbered 1–12', () => {
    for (const c of dataset.charts) expect(c.rows.map((r) => r.roll)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('has the fifteen 2009 reaction matrices A–O', () => {
    expect(dataset.matrices.map((m) => m.id).join('')).toBe('ABCDEFGHIJKLMNO');
  });

  it('resolves every chart entry to a line of its matrix', () => {
    for (const c of dataset.charts) for (const r of c.rows) expect(findMatrixRow(r.matrix, r.adjective), `${c.id}/${r.roll}`).toBeTruthy();
  });

  it('keeps every matrix cell aligned with its reactions and every paragraph in range', () => {
    for (const m of dataset.matrices) {
      expect(new Set(m.reactions).size).toBe(m.reactions.length);
      expect(new Set(m.rows.map((r) => r.adjective)).size).toBe(m.rows.length);
      for (const r of m.rows) {
        expect(r.cells).toHaveLength(m.reactions.length);
        for (const p of r.cells) if (p !== null) expect(p >= 2 && p <= 2700).toBe(true);
      }
    }
  });

  it('uses only adjectives on character charts (84+), each chart on one matrix and one card set', () => {
    for (const c of dataset.charts.filter((x) => x.id >= 84)) {
      expect(c.rows.every((r) => r.noun === null)).toBe(true);
      expect(new Set(c.rows.map((r) => r.matrix)).size).toBe(1);
      expect(c.characterNouns!.length).toBeGreaterThan(0);
    }
    for (const c of dataset.charts.filter((x) => x.id < 84)) expect(c.rows.every((r) => r.noun)).toBe(true);
  });

  it('has 55 encounter cards: 14 character, 18 terrain, 23 city (FAQ: 55)', () => {
    expect(dataset.cards.character).toHaveLength(14);
    expect(dataset.cards.terrain).toHaveLength(18);
    expect(dataset.cards.city).toHaveLength(23);
  });

  it('gives each terrain card exactly one Matrix N terrain (rulebook p.8)', () => {
    for (const t of dataset.cards.terrain) {
      const ns = Object.values(t.byTerrain).filter((v) => v.kind === 'matrixN');
      expect(ns, t.name).toHaveLength(1);
      expect(findMatrixRow('N', t.name), t.name).toBeTruthy();
    }
  });

  it('lists the ten Places of Power and the 18 skills of the 2009 edition', () => {
    expect(dataset.placesOfPower).toHaveLength(10);
    expect(dataset.placesOfPower.find((p) => p.name === 'Stonehenge')?.paragraph).toBe(174);
    expect(dataset.skills).toHaveLength(18);
    expect(dataset.skills).toContain('Bargaining and Evaluation');
  });
});

describe('rulebook fixtures', () => {
  it('reproduces the typical encounter chart 4 printed on rulebook p.9', () => {
    const expected = ['Lost Merchant L', 'Wicked Hag C', 'Mad Slave D', 'Friendly Merman I', 'Mild Storm F', 'Malicious Merman I', 'Malicious Merman I', 'Fearful Captain I', 'Beautiful Shoals F', 'Treacherous Shoals F', 'Mad Captain I', 'Terrible Storm F'];
    expect(getChart(4)!.rows.map((r) => `${r.adjective} ${r.noun} ${r.matrix}`)).toEqual(expected);
  });

  it('reproduces the sample Matrix F line on rulebook p.10', () => {
    expect(getMatrix('F').reactions).toEqual(['Pray', 'Avoid', 'Wait', 'Cry Out', 'Drink', 'Examine', 'Travel', 'Hide']);
    expect(findMatrixRow('F', 'Terrible')!.cells).toEqual([703, 2171, 701, 2174, 2183, 713, 2189, 699]);
  });

  it('maps the Magnetic Mountain card as in the rulebook p.8 example', () => {
    const mm = dataset.cards.terrain.find((t) => t.name === 'Magnetic Mountain')!;
    expect(mm.byTerrain.sea).toEqual({ kind: 'chart', chart: 2 });
    expect(mm.byTerrain.mountains).toEqual({ kind: 'matrixN', place: 'Magnetic Mountain' });
  });

  it('maps the Bantus city card as in the rulebook p.9 example', () => {
    const b = dataset.cards.city.find((c) => c.name === 'Bantus')!;
    expect(b.chart).toBe(8);
    expect(b.results[1]!.text).toMatch(/W\+2/);
  });

  it('orders Matrix K like the Imprisoned jailer die', () => {
    expect(getMatrix('K').rows.map((r) => r.adjective)).toEqual(['Friendly', 'Foolish', 'Ugly', 'Crafty', 'Mad', 'Wicked']);
  });
});

describe('errata', () => {
  it('applies the official matrix corrections', () => {
    expect(cell('I', 'Strange', 'Honor')).toBe(1004);
    expect(cell('I', 'Bloodthirsty', 'Honor')).toBe(2059);
  });

  it('applies the chart 117 correction (Cold → Vengeful)', () => {
    expect(chartRow(117, 7)!.adjective).toBe('Vengeful');
    expect(findMatrixRow('B', 'Cold')).toBeUndefined();
  });

  it('records how each patch was handled, and never applies the unconfirmed 613 note', () => {
    const log = Object.fromEntries(dataset.errata.log.map((l) => [l.id, l.outcome]));
    expect(log['faq-matrix-i-bloodthirsty-honor']).toBe('applied');
    expect(log['faq-matrix-i-strange-honor']).toBe('already-corrected-in-source');
    expect(log['faq-117-cold']).toBe('already-corrected-in-source');
    expect(log['faq-613-no-skill-matrix']).toMatch(/unconfirmed/);
    const p613 = dataset.errata.patches.find((p) => p.id === 'faq-613-no-skill-matrix')!;
    expect(p613.status).toBe('unconfirmed');
  });
});

describe('dataset fingerprint', () => {
  // Any change to charts, matrices or cards must be deliberate: re-run `npm run import-data`,
  // review docs/DATA_REPORT.md, then update this fingerprint.
  it('matches the reviewed dataset', async () => {
    const material = JSON.stringify({ charts: dataset.charts, matrices: dataset.matrices, cards: dataset.cards, places: dataset.placesOfPower });
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material)));
    const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
    expect(hex.slice(0, 16)).toBe(FINGERPRINT);
  });
});
// Changed deliberately: Bantus results 1, 3 and 5 corrected from the printed card (rulebook p.9).
const FINGERPRINT = '438b647374c23feb';
