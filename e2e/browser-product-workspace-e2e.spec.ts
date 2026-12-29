import { test, expect } from '@playwright/test';
import { registerAndConfirm } from './authentication';

test('authorized workspaces retain agreement intake and expose governed configuration', async ({
  page,
}) => {
  await page.goto('/start?advanced=1');
  await page.getByTestId('email').fill(`product-${Date.now()}@assurapay.test`);
  await page.getByTestId('display-name').fill('Product Owner');
  await registerAndConfirm(page);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await page.getByTestId('organization-name').fill('Product Test Organization');
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText(
    'Tenant founding succeeded',
  );
  const workspace = (
    await page.getByTestId('membership-workspace').innerText()
  ).trim();
  await page.getByTestId(`activate-${workspace}`).click();
  await expect(page.getByTestId('session-workspace')).toHaveText(workspace);
  await page.goto('/intelligence');
  await page.getByLabel('Upload an agreement text file').setInputFiles({
    name: 'procurement.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'Equipment delivery\nBuyer: Example Buyer\nSeller: Example Seller\nMilestone 1: Inspection | $500',
    ),
  });
  await expect(
    page.getByRole('textbox', { name: /Agreement text/ }),
  ).toHaveValue(/Equipment delivery/);
  await page.goto('/configuration');
  await expect(
    page.getByRole('navigation', { name: 'Configuration areas' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Workflow Studio', exact: true })
    .click();
  await expect(
    page.getByText('Independent release approval', { exact: true }),
  ).toBeVisible();
  await page.goto('/scenarios');
  await expect(page.getByRole('main')).toContainText('Synthetic');
  await expect(page.getByRole('main')).toContainText('UC002');
});
