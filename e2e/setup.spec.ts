import { expect, test, type Page } from '@playwright/test';
import { registerAndConfirm } from './authentication';

async function setupOwner(page: Page) {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const name = `Setup Owner ${suffix}`;
  const email = `setup-${suffix}@assurapay.test`;
  await page.goto('/start?advanced=1');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('display-name').fill(name);
  await registerAndConfirm(page);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await page.getByTestId('organization-name').fill(`Setup Company ${suffix}`);
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText(
    'Tenant founding succeeded',
  );
  const workspaceId = (
    await page.getByTestId('membership-workspace').innerText()
  ).trim();
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page.getByTestId('session-workspace')).toHaveText(workspaceId);
  return { email, workspaceId, suffix };
}

async function assertion(page: Page, workspaceId?: string) {
  const response = await page.request.post('/api/v1/auth/assertion', {
    data: workspaceId ? { workspaceId } : {},
  });
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { assertion: string };
  return { 'x-assurapay-identity-assertion': body.assertion };
}

test.describe('organization setup: persisted administration with bounded authority', () => {
  test('protects Setup before disclosing administration context', async ({
    page,
  }) => {
    await page.goto('/setup/security');
    await expect(page).toHaveURL(/\/auth\/sign-in/);
    await expect(page.getByTestId('organization-setup')).toHaveCount(0);
  });

  test('finds setup areas, persists a company draft and preserves independent approval', async ({
    page,
  }) => {
    const owner = await setupOwner(page);
    await page.goto('/setup');
    await expect(page.getByTestId('setup-context')).toContainText(
      `Setup Company ${owner.suffix}`,
    );
    const navigation = page.getByRole('navigation', {
      name: 'Setup areas',
      exact: true,
    });
    await page
      .getByRole('searchbox', { name: 'Quick Find Setup' })
      .fill('users');
    await expect(
      navigation.getByRole('link', { name: 'Users & Access' }),
    ).toBeVisible();
    await expect(
      navigation.getByRole('link', { name: 'Company Settings' }),
    ).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Quick Find Setup' }).fill('');
    await navigation.getByRole('link', { name: 'Company Settings' }).click();

    const versionName = `Company information ${owner.suffix}`;
    await page.getByLabel('Version name', { exact: true }).fill(versionName);
    await page
      .locator('#config-businessName')
      .fill(`Persisted Company ${owner.suffix}`);
    // Blank optional company/contact/address fields must remain optional, including on older payloads.
    await expect(page.locator('#config-legalName')).not.toHaveAttribute(
      'required',
    );
    await expect(page.locator('#config-address-line1')).not.toHaveAttribute(
      'required',
    );
    await page.getByRole('button', { name: 'Save draft version' }).click();
    await expect(page.getByRole('status')).toContainText('Draft recorded');
    await page.reload();
    const version = page.locator('.configuration-record').filter({
      has: page.getByRole('heading', { name: versionName, exact: true }),
    });
    await expect(version).toContainText('Draft');
    for (const action of ['validate', 'simulate', 'review']) {
      await version.getByRole('button', { name: action, exact: true }).click();
    }
    await expect(version).toContainText('Review');
    await expect(
      version.getByRole('button', { name: 'approve', exact: true }),
    ).toHaveCount(0);

    const response = await page.request.get('/api/v1/configurations', {
      headers: await assertion(page, owner.workspaceId),
    });
    expect(response.ok()).toBe(true);
    const versions = (await response.json()) as {
      id: string;
      name: string;
      payload: Record<string, unknown>;
    }[];
    const saved = versions.find((row) => row.name === versionName)!;
    expect(saved.payload.businessName).toBe(
      `Persisted Company ${owner.suffix}`,
    );
    expect(saved.payload).not.toHaveProperty('address');
    expect(saved.payload).not.toHaveProperty('legalName');
    const refused = await page.request.post(
      `/api/v1/configurations/${saved.id}/approve`,
      { headers: await assertion(page, owner.workspaceId), data: {} },
    );
    expect(refused.status()).toBe(403);

    await page.goto('/setup/audit');
    await expect(page.getByRole('table')).toContainText(saved.id);
    await expect(page.getByRole('table')).toContainText('ConfigurationDrafted');
  });

  test('reads the actual member roster without granting platform credential access', async ({
    page,
  }) => {
    const owner = await setupOwner(page);
    await page.goto('/setup/users');
    const members = page.getByRole('table');
    // A new canonical identity's persisted display name is its verified provider email.
    await expect(members).toContainText(owner.email);
    await expect(members).toContainText('WORKSPACE ADMINISTRATOR');
    await page.getByText('Assign a governed role', { exact: true }).click();
    await expect(page.getByLabel('Active workspace member')).toContainText(
      owner.email,
    );
    await expect(
      page
        .getByRole('navigation', { name: 'Setup areas' })
        .getByRole('link', { name: 'Security & Credentials' }),
    ).toHaveCount(0);
    await page.goto('/setup/security');
    await expect(page.getByRole('status')).toContainText(
      'does not permit this setup area',
    );
    await expect(page.getByText('Manage credentials securely')).toHaveCount(0);
    const inventory = await page.request.get('/api/v1/setup/platform', {
      headers: await assertion(page),
    });
    expect(inventory.status()).toBe(403);
    await page.goto('/setup/integrations');
    await expect(
      page.getByRole('heading', { name: 'Workspace integration policy' }),
    ).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByText('Manage credentials securely')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole('searchbox', { name: 'Quick Find Setup' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
});
