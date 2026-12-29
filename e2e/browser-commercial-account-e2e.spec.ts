import { registerAndConfirm } from './authentication';
import { expect, test } from '@playwright/test';

for (const [view, size] of [
  ['buyer', { width: 1440, height: 900 }],
  ['seller', { width: 390, height: 844 }],
] as const) {
  test(`guided ${view} account, role home and switching preserve authority`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto(`/start?role=${view}`);
    await page
      .getByTestId('email')
      .fill(`guided-${view}-${Date.now()}@assurapay.test`);
    await page.getByTestId('display-name').fill(`Guided ${view}`);
    await registerAndConfirm(page);
    await expect(page.getByTestId('sign-in')).toBeVisible();
    await page.getByTestId('sign-in').click();
    await expect(page.getByTestId(`choose-${view}`)).toBeChecked();
    await page
      .getByTestId('organization-name')
      .fill(`Guided ${view} workspace`);
    await page.getByTestId('create-workspace').click();
    await expect(page).toHaveURL(new RegExp(`/workspace/${view}$`));
    await expect(page.getByTestId('commercial-access-pending')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: `Welcome to your ${view} workspace` }),
    ).toBeVisible();
    await expect(page.getByTestId('workspace-switcher-select')).toBeVisible();
    const session = (await (
      await page.request.get('/api/v1/auth/session')
    ).json()) as { activeWorkspaceId: string; userId: string };
    const permissions = async () => {
      const { assertion } = (await (
        await page.request.post('/api/v1/auth/assertion', {
          data: { workspaceId: session.activeWorkspaceId },
        })
      ).json()) as { assertion: string };
      const response = await page.request.get('/api/v1/me/permissions', {
        headers: { 'x-assurapay-identity-assertion': assertion },
      });
      expect(response.ok()).toBe(true);
      return (await response.json()).permissionKeys as string[];
    };
    const before = await permissions();
    expect(before).not.toContain('payment-instructions:submit');
    expect(before).not.toContain('authorization-decisions:approve');
    expect(before).not.toContain('completion-certificates:issue');
    const other = view === 'buyer' ? 'seller' : 'buyer';
    await page.getByRole('link', { name: `Switch to ${other}` }).click();
    await expect(page.getByTestId(`choose-${other}`)).toBeChecked();
    await page.getByTestId(`open-${session.activeWorkspaceId}`).click();
    await expect(page).toHaveURL(new RegExp(`/workspace/${other}$`));
    await expect(
      page.getByRole('heading', { name: `Welcome to your ${other} workspace` }),
    ).toBeVisible();
    expect(await permissions()).toEqual(before);
    await page.getByRole('button', { name: /Navigate/ }).click();
    const navigation = page.getByRole('navigation', { name: 'Application' });
    await expect(
      navigation.getByRole('link', { name: 'Workspace home' }),
    ).toHaveAttribute('href', `/workspace/${other}`);
    await expect(
      navigation.getByRole('link', { name: 'Payment status' }),
    ).toBeVisible();
    await navigation.getByRole('link', { name: 'Agreements' }).click();
    await expect(page).toHaveURL(/\/contracts$/);
    await expect(page.getByTestId('new-agreement')).toContainText(
      other === 'buyer' ? 'Buyer home' : 'Seller home',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto('/start');
    await expect(page.getByTestId(`choose-${other}`)).toBeChecked();
    await page.getByTestId('sign-out').click();
    await expect(page).toHaveURL(/\/auth\/sign-in$/);
    await expect(page.getByTestId('sign-in')).toBeVisible();
  });
}

test('five role lenses share one sandbox and never call monetary APIs', async ({
  page,
}) => {
  const apiMutations: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/') && request.method() !== 'GET')
      apiMutations.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const sandbox = page.getByTestId('commitment-sandbox');
  const role = sandbox.getByLabel('Interactive role lens');
  await expect(role.locator('option')).toHaveCount(5);
  await sandbox.locator('summary').click();
  await role.selectOption('Finance Teams');
  await expect(
    sandbox.getByRole('button', { name: 'Simulate release authorization' }),
  ).toBeDisabled();
  await role.selectOption('Buyers');
  await expect(
    sandbox.getByRole('button', { name: 'Approve sample delivery evidence' }),
  ).toBeDisabled();
  for (const box of await sandbox.getByRole('checkbox').all())
    await box.check();
  await sandbox
    .getByRole('button', { name: 'Approve sample delivery evidence' })
    .click();
  await expect(sandbox.getByText('Sample evidence accepted')).toBeVisible();
  await role.selectOption('Finance Teams');
  await sandbox
    .getByRole('button', { name: 'Simulate release authorization' })
    .click();
  await role.selectOption('Institutions');
  await expect(sandbox).toContainText('sample attestation prepared');
  await expect(sandbox).toContainText('No funds are transferred');
  await role.selectOption('Sellers');
  await sandbox.getByRole('button', { name: 'Clear sample evidence' }).click();
  await role.selectOption('Finance Teams');
  await expect(
    sandbox.getByRole('button', { name: 'Simulate release authorization' }),
  ).toBeDisabled();
  await role.selectOption('Enterprises');
  await sandbox.getByRole('button', { name: 'Reopen sample terms' }).click();
  await role.selectOption('Buyers');
  await expect(sandbox.getByRole('checkbox').first()).toBeDisabled();
  await sandbox.getByRole('button', { name: 'Reset sandbox' }).click();
  await expect(sandbox.getByRole('checkbox').first()).toBeEnabled();
  expect(apiMutations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
