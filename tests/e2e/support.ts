import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** Where the UI is served (k8s/services/ui-ideal, IDEAL_BASE_PATH). */
export const APP = '/ideal';

export type TestUser = { username: string; password: string };

const user = (username: string): TestUser => ({ username, password: 'test123!' });

/** The fixture users (tests/fixtures/odo-registration/001_e2e_users.sql). */
export const USERS = {
  staff: user('e2e.ideal.staff'),
  staff2: user('e2e.ideal.staff2'),
  director: user('e2e.ideal.director'),
  admin: user('e2e.ideal.admin'),
  /** A member of review team A (tests/fixtures/002_e2e_review.sql). */
  reviewer: user('e2e.ideal.reviewer'),
  /** An Odo user with no IdeaL role. */
  outsider: user('e2e.odo.staff'),
};

/**
 * Sign in on the sign-in page, which the page is on already or is sent
 * to. Where SSO is configured (dev has MockSAML), the username form is
 * behind a link.
 */
export async function signIn(page: Page, as: TestUser, { go = true } = {}): Promise<void> {
  if (go) await page.goto(`${APP}/login`);
  const local = page.getByRole('button', { name: 'Sign in with a username and password' });
  const field = page.getByLabel('Username');
  await local.or(field).first().waitFor();
  if (await local.isVisible()) await local.click();
  await field.fill(as.username);
  await page.getByLabel('Password').fill(as.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Nothing on the page reports a failure: no error page, no error toast. */
export async function expectNoErrors(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Couldn’t load this' })).toHaveCount(0);
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
}

/** An API access token for `as`, for arranging data outside the UI. */
export async function apiToken(request: APIRequestContext, as: TestUser): Promise<string> {
  const resp = await request.post('/api/v1/odo/auth/login', {
    data: { username: as.username, password: as.password },
  });
  expect(resp.ok(), `API login as ${as.username}`).toBeTruthy();
  return (await resp.json()).access_token;
}

/**
 * A new idea by staff, in the fixture category, at the demo tree's main
 * branch (tests/integration's new_idea); its id.
 */
export async function createIdea(request: APIRequestContext, title: string): Promise<number> {
  const token = await apiToken(request, USERS.staff);
  const resp = await request.post('/api/v1/ideal/idea/create', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      title,
      summary: 'Made by the UI smoke tests.',
      category_id: 940001,
      impact_org_unit: '5eed0000-0000-4000-a000-000000000204',
    },
  });
  expect(resp.ok(), `create ${title}`).toBeTruthy();
  return (await resp.json()).id;
}

/** Call an IdeaL endpoint as `as`; its response. */
export async function ideal<T>(
  request: APIRequestContext,
  as: TestUser,
  endpoint: string,
  body: unknown,
): Promise<T> {
  const token = await apiToken(request, as);
  const resp = await request.post(`/api/v1/ideal/${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: body,
  });
  expect(resp.ok(), `${endpoint} as ${as.username}`).toBeTruthy();
  return resp.json();
}

/**
 * Where the next UI is served (k8s/services/ui-ideal-next, IDEAL_NEXT_BASE_PATH): the
 * one built on odo-ui-shell, whose specs are in tests/next/.
 */
export const NEXT = '/ideal-next';

/**
 * Sign in to the next UI on odo-ui-shell's sign-in page, which the page is on already
 * or is sent to. The form is the same as the current UI's; the page's path differs.
 */
export async function signInNext(page: Page, as: TestUser, { go = true } = {}): Promise<void> {
  if (go) await page.goto(`${NEXT}/sign-in`);
  const local = page.getByRole('button', { name: 'Sign in with a username and password' });
  const field = page.getByLabel('Username');
  await local.or(field).first().waitFor();
  if (await local.isVisible()) await local.click();
  await field.fill(as.username);
  await page.getByLabel('Password').fill(as.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

/** Nothing in the next UI reports a failure: no error page, no error toast. */
export async function expectNoErrorsNext(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0);
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
}
