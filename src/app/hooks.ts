import { useEffect, useState } from 'preact/hooks';
import { store } from './store';
import type { AppState } from './store';

/** Subscribe a component to the app store. */
export function useApp(): AppState {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  return store.get();
}

/** True when motion should be reduced, from the setting or the system preference. */
export function useReducedMotion(): boolean {
  const { settings } = useApp();
  const [system, setSystem] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setSystem(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return settings.motion === 'reduced' || (settings.motion === 'system' && system);
}
