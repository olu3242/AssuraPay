import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createPostgresPool, PostgresTrustStore, withTrustScope } from '@assurapay/database';
import { e2eDatabaseUrl } from './database';
import { registerAndConfirm } from './authentication';

test.use({ video: 'on' });

test('FE08: eight personas report persisted pending commitments without asserting confirmed funds', async ({ page }, info) => {
  test.setTimeout(180000);
  await page.goto('/start?advanced=1');
  await page.getByTestId('email').fill(`financial-charts-${randomUUID()}@assurapay.test`);
  await page.getByTestId('display-name').fill('Financial chart certification');
  await registerAndConfirm(page);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await page.getByTestId('organization-name').fill('Isolated financial chart certification');
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText('Tenant founding succeeded');
  const workspaceId = (await page.getByTestId('membership-workspace').innerText()).trim();
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page.getByTestId('session-workspace')).toHaveText(workspaceId);
  const sessionResponse = await page.request.get('/api/v1/auth/session');
  const session = await sessionResponse.json();
  expect(session.tenantId).toBeTruthy();
  const assertionResponse = await page.request.post('/api/v1/auth/assertion', { data: { workspaceId } });
  const { assertion } = await assertionResponse.json();
  const role = await page.request.post('/api/v1/roles/assignments', { headers: { 'x-assurapay-identity-assertion': assertion }, data: { userId: session.userId, role: 'ASSURANCE_ANALYST' } });
  expect(role.status()).toBe(201);

  // Only isolated reporting fixtures are seeded. No funding confirmation,
  // entitlement, financial authorization or provider settlement is fabricated.
  const pool = createPostgresPool({ databaseUrl: e2eDatabaseUrl(), max: 1, ssl: 'verify-full', sslCaCertificate: process.env.ASSURAPAY_DATABASE_CA_CERT });
  try {
    await withTrustScope({ tenantId: session.tenantId, workspaceId, actorId: session.userId }, async () => {
      const store = new PostgresTrustStore(pool.sql);
      const id = randomUUID(), stamp = new Date().toISOString();
      await store.append('agreements', { id, workspaceId, contractNumber: id, title: 'Isolated reporting fixture', contractType: 'PROCUREMENT', ownerUserId: session.userId, status: 'DRAFT', version: 1, createdAt: stamp });
      await store.append('performanceBlueprints', { id: id + '-blueprint', workspaceId, contractId: id, contractVersionId: id + '-version', agreementIntelligenceVersionId: id + '-intelligence', version: 1, status: 'DRAFT', createdBy: session.userId, createdAt: stamp, contentHash: 'a'.repeat(64) });
      for (const [currency, amountMinor] of [['NGN', 5_000_000_000], ['USD', 12500]] as const) {
        const milestoneId = id + '-' + currency;
        await store.append('blueprintMilestones', { id: milestoneId, workspaceId, blueprintId: id + '-blueprint', title: 'Unconfirmed reporting fixture', deliverableIds: [id + '-deliverable'], startDate: '2026-12-01', dueDate: '2026-12-31', budgetAmountMinor: amountMinor, currency, valueAllocationPercent: 50, status: 'SCHEDULED', createdAt: stamp });
        await store.append('fundingCommitments', { id: milestoneId + '-funding', workspaceId, milestoneId, providerKey: 'reporting-fixture-only', externalCustodyReference: id, committedAmountMinor: amountMinor, currency, status: 'PENDING_CONFIRMATION', createdAt: stamp });
      }
    });
  } finally { await pool.dispose(); }

  for (const persona of ['buyer', 'seller', 'enterprise', 'finance', 'verifier', 'disputes', 'compliance', 'admin']) {
    await page.goto('/workspace/' + persona);
    const charts = page.getByTestId('financial-charts');
    await expect(charts).toBeVisible();
    await expect(page.getByText('Nothing here is available to you yet.', { exact: false })).toHaveCount(0);
    await charts.getByLabel('Reporting currency').selectOption('NGN');
    await expect(charts).toContainText('Commitments awaiting provider confirmation: 5,000,000,000');
    const table = charts.getByRole('table', { name: 'Authoritative control-stage amounts' });
    await expect(table.getByRole('link', { name: 'Confirmed funding', exact: true })).toHaveAttribute('href', '/records/funding-commitments');
    await expect(table.getByRole('row').filter({ hasText: 'Confirmed funding' }).getByRole('cell')).toHaveText('0');
    await expect(table.getByRole('row').filter({ hasText: 'Settled' }).getByRole('cell')).toHaveText('0');
    await expect(charts.getByRole('img')).toHaveCount(2);
    await charts.getByLabel('Reporting currency').selectOption('USD');
    await expect(charts).toContainText('Commitments awaiting provider confirmation: 12,500');
    await expect(charts).not.toContainText('5,000,000,000');
    await page.screenshot({ path: info.outputPath(persona + '-financial-desktop.png'), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/workspace/finance');
  await expect(page.getByTestId('financial-charts')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const controls = await page.locator('.app-navigation__actions').locator('select, .app-navigation__cta, button').evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
  }));
  expect(controls).toHaveLength(3);
  for (let first = 0; first < controls.length; first++) for (let second = first + 1; second < controls.length; second++) {
    const a = controls[first], b = controls[second];
    const intersection = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    expect(intersection, 'workspace, agreement and theme controls must not cover one another').toBe(0);
  }
  expect((await page.locator('h1 .icon-persona').boundingBox())!.width).toBeGreaterThanOrEqual(32);
  await page.screenshot({ path: info.outputPath('finance-financial-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const chartText = page.getByTestId('financial-charts').locator('svg text').first();
  expect(await chartText.evaluate(element => getComputedStyle(element).fill)).not.toBe('rgb(23, 37, 84)');
  await page.screenshot({ path: info.outputPath('finance-financial-mobile-dark.png'), fullPage: true });
});
