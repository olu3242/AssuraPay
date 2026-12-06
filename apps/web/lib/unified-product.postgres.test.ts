import { afterAll, describe, expect, it } from 'vitest';
import {
  applyMigrations,
  PostgresTrustStore,
  withTrustScope,
} from '@assurapay/database';
import {
  createTestDatabaseInstance,
  migrationsDirectory,
  requireTestDatabaseUrl,
  type TestDatabase,
} from '@assurapay/database-testing';
import type { RequestContext } from '@assurapay/shared';
import { RefundPolicyService } from '@assurapay/settlement-execution';
import { ContractAuthoringEngine } from '@assurapay/agreement-creation';
import { ConfigurationService } from './product-configuration';
import { MarketingService } from './marketing';
requireTestDatabaseUrl();
let database: TestDatabase | undefined;
afterAll(async () => {
  await database?.dispose();
}, 180000);
const context: RequestContext = {
  actorUserId: 'requester',
  sessionId: 'session',
  tenantId: 'product-tenant',
  activeWorkspaceId: 'product-workspace',
  memberships: ['product-workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'product-certification',
};
describe('integration: unified product state is durable and scoped', () => {
  it('enforces immutable configuration history, single refund consumption, lead persistence and tenant isolation', async () => {
    database = await createTestDatabaseInstance();
    await applyMigrations(database.sql, migrationsDirectory(), {
      appliedBy: 'unified-product-test',
    });
    const store = new PostgresTrustStore(database.sql);
    const scope = {
      tenantId: context.tenantId,
      workspaceId: context.activeWorkspaceId,
      actorId: context.actorUserId,
    };
    await withTrustScope(scope, async () => {
      await store.append('trustWorkspaces', {
        id: context.activeWorkspaceId,
        tenantId: context.tenantId,
        name: 'Product Test Workspace',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        version: 1,
      });
      const configurations = new ConfigurationService(store);
      const version = await configurations.create(context, {
        kind: 'organization',
        name: 'Equipment business',
        payload: {
          businessName: 'Test Company',
          industry: 'equipment',
          departments: ['Finance'],
          defaultCurrency: 'NGN',
        },
      });
      await expect(
        store.replace('configurationVersions', {
          ...version,
          name: 'Rewritten history',
        }),
      ).rejects.toThrow();
      await configurations.transition(context, version.id, 'VALIDATED');
      expect((await configurations.list(context))[0].state).toBe('VALIDATED');
      const templates = new ConfigurationService(
        store,
        async (ctx, version, tx) => {
          const authoring = new ContractAuthoringEngine(tx);
          const template = await authoring.createTemplateVersion(ctx, {
            templateKey: String(version.payload.templateKey),
            content: String(version.payload.content),
            variableSchema: [],
          });
          await authoring.publishTemplate(ctx, template.id);
        },
      );
      const agreement = await templates.create(context, {
        kind: 'agreement',
        name: 'Equipment terms',
        payload: {
          templateKey: 'equipment',
          content: 'Reviewed delivery terms',
          requiredVariables: [],
        },
      });
      for (const state of [
        'VALIDATED',
        'SIMULATED',
        'REVIEW',
        'APPROVED',
        'PUBLISHED',
      ] as const)
        await templates.transition(
          state === 'APPROVED'
            ? { ...context, actorUserId: 'independent' }
            : context,
          agreement.id,
          state,
        );
      await templates.applyEffective(context);
      expect(await store.list('configurationApplications')).toHaveLength(1);
      expect(await store.list('templateVersions')).toHaveLength(1);
      await expect(
        store.replace('configurationApplications', {
          id: agreement.id,
          tenantId: context.tenantId,
          workspaceId: context.activeWorkspaceId,
          versionId: agreement.id,
        }),
      ).rejects.toThrow();
      await store.append('providerOperations', {
        id: '72569c07-4b36-4aba-bd03-e9d5ce96f838',
        tenantId: context.tenantId,
        workspaceId: context.activeWorkspaceId,
        operation: 'collections',
        reference: 'paid-collection',
      });
      let sends = 0;
      const refunds = new RefundPolicyService(store, {
        verifyCollection: async () => ({
          status: 'success',
          amount: 10000,
          currency: 'NGN',
        }),
        refund: async () => {
          sends++;
          return { id: 19, status: 'pending' };
        },
      });
      const refund = await refunds.create(context, {
        collectionReference: 'paid-collection',
        amountMinor: 1000,
        currency: 'NGN',
        reason: 'Return to original collection',
      });
      await refunds.approve(
        { ...context, actorUserId: 'independent' },
        refund.id,
      );
      const results = await Promise.allSettled([
        refunds.submit(context, refund.id),
        refunds.submit(context, refund.id),
      ]);
      expect(results.some((result) => result.status === 'fulfilled')).toBe(
        true,
      );
      expect(sends).toBe(1);
      let time = Date.now();
      const marketing = new MarketingService(
        store,
        {
          tenantId: context.tenantId!,
          workspaceId: context.activeWorkspaceId!,
          secret: 'test-only-form-secret-with-at-least-32-characters',
        },
        () => time,
      );
      const token = marketing.token();
      time += 2000;
      await marketing.lead({
        name: 'Test Buyer',
        email: 'buyer@example.test',
        organization: 'Example Company',
        intent: 'pilot',
        segment: 'buyer',
        message: 'Test only',
        consent: true,
        website: '',
        token,
      });
      expect(
        await new PostgresTrustStore(database!.sql).list('marketingLeads'),
      ).toHaveLength(1);
    });
    await withTrustScope(
      {
        tenantId: 'other-tenant',
        workspaceId: 'other-workspace',
        actorId: 'other',
      },
      async () => {
        expect(await store.list('configurationVersions')).toEqual([]);
        expect(await store.list('marketingLeads')).toEqual([]);
        expect(await store.list('refundRequests')).toEqual([]);
      },
    );
  }, 240000);
});
