import { expect, test } from '@playwright/test';
test('operational screens require a real session before rendering', async ({
  page,
}) => {
  for (const route of [
    '/contracts',
    '/performance-blueprint',
    '/settlement-execution',
    '/configuration',
    '/intelligence',
    '/scenarios',
    '/records/invoices/any-id',
  ]) {
    await page.goto(route);
    await expect(page).toHaveURL(/auth\/sign-in/);
    await expect(page.getByTestId('bootstrap-console')).toBeVisible();
    await expect(page.locator('header.app-navigation')).toHaveCount(0);
  }
});
test('unauthenticated mutations remain refused at the API boundary', async ({
  request,
}) => {
  const response = await request.post('/api/v1/contracts', {
    data: {
      contractNumber: 'DENIED',
      title: 'Unauthorized',
      contractType: 'PROCUREMENT',
    },
  });
  expect([401, 403]).toContain(response.status());
});
