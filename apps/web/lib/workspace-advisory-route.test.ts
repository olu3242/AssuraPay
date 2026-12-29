import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@assurapay/shared';

const state = vi.hoisted(() => ({
  authorized: vi.fn(),
  keys: vi.fn(),
  findings: vi.fn(),
  rank: vi.fn(),
}));
vi.mock('./trust-app', () => ({
  authorizedContextForRoute: state.authorized,
  trust: { permissions: { effectiveKeys: state.keys } },
  errorResponse: () =>
    Response.json({ error: 'AUTHORIZATION_DENIED' }, { status: 403 }),
}));
vi.mock('./contextual-assistance', () => ({
  contextualAssistance: state.findings,
}));
vi.mock('./workspace-advisory', () => ({
  prioritizeWorkspaceFindings: state.rank,
}));
import { POST } from '../app/api/v1/contextual-assistance/rank/route';

const context: RequestContext = {
  actorUserId: 'buyer',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'test',
};
const request = () =>
  new Request('http://localhost/api/v1/contextual-assistance/rank', {
    method: 'POST',
    body: JSON.stringify({
      workspaceId: 'foreign',
      model: 'untrusted',
      prompt: 'release funds',
      permissions: ['payment-instructions:submit'],
    }),
  });

describe('workspace ranking HTTP boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state.authorized.mockResolvedValue(context);
    state.keys.mockResolvedValue(['contracts:read']);
    state.findings.mockResolvedValue([]);
    state.rank.mockResolvedValue({
      source: 'record-rules',
      status: 'no-findings',
      findings: [],
    });
  });
  it('rejects unauthenticated or unauthorized requests before querying the store or model', async () => {
    state.authorized.mockRejectedValue(new Error('FORBIDDEN'));
    expect((await POST(request())).status).toBe(403);
    expect(state.keys).not.toHaveBeenCalled();
    expect(state.rank).not.toHaveBeenCalled();
    expect(state.findings).not.toHaveBeenCalled();
  });
  it('ignores all caller-supplied tenant, model, prompt and permission fields and returns no-store', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(state.keys).toHaveBeenCalledWith(context);
    expect(state.findings).toHaveBeenCalledWith(context, ['contracts:read']);
    expect(state.rank).toHaveBeenCalledWith(context, []);
  });
});
