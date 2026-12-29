import { expect, test } from '@playwright/test';

import { APP, expectNoErrors, signIn, USERS } from '../support';

/** Stage 8a: sign-in, the shell and the feed. */

test('a deep link survives signing in', async ({ page }) => {
  await page.goto(`${APP}/?stage=launched`);
  await expect(page).toHaveURL(/\/login\?redirect_to=%2F%3Fstage%3Dlaunched/);
  await signIn(page, USERS.staff, { go: false });
  await expect(page).toHaveURL(`${APP}/?stage=launched`);
  await expect(page.getByRole('heading', { level: 1, name: 'Staff Idea Board' })).toBeVisible();
});

test('staff filter and search the feed', async ({ page }) => {
  await signIn(page, USERS.staff);
  await expect(page.getByRole('heading', { level: 1, name: 'Staff Idea Board' })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('radio', { name: 'New' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Include hidden' })).toHaveCount(0);

  // A stage filter: the overdue fixture review shows its department.
  await page.getByRole('combobox', { name: 'Filter by stage' }).click();
  await page.getByRole('option', { name: 'Feasibility Review' }).click();
  await expect(page).toHaveURL(/stage=feasibility_review/);
  const wombat = page.getByRole('article').filter({ hasText: 'E2E Overdue wombat review' });
  await expect(wombat).toContainText('E2E Review Team A');

  // Searching on the feed keeps its filters, so clear them first.
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(`${APP}/`);

  // The top bar's search finds the quokka, best match first.
  await page.getByRole('searchbox', { name: 'Search the community' }).fill('quokka');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=quokka/);
  await expect(page.getByRole('radio', { name: 'Best match' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('article').first()).toContainText('E2E Quokka maker space');
  await expectNoErrors(page);
});

test('directors can include hidden ideas', async ({ page }) => {
  await signIn(page, USERS.director);
  await page.goto(`${APP}/?q=marmot&hidden=1`);
  const marmot = page.getByRole('article').filter({ hasText: 'E2E Hidden marmot idea' });
  await expect(marmot).toContainText('Hidden');
  await expect(page.getByRole('button', { name: 'Include hidden' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoErrors(page);
});

test('the theme can be dark, and stays so', async ({ page }) => {
  await signIn(page, USERS.staff);
  await page.getByRole('button', { name: /Account menu for/ }).click();
  await page.getByRole('menuitem', { name: 'Appearance' }).hover();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('the theme can be high contrast, and stays so', async ({ page }) => {
  await signIn(page, USERS.staff);
  await page.getByRole('button', { name: /Account menu for/ }).click();
  await page.getByRole('menuitem', { name: 'Appearance' }).hover();
  await page.getByRole('menuitemradio', { name: 'High contrast' }).click();
  await expect(page.locator('html')).toHaveClass(/\bcontrast\b/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bcontrast\b/);
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
});

test('matching the device follows its contrast setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', contrast: 'more' });
  await signIn(page, USERS.staff);
  await expect(page.locator('html')).toHaveClass(/\bcontrast\b/);
  await page.emulateMedia({ colorScheme: 'light', contrast: 'no-preference' });
  await expect(page.locator('html')).not.toHaveClass(/\bcontrast\b/);
});

test('users without IdeaL access are turned away', async ({ page }) => {
  await signIn(page, USERS.outsider);
  await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible();
});
