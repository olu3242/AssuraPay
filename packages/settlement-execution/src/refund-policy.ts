import { createHash } from 'node:crypto';
import {
  requireActiveWorkspace,
  type RequestContext,
  type TrustPersistence,
} from '@assurapay/shared';

export type RefundRequest = {
  id: string;
  tenantId: string;
  workspaceId: string;
  collectionReference: string;
  amountMinor: number;
  currency: string;
  reason: string;
  requestedBy: string;
  createdAt: string;
  status: 'REQUESTED' | 'APPROVED' | 'SUBMITTING' | 'SUBMITTED';
  approvedBy?: string;
  providerRefundId?: string;
};
export interface RefundProvider {
  verifyCollection(reference: string): Promise<Record<string, unknown>>;
  refund(input: {
    transactionReference: string;
    amountMinor: number;
    currency: string;
    reason: string;
  }): Promise<Record<string, unknown>>;
}

/** One collection-bound approval may be consumed once, even when an executor changes its retry key. */
export class RefundPolicyService {
  constructor(
    private readonly store: TrustPersistence,
    private readonly provider: RefundProvider,
  ) {}
  private async request(context: RequestContext, id: string) {
    requireActiveWorkspace(context);
    const request = (
      await this.store.list<RefundRequest>('refundRequests')
    ).find(
      (row) => row.id === id && row.workspaceId === context.activeWorkspaceId,
    );
    if (!request) throw new Error('REFUND_REQUEST_NOT_FOUND');
    return request;
  }
  async create(
    context: RequestContext,
    input: {
      collectionReference: string;
      amountMinor: number;
      currency: string;
      reason: string;
    },
  ) {
    requireActiveWorkspace(context);
    if (
      !Number.isSafeInteger(input.amountMinor) ||
      input.amountMinor <= 0 ||
      input.currency !== 'NGN' ||
      !input.reason?.trim() ||
      input.reason.length > 1000
    )
      throw new Error('REFUND_INPUT_INVALID');
    const collection = (
      await this.store.list<{
        workspaceId: string;
        operation: string;
        reference?: string;
      }>('providerOperations')
    ).find(
      (row) =>
        row.workspaceId === context.activeWorkspaceId &&
        row.operation === 'collections' &&
        row.reference === input.collectionReference,
    );
    if (!collection) throw new Error('REFUND_COLLECTION_NOT_FOUND');
    const verified = await this.provider.verifyCollection(
      input.collectionReference,
    );
    if (
      verified.status !== 'success' ||
      verified.currency !== input.currency ||
      typeof verified.amount !== 'number' ||
      !Number.isSafeInteger(verified.amount) ||
      verified.amount < input.amountMinor
    )
      throw new Error('REFUND_COLLECTION_NOT_ELIGIBLE');
    const hex = createHash('sha256')
      .update(
        `${context.activeWorkspaceId}:refund:${input.collectionReference}`,
      )
      .digest('hex');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
    if (
      (await this.store.list<RefundRequest>('refundRequests')).some(
        (row) => row.id === id && row.workspaceId === context.activeWorkspaceId,
      )
    )
      throw new Error('REFUND_COLLECTION_ALREADY_RESERVED');
    const request: RefundRequest = {
      id,
      tenantId: context.tenantId,
      workspaceId: context.activeWorkspaceId,
      collectionReference: input.collectionReference,
      amountMinor: input.amountMinor,
      currency: input.currency,
      reason: input.reason,
      requestedBy: context.actorUserId,
      createdAt: new Date().toISOString(),
      status: 'REQUESTED',
    };
    await this.store.transaction(async (tx) => {
      await tx.append('refundRequests', request);
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        aggregateType: 'RefundRequest',
        aggregateId: id,
        eventType: 'RefundRequested',
        correlationId: context.correlationId,
        metadata: {
          collectionReference: input.collectionReference,
          amountMinor: input.amountMinor,
          currency: input.currency,
        },
      });
    });
    return request;
  }
  async approve(context: RequestContext, id: string) {
    const request = await this.request(context, id);
    if (request.requestedBy === context.actorUserId)
      throw new Error('REFUND_SELF_APPROVAL_DENIED');
    if (request.status !== 'REQUESTED')
      throw new Error('REFUND_APPROVAL_STATE_INVALID');
    const approved: RefundRequest = {
      ...request,
      status: 'APPROVED',
      approvedBy: context.actorUserId,
    };
    await this.store.transaction(async (tx) => {
      await tx.append('refundApprovals', {
        id,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        requestId: id,
        approverId: context.actorUserId,
        approvedAt: new Date().toISOString(),
      });
      await tx.replace('refundRequests', approved);
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        aggregateType: 'RefundRequest',
        aggregateId: id,
        eventType: 'RefundApproved',
        correlationId: context.correlationId,
        metadata: { collectionReference: request.collectionReference },
      });
    });
    return approved;
  }
  async submit(context: RequestContext, id: string) {
    const request = await this.request(context, id);
    if (request.status === 'SUBMITTED')
      return {
        id,
        providerRefundId: request.providerRefundId,
        duplicate: true,
      };
    if (
      request.status !== 'APPROVED' ||
      !request.approvedBy ||
      request.approvedBy === request.requestedBy
    )
      throw new Error('REFUND_INDEPENDENT_APPROVAL_REQUIRED');
    const approval = (
      await this.store.list<{
        id: string;
        workspaceId: string;
        approverId: string;
      }>('refundApprovals')
    ).find(
      (row) =>
        row.id === id &&
        row.workspaceId === request.workspaceId &&
        row.approverId === request.approvedBy,
    );
    if (!approval) throw new Error('REFUND_INDEPENDENT_APPROVAL_REQUIRED');
    // Append-only consumption is the distributed single-winner boundary, committed before the network call.
    await this.store.transaction(async (tx) => {
      await tx.append('refundConsumptions', {
        id,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        consumedBy: context.actorUserId,
        consumedAt: new Date().toISOString(),
      });
      await tx.replace('refundRequests', { ...request, status: 'SUBMITTING' });
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        aggregateType: 'RefundRequest',
        aggregateId: id,
        eventType: 'RefundSubmissionRequested',
        correlationId: context.correlationId,
        metadata: {},
      });
    });
    // Unknown outcomes remain SUBMITTING and require provider reconciliation; never automatically resubmit.
    const result = await this.provider.refund({
      transactionReference: request.collectionReference,
      amountMinor: request.amountMinor,
      currency: request.currency,
      reason: request.reason,
    });
    if (typeof result.id !== 'number' && typeof result.id !== 'string')
      throw new Error('REFUND_PROVIDER_RESPONSE_INVALID');
    await this.store.transaction(async (tx) => {
      await tx.replace('refundRequests', {
        ...request,
        status: 'SUBMITTED',
        providerRefundId: String(result.id),
      });
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: request.workspaceId,
        aggregateType: 'RefundRequest',
        aggregateId: id,
        eventType: 'RefundSubmitted',
        correlationId: context.correlationId,
        metadata: { providerRefundId: String(result.id) },
      });
    });
    return { id, providerRefundId: String(result.id), status: 'SUBMITTED' };
  }
}
