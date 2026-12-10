// The encounter wizard. Each step reads the draft and writes one input; the engine decides
// what comes next. Paragraph numbers appear only to the Reader (Master check) and at the end.
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../../app/hooks';
import { CONDITION_INFO, TIME_LABEL, TIME_ORDER, faceSymbol, faceText, playerName } from '../../app/format';
import { playReveal } from '../../app/sound';
import { store } from '../../app/store';
import { CHART_GAPS, characterInfo, chartIds, dataset, getMatrix, isChartId, nounsForMatrix } from '../../engine/data';
import { currentSex } from '../../engine/encounter';
import type { EncounterSource, Route } from '../../engine/encounter';
import { readers } from '../../engine/game';
import { buildRecord } from '../../engine/record';
import { DRAFT_ORDER, enterRespectedReroll, evaluate, rejectWithDetermined, removeRespectedReroll, rerollWithRespected } from '../../engine/wizard';
import type { EncounterDraft, Evaluation } from '../../engine/wizard';
import type { Conditions, DiceMode, MatrixId, Player, Terrain, TimeOfDay } from '../../engine/types';
import { Arch, Divider, Emblem, SourceIcon } from '../components/Art';
import { D6Input, DestinyInput } from '../components/Dice';
import { Keypad, ScreenHeader, Segmented, Toggle, useConfirm } from '../components/Controls';

type Draft = EncounterDraft;

function safeEvaluate(d: Draft, p: Player): Evaluation | null {
  try {
    return evaluate(d, p);
  } catch {
    return null;
  }
}

/** Remove inputs from the end until the wizard steps back. */
export function stepBack(draft: Draft, player: Player): Draft {
  const before = safeEvaluate(draft, player)?.step;
  const d: Draft = { ...draft };
  for (let i = DRAFT_ORDER.length - 1; i >= 0; i--) {
    const k = DRAFT_ORDER[i]!;
    if (d[k] === undefined) continue;
    delete d[k];
    const after = safeEvaluate(d, player)?.step;
    if (after !== before) return d;
  }
  return {};
}

const STEPS: { key: string; label: string; matches: Evaluation['step'][] }[] = [
  { key: 'source', label: 'Encounter', matches: ['source'] },
  { key: 'roll', label: 'Roll', matches: ['chartRoll', 'tableRoll', 'pursuitEscaped'] },
  { key: 'reaction', label: 'Reaction', matches: ['reaction'] },
  { key: 'destiny', label: 'Destiny', matches: ['readerCheck', 'masterChoice', 'destiny', 'respectedReroll'] },
  { key: 'result', label: 'Paragraph', matches: ['result'] },
];

export function Encounter() {
  const app = useApp();
  const enc = app.encounter;
  const [dialog, ask] = useConfirm();
  if (!enc) return null;
  const g = app.game;
  const player = g.players[enc.playerId]!;
  const draft = enc.draft;
  let ev: Evaluation | null = null;
  let crash: string | null = null;
  try {
    ev = evaluate(draft, player);
  } catch (e) {
    crash = (e as Error).message;
  }
  const stepIndex = ev ? STEPS.findIndex((s) => s.matches.includes(ev!.step)) : 0;

  const cancel = async () => {
    if (draft.source && ev?.step !== 'result' && !(await ask({ title: 'Abandon this encounter?', body: 'Nothing will be recorded.', confirm: 'Abandon', danger: true }))) return;
    if (ev?.step === 'result' && !(await ask({ title: 'Leave without recording?', body: 'The paragraph will not be added to the history.', confirm: 'Leave', danger: true }))) return;
    store.cancelEncounter();
  };
  const back = () => (draft.source ? store.replaceDraft(stepBack(draft, player)) : store.cancelEncounter());

  return (
    <main class="encounter">
      <ScreenHeader
        title={
          <span class="enc-title">
            <Emblem character={player.character} size={30} /> {player.name}'s encounter
          </span>
        }
        subtitle={`${characterInfo(player.character).name} · ${player.destiny} Destiny · ${TIME_LABEL[g.timeOfDay]}`}
        onBack={back}
        backLabel={draft.source ? 'Back' : 'Table'}
      >
        <button class="btn btn-ghost" onClick={cancel} data-testid="cancel-encounter">
          Close
        </button>
      </ScreenHeader>
      <ol class="progress" aria-label="Encounter steps">
        {STEPS.map((s, i) => (
          <li class={i < stepIndex ? 'done' : i === stepIndex ? 'now' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
            <span class="progress-dot" />
            {s.label}
          </li>
        ))}
      </ol>
      <div class="enc-body">
        {crash || !ev ? (
          <div class="panel">
            <p class="errors">Something in this encounter does not fit together: {crash}</p>
            <button class="btn" onClick={() => store.replaceDraft({})}>
              Start the encounter again
            </button>
          </div>
        ) : (
          <StepView ev={ev} draft={draft} player={player} />
        )}
      </div>
      {dialog}
    </main>
  );
}

function StepView({ ev, draft, player }: { ev: Evaluation; draft: Draft; player: Player }) {
  if (ev.error && ev.step === 'source')
    return (
      <>
        <p class="errors" role="alert">
          {ev.error}
        </p>
        <SourceStep player={player} />
      </>
    );
  switch (ev.step) {
    case 'source':
      return <SourceStep player={player} />;
    case 'tableRoll':
      return <TableRollStep ev={ev} draft={draft} player={player} />;
    case 'pursuitEscaped':
      return <PursuitEscaped draft={draft} player={player} />;
    case 'chartRoll':
      return <ChartRollStep ev={ev} draft={draft} player={player} />;
    case 'reaction':
      return <ReactionStep ev={ev} draft={draft} player={player} />;
    case 'readerCheck':
      return <ReaderCheck ev={ev} player={player} />;
    case 'masterChoice':
      return <MasterChoice ev={ev} player={player} />;
    case 'destiny':
      return <DestinyStep ev={ev} draft={draft} />;
    case 'respectedReroll':
      return <RespectedRerollStep ev={ev} draft={draft} />;
    case 'result':
      return <ResultStep ev={ev} draft={draft} player={player} />;
  }
}

// ------------------------------------------------------------------ 1. the source
type SourceTab = 'card' | 'terrain' | 'city' | 'chart' | 'matrix' | 'paragraph' | 'place' | 'status';
const TABS: { key: SourceTab; label: string; icon: string }[] = [
  { key: 'card', label: 'Character card', icon: 'character' },
  { key: 'terrain', label: 'Terrain card', icon: 'terrain' },
  { key: 'city', label: 'City card', icon: 'city' },
  { key: 'status', label: 'Status encounter', icon: 'status' },
  { key: 'place', label: 'Place of Power', icon: 'place' },
  { key: 'chart', label: 'Chart number', icon: 'chart' },
  { key: 'matrix', label: 'Matrix line', icon: 'matrix' },
  { key: 'paragraph', label: 'Paragraph', icon: 'paragraph' },
];
const TERRAINS: { value: Terrain; label: string }[] = [
  { value: 'mountains', label: 'Mountains' },
  { value: 'desert', label: 'Desert' },
  { value: 'sea', label: 'Sea' },
  { value: 'forest', label: 'Forest' },
  { value: 'city', label: 'City' },
  { value: 'island', label: 'Island' },
];

function choose(source: EncounterSource, player: Player) {
  store.updateDraft({ source, destinyPoints: player.destiny });
}

function SourceStep({ player }: { player: Player }) {
  const app = useApp();
  const [tab, setTab] = useState<SourceTab>('card');
  const [time, setTime] = useState<TimeOfDay>(app.game.timeOfDay);
  const [terrain, setTerrain] = useState<Terrain | null>(null);
  const [matrix, setMatrix] = useState<MatrixId>('A');
  const [adjective, setAdjective] = useState<string | null>(null);

  return (
    <div class="source-step">
      <nav class="source-tabs" role="tablist" aria-label="Where the encounter comes from">
        {TABS.map((t) => (
          <button role="tab" aria-selected={tab === t.key} class={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)} data-testid={`tab-${t.key}`}>
            <SourceIcon kind={t.icon} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <section class="source-panel panel" role="tabpanel">
        {tab === 'card' && (
          <>
            <h2>Which encounter card was drawn?</h2>
            <p class="hint">The chart depends on the time of day.</p>
            <Segmented<TimeOfDay> label="Time of day" value={time} options={TIME_ORDER.map((t) => ({ value: t, label: TIME_LABEL[t] }))} onChange={setTime} />
            <div class="tile-grid">
              {dataset.cards.character.map((c) => (
                <button class="tile" onClick={() => choose({ kind: 'characterCard', card: c.name, time }, player)} data-testid={`card-${c.name}`}>
                  <span class="tile-name">{c.name}</span>
                  <span class="tile-meta">chart {c.charts[time]}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'terrain' && (
          <>
            <h2>Which terrain card, and where are you?</h2>
            <p class="hint">First choose the terrain of your space.</p>
            <Segmented<Terrain> label="Terrain of your space" value={terrain ?? undefined} options={TERRAINS.map((t) => ({ ...t, testid: `terrain-${t.value}` }))} onChange={setTerrain} />
            <div class="tile-grid">
              {dataset.cards.terrain.map((c) => {
                const t = terrain ? c.byTerrain[terrain] : null;
                return (
                  <button class="tile" disabled={!terrain} onClick={() => terrain && choose({ kind: 'terrainCard', card: c.name, terrain }, player)} data-testid={`tcard-${c.name}`}>
                    <span class="tile-name">{c.name}</span>
                    <span class="tile-meta">{t ? (t.kind === 'chart' ? `chart ${t.chart}` : 'Matrix N') : ' '}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {tab === 'city' && (
          <>
            <h2>Which city card was drawn?</h2>
            <div class="tile-grid">
              {dataset.cards.city.map((c) => (
                <button class="tile" onClick={() => choose({ kind: 'cityCard', card: c.name }, player)} data-testid={`ccard-${c.name}`}>
                  <span class="tile-name">{c.name}</span>
                  <span class="tile-meta">chart {c.chart}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'status' && (
          <>
            <h2>An encounter caused by a status card</h2>
            <div class="tile-grid wide">
              <button class="tile" onClick={() => choose({ kind: 'imprisoned' }, player)} data-testid="status-imprisoned">
                <span class="tile-name">Imprisoned</span>
                <span class="tile-meta">Roll for your jailer · Matrix K</span>
              </button>
              <button class="tile" onClick={() => choose({ kind: 'badlyLost' }, player)} data-testid="status-lost">
                <span class="tile-name">Lost: Badly Lost</span>
                <span class="tile-meta">Matrix G</span>
              </button>
              <button class="tile" onClick={() => choose({ kind: 'pursued' }, player)} data-testid="status-pursued">
                <span class="tile-name">Pursued</span>
                <span class="tile-meta">Roll first: 1–2 the pursuer finds you · Matrix H</span>
              </button>
              <button class="tile" onClick={() => choose({ kind: 'loveStruck' }, player)} data-testid="status-lovestruck">
                <span class="tile-name">Love Struck</span>
                <span class="tile-meta">Roll for your beloved · you must Court</span>
              </button>
            </div>
          </>
        )}
        {tab === 'place' && (
          <>
            <h2>Which Place of Power?</h2>
            <div class="tile-grid">
              {dataset.placesOfPower.map((p) => (
                <button class="tile" onClick={() => choose({ kind: 'placeOfPower', place: p.name }, player)} data-testid={`place-${p.name}`}>
                  <span class="tile-name">{p.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'chart' && (
          <div class="keypad-wrap">
            <h2>Go to an encounter chart</h2>
            <p class="hint">
              Charts {chartIds[0]}–{chartIds[chartIds.length - 1]}; there are none numbered {CHART_GAPS.join(', ')}.
            </p>
            <Keypad label="Chart number" maxDigits={3} validate={(n) => (isChartId(n) ? null : `There is no encounter chart ${n}`)} submitLabel="Use this chart" onSubmit={(n) => choose({ kind: 'chart', chart: n }, player)} testid="chart-pad" />
          </div>
        )}
        {tab === 'matrix' && (
          <>
            <h2>Go straight to a line of a Reaction Matrix</h2>
            <Segmented<MatrixId>
              label="Matrix"
              class="matrix-seg"
              value={matrix}
              options={dataset.matrices.map((m) => ({ value: m.id, label: m.id }))}
              onChange={(m) => {
                setMatrix(m);
                setAdjective(null);
              }}
            />
            <div class="tile-grid">
              {getMatrix(matrix).rows.map((r) => (
                <button class={`tile ${adjective === r.adjective ? 'on' : ''}`} aria-pressed={adjective === r.adjective} onClick={() => setAdjective(r.adjective)}>
                  <span class="tile-name">{r.adjective}</span>
                </button>
              ))}
            </div>
            {adjective && (
              <div class="noun-row">
                <span class="field-label">Who or what? (matters for Court)</span>
                <div class="chip-row">
                  {[...nounsForMatrix(matrix), null].map((n) => (
                    <button class="chip" onClick={() => choose({ kind: 'matrix', matrix, adjective, noun: n }, player)}>
                      {n ?? 'Not listed / not sure'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {tab === 'paragraph' && (
          <div class="keypad-wrap">
            <h2>Go to a paragraph</h2>
            <p class="hint">For when the book sends you to a numbered paragraph directly.</p>
            <Keypad label="Paragraph number" maxDigits={4} validate={(n) => (n >= 1 && n <= 2700 ? null : 'Paragraphs run from 1 to about 2600')} submitLabel="Read this paragraph" onSubmit={(n) => choose({ kind: 'paragraph', paragraph: n }, player)} testid="para-pad" />
          </div>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ dice mode helper
function useMode(key: keyof NonNullable<Draft['modes']>, draft: Draft): [DiceMode, (m: DiceMode) => void] {
  const app = useApp();
  const [mode, setMode] = useState<DiceMode>(draft.modes?.[key] ?? app.settings.diceMode);
  return [mode, setMode];
}

function RouteHeading({ route, ev }: { route?: Route; ev: Evaluation }) {
  if (!route) return null;
  if (route.route === 'chart') return <p class="route-line">Encounter chart {route.chart}</p>;
  if (ev.subject) return <p class="route-line">{ev.subject.origin}</p>;
  return null;
}

// ------------------------------------------------------------------ status table rolls
const TABLE_TEXT = {
  jailer: { title: 'Imprisoned: who keeps your cell?', faces: ['Friendly', 'Foolish', 'Ugly', 'Crafty', 'Mad', 'Wicked'].map((a) => `${a} Jailer`) },
  loveStruck: { title: 'Love Struck: who has won your heart?', faces: [] as string[] },
  pursuer: { title: 'Pursued: does your pursuer find you?', faces: ['Found', 'Found', 'Not found', 'Not found', 'Not found', 'Not found'] },
};

function TableRollStep({ ev, draft, player }: { ev: Evaluation; draft: Draft; player: Player }) {
  const [mode, setMode] = useMode('tableDie', draft);
  if (ev.route?.route !== 'tableRoll') return null;
  const t = ev.route.table;
  const sex = currentSex(player);
  const faces =
    t === 'loveStruck'
      ? [1, 2, 3, 4, 5, 6].map((d) => (sex === 'male' ? (d <= 3 ? 'Beautiful Maiden' : 'Beautiful Princess') : d <= 3 ? 'Handsome Soldier' : 'Handsome Prince'))
      : TABLE_TEXT[t].faces;
  return (
    <div class="two-col">
      <section class="panel">
        <h2>{TABLE_TEXT[t].title}</h2>
        <ol class="face-table">
          {faces.map((f, i) => (
            <li>
              <b>{i + 1}</b> {f}
            </li>
          ))}
        </ol>
      </section>
      <section class="panel">
        <D6Input label="Status die" value={draft.tableDie} mode={mode} onMode={setMode} onValue={(v, m) => store.updateDraft({ tableDie: v, modes: { tableDie: m } })} />
      </section>
    </div>
  );
}

function PursuitEscaped({ draft, player }: { draft: Draft; player: Player }) {
  const done = () => {
    store.push({ type: 'pursuitChecked', playerId: player.id, die: draft.tableDie!, found: false });
    store.replaceDraft({});
    store.toast('Pursuit checked: not found');
  };
  return (
    <section class="panel center-panel">
      <h2>Your pursuer does not find you</h2>
      <p>
        You rolled {draft.tableDie}. Only a 1 or 2 brings the pursuer. Go on with your ordinary encounter.
      </p>
      <button class="btn btn-primary btn-large" onClick={done} data-testid="pursuit-continue">
        Continue to the encounter
      </button>
    </section>
  );
}

// ------------------------------------------------------------------ chart roll
function ChartRollStep({ ev, draft, player }: { ev: Evaluation; draft: Draft; player: Player }) {
  const [mode, setMode] = useMode('chartDie', draft);
  const route = ev.route;
  if (route?.route !== 'chart') return null;
  const tm = draft.terrainModifier;
  const dp = draft.destinyPoints ?? player.destiny;
  const bonus = dp >= 5 ? 2 : dp >= 3 ? 1 : 0;
  const nounChoice = route.nounOptions.length > 1 && !route.noun;
  const nounMissing = nounChoice && draft.noun === undefined;

  return (
    <div class="two-col">
      <section class="panel">
        <RouteHeading route={route} ev={ev} />
        <h2>Roll on the encounter chart</h2>
        {nounChoice && <NounPicker options={route.nounOptions} value={draft.noun} />}
        <div class="field">
          <span class="field-label">Number in the gem or city icon of your space (0 if none)</span>
          <Segmented<number> label="Gem or city number" value={tm} options={[0, 1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n), testid: `gem-${n}` }))} onChange={(n) => store.updateDraft({ terrainModifier: n, destinyPoints: dp, fated: draft.fated })} />
        </div>
        <div class="field field-inline">
          <span class="field-label">
            Destiny Points: <b>{dp}</b> → adds <b>+{bonus}</b>
          </span>
          <span class="hint">0–2 add 0 · 3–4 add 1 · 5 or more add 2</span>
        </div>
        <div class="field">
          <Toggle on={!!draft.fated} onChange={(v) => store.updateDraft({ terrainModifier: tm, destinyPoints: dp, fated: v })} testid="fated">
            Fated: another traveller chooses the entry
          </Toggle>
        </div>
      </section>
      <section class="panel">
        {draft.fated ? (
          <>
            <h3>The other traveller picks an entry</h3>
            <div class="entry-grid">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <button class="face-btn" disabled={nounMissing} onClick={() => store.updateDraft({ fatedEntry: n })} data-testid={`entry-${n}`}>
                  {n}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <D6Input
              label="Encounter die"
              value={draft.die}
              mode={mode}
              onMode={setMode}
              disabled={nounMissing ? 'Choose which card it was first.' : tm === undefined ? 'Choose the gem or city number first.' : undefined}
              onValue={(v, m) => store.updateDraft({ die: v, modes: { chartDie: m } })}
            />
          </>
        )}
      </section>
    </div>
  );
}

/** Shared character charts: the card drawn says who is met, and their sex decides Court. */
function NounPicker({ options, value }: { options: string[]; value: string | null | undefined }) {
  return (
    <div class="field" role="group" aria-label="Which card was it?">
      <span class="field-label">This chart is shared. Which card was it?</span>
      <div class="chip-row">
        {options.map((n) => (
          <button class={`chip ${value === n ? 'on' : ''}`} aria-pressed={value === n} onClick={() => store.updateDraft({ noun: n })} data-testid={`noun-${n}`}>
            <span class="chip-tick" aria-hidden="true" />
            {n}
          </button>
        ))}
        <button class={`chip ${value === null ? 'on' : ''}`} aria-pressed={value === null} onClick={() => store.updateDraft({ noun: null })} data-testid="noun-unknown">
          <span class="chip-tick" aria-hidden="true" />
          Not stated
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ reaction
function CalcLine({ ev, draft }: { ev: Evaluation; draft: Draft }) {
  if (ev.calc) {
    const c = ev.calc;
    return (
      <p class="calc" data-testid="calc">
        <span class="calc-term">die {c.die}</span> + <span class="calc-term">gem {c.terrainModifier}</span> + <span class="calc-term">Destiny {c.destinyBonus}</span> = <b>{c.total}</b>
        {c.capped && <span class="calc-cap"> → counts as 12</span>}
      </p>
    );
  }
  if (draft.fated && draft.fatedEntry) return <p class="calc">Fated: entry {draft.fatedEntry} chosen for you</p>;
  if (draft.tableDie) return <p class="calc">Status die {draft.tableDie}</p>;
  return null;
}

function ReactionStep({ ev, draft, player }: { ev: Evaluation; draft: Draft; player: Player }) {
  const app = useApp();
  const roles = readers(app.game, player.id);
  const s = ev.subject!;
  const menu = ev.menu!;
  const route = ev.route;
  const nounChoice = route?.route === 'chart' && route.nounOptions.length > 1 && !route.noun;
  const setCondition = (key: keyof Conditions, on: boolean) => store.push({ type: 'conditionsSet', playerId: player.id, conditions: { ...player.conditions, [key]: on } });

  return (
    <div class="reaction-step">
      <section class="panel subject-panel">
        <CalcLine ev={ev} draft={draft} />
        <p class="subject-kicker">You encounter</p>
        <h2 class="subject-name" data-testid="subject">
          {s.label}
        </h2>
        <p class="subject-meta">
          {s.origin} · Reaction Matrix <b>{s.matrix}</b>
          {draft.fated ? '' : ''}
        </p>
        {nounChoice && <NounPicker options={route.nounOptions} value={draft.noun} />}
        <p class="hint">
          At the table, {playerName(app.game, roles.matrixReader)} would look this up on the Reaction Matrix. Choose how {player.name} reacts.
        </p>
      </section>

      <section class="panel" aria-label="Reactions">
        <div class="reaction-grid" role="group" aria-label="Choose a reaction">
          {menu.options.map((o) => (
            <button
              class={`reaction ${o.forced ? 'forced' : ''} ${o.caution ? 'caution' : ''}`}
              disabled={!o.available}
              onClick={() => store.updateDraft({ reaction: o.reaction })}
              data-testid={`reaction-${o.reaction}`}
              aria-describedby={o.reasons.length || o.caution ? `why-${o.reaction.replace(/\W/g, '')}` : undefined}
            >
              <span class="reaction-name">{o.reaction}</span>
              {(o.reasons.length > 0 || o.caution) && (
                <span class="reaction-why" id={`why-${o.reaction.replace(/\W/g, '')}`}>
                  {o.caution ?? o.reasons.join(' · ')}
                </span>
              )}
            </button>
          ))}
        </div>
        {menu.notes.length > 0 && (
          <ul class="notes" role="status">
            {menu.notes.map((n) => (
              <li>{n}</li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel status-panel" aria-label="Statuses that change the reaction">
        <h3>Statuses that matter here</h3>
        <p class="hint">Status cards stay on the table; mark the ones {player.name} holds so the choices are right.</p>
        <div class="chip-row">
          {CONDITION_INFO.filter((c) => ['envious', 'beastForm', 'insane', 'sexChanged', 'determined', 'respected'].includes(c.key)).map((c) => (
            <Toggle on={player.conditions[c.key]} onChange={(v) => setCondition(c.key, v)} title={c.effect} testid={`cond-${c.key}`}>
              {c.label}
            </Toggle>
          ))}
        </div>
        <div class="override-row">
          <Toggle on={!!draft.override} onChange={(v) => store.updateDraft({ override: v, rejected: draft.rejected })} testid="override">
            Table override: allow restricted reactions
          </Toggle>
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Master skills
function ReaderCheck({ ev, player }: { ev: Evaluation; player: Player }) {
  const app = useApp();
  const roles = readers(app.game, player.id);
  // Kept in the store so a reload restores the same screen and the Reader's marks.
  const reader = app.encounter?.reader ?? { phase: 'handover' as const, marks: [] };
  const { phase, marks } = reader;
  const setPhase = (p: typeof phase) => store.setReader({ phase: p, marks });
  const setMarks = (f: (m: number[]) => number[]) => store.setReader({ phase, marks: f(marks) });
  const readerName = playerName(app.game, roles.reader);
  const usable = ev.master!.usable;

  if (phase === 'handover')
    return (
      <section class="panel center-panel handover">
        <p class="subject-kicker">Master skill check</p>
        <h2>Pass the iPad to {readerName}, the Reader</h2>
        <p>
          {player.name} holds {usable.length === 1 ? 'a Master skill' : 'Master skills'}: <b>{usable.join(', ')}</b>. Before any roll, the Reader checks three paragraphs in the Book of Tales for {usable.length === 1 ? 'it' : 'them'}.
        </p>
        {ev.master!.blocked.length > 0 && <p class="hint">Not usable now: {ev.master!.blocked.map((b) => `${b.skill} (${b.reason})`).join('; ')}.</p>}
        <button class="btn btn-primary btn-large" onClick={() => setPhase('check')} data-testid="i-am-reader">
          I am the Reader
        </button>
      </section>
    );
  if (phase === 'check')
    return (
      <section class="panel center-panel">
        <p class="subject-kicker">For the Reader's eyes</p>
        <h2>Look up these three paragraphs</h2>
        <p>
          Mark each paragraph that lists <b>{usable.join(' or ')}</b> among its skills. Do not read them aloud, and do not say whether a skill is mandatory.
        </p>
        <div class="candidate-grid" role="group" aria-label="Paragraphs listing the skill">
          {ev.candidates!.map((p) => (
            <button class={`candidate ${marks.includes(p) ? 'on' : ''}`} aria-pressed={marks.includes(p)} onClick={() => setMarks((m) => (m.includes(p) ? m.filter((x) => x !== p) : [...m, p].sort((a, b) => a - b)))} data-testid={`mark-${p}`}>
              <span class="candidate-num">{p}</span>
              <span class="candidate-state">{marks.includes(p) ? 'Skill listed' : 'Not listed'}</span>
            </button>
          ))}
        </div>
        <button class="btn btn-primary btn-large" onClick={() => setPhase('handback')} data-testid="reader-done">
          {marks.length ? `Done: ${marks.length} marked` : 'None of them lists it'}
        </button>
      </section>
    );
  return (
    <section class="panel center-panel handover">
      <h2>Pass the iPad back to {player.name}</h2>
      <p>The Reader has checked the book.</p>
      <button class="btn btn-primary btn-large" onClick={() => store.updateDraft({ masterMarks: marks })} data-testid="hand-back">
        I am {player.name}
      </button>
    </section>
  );
}

function MasterChoice({ ev, player }: { ev: Evaluation; player: Player }) {
  const o = ev.outcome!;
  if (o.kind === 'single')
    return (
      <section class="panel center-panel">
        <p class="subject-kicker">Your Master skill</p>
        <h2>The Reader found your skill in one of the paragraphs</h2>
        <p>You may go there directly without rolling the Destiny Die, or roll as usual. The Reader will not say which paragraph it is, or whether the skill is mandatory.</p>
        <div class="choice-row">
          <button class="btn btn-primary btn-large" onClick={() => store.updateDraft({ masterDecision: o.paragraph })} data-testid="use-master">
            Use my Master skill
          </button>
          <button class="btn btn-large" onClick={() => store.updateDraft({ masterDecision: 'roll' })} data-testid="roll-instead">
            Roll the Destiny Die instead
          </button>
        </div>
      </section>
    );
  if (o.kind !== 'multiple') return null;
  return (
    <section class="panel center-panel">
      <p class="subject-kicker">Your Master skills</p>
      <h2>Your skill appears in more than one paragraph</h2>
      <p>Choose where to go, or roll the Destiny Die as usual.</p>
      <div class="choice-row">
        {o.paragraphs.map((p) => (
          <button class="btn btn-primary btn-large" onClick={() => store.updateDraft({ masterDecision: p })} data-testid={`master-${p}`}>
            Paragraph {p}
          </button>
        ))}
        <button class="btn btn-large" onClick={() => store.updateDraft({ masterDecision: 'roll' })} data-testid="roll-instead">
          Roll instead
        </button>
      </div>
      <p class="hint">{player.name} chooses.</p>
    </section>
  );
}

// ------------------------------------------------------------------ Destiny Die
function DestinyStep({ ev, draft }: { ev: Evaluation; draft: Draft }) {
  const [mode, setMode] = useMode('destinyDie', draft);
  return (
    <div class="two-col">
      <section class="panel subject-panel">
        <CalcLine ev={ev} draft={draft} />
        <p class="subject-kicker">You encounter</p>
        <h2 class="subject-name">{ev.subject?.label}</h2>
        <p class="subject-meta">
          and choose <b data-testid="chosen-reaction">{draft.reaction}</b>
        </p>
        <Divider />
        <p>The Destiny Die moves you one paragraph back, leaves you where you are, or one forward. Each face is equally likely.</p>
        {ev.outcome?.kind && ev.outcome.kind !== 'none' && <p class="hint">You chose to roll rather than use your Master skill.</p>}
      </section>
      <section class="panel">
        <DestinyInput value={draft.destinyFace} mode={mode} onMode={setMode} onValue={(f, m) => store.updateDraft({ destinyFace: f, modes: { destinyDie: m } })} />
      </section>
    </div>
  );
}

/** The Respected re-roll was made but its face is not entered (after Back). It stands once entered. */
function RespectedRerollStep({ ev, draft }: { ev: Evaluation; draft: Draft }) {
  const [mode, setMode] = useMode('reroll', draft);
  return (
    <div class="two-col">
      <section class="panel subject-panel">
        <p class="subject-kicker">Respected</p>
        <h2 class="subject-name">Enter the re-roll</h2>
        <p>
          {ev.subject?.label}, {draft.reaction}. The Respected re-roll has been used for this paragraph, and the second roll stands. Enter the face of that second roll.
        </p>
        <button class="btn" onClick={() => store.replaceDraft(removeRespectedReroll(draft))} data-testid="remove-reroll">
          Correction: Respected was not used
        </button>
      </section>
      <section class="panel">
        <DestinyInput label="Respected re-roll" value={undefined} mode={mode} onMode={setMode} onValue={(f, m) => store.replaceDraft(enterRespectedReroll(draft, f, m))} />
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ result
function ResultStep({ ev, draft, player }: { ev: Evaluation; draft: Draft; player: Player }) {
  const app = useApp();
  const enc = app.encounter!;
  const roles = readers(app.game, player.id);
  const [adding, setAdding] = useState(false);
  const [rerollMode, setRerollMode] = useState<DiceMode>(app.settings.diceMode);
  const [showReroll, setShowReroll] = useState(false);
  const [fixReroll, setFixReroll] = useState(false);
  useEffect(() => {
    playReveal();
    setShowReroll(false);
    setFixReroll(false);
  }, [ev.final, draft.rerollFace]);

  const finish = (next: 'table' | 'player') => {
    const record = buildRecord(player.id, draft, ev, enc.followUps);
    const err = store.finishEncounter(record, next);
    store.toast(err ? `Not recorded: ${err}` : `Recorded: paragraph ${ev.final}`);
  };
  /** Anything that replaces the award also drops the paragraphs it sent the Reader on to. */
  const replaceAward = (draftNext: Draft) => {
    const had = enc.followUps.length;
    store.replaceDraft(draftNext);
    if (had) store.toast(`Follow-up paragraphs cleared: they belonged to paragraph ${ev.final}`);
  };

  let how = '';
  if (ev.finalVia === 'direct') how = ev.route?.route === 'paragraph' ? ev.route.label : '';
  else if (ev.finalVia === 'master') how = `Master skill (${ev.master?.usable.join(', ')}), no roll`;
  else if (ev.base !== undefined && draft.destinyFace !== undefined) {
    how = `${draft.reaction} on ${ev.subject?.label}: base ${ev.base}, Destiny Die ${faceSymbol(draft.destinyFace)} (${faceText(draft.destinyFace)})`;
    if (draft.rerollFace !== undefined) how += `, re-rolled ${faceSymbol(draft.rerollFace)} (${faceText(draft.rerollFace)}) — the second roll stands`;
  }

  return (
    <div class="result-step">
      <section class="result-main">
        <p class="subject-kicker">{playerName(app.game, roles.reader)}, read from the Book of Tales</p>
        <Arch>
          <span class="result-label">Paragraph</span>
          <span class="result-num" data-testid="result-paragraph">
            {ev.final}
          </span>
        </Arch>
        <p class="result-how" data-testid="result-how">
          {how}
        </p>
        {ev.notes.length > 0 && (
          <ul class="notes errata-notes" role="status">
            {ev.notes.map((n) => (
              <li>{n}</li>
            ))}
          </ul>
        )}
      </section>

      <section class="result-side">
        {(ev.canRespected || ev.canDetermined || ev.determinedBlocked || draft.respectedUsed) && (
          <div class="panel">
            <h3>Statuses</h3>
            {ev.canRespected && !showReroll && (
              <button class="btn btn-block" onClick={() => setShowReroll(true)} data-testid="respected">
                Respected: re-roll the Destiny Die
              </button>
            )}
            {ev.canRespected && showReroll && (
              <DestinyInput label="Respected re-roll" value={undefined} mode={rerollMode} onMode={setRerollMode} onValue={(f, m) => replaceAward(rerollWithRespected(draft, ev, f, m))} />
            )}
            {draft.respectedUsed && ev.finalVia === 'reroll' && (
              <>
                <p class="hint">Respected used: the second roll stands.</p>
                {fixReroll ? (
                  <DestinyInput label="Correct the re-roll entry" value={undefined} mode={rerollMode} onMode={setRerollMode} onValue={(f, m) => replaceAward(enterRespectedReroll(draft, f, m))} />
                ) : (
                  <div class="choice-row">
                    <button class="btn btn-small" onClick={() => setFixReroll(true)} data-testid="fix-reroll">
                      Correct the re-roll entry
                    </button>
                    <button class="btn btn-small" onClick={() => replaceAward(removeRespectedReroll(draft))} data-testid="remove-reroll">
                      Respected was not used
                    </button>
                  </div>
                )}
              </>
            )}
            {ev.canDetermined && (
              <button class="btn btn-block" onClick={() => replaceAward(rejectWithDetermined(draft, ev))} data-testid="determined">
                Determined: reject this paragraph and react again
              </button>
            )}
            {ev.determinedBlocked && (
              <p class="hint" data-testid="determined-blocked">
                {ev.determinedBlocked}
              </p>
            )}
          </div>
        )}

        <div class="panel">
          <h3>Did the paragraph send you on?</h3>
          {enc.followUps.length > 0 && (
            <ul class="followups">
              {enc.followUps.map((p, i) => (
                <li>
                  <span>
                    then <b>{p}</b>
                  </span>
                  <button class="icon-btn" aria-label={`Remove paragraph ${p}`} onClick={() => store.setFollowUps(enc.followUps.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {adding ? (
            <Keypad
              label="Next paragraph"
              maxDigits={4}
              validate={(n) => (n >= 1 && n <= 2700 ? null : 'Paragraphs run from 1 to about 2600')}
              submitLabel="Add paragraph"
              onSubmit={(n) => {
                store.setFollowUps([...enc.followUps, n]);
                setAdding(false);
              }}
              testid="follow-pad"
            />
          ) : (
            <button class="btn btn-block" onClick={() => setAdding(true)} data-testid="add-followup">
              Go to another paragraph…
            </button>
          )}
        </div>

        <div class="finish-row">
          <button class="btn btn-primary btn-large" onClick={() => finish('table')} data-testid="finish-encounter">
            Done · back to the table
          </button>
          <button class="btn btn-large" onClick={() => finish('player')} data-testid="finish-end-turn">
            Done · end the turn
          </button>
        </div>
      </section>
    </div>
  );
}
