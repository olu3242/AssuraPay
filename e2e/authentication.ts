import { randomBytes } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

/** Real email confirmation through a dedicated Supabase test project and Mailpit SMTP inbox. */
export async function registerAndConfirm(page: Page): Promise<void> {
  const mailbox = process.env.ASSURAPAY_E2E_MAILPIT_URL;
  const provider = process.env.ASSURAPAY_E2E_SUPABASE_URL;
  if (!mailbox || !provider) throw new Error('E2E_SUPABASE_AND_MAILPIT_CONFIGURATION_REQUIRED');
  const email = await page.getByTestId('email').inputValue();
  const password = randomBytes(24).toString('base64url');
  await page.getByTestId('password').fill(password);
  await page.getByTestId('register').click();
  await expect(page.getByTestId('verification-pending')).toBeVisible();
  let messageId: string | undefined;
  await expect.poll(async () => {
    const response = await fetch(`${mailbox}/api/v1/search?query=${encodeURIComponent('to:' + email)}`);
    if (!response.ok) throw new Error('E2E_MAILBOX_UNAVAILABLE');
    const body = await response.json() as { messages?: { ID: string }[] };
    messageId = body.messages?.[0]?.ID;
    return Boolean(messageId);
  }, { timeout: 60_000, message: 'Supabase must deliver the confirmation email' }).toBe(true);
  const message = await fetch(`${mailbox}/api/v1/message/${encodeURIComponent(messageId!)}`).then((response) => response.json()) as { Text?: string; HTML?: string };
  const links = `${message.Text ?? ''} ${message.HTML ?? ''}`.match(/https:\/\/[^\s<>"']+/g) ?? [];
  const link = links.map((value) => new URL(value.replaceAll('&amp;', '&'))).find((value) => value.origin === new URL(provider).origin && value.pathname === '/auth/v1/verify');
  if (!link) throw new Error('E2E_CONFIRMATION_LINK_MISSING');
  const confirmed = await fetch(link, { redirect: 'manual' });
  expect(confirmed.status).toBe(303);
  const location = confirmed.headers.get('location') ?? '';
  expect(location).not.toMatch(/[?#&]error=/);
  await page.getByTestId('password').fill(password);
}
