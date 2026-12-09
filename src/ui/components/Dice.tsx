// The d6 and the Destiny Die: each can be rolled on screen (3D tumble) or entered from the
// physical die on the table. Digital rolls use the injected, unbiased RNG.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useReducedMotion } from '../../app/hooks';
import { playRoll } from '../../app/sound';
import { makeRng } from '../../engine/rng';
import type { DestinyFace, DiceMode } from '../../engine/types';
import { Segmented } from './Controls';

const rng = makeRng();
/** Test hook: Playwright may script the dice by setting window.__TOTAN_DICE__ = [values]. */
function scripted(): number | undefined {
  const w = globalThis as unknown as { __TOTAN_DICE__?: number[] };
  return w.__TOTAN_DICE__?.length ? w.__TOTAN_DICE__.shift() : undefined;
}
export function rollD6(): number {
  return scripted() ?? rng.d6();
}
export function rollDestiny(): DestinyFace {
  const s = scripted();
  return s !== undefined ? (s as DestinyFace) : rng.destiny();
}

// Cube orientation that brings face n (1..6) to the front.
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, -180] };
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// The Destiny Die has two of each face. Cube face n shows DESTINY_FACES[n].
const DESTINY_FACES: Record<number, DestinyFace> = { 1: 1, 2: 0, 3: -1, 4: 1, 5: 0, 6: -1 };
const destinyCubeFace = (f: DestinyFace) => (f === 1 ? 1 : f === 0 ? 2 : 3);

function FaceContent({ kind, n }: { kind: 'd6' | 'destiny'; n: number }) {
  if (kind === 'd6')
    return (
      <div class="pips">
        {Array.from({ length: 9 }, (_, i) => (
          <span class={PIPS[n]!.includes(i) ? 'pip on' : 'pip'} />
        ))}
      </div>
    );
  const f = DESTINY_FACES[n]!;
  return <div class={`dface dface-${f === 1 ? 'plus' : f === -1 ? 'minus' : 'blank'}`}>{f === 1 ? <PlusGlyph /> : f === -1 ? <MinusGlyph /> : null}</div>;
}
const PlusGlyph = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 3 V17 M3 10 H17" />
  </svg>
);
const MinusGlyph = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M3 10 H17" />
  </svg>
);

export function Cube({ kind, face, spins, rolling, size = 96 }: { kind: 'd6' | 'destiny'; face: number | null; spins: number; rolling: boolean; size?: number }) {
  const [x, y] = face ? SHOW[face]! : [-25, 35];
  const style = { '--size': `${size}px`, transform: `rotateX(${x + spins * 360}deg) rotateY(${y + spins * 720}deg)` } as Record<string, string>;
  return (
    <div class={`cube-wrap ${rolling ? 'rolling' : ''}`} style={{ '--size': `${size}px` } as Record<string, string>} aria-hidden="true">
      <div class={`cube cube-${kind}`} style={style}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div class={`cube-face f${n}`}>
            <FaceContent kind={kind} n={n} />
          </div>
        ))}
      </div>
      <div class="cube-shadow" />
    </div>
  );
}

const ROLL_MS = 950;

function useRoller<T>(roll: () => T, onResult: (v: T) => void) {
  const reduced = useReducedMotion();
  const [rolling, setRolling] = useState(false);
  const [spins, setSpins] = useState(0);
  const [shown, setShown] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (rolling) return;
    const v = roll();
    setShown(v);
    if (reduced) {
      onResult(v);
      return;
    }
    playRoll(ROLL_MS);
    setRolling(true);
    setSpins((s) => s + 2);
    timer.current = setTimeout(() => {
      setRolling(false);
      onResult(v);
    }, ROLL_MS + 250);
  };
  return { rolling, spins, shown, start };
}

/** A six-sided die: roll on screen, or tap the face showing on the table's die. */
export function D6Input({
  label,
  value,
  mode,
  onMode,
  onValue,
  disabled,
}: {
  label: string;
  value: number | undefined;
  mode: DiceMode;
  onMode: (m: DiceMode) => void;
  onValue: (v: number, mode: DiceMode) => void;
  disabled?: string;
}) {
  const r = useRoller(rollD6, (v) => onValue(v, 'digital'));
  const face = r.rolling ? r.shown : (value ?? r.shown);
  return (
    <section class="dice-input" aria-label={label}>
      <div class="dice-head">
        <h3>{label}</h3>
        <Segmented
          label={`${label}: how to roll`}
          value={mode}
          options={[
            { value: 'digital', label: 'Roll here' },
            { value: 'physical', label: 'Table die' },
          ]}
          onChange={(m) => onMode(m as DiceMode)}
        />
      </div>
      {disabled && <p class="hint">{disabled}</p>}
      {mode === 'digital' ? (
        <div class="dice-stage">
          <Cube kind="d6" face={face ?? null} spins={r.spins} rolling={r.rolling} />
          <button class="btn btn-primary btn-roll" disabled={!!disabled || r.rolling} onClick={r.start} data-testid="roll-d6">
            {r.rolling ? 'Rolling…' : value ? 'Roll again' : 'Roll the die'}
          </button>
          <p class="sr-live" aria-live="polite">
            {!r.rolling && value ? `Rolled ${value}` : ''}
          </p>
        </div>
      ) : (
        <div class="face-pad" role="group" aria-label={`${label}: the face showing`}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button class={`face-btn ${value === n ? 'selected' : ''}`} aria-pressed={value === n} disabled={!!disabled} onClick={() => onValue(n, 'physical')} data-testid={`face-${n}`}>
              <span class="pips small">
                {Array.from({ length: 9 }, (_, i) => (
                  <span class={PIPS[n]!.includes(i) ? 'pip on' : 'pip'} />
                ))}
              </span>
              <span class="face-num">{n}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const DESTINY_LABEL: Record<DestinyFace, string> = { [-1]: 'Minus (−1)', 0: 'Blank (±0)', 1: 'Plus (+1)' };

export function DestinyInput({
  label = 'Destiny Die',
  value,
  mode,
  onMode,
  onValue,
}: {
  label?: string;
  value: DestinyFace | undefined;
  mode: DiceMode;
  onMode: (m: DiceMode) => void;
  onValue: (v: DestinyFace, mode: DiceMode) => void;
}) {
  const r = useRoller(rollDestiny, (v) => onValue(v, 'digital'));
  const shown = r.rolling ? r.shown : (value ?? r.shown);
  return (
    <section class="dice-input" aria-label={label}>
      <div class="dice-head">
        <h3>{label}</h3>
        <Segmented
          label={`${label}: how to roll`}
          value={mode}
          options={[
            { value: 'digital', label: 'Roll here' },
            { value: 'physical', label: 'Table die' },
          ]}
          onChange={(m) => onMode(m as DiceMode)}
        />
      </div>
      {mode === 'digital' ? (
        <div class="dice-stage">
          <Cube kind="destiny" face={shown === null || shown === undefined ? null : destinyCubeFace(shown)} spins={r.spins} rolling={r.rolling} />
          <button class="btn btn-primary btn-roll" disabled={r.rolling} onClick={r.start} data-testid="roll-destiny">
            {r.rolling ? 'Rolling…' : 'Roll the Destiny Die'}
          </button>
        </div>
      ) : (
        <div class="face-pad destiny" role="group" aria-label={`${label}: the face showing`}>
          {([-1, 0, 1] as DestinyFace[]).map((f) => (
            <button class={`face-btn ${value === f ? 'selected' : ''}`} aria-pressed={value === f} onClick={() => onValue(f, 'physical')} data-testid={`destiny-${f === -1 ? 'minus' : f === 1 ? 'plus' : 'blank'}`}>
              <span class={`dface small dface-${f === 1 ? 'plus' : f === -1 ? 'minus' : 'blank'}`}>{f === 1 ? <PlusGlyph /> : f === -1 ? <MinusGlyph /> : null}</span>
              <span class="face-num">{DESTINY_LABEL[f]}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
