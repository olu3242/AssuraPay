import { describe, expect, it, vi } from 'vitest';
import { AiGatewayEngine } from '@assurapay/agent-runtime';
import type { RequestContext } from '@assurapay/shared';
import type { ContextualFinding } from './contextual-assistance';
vi.mock('./agent-configuration', () => ({
  workspaceAgentPolicy: async () => ({}),
}));
import {
  advisoryCandidates,
  advisoryProvider,
  configuredAdvisoryModel,
  prioritizeWorkspaceFindings,
  validatedOrder,
  WORKSPACE_ADVISORY_CONTRACT,
} from './workspace-advisory';
import { requirementForRoute } from './route-permissions';

const model = 'openai/gpt-4.1-mini';
const context: RequestContext = {
  actorUserId: 'buyer',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'test',
};
const finding = (
  id: number,
  signal: ContextualFinding['signal'] = 'record-pending',
): ContextualFinding => ({
  agentId: 'evidence',
  recordId: 'secret-id-' + id,
  title: 'private title',
  reason: 'private commercial text',
  href: '/records/x/secret-' + id,
  basis: 'record',
  signal,
});
const live = (output: unknown) => ({
  output,
  provider: 'vercel-ai-gateway-workspace-advisory',
  model,
  inputTokens: 200,
  outputTokens: 20,
  latencyMs: 10,
});
const findings = [finding(1), finding(2, 'deadline-overdue'), finding(3)];
describe('governed workspace advisory', () => {
  it('requires agreement read permission on the inference route and active membership on the service', async () => {
    expect(
      requirementForRoute('/api/v1/contextual-assistance/rank', 'POST'),
    ).toMatchObject({ access: 'permission', permissionKey: 'contracts:read' });
    const invoke = vi.fn();
    await expect(
      prioritizeWorkspaceFindings({ ...context, memberships: [] }, findings, {
        model,
        invoke,
      }),
    ).rejects.toThrow('ACTIVE_WORKSPACE_REQUIRED');
    expect(invoke).not.toHaveBeenCalled();
  });
  it('only activates with a preview OIDC and the explicitly approved model', () => {
    const env = {
      VERCEL_ENV: 'preview',
      ASSURAPAY_WORKSPACE_AI_MODEL: model,
      ASSURAPAY_WORKSPACE_AI_APPROVAL: 'dedicated-budget-verified',
      VERCEL_OIDC_TOKEN: 'fixture',
    };
    expect(configuredAdvisoryModel(env)).toBe(model);
    expect(
      configuredAdvisoryModel({ ...env, ASSURAPAY_WORKSPACE_AI_APPROVAL: '' }),
    ).toBeNull();
    expect(
      configuredAdvisoryModel({ ...env, VERCEL_ENV: 'production' }),
    ).toBeNull();
    expect(
      configuredAdvisoryModel({ ...env, VERCEL_OIDC_TOKEN: '' }),
    ).toBeNull();
    expect(
      configuredAdvisoryModel({
        ...env,
        ASSURAPAY_WORKSPACE_AI_MODEL: 'other/model',
      }),
    ).toBeNull();
  });
  it('sends only bounded enumerated workflow data and maps the result to original authorized records', async () => {
    const invoke = vi.fn(async (_ctx: RequestContext, prompt: string) => {
      expect(prompt).not.toMatch(
        /private|secret|tenant|workspace|buyer|\/records/,
      );
      expect(JSON.parse(prompt).candidates).toEqual(
        advisoryCandidates(findings).candidates,
      );
      return live({ order: [1, 2, 0] });
    });
    const result = await prioritizeWorkspaceFindings(context, findings, {
      model,
      invoke,
    });
    expect(result).toMatchObject({
      source: 'live-model',
      status: 'ranked',
      findings: [findings[1], findings[2], findings[0]],
    });
    expect(
      advisoryCandidates(Array.from({ length: 30 }, (_, i) => finding(i)))
        .candidates,
    ).toHaveLength(12);
  });
  it.each([
    { order: [0, 0, 1] },
    { order: [0, 1, 3] },
    { order: [0, 1, 2], release: true },
    { order: ['0', 1, 2] },
    { order: [0] },
    'approve release',
  ])('rejects untrusted result %j', async (output) => {
    expect(() => validatedOrder(output, 3)).toThrow(
      'AI_ADVISORY_INVALID_OUTPUT',
    );
    expect(
      await prioritizeWorkspaceFindings(context, findings, {
        model,
        invoke: async () => live(output),
      }),
    ).toMatchObject({
      source: 'record-rules',
      status: 'unavailable',
      findings,
    });
  });
  it('does not invoke the provider for empty/no-config scopes; labels timeout and failure honestly', async () => {
    const invoke = vi.fn(async () => {
      throw new Error('secret provider error');
    });
    expect(
      await prioritizeWorkspaceFindings(context, [], { model, invoke }),
    ).toMatchObject({ status: 'no-findings', source: 'record-rules' });
    expect(
      await prioritizeWorkspaceFindings(context, findings, {
        model: null,
        invoke,
      }),
    ).toMatchObject({ status: 'not-configured', source: 'record-rules' });
    expect(invoke).not.toHaveBeenCalled();
    expect(
      await prioritizeWorkspaceFindings(context, findings, { model, invoke }),
    ).toMatchObject({ status: 'unavailable', source: 'record-rules' });
  });
  it('uses the dedicated OIDC endpoint, rejects arbitrary prompts, and caps tokens with no tools', async () => {
    const transport = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        expect(_url).toBe('https://ai-gateway.vercel.sh/v1/chat/completions');
        expect(init?.redirect).toBe('error');
        const body = JSON.parse(String(init?.body));
        expect(body.max_tokens).toBe(96);
        expect(body.tools).toBeUndefined();
        expect(body.messages[1].content).not.toMatch(/private|secret/);
        return Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: { content: '{"order":[1,0,2]}' },
            },
          ],
          usage: { prompt_tokens: 140, completion_tokens: 12 },
        });
      },
    );
    const provider = advisoryProvider(
      () => 'test-token',
      transport as typeof fetch,
    );
    const input = {
      model,
      prompt: JSON.stringify({
        candidates: advisoryCandidates(findings).candidates,
      }),
      timeoutMs: 8000,
      outputContract: WORKSPACE_ADVISORY_CONTRACT,
    };
    expect((await provider.invoke(input)).output).toEqual({ order: [1, 0, 2] });
    await expect(
      provider.invoke({
        ...input,
        prompt: JSON.stringify({
          candidates: [
            {
              index: 0,
              category: 'evidence',
              signal: 'record-pending',
              secret: 'private',
            },
          ],
        }),
      }),
    ).rejects.toThrow('AI_ADVISORY_REQUEST_REFUSED');
    await expect(
      provider.invoke({ ...input, outputContract: 'payment-release' }),
    ).rejects.toThrow('AI_ADVISORY_REQUEST_REFUSED');
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('honors disabled assistant and rate policy before dispatch, not merely UI visibility', async () => {
    const provider = {
      id: 'test',
      invoke: vi.fn(async () => ({
        output: { order: [0] },
        inputTokens: 1,
        outputTokens: 1,
        costMinor: 1,
      })),
    };
    const policy = {
      allowedModels: [model],
      maxRequestsPerMinute: 1,
      maxCostMinorPerInvocation: 1,
      retries: 0,
    };
    const input = {
      model,
      prompt: '{}',
      outputContract: WORKSPACE_ADVISORY_CONTRACT,
    };
    const disabled = new AiGatewayEngine([provider], policy, async () => ({
      enabled: false,
    }));
    await expect(disabled.invoke(context, input)).rejects.toThrow(
      'AGENT_DISABLED_BY_CONFIGURATION',
    );
    expect(provider.invoke).not.toHaveBeenCalled();
    const enabled = new AiGatewayEngine([provider], policy);
    await enabled.invoke(context, input);
    await expect(enabled.invoke(context, input)).rejects.toThrow(
      'AI_RATE_LIMIT_EXCEEDED',
    );
    expect(provider.invoke).toHaveBeenCalledTimes(1);
  });
});
