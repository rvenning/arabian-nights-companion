// End of turn and player edits: skills (None / Talent / Master), Destiny Points, statuses that
// the companion needs to know about, and a lost next turn. Changes are staged and saved together.
import { useState } from 'preact/hooks';
import { useApp } from '../../app/hooks';
import { CONDITION_INFO } from '../../app/format';
import { store } from '../../app/store';
import { CHARACTERS, characterInfo, dataset } from '../../engine/data';
import { currentPlayerId } from '../../engine/game';
import type { CharacterId, Conditions, Player, Sex, SkillLevel } from '../../engine/types';
import { Emblem } from '../components/Art';
import { ScreenHeader, Segmented, Stepper, Toggle, useConfirm } from '../components/Controls';

type Level = SkillLevel | 'none';

export function PlayerPanel() {
  const app = useApp();
  const ps = app.playerScreen;
  const p = ps ? app.game.players[ps.playerId] : undefined;
  if (!ps || !p) return null;
  return <PlayerForm key={p.id + String(ps.endTurn)} player={p} endTurn={ps.endTurn} />;
}

function PlayerForm({ player, endTurn }: { player: Player; endTurn: boolean }) {
  const app = useApp();
  const g = app.game;
  const [dialog, ask] = useConfirm();
  const [destiny, setDestiny] = useState(player.destiny);
  const [skills, setSkills] = useState<Record<string, SkillLevel>>({ ...player.skills });
  const [conditions, setConditions] = useState<Conditions>({ ...player.conditions });
  const [skipNext, setSkipNext] = useState(player.skipNextTurn);
  const [name, setName] = useState(player.name);
  const [character, setCharacter] = useState<CharacterId>(player.character);
  const [sex, setSex] = useState<Sex>(player.startingSex);
  const isCurrent = currentPlayerId(g) === player.id;
  const others = g.order.filter((id) => id !== player.id).map((id) => g.players[id]!.character);

  const changes = () => {
    const out: Parameters<typeof store.push> = [];
    if (destiny !== player.destiny) out.push({ type: 'destinySet', playerId: player.id, from: player.destiny, to: destiny });
    for (const sk of dataset.skills) {
      const from = player.skills[sk] ?? null;
      const to = skills[sk] ?? null;
      if (from !== to) out.push({ type: 'skillSet', playerId: player.id, skill: sk, from, to });
    }
    if (CONDITION_INFO.some((c) => conditions[c.key] !== player.conditions[c.key])) out.push({ type: 'conditionsSet', playerId: player.id, conditions });
    if (skipNext !== player.skipNextTurn) out.push({ type: 'skipNextTurnSet', playerId: player.id, value: skipNext });
    const edit: { name?: string; character?: CharacterId; startingSex?: Sex } = {};
    if (name.trim() && name.trim() !== player.name) edit.name = name.trim();
    if (character !== player.character) edit.character = character;
    if (sex !== player.startingSex) edit.startingSex = sex;
    if (Object.keys(edit).length) out.push({ type: 'playerEdited', playerId: player.id, ...edit });
    return out;
  };
  const pending = changes();

  const save = (finish: boolean) => {
    const events = [...pending];
    if (finish) events.push({ type: 'turnEnded', playerId: player.id });
    if (events.length) {
      const err = store.push(...events);
      if (err) {
        store.toast(`Not saved: ${err}`);
        return;
      }
    }
    store.go('table');
    if (finish) store.toast(`${player.name}'s turn is over`);
    else if (events.length) store.toast('Saved');
  };
  const leave = async () => {
    if (pending.length && !(await ask({ title: 'Discard these changes?', body: `${pending.length} change${pending.length > 1 ? 's' : ''} not saved.`, confirm: 'Discard', danger: true }))) return;
    store.go('table');
  };
  const makeCurrent = () => {
    const err = store.push({ type: 'currentPlayerSet', playerId: player.id });
    if (err) {
      store.toast(`Cannot move the turn: ${err}`);
      return;
    }
    store.go('table');
  };
  const setLevel = (sk: string, l: Level) =>
    setSkills((s) => {
      const n = { ...s };
      if (l === 'none') delete n[sk];
      else n[sk] = l;
      return n;
    });

  const masters = Object.values(skills).filter((l) => l === 'master').length;
  const talents = Object.values(skills).filter((l) => l === 'talent').length;

  return (
    <main class="player-screen">
      <ScreenHeader title={endTurn ? `End of ${player.name}'s turn` : player.name} subtitle={`${characterInfo(player.character).name} · ${talents} Talent, ${masters} Master`} onBack={leave} backLabel="Table">
        {endTurn ? (
          <button class="btn btn-primary" onClick={() => save(true)} data-testid="finish-turn">
            Finish turn
          </button>
        ) : (
          <button class="btn btn-primary" onClick={() => save(false)} disabled={!pending.length} data-testid="save-player">
            Save
          </button>
        )}
      </ScreenHeader>

      <div class="player-grid">
        <section class="panel">
          <h2>Destiny Points</h2>
          <p class="hint">Story points, Wealth, treasures and quests stay on the table.</p>
          <div class="dp-row">
            <Stepper label="Destiny Points" value={destiny} min={0} max={99} onChange={setDestiny} testid="dp-stepper" />
            <span class="dp-bonus">adds +{destiny >= 5 ? 2 : destiny >= 3 ? 1 : 0} to encounter rolls</span>
          </div>

          <h2>Statuses that change encounters</h2>
          <div class="cond-list">
            {CONDITION_INFO.map((c) => (
              <Toggle on={conditions[c.key]} onChange={(v) => setConditions((x) => ({ ...x, [c.key]: v }))} testid={`pcond-${c.key}`}>
                <span class="cond-text">
                  <b>{c.label}</b>
                  <small>{c.effect}</small>
                </span>
              </Toggle>
            ))}
          </div>
          <Toggle on={skipNext} onChange={setSkipNext} testid="skip-next">
            <span class="cond-text">
              <b>Loses the next turn</b>
              <small>Skipped automatically when the turn comes round</small>
            </span>
          </Toggle>
        </section>

        <section class="panel">
          <h2>Skills</h2>
          <div class="skill-grid" role="table" aria-label="Skills">
            {dataset.skills.map((sk) => {
              const level: Level = skills[sk] ?? 'none';
              return (
                <div class={`skill-row level-${level}`} role="row">
                  <span class="skill-name" role="rowheader">
                    {sk}
                  </span>
                  <Segmented<Level>
                    label={sk}
                    value={level}
                    options={[
                      { value: 'none', label: '—', testid: `skill-${sk}-none` },
                      { value: 'talent', label: 'Talent', testid: `skill-${sk}-talent` },
                      { value: 'master', label: 'Master', testid: `skill-${sk}-master` },
                    ]}
                    onChange={(l) => setLevel(sk, l)}
                  />
                </div>
              );
            })}
          </div>
        </section>

        <section class="panel">
          <h2>Traveller</h2>
          <label class="field">
            <span class="field-label">Name</span>
            <input class="name-input" value={name} maxLength={24} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <div class="char-picker compact" role="radiogroup" aria-label="Character">
            {CHARACTERS.map((c) => (
              <button role="radio" aria-checked={character === c.id} class={`char-tile char-${c.id} ${character === c.id ? 'on' : ''}`} disabled={others.includes(c.id)} onClick={() => setCharacter(c.id)}>
                <Emblem character={c.id} size={30} />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
          <div class="field">
            <span class="field-label">Started as</span>
            <Segmented<Sex>
              label="Started as"
              value={sex}
              options={[
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
              ]}
              onChange={setSex}
            />
          </div>
          {endTurn ? (
            <button class="btn btn-block" onClick={() => save(false)} disabled={!pending.length}>
              Save without ending the turn
            </button>
          ) : (
            !isCurrent &&
            !app.game.gameOver &&
            (!app.game.finalRound || app.game.finalRound.remaining.includes(player.id)) && (
              <button class="btn btn-block" onClick={makeCurrent} data-testid="make-current">
                Make it {player.name}'s turn
              </button>
            )
          )}
          {pending.length > 0 && <p class="hint">{pending.length} unsaved change{pending.length > 1 ? 's' : ''}.</p>}
        </section>
      </div>
      {dialog}
    </main>
  );
}
