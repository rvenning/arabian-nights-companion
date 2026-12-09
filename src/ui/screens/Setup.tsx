import { useState } from 'preact/hooks';
import { store } from '../../app/store';
import { CHARACTERS, characterInfo, dataset } from '../../engine/data';
import { MAX_PLAYERS, MIN_PLAYERS, STARTING_SKILLS, makeId, validateSetup } from '../../engine/game';
import { makeRng } from '../../engine/rng';
import { NO_CONDITIONS } from '../../engine/types';
import type { CharacterId, Player, Sex } from '../../engine/types';
import { Emblem } from '../components/Art';
import { ScreenHeader, Segmented } from '../components/Controls';

interface Seat {
  id: string;
  name: string;
  character: CharacterId;
  startingSex: Sex;
  skills: string[];
}

const rng = makeRng();

function newSeat(taken: CharacterId[]): Seat {
  const c = CHARACTERS.find((x) => !taken.includes(x.id))!;
  return { id: makeId(), name: '', character: c.id, startingSex: c.defaultSex, skills: [] };
}

export function Setup() {
  const [seats, setSeats] = useState<Seat[]>(() => {
    const a = newSeat([]);
    return [a, newSeat([a.character])];
  });
  const [tried, setTried] = useState(false);

  const update = (i: number, patch: Partial<Seat>) => setSeats((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const toPlayers = (): Player[] =>
    seats.map((s) => ({
      id: s.id,
      name: s.name.trim(),
      character: s.character,
      startingSex: s.startingSex,
      destiny: 0,
      skills: Object.fromEntries(s.skills.map((k) => [k, 'talent' as const])),
      conditions: { ...NO_CONDITIONS },
      skipNextTurn: false,
    }));
  const errors = validateSetup(toPlayers());

  const move = (i: number, d: -1 | 1) =>
    setSeats((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const c = [...s];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
  const randomFirst = () =>
    setSeats((s) => {
      const k = rng.pick(s.map((_, i) => i));
      return [...s.slice(k), ...s.slice(0, k)];
    });
  const randomSkills = (i: number) => {
    const pool = [...dataset.skills];
    const out: string[] = [];
    while (out.length < STARTING_SKILLS) out.push(pool.splice(Math.floor(rng.pick(pool.map((_, k) => k))), 1)[0]!);
    update(i, { skills: out.sort() });
  };
  const start = () => {
    setTried(true);
    if (errors.length) return;
    store.startGame(toPlayers(), 'morning');
  };

  return (
    <main class="setup">
      <ScreenHeader title="Gather the travellers" subtitle="2 to 6 players · seat them in turn order, clockwise" onBack={() => store.go('home')} backLabel="Home">
        <button class="btn btn-primary" onClick={start} data-testid="start-game">
          Begin the tale
        </button>
      </ScreenHeader>

      <div class="setup-grid">
        {seats.map((seat, i) => {
          const taken = seats.filter((_, j) => j !== i).map((s) => s.character);
          return (
            <section class="seat-card panel" aria-label={`Seat ${i + 1}`} data-testid={`seat-${i}`}>
              <div class="seat-top">
                <span class="seat-num">{i === 0 ? 'First' : `${i + 1}`}</span>
                <input
                  class="name-input"
                  type="text"
                  value={seat.name}
                  placeholder={`Player ${i + 1} name`}
                  aria-label={`Player ${i + 1} name`}
                  maxLength={24}
                  autocomplete="off"
                  autocapitalize="words"
                  onInput={(e) => update(i, { name: (e.target as HTMLInputElement).value })}
                  data-testid={`name-${i}`}
                />
                <div class="seat-move">
                  <button class="icon-btn" aria-label={`Move ${seat.name || `player ${i + 1}`} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button class="icon-btn" aria-label={`Move ${seat.name || `player ${i + 1}`} later`} disabled={i === seats.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button class="icon-btn" aria-label={`Remove seat ${i + 1}`} disabled={seats.length <= MIN_PLAYERS} onClick={() => setSeats((s) => s.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </div>
              </div>

              <div class="char-picker" role="radiogroup" aria-label="Character">
                {CHARACTERS.map((c) => {
                  const by = taken.includes(c.id);
                  return (
                    <button
                      role="radio"
                      aria-checked={seat.character === c.id}
                      class={`char-tile char-${c.id} ${seat.character === c.id ? 'on' : ''}`}
                      disabled={by}
                      onClick={() => update(i, { character: c.id, startingSex: c.defaultSex })}
                      data-testid={`char-${i}-${c.id}`}
                    >
                      <Emblem character={c.id} size={34} />
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
              <div class="seat-row">
                <span class="field-label">{characterInfo(seat.character).epithet}</span>
                <Segmented
                  label="Plays as"
                  value={seat.startingSex}
                  options={[
                    { value: 'male', label: 'Male' },
                    { value: 'female', label: 'Female' },
                  ]}
                  onChange={(v) => update(i, { startingSex: v as Sex })}
                />
              </div>

              <div class="seat-row">
                <span class="field-label">
                  Starting skills <b class={seat.skills.length === STARTING_SKILLS ? 'ok' : ''}>{seat.skills.length}/3</b> · Talent level
                </span>
                <button class="btn btn-small" onClick={() => randomSkills(i)}>
                  Deal 3 at random
                </button>
              </div>
              <div class="skill-chips" role="group" aria-label="Starting skills">
                {dataset.skills.map((sk) => {
                  const on = seat.skills.includes(sk);
                  const full = !on && seat.skills.length >= STARTING_SKILLS;
                  return (
                    <button class={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={full} onClick={() => update(i, { skills: on ? seat.skills.filter((x) => x !== sk) : [...seat.skills, sk].sort() })}>
                      <span class="chip-tick" aria-hidden="true" />
                      {sk}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <div class="setup-side">
          {seats.length < MAX_PLAYERS && (
            <button class="btn btn-add" onClick={() => setSeats((s) => [...s, newSeat(s.map((x) => x.character))])} data-testid="add-seat">
              + Add a traveller
            </button>
          )}
          <button class="btn" onClick={randomFirst} disabled={seats.length < 2}>
            Choose who goes first at random
          </button>
          <p class="hint">Everyone starts with 0 Destiny and 0 Story, three different skills at Talent level, and the time of day at morning.</p>
          {tried && errors.length > 0 && (
            <ul class="errors" role="alert">
              {errors.map((e) => (
                <li>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
