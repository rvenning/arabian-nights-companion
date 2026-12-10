// Player-visible checks for the fixes made after the December 2026 accuracy audit.
import { expect, test } from '@playwright/test';
import { TRIO, goToChart, seedGame } from './helpers';
import type { Page } from '@playwright/test';

async function storm(page: Page, conditions: Record<string, boolean>) {
  await seedGame(page, [{ ...TRIO[0]!, destiny: 9, conditions }, ...TRIO.slice(1)]);
  await goToChart(page, 4);
  await page.getByTestId('gem-4').click();
  await page.getByTestId('face-6').click();
}

test('Love Struck with Determined: Court stays compulsory and the panel says why', async ({ page }) => {
  await seedGame(page, [{ ...TRIO[0]!, conditions: { determined: true } }, ...TRIO.slice(1)]);
  await page.getByTestId('begin-encounter').click();
  await page.getByTestId('tab-status').click();
  await page.getByTestId('status-lovestruck').click();
  await page.getByTestId('face-1').click();
  await page.getByTestId('reaction-Court').click();
  await page.getByTestId('destiny-blank').click();
  await expect(page.getByTestId('result-paragraph')).toBeVisible();
  await expect(page.getByTestId('determined')).toHaveCount(0);
  await expect(page.getByTestId('determined-blocked')).toContainText('Love Struck requires Court');
});

test('Respected: Back from the second roll asks for its face again; the correction is explicit', async ({ page }) => {
  await storm(page, { respected: true });
  await page.getByTestId('reaction-Pray').click();
  await page.getByTestId('destiny-minus').click();
  await expect(page.getByTestId('result-paragraph')).toHaveText('702');
  await page.getByTestId('respected').click();
  await page.getByTestId('destiny-plus').click();
  await expect(page.getByTestId('result-paragraph')).toHaveText('704');
  await expect(page.getByTestId('respected')).toHaveCount(0);
  await expect(page.getByTestId('destiny-plus')).toHaveCount(0);
  // Mis-entered physical die: correct the entry without a new roll.
  await page.getByTestId('fix-reroll').click();
  await page.getByTestId('destiny-blank').click();
  await expect(page.getByTestId('result-paragraph')).toHaveText('703');
  // Back does not give Respected back: it asks for the re-roll's face.
  await page.getByTestId('back').click();
  await expect(page.getByText('Enter the re-roll')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Enter the re-roll')).toBeVisible();
  await page.getByTestId('destiny-plus').click();
  await expect(page.getByTestId('result-paragraph')).toHaveText('704');
  // Only the explicit correction restores the status.
  await page.getByTestId('remove-reroll').click();
  await expect(page.getByTestId('result-paragraph')).toHaveText('702');
  await expect(page.getByTestId('respected')).toBeVisible();
});

test('a shared chart asks which card before the die, and offers "not stated"', async ({ page }) => {
  await seedGame(page, TRIO);
  await goToChart(page, 85);
  await page.getByTestId('gem-0').click();
  await expect(page.getByTestId('face-1')).toBeDisabled();
  await expect(page.getByTestId('noun-unknown')).toBeVisible();
  await page.getByTestId('noun-Prophet').click();
  await page.getByTestId('face-1').click();
  await expect(page.getByTestId('subject')).toContainText('Prophet');
});

test('the table and the errata keep matrix paragraph numbers hidden until asked', async ({ page }) => {
  await storm(page, {});
  await page.getByTestId('reaction-Pray').click();
  await page.getByTestId('destiny-plus').click();
  await page.getByTestId('finish-encounter').click();
  const recent = page.locator('.recent');
  await expect(page.getByTestId('current-player')).toBeVisible();
  // The portrait layout leaves the Recent paragraphs panel out altogether.
  if (await recent.isVisible()) {
    await expect(recent).toContainText('Terrible Storm');
    expect(await recent.innerHTML()).not.toMatch(/\b704\b/);
    await page.getByTestId('reveal-recent').click();
    await expect(recent).toContainText('704');
  } else {
    expect(await recent.count()).toBe(1);
    expect(await recent.innerHTML()).not.toMatch(/\b704\b/);
  }

  await page.getByTestId('open-reference').click();
  await page.getByTestId('ref-errata').click();
  const errata = page.locator('.errata-list').first();
  expect(await errata.innerHTML()).not.toMatch(/\b(2058|2059|1004|1005)\b/);
  await expect(errata).toContainText('Bloodthirsty');
  await page.getByTestId('show-errata-numbers').click();
  await expect(errata).toContainText('2059');
  await expect(page.locator('.errata-list').nth(1)).toContainText('Book of Tales page 127');
});

test('an Envious traveller cannot declare victory and is told why', async ({ page }) => {
  await seedGame(page, [{ ...TRIO[0]!, conditions: { envious: true } }, ...TRIO.slice(1)]);
  await expect(page.getByTestId('declare-victory')).toBeDisabled();
  await expect(page.getByTestId('victory-why')).toContainText('Envious');
});

test('declaring victory asks the table to check the conditions the companion cannot see', async ({ page }) => {
  await seedGame(page, TRIO);
  await page.getByTestId('declare-victory').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('survived');
  await expect(dialog).toContainText('secret goal');
  await expect(dialog).toContainText('On Pilgrimage');
  await page.getByTestId('confirm').click();
  await expect(page.getByRole('status').filter({ hasText: 'Final round' })).toBeVisible();
});

test('Bantus shows the printed card wording', async ({ page }) => {
  await seedGame(page, TRIO);
  await page.getByTestId('play-city').click();
  await page.getByTestId('city-Bantus').click();
  await page.getByTestId('face-5').click();
  await expect(page.getByTestId('city-result')).toContainText('Lose any statuses you wish');
  await page.getByTestId('city-done').click();
  await page.getByTestId('play-city').click();
  await page.getByTestId('city-Bantus').click();
  await page.getByTestId('face-3').click();
  await expect(page.getByTestId('city-result')).toContainText('Improve one of your Talent skills to Master');
});
