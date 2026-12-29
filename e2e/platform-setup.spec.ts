import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  createPostgresPool,
  PostgresTrustStore,
  withTrustScope,
} from '@assurapay/database';
import {
  PlatformAdministrationService,
  type PlatformAdministrationIdentity,
} from '@assurapay/permissions';
import type { TrustPersistence } from '@assurapay/shared';
import type {
  PlatformSetupStatus,
  SetupAccess,
} from '../apps/web/lib/setup-contract';
import { registerAndConfirm } from './authentication';
import { e2eDatabaseUrl } from './database';

/** This trusted fixture must never attach to a customer or hosted database/provider. */
function isolatedFixtureDatabase(baseURL: string | undefined): string {
  const refuse = () => {
    throw new Error('PLATFORM_SETUP_ISOLATED_AUTH_AND_DATABASE_REQUIRED');
  };
  if (
    process.env.ASSURAPAY_E2E_ISOLATED_AUTH !== 'true' ||
    process.env.VERCEL_ENV
  )
    refuse();
  let database: URL, provider: URL, mailbox: URL, application: URL;
  try {
    database = new URL(e2eDatabaseUrl());
    provider = new URL(process.env.ASSURAPAY_E2E_SUPABASE_URL ?? '');
    mailbox = new URL(process.env.ASSURAPAY_E2E_MAILPIT_URL ?? '');
    application = new URL(baseURL ?? '');
  } catch {
    return refuse();
  }
  const loopback = (url: URL) =>
    ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    !loopback(database) ||
    database.port !== '60212' ||
    database.pathname !== '/assurapay_e2e' ||
    database.username !== 'assurapay_auth_ci' ||
    database.search ||
    database.hash ||
    provider.protocol !== 'https:' ||
    !loopback(provider) ||
    provider.port !== '60211' ||
    provider.username ||
    provider.password ||
    provider.pathname !== '/' ||
    provider.search ||
    provider.hash ||
    mailbox.protocol !== 'http:' ||
    !loopback(mailbox) ||
    mailbox.port !== '60214' ||
    mailbox.username ||
    mailbox.password ||
    mailbox.pathname !== '/' ||
    mailbox.search ||
    mailbox.hash ||
    application.protocol !== 'http:' ||
    application.hostname !== 'localhost' ||
    application.port !== (process.env.ASSURAPAY_E2E_PORT ?? '3100') ||
    application.username ||
    application.password ||
    application.pathname !== '/' ||
    application.search ||
    application.hash ||
    process.env.ASSURAPAY_E2E_DATABASE_SSL !== 'verify-full' ||
    !process.env.ASSURAPAY_DATABASE_CA_CERT?.trim() ||
    process.env.PAYSTACK_SECRET_KEY ||
    process.env.RESEND_API_KEY
  )
    refuse();
  return database.href;
}

async function identityHeaders(page: Page) {
  const response = await page.request.post('/api/v1/auth/assertion', {
    data: {},
  });
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { assertion: string };
  return { 'x-assurapay-identity-assertion': body.assertion };
}

async function setupAccess(page: Page): Promise<SetupAccess> {
  const response = await page.request.get('/api/v1/setup', {
    headers: await identityHeaders(page),
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as SetupAccess;
}

async function withIsolatedIdentity<T>(
  databaseUrl: string,
  userId: string,
  operation: (store: TrustPersistence) => Promise<T>,
): Promise<T> {
  const pool = createPostgresPool({
    databaseUrl,
    max: 1,
    ssl: 'verify-full',
    sslCaCertificate: process.env.ASSURAPAY_DATABASE_CA_CERT,
    applicationName: 'assurapay-platform-setup-e2e',
  });
  try {
    const [role] = await pool.sql<
      {
        database: string;
        role: string;
        superuser: boolean;
        bypassRls: boolean;
        forcedRecords: boolean;
      }[]
    >`
      SELECT current_database() AS database, current_user AS role, rolsuper AS superuser, rolbypassrls AS "bypassRls",
        (SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.trust_records'::regclass) AS "forcedRecords"
      FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({
      database: 'assurapay_e2e',
      role: 'assurapay_auth_ci',
      superuser: false,
      bypassRls: false,
      forcedRecords: true,
    });
    return await withTrustScope({ actorId: userId }, () =>
      operation(new PostgresTrustStore(pool.sql)),
    );
  } finally {
    await pool.dispose();
  }
}

test('platform Setup reads a real explicit assignment and immediately refuses a revoked assignment', async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(180_000);
  // Validate every target before registration can send an email or the operator fixture can write.
  const databaseUrl = isolatedFixtureDatabase(baseURL);
  const suffix = randomUUID();
  await page.goto('/start?advanced=1');
  await page
    .getByTestId('email')
    .fill(`platform-setup-${suffix}@assurapay.test`);
  await page
    .getByTestId('display-name')
    .fill('Isolated platform setup administrator');
  await registerAndConfirm(page);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  const userId = (await page.getByTestId('session-user').innerText()).trim();
  await page
    .getByTestId('organization-name')
    .fill(`Platform Setup Company ${suffix}`);
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText(
    'Tenant founding succeeded',
  );
  const workspaceId = (
    await page.getByTestId('membership-workspace').innerText()
  ).trim();
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page.getByTestId('session-workspace')).toHaveText(workspaceId);
  const before = await setupAccess(page);
  expect(before.platformAdministrator).toBe(false);
  const denied = await page.request.get('/api/v1/setup/platform', {
    headers: await identityHeaders(page),
  });
  expect(denied.status()).toBe(403);

  // Offline fixture calls the same operator service as deployment provisioning. The user still
  // authenticates through Supabase and the API independently resolves the existing browser session.
  await withIsolatedIdentity(databaseUrl, userId, async (store) => {
    const memberships = await store.list('memberships');
    const permissions = await store.list('permissionGrants');
    const platform = new PlatformAdministrationService(store);
    const granted = await platform.provisionForOperator({
      userId,
      grantedBy: userId,
      authorizationReference: `isolated-browser-fixture:${suffix}`,
      correlationId: randomUUID(),
    });
    expect(granted.created).toBe(true);
    expect(granted.assignment.role).toBe('PLATFORM_ADMIN');
    expect(await store.list('memberships')).toEqual(memberships);
    expect(await store.list('permissionGrants')).toEqual(permissions);
  });

  await page.goto('/setup/security');
  await expect(page.getByTestId('setup-context')).toContainText(
    'Platform administrator',
  );
  await expect(
    page
      .getByRole('navigation', { name: 'Setup areas' })
      .getByRole('link', { name: 'Security & Credentials' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Manage credentials securely' }),
  ).toBeVisible();
  const after = await setupAccess(page);
  expect(after).toEqual({ ...before, platformAdministrator: true });
  const response = await page.request.get('/api/v1/setup/platform', {
    headers: await identityHeaders(page),
  });
  expect(response.ok()).toBe(true);
  expect(response.headers()['cache-control']).toContain('no-store');
  const inventory = (await response.json()) as PlatformSetupStatus;
  expect(inventory.environment).toBe('Development');
  expect(inventory.livePaymentsEnabled).toBe(false);
  expect(inventory.credentialGroups.map((group) => group.id)).toEqual([
    'identity',
    'database',
    'payments',
    'notifications',
  ]);
  for (const group of inventory.credentialGroups) {
    const table = page.getByRole('table', {
      name: `${group.title} credential references and configuration status`,
      exact: true,
    });
    await expect(table).toBeVisible();
    for (const credential of group.credentials) {
      expect(Object.keys(credential).sort()).toEqual([
        'classification',
        'label',
        'name',
        'purpose',
        'required',
        'status',
      ]);
      const row = table.getByRole('row').filter({
        has: page
          .locator('code')
          .filter({ hasText: new RegExp(`^${credential.name}$`) }),
      });
      await expect(row.locator('[data-status]')).toHaveAttribute(
        'data-status',
        credential.status,
      );
    }
  }
  for (const name of ['PAYSTACK_SECRET_KEY', 'RESEND_API_KEY']) {
    const credential = inventory.credentialGroups
      .flatMap((group) => group.credentials)
      .find((entry) => entry.name === name)!;
    expect(credential.status).toBe('missing');
    expect(credential.required).toBe(false);
    const row = page
      .getByRole('row')
      .filter({
        has: page.locator('code').filter({ hasText: new RegExp(`^${name}$`) }),
      });
    await expect(row).toContainText('Not configured');
  }
  await expect(page.locator('input[type="password"], textarea')).toHaveCount(0);
  const serialized = JSON.stringify(inventory);
  const rendered = await page.locator('body').innerText();
  for (const value of [
    databaseUrl,
    new URL(databaseUrl).password,
    process.env.ASSURAPAY_E2E_SUPABASE_PUBLISHABLE_KEY,
    process.env.ASSURAPAY_DATABASE_CA_CERT,
  ]) {
    if (value) {
      expect(
        serialized.includes(value),
        'API inventory must exclude configured credential values',
      ).toBe(false);
      expect(
        rendered.includes(value),
        'Setup must exclude configured credential values',
      ).toBe(false);
    }
  }
  await expect(
    page.getByRole('link', {
      name: 'Open Vercel project environment settings',
    }),
  ).toHaveAttribute(
    'href',
    'https://vercel.com/eduradiusllc/assura-pay-web/settings/environment-variables',
  );
  await page.screenshot({
    path: info.outputPath('platform-security.png'),
    fullPage: true,
  });

  await page.goto('/setup/integrations');
  await expect(
    page.getByRole('heading', { name: 'Workspace integration policy' }),
  ).toBeVisible();
  await expect(
    page.getByText('Live payments disabled', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Sandbox operation and independent approval remain mandatory.',
      { exact: false },
    ),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('platform-integrations.png'),
    fullPage: true,
  });

  // No grant/revoke HTTP API is introduced. A trusted isolated operator fixture changes only
  // its own test identity, exercising the next request's fresh persisted authorization check.
  await withIsolatedIdentity(databaseUrl, userId, (store) =>
    store.transaction(async (tx) => {
      const identity = (
        await tx.list<PlatformAdministrationIdentity>('identities')
      ).find((row) => row.id === userId)!;
      expect(identity.platformAdministration?.status).toBe('ACTIVE');
      const now = new Date().toISOString();
      await tx.replace('identities', {
        ...identity,
        platformAdministration: {
          ...identity.platformAdministration!,
          status: 'REVOKED' as const,
          revokedAt: now,
          revokedBy: userId,
        },
        updatedAt: now,
        version: identity.version + 1,
      });
      await tx.audit({
        actorId: userId,
        aggregateType: 'UserIdentity',
        aggregateId: userId,
        eventType: 'PlatformAdministratorRevoked',
        correlationId: randomUUID(),
        metadata: {
          authorityScope: 'PLATFORM_SETUP_ONLY',
          source: 'ISOLATED_BROWSER_FIXTURE',
        },
      });
    }),
  );
  const revoked = await page.request.get('/api/v1/setup/platform', {
    headers: await identityHeaders(page),
  });
  expect(revoked.status()).toBe(403);
  expect((await setupAccess(page)).platformAdministrator).toBe(false);
  await page.goto('/setup/security');
  await expect(page.getByRole('status')).toContainText(
    'does not permit this setup area',
  );
  await expect(
    page.getByRole('heading', { name: 'Manage credentials securely' }),
  ).toHaveCount(0);
});
