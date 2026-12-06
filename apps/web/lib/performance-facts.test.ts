import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import { performanceFacts } from './performance-facts';

describe('payment facts come from governed records', () => {
  const context: RequestContext = { actorUserId: 'reviewer', sessionId: 'session', identityAssuranceLevel: 'IAL1_BASIC', activeWorkspaceId: 'workspace', memberships: ['workspace'], correlationId: 'facts' };
  it('does not treat passing tests without verified evidence as payment evidence', async () => {
    const store = new InMemoryTrustStore();
    await store.append('paymentTriggerRules', { id: 'trigger', workspaceId: 'workspace', milestoneId: 'milestone' });
    await store.append('completionCertificates', { id: 'certificate', workspaceId: 'workspace', milestoneId: 'milestone', workItemId: 'work', status: 'CERTIFIED' });
    await store.append('validationTests', { id: 'test', workspaceId: 'workspace', workItemId: 'work', acceptanceCriterionId: 'criterion', result: 'PASS', evidencePackageId: 'evidence', testedAt: '2026-12-04' });
    expect((await performanceFacts(store, context, 'trigger', 'certificate')).evidence.acceptedCriterionIds).toEqual([]);
    await store.append('evidencePackages', { id: 'evidence', workspaceId: 'workspace', workItemId: 'work', status: 'VERIFIED' });
    expect((await performanceFacts(store, context, 'trigger', 'certificate')).evidence.acceptedCriterionIds).toEqual(['criterion']);
    await store.replace('completionCertificates', { id: 'certificate', workspaceId: 'workspace', milestoneId: 'milestone', workItemId: 'work', status: 'REVOKED' });
    expect((await performanceFacts(store, context, 'trigger', 'certificate')).certificate).toBeUndefined();
  });
});
