import { createHash } from 'node:crypto';
import type { PaymentProviderGateway } from './index';

export type ProviderEnvironment = Record<string, string | undefined>;
export class FinancialProviderError extends Error {
  constructor(readonly code: string, readonly retryable = false) { super(code); this.name = 'FinancialProviderError'; }
}

/** Live mode is deliberately closed until the institutional custody and production gates are certified. */
export function paystackConfiguration(env: ProviderEnvironment) {
  if (env.PAYMENT_PROVIDER && env.PAYMENT_PROVIDER !== 'paystack') throw new FinancialProviderError('PAYMENT_PROVIDER_UNSUPPORTED');
  if (env.LIVE_PAYMENTS_ENABLED === 'true' || (env.PAYMENT_MODE && env.PAYMENT_MODE !== 'sandbox'))
    throw new FinancialProviderError('LIVE_PAYMENTS_NOT_AUTHORIZED');
  if (!env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) throw new FinancialProviderError('PAYSTACK_SANDBOX_KEY_REQUIRED');
  return { secretKey: env.PAYSTACK_SECRET_KEY };
}

export const paystackReference = (key: string) => 'ap_' + createHash('sha256').update(key).digest('hex').slice(0, 40);
export function paystackTransferReference(input: Parameters<PaymentProviderGateway['submitPayment']>[0]) {
  if (!input.providerReferenceScheme || input.providerReferenceScheme === 'legacy-v0') return paystackReference(input.idempotencyKey);
  if (input.providerReferenceScheme !== 'workspace-v1' || !input.workspaceId) throw new FinancialProviderError('PAYMENT_REFERENCE_SCOPE_REQUIRED');
  return paystackReference(JSON.stringify(['workspace-v1', input.workspaceId, input.idempotencyKey]));
}
const amount = (value: number) => { if (!Number.isSafeInteger(value) || value <= 0) throw new FinancialProviderError('PROVIDER_AMOUNT_INVALID'); };
const currency = (value: string) => { if (value !== 'NGN') throw new FinancialProviderError('PROVIDER_CURRENCY_UNSUPPORTED'); };

/** Provider API adapter. It holds no balances and never represents a virtual account as escrow. */
export class PaystackAdapter implements PaymentProviderGateway {
  constructor(private readonly environment: () => ProviderEnvironment, private readonly transport: typeof fetch = fetch) {}

  async request(path: string, method = 'GET', payload?: unknown): Promise<Record<string, unknown>> {
    const { secretKey } = paystackConfiguration(this.environment());
    try {
      const response = await this.transport('https://api.paystack.co' + path, {
        method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      if (!response.ok) throw new FinancialProviderError(response.status === 429 ? 'PAYSTACK_RATE_LIMITED' : 'PAYSTACK_REQUEST_REJECTED', response.status === 429 || response.status >= 500);
      const body = await response.json() as { status?: unknown; data?: unknown };
      if (body?.status !== true || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) throw new FinancialProviderError('PAYSTACK_RESPONSE_INVALID');
      const data = body.data as Record<string, unknown>;
      if (data.domain && data.domain !== 'test') throw new FinancialProviderError('PAYSTACK_MODE_MISMATCH');
      return data;
    } catch (error) {
      if (error instanceof FinancialProviderError) throw error;
      throw new FinancialProviderError('PAYSTACK_UNAVAILABLE', true);
    }
  }

  async initializeCollection(input: { email: string; amountMinor: number; currency: string; reference: string; callbackUrl?: string }) {
    amount(input.amountMinor); currency(input.currency);
    return this.request('/transaction/initialize', 'POST', { email: input.email, amount: input.amountMinor, currency: input.currency, reference: paystackReference(input.reference), ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}) });
  }
  async verifyCollection(reference: string, expected?: { amountMinor: number; currency: string }) {
    const result = await this.request('/transaction/verify/' + encodeURIComponent(reference));
    if (result.reference !== reference) throw new FinancialProviderError('PAYSTACK_REFERENCE_MISMATCH');
    if (expected && (result.amount !== expected.amountMinor || result.currency !== expected.currency)) throw new FinancialProviderError('PAYSTACK_COLLECTION_MISMATCH');
    return result;
  }
  createCustomer(input: { email: string; firstName?: string; lastName?: string }) {
    return this.request('/customer', 'POST', { email: input.email, first_name: input.firstName, last_name: input.lastName });
  }
  createVirtualAccount(input: { customerReference: string; preferredBank?: string }) {
    return this.request('/dedicated_account', 'POST', { customer: input.customerReference, preferred_bank: input.preferredBank });
  }
  resolveBeneficiary(input: { accountNumber: string; bankCode: string }) {
    return this.request('/bank/resolve?account_number=' + encodeURIComponent(input.accountNumber) + '&bank_code=' + encodeURIComponent(input.bankCode));
  }
  registerRecipient(input: { name: string; accountNumber: string; bankCode: string; currency: string }) {
    currency(input.currency);
    return this.request('/transferrecipient', 'POST', { type: 'nuban', name: input.name, account_number: input.accountNumber, bank_code: input.bankCode, currency: input.currency });
  }
  async submitPayment(input: Parameters<PaymentProviderGateway['submitPayment']>[0]) {
    if (input.providerKey !== 'paystack') throw new FinancialProviderError('PROVIDER_KEY_MISMATCH');
    amount(input.amountMinor); currency(input.currency);
    const reference = paystackTransferReference(input);
    // Every retry carries the same reference. The provider, rather than an in-process cache, owns deduplication.
    let result: Record<string, unknown>;
    try {
      result = await this.request('/transfer', 'POST', { source: 'balance', amount: input.amountMinor, currency: input.currency, recipient: input.beneficiaryReference, reference, reason: 'AssuraPay certified-work settlement' });
    } catch (error) {
      if (!(error instanceof FinancialProviderError) || (!error.retryable && error.code !== 'PAYSTACK_REQUEST_REJECTED')) throw error;
      // An uncertain response or duplicate reference is resolved by a provider read,
      // never a fresh reference or an inferred success.
      try {
        result = await this.verifyTransfer(reference);
      } catch { throw error; }
      this.requireRecipient(result, input.beneficiaryReference);
    }
    if (result.reference !== reference || result.amount !== input.amountMinor || result.currency !== input.currency) throw new FinancialProviderError('PAYSTACK_TRANSFER_MISMATCH');
    if (!['pending', 'success', 'otp', 'queued', 'received', 'failed', 'reversed'].includes(String(result.status))) throw new FinancialProviderError('PAYSTACK_TRANSFER_STATUS_UNKNOWN');
    return { providerReference: reference, status: ['failed', 'reversed'].includes(String(result.status)) ? 'REJECTED' as const : 'ACCEPTED' as const };
  }
  async verifyTransfer(reference: string) {
    const result = await this.request('/transfer/verify/' + encodeURIComponent(reference));
    if (result.reference !== reference) throw new FinancialProviderError('PAYSTACK_REFERENCE_MISMATCH');
    return result;
  }
  private requireRecipient(result: Record<string, unknown>, expected: string) {
    const recipient = result.recipient;
    const code = typeof recipient === 'string' ? recipient : recipient && typeof recipient === 'object' ? (recipient as Record<string, unknown>).recipient_code : undefined;
    if (code !== expected) throw new FinancialProviderError('PAYSTACK_TRANSFER_RECIPIENT_MISMATCH');
  }
  async getStatus(input: Parameters<PaymentProviderGateway['getStatus']>[0]) {
    if (input.providerKey !== 'paystack') throw new FinancialProviderError('PROVIDER_KEY_MISMATCH');
    const result = await this.verifyTransfer(input.providerReference);
    if ((input.amountMinor !== undefined && result.amount !== input.amountMinor) || (input.currency !== undefined && result.currency !== input.currency)) throw new FinancialProviderError('PAYSTACK_TRANSFER_MISMATCH');
    if (input.beneficiaryReference) this.requireRecipient(result, input.beneficiaryReference);
    const statuses = { success: 'SETTLED', failed: 'FAILED', reversed: 'REVERSED', pending: 'PENDING', otp: 'PENDING', queued: 'PENDING', received: 'PENDING' } as const;
    const status = statuses[String(result.status) as keyof typeof statuses];
    if (!status) throw new FinancialProviderError('PAYSTACK_TRANSFER_STATUS_UNKNOWN');
    return { status };
  }
  async refund(input: { transactionReference: string; amountMinor: number; currency: string; reason: string }) {
    amount(input.amountMinor); currency(input.currency);
    const original = await this.verifyCollection(input.transactionReference);
    if (original.status !== 'success' || original.currency !== input.currency || typeof original.amount !== 'number' || original.amount < input.amountMinor) throw new FinancialProviderError('PAYSTACK_REFUND_NOT_ELIGIBLE');
    // Refund retries are never automatic: an uncertain response must be reconciled before a new request.
    return this.request('/refund', 'POST', { transaction: input.transactionReference, amount: input.amountMinor, currency: input.currency, merchant_note: input.reason });
  }
  reconcile(reference: string) { return this.verifyTransfer(reference); }
}

/** Institutional settlement is a separate contract; a Paystack account is not its implementation. */
export interface InstitutionalSettlementAdapter {
  readonly institutionId: string;
  readonly custodyAgreementReference: string;
  confirmSegregatedFunding(input: { externalAccountReference: string; amountMinor: number; currency: string }): Promise<{ confirmed: boolean; evidenceReference: string }>;
  submitAuthorizedSettlement(input: { authorizationReference: string; beneficiaryReference: string; amountMinor: number; currency: string; idempotencyKey: string }): Promise<{ institutionReference: string }>;
  verifySettlement(reference: string): Promise<{ status: 'PENDING' | 'SETTLED' | 'FAILED'; evidenceReference: string }>;
}

/** These instructions require an authorized institution and independent legal authority. */
export interface InstitutionalTreasuryAdapter extends InstitutionalSettlementAdapter {
  submitTreasuryDisbursement(input: { treasuryMandateReference: string; appropriationReference: string; authorizationReference: string; beneficiaryReference: string; amountMinor: number; currency: string; idempotencyKey: string }): Promise<{ institutionReference: string }>;
  verifyBond(input: { bondReference: string; issuerReference: string; beneficiaryReference: string; amountMinor: number; currency: string }): Promise<{ verified: boolean; evidenceReference: string; expiresAt: string }>;
  submitAuthorizedOffset(input: { legalAuthorityReference: string; debitObligationReference: string; creditObligationReference: string; amountMinor: number; currency: string; idempotencyKey: string }): Promise<{ institutionReference: string }>;
}
