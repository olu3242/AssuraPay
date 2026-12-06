import { expect, test } from '@playwright/test';

test('invitation landing removes an invalid fragment and exposes no protected agreement or token', async ({
  page,
}) => {
  const capability = 'synthetic-invalid-capability-for-browser-rejection';
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/claim#' + capability);
  await expect(page).toHaveURL(/\/invitations\/claim$/);
  await expect(page.getByRole('status')).toContainText(
    'This invitation is unavailable',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'You’ve been invited to do business.',
  );
  await expect(
    page.getByRole('button', { name: 'Accept agreement version' }),
  ).toHaveCount(0);
  await expect(page.locator('.invitation-review')).toHaveCount(0);
  expect(requests.every((url) => !url.includes(capability))).toBe(true);
  expect(
    await page.locator('meta[name="referrer"]').getAttribute('content'),
  ).toBe('no-referrer');
  expect(errors).toEqual([]);
});

test('invitation landing fits required viewports and retains accessible controls with reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/invitations/claim');
    await expect(page.getByRole('status')).toContainText(
      'This invitation is unavailable',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `${width}px`,
    ).toBe(true);
    await expect(page.locator('header.app-navigation')).toHaveCount(1);
    await expect(page.locator('.invitation-landing')).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
      'BODY',
    );
  }
});

test('invitation sign-in preserves its permitted return path and persona', async ({
  page,
}) => {
  await page.goto('/auth/sign-in?next=/invitations/claim&persona=buyer');
  await expect(page.getByTestId('bootstrap-console')).toHaveAttribute(
    'data-persona',
    'buyer',
  );
  await expect(
    page.getByRole('link', { name: 'Return to invitation' }),
  ).toHaveAttribute('href', '/invitations/claim');
  await expect(page.getByTestId('email')).toBeVisible();
  await expect(page.getByTestId('sign-in')).toBeVisible();
});
