import { useApp } from '../../app/hooks';
import { store } from '../../app/store';
import { characterInfo } from '../../engine/data';
import { Divider, Emblem, Mark } from '../components/Art';
import { useConfirm } from '../components/Controls';

export function Home() {
  const app = useApp();
  const [dialog, ask] = useConfirm();
  const hasGame = app.events.length > 0;
  const players = app.game.order.map((id) => app.game.players[id]!);

  const fresh = async () => {
    if (hasGame && !(await ask({ title: 'Begin a new tale?', body: 'The game in progress and its history will be cleared from this iPad.', confirm: 'Clear and begin', danger: true }))) return;
    store.newGame();
  };

  return (
    <main class="home">
      <div class="home-card">
        <Mark size={96} />
        <p class="home-kicker">A companion for the Book of Tales</p>
        <h1 class="home-title">Tales of the Arabian Nights</h1>
        <Divider />
        <p class="home-lede">
          Charts, matrices and dice for the 2009 edition. The companion finds the paragraph; your Reader reads it from the book. Wealth, Story, statuses, treasures and quests stay on the table.
        </p>
        {hasGame && (
          <div class="home-continue">
            <div class="home-party" aria-label="Players in the current game">
              {players.map((p) => (
                <span class="home-seat">
                  <Emblem character={p.character} size={32} />
                  <span>{p.name}</span>
                </span>
              ))}
            </div>
            <button class="btn btn-primary btn-large" onClick={() => store.go('table')} data-testid="continue">
              Continue the tale · round {app.game.round}
            </button>
          </div>
        )}
        <div class="home-actions">
          <button class={`btn ${hasGame ? '' : 'btn-primary btn-large'}`} onClick={fresh} data-testid="new-game">
            Begin a new tale
          </button>
          <button class="btn" onClick={() => store.go('reference')}>
            Charts &amp; reference
          </button>
          <button class="btn" onClick={() => store.go('settings')}>
            Settings
          </button>
        </div>
        <p class="home-fine">
          An unofficial companion made by a fan. You need the Z-Man Games 2009 edition and its Book of Tales; this app never shows story text. Works offline; nothing leaves this device.
        </p>
      </div>
      {players.length > 0 && <span class="sr-only">Current characters: {players.map((p) => characterInfo(p.character).name).join(', ')}</span>}
      {dialog}
    </main>
  );
}
