import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { PermissionService } from '@assurapay/permissions';
import type { RequestContext } from '@assurapay/shared';
import { createSetupReaders } from './setup-api';
import { credentialInventory } from './credential-inventory';
import { requirementForRoute } from './route-permissions';

const context: RequestContext = {
  actorUserId: 'admin',
  sessionId: 'session',
  activeWorkspaceId: 'workspace',
  tenantId: 'tenant',
  identityAssuranceLevel: 'IAL1_BASIC',
  memberships: ['workspace'],
  correlationId: 'setup-check',
};
async function fixture() {
  const store = new InMemoryTrustStore();
  await store.append('trustWorkspaces', {
    id: 'workspace',
    name: 'Actual company',
    tenantId: 'tenant',
    status: 'ACTIVE',
  });
  await store.append('trustWorkspaces', {
    id: 'other-workspace',
    name: 'Other company',
    tenantId: 'other-tenant',
    status: 'ACTIVE',
  });
  const permissions = new PermissionService(store);
  const platform = {
    status: vi.fn(async () => ({
      isPlatformAdmin: false,
      role: null as 'PLATFORM_ADMIN' | null,
    })),
    require: vi.fn(async () => {
      throw new Error('PLATFORM_ADMIN_REQUIRED');
    }),
  };
  const environment = vi.fn(() => ({
    PRIVATE_UNLISTED: 'private-unlisted-canary',
  }));
  return {
    store,
    permissions,
    platform,
    environment,
    readers: createSetupReaders({ store, permissions, platform, environment }),
  };
}
async function grant(
  permissions: PermissionService,
  permissionKey: string,
  userId = 'admin',
  effect: 'ALLOW' | 'DENY' = 'ALLOW',
) {
  await permissions.grant(context, {
    userId,
    permissionKey,
    effect,
    sourceType: 'ROLE',
    sourceId: 'WORKSPACE_ADMINISTRATOR',
    scopeType: 'WORKSPACE',
    effectiveFrom: '2020-01-01T00:00:00Z',
  });
}

describe('organization setup authorization and durable read projections', () => {
  it('keeps platform identity endpoints separate from workspace permissions and offers no HTTP role mutation', () => {
    expect(requirementForRoute('/api/v1/setup', 'GET')).toEqual({
      access: 'identity',
    });
    expect(requirementForRoute('/api/v1/setup/platform', 'GET')).toEqual({
      access: 'identity',
    });
    expect(requirementForRoute('/api/v1/setup/users', 'GET')).toMatchObject({
      permissionKey: 'roles:read',
    });
    expect(requirementForRoute('/api/v1/setup/audit', 'GET')).toMatchObject({
      permissionKey: 'configurations:read',
    });
    expect(() =>
      requirementForRoute('/api/v1/setup/platform', 'POST'),
    ).toThrow();
  });
  it('returns real active workspace and effective keys while withholding unrelated workspaces', async () => {
    const { readers, permissions } = await fixture();
    await grant(permissions, 'roles:read');
    expect(await readers.access(context)).toEqual({
      platformAdministrator: false,
      activeWorkspace: {
        id: 'workspace',
        name: 'Actual company',
        tenantId: 'tenant',
      },
      permissions: ['roles:read'],
    });
    await expect(
      readers.access({ ...context, tenantId: 'other-tenant' }),
    ).rejects.toThrow('SETUP_WORKSPACE_ACCESS_DENIED');
  });
  it('allows own setup access with no workspace without inventing organization permissions', async () => {
    const { readers } = await fixture();
    expect(
      await readers.access({
        ...context,
        activeWorkspaceId: undefined,
        tenantId: undefined,
        memberships: [],
      }),
    ).toEqual({
      platformAdministrator: false,
      activeWorkspace: null,
      permissions: [],
    });
  });
  it('never reads environment secrets for a workspace administrator without platform access', async () => {
    const { readers, environment } = await fixture();
    await expect(readers.platform(context)).rejects.toThrow(
      'PLATFORM_ADMIN_REQUIRED',
    );
    expect(environment).not.toHaveBeenCalled();
  });
  it('requires organization permission independently even if the caller has platform status', async () => {
    const { readers, platform } = await fixture();
    platform.status.mockResolvedValue({
      isPlatformAdmin: true,
      role: 'PLATFORM_ADMIN',
    });
    await expect(readers.users(context)).rejects.toThrow('PERMISSION_DENIED');
    await expect(readers.audit(context)).rejects.toThrow('PERMISSION_DENIED');
  });
  it('lists members from the active workspace and uses canonical DENY precedence', async () => {
    const { readers, store, permissions } = await fixture();
    await grant(permissions, 'roles:read');
    await store.append('memberships', {
      id: 'm1',
      workspaceId: 'workspace',
      userId: 'member',
      status: 'ACTIVE',
    });
    await store.append('memberships', {
      id: 'm2',
      workspaceId: 'other-workspace',
      userId: 'outsider',
      status: 'ACTIVE',
    });
    await store.append('identities', {
      id: 'member',
      displayName: 'Existing member',
      email: 'private-address@example.test',
      platformAdministration: 'private-field',
    });
    await grant(permissions, 'configurations:read', 'member');
    await grant(permissions, 'configurations:read', 'member', 'DENY');
    const result = await readers.users(context);
    expect(result.members).toEqual([
      {
        userId: 'member',
        displayName: 'Existing member',
        status: 'ACTIVE',
        roles: [],
        permissionCount: 0,
      },
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /private-address|private-field|outsider/,
    );
  });
  it('projects only workspace setup audit metadata and leaves the canonical audit records intact', async () => {
    const { readers, store, permissions } = await fixture();
    await grant(permissions, 'configurations:read');
    const event = {
      actorId: 'admin',
      aggregateType: 'ConfigurationVersion',
      aggregateId: 'version',
      correlationId: 'c',
      metadata: { privatePayload: 'never-project-this' },
    };
    await store.audit({
      ...event,
      tenantId: 'tenant',
      workspaceId: 'workspace',
      eventType: 'ConfigurationDrafted',
    });
    await store.audit({
      ...event,
      tenantId: 'other-tenant',
      workspaceId: 'other-workspace',
      eventType: 'ConfigurationDrafted',
    });
    await store.audit({
      ...event,
      tenantId: 'tenant',
      workspaceId: 'workspace',
      eventType: 'SettlementConfirmed',
    });
    const before = await store.list('auditRecords');
    const result = await readers.audit(context);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].eventType).toBe('ConfigurationDrafted');
    expect(JSON.stringify(result)).not.toMatch(
      /privatePayload|never-project-this|SettlementConfirmed|other-workspace/,
    );
    expect(await store.list('auditRecords')).toEqual(before);
  });
  it('does not disclose workspace-wide role assignment audit through a record-scoped role grant', async () => {
    const { readers, store, permissions } = await fixture();
    await grant(permissions, 'configurations:read');
    await permissions.grant(context, {
      userId: 'admin',
      permissionKey: 'roles:read',
      effect: 'ALLOW',
      sourceType: 'ROLE',
      sourceId: 'scoped',
      scopeType: 'RECORD',
      scopeId: 'one-member',
      effectiveFrom: '2020-01-01T00:00:00Z',
    });
    await store.audit({
      tenantId: 'tenant',
      workspaceId: 'workspace',
      actorId: 'admin',
      eventType: 'PermissionSetAssigned',
      aggregateType: 'PermissionGrant',
      aggregateId: 'hidden-grant',
      correlationId: 'c',
      metadata: {},
    });
    expect((await readers.audit(context)).events).toEqual([]);
  });
});

describe('credential inventory is status-only and explicit about incomplete configuration', () => {
  it('never serializes credential values or unlisted environment properties', () => {
    const env = Object.fromEntries(
      [
        'DATABASE_URL',
        'ASSURAPAY_HOSTED_DATABASE_URL',
        'SUPABASE_PUBLISHABLE_KEY',
        'IDENTITY_ASSERTION_KEYS',
        'RESEND_WEBHOOK_SECRET',
        'COUNTERPARTY_INVITATION_SECRET',
        'PRIVATE_UNLISTED',
      ].map((name) => [name, name.toLowerCase() + '-private-canary']),
    );
    env.PAYSTACK_SECRET_KEY = 'sk_test_private_canary';
    env.RESEND_API_KEY = 're_private_canary';
    const serialized = JSON.stringify(credentialInventory(env));
    for (const value of Object.values(env))
      expect(serialized).not.toContain(value);
    expect(serialized).not.toContain('PRIVATE_UNLISTED');
  });
  it('reports missing/invalid keys and disabled-live policy without claiming connectivity or sender verification', () => {
    const result = credentialInventory({
      VERCEL_ENV: 'preview',
      PAYMENT_PROVIDER: 'paystack',
      PAYSTACK_SECRET_KEY: 'sk_live_invalid',
      LIVE_PAYMENTS_ENABLED: 'true',
      PAYMENT_MODE: 'live',
    });
    expect(result.environment).toBe('Preview');
    const entries = result.credentialGroups.flatMap(
      (group) => group.credentials,
    );
    expect(
      entries.find((entry) => entry.name === 'PAYSTACK_SECRET_KEY')?.status,
    ).toBe('invalid');
    expect(entries.find((entry) => entry.name === 'SUPABASE_URL')?.status).toBe(
      'missing',
    );
    expect(
      entries.find((entry) => entry.name === 'LIVE_PAYMENTS_ENABLED')?.status,
    ).toBe('invalid');
    expect(result.checks.every((check) => !check.ready)).toBe(true);
    expect(result.livePaymentsEnabled).toBe(false);
  });
});
