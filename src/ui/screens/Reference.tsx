import { useState } from 'preact/hooks';
import { useApp } from '../../app/hooks';
import { CONDITION_INFO } from '../../app/format';
import { store } from '../../app/store';
import { chartIds, dataset, getChart, getMatrix } from '../../engine/data';
import type { MatrixId } from '../../engine/types';
import { Divider } from '../components/Art';
import { ScreenHeader, Segmented, Toggle } from '../components/Controls';

type Tab = 'charts' | 'matrices' | 'places' | 'statuses' | 'errata' | 'about';

export function Reference() {
  const app = useApp();
  const [tab, setTab] = useState<Tab>('charts');
  // One reveal for the whole Reference screen; it resets when the screen is left.
  const [numbers, setNumbers] = useState(false);
  return (
    <main class="reference">
      <ScreenHeader title="Reference" subtitle="Charts, matrices, errata and sources" onBack={() => store.go(app.events.length ? 'table' : 'home')} backLabel={app.events.length ? 'Table' : 'Home'} />
      <Segmented<Tab>
        label="Reference section"
        class="ref-tabs"
        value={tab}
        options={[
          { value: 'charts', label: 'Charts', testid: 'ref-charts' },
          { value: 'matrices', label: 'Matrices', testid: 'ref-matrices' },
          { value: 'places', label: 'Places & cards', testid: 'ref-places' },
          { value: 'statuses', label: 'Statuses', testid: 'ref-statuses' },
          { value: 'errata', label: 'Errata', testid: 'ref-errata' },
          { value: 'about', label: 'Sources', testid: 'ref-about' },
        ]}
        onChange={setTab}
      />
      <div class="ref-body">
        {tab === 'charts' && <Charts />}
        {tab === 'matrices' && <Matrices numbers={numbers} setNumbers={setNumbers} />}
        {tab === 'places' && <Places />}
        {tab === 'statuses' && <Statuses />}
        {tab === 'errata' && <Errata numbers={numbers} setNumbers={setNumbers} />}
        {tab === 'about' && <About />}
      </div>
    </main>
  );
}

function Charts() {
  const [id, setId] = useState(1);
  const chart = getChart(id)!;
  return (
    <div class="ref-split">
      <nav class="chart-index panel" aria-label="Encounter charts">
        {chartIds.map((c) => (
          <button class={c === id ? 'on' : ''} aria-current={c === id} onClick={() => setId(c)} data-testid={`ref-chart-${c}`}>
            {c}
          </button>
        ))}
      </nav>
      <section class="panel">
        <h2>Encounter chart {id}</h2>
        {chart.characterNouns && <p class="hint">Character chart for: {chart.characterNouns.join(', ')} · Matrix {chart.matrix}</p>}
        <table class="ref-table">
          <thead>
            <tr>
              <th>Roll</th>
              <th>Encounter</th>
              <th>Matrix</th>
            </tr>
          </thead>
          <tbody>
            {chart.rows.map((r) => (
              <tr>
                <td class="num">{r.roll}</td>
                <td>
                  {r.adjective} {r.noun ?? <i>{chart.characterNouns?.length === 1 ? chart.characterNouns[0] : '(card)'}</i>}
                </td>
                <td class="num">{r.matrix}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

interface Reveal {
  numbers: boolean;
  setNumbers: (v: boolean) => void;
}

function Matrices({ numbers, setNumbers }: Reveal) {
  const [id, setId] = useState<MatrixId>('A');
  const m = getMatrix(id);
  return (
    <section class="panel">
      <div class="matrix-head">
        <Segmented<MatrixId> label="Matrix" class="matrix-seg" value={id} options={dataset.matrices.map((x) => ({ value: x.id, label: x.id }))} onChange={setId} />
        <Toggle on={numbers} onChange={setNumbers} testid="show-numbers">
          Show paragraph numbers (Matrix Reader)
        </Toggle>
      </div>
      <div class="table-scroll">
        <table class="ref-table matrix-table">
          <thead>
            <tr>
              <th>Reaction Matrix {id}</th>
              {m.reactions.map((r) => (
                <th>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.rows.map((row) => (
              <tr>
                <th scope="row">{row.adjective}</th>
                {row.cells.map((c) => (
                  <td class="num">{c === null ? <span class="na">n/a</span> : numbers ? c : <span class="dot" aria-label="offered">●</span>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Places() {
  return (
    <div class="ref-cols">
      <section class="panel">
        <h2>Places of Power</h2>
        <table class="ref-table">
          <tbody>
            {dataset.placesOfPower.map((p) => (
              <tr>
                <td>{p.name}</td>
                <td class="num">{p.paragraph}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section class="panel">
        <h2>Character encounter cards</h2>
        <table class="ref-table">
          <thead>
            <tr>
              <th>Card</th>
              <th>Morning</th>
              <th>Noon</th>
              <th>Night</th>
            </tr>
          </thead>
          <tbody>
            {dataset.cards.character.map((c) => (
              <tr>
                <td>{c.name}</td>
                <td class="num">{c.charts.morning}</td>
                <td class="num">{c.charts.noon}</td>
                <td class="num">{c.charts.night}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Statuses() {
  return (
    <section class="panel prose">
      <h2>How the companion uses statuses</h2>
      <p>Status cards stay on the table. Mark the ones below on a traveller so that the companion offers the right reactions and options. Everything else on a status card is handled at the table.</p>
      <dl class="status-list">
        {CONDITION_INFO.map((c) => (
          <>
            <dt>{c.label}</dt>
            <dd>{c.effect}</dd>
          </>
        ))}
        <dt>Imprisoned, Lost, Pursued, Love Struck</dt>
        <dd>Start these encounters from the Status encounter tab: the companion rolls the status card's table and finds the right Reaction Matrix line.</dd>
        <dt>Court</dt>
        <dd>Only with someone of the opposite sex to your character's current sex. When the companion cannot tell who was met, it asks the table to check.</dd>
      </dl>
    </section>
  );
}

function Errata({ numbers, setNumbers }: Reveal) {
  const outcome = (id: string) => dataset.errata.log.find((l) => l.id === id)?.outcome;
  return (
    <section class="panel prose">
      <h2>Errata</h2>
      <p>Each correction is applied once, and only where the source still shows the printed value. Unconfirmed notes are shown as advice and never change a number.</p>
      <Toggle on={numbers} onChange={setNumbers} testid="show-errata-numbers">
        Show Reaction Matrix corrections (Matrix Reader)
      </Toggle>
      <ul class="errata-list">
        {dataset.errata.patches.map((p) => {
          // A corrected matrix cell is a paragraph number: hidden like the matrices themselves.
          const hidden = p.target.kind === 'matrix-cell' && !numbers;
          const t = p.target;
          return (
            <li>
              <span class={`badge ${p.status}`}>{p.status === 'official' ? 'Official' : 'Unconfirmed'}</span>
              {hidden && t.kind === 'matrix-cell' ? (
                <b>
                  Reaction Matrix {t.matrix}, {t.adjective}: {t.reaction}
                </b>
              ) : (
                <b>
                  {String(p.printed ?? '—')} → {String(p.corrected)}
                </b>
              )}
              <span>{hidden ? 'One paragraph number on this line is corrected. The Matrix Reader can show it.' : p.rationale}</span>
              <small>
                {hidden ? 'Z-Man Games FAQ v1.0 · 2009 first printing (ZMG 7031)' : `${p.source} · ${p.printing}`} · confidence {p.confidence}
                {outcome(p.id) ? ` · ${outcome(p.id)}` : ''}
              </small>
            </li>
          );
        })}
      </ul>
      <h3>Reward typos the Reader should know</h3>
      <ul class="errata-list">
        {dataset.errata.rewardTypos.map((t) => (
          <li>
            <b>Paragraph {t.paragraph}</b> <span>{t.note}</span> <small>Z-Man FAQ v1.0, page 1 · Book of Tales page {t.page}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function About() {
  return (
    <section class="panel prose">
      <h2>Sources</h2>
      <p>
        The charts and matrices were transcribed from independent sources and checked against one another; every disagreement was settled against a scan of the Book of Tales. Some tables rest on a single source and are worth checking against your own copy; the project's DATA_REPORT lists them.
      </p>
      <ul class="source-list">
        {dataset.meta.sources.map((s) => (
          <li>
            <b>{s.title}</b>
            <small>{s.usedFor}</small>
          </li>
        ))}
      </ul>
      <Divider />
      <h2>About</h2>
      <p>
        An unofficial, fan-made companion for <i>Tales of the Arabian Nights</i> (Z-Man Games, 2009). It is not affiliated with or endorsed by Z-Man Games or the designers. You need the published game and its Book of Tales; the companion never shows story text. All artwork in the companion is original.
      </p>
      <p>Dataset version {dataset.meta.datasetVersion}.</p>
    </section>
  );
}
