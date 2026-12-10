// Application state: the game's event log, the encounter in progress, the current screen and
// settings. Everything is persisted to localStorage on every change, so a reload, a crash or
// the iPad going to sleep never loses the table's place. No accounts, no network, no telemetry.
import { currentPlayerId, fold, makeEvent, undoLast } from '../engine/game';
import type { EncounterRecord, GameEvent, GameState } from '../engine/game';
import { setInputs } from '../engine/wizard';
import type { EncounterDraft } from '../engine/wizard';
import type { DiceMode, Player, TimeOfDay } from '../engine/types';
import { describeEvent } from './format';

export type Screen = 'home' | 'setup' | 'table' | 'encounter' | 'player' | 'history' | 'reference' | 'settings' | 'city';

export interface Settings {
  sound: boolean;
  diceMode: DiceMode;
  motion: 'system' | 'reduced' | 'full';
}

export interface EncounterSession {
  playerId: string;
  draft: EncounterDraft;
  /** Paragraphs the current award sent the Reader on to. Any change to the draft clears them. */
  followUps: number[];
  /**
   * The Master skill handover, kept so a reload does not lose the Reader's work. Private to the
   * Reader: it is shown again only on the Reader's own screen (or the hand-back screen).
   */
  reader?: { phase: 'handover' | 'check' | 'handback'; marks: number[] };
}

/** A city card being played: its die is recorded as soon as it is rolled, so it survives a reload. */
export interface CityPlay {
  card: string;
  /** The cityCardPlayed event, once rolled. */
  eventId?: string;
}

export interface PersistedState {
  v: 1;
  events: GameEvent[];
  encounter: EncounterSession | null;
  screen: Screen;
  /** Player shown on the player screen, and whether it was opened to end the turn. */
  playerScreen: { playerId: string; endTurn: boolean } | null;
  cityPlay?: CityPlay | null;
  settings: Settings;
}

export interface AppState extends PersistedState {
  game: GameState;
  toast: { id: number; text: string } | null;
  /** Set when saved data could not be read; the bad copy is kept under a backup key. */
  recovery: string | null;
  /**
   * Saved data that could not be read AND could not be backed up. Nothing is saved over it until
   * the table downloads it or chooses to discard it.
   */
  heldRaw: string | null;
}

type EventBody = Parameters<typeof makeEvent>[0];

export const STORAGE_KEY = 'totan-companion/v1';
export const DEFAULT_SETTINGS: Settings = { sound: false, diceMode: 'digital', motion: 'system' };
const SCREENS: Screen[] = ['home', 'setup', 'table', 'encounter', 'player', 'history', 'reference', 'settings', 'city'];

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function blank(): PersistedState {
  return { v: 1, events: [], encounter: null, screen: 'home', playerScreen: null, settings: { ...DEFAULT_SETTINGS } };
}

/** Read saved state, repairing what can be repaired and refusing what cannot. */
export function loadState(storage: KeyValueStorage | null): { state: PersistedState; recovery: string | null; heldRaw?: string } {
  if (!storage) return { state: blank(), recovery: null };
  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: blank(), recovery: 'This browser is not letting the companion save. Your game will last only until the page is closed.' };
  }
  if (!raw) return { state: blank(), recovery: null };
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (parsed.v !== 1 || !Array.isArray(parsed.events)) throw new Error('unknown save format');
    const events = parsed.events as GameEvent[];
    const game = fold(events); // throws if the log is inconsistent
    const warnings: string[] = [];
    let encounter: EncounterSession | null = null;
    if (parsed.encounter && typeof parsed.encounter === 'object') {
      const e = parsed.encounter as Partial<EncounterSession>;
      if (typeof e.playerId === 'string' && game.players[e.playerId] && e.draft && typeof e.draft === 'object')
        encounter = { playerId: e.playerId, draft: e.draft, followUps: Array.isArray(e.followUps) ? e.followUps.filter((n) => Number.isInteger(n)) : [], ...(e.reader ? { reader: e.reader } : {}) };
      else warnings.push('An encounter in progress belonged to a traveller who is no longer in the game, so it was closed. Nothing had been recorded from it.');
    }
    const cityPlay = parsed.cityPlay && typeof parsed.cityPlay === 'object' && typeof parsed.cityPlay.card === 'string' ? parsed.cityPlay : null;
    const state: PersistedState = {
      v: 1,
      events,
      encounter,
      screen: SCREENS.includes(parsed.screen as Screen) ? (parsed.screen as Screen) : 'home',
      playerScreen: parsed.playerScreen && game.players[parsed.playerScreen.playerId] ? parsed.playerScreen : null,
      cityPlay,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
    const hasGame = events.length > 0;
    if (state.screen === 'encounter' && !state.encounter) state.screen = hasGame ? 'table' : 'home';
    if (state.screen === 'player' && !state.playerScreen) state.screen = hasGame ? 'table' : 'home';
    if ((state.screen === 'table' || state.screen === 'city') && !hasGame) state.screen = 'home';
    return { state, recovery: warnings.length ? warnings.join(' ') : null };
  } catch (err) {
    const why = `The saved game could not be read (${(err as Error).message}).`;
    const backupKey = `${STORAGE_KEY}.unreadable-${Date.now()}`;
    let kept = false;
    try {
      storage.setItem(backupKey, raw);
      kept = storage.getItem(backupKey) === raw;
    } catch {
      kept = false;
    }
    if (kept) return { state: blank(), recovery: `${why} A copy was kept, and a fresh start is ready.` };
    return {
      state: blank(),
      heldRaw: raw,
      recovery: `${why} No backup copy could be made (storage may be full), so nothing will be saved over it until you download it or discard it.`,
    };
  }
}

export function createStore(storage: KeyValueStorage | null) {
  const loaded = loadState(storage);
  let state: AppState = { ...loaded.state, game: fold(loaded.state.events), toast: null, recovery: loaded.recovery, heldRaw: loaded.heldRaw ?? null };
  const listeners = new Set<() => void>();
  let toastSeq = 0;

  function persist() {
    if (!storage || state.heldRaw !== null) return;
    const { v, events, encounter, screen, playerScreen, cityPlay, settings } = state;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ v, events, encounter, screen, playerScreen, cityPlay, settings } satisfies PersistedState));
    } catch {
      state = { ...state, recovery: 'Saving failed (storage may be full). Export the game log from Settings to keep a copy.' };
    }
  }

  function set(patch: Partial<AppState>, { save = true } = {}) {
    if (patch.events && patch.events !== state.events) patch.game = fold(patch.events);
    state = { ...state, ...patch };
    if (save) persist();
    listeners.forEach((l) => l());
  }

  const api = {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },

    go(screen: Screen) {
      set({ screen });
    },
    toast(text: string) {
      const id = ++toastSeq;
      set({ toast: { id, text } }, { save: false });
      setTimeout(() => {
        if (state.toast?.id === id) set({ toast: null }, { save: false });
      }, 3200);
    },
    dismissRecovery() {
      set({ recovery: null }, { save: false });
    },
    /** Give up the unreadable data that could not be backed up, and start saving again. */
    releaseHeld() {
      set({ heldRaw: null, recovery: null });
    },

    startGame(players: Player[], timeOfDay: TimeOfDay = 'morning') {
      const events = [makeEvent({ type: 'gameStarted', players, timeOfDay } as EventBody) as GameEvent];
      set({ events, encounter: null, playerScreen: null, screen: 'table' });
    },
    /** Append events. Refuses (returning a message) anything that would make the log inconsistent. */
    push(...bodies: EventBody[]): string | null {
      const added = bodies.map((b) => makeEvent(b) as GameEvent);
      const events = [...state.events, ...added];
      let next: GameState;
      try {
        next = fold(events);
      } catch (err) {
        return (err as Error).message;
      }
      for (const e of added) {
        const why = next.invalid.get(e.id);
        if (why) return why.charAt(0).toUpperCase() + why.slice(1);
      }
      set({ events });
      return null;
    },
    undo(): GameEvent | null {
      if (state.events.length <= 1) return null;
      const last = state.events[state.events.length - 1]!;
      set({ events: undoLast(state.events) });
      return last;
    },
    /**
     * Void or restore an entry. Refused when later entries would stop fitting the game (for example
     * a turn end that only made sense after the voided one): those must be dealt with first.
     */
    toggleVoid(eventId: string): string | null {
      const e = makeEvent({ type: 'eventVoided', targetId: eventId } as EventBody) as GameEvent;
      const events = [...state.events, e];
      let next: GameState;
      try {
        next = fold(events);
      } catch (err) {
        return (err as Error).message;
      }
      const broken = [...next.invalid.keys()].filter((id) => !state.game.invalid.has(id));
      if (broken.length) {
        const list = broken
          .map((id) => state.events.find((x) => x.id === id))
          .filter((x): x is GameEvent => !!x)
          .map((x) => {
            const d = describeEvent(x, state.game, false);
            return `${d.who ? `${d.who}: ` : ''}${d.text}`;
          });
        return `later entries depend on it (${list.join('; ')}). Void or undo those first`;
      }
      set({ events });
      return null;
    },
    newGame() {
      set({ events: [], encounter: null, playerScreen: null, screen: 'setup' });
    },

    beginEncounter(draft: EncounterDraft = {}) {
      const playerId = currentPlayerId(state.game);
      if (!playerId || state.game.gameOver) return;
      set({ encounter: { playerId, draft, followUps: [] }, screen: 'encounter', cityPlay: null });
    },
    /**
     * Change the draft. Follow-up paragraphs belong to the award they came from, and the Reader's
     * handover to the reaction it checked, so any change to the draft clears both.
     */
    updateDraft(patch: Partial<EncounterDraft>) {
      if (!state.encounter) return [];
      const { draft, cleared } = setInputs(state.encounter.draft, patch);
      set({ encounter: { playerId: state.encounter.playerId, draft, followUps: [] } });
      return cleared;
    },
    replaceDraft(draft: EncounterDraft) {
      if (!state.encounter) return;
      set({ encounter: { playerId: state.encounter.playerId, draft, followUps: [] } });
    },
    setReader(reader: EncounterSession['reader']) {
      if (!state.encounter) return;
      set({ encounter: { ...state.encounter, reader } });
    },
    setFollowUps(followUps: number[]) {
      if (!state.encounter) return;
      set({ encounter: { ...state.encounter, followUps } });
    },
    finishEncounter(record: EncounterRecord, next: Screen = 'table'): string | null {
      const err = api.push({ type: 'encounterRecorded', record } as EventBody);
      if (err) return err;
      const playerScreen = next === 'player' ? { playerId: record.playerId, endTurn: true } : state.playerScreen;
      set({ encounter: null, screen: next, playerScreen });
      return null;
    },

    /** City cards: choose, roll (recorded at once), finish. */
    chooseCityCard(card: string | null) {
      if (state.cityPlay?.eventId) return;
      set({ cityPlay: card ? { card } : null });
    },
    rollCityCard(body: Extract<EventBody, { type: 'cityCardPlayed' }>): string | null {
      if (state.game.gameOver) return 'the game is over';
      const e = makeEvent(body) as GameEvent;
      const events = [...state.events, e];
      let next: GameState;
      try {
        next = fold(events);
      } catch (err) {
        return (err as Error).message;
      }
      if (next.invalid.has(e.id)) return next.invalid.get(e.id)!;
      set({ events, cityPlay: { card: body.card, eventId: e.id } });
      return null;
    },
    finishCityCard(screen: Screen = 'table') {
      set({ cityPlay: null, screen });
    },
    cancelEncounter() {
      set({ encounter: null, screen: state.events.length ? 'table' : 'home' });
    },

    openPlayer(playerId: string, endTurn: boolean) {
      set({ playerScreen: { playerId, endTurn }, screen: 'player' });
    },

    setSettings(patch: Partial<Settings>) {
      set({ settings: { ...state.settings, ...patch } });
    },
  };
  return api;
}

export type Store = ReturnType<typeof createStore>;

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const store = createStore(browserStorage());
