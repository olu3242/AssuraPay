import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { registerAndConfirm } from './authentication';

async function recoveryLink(email: string, applicationOrigin: string): Promise<string> {
  const mailbox = process.env.ASSURAPAY_E2E_MAILPIT_URL!;
  let found: string | undefined;
  await expect.poll(async () => {
    const response = await fetch(`${mailbox}/api/v1/search?query=${encodeURIComponent('to:' + email)}`);
    if (!response.ok) throw new Error('RECOVERY_TEST_MAILBOX_UNAVAILABLE');
    const body = await response.json() as { messages?: { ID: string }[] };
    for (const row of body.messages ?? []) {
      const message = await fetch(`${mailbox}/api/v1/message/${encodeURIComponent(row.ID)}`).then(r => r.json()) as { Text?: string; HTML?: string };
      const links = `${message.Text ?? ''} ${message.HTML ?? ''}`.match(/https?:\/\/[^\s<>"']+/g) ?? [];
      for (const link of links) {
        const url = new URL(link.replaceAll('&amp;', '&'));
        if (url.origin === applicationOrigin && url.pathname === '/auth/recovery' && new URLSearchParams(url.hash.slice(1)).has('token_hash')) found = url.href;
      }
    }
    return Boolean(found);
  }, { timeout: 60000, message: 'Supabase must deliver an actual one-time recovery email' }).toBe(true);
  return found!;
}

test('AC03: real recovery email, one-time reset, canonical identity and durable session revocation', async ({ page, baseURL }) => {
  const email = `recovery-${Date.now()}-${randomBytes(4).toString('hex')}@assurapay.test`;
  await page.goto('/start?advanced=1');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('display-name').fill('Recovery test owner');
  await registerAndConfirm(page);
  const oldPassword = await page.getByTestId('password').inputValue();
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-user')).not.toBeEmpty();
  const originalUser = await page.getByTestId('session-user').innerText();
  const oldCookie = (await page.context().cookies()).find(row => row.name === 'assurapay_session')!;
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.getByTestId('recovery-email').fill(email);
  await page.getByTestId('recovery-submit').click();
  await expect(page.getByTestId('recovery-success')).toBeVisible();
  const link = await recoveryLink(email, new URL(baseURL!).origin);
  await page.goto(link);
  await expect(page.getByTestId('recovery-password')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  const newPassword = randomBytes(24).toString('base64url');
  await page.getByTestId('recovery-password').fill(newPassword);
  await page.getByTestId('recovery-confirmation').fill(newPassword);
  await page.getByTestId('recovery-submit').click();
  await expect(page.getByTestId('recovery-success')).toContainText('Password changed');
  const oldSession = await page.request.get('/api/v1/auth/session', { headers: { Cookie: 'assurapay_session=' + oldCookie.value } });
  expect(oldSession.status()).toBe(401);
  await page.goto(link);
  await page.getByTestId('recovery-password').fill(randomBytes(24).toString('base64url'));
  await page.getByTestId('recovery-confirmation').fill(await page.getByTestId('recovery-password').inputValue());
  await page.getByTestId('recovery-submit').click();
  await expect(page.getByTestId('recovery-error')).toBeVisible();
  await page.goto('/auth/sign-in');
  await page.getByTestId('email').fill(email); await page.getByTestId('password').fill(oldPassword);
  await page.getByTestId('sign-in').click(); await expect(page.getByTestId('outcome-error')).toBeVisible();
  await page.getByTestId('password').fill(newPassword); await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('choose-buyer')).toBeVisible();
  const restoredSession = await page.request.get('/api/v1/auth/session');
  expect(restoredSession.ok()).toBe(true);
  expect(await restoredSession.json()).toMatchObject({ userId: originalUser, status: 'ACTIVE' });
});

test('AC03: an absent or malformed recovery proof cannot open a reset form', async ({ page }) => {
  await page.goto('/auth/recovery#token_hash=invalid&type=recovery');
  await expect(page.getByTestId('recovery-error')).toBeVisible();
  await expect(page.getByTestId('recovery-submit')).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});
