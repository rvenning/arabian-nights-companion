// Captures the main screens for review and for the README (npm run screenshots).
import { test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRIO, goToChart, scriptDice, seedGame } from './helpers';

const shot = (page: Page, name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });

for (const orientation of ['landscape', 'portrait'] as const) {
  test(`screens in ${orientation}`, async ({ page }) => {
    if (orientation === 'portrait') await page.setViewportSize({ width: 834, height: 1194 });
    await page.goto('./');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-01-home`);
    await page.getByTestId('new-game').click();
    await page.getByTestId('name-0').fill('Amir');
    await page.getByTestId('name-1').fill('Layla');
    await page.getByTestId('char-1-scheherazade').click();
    await page.getByTestId('seat-0').getByRole('button', { name: 'Deal 3 at random' }).click();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-02-setup`);

    await seedGame(page, [
      { name: 'Amir', character: 'aladdin', destiny: 9, skills: { Piety: 'master', Luck: 'talent', 'Weapon Use': 'talent' } },
      { name: 'Layla', character: 'scheherazade', destiny: 4, conditions: { respected: true } },
      { name: 'Tariq', character: 'sindbad', destiny: 2 },
      { name: 'Nadia', character: 'zumurrud', destiny: 0 },
    ], { diceMode: 'digital' });
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('totan-companion/v1')!);
      raw.settings.motion = 'full';
      localStorage.setItem('totan-companion/v1', JSON.stringify(raw));
    });
    await page.reload();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-03-table`);
    await page.getByTestId('begin-encounter').click();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-04-source`);
    await page.getByTestId('back').click();
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.waitForTimeout(300);
    await shot(page, `${orientation}-05-roll`);
    await scriptDice(page, [6]);
    await page.getByTestId('roll-d6').click();
    await page.waitForTimeout(450);
    await shot(page, `${orientation}-05b-rolling`);
    await page.getByTestId('subject').waitFor();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-06-reaction`);
    await page.getByTestId('reaction-Pray').click();
    await page.waitForTimeout(300);
    await shot(page, `${orientation}-07-reader`);
    await page.getByTestId('i-am-reader').click();
    await page.getByTestId('mark-704').click();
    await page.waitForTimeout(300);
    await shot(page, `${orientation}-08-reader-check`);
    await page.getByTestId('reader-done').click();
    await page.getByTestId('hand-back').click();
    await page.getByTestId('roll-instead').click();
    await scriptDice(page, [1]);
    await page.getByTestId('roll-destiny').click();
    await page.getByTestId('result-paragraph').waitFor();
    await page.waitForTimeout(900);
    await shot(page, `${orientation}-09-result`);
    await page.getByTestId('finish-end-turn').click();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-10-end-turn`);
    await page.getByTestId('finish-turn').click();
    await page.getByTestId('open-history').click();
    await page.waitForTimeout(400);
    await shot(page, `${orientation}-11-history`);
    await page.getByTestId('back').click();
    await page.getByTestId('open-reference').click();
    await page.getByTestId('ref-matrices').click();
    await page.waitForTimeout(300);
    await shot(page, `${orientation}-12-reference`);
  });
}
