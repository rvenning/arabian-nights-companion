import { useState } from 'preact/hooks';
import { useApp } from '../../app/hooks';
import { describeEvent, playerName } from '../../app/format';
import { store } from '../../app/store';
import { findEvent } from '../../engine/game';
import { Emblem } from '../components/Art';
import { ScreenHeader, Toggle, useConfirm } from '../components/Controls';

const time = (at: number) => (at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

export function History() {
  const app = useApp();
  const g = app.game;
  const [filter, setFilter] = useState<string | null>(null);
  // Paragraph numbers next to a subject and reaction teach the Reaction Matrix: hidden until asked for.
  const [reveal, setReveal] = useState(false);
  const [dialog, ask] = useConfirm();
  const lines = [...g.log].reverse().filter((l) => !filter || l.playerId === filter);

  const toggle = async (eventId: string, voided: boolean) => {
    const e = findEvent(app.events, eventId);
    if (!e) return;
    const d = describeEvent(e, g, false);
    if (!(await ask({ title: voided ? 'Restore this entry?' : 'Void this entry?', body: `${d.who ? `${d.who}: ` : ''}${d.text}. Everything after it is recalculated.`, confirm: voided ? 'Restore' : 'Void' }))) return;
    const err = store.toggleVoid(eventId);
    store.toast(err ? `Cannot change that: ${err}` : voided ? 'Restored' : 'Voided');
  };
  const undo = async () => {
    const last = app.events[app.events.length - 1];
    if (!last || last.type === 'gameStarted') return;
    const d = describeEvent(last, g, false);
    if (!(await ask({ title: 'Undo the last action?', body: `${d.who ? `${d.who}: ` : ''}${d.text}`, confirm: 'Undo' }))) return;
    store.undo();
  };

  return (
    <main class="history">
      <ScreenHeader title="The tale so far" subtitle="Newest first · void an entry to strike it out; everything after is recalculated" onBack={() => store.go(app.events.length ? 'table' : 'home')} backLabel="Table">
        <button class="btn" onClick={undo} disabled={app.events.length <= 1} data-testid="history-undo">
          Undo last
        </button>
      </ScreenHeader>
      <div class="filter-row" role="group" aria-label="Show entries for">
        <button class={`chip ${filter === null ? 'on' : ''}`} aria-pressed={filter === null} onClick={() => setFilter(null)}>
          Everyone
        </button>
        {g.order.map((id) => (
          <button class={`chip ${filter === id ? 'on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)} data-testid={`filter-${id}`}>
            <Emblem character={g.players[id]!.character} size={22} />
            {playerName(g, id)}
          </button>
        ))}
        <Toggle on={reveal} onChange={setReveal} testid="show-paragraphs">
          Show paragraph numbers (Reader)
        </Toggle>
      </div>
      <ol class="history-list" data-testid="history-list">
        {lines.length === 0 && <li class="hint">Nothing yet.</li>}
        {lines.map((l) => {
          if (l.type === 'autoSkipped')
            return (
              <li class="hist auto">
                <span class="hist-round">R{l.round}</span>
                <span class="hist-text">
                  <span>
                    <b>{playerName(g, l.playerId)}</b> lost a turn (skipped automatically)
                  </span>
                </span>
              </li>
            );
          const e = findEvent(app.events, l.eventId);
          if (!e) return null;
          const d = describeEvent(e, g, reveal);
          return (
            <li class={`hist hist-${e.type} ${l.voided ? 'voided' : ''} ${l.invalid ? 'invalid' : ''}`} data-testid="hist-entry">
              <span class="hist-round">
                R{l.round}
                <small>{time(l.at)}</small>
              </span>
              <span class="hist-text">
                <span>
                  {d.who && <b>{d.who} · </b>}
                  {d.text}
                </span>
                {d.detail && <small>{d.detail}</small>}
                {l.invalid && (
                  <small class="hist-invalid" role="status">
                    Has no effect: {l.invalid}. Restore the entry it depended on, or void this one.
                  </small>
                )}
              </span>
              {d.paragraph !== undefined && <span class="hist-para">{d.paragraph}</span>}
              {e.type !== 'gameStarted' && (
                <button class="btn btn-small btn-ghost" onClick={() => toggle(e.id, l.voided)} data-testid="void">
                  {l.voided ? 'Restore' : 'Void'}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {dialog}
    </main>
  );
}
