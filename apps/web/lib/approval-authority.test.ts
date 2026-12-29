import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ decide: vi.fn(), roles: vi.fn(), authorize: vi.fn() }));
vi.mock('./trust-app', () => ({ agreements: { approvals: { decide: mocks.decide } }, authorizedContextForRoute: mocks.authorize, errorResponse: () => Response.json({ error: 'DENIED' }, { status: 403 }) }));
vi.mock('./approval-authority', () => ({ approvalRoles: mocks.roles }));
import { POST } from '../app/api/v1/approval-requests/[id]/decisions/route';

describe('approval role claims are not client authority', () => {
  it('passes only the server-derived role set to the approval engine', async () => {
    const context = { actorUserId: 'reviewer' };
    mocks.authorize.mockResolvedValue(context);
    mocks.roles.mockResolvedValue(['LEGAL_REVIEWER']);
    mocks.decide.mockResolvedValue({ status: 'APPROVED' });
    const response = await POST(new Request('https://app.example.test/api/v1/approval-requests/request/decisions', { method: 'POST', body: JSON.stringify({ decision: 'APPROVE', roles: ['FORGED_ADMINISTRATOR'] }) }), { params: Promise.resolve({ id: 'request' }) });
    expect(response.ok).toBe(true);
    expect(mocks.decide).toHaveBeenCalledWith(context, 'request', 'APPROVE', [], ['LEGAL_REVIEWER']);
  });
});
