import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const KEY = 'totan-companion/v1';

export interface SeedPlayer {
  name: string;
  character: 'aladdin' | 'ali-baba' | 'maaruf' | 'scheherazade' | 'sindbad' | 'zumurrud';
  sex?: 'male' | 'female';
  destiny?: number;
  skills?: Record<string, 'talent' | 'master'>;
  conditions?: Record<string, boolean>;
}

const NO_CONDITIONS = { beastForm: false, envious: false, insane: false, griefStricken: false, wounded: false, crippled: false, respected: false, determined: false, sexChanged: false };

/** Start the app with a game already set up (bypassing Setup, which has its own test). */
export async function seedGame(page: Page, players: SeedPlayer[], extra: { diceMode?: 'digital' | 'physical' } = {}) {
  const state = {
    v: 1,
    events: [
      {
        type: 'gameStarted',
        id: 'seed-start',
        at: Date.now(),
        timeOfDay: 'morning',
        players: players.map((p, i) => ({
          id: `p${i + 1}`,
          name: p.name,
          character: p.character,
          startingSex: p.sex ?? (p.character === 'scheherazade' || p.character === 'zumurrud' ? 'female' : 'male'),
          destiny: p.destiny ?? 0,
          skills: p.skills ?? { Luck: 'talent', Piety: 'talent', Wisdom: 'talent' },
          conditions: { ...NO_CONDITIONS, ...p.conditions },
          skipNextTurn: false,
        })),
      },
    ],
    encounter: null,
    screen: 'table',
    playerScreen: null,
    settings: { sound: false, diceMode: extra.diceMode ?? 'physical', motion: 'reduced' },
  };
  await page.goto('./');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(state)] as const);
  await page.reload();
  await expect(page.getByTestId('current-player')).toHaveText(players[0]!.name);
}

export const TRIO: SeedPlayer[] = [
  { name: 'Amir', character: 'aladdin' },
  { name: 'Layla', character: 'scheherazade' },
  { name: 'Tariq', character: 'sindbad' },
];

/** Script the next digital dice (d6 values 1–6, Destiny faces -1/0/1). */
export async function scriptDice(page: Page, values: number[]) {
  await page.evaluate((v) => ((window as unknown as { __TOTAN_DICE__: number[] }).__TOTAN_DICE__ = [...v]), values);
}

export async function goToChart(page: Page, chart: number) {
  await page.getByTestId('begin-encounter').click();
  await page.getByTestId('tab-chart').click();
  for (const d of String(chart)) await page.getByTestId('chart-pad').getByRole('button', { name: d, exact: true }).click();
  await page.getByTestId('chart-pad-go').click();
}

export async function bodyText(page: Page) {
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ');
}
