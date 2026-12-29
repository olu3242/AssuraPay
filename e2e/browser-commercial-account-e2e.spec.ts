import { registerAndConfirm } from './authentication';
import { expect, test } from '@playwright/test';

for (const [view, size] of [
  ['buyer', { width: 1440, height: 900 }],
  ['seller', { width: 1440, height: 900 }],
  ['buyer', { width: 390, height: 844 }],
  ['seller', { width: 390, height: 844 }],
  ['buyer', { width: 844, height: 390 }],
  ['seller', { width: 844, height: 390 }],
] as const) {
  test(`guided ${view} account at ${size.width}x${size.height}: role home and switching preserve authority`, async ({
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
    const home = page.getByTestId('commercial-home');
    await expect(home).toHaveAttribute('data-commercial-view', view);
    const steps = page.getByTestId(
      view === 'buyer' ? 'buyer-decision-path' : 'seller-delivery-path',
    );
    await expect(steps.locator('li')).toHaveCount(3);
    await expect(steps.locator('li').nth(1)).toContainText(
      view === 'buyer' ? 'Review delivery' : 'Submit proof of delivery',
    );
    const firstAccent = await home.evaluate(
      (node) => getComputedStyle(node).borderTopColor,
    );
    expect(firstAccent).toBe(
      view === 'buyer' ? 'rgb(29, 78, 216)' : 'rgb(4, 120, 87)',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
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
    const assistant = page.getByTestId('workspace-ai-assistance');
    await expect(assistant).toBeVisible();
    await expect(assistant).toHaveAttribute('data-commercial-view', view);
    await assistant
      .getByRole('button', { name: 'View recommendations' })
      .click();
    await expect(assistant).toContainText('No advisory findings');
    await expect(assistant.getByTestId('workspace-ai-rank')).toHaveCount(0);
    await expect(assistant).toContainText('AI never certifies delivery');
    const minted = await page.request.post('/api/v1/auth/assertion', {
      data: { workspaceId: session.activeWorkspaceId },
    });
    expect(minted.ok()).toBe(true);
    const token = (await minted.json()).assertion;
    const rank = await page.request.post('/api/v1/contextual-assistance/rank', {
      headers: { 'x-assurapay-identity-assertion': token },
      data: { workspaceId: 'not-authorized' },
    });
    if (before.includes('contracts:read')) {
      expect(rank.ok()).toBe(true);
      expect(await rank.json()).toMatchObject({
        source: 'record-rules',
        status: 'no-findings',
        findings: [],
      });
    } else {
      expect(rank.status()).toBe(403);
    }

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
    await expect(home).toHaveAttribute('data-commercial-view', other);
    await expect(
      page.getByTestId(
        other === 'buyer' ? 'buyer-decision-path' : 'seller-delivery-path',
      ),
    ).toBeVisible();
    const secondAccent = await home.evaluate(
      (node) => getComputedStyle(node).borderTopColor,
    );
    expect(secondAccent).not.toBe(firstAccent);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(await permissions()).toEqual(before);
    await expect(assistant).toHaveAttribute('data-commercial-view', other);
    await assistant
      .getByRole('button', { name: 'View recommendations' })
      .click();
    await expect(assistant).toContainText('No advisory findings');
    await expect(page.getByTestId('workspace-ai-rank')).toHaveCount(0);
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
  await sandbox.locator('.ap-delivery-preview > summary').click();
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

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`illustrative lifecycle settles and records audit at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    const mutations: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/') && request.method() !== 'GET')
        mutations.push(request.url());
    });
    await page.setViewportSize(size);
    await page.goto('/');
    const sandbox = page.getByTestId('commitment-sandbox');
    const role = sandbox.getByLabel('Interactive role lens');
    await sandbox.locator('.ap-delivery-preview > summary').click();
    await role.selectOption('Institutions');
    await expect(
      sandbox.getByRole('button', { name: 'Simulate external settlement' }),
    ).toBeDisabled();
    await role.selectOption('Enterprises');
    await sandbox.getByRole('button', { name: 'Reopen sample terms' }).click();
    await role.selectOption('Sellers');
    await sandbox
      .getByRole('button', { name: 'Clear sample evidence' })
      .click();
    await role.selectOption('Enterprises');
    await sandbox
      .getByRole('button', { name: 'Simulate mutual terms lock' })
      .click();
    await role.selectOption('Sellers');
    await sandbox
      .getByRole('button', { name: 'Capture sample evidence' })
      .click();
    await role.selectOption('Finance Teams');
    await expect(
      sandbox.getByTestId('sample-payment-eligibility'),
    ).toContainText('Not eligible');
    await role.selectOption('Buyers');
    for (const box of await sandbox.getByRole('checkbox').all())
      await box.check();
    await sandbox
      .getByRole('button', { name: 'Approve sample delivery evidence' })
      .click();
    await role.selectOption('Finance Teams');
    await expect(
      sandbox.getByTestId('sample-payment-eligibility'),
    ).toContainText('Eligible');
    await sandbox
      .getByRole('button', { name: 'Simulate release authorization' })
      .click();
    await role.selectOption('Institutions');
    await sandbox
      .getByRole('button', { name: 'Simulate external settlement' })
      .click();
    await expect(
      sandbox.getByRole('button', { name: 'Sample settlement recorded' }),
    ).toBeDisabled();
    const audit = sandbox.getByTestId('sample-audit-trail');
    // The audit list must not inherit the three-column evidence-checklist grid,
    // or the event text wraps inside a 20 px icon column.
    expect(
      await audit
        .locator('li')
        .first()
        .evaluate((node) => getComputedStyle(node).display),
    ).toBe('list-item');
    expect(
      await audit
        .locator('li strong')
        .first()
        .evaluate((node) => node.getBoundingClientRect().width),
    ).toBeGreaterThan(100);
    if (size.width >= 900) {
      expect(
        await page
          .locator('#hero-title')
          .evaluate((node) => node.getBoundingClientRect().top + scrollY),
      ).toBeLessThan(500);
    }

    await expect(audit.locator('li').last()).toContainText(
      'Simulated external settlement completed',
    );
    await expect(audit).toContainText('Sample delivery evidence accepted');
    await expect(audit).toContainText('Sample release authorization recorded');
    await expect(sandbox).toContainText('No funds are transferred');
    await role.selectOption('Sellers');
    await expect(
      sandbox.getByRole('button', { name: 'Clear sample evidence' }),
    ).toBeDisabled();
    await role.selectOption('Enterprises');
    await expect(
      sandbox.getByRole('button', { name: 'Reopen sample terms' }),
    ).toBeDisabled();
    await role.selectOption('Institutions');
    await expect(audit.locator('li').last()).toContainText(
      'Simulated external settlement completed',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await sandbox.getByRole('button', { name: 'Reset sandbox' }).click();
    await role.selectOption('Institutions');
    await expect(
      sandbox.getByRole('button', { name: 'Simulate external settlement' }),
    ).toBeDisabled();
    await expect(audit.locator('li')).toHaveCount(3);
    expect(mutations).toEqual([]);
  });
}

test('delivery exceptions block authorization, with tracking optional only under unlocked terms', async ({
  page,
}) => {
  const mutations: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/') && request.method() !== 'GET')
      mutations.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const sandbox = page.getByTestId('commitment-sandbox');
  const role = sandbox.getByLabel('Interactive role lens');
  await sandbox.locator('.ap-delivery-preview > summary').click();
  for (const scenario of [
    'outside-zone',
    'photo-mismatch',
    'tracking-in-transit',
  ]) {
    await role.selectOption('Sellers');
    await sandbox
      .getByRole('button', { name: 'Clear sample evidence' })
      .click();
    await sandbox.getByTestId('sample-proof-scenario').selectOption(scenario);
    await sandbox
      .getByRole('button', { name: 'Capture sample evidence' })
      .click();
    await expect(
      sandbox
        .getByTestId('sample-automated-checks')
        .locator('[data-status="FAIL"]'),
    ).toHaveCount(1);
    await role.selectOption('Buyers');
    await expect(sandbox.getByRole('checkbox').first()).toBeDisabled();
    await expect(
      sandbox.getByRole('button', { name: 'Approve sample delivery evidence' }),
    ).toBeDisabled();
    await role.selectOption('Finance Teams');
    await expect(
      sandbox.getByTestId('sample-payment-eligibility'),
    ).toContainText('Not eligible');
    await expect(
      sandbox.getByRole('button', { name: 'Simulate release authorization' }),
    ).toBeDisabled();
    await role.selectOption('Institutions');
    await expect(
      sandbox.getByRole('button', { name: 'Simulate external settlement' }),
    ).toBeDisabled();
  }
  await role.selectOption('Enterprises');
  const required = sandbox.getByRole('checkbox', {
    name: /Require sample shipment tracking/,
  });
  await expect(required).toBeDisabled();
  await sandbox.getByRole('button', { name: 'Reopen sample terms' }).click();
  await required.uncheck();
  await sandbox
    .getByRole('button', { name: 'Simulate mutual terms lock' })
    .click();
  await role.selectOption('Buyers');
  await expect(
    sandbox
      .getByTestId('sample-automated-checks')
      .locator('[data-status="NOT_REQUIRED"]'),
  ).toHaveCount(1);
  for (const checkbox of await sandbox.getByRole('checkbox').all())
    await checkbox.check();
  await sandbox
    .getByRole('button', { name: 'Approve sample delivery evidence' })
    .click();
  await role.selectOption('Finance Teams');
  await expect(sandbox.getByTestId('sample-payment-eligibility')).toContainText(
    'Eligible',
  );
  await sandbox
    .getByRole('button', { name: 'Simulate release authorization' })
    .click();
  await role.selectOption('Institutions');
  await sandbox
    .getByRole('button', { name: 'Simulate external settlement' })
    .click();
  await expect(sandbox.getByTestId('sample-audit-trail')).toContainText(
    'Automated delivery checks blocked',
  );
  await expect(sandbox.getByTestId('sample-audit-trail')).toContainText(
    'Sample tracking requirement waived',
  );
  await expect(sandbox.getByTestId('sample-audit-trail')).toContainText(
    'Automated delivery checks passed',
  );
  expect(mutations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
