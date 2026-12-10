// Regression tests for the fixes made after the December 2026 accuracy audit (audit finding ids in brackets).
import { describe, expect, it } from 'vitest';
import { dataset } from '../../src/engine/data';
import { currentPlayerId, fold, makeEvent, victoryBlockers, type EncounterRecord, type GameEvent } from '../../src/engine/game';
import { enterRespectedReroll, evaluate, rejectWithDetermined, removeRespectedReroll, rerollWithRespected, setInputs, type EncounterDraft } from '../../src/engine/wizard';
import { NO_CONDITIONS, type Conditions, type Player } from '../../src/engine/types';
import { createStore, STORAGE_KEY, type KeyValueStorage } from '../../src/app/store';
import { describeEvent, explainCityResult, recordHow } from '../../src/app/format';
import { stepBack } from '../../src/ui/screens/Encounter';

const mk = (id: string, i: number, c: Partial<Conditions> = {}): Player => ({
  id,
  name: id.toUpperCase(),
  character: (['aladdin', 'ali-baba', 'maaruf', 'sindbad'] as const)[i]!,
  skills: {},
  destiny: 0,
  startingSex: 'male',
  conditions: { ...NO_CONDITIONS, ...c },
  skipNextTurn: false,
});
const ps = ['a', 'b', 'c'].map((id, i) => mk(id, i));
const start = (players = ps) => makeEvent({ type: 'gameStarted', players, timeOfDay: 'morning' } as const) as GameEvent;
const ev = <T extends Parameters<typeof makeEvent>[0]>(b: T) => makeEvent(b) as unknown as GameEvent;
const end = (id: string) => ev({ type: 'turnEnded', playerId: id });
const record = (playerId: string, final = 88): EncounterRecord => ({ playerId, source: { kind: 'paragraph', paragraph: final }, sourceLabel: String(final), final, finalVia: 'direct', followUps: [], notes: [] });
const player = (c: Partial<Conditions> = {}, sex: 'male' | 'female' = 'male') => ({ ...mk('a', 0, c), startingSex: sex });

describe('compulsory reactions and Determined [02]', () => {
  it('Envious: rejecting Rob does not free the other reactions, and Determined says why', () => {
    // Matrix D, any line offering Rob.
    const d0: EncounterDraft = { source: { kind: 'matrix', matrix: 'D', adjective: 'Mad' }, reaction: 'Rob', destinyFace: 0 };
    const p = player({ envious: true, determined: true });
    const e = evaluate(d0, p);
    expect(e.step).toBe('result');
    expect(e.canDetermined).toBe(false);
    expect(e.determinedBlocked).toMatch(/Envious requires Rob/);
    // Even with a rejection forced into the draft, nothing else becomes available.
    const forced = evaluate({ ...d0, rejected: [{ reaction: 'Rob', paragraph: e.final! }], reaction: undefined, destinyFace: undefined }, p);
    expect(forced.menu!.options.filter((o) => o.available)).toEqual([]);
  });
  it('Love Struck: Determined is blocked, but the table override still allows a choice', () => {
    const d: EncounterDraft = { source: { kind: 'loveStruck' }, tableDie: 1, reaction: 'Court', destinyFace: 0 };
    const e = evaluate(d, player({ determined: true }));
    expect(e.canDetermined).toBe(false);
    expect(e.determinedBlocked).toMatch(/Love Struck requires Court/);
    const withOverride = evaluate({ ...d, override: true }, player({ determined: true }));
    expect(withOverride.canDetermined).toBe(true);
  });
  it('ordinary Determined still rejects only the reaction chosen', () => {
    const d: EncounterDraft = { source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible' }, reaction: 'Pray', destinyFace: 1 };
    const p = player({ determined: true });
    const next = evaluate(rejectWithDetermined(d, evaluate(d, p)), p);
    const pray = next.menu!.options.find((o) => o.reaction === 'Pray')!;
    expect(pray.available).toBe(false);
    expect(next.menu!.options.filter((o) => o.available)).toHaveLength(7);
  });
});

describe('shared character charts keep the card drawn [03]', () => {
  it('asks which card before the roll, then keeps it through gem, die and Fated changes', () => {
    const chart = dataset.charts.find((c) => (c.characterNouns?.length ?? 0) > 1)!;
    expect(evaluate({ source: { kind: 'chart', chart: chart.id }, terrainModifier: 0, destinyPoints: 0, die: 1 }, player()).step).toBe('chartRoll');
    let d: EncounterDraft = setInputs({ source: { kind: 'chart', chart: chart.id } }, { noun: chart.characterNouns![1]! }).draft;
    d = setInputs(d, { terrainModifier: 2, destinyPoints: 0 }).draft;
    d = setInputs(d, { die: 3 }).draft;
    d = setInputs(d, { fated: true }).draft;
    d = setInputs(d, { fatedEntry: 5 }).draft;
    expect(d.noun).toBe(chart.characterNouns![1]);
    expect(evaluate(d, player()).subject?.noun).toBe(chart.characterNouns![1]);
  });
  it('a known same-sex being blocks Court; "not stated" asks the table instead', () => {
    // Chart 85 is shared by the Prince and the Prophet (both male in data/nouns.json).
    const base: EncounterDraft = { source: { kind: 'chart', chart: 85 }, terrainModifier: 0, destinyPoints: 0, die: 1 };
    const known = evaluate({ ...base, noun: 'Prophet' }, player());
    const court = known.menu!.options.find((o) => o.reaction === 'Court');
    if (court) expect(court.available).toBe(false);
    const unknown = evaluate({ ...base, noun: null }, player());
    const court2 = unknown.menu!.options.find((o) => o.reaction === 'Court');
    if (court2) expect(court2.caution).toMatch(/opposite sex/);
    expect(known.subject?.label).toContain('Prophet');
  });
});

describe('Respected [13]', () => {
  const storm: EncounterDraft = { source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible' }, reaction: 'Pray', destinyFace: -1 };
  const p = player({ respected: true, determined: true });
  it('after the re-roll the second roll stands and Respected is spent', () => {
    const d = rerollWithRespected(storm, evaluate(storm, p), 1, 'physical');
    const e = evaluate(d, p);
    expect(e.final).toBe(704);
    expect(e.finalVia).toBe('reroll');
    expect(e.canRespected).toBe(false);
  });
  it('Back from a re-rolled result asks for the re-roll face again, not a fresh use', () => {
    const d = rerollWithRespected(storm, evaluate(storm, p), 1, 'physical');
    const back = stepBack(d, p);
    expect(evaluate(back, p).step).toBe('respectedReroll');
    expect(evaluate(enterRespectedReroll(back, 0, 'physical'), p).final).toBe(703);
  });
  it('the explicit correction gives the status back; Determined starts a new award', () => {
    const d = rerollWithRespected(storm, evaluate(storm, p), 1, 'physical');
    const undone = removeRespectedReroll(d);
    expect(evaluate(undone, p).canRespected).toBe(true);
    expect(evaluate(undone, p).final).toBe(702);
    const again = rejectWithDetermined(d, evaluate(d, p));
    expect(again.respectedUsed).toBeUndefined();
  });
});

describe('turns, the final round and victory [04–08, 16, 17]', () => {
  it('victory is refused for Envious or Sex-Changed travellers and out of turn', () => {
    expect(victoryBlockers(mk('a', 0, { envious: true }))).toHaveLength(1);
    expect(victoryBlockers(mk('a', 0, { sexChanged: true, envious: true }))).toHaveLength(2);
    const g = fold([start([mk('a', 0, { sexChanged: true }), mk('b', 1)]), ev({ type: 'victoryDeclared', playerId: 'a' })]);
    expect(g.finalRound).toBeNull();
    expect([...g.invalid.values()][0]).toMatch(/Sex-Changed/);
    expect(fold([start(), ev({ type: 'victoryDeclared', playerId: 'b' })]).finalRound).toBeNull();
  });
  it('nothing more happens after the game is over', () => {
    const over = [start(), ev({ type: 'victoryDeclared', playerId: 'a' }), end('a'), end('b'), end('c')];
    expect(fold(over).gameOver).toBe(true);
    for (const late of [ev({ type: 'encounterRecorded', record: record('a') }), ev({ type: 'cityCardPlayed', playerId: 'a', card: 'Bantus', die: 2, mode: 'physical', result: 'x' }), end('a')]) {
      const g = fold([...over, late]);
      expect(g.invalid.get(late.id)).toMatch(/over/);
    }
  });
  it('the final round never gives a second turn, even through a manual turn change', () => {
    const base = [start(), ev({ type: 'victoryDeclared', playerId: 'a' }), end('a')];
    const g = fold([...base, ev({ type: 'currentPlayerSet', playerId: 'a' })]);
    expect(currentPlayerId(g)).toBe('b');
    expect([...g.invalid.values()][0]).toMatch(/already had a final turn/);
  });
  it('a skip owed in the final round uses up that final turn', () => {
    const g = fold([start(), ev({ type: 'skipNextTurnSet', playerId: 'b', value: true }), ev({ type: 'victoryDeclared', playerId: 'a' }), end('a')]);
    expect(currentPlayerId(g)).toBe('c');
    expect(g.finalRound!.remaining).toEqual(['c']);
    expect(fold([start(), ev({ type: 'skipNextTurnSet', playerId: 'b', value: true }), ev({ type: 'skipNextTurnSet', playerId: 'c', value: true }), ev({ type: 'victoryDeclared', playerId: 'a' }), end('a')]).gameOver).toBe(true);
  });
  it('an out-of-turn end left by a void is kept, flagged and has no effect', () => {
    const first = end('a');
    const second = end('b');
    const g = fold([start(), first, second, ev({ type: 'eventVoided', targetId: first.id })]);
    expect(currentPlayerId(g)).toBe('a');
    expect(g.log.find((l) => l.eventId === second.id)?.invalid).toMatch(/A's turn, not B's/);
  });
  it('history lines of encounters belong to the traveller who had them', () => {
    const g = fold([start(), ev({ type: 'encounterRecorded', record: record('b') })]);
    expect(g.log.filter((l) => l.playerId === 'b').map((l) => l.type)).toEqual(['encounterRecorded']);
  });
  it('turn order must be a true permutation', () => {
    expect(() => fold([start(), ev({ type: 'orderChanged', order: ['a', 'b', 'b'] })])).toThrow();
    expect(() => fold([start(), ev({ type: 'orderChanged', order: ['a', 'b', 'x'] })])).toThrow();
    expect(fold([start(), ev({ type: 'orderChanged', order: ['c', 'b', 'a'] })]).order).toEqual(['c', 'b', 'a']);
  });
});

function memory(init: Record<string, string> = {}): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(init));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

describe('store guards [07–09, 11, 12, 14]', () => {
  it('refuses a void that would leave a later turn end out of turn, naming it', () => {
    const s = createStore(memory());
    s.startGame(ps);
    s.push({ type: 'turnEnded', playerId: 'a' });
    s.push({ type: 'turnEnded', playerId: 'b' });
    const firstEnd = s.get().events[1]!;
    const err = s.toggleVoid(firstEnd.id);
    expect(err).toMatch(/later entries depend on it/);
    expect(err).toMatch(/B: Ended the turn/);
    expect(s.get().events).toHaveLength(3);
    // Undo the dependent end first; then the void is accepted.
    s.undo();
    expect(s.toggleVoid(firstEnd.id)).toBeNull();
    expect(currentPlayerId(s.get().game)).toBe('a');
  });
  it('refuses events that do not fit: out-of-turn ends and anything after the game is over', () => {
    const s = createStore(memory());
    s.startGame(ps);
    expect(s.push({ type: 'turnEnded', playerId: 'b' })).toMatch(/A's turn/);
    s.push({ type: 'victoryDeclared', playerId: 'a' }, { type: 'turnEnded', playerId: 'a' }, { type: 'turnEnded', playerId: 'b' }, { type: 'turnEnded', playerId: 'c' });
    expect(s.get().game.gameOver).toBe(true);
    s.beginEncounter();
    expect(s.get().encounter).toBeNull();
    expect(s.finishEncounter(record('a'))).toMatch(/over/);
    expect(s.rollCityCard({ type: 'cityCardPlayed', playerId: 'a', card: 'Bantus', die: 2, mode: 'physical', result: 'x' })).toMatch(/over/);
  });
  it('follow-up paragraphs and the Reader handover go with the award they belong to', () => {
    const s = createStore(memory());
    s.startGame(ps);
    s.beginEncounter({ source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible' }, reaction: 'Pray', destinyFace: 1 });
    s.setFollowUps([1234]);
    s.setReader({ phase: 'handback', marks: [703] });
    s.updateDraft({ destinyFace: -1 });
    expect(s.get().encounter!.followUps).toEqual([]);
    expect(s.get().encounter!.reader).toBeUndefined();
  });
  it('a reload keeps the Reader marks and a rolled city card', () => {
    const storage = memory();
    const s = createStore(storage);
    s.startGame(ps);
    s.beginEncounter({ source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible' }, reaction: 'Pray' });
    s.setReader({ phase: 'handback', marks: [703] });
    expect(createStore(storage).get().encounter!.reader).toEqual({ phase: 'handback', marks: [703] });
    s.cancelEncounter();
    s.chooseCityCard('Bantus');
    expect(s.rollCityCard({ type: 'cityCardPlayed', playerId: 'a', card: 'Bantus', die: 2, mode: 'physical', result: 'W+2 (max Rich)' })).toBeNull();
    const again = createStore(storage).get();
    expect(again.cityPlay?.card).toBe('Bantus');
    expect(again.events.find((e) => e.id === again.cityPlay?.eventId)?.type).toBe('cityCardPlayed');
  });
  it('unreadable data that cannot be backed up is never saved over until released', () => {
    const storage = memory({ [STORAGE_KEY]: '{broken' });
    const setItem = storage.setItem;
    let full = true;
    storage.setItem = (k, v) => {
      if (full && k !== STORAGE_KEY) throw new Error('quota');
      setItem(k, v);
    };
    const s = createStore(storage);
    expect(s.get().heldRaw).toBe('{broken');
    expect(s.get().recovery).not.toMatch(/copy was kept/);
    s.startGame(ps);
    expect(storage.map.get(STORAGE_KEY)).toBe('{broken');
    full = false;
    s.releaseHeld();
    expect(JSON.parse(storage.map.get(STORAGE_KEY)!).events).toHaveLength(1);
  });
  it('a readable backup is verified before saying a copy was kept', () => {
    const storage = memory({ [STORAGE_KEY]: '{broken' });
    const s = createStore(storage);
    expect(s.get().recovery).toMatch(/A copy was kept/);
    expect([...storage.map.values()]).toContain('{broken');
  });
});

describe('words on the screen [01, 10, 18, 21]', () => {
  it('Bantus reads as the printed card; other cards keep the transcription', () => {
    const bantus = dataset.cards.city.find((c) => c.name === 'Bantus')!;
    const words = bantus.results.map((r) => explainCityResult(r.text, dataset.skills));
    expect(words[0]).toBe('Gain any one status');
    expect(words[2]).toBe('Improve one of your Talent skills to Master');
    expect(words[4]).toBe('Lose any statuses you wish');
    expect(dataset.cityCorrections.every((k) => k.outcome === 'applied')).toBe(true);
    const others = dataset.cards.city.filter((c) => c.name !== 'Bantus').flatMap((c) => c.results.map((r) => r.text));
    expect(others).toContain('lose any status');
  });
  it('history without reveal shows the subject and reaction but no paragraph numbers', () => {
    const r: EncounterRecord = {
      ...record('a', 704),
      sourceLabel: 'Reaction Matrix F, directly',
      source: { kind: 'matrix', matrix: 'F', adjective: 'Terrible' },
      subject: { matrix: 'F', adjective: 'Terrible', noun: 'Storm', label: 'Terrible Storm', origin: 'x' },
      reaction: 'Pray',
      base: 703,
      destinyFace: 1,
      rejected: [{ reaction: 'Wait', paragraph: 701 }],
      followUps: [1234],
      finalVia: 'destiny',
    };
    const g = fold([start(), ev({ type: 'encounterRecorded', record: r })]);
    const hidden = describeEvent(g.log.length ? ev({ type: 'encounterRecorded', record: r }) : start(), g, false);
    expect(JSON.stringify(hidden)).not.toMatch(/\b(701|703|704|1234)\b/);
    expect(hidden.text).toMatch(/Pray/);
    expect(recordHow(r, true)).toMatch(/base 703/);
  });
  it('errata notes name the FAQ and the Book of Tales page separately', () => {
    const e = evaluate({ source: { kind: 'paragraph', paragraph: 1175 } }, player());
    expect(e.notes.join()).toMatch(/FAQ, about Book of Tales page 127/);
    expect(e.notes.join()).not.toMatch(/If you are not Married/);
  });
});
