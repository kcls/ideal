import { expect, test } from '@playwright/test';

import { APP, expectNoErrors, signIn, USERS } from '../support';

/** Stage 8d: the admin pages (read only, so repeated runs add nothing). */

test('admins reach categories, departments and settings', async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('menuitem', { name: 'Admin' }).click();
  await expect(page).toHaveURL(`${APP}/admin/categories`);
  await expect(page.getByRole('row').filter({ hasText: 'E2E Category' }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Departments' }).click();
  await expect(page.getByRole('region', { name: 'E2E Review Team A' })).toContainText('E2E IdeaL Reviewer');

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByLabel('Days for a feasibility review')).toBeVisible();
  await expectNoErrors(page);
});

test('directors have no admin pages', async ({ page }) => {
  await signIn(page, USERS.director);
  await page.goto(`${APP}/admin/categories`);
  await expect(page).toHaveURL(`${APP}/`);
});
