# Arabian Nights Companion

An unofficial, offline companion for **Tales of the Arabian Nights** (Z-Man Games, 2009 edition, ZMG 7031), made for a shared iPad at the table.

The companion does the bookkeeping the Reader and Matrix Reader normally do: it rolls (or records) the dice, finds the encounter chart entry, checks which reactions are allowed, runs the Master skill check, applies the Destiny Die and shows **the paragraph number to read**. It never shows story text, so you still need the Book of Tales. Wealth, Story, statuses, treasures and quests stay on the table as physical components.

**Live:** https://rvenning.github.io/arabian-nights-companion/

| Table | Reaction | Paragraph |
|---|---|---|
| ![Table](docs/screenshots/landscape-03-table.png) | ![Reaction](docs/screenshots/landscape-06-reaction.png) | ![Result](docs/screenshots/landscape-09-result.png) |

## What it does

- **Setup** for 2–6 travellers: character, name, sex (any character may be played as either sex), three starting skills at Talent, turn order, random first player.
- **The table**: whose turn it is, who reads (the player on the left) and who reads the matrix (the player on the right; in a two-player game they are the same person), time of day, round, Destiny Points and skills at a glance.
- **Encounters** from every route in the rules: character, terrain and city encounter cards (by time of day and terrain), a chart number, a matrix line, a paragraph, a Place of Power, and the status-card encounters (Imprisoned → jailer, Lost → Badly Lost, Pursued → 1–2 the pursuer finds you, Love Struck → the beloved, Court compulsory).
- **The roll**: d6 + the number in the gem or city icon + the Destiny bonus (+0 for 0–2 points, +1 for 3–4, +2 for 5+), anything over 12 counts as 12. Fated lets another traveller pick the entry.
- **Reactions** without paragraph spoilers. Unavailable reactions say why: not offered on the matrix line, Court with someone of the same sex, Beast Form, Envious forcing Rob, Love Struck forcing Court, a reaction rejected through Determined. The table can override.
- **Master skills** exactly as the rulebook describes: hand the iPad to the Reader, who checks paragraphs base−1, base and base+1 for the player's Master skills. One listing: the player may go there without rolling (the number stays hidden); several: the player chooses; none: roll. Grief Stricken, Wounded, Crippled and Beast Form take the right skills away.
- **The Destiny Die** (−, blank, +; each one third) on screen or from the physical die; Respected re-rolls once (the second roll stands).
- **The result**: a large paragraph number, errata notes where the FAQ corrects something, and a list of follow-up paragraphs.
- **End of turn**: skills (none / Talent / Master), Destiny Points, statuses that affect encounters, losing the next turn (skipped automatically).
- **History** per player and for everyone, with undo, and void/restore of any past entry. Every total is recalculated, so the state is always consistent.
- **Reference**: all charts, matrices (paragraph numbers hidden unless the Matrix Reader asks), Places of Power, card tables, errata and sources.
- **Offline and installable**: add it to the iPad's Home Screen from Safari's Share menu. Everything is stored on the device; no accounts, no network calls, no tracking. A reload, a crash or the iPad sleeping never loses the game.

## Run it

```powershell
npm install
npm run dev        # http://localhost:8145
npm test           # unit tests (engine, data, rules)
npm run e2e        # Playwright: WebKit iPad landscape + portrait, Chromium iPad
npm run screenshots
npm run build      # typecheck + production build into dist/
```

Playwright needs its browsers once: `npx playwright install chromium webkit`.

## Data

The chart and matrix data lives in `src/data/generated/dataset.json`, produced by `npm run import-data` from source files kept **outside** this repository (set `TOTAN_SOURCE_DIR`). The importer cross-checks two independent chart transcriptions cell by cell, settles every disagreement against a scan of the Book of Tales, applies the FAQ errata once and only where the printed value is still present, and fails on anything it cannot verify. See [docs/DATA_REPORT.md](docs/DATA_REPORT.md) for what was checked and which tables rest on a single source and are worth checking against your own copy.

A unit test pins a fingerprint of the dataset, so any change to the data has to be deliberate.

## Deploy

Every push to `main` runs the typecheck, unit tests and the Playwright suite in GitHub Actions, then publishes `dist/` to GitHub Pages. The app uses relative URLs, so it works from any sub-path.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the engine, the wizard and the event log fit together.
- [docs/DATA_REPORT.md](docs/DATA_REPORT.md): data coverage, cross-checks, adjudications, errata and limitations.

## Not affiliated

This is a fan project. *Tales of the Arabian Nights* is © Z-Man Games; this companion is not affiliated with or endorsed by Z-Man Games or the designers. It contains no story text and none of the published artwork: every ornament, emblem and icon here is original. The code in this repository is the author's; the game's rules, charts and matrices belong to their owners.
