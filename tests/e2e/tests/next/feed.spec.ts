import { expect, test } from '@playwright/test';

import { expectNoErrorsNext, NEXT, signInNext, USERS } from '../../support';

/** The next UI (src/ui/ideal-next): sign-in, the frame and the feed. */

test('a deep link survives signing in', async ({ page }) => {
  await page.goto(`${NEXT}/?stage=launched`);
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2F%3Fstage%3Dlaunched/);
  await signInNext(page, USERS.staff, { go: false });
  await expect(page).toHaveURL(`${NEXT}/?stage=launched`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
});

test('staff filter and search the feed', async ({ page }) => {
  await signInNext(page, USERS.staff);
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Share an idea' })).toBeVisible();

  // A stage filter: the overdue fixture review shows its department.
  await page.getByRole('combobox', { name: 'Filter by stage' }).selectOption('Feasibility Review');
  await expect(page).toHaveURL(/stage=feasibility_review/);
  const wombat = page.getByRole('article').filter({ hasText: 'E2E Overdue wombat review' });
  await expect(wombat).toContainText('E2E Review Team A');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(`${NEXT}/`);

  // The top bar's search finds the quokka, best match first.
  await page.getByRole('searchbox', { name: 'Search ideas' }).fill('quokka');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=quokka/);
  await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('relevance');
  await expect(page.getByRole('article').first()).toContainText('E2E Quokka maker space');
  await expectNoErrorsNext(page);
});

test('on a phone the feed has its own search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInNext(page, USERS.staff);
  const search = page.getByRole('searchbox', { name: 'Search ideas' });
  await expect(search).toHaveCount(1);
  await search.fill('quokka');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=quokka/);
  await expect(page.getByRole('article').first()).toContainText('E2E Quokka maker space');
});

test('users without IdeaL access are turned away', async ({ page }) => {
  await signInNext(page, USERS.outsider);
  await expect(page.getByRole('heading', { name: "You don't have access to this page" })).toBeVisible();
});
