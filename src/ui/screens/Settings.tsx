import { useApp } from '../../app/hooks';
import { store } from '../../app/store';
import type { Settings as S } from '../../app/store';
import type { DiceMode } from '../../engine/types';
import { ScreenHeader, Segmented, Toggle, useConfirm } from '../components/Controls';

export function Settings() {
  const app = useApp();
  const [dialog, ask] = useConfirm();
  const exportLog = () => {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), events: app.events }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `arabian-nights-game-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const reset = async () => {
    if (!(await ask({ title: 'Clear the game from this iPad?', body: 'The players and the whole history will be removed. Settings are kept.', confirm: 'Clear game', danger: true }))) return;
    store.newGame();
    store.go('home');
  };
  return (
    <main class="settings">
      <ScreenHeader title="Settings" onBack={() => store.go(app.events.length ? 'table' : 'home')} backLabel={app.events.length ? 'Table' : 'Home'} />
      <section class="panel settings-list">
        <div class="setting">
          <div>
            <b>Dice</b>
            <p class="hint">How dice start in each encounter. You can switch on any roll.</p>
          </div>
          <Segmented<DiceMode>
            label="Dice"
            value={app.settings.diceMode}
            options={[
              { value: 'digital', label: 'Roll on screen' },
              { value: 'physical', label: 'Table dice' },
            ]}
            onChange={(v) => store.setSettings({ diceMode: v })}
          />
        </div>
        <div class="setting">
          <div>
            <b>Sound</b>
            <p class="hint">A soft rattle for dice and a bell for the paragraph.</p>
          </div>
          <Toggle on={app.settings.sound} onChange={(v) => store.setSettings({ sound: v })} testid="sound">
            {app.settings.sound ? 'On' : 'Off'}
          </Toggle>
        </div>
        <div class="setting">
          <div>
            <b>Motion</b>
            <p class="hint">Dice tumble and screen transitions.</p>
          </div>
          <Segmented<S['motion']>
            label="Motion"
            value={app.settings.motion}
            options={[
              { value: 'system', label: 'As the iPad' },
              { value: 'full', label: 'Full' },
              { value: 'reduced', label: 'Reduced' },
            ]}
            onChange={(v) => store.setSettings({ motion: v })}
          />
        </div>
        <div class="setting">
          <div>
            <b>Game log</b>
            <p class="hint">Download the full history as a file.</p>
          </div>
          <button class="btn" onClick={exportLog} disabled={!app.events.length}>
            Export
          </button>
        </div>
        <div class="setting">
          <div>
            <b>Clear the game</b>
            <p class="hint">Removes the players and history from this iPad.</p>
          </div>
          <button class="btn btn-danger" onClick={reset} disabled={!app.events.length} data-testid="clear-game">
            Clear
          </button>
        </div>
      </section>
      <p class="hint center">Everything is stored on this device only. No accounts, no tracking. Version {__APP_VERSION__}.</p>
      {dialog}
    </main>
  );
}
