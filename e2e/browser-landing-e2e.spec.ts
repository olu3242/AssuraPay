import { expect, test } from '@playwright/test';
test('preserves the master brand and accurately labels the product illustration', async ({
  page,
}) => {
  await page.goto('/pilot');
  await expect(page.locator('header.conversion-nav')).toBeVisible();
  const symbol = page.locator('.conversion-brand img');
  expect(
    await symbol.evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBeGreaterThan(0);
  await expect(
    page.getByText(
      'Product illustration · No live transaction or customer data',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Log in', exact: true }).first(),
  ).toHaveAttribute('href', '/auth/sign-in');
  const tokens = await page.evaluate(() =>
    ['--ap-blue', '--ap-navy'].map((name) =>
      getComputedStyle(document.documentElement).getPropertyValue(name),
    ),
  );
  for (const token of tokens) expect(token.trim()).not.toBe('');
});
