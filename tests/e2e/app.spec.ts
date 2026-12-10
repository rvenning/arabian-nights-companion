import { expect, test } from '@playwright/test';
import { KEY, TRIO, bodyText, goToChart, scriptDice, seedGame } from './helpers';

test.describe('setup', () => {
  test('seats travellers, enforces the rules, and starts the tale', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('new-game').click();
    await page.getByTestId('start-game').click();
    await expect(page.getByRole('alert')).toContainText('needs a name');
    await expect(page.getByRole('alert')).toContainText('exactly 3');

    await page.getByTestId('name-0').fill('Amir');
    await page.getByTestId('name-1').fill('Layla');
    await page.getByTestId('char-1-scheherazade').click();
    for (const i of [0, 1]) {
      const seat = page.getByTestId(`seat-${i}`);
      for (const sk of ['Luck', 'Magic', 'Piety']) await seat.getByRole('button', { name: sk, exact: true }).click();
      // a fourth skill cannot be added
      await expect(seat.getByRole('button', { name: 'Wisdom', exact: true })).toBeDisabled();
    }
    // a character can only be taken once
    await expect(page.getByTestId('char-1-aladdin')).toBeDisabled();
    await page.getByTestId('add-seat').click();
    await page.getByTestId('name-2').fill('Tariq');
    await page.getByTestId('seat-2').getByRole('button', { name: 'Deal 3 at random' }).click();
    await page.getByTestId('start-game').click();

    await expect(page.getByTestId('current-player')).toHaveText('Amir');
    await expect(page.getByTestId('reader')).toHaveText('Layla');
    await expect(page.getByTestId('matrix-reader')).toHaveText('Tariq');
  });
});

test.describe('the rulebook worked example (p.10)', () => {
  test('chart 4, die 6, gem 4, 9 Destiny → Terrible Storm, Pray → 702/703/704, with no spoilers', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9 }, ...TRIO.slice(1)], { diceMode: 'digital' });
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await scriptDice(page, [6]);
    await page.getByTestId('roll-d6').click();
    await expect(page.getByTestId('subject')).toHaveText('Terrible Storm');
    await expect(page.getByTestId('calc')).toContainText('= 12');
    // Before the reaction is chosen, none of the matrix paragraphs may appear.
    const before = await bodyText(page);
    for (const p of ['703', '2171', '701', '2174', '2183', '713', '2189', '699']) expect(before).not.toContain(p);

    await page.getByTestId('reaction-Pray').click();
    await expect(page.getByTestId('chosen-reaction')).toHaveText('Pray');
    expect(await bodyText(page)).not.toContain('703');

    for (const [face, para] of [[-1, '702'], [0, '703'], [1, '704']] as const) {
      await scriptDice(page, [face]);
      await page.getByTestId('roll-destiny').click();
      await expect(page.getByTestId('result-paragraph')).toHaveText(para);
      await expect(page.getByTestId('result-how')).toContainText('base 703');
      if (face !== 1) await page.getByTestId('back').click();
    }
    await page.getByTestId('finish-encounter').click();
    await expect(page.getByTestId('toast')).toContainText('704');
    await page.getByTestId('open-history').click();
    await expect(page.getByTestId('history-list')).toContainText('Terrible Storm');
    // Paragraph numbers stay hidden until the Reader asks (they would teach the matrix).
    await expect(page.getByTestId('history-list')).not.toContainText('704');
    await page.getByTestId('show-paragraphs').click();
    await expect(page.getByTestId('history-list')).toContainText('704');
  });

  test('physical dice give the same answer', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9 }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await page.getByTestId('destiny-minus').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('702');
  });

  test('Destiny Point bonus boundaries reach the chart cap', async ({ page }) => {
    for (const [dp, total] of [
      [2, '10'],
      [3, '11'],
      [4, '11'],
      [5, '12'],
    ] as const) {
      await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: dp }, ...TRIO.slice(1)]);
      await goToChart(page, 4);
      await page.getByTestId('gem-4').click();
      await page.getByTestId('face-6').click();
      await expect(page.getByTestId('calc')).toContainText(`= ${total}`);
    }
  });
});

test.describe('Master skills (rulebook p.13)', () => {
  test('the Reader checks three paragraphs; one listing lets the player skip the roll', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, skills: { Piety: 'master', Luck: 'talent', Wisdom: 'talent' } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await expect(page.getByRole('heading', { name: /Pass the iPad to Layla/ })).toBeVisible();
    expect(await bodyText(page)).not.toContain('703');
    await page.getByTestId('i-am-reader').click();
    await expect(page.getByTestId('mark-702')).toBeVisible();
    await page.getByTestId('mark-704').click();
    await page.getByTestId('reader-done').click();
    await page.getByTestId('hand-back').click();
    // the single listing stays hidden from the player
    expect(await bodyText(page)).not.toMatch(/70[234]/);
    await page.getByTestId('use-master').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('704');
    await expect(page.getByTestId('result-how')).toContainText('Master skill (Piety)');
  });

  test('when nothing is listed the player rolls as usual', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, skills: { Piety: 'master', Luck: 'talent', Wisdom: 'talent' } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await page.getByTestId('i-am-reader').click();
    await page.getByTestId('reader-done').click();
    await page.getByTestId('hand-back').click();
    await page.getByTestId('destiny-blank').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('703');
  });

  test('several listings are offered as a choice', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, skills: { Piety: 'master', Luck: 'talent', Wisdom: 'talent' } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await page.getByTestId('i-am-reader').click();
    await page.getByTestId('mark-702').click();
    await page.getByTestId('mark-703').click();
    await page.getByTestId('reader-done').click();
    await page.getByTestId('hand-back').click();
    await page.getByTestId('master-703').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('703');
  });

  test('a Wounded player cannot use Magic at Master level', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, skills: { Magic: 'master', Luck: 'talent', Wisdom: 'talent' }, conditions: { wounded: true } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await expect(page.getByTestId('destiny-plus')).toBeVisible();
  });
});

test.describe('reaction rules', () => {
  test('Court needs the opposite sex; the table may override', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('begin-encounter').click();
    await page.getByTestId('tab-matrix').click();
    await page.getByRole('radio', { name: 'A', exact: true }).click();
    await page.getByRole('button', { name: 'Lonely', exact: true }).click();
    await page.getByRole('button', { name: 'Prince', exact: true }).click();
    const court = page.getByTestId('reaction-Court');
    await expect(court).toBeDisabled();
    await expect(court).toContainText('opposite sex');
    await page.getByTestId('override').click();
    await expect(court).toBeEnabled();
    await expect(court).toContainText('Table override');
  });

  test('Envious forces Rob when Rob is offered', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', conditions: { envious: true } }, ...TRIO.slice(1)]);
    await page.getByTestId('begin-encounter').click();
    await page.getByTestId('tab-matrix').click();
    await page.getByRole('radio', { name: 'D', exact: true }).click();
    await page.getByRole('button', { name: 'Mad', exact: true }).click();
    await page.getByRole('button', { name: 'Slave', exact: true }).click();
    await expect(page.getByTestId('reaction-Rob')).toBeEnabled();
    await expect(page.getByTestId('reaction-Aid')).toBeDisabled();
    // switching the status off at the table frees the choice
    await page.getByTestId('cond-envious').click();
    await expect(page.getByTestId('reaction-Aid')).toBeEnabled();
  });

  test('Imprisoned rolls the jailer on Matrix K', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('begin-encounter').click();
    await page.getByTestId('tab-status').click();
    await page.getByTestId('status-imprisoned').click();
    await page.getByTestId('face-4').click();
    await expect(page.getByTestId('subject')).toHaveText('Crafty Jailer');
  });

  test('Respected re-rolls the Destiny Die once; the second roll stands', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, conditions: { respected: true } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await page.getByTestId('destiny-minus').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('702');
    await page.getByTestId('respected').click();
    await page.getByTestId('destiny-plus').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('704');
    await expect(page.getByTestId('respected')).toHaveCount(0);
  });

  test('Determined rejects a paragraph and offers the other reactions', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9, conditions: { determined: true } }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await page.getByTestId('reaction-Pray').click();
    await page.getByTestId('destiny-blank').click();
    await page.getByTestId('determined').click();
    await expect(page.getByTestId('reaction-Pray')).toBeDisabled();
    await page.getByTestId('reaction-Wait').click();
    await page.getByTestId('destiny-blank').click();
    await expect(page.getByTestId('determined')).toHaveCount(0);
  });
});

test.describe('city cards and direct paths', () => {
  test('a city card result can lead straight into its encounter', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('play-city').click();
    await page.getByTestId('city-Adrianople').click();
    await page.getByTestId('face-6').click();
    await expect(page.getByTestId('city-result')).toContainText('Gain the skill Luck, then Encounter: Magnetic Mt. (Matrix N)');
    await page.getByTestId('city-encounter').click();
    await expect(page.getByTestId('subject')).toHaveText('Magnetic Mountain');
  });

  test('a paragraph and a Place of Power go straight to the result', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('begin-encounter').click();
    await page.getByTestId('tab-place').click();
    await page.getByTestId('place-Sepulchre of Solomon').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('1400');
    await page.getByTestId('back').click();
    await page.getByTestId('tab-paragraph').click();
    for (const d of '2557') await page.getByTestId('para-pad').getByRole('button', { name: d, exact: true }).click();
    await page.getByTestId('para-pad-go').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('2557');
    await expect(page.getByRole('status')).toContainText('2257');
  });

  test('a follow-up paragraph is recorded with the encounter', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('begin-encounter').click();
    await page.getByTestId('tab-paragraph').click();
    for (const d of '88') await page.getByTestId('para-pad').getByRole('button', { name: d, exact: true }).click();
    await page.getByTestId('para-pad-go').click();
    await page.getByTestId('add-followup').click();
    for (const d of '1234') await page.getByTestId('follow-pad').getByRole('button', { name: d, exact: true }).click();
    await page.getByTestId('follow-pad-go').click();
    await page.getByTestId('finish-encounter').click();
    await page.getByTestId('open-history').click();
    await expect(page.getByTestId('history-list')).toContainText('sent on to 1 more paragraph');
    await page.getByTestId('show-paragraphs').click();
    await expect(page.getByTestId('history-list')).toContainText('sent on to 1234');
  });
});

test.describe('turns, history and recovery', () => {
  test('ending, skipping and losing turns cycle correctly', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('end-turn').click();
    await page.getByTestId('finish-turn').click();
    await expect(page.getByTestId('current-player')).toHaveText('Layla');
    // Tariq will lose his next turn
    await page.getByTestId('party-p3').click();
    await page.getByTestId('skip-next').click();
    await page.getByTestId('save-player').click();
    await page.getByTestId('skip-turn').click();
    await page.getByTestId('confirm').click();
    await expect(page.getByTestId('current-player')).toHaveText('Amir');
    await page.getByTestId('open-history').click();
    await expect(page.getByTestId('history-list')).toContainText('Tariq lost a turn');
  });

  test('skills and Destiny edits are saved, undone and voided consistently', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('end-turn').click();
    await page.getByTestId('dp-stepper').getByRole('button', { name: /one more/ }).click();
    await page.getByTestId('dp-stepper').getByRole('button', { name: /one more/ }).click();
    await page.getByTestId('skill-Magic-talent').click();
    await page.getByTestId('skill-Luck-master').click();
    await page.getByTestId('skill-Piety-none').click();
    await page.getByTestId('finish-turn').click();
    await expect(page.getByTestId('party-p1')).toContainText('2 Destiny');

    // Undo only the turn change
    await page.getByTestId('undo').click();
    await page.getByTestId('confirm').click();
    await expect(page.getByTestId('current-player')).toHaveText('Amir');
    await expect(page.getByText('Luck · Master')).toBeVisible();
    await expect(page.getByText('Magic', { exact: true })).toBeVisible();

    // Void the Destiny change in the history: the total drops back
    await page.getByTestId('open-history').click();
    const dpLine = page.getByTestId('hist-entry').filter({ hasText: 'Destiny Points 0 → 2' });
    await dpLine.getByTestId('void').click();
    await page.getByTestId('confirm').click();
    await expect(dpLine).toHaveClass(/voided/);
    await page.getByTestId('back').click();
    await expect(page.getByTestId('party-p1')).toContainText('0 Destiny');
  });

  test('an encounter survives a reload mid-way', async ({ page }) => {
    await seedGame(page, [{ name: 'Amir', character: 'aladdin', destiny: 9 }, ...TRIO.slice(1)]);
    await goToChart(page, 4);
    await page.getByTestId('gem-4').click();
    await page.getByTestId('face-6').click();
    await expect(page.getByTestId('subject')).toHaveText('Terrible Storm');
    await page.reload();
    await expect(page.getByTestId('subject')).toHaveText('Terrible Storm');
    await page.getByTestId('reaction-Pray').click();
    await page.reload();
    await page.getByTestId('destiny-plus').click();
    await expect(page.getByTestId('result-paragraph')).toHaveText('704');
  });

  test('unreadable saved data is kept aside and the app still opens', async ({ page }) => {
    await page.goto('./');
    await page.evaluate((k) => localStorage.setItem(k, '{"v":1,"events":[{"type":"destinySet","playerId":"ghost","from":0,"to":3,"id":"x","at":1}]}'), KEY);
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('could not be read');
    const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('unreadable')).length);
    expect(kept).toBe(1);
  });

  test('a new game clears the table', async ({ page }) => {
    await seedGame(page, TRIO);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('clear-game').click();
    await page.getByTestId('confirm').click();
    await expect(page.getByTestId('new-game')).toBeVisible();
    await expect(page.getByTestId('continue')).toHaveCount(0);
  });
});
