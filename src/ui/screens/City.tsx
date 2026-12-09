// Playing a city card from hand: roll a die and read the card's result.
import { useState } from 'preact/hooks';
import { useApp } from '../../app/hooks';
import { explainCityResult } from '../../app/format';
import { store } from '../../app/store';
import { dataset } from '../../engine/data';
import { currentPlayerId } from '../../engine/game';
import type { EncounterSource } from '../../engine/encounter';
import type { DiceMode, EncounterRef } from '../../engine/types';
import { D6Input } from '../components/Dice';
import { ScreenHeader } from '../components/Controls';

const toSource = (e: EncounterRef): EncounterSource => (e.kind === 'chart' ? { kind: 'chart', chart: e.chart, noun: e.noun } : { kind: 'matrix', matrix: e.matrix, adjective: e.adjective, noun: e.noun });

export function City() {
  const app = useApp();
  const cur = currentPlayerId(app.game)!;
  const p = app.game.players[cur]!;
  const [card, setCard] = useState<string | null>(null);
  const [die, setDie] = useState<number | undefined>();
  const [mode, setMode] = useState<DiceMode>(app.settings.diceMode);
  const c = dataset.cards.city.find((x) => x.name === card);
  const result = c && die ? c.results[die - 1] : undefined;

  const roll = (v: number, m: DiceMode) => {
    setDie(v);
    const r = c!.results[v - 1]!;
    store.push({ type: 'cityCardPlayed', playerId: cur, card: c!.name, die: v, mode: m, result: r.text });
  };

  return (
    <main class="city">
      <ScreenHeader title="Play a city card" subtitle={`${p.name}, in the city named on the card`} onBack={() => store.go('table')} backLabel="Table" />
      <div class="two-col">
        <section class="panel">
          <h2>Which city card?</h2>
          <div class="tile-grid">
            {dataset.cards.city.map((x) => (
              <button
                class={`tile ${card === x.name ? 'on' : ''}`}
                aria-pressed={card === x.name}
                disabled={!!die}
                onClick={() => {
                  setCard(x.name);
                  setDie(undefined);
                }}
                data-testid={`city-${x.name}`}
              >
                <span class="tile-name">{x.name}</span>
              </button>
            ))}
          </div>
        </section>
        <section class="panel">
          {!c ? (
            <p class="hint">Choose the card first.</p>
          ) : !result ? (
            <D6Input label={`${c.name}: city die`} value={die} mode={mode} onMode={setMode} onValue={roll} />
          ) : (
            <div class="city-result" data-testid="city-result">
              <p class="subject-kicker">
                {c.name} · rolled {die}
              </p>
              <h2>{explainCityResult(result.text, dataset.skills)}</h2>
              <p class="hint">On the card: {result.text}</p>
              <div class="choice-row">
                {result.encounter && (
                  <button class="btn btn-primary btn-large" onClick={() => store.beginEncounter({ source: toSource(result.encounter!), destinyPoints: p.destiny })} data-testid="city-encounter">
                    Have this encounter
                  </button>
                )}
                <button class="btn btn-large" onClick={() => store.go('table')}>
                  Back to the table
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
