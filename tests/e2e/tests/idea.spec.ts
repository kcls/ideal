import { expect, test } from '@playwright/test';

import { APP, expectNoErrors, signIn, USERS } from '../support';

/** Stage 8b: the submit and edit form, and an idea's page. */

test('staff submit an idea, discuss it and withdraw it', async ({ page }) => {
  const title = `E2E Smoke idea ${Date.now()}`;
  await signIn(page, USERS.staff);
  await page.getByRole('link', { name: 'New idea' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Share a new idea' })).toBeVisible();

  // Nothing filled in: the form says what's missing.
  await page.getByRole('button', { name: 'Submit idea' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'required fields' })).toContainText('Title');

  await page.getByLabel('Title').fill(title);
  await page.getByRole('radio', { name: 'E2E Category' }).click();
  await page.getByLabel('Summary').fill('A smoke test of the submit form.');
  await page.getByRole('combobox', { name: 'Area of impact' }).click();
  await page.getByRole('option', { name: /^System-wide/ }).click();
  await page.getByRole('button', { name: 'Submit idea' }).click();

  await expect(page).toHaveURL(/\/ideas\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.locator('[aria-current="step"]')).toContainText('Submitted');

  await page.getByLabel('Add a comment…').fill('First thoughts.');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('article', { name: 'Comment by E2E IdeaL Staff' })).toContainText(
    'First thoughts.',
  );
  await expectNoErrors(page);

  await page.getByRole('button', { name: 'Withdraw idea' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
  await expect(page).toHaveURL(`${APP}/`);
});

test("an idea's page shows its fields, progress and discussion", async ({ page }) => {
  await signIn(page, USERS.staff);
  await page.goto(`${APP}/?q=quokka`);
  await page.getByRole('link', { name: 'E2E Quokka maker space' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Quokka maker space' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Workflow status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Discussion/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Support/ })).toBeVisible();
  // Staff don't moderate.
  await expect(page.getByRole('button', { name: 'Hide idea' })).toHaveCount(0);
  await expectNoErrors(page);
});

test('directors are offered moderation', async ({ page }) => {
  await signIn(page, USERS.director);
  await page.goto(`${APP}/?q=quokka`);
  await page.getByRole('link', { name: 'E2E Quokka maker space' }).click();
  await page.getByRole('button', { name: 'Hide idea' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Reason' })).toBeVisible();
  // Leave the fixture as it is.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
});

test('an unknown idea is not found', async ({ page }) => {
  await signIn(page, USERS.staff);
  await page.goto(`${APP}/ideas/999999999`);
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
});
