import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { registerAndConfirm } from './authentication';

test('resumes the requested Setup area only after sign-in and explicit workspace activation', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(180_000);
  // The journey sends real confirmation email and writes real identities, so certify it only
  // against the explicitly isolated loopback Auth/Mailpit/application harness.
  const isolated =
    process.env.ASSURAPAY_E2E_ISOLATED_AUTH === 'true' &&
    !process.env.VERCEL_ENV;
  for (const value of [
    baseURL,
    process.env.ASSURAPAY_E2E_SUPABASE_URL,
    process.env.ASSURAPAY_E2E_MAILPIT_URL,
  ]) {
    let url: URL;
    try {
      url = new URL(value ?? '');
    } catch {
      throw new Error('SETUP_RETURN_ISOLATED_AUTH_REQUIRED');
    }
    if (
      !isolated ||
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.username ||
      url.password
    )
      throw new Error('SETUP_RETURN_ISOLATED_AUTH_REQUIRED');
  }
  const suffix = randomUUID();
  const email = `setup-return-${suffix}@assurapay.test`;
  const organization = `Setup Return Company ${suffix}`;

  await page.goto('/setup/company');
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/auth/sign-in' &&
      url.searchParams.get('next') === '/setup/company',
  );
  await page.getByTestId('email').fill(email);
  await page.getByTestId('display-name').fill('Isolated setup return owner');
  await registerAndConfirm(page);
  const password = await page.getByTestId('password').inputValue();
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  const userId = (await page.getByTestId('session-user').innerText()).trim();
  // Sign-in does not choose an organization or manufacture an active workspace.
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/auth/sign-in' &&
      url.searchParams.get('next') === '/setup/company',
  );
  await expect(page.getByTestId('organization-setup')).toHaveCount(0);
  await page.getByTestId('organization-name').fill(organization);
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText(
    'Tenant founding succeeded',
  );
  const workspaceId = (
    await page.getByTestId('membership-workspace').innerText()
  ).trim();
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === '/setup/company' && url.search === '',
  );
  await expect(
    page.getByRole('heading', { name: 'Company Settings', exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('setup-context')).toContainText(organization);
  await expect(page.locator('#config-businessName')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('setup-context')).toContainText(organization);
  const session = await page.request.get('/api/v1/auth/session');
  expect(session.ok()).toBe(true);
  expect(await session.json()).toMatchObject({
    userId,
    status: 'ACTIVE',
    activeWorkspaceId: workspaceId,
  });
  await page.screenshot({
    path: info.outputPath('setup-company-return.png'),
    fullPage: true,
  });

  // A later expired/revoked session must recover the same destination without granting context.
  await page.goto('/start');
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('session-absent')).toBeVisible();
  await page.goto('/setup/company');
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/auth/sign-in' &&
      url.searchParams.get('next') === '/setup/company',
  );
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-user')).toHaveText(userId);
  await expect(page.getByTestId(`activate-${workspaceId}`)).toBeVisible();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/auth/sign-in' &&
      url.searchParams.get('next') === '/setup/company',
  );
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === '/setup/company' && url.search === '',
  );
  await expect(page.getByTestId('setup-context')).toContainText(organization);
});
