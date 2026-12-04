import { describe, it, expect } from 'vitest';
import { AiGatewayEngine, type ModelProvider } from './index';
import type { RequestContext } from '@assurapay/shared';
const context: RequestContext = {
  actorUserId: 'actor',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'policy',
};
const provider: ModelProvider = {
  id: 'test',
  invoke: async () => ({
    output: {},
    inputTokens: 1,
    outputTokens: 1,
    costMinor: 2,
  }),
};
describe('workspace policies tighten the canonical gateway', () => {
  it('cannot raise the deployment cost ceiling', async () => {
    const gateway = new AiGatewayEngine(
      [provider],
      {
        allowedModels: ['test'],
        maxCostMinorPerInvocation: 0,
        maxRequestsPerMinute: 5,
        retries: 0,
      },
      async () => ({ maxCostMinorPerInvocation: 1000 }),
    );
    await expect(
      gateway.invoke(context, {
        model: 'test',
        prompt: 'test',
        outputContract: 'test',
      }),
    ).rejects.toThrow('AI_COST_LIMIT_EXCEEDED');
  });
  it('honors disabled capabilities and a lower request ceiling', async () => {
    const disabled = new AiGatewayEngine(
      [provider],
      {
        allowedModels: ['test'],
        maxCostMinorPerInvocation: 10,
        maxRequestsPerMinute: 5,
        retries: 0,
      },
      async () => ({ enabled: false }),
    );
    await expect(
      disabled.invoke(context, {
        model: 'test',
        prompt: 'test',
        outputContract: 'test',
      }),
    ).rejects.toThrow('AGENT_DISABLED_BY_CONFIGURATION');
    const limited = new AiGatewayEngine(
      [provider],
      {
        allowedModels: ['test'],
        maxCostMinorPerInvocation: 10,
        maxRequestsPerMinute: 5,
        retries: 0,
      },
      async () => ({ maxRequestsPerMinute: 1 }),
    );
    await limited.invoke(context, {
      model: 'test',
      prompt: 'test',
      outputContract: 'test',
    });
    await expect(
      limited.invoke(context, {
        model: 'test',
        prompt: 'test',
        outputContract: 'test',
      }),
    ).rejects.toThrow('AI_RATE_LIMIT_EXCEEDED');
  });
});
