import { useEffect } from 'preact/hooks';
import { useApp, useReducedMotion } from './app/hooks';
import { store } from './app/store';
import { City } from './ui/screens/City';
import { Encounter } from './ui/screens/Encounter';
import { History } from './ui/screens/History';
import { Home } from './ui/screens/Home';
import { PlayerPanel } from './ui/screens/PlayerPanel';
import { Reference } from './ui/screens/Reference';
import { Settings } from './ui/screens/Settings';
import { Setup } from './ui/screens/Setup';
import { Table } from './ui/screens/Table';

export function App() {
  const app = useApp();
  const reduced = useReducedMotion();
  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reduced);
  }, [reduced]);
  useEffect(() => {
    window.scrollTo(0, 0);
    const h = document.querySelector<HTMLElement>('main h1, main h2');
    h?.setAttribute('tabindex', '-1');
  }, [app.screen]);

  const hasGame = app.events.length > 0;
  let screen = app.screen;
  if ((screen === 'table' || screen === 'city' || screen === 'history') && !hasGame) screen = 'home';

  return (
    <div class={`app screen-${screen}`}>
      {app.recovery && (
        <div class="banner banner-ruby" role="alert">
          {app.recovery}
          <button class="btn btn-small" onClick={() => store.dismissRecovery()}>
            OK
          </button>
        </div>
      )}
      {screen === 'home' && <Home />}
      {screen === 'setup' && <Setup />}
      {screen === 'table' && <Table />}
      {screen === 'encounter' && <Encounter />}
      {screen === 'player' && <PlayerPanel />}
      {screen === 'history' && <History />}
      {screen === 'reference' && <Reference />}
      {screen === 'settings' && <Settings />}
      {screen === 'city' && <City />}
      <div class="toast-zone" aria-live="polite">
        {app.toast && (
          <div class="toast" key={app.toast.id} data-testid="toast">
            {app.toast.text}
          </div>
        )}
      </div>
    </div>
  );
}
