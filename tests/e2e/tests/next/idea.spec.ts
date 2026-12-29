import { expect, test } from '@playwright/test';

import { createIdea, expectNoErrorsNext, ideal, NEXT, signInNext, USERS } from '../../support';

/** The next UI: the submit and edit form, and an idea's page. */

test('staff share an idea, discuss it and withdraw it', async ({ page }) => {
  const title = `E2E Smoke next idea ${Date.now()}`;
  await signInNext(page, USERS.staff);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Share an idea' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Share a new idea' })).toBeVisible();

  // Submit waits for the required fields, and says how many are left.
  const submit = page.getByRole('button', { name: 'Submit idea' });
  await expect(submit).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Fill in 4 more required fields to submit.')).toBeVisible();

  await page.getByLabel('Title').fill(title);
  await page.getByRole('combobox', { name: 'Category' }).selectOption('E2E Category');
  await page.getByLabel('Summary').fill('xy');
  await page.getByRole('combobox', { name: 'Area of impact' }).click();
  await page.getByRole('option', { name: 'System-wide' }).click();
  await expect(submit).not.toHaveAttribute('aria-disabled');

  // Too short: the summary says so, and the field does.
  await submit.click();
  await expect(page.getByRole('group', { name: 'Fix 1 problem before submitting' })).toContainText('Use at least 3 characters.');
  await page.getByLabel('Summary').fill('A smoke test of the next submit form.');
  await submit.click();

  await expect(page).toHaveURL(/\/ideas\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.locator('[aria-current="step"]')).toContainText('Submitted');

  await page.getByLabel('Add a comment…').fill('First thoughts.');
  await page.getByRole('button', { name: 'Post' }).click();
  const comment = page.getByRole('article', { name: 'Comment by E2E IdeaL Staff' });
  await expect(comment).toContainText('First thoughts.');
  await comment.getByRole('button', { name: 'Edit your comment' }).click();
  await page.getByLabel('Your comment').fill('Second thoughts.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(comment).toContainText('Second thoughts.');
  await expect(comment).toContainText('(edited)');
  await expectNoErrorsNext(page);

  await page.getByRole('button', { name: 'Withdraw idea' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
  await expect(page).toHaveURL(`${NEXT}/`);
});

test('authors edit their idea and attach a file', async ({ page, request }) => {
  const title = `E2E Smoke next edit ${Date.now()}`;
  const id = await createIdea(request, title);
  try {
    await signInNext(page, USERS.staff);
    await page.goto(`${NEXT}/ideas/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

    // A file, through odo-asset, then attached.
    await page.locator('input[type="file"]').setInputFiles({ name: 'smoke.txt', mimeType: 'text/plain', buffer: Buffer.from('Smoke.\n') });
    await expect(page.getByRole('heading', { name: 'Attachments (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download smoke.txt' })).toBeVisible();

    await page.getByRole('link', { name: 'Edit idea' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit idea' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Area of impact' })).toContainText('Main Street');
    await page.getByLabel('Summary').fill('Edited by the next UI smoke test.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(`${NEXT}/ideas/${id}`);
    await expect(page.getByText('Edited by the next UI smoke test.')).toBeVisible();
    await expectNoErrorsNext(page);
  } finally {
    await ideal(request, USERS.staff, 'idea/withdraw', { id });
  }
});

test("an idea's page shows its fields, progress and discussion", async ({ page }) => {
  await signInNext(page, USERS.staff);
  await page.goto(`${NEXT}/?q=quokka`);
  await page.getByRole('link', { name: 'E2E Quokka maker space' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Quokka maker space' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Workflow status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Details' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Discussion/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Support/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Follow' })).toBeVisible();
  // Not the author's: nothing to manage.
  await expect(page.getByRole('link', { name: 'Edit idea' })).toHaveCount(0);
  await expectNoErrorsNext(page);
});

test('an unknown idea is not found', async ({ page }) => {
  await signInNext(page, USERS.staff);
  await page.goto(`${NEXT}/ideas/999999999`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
