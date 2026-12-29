import { expect, test } from '@playwright/test';

import { createIdea, expectNoErrorsNext, ideal, NEXT, signInNext, USERS } from '../../support';

/** The next UI: My ideas, and the shell's bell scoped to IdeaL. */

test('My ideas lists the caller’s ideas and the ones they follow', async ({ page }) => {
  await signInNext(page, USERS.staff);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'My ideas' }).click();
  await expect(page).toHaveURL(`${NEXT}/my-ideas/submitted`);
  await expect(page.getByRole('heading', { level: 1, name: 'My ideas' })).toBeVisible();
  // Staff own fixture ideas: the quokka is one.
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'E2E Quokka maker space' })).toBeVisible();
  await page.getByRole('link', { name: 'Following' }).click();
  await expect(page).toHaveURL(`${NEXT}/my-ideas/following`);
  await expectNoErrorsNext(page);
});

test('the bell opens a notification', async ({ page, request }) => {
  const title = `E2E Smoke next bell ${Date.now()}`;
  const id = await createIdea(request, title);
  try {
    await ideal(request, USERS.staff2, 'comment/create', { idea_id: id, body: 'Ding.' });
    await signInNext(page, USERS.staff);
    // IdeaL sends in the background, after the comment commits; opening the bell reloads it.
    const notice = page.getByRole('menuitem', { name: new RegExp(title) });
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^Notifications/ }).click();
      await expect(notice).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20000 });
    await notice.click();
    await expect(page).toHaveURL(`${NEXT}/ideas/${id}`);
  } finally {
    await ideal(request, USERS.staff, 'idea/withdraw', { id });
  }
});
