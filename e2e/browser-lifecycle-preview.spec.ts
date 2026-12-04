import { expect, test } from '@playwright/test';

test('workflow forms render and an unauthenticated mutation is refused', async ({ page }) => {
  await page.goto('/contracts');
  await expect(page.getByRole('heading', { level: 1, name: 'Agreements' })).toBeVisible();
  const form = page.getByTestId('action-create-contract');
  await form.getByLabel('Agreement number', { exact: false }).fill('PREVIEW-ONLY');
  await form.getByLabel('Agreement title', { exact: false }).fill('Unauthenticated preview');
  await form.getByLabel('Agreement type', { exact: false }).fill('PROCUREMENT');
  await form.getByRole('button', { name: 'Create an agreement' }).click();
  await expect(form.getByRole('alert')).toContainText('Sign in');
  await expect(form.getByTestId('action-success')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/workflow-agreements-preview.png', fullPage: true });
});

test('planning and financial forms expose structured inputs and explicit review', async ({ page }) => {
  await page.goto('/performance-blueprint');
  await page.getByLabel('Choose the next action').selectOption('completion-rules');
  await expect(page.getByTestId('action-completion-rules')).toBeVisible();
  await page.getByRole('group', { name: 'Completion criteria' }).getByRole('button', { name: 'Add entry' }).click();
  await expect(page.getByLabel('Criterion name', { exact: false })).toBeVisible();
  await page.goto('/settlement-execution');
  await page.getByLabel('Choose the next action').selectOption('submit-payment');
  await expect(page.getByLabel('I have reviewed the recipient', { exact: false })).not.toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/workflow-payment-mobile-preview.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
