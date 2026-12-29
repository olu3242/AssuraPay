import { createHash } from 'node:crypto';
import { currentTrustScope } from '@assurapay/database';
import type { TrustPersistence } from '@assurapay/shared';
import type {
  ExternalCustodyGateway,
  FundingCommitment,
} from '@assurapay/settlement-assurance';
import type {
  PaymentProviderGateway,
  PaymentInstruction,
} from '@assurapay/settlement-execution';

export const SIMULATED_PROVIDER = 'assurapay-qa-simulator';
const reference = (kind: string, ...parts: unknown[]) =>
  'sim_' +
  kind +
  '_' +
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 40);
const synthetic = (value: string, kind: string) =>
  new RegExp('^qa-' + kind + '-[a-z0-9-]{1,80}$').test(value);
const validAmount = (amount: unknown, currency: unknown) =>
  typeof amount === 'number' &&
  Number.isSafeInteger(amount) &&
  amount > 0 &&
  amount <= 1_000_000 &&
  currency === 'NGN';

function scope(env: Record<string, string | undefined>) {
  const actual = currentTrustScope();
  if (
    env.VERCEL_ENV !== 'preview' ||
    env.LIVE_PAYMENTS_ENABLED !== 'false' ||
    env.PAYMENT_MODE !== 'sandbox' ||
    !env.ASSURAPAY_SIMULATED_SETTLEMENT_TENANT ||
    !env.ASSURAPAY_SIMULATED_SETTLEMENT_WORKSPACE ||
    actual?.tenantId !== env.ASSURAPAY_SIMULATED_SETTLEMENT_TENANT ||
    actual?.workspaceId !== env.ASSURAPAY_SIMULATED_SETTLEMENT_WORKSPACE ||
    !actual?.actorId
  )
    throw new Error('SIMULATED_SETTLEMENT_SCOPE_DENIED');
  return actual.workspaceId;
}

/** The simulator is explicitly non-financial: it produces only synthetic acknowledgements
 * for one named QA tenant/workspace in a Preview. It never makes a network request, never
 * accepts real recipient references, and is still behind the canonical assurance gateway. */
export function stagingSettlementSimulator(
  store: TrustPersistence,
  existing: PaymentProviderGateway,
  env: () => Record<string, string | undefined> = () => process.env,
): PaymentProviderGateway & ExternalCustodyGateway {
  return {
    async confirmFunding(input) {
      if (input.providerKey !== SIMULATED_PROVIDER)
        throw new Error('INSTITUTIONAL_CUSTODY_PROVIDER_REQUIRED');
      const workspaceId = scope(env());
      if (
        !synthetic(input.externalCustodyReference, 'funding') ||
        !validAmount(input.amountMinor, input.currency)
      )
        throw new Error('SIMULATED_FUNDING_INPUT_INVALID');
      const match = (
        await store.list<FundingCommitment>('fundingCommitments')
      ).filter(
        (row) =>
          row.workspaceId === workspaceId &&
          row.providerKey === SIMULATED_PROVIDER &&
          row.externalCustodyReference === input.externalCustodyReference &&
          row.committedAmountMinor === input.amountMinor &&
          row.currency === input.currency &&
          row.status === 'PENDING_CONFIRMATION',
      );
      if (match.length !== 1)
        throw new Error('SIMULATED_FUNDING_REFERENCE_DENIED');
      return {
        confirmed: true,
        providerConfirmationReference: reference(
          'funding',
          workspaceId,
          match[0].id,
          input.externalCustodyReference,
        ),
      };
    },
    async submitPayment(input) {
      if (input.providerKey !== SIMULATED_PROVIDER)
        return existing.submitPayment(input);
      const workspaceId = scope(env());
      if (
        input.workspaceId !== workspaceId ||
        !synthetic(input.beneficiaryReference, 'recipient') ||
        !validAmount(input.amountMinor, input.currency)
      )
        throw new Error('SIMULATED_PAYMENT_INPUT_INVALID');
      const rows = (
        await store.list<PaymentInstruction>('paymentInstructions')
      ).filter(
        (row) =>
          row.workspaceId === workspaceId &&
          row.idempotencyKey === input.idempotencyKey &&
          row.providerKey === SIMULATED_PROVIDER &&
          row.beneficiaryReference === input.beneficiaryReference &&
          row.amountMinor === input.amountMinor &&
          row.currency === input.currency &&
          ['DRAFT', 'FAILED'].includes(row.status),
      );
      if (rows.length !== 1)
        throw new Error('SIMULATED_PAYMENT_REFERENCE_DENIED');
      return {
        status: 'ACCEPTED',
        providerReference: reference(
          'payment',
          workspaceId,
          input.idempotencyKey,
        ),
      };
    },
    async getStatus(input) {
      if (input.providerKey !== SIMULATED_PROVIDER)
        return existing.getStatus(input);
      const workspaceId = scope(env());
      if (
        !input.beneficiaryReference ||
        !synthetic(input.beneficiaryReference, 'recipient') ||
        !validAmount(input.amountMinor, input.currency)
      )
        throw new Error('SIMULATED_PAYMENT_INPUT_INVALID');
      const rows = (
        await store.list<PaymentInstruction>('paymentInstructions')
      ).filter(
        (row) =>
          row.workspaceId === workspaceId &&
          row.providerKey === SIMULATED_PROVIDER &&
          row.providerReference === input.providerReference &&
          reference('payment', workspaceId, row.idempotencyKey) ===
            input.providerReference &&
          row.beneficiaryReference === input.beneficiaryReference &&
          row.amountMinor === input.amountMinor &&
          row.currency === input.currency &&
          ['SUBMITTED', 'SETTLED'].includes(row.status),
      );
      if (rows.length !== 1)
        throw new Error('SIMULATED_PAYMENT_REFERENCE_DENIED');
      return { status: 'SETTLED' };
    },
  };
}
