import { expect, test } from '@playwright/test';

import { APP, createIdea, expectNoErrors, signIn, USERS } from '../support';

/** Stage 8c: the review queue and an idea's review workspace. */

test("a reviewer's queue shows their team's overdue review", async ({ page }) => {
  await signIn(page, USERS.reviewer);
  await page.getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('menuitem', { name: 'Review queue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Review queue' })).toBeVisible();

  const row = page.getByRole('row').filter({ hasText: 'E2E Overdue wombat review' });
  await expect(row).toContainText('Overdue');
  await row.getByRole('link').click();
  await expect(page.getByText(/Private workspace/)).toBeVisible();

  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Feasibility' }).click();
  await expect(page.getByRole('heading', { name: 'Feasibility & Cost Summary' })).toBeVisible();
  await expectNoErrors(page);
});

test("a reviewer can't open another team's idea", async ({ page }) => {
  await signIn(page, USERS.reviewer);
  // The fixture review routed to team B (tests/fixtures/002_e2e_review.sql).
  await page.goto(`${APP}/review/940011`);
  await expect(page.getByRole('heading', { name: "You can't open this" })).toBeVisible();
});

test('staff have no review queue', async ({ page }) => {
  await signIn(page, USERS.staff);
  await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0);
  await page.goto(`${APP}/review`);
  await expect(page).toHaveURL(`${APP}/`);
});

test('a director routes a new idea, starts its review and closes it', async ({ page, request }) => {
  const title = `E2E Smoke review ${Date.now()}`;
  const id = await createIdea(request, title);
  await signIn(page, USERS.director);
  await page.goto(`${APP}/review/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

  const start = page.getByRole('button', { name: 'Start feasibility review' });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox', { name: 'E2E Review Team A' }).click();
  await page.getByRole('button', { name: 'Save routing' }).click();
  await expect(start).toBeEnabled();

  await start.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start feasibility review' }).click();
  const header = page.locator('header dl');
  await expect(header).toContainText('Feasibility Review');

  // Closing needs a public reason; the smoke test leaves no open idea.
  const close = 'Close — Referred Out';
  await page.getByRole('button', { name: close }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Reason, shown/).fill('Closed by the UI smoke tests.');
  await dialog.getByRole('button', { name: close }).click();
  await expect(header).toContainText('Closed — Referred Out');
  await expectNoErrors(page);
});
