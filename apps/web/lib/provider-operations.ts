import { createHash } from 'node:crypto';
import {
  RefundPolicyService,
  PaystackAdapter,
  paystackReference,
} from '@assurapay/settlement-execution';
import {
  canonicalJson,
  requireActiveWorkspace,
  type RequestContext,
} from '@assurapay/shared';
import { trustStore } from './persistence';
import { providerRecordId } from './provider-events';

export const PROVIDER_OPERATIONS = {
  collections: 'funding-commitments:create',
  customers: 'parties:create',
  'virtual-accounts': 'funding-commitments:create',
  'resolve-beneficiary': 'payment-instructions:create',
  recipients: 'payment-instructions:create',
  'verify-collection': 'funding-commitments:create',
  'verify-transfer': 'payment-instructions:create',
  refunds: 'payment-instructions:reverse',
} as const;
export type ProviderOperationName = keyof typeof PROVIDER_OPERATIONS;
type OperationRecord = {
  id: string;
  workspaceId: string;
  tenantId?: string;
  operation: string;
  payloadDigest: string;
  state: 'PENDING' | 'SUCCEEDED';
  reference?: string;
  amountMinor?: number;
  currency?: string;
  result?: Record<string, unknown>;
};
const text = (body: Record<string, unknown>, key: string): string => {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim())
    throw new Error('PROVIDER_INPUT_REQUIRED:' + key);
  return value.trim();
};
const money = (body: Record<string, unknown>): number => {
  const value = body.amountMinor;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
    throw new Error('PROVIDER_AMOUNT_INVALID');
  return value;
};

/** Unknown network outcomes stay pending and must be reconciled, rather than sent a second time. */
export async function executeProviderOperation(
  context: RequestContext,
  operation: ProviderOperationName,
  body: Record<string, unknown>,
  key: string | null,
) {
  requireActiveWorkspace(context);
  const adapter = new PaystackAdapter(() => process.env);
  if (operation === 'refunds')
    return new RefundPolicyService(trustStore, adapter).submit(
      context,
      text(body, 'refundRequestId'),
    );
  const workspaceId = context.activeWorkspaceId!;
  const readOnly = [
    'resolve-beneficiary',
    'verify-collection',
    'verify-transfer',
  ].includes(operation);
  let record: OperationRecord | undefined;
  if (!readOnly) {
    if (!key || key.length > 200)
      throw new Error('PROVIDER_IDEMPOTENCY_KEY_REQUIRED');
    const id = providerRecordId(`${workspaceId}:${operation}:${key}`);
    const payloadDigest = createHash('sha256')
      .update(canonicalJson(body))
      .digest('hex');
    const existing = (
      await trustStore.list<OperationRecord>('providerOperations')
    ).find((row) => row.id === id && row.workspaceId === workspaceId);
    if (existing) {
      if (existing.payloadDigest !== payloadDigest)
        throw new Error('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
      if (existing.state !== 'SUCCEEDED')
        throw new Error('PROVIDER_OUTCOME_REQUIRES_RECONCILIATION');
      return {
        ...existing.result,
        reference: existing.reference,
        duplicate: true,
      };
    }
    record = {
      id,
      workspaceId,
      tenantId: context.tenantId,
      operation,
      payloadDigest,
      state: 'PENDING',
      ...(operation === 'collections'
        ? {
            reference: paystackReference(`${workspaceId}:${key}`),
            amountMinor: money(body),
            currency: text(body, 'currency'),
          }
        : {}),
    };
    const requested = record;
    await trustStore.transaction(async (tx) => {
      await tx.append('providerOperations', requested);
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId,
        eventType: 'ProviderOperationRequested',
        aggregateType: 'ProviderOperation',
        aggregateId: requested.id,
        correlationId: context.correlationId,
        metadata: { operation, provider: 'paystack' },
      });
    });
  }
  let result: Record<string, unknown>;
  switch (operation) {
    case 'collections':
      result = await adapter.initializeCollection({
        email: text(body, 'email'),
        amountMinor: money(body),
        currency: text(body, 'currency'),
        reference: `${workspaceId}:${key}`,
      });
      break;
    case 'customers':
      result = await adapter.createCustomer({ email: text(body, 'email') });
      break;
    case 'virtual-accounts':
      result = await adapter.createVirtualAccount({
        customerReference: text(body, 'customerReference'),
      });
      break;
    case 'resolve-beneficiary':
      result = await adapter.resolveBeneficiary({
        accountNumber: text(body, 'accountNumber'),
        bankCode: text(body, 'bankCode'),
      });
      break;
    case 'recipients':
      result = await adapter.registerRecipient({
        name: text(body, 'name'),
        accountNumber: text(body, 'accountNumber'),
        bankCode: text(body, 'bankCode'),
        currency: text(body, 'currency'),
      });
      break;
    case 'verify-collection':
      result = await adapter.verifyCollection(text(body, 'reference'), {
        amountMinor: money(body),
        currency: text(body, 'currency'),
      });
      break;
    case 'verify-transfer':
      result = await adapter.verifyTransfer(text(body, 'reference'));
      break;
  }
  // Do not return reusable card authorizations or persist bank-account numbers from provider responses.
  const safe = Object.fromEntries(
    [
      'reference',
      'status',
      'amount',
      'currency',
      'customer_code',
      'recipient_code',
      'transfer_code',
      'id',
      'account_name',
      'bank',
    ]
      .filter(
        (field) =>
          typeof result[field] === 'string' ||
          typeof result[field] === 'number',
      )
      .map((field) => [field, result[field]]),
  );
  if (record) {
    await trustStore.replace('providerOperations', {
      ...record,
      state: 'SUCCEEDED',
      result: safe,
      reference:
        typeof result.reference === 'string' ? result.reference : undefined,
    });
    await trustStore.audit({
      actorId: context.actorUserId,
      tenantId: context.tenantId,
      workspaceId,
      eventType: 'ProviderOperationCompleted',
      aggregateType: 'ProviderOperation',
      aggregateId: record.id,
      correlationId: context.correlationId,
      metadata: { operation, provider: 'paystack' },
    });
  }
  return {
    ...safe,
    ...(typeof result.authorization_url === 'string'
      ? { checkoutUrl: result.authorization_url }
      : {}),
    ...(operation === 'virtual-accounts' &&
    typeof result.account_number === 'string'
      ? {
          accountNumber: result.account_number,
          custodyClassification: 'COLLECTION_ACCOUNT_NOT_ESCROW',
        }
      : {}),
  };
}
