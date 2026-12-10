# Architecture

```
scripts/import-data.mjs ──► src/data/generated/dataset.json   (build time, from sources outside the repo)
                                     │
src/engine/  (pure TypeScript, no DOM, no storage, randomness injected)
  data.ts        dataset access, characters, noun → sex
  encounter.ts   chart maths, encounter sources → routes, status-card tables
  reactions.ts   the reaction menu: what may be chosen, and why not
  master.ts      Master skill check, candidate paragraphs, Destiny Die faces
  wizard.ts      the encounter as an ordered draft + evaluate() state machine
  game.ts        the game as an append-only event log, folded into state
  record.ts      a finished encounter → its history record
  rng.ts         CSPRNG with rejection sampling; seeded/scripted sources for tests
                                     │
src/app/   store (localStorage persistence), hooks, words for the screen, sound
src/ui/    Preact screens and components, one stylesheet
```

## The encounter wizard

An encounter is a **draft**: only the inputs the table gave (source, dice, reaction, the Reader's marks, the Destiny face). `evaluate(draft, player)` derives everything else (the chart entry, the subject, the legal reactions, the base paragraph, the result) and names the next step. The UI renders that step and writes one input.

Inputs are ordered (`DRAFT_ORDER`). Changing one clears every later input, so going back can never leave a stale roll or reaction behind; results are invalidated, never silently re-rolled. "Back" removes inputs from the end until the step changes.

Paragraph numbers leave the engine only after a reaction is chosen. Before that, `reactionMenu()` returns reaction names, availability and reasons only (a unit test checks the menu's shape and that no paragraph number appears in it). The Master skill check shows the three candidates to the Reader alone, then hands back.

## The game log

The game is a list of events (`gameStarted`, `encounterRecorded`, `destinySet`, `skillSet`, `turnEnded`, `eventVoided`…). `fold(events)` recomputes the whole state each time: players, turn order, round, time of day, the final round. Undo removes the last event; void toggles any past event off or on. Because state is always rebuilt from the log, totals and turns stay consistent after any edit, and an event that would make the log inconsistent (Destiny below zero, an unknown player) is refused before it is saved.

Values are stored absolutely (`destinySet` holds from and to), so voiding one entry never changes the meaning of the others.

Replay also checks that each event still fits: a turn end by someone whose turn it is not, a second final turn, a victory declared while Envious or Sex-Changed, or anything after the game is over. Such an event is kept in the log, flagged on the History screen, and has no effect. The store refuses to *create* one: a new event that would not fit is rejected with the reason, and a void or restore that would leave later entries not fitting is refused, naming them. In the final round only players still owed a last turn are scheduled; a lost turn there uses up the final turn.

## Privacy on the shared iPad

Paragraph numbers next to a subject and reaction teach the Reaction Matrix, so History, the Table's recent paragraphs and the matrix errata hide them until the Reader or Matrix Reader asks. The Master skill handover (the Reader's marks and phase) is saved with the encounter so a reload returns to the same private screen.

## City cards and data corrections

A city card's die is recorded as soon as it is rolled, and the card in play is saved, so a reload shows the same award rather than offering another roll. `data/city-corrections.json` corrects the wording of city results from a picture of the printed card (Bantus, rulebook p.9); like the errata, a correction applies only when the source still holds the expected shorthand.

## Persistence and offline

The store writes `{events, encounter draft, screen, settings}` to `localStorage` after every change. On load it folds the log; if the saved data cannot be read, a copy is kept under a backup key and a fresh start is offered. The service worker (vite-plugin-pwa, Workbox) precaches the whole app, fonts included, so it runs with no network after the first visit.

## Tests

- `tests/unit/fixes.test.ts` and `tests/e2e/fixes.spec.ts`: regressions for the December 2026 accuracy audit (status interactions, the final round, store guards, privacy). `tests/unit/accuracy.test.ts`, `sources.test.ts`, `spoilers.test.tsx`, `tests/e2e/accuracy.spec.ts` and `tests/audit/*.mjs` come from the audit itself.
- `tests/unit`: the dataset (coverage, rulebook fixtures, errata, fingerprint), chart maths and Destiny bonus boundaries, every source route, the reaction rules, Master skills, the RNG (rejection sampling, chi-square fairness), the wizard (including every chart × entry × reaction × Destiny face), the game log (turns, skips, readers, undo, void, the final round) and history records.
- `tests/e2e`: Playwright against the production build on WebKit iPad landscape and portrait and Chromium: setup, the rulebook worked example with no-spoiler checks, physical and digital dice, Master skill hand-off, Court/Envious/Imprisoned/Respected/Determined, city cards, direct paths, turn cycling with auto-skip, undo and void, reload recovery, unreadable storage, reset, a 44 px touch-target audit and a no-sideways-scroll check on every screen, and offline use.
