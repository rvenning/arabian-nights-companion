// Application state: the game's event log, the encounter in progress, the current screen and
// settings. Everything is persisted to localStorage on every change, so a reload, a crash or
// the iPad going to sleep never loses the table's place. No accounts, no network, no telemetry.
import { currentPlayerId, fold, makeEvent, undoLast } from '../engine/game';
import type { GameEvent, GameState } from '../engine/game';
import { setInputs } from '../engine/wizard';
import type { EncounterDraft } from '../engine/wizard';
import type { DiceMode, Player, TimeOfDay } from '../engine/types';
import type { EncounterRecord } from '../engine/game';

export type Screen = 'home' | 'setup' | 'table' | 'encounter' | 'player' | 'history' | 'reference' | 'settings' | 'city';

export interface Settings {
  sound: boolean;
  diceMode: DiceMode;
  motion: 'system' | 'reduced' | 'full';
}

export interface EncounterSession {
  playerId: string;
  draft: EncounterDraft;
  followUps: number[];
}

export interface PersistedState {
  v: 1;
  events: GameEvent[];
  encounter: EncounterSession | null;
  screen: Screen;
  /** Player shown on the player screen, and whether it was opened to end the turn. */
  playerScreen: { playerId: string; endTurn: boolean } | null;
  settings: Settings;
}

export interface AppState extends PersistedState {
  game: GameState;
  toast: { id: number; text: string } | null;
  /** Set when saved data could not be read; the bad copy is kept under a backup key. */
  recovery: string | null;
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
export function loadState(storage: KeyValueStorage | null): { state: PersistedState; recovery: string | null } {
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
    const state: PersistedState = {
      v: 1,
      events,
      encounter: parsed.encounter && typeof parsed.encounter === 'object' && game.players[parsed.encounter.playerId] ? parsed.encounter : null,
      screen: SCREENS.includes(parsed.screen as Screen) ? (parsed.screen as Screen) : 'home',
      playerScreen: parsed.playerScreen && game.players[parsed.playerScreen.playerId] ? parsed.playerScreen : null,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
    const hasGame = events.length > 0;
    if (state.screen === 'encounter' && !state.encounter) state.screen = hasGame ? 'table' : 'home';
    if (state.screen === 'player' && !state.playerScreen) state.screen = hasGame ? 'table' : 'home';
    if ((state.screen === 'table' || state.screen === 'city') && !hasGame) state.screen = 'home';
    return { state, recovery: null };
  } catch (err) {
    try {
      storage.setItem(`${STORAGE_KEY}.unreadable-${Date.now()}`, raw);
    } catch {
      /* storage full: nothing more we can do */
    }
    return { state: blank(), recovery: `The saved game could not be read (${(err as Error).message}). A copy was kept, and a fresh start is ready.` };
  }
}

export function createStore(storage: KeyValueStorage | null) {
  const loaded = loadState(storage);
  let state: AppState = { ...loaded.state, game: fold(loaded.state.events), toast: null, recovery: loaded.recovery };
  const listeners = new Set<() => void>();
  let toastSeq = 0;

  function persist() {
    if (!storage) return;
    const { v, events, encounter, screen, playerScreen, settings } = state;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ v, events, encounter, screen, playerScreen, settings } satisfies PersistedState));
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

    startGame(players: Player[], timeOfDay: TimeOfDay = 'morning') {
      const events = [makeEvent({ type: 'gameStarted', players, timeOfDay } as EventBody) as GameEvent];
      set({ events, encounter: null, playerScreen: null, screen: 'table' });
    },
    /** Append events. Refuses (returning a message) anything that would make the log inconsistent. */
    push(...bodies: EventBody[]): string | null {
      const events = [...state.events, ...bodies.map((b) => makeEvent(b) as GameEvent)];
      try {
        fold(events);
      } catch (err) {
        return (err as Error).message;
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
    toggleVoid(eventId: string): string | null {
      return api.push({ type: 'eventVoided', targetId: eventId } as EventBody);
    },
    newGame() {
      set({ events: [], encounter: null, playerScreen: null, screen: 'setup' });
    },

    beginEncounter(draft: EncounterDraft = {}) {
      const playerId = currentPlayerId(state.game);
      if (!playerId) return;
      set({ encounter: { playerId, draft, followUps: [] }, screen: 'encounter' });
    },
    updateDraft(patch: Partial<EncounterDraft>) {
      if (!state.encounter) return [];
      const { draft, cleared } = setInputs(state.encounter.draft, patch);
      set({ encounter: { ...state.encounter, draft } });
      return cleared;
    },
    replaceDraft(draft: EncounterDraft) {
      if (!state.encounter) return;
      set({ encounter: { ...state.encounter, draft } });
    },
    setFollowUps(followUps: number[]) {
      if (!state.encounter) return;
      set({ encounter: { ...state.encounter, followUps } });
    },
    finishEncounter(record: EncounterRecord, next: Screen = 'table') {
      const events = [...state.events, makeEvent({ type: 'encounterRecorded', record } as EventBody) as GameEvent];
      const playerScreen = next === 'player' ? { playerId: record.playerId, endTurn: true } : state.playerScreen;
      set({ events, encounter: null, screen: next, playerScreen });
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
