import { expect, test } from '@playwright/test';

import { APP, createIdea, expectNoErrors, ideal, signIn, USERS } from '../support';

/** Stage 8d: My ideas and the notification bell. */

test('My ideas lists the caller’s ideas and the ones they follow', async ({ page }) => {
  await signIn(page, USERS.staff);
  await page.getByRole('link', { name: 'My ideas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My ideas' })).toBeVisible();
  // Staff own many ideas on dev; the newest-updated page shows some.
  await expect(page.getByRole('article').first()).toBeVisible();
  await page.getByRole('link', { name: 'Following' }).click();
  await expect(page).toHaveURL(/tab=following/);
  await expectNoErrors(page);
});

test('the bell opens a notification', async ({ page, request }) => {
  const title = `E2E Smoke bell ${Date.now()}`;
  const id = await createIdea(request, title);
  await ideal(request, USERS.staff2, 'comment/create', { idea_id: id, body: 'Ding.' });

  await signIn(page, USERS.staff);
  // IdeaL sends in the background, after the comment commits.
  const notice = page.getByRole('button', { name: new RegExp(title) });
  await expect(async () => {
    await page.reload();
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(notice).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20000 });
  await notice.click();
  await expect(page).toHaveURL(`${APP}/ideas/${id}`);

  await ideal(request, USERS.staff, 'idea/withdraw', { id });
});
