import { expect, test } from '@playwright/test';

import { NEXT, signInNext, USERS } from '../../support';

/** The next UI's settings: the device's display, and IdeaL's email preference. */

test('dark mode applies at once, and stays', async ({ page }) => {
  await signInNext(page, USERS.staff);
  await page.goto(`${NEXT}/settings/display`);
  await page.getByRole('radio', { name: /^Dark/ }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('the email preference is kept on the account', async ({ page }) => {
  await signInNext(page, USERS.staff);
  await page.goto(`${NEXT}/settings/notifications`);
  const email = page.getByRole('switch', { name: 'Email me as well' });
  await expect(email).toBeEnabled();
  const was = (await email.getAttribute('aria-checked')) === 'true';
  try {
    await email.click();
    await expect(page.getByRole('status')).toContainText('Saved');
    await page.reload();
    await expect(email).toHaveAttribute('aria-checked', String(!was));
  } finally {
    // Put it back as it was.
    await expect(email).toBeEnabled();
    if ((await email.getAttribute('aria-checked')) !== String(was)) {
      await email.click();
      await expect(email).toHaveAttribute('aria-checked', String(was));
      await expect(email).toBeEnabled();
    }
  }
});
