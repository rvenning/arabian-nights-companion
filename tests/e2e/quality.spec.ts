// Layout, touch targets and offline use on every iPad project.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRIO, goToChart, seedGame } from './helpers';

async function auditTargets(page: Page, where: string) {
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, input, [role="tab"], [role="radio"], a[href]')) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width === 0 || style.visibility === 'hidden' || style.display === 'none') continue;
      if (r.width < 44 || r.height < 44) out.push(`${el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  });
  expect(small, `touch targets under 44 px on ${where}`).toEqual([]);
}

async function noSideScroll(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `horizontal overflow on ${where}`).toBeLessThanOrEqual(1);
}

test('every screen keeps touch targets at 44 px or more and never scrolls sideways', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await auditTargets(page, 'home');
  await page.getByTestId('new-game').click();
  await auditTargets(page, 'setup');
  await noSideScroll(page, 'setup');

  await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, skills: { Piety: 'master', Luck: 'talent', Wisdom: 'talent' } }, ...TRIO.slice(1)]);
  await auditTargets(page, 'table');
  await noSideScroll(page, 'table');

  await page.getByTestId('begin-encounter').click();
  for (const tab of ['card', 'terrain', 'city', 'status', 'place', 'chart', 'matrix', 'paragraph']) {
    await page.getByTestId(`tab-${tab}`).click();
    await auditTargets(page, `source ${tab}`);
    await noSideScroll(page, `source ${tab}`);
  }
  await page.getByTestId('back').click();
  await goToChart(page, 4);
  await auditTargets(page, 'chart roll');
  await page.getByTestId('gem-4').click();
  await page.getByTestId('face-6').click();
  await auditTargets(page, 'reaction');
  await noSideScroll(page, 'reaction');
  await page.getByTestId('reaction-Pray').click();
  await page.getByTestId('i-am-reader').click();
  await auditTargets(page, 'reader check');
  await page.getByTestId('reader-done').click();
  await page.getByTestId('hand-back').click();
  await page.getByTestId('destiny-plus').click();
  await auditTargets(page, 'result');
  await noSideScroll(page, 'result');
  await page.getByTestId('finish-end-turn').click();
  await auditTargets(page, 'end turn');
  await noSideScroll(page, 'end turn');
  await page.getByTestId('finish-turn').click();

  await page.getByTestId('open-history').click();
  await auditTargets(page, 'history');
  await noSideScroll(page, 'history');
  await page.getByTestId('back').click();
  await page.getByTestId('open-reference').click();
  for (const t of ['charts', 'matrices', 'places', 'statuses', 'errata', 'about']) {
    await page.getByTestId(`ref-${t}`).click();
    await noSideScroll(page, `reference ${t}`);
  }
  await page.getByTestId('back').click();
  await page.getByTestId('open-settings').click();
  await auditTargets(page, 'settings');
});

test('works offline once installed', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit does not run service workers offline reliably; covered by Chromium');
  await page.goto('./');
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  // let the precache finish, then make sure the page is controlled
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tales of the Arabian Nights' })).toBeVisible();
  await seedGame(page, TRIO);
  await goToChart(page, 4);
  await page.getByTestId('gem-0').click();
  await page.getByTestId('face-1').click();
  await expect(page.getByTestId('subject')).toBeVisible();
  await context.setOffline(false);
});
