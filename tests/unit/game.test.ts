import { describe, expect, it } from 'vitest';
import { currentPlayerId, fold, makeEvent, readers, undoLast, validateSetup } from '../../src/engine/game';
import type { GameEvent } from '../../src/engine/game';
import { buildRecord, sourceLabel } from '../../src/engine/record';
import { evaluate } from '../../src/engine/wizard';
import { NO_CONDITIONS } from '../../src/engine/types';
import type { CharacterId, Player } from '../../src/engine/types';

const CHARS: CharacterId[] = ['aladdin', 'ali-baba', 'maaruf', 'scheherazade', 'sindbad', 'zumurrud'];
const mk = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    character: CHARS[i]!,
    startingSex: i % 2 ? 'female' : 'male',
    destiny: 0,
    skills: { Luck: 'talent', Piety: 'talent', Wisdom: 'talent' },
    conditions: { ...NO_CONDITIONS },
    skipNextTurn: false,
  }));

let seq = 0;
const ev = (body: Parameters<typeof makeEvent>[0]) => makeEvent(body, () => `e${++seq}`, () => 1000 + seq) as GameEvent;
const start = (n: number) => [ev({ type: 'gameStarted', players: mk(n), timeOfDay: 'morning' })];
const end = (id: string) => ev({ type: 'turnEnded', playerId: id });

describe('setup validation', () => {
  it('accepts a legal table', () => expect(validateSetup(mk(2))).toEqual([]));
  it('enforces 2–6 players', () => {
    expect(validateSetup(mk(1)).join()).toMatch(/2–6/);
    expect(validateSetup([...mk(6), { ...mk(1)[0]!, id: 'p7', name: 'Seven', character: 'aladdin' }]).join()).toMatch(/2–6/);
  });
  it('requires distinct characters, names and exactly three Talent skills', () => {
    const ps = mk(3);
    ps[1] = { ...ps[1]!, character: 'aladdin', name: 'player 1', skills: { Luck: 'talent', Magic: 'master' }, destiny: -1 };
    const errs = validateSetup(ps).join('\n');
    expect(errs).toMatch(/different character/);
    expect(errs).toMatch(/same name/);
    expect(errs).toMatch(/exactly 3/);
    expect(errs).toMatch(/Talent level/);
    expect(errs).toMatch(/0 or more/);
    expect(validateSetup([{ ...mk(1)[0]!, name: '  ' }, mk(2)[1]!]).join()).toMatch(/needs a name/);
  });
});

describe('turns and rounds', () => {
  it('cycles turns and counts rounds', () => {
    let log = start(3);
    expect(currentPlayerId(fold(log))).toBe('p1');
    log = [...log, end('p1'), end('p2')];
    expect(fold(log)).toMatchObject({ round: 1, currentIndex: 2 });
    log = [...log, end('p3')];
    expect(fold(log)).toMatchObject({ round: 2, currentIndex: 0 });
  });

  it('auto-skips a player who must lose a turn, once', () => {
    let log = [...start(3), ev({ type: 'skipNextTurnSet', playerId: 'p2', value: true }), end('p1')];
    const s = fold(log);
    expect(currentPlayerId(s)).toBe('p3');
    expect(s.players.p2!.skipNextTurn).toBe(false);
    expect(s.log.some((l) => l.type === 'autoSkipped' && l.playerId === 'p2')).toBe(true);
    log = [...log, end('p3'), end('p1')];
    expect(currentPlayerId(fold(log))).toBe('p2');
  });

  it('allows a manual skip, a jump to any player and a reorder', () => {
    let log = [...start(4), ev({ type: 'turnSkipped', playerId: 'p1' })];
    expect(currentPlayerId(fold(log))).toBe('p2');
    log = [...log, ev({ type: 'currentPlayerSet', playerId: 'p4' })];
    expect(currentPlayerId(fold(log))).toBe('p4');
    log = [...log, ev({ type: 'orderChanged', order: ['p4', 'p3', 'p2', 'p1'] })];
    const s = fold(log);
    expect(currentPlayerId(s)).toBe('p4');
    expect(readers(s)).toEqual({ reader: 'p3', matrixReader: 'p1' });
    expect(() => fold([...log, ev({ type: 'orderChanged', order: ['p1', 'p2'] })])).toThrow();
  });

  it('counts extra encounters within a turn and resets at the next turn', () => {
    const rec = (pid: string) => {
      const d = { source: { kind: 'paragraph' as const, paragraph: 10 } };
      const e = evaluate(d, { ...mk(1)[0]!, conditions: NO_CONDITIONS });
      return ev({ type: 'encounterRecorded', record: buildRecord(pid, d, e) });
    };
    let log = [...start(2), rec('p1'), rec('p1')];
    expect(fold(log).encountersThisTurn).toBe(2);
    log = [...log, end('p1')];
    expect(fold(log).encountersThisTurn).toBe(0);
  });
});

describe('Reader and Matrix Reader', () => {
  it('are the next and previous players', () => {
    const s = fold(start(4));
    expect(readers(s, 'p1')).toEqual({ reader: 'p2', matrixReader: 'p4' });
    expect(readers(s, 'p4')).toEqual({ reader: 'p1', matrixReader: 'p3' });
  });
  it('are the same person with two players', () => {
    expect(readers(fold(start(2)), 'p1')).toEqual({ reader: 'p2', matrixReader: 'p2' });
  });
});

describe('player records', () => {
  it('sets Destiny Points, never below zero', () => {
    const log = [...start(2), ev({ type: 'destinySet', playerId: 'p1', from: 0, to: 4 })];
    expect(fold(log).players.p1!.destiny).toBe(4);
    expect(() => fold([...log, ev({ type: 'destinySet', playerId: 'p1', from: 4, to: -1 })])).toThrow();
  });

  it('acquires, promotes and removes skills', () => {
    const log = [
      ...start(2),
      ev({ type: 'skillSet', playerId: 'p1', skill: 'Magic', from: null, to: 'talent' }),
      ev({ type: 'skillSet', playerId: 'p1', skill: 'Magic', from: 'talent', to: 'master' }),
      ev({ type: 'skillSet', playerId: 'p1', skill: 'Luck', from: 'talent', to: null }),
    ];
    expect(fold(log).players.p1!.skills).toEqual({ Magic: 'master', Piety: 'talent', Wisdom: 'talent' });
  });

  it('edits names, characters, sex and conditions', () => {
    const s = fold([
      ...start(2),
      ev({ type: 'playerEdited', playerId: 'p2', name: 'Layla', startingSex: 'male' }),
      ev({ type: 'conditionsSet', playerId: 'p2', conditions: { ...NO_CONDITIONS, envious: true } }),
    ]);
    expect(s.players.p2).toMatchObject({ name: 'Layla', startingSex: 'male', conditions: { envious: true } });
  });

  it('rejects events for unknown players', () => {
    expect(() => fold([...start(2), ev({ type: 'destinySet', playerId: 'nobody', from: 0, to: 1 })])).toThrow();
  });
});

describe('undo and void', () => {
  it('undoes the last action but never the start of the game', () => {
    const log = [...start(2), ev({ type: 'destinySet', playerId: 'p1', from: 0, to: 2 })];
    expect(fold(undoLast(log)).players.p1!.destiny).toBe(0);
    expect(undoLast(start(2))).toHaveLength(1);
  });

  it('voids and restores a past entry, keeping every later total consistent', () => {
    const d1 = ev({ type: 'destinySet', playerId: 'p1', from: 0, to: 3 });
    const t1 = end('p1');
    const log = [...start(2), d1, t1];
    const voided = [...log, ev({ type: 'eventVoided', targetId: t1.id })];
    const s = fold(voided);
    expect(currentPlayerId(s)).toBe('p1');
    expect(s.log.find((l) => l.eventId === t1.id)?.voided).toBe(true);
    const restored = [...voided, ev({ type: 'eventVoided', targetId: t1.id })];
    expect(currentPlayerId(fold(restored))).toBe('p2');
  });

  it('refuses to void the start of the game', () => {
    const log = start(2);
    const s = fold([...log, ev({ type: 'eventVoided', targetId: log[0]!.id })]);
    expect(Object.keys(s.players)).toHaveLength(2);
  });
});

describe('victory and the final round', () => {
  it('gives every other player one more turn after a declaration in Baghdad', () => {
    let log = [...start(3), end('p1'), ev({ type: 'victoryDeclared', playerId: 'p2' })];
    let s = fold(log);
    expect(s.finalRound?.declaredBy).toBe('p2');
    log = [...log, end('p2'), end('p3')];
    s = fold(log);
    expect(s.gameOver).toBe(false);
    log = [...log, end('p1')];
    expect(fold(log).gameOver).toBe(true);
  });
});

describe('history records', () => {
  it('labels every kind of source', () => {
    expect(sourceLabel({ kind: 'characterCard', card: 'Prince', time: 'night' })).toBe('Prince card · Night');
    expect(sourceLabel({ kind: 'terrainCard', card: 'Magnetic Mountain', terrain: 'sea' })).toBe('Magnetic Mountain card · Sea');
    expect(sourceLabel({ kind: 'cityCard', card: 'Bantus' })).toBe('Bantus city card');
    expect(sourceLabel({ kind: 'chart', chart: 4 })).toBe('Encounter chart 4');
    expect(sourceLabel({ kind: 'matrix', matrix: 'F', adjective: 'Terrible', noun: 'Storm' })).toBe('Reaction Matrix F · Terrible Storm');
    expect(sourceLabel({ kind: 'paragraph', paragraph: 9 })).toBe('Paragraph 9');
    expect(sourceLabel({ kind: 'placeOfPower', place: 'Stonehenge' })).toBe('Place of Power · Stonehenge');
    for (const k of ['imprisoned', 'badlyLost', 'pursued', 'loveStruck'] as const) expect(sourceLabel({ kind: k })).toBeTruthy();
  });

  it('records the worked example faithfully', () => {
    const draft = { source: { kind: 'chart' as const, chart: 4 }, terrainModifier: 4, destinyPoints: 9, die: 6, reaction: 'Pray', destinyFace: 1 as const, modes: { chartDie: 'physical' as const } };
    const p = mk(1)[0]!;
    const r = buildRecord('p1', draft, evaluate(draft, p), [705]);
    expect(r).toMatchObject({ chart: 4, calc: { total: 12 }, subject: { label: 'Terrible Storm' }, reaction: 'Pray', base: 703, destinyFace: 1, final: 704, finalVia: 'destiny', followUps: [705] });
    expect(() => buildRecord('p1', { source: { kind: 'chart', chart: 4 } }, evaluate({ source: { kind: 'chart', chart: 4 } }, p))).toThrow();
  });

  it('records a Master skill choice without a Destiny face', () => {
    const p = { ...mk(1)[0]!, skills: { Magic: 'master' as const } };
    const draft = { source: { kind: 'chart' as const, chart: 4 }, terrainModifier: 4, destinyPoints: 9, die: 6, reaction: 'Pray', masterMarks: [702], masterDecision: 702 };
    const r = buildRecord('p1', draft, evaluate(draft, p));
    expect(r).toMatchObject({ final: 702, finalVia: 'master', master: { usable: ['Magic'], marked: [702], decision: 702 } });
    expect(r.destinyFace).toBeUndefined();
  });
});
