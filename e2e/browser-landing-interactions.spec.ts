import { expect, test } from '@playwright/test';
test('public outcomes support keyboard, pagination, theme persistence and mobile menu', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/pilot');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Do business',
  );
  const carousel = page.getByRole('region', { name: 'Customer outcomes' });
  await carousel.focus();
  await page.keyboard.press('End');
  await expect(carousel.getByRole('heading', { level: 2 })).toHaveText(
    'Know what you’re paying for.',
  );
  await page.keyboard.press('Home');
  await expect(carousel.getByRole('heading', { level: 2 })).toHaveText(
    'Get what you paid for.',
  );
  await carousel
    .getByRole('button', { name: 'Show Customer outcomes 2' })
    .click();
  await expect(carousel).toContainText('Deliver with payment confidence.');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.reload();
  await expect(page.locator('#assurapay-landing')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('.conversion-mobile-menu summary').click();
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'Log in' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).not.toBeVisible();
  expect(errors).toEqual([]);
});
test('public page fits every required viewport and keeps proprietary modules out of its response', async ({
  page,
}) => {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/pilot');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      String(width),
    ).toBe(true);
    expect(
      await page
        .locator('.conversion-nav')
        .locator('a:visible,button:visible,summary:visible')
        .evaluateAll((controls) =>
          controls.every((control) => {
            const bounds = control.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= innerWidth;
          }),
        ),
      `Header controls at ${width}px`,
    ).toBe(true);
    await expect(page.locator('header.app-navigation')).toHaveCount(0);
  }
  const html = await (await page.request.get('/')).text();
  for (const forbidden of [
    'COMMERCIAL_COMMITMENT_FLOW',
    'Agent Control Center',
    'Performance Assurance Gateway',
    'UC002',
    'CONFIGURED_',
  ])
    expect(html).not.toContain(forbidden);
  await page.screenshot({
    path: 'test-results/conversion-desktop.png',
    fullPage: true,
  });
});
test('pilot enquiry records a real accepted submission and requires consent', async ({
  page,
}) => {
  await page.goto('/pilot');
  await page
    .getByRole('link', { name: 'Book a demo', exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/contact/);
  await expect(page.getByLabel('I’m interested in')).toHaveValue('demo');
  await page.getByLabel('Your name').fill('Browser Test Buyer');
  await page
    .getByLabel('Work email')
    .fill('browser-' + Date.now() + '@example.test');
  await page
    .getByLabel('Business or organization')
    .fill('Synthetic Browser Company');
  await page
    .getByLabel('What would you like to achieve?')
    .fill('Synthetic qualification test, no payment');
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await expect(
    page.getByRole('button', { name: 'Send request' }),
  ).toBeEnabled();
  // A real human form has a minimum dwell time for spam protection.
  await page.waitForTimeout(1600);
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/public/leads') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send request' }).click();
  expect((await response).status()).toBe(202);
  await expect(page.getByRole('status')).toContainText(
    'recorded for qualification',
  );
});
test('analytics sends nothing before opt-in and only constrained events after opt-in', async ({
  page,
}) => {
  const events: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/public/conversions'))
      events.push(request.postData() ?? '');
  });
  await page.goto('/pilot');
  await page
    .getByRole('link', { name: 'Book a demo', exact: true })
    .first()
    .focus();
  expect(events).toEqual([]);
  await page.getByRole('checkbox', { name: /Allow anonymous/ }).check();
  await expect.poll(() => events.length).toBeGreaterThan(0);
  for (const event of events) {
    const payload = JSON.parse(event);
    expect(payload.consent).toBe(true);
    expect(Object.keys(payload).sort()).toEqual([
      'consent',
      'event',
      'path',
      'token',
    ]);
  }
});
