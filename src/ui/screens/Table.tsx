import { useApp } from '../../app/hooks';
import { CONDITION_INFO, TIME_LABEL, TIME_ORDER, describeEvent, playerName } from '../../app/format';
import { store } from '../../app/store';
import { characterInfo } from '../../engine/data';
import { useState } from 'preact/hooks';
import { currentPlayerId, readers, victoryBlockers } from '../../engine/game';
import type { TimeOfDay } from '../../engine/types';
import { Divider, Emblem, Star } from '../components/Art';
import { Segmented, useConfirm } from '../components/Controls';

export function Table() {
  const app = useApp();
  const g = app.game;
  const [dialog, ask] = useConfirm();
  const [revealRecent, setRevealRecent] = useState(false);
  const cur = currentPlayerId(g);
  const p = cur ? g.players[cur] : undefined;
  if (!cur || !p) return null;
  const roles = readers(g);
  const masters = Object.entries(p.skills).filter(([, l]) => l === 'master').map(([s]) => s);
  const talents = Object.entries(p.skills).filter(([, l]) => l === 'talent').map(([s]) => s);
  const statuses = CONDITION_INFO.filter((c) => p.conditions[c.key]);
  const lastEvent = app.events[app.events.length - 1];
  const recent = app.events
    .filter((e) => e.type === 'encounterRecorded' && !g.voided.has(e.id))
    .slice(-4)
    .reverse()
    .map((e) => (e.type === 'encounterRecorded' ? { id: e.id, r: e.record } : null))
    .filter((x) => x !== null);

  const undo = async () => {
    if (!lastEvent || lastEvent.type === 'gameStarted') return;
    const d = describeEvent(lastEvent, g, false);
    if (!(await ask({ title: 'Undo the last action?', body: `${d.who ? `${d.who}: ` : ''}${d.text}${d.paragraph ? ` (paragraph ${d.paragraph})` : ''}`, confirm: 'Undo' }))) return;
    store.undo();
    store.toast('Undone');
  };
  const skip = async () => {
    if (!(await ask({ title: `Skip ${p.name}'s turn?`, body: 'Use this for a missed turn. The next traveller takes over.', confirm: 'Skip turn' }))) return;
    store.push({ type: 'turnSkipped', playerId: cur });
  };
  const blockers = victoryBlockers(p);
  const declare = async () => {
    if (
      !(await ask({
        title: `${p.name} declares victory?`,
        body: (
          <>
            <p>Check at the table first (rulebook, Game End):</p>
            <ul class="checklist">
              <li>{p.name} is in Baghdad and survived this turn's encounter there.</li>
              <li>{p.name} has the Destiny and Story Points of the secret goal.</li>
              <li>No status card forbids winning (for example On Pilgrimage or Under Geas, which the companion does not track).</li>
            </ul>
            <p>Every other traveller then has one last turn.</p>
          </>
        ),
        confirm: 'Declare victory',
      }))
    )
      return;
    const err = store.push({ type: 'victoryDeclared', playerId: cur });
    if (err) store.toast(`Cannot declare victory: ${err}`);
  };

  return (
    <main class="table">
      <header class="table-header">
        <div class="table-round">
          <Star size={22} />
          <span>Round {g.round}</span>
        </div>
        <Segmented<TimeOfDay>
          label="Time of day"
          class="time-seg"
          value={g.timeOfDay}
          options={TIME_ORDER.map((t) => ({ value: t, label: TIME_LABEL[t], testid: `time-${t}` }))}
          onChange={(v) => v !== g.timeOfDay && store.push({ type: 'timeOfDaySet', value: v })}
        />
        <nav class="table-nav">
          <button class="btn btn-ghost" onClick={undo} disabled={!lastEvent || lastEvent.type === 'gameStarted'} data-testid="undo">
            Undo
          </button>
          <button class="btn btn-ghost" onClick={() => store.go('history')} data-testid="open-history">
            History
          </button>
          <button class="btn btn-ghost" onClick={() => store.go('reference')} data-testid="open-reference">
            Reference
          </button>
          <button class="btn btn-ghost" onClick={() => store.go('settings')} aria-label="Settings" data-testid="open-settings">
            ⚙
          </button>
        </nav>
      </header>

      {g.gameOver ? (
        <div class="banner banner-gold" role="status">
          The tale is told. {playerName(g, g.finalRound?.declaredBy)} declared victory and every traveller has had a last turn.
          <button class="btn btn-small" onClick={() => store.go('home')}>
            Home
          </button>
        </div>
      ) : g.finalRound ? (
        <div class="banner banner-gold" role="status">
          Final round: {playerName(g, g.finalRound.declaredBy)} declared victory. Still to play: {g.finalRound.remaining.map((id) => playerName(g, id)).join(', ')}.
        </div>
      ) : null}

      <div class="table-body">
        <aside class="party" aria-label="Travellers in turn order">
          {g.order.map((id) => {
            const q = g.players[id]!;
            const role = id === cur ? 'Turn' : id === roles.reader && id === roles.matrixReader ? 'Reader & Matrix' : id === roles.reader ? 'Reader' : id === roles.matrixReader ? 'Matrix Reader' : '';
            return (
              <button class={`party-card char-${q.character} ${id === cur ? 'current' : ''}`} onClick={() => store.openPlayer(id, false)} data-testid={`party-${id}`} aria-label={`${q.name}, ${characterInfo(q.character).name}, ${q.destiny} Destiny. Open player.`}>
                <Emblem character={q.character} size={40} />
                <span class="party-text">
                  <span class="party-name">{q.name}</span>
                  <span class="party-meta">
                    {characterInfo(q.character).name} · {q.destiny} Destiny
                    {q.skipNextTurn ? ' · loses next turn' : ''}
                  </span>
                </span>
                {role && <span class={`role-tag ${id === cur ? 'role-turn' : ''}`}>{role}</span>}
              </button>
            );
          })}
          {recent.length > 0 && (
            <section class="recent panel" aria-label="Recent paragraphs">
              <div class="recent-head">
                <h3>Recent paragraphs</h3>
                <button class="btn btn-small btn-ghost" aria-pressed={revealRecent} onClick={() => setRevealRecent(!revealRecent)} data-testid="reveal-recent">
                  {revealRecent ? 'Hide numbers' : 'Show numbers'}
                </button>
              </div>
              <ol>
                {recent.map(({ id, r }) => (
                  <li key={id}>
                    <span class="recent-para" aria-label={revealRecent ? `Paragraph ${r.final}` : 'Paragraph hidden'}>
                      {revealRecent ? r.final : '•••'}
                    </span>
                    <span class="recent-text">
                      <b>{playerName(g, r.playerId)}</b>
                      <small>{r.subject ? `${r.subject.label}${r.reaction ? ` · ${r.reaction}` : ''}` : r.sourceLabel}</small>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </aside>

        <section class={`turn panel char-${p.character}`} aria-label="Current turn">
          <div class="turn-who">
            <Emblem character={p.character} size={76} />
            <div>
              <p class="turn-kicker">{g.encountersThisTurn ? `Encounter ${g.encountersThisTurn} done this turn` : 'It is the turn of'}</p>
              <h2 class="turn-name" data-testid="current-player">
                {p.name}
              </h2>
              <p class="turn-char">
                {characterInfo(p.character).name} · {characterInfo(p.character).epithet}
              </p>
            </div>
            <div class="turn-dp" aria-label={`${p.destiny} Destiny Points`}>
              <span class="dp-num">{p.destiny}</span>
              <span class="dp-label">Destiny</span>
            </div>
          </div>

          <div class="turn-roles">
            <div>
              <span class="field-label">Reader · on the left</span>
              <b data-testid="reader">{playerName(g, roles.reader)}</b>
            </div>
            <div>
              <span class="field-label">Matrix Reader · on the right</span>
              <b data-testid="matrix-reader">{playerName(g, roles.matrixReader)}</b>
            </div>
          </div>

          <div class="turn-skills">
            {masters.map((s) => (
              <span class="skill-tag master">{s} · Master</span>
            ))}
            {talents.map((s) => (
              <span class="skill-tag">{s}</span>
            ))}
            {statuses.map((c) => (
              <span class="status-tag" title={c.effect}>
                {c.label}
              </span>
            ))}
          </div>

          <Divider />

          <div class="turn-actions">
            <button class="btn btn-primary btn-hero" onClick={() => store.beginEncounter()} disabled={g.gameOver} data-testid="begin-encounter">
              {g.encountersThisTurn ? 'Another encounter' : 'Begin the encounter'}
            </button>
            <button class="btn btn-large" onClick={() => store.openPlayer(cur, true)} disabled={g.gameOver} data-testid="end-turn">
              End turn…
            </button>
          </div>
          <div class="turn-more">
            <button class="btn" onClick={() => store.go('city')} disabled={g.gameOver} data-testid="play-city">
              Play a city card
            </button>
            <button class="btn" onClick={skip} disabled={g.gameOver} data-testid="skip-turn">
              Skip turn
            </button>
            <button class="btn" onClick={declare} disabled={!!g.finalRound || blockers.length > 0} aria-describedby={blockers.length ? 'victory-why' : undefined} data-testid="declare-victory">
              Declare victory
            </button>
          </div>
          {!g.finalRound && blockers.length > 0 && (
            <p class="hint" id="victory-why" data-testid="victory-why">
              {p.name} cannot declare victory: {blockers.join('; ')}.
            </p>
          )}
        </section>
      </div>
      {dialog}
    </main>
  );
}
