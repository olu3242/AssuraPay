'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BusinessIcon } from './business-icon';
import { StatusBadge } from './status-badge';
import { identityRequest, scopedGet, scopedRequest } from './scoped-fetch';

type Options = {
  agreements: {
    id: string;
    title: string;
    reference: string;
    documents: { id: string; number: number; contentHash: string }[];
  }[];
};
type Invitation = {
  id: string;
  contractId: string;
  documentVersionId: string;
  documentHash: string;
  recipientName: string;
  recipientMasked: string;
  proposedRole: string;
  channel: string;
  status: string;
  generation: number;
  expiresAt: string;
  claimedBy?: string;
  deliveries: {
    id: string;
    status: string;
    deliveryStatus?: string;
    attempts: number;
    channel: string;
  }[];
  initiatorAccepted?: boolean;
  counterpartyAccepted?: boolean;
  responses: { decision: string; reason?: string; createdAt: string }[];
};
type Recipient = {
  recipientName: string;
  businessName: string;
  contact: string;
  channel: 'EMAIL' | 'SMS';
};
const emptyRecipient = (): Recipient => ({
  recipientName: '',
  businessName: '',
  contact: '',
  channel: 'EMAIL',
});
const errors: Record<string, string> = {
  INVITATION_CONFIGURATION_REQUIRED:
    'Invitation services need configuration. Your agreement remains available.',
  INVITATION_VERSION_MISMATCH:
    'Choose the current agreement version and provide its exact reviewed text.',
  INVITATION_ALREADY_ACTIVE:
    'An active invitation already exists for this counterparty and agreement.',
  INVITATION_RATE_LIMITED:
    'The invitation limit has been reached. Please wait before trying again.',
  COUNTERPARTY_ACCEPTANCE_REQUIRED:
    'All counterparties must claim their invitations and accept the current version.',
  COUNTERPARTY_VERIFICATION_REQUIRED:
    'Complete the required party and representative verification.',
  COUNTERPARTY_TRUST_ASSESSMENT_REQUIRED:
    'Complete the required assurance review before signatures.',
  INVITATION_AMENDMENT_REQUIRED:
    'Resolve the requested amendment in a new agreement version before acceptance.',
  INVITATION_CONTACT_VERIFICATION_REQUIRED:
    'Verify ownership of the invited contact before continuing.',
  INVITATION_RECIPIENT_MISMATCH:
    'Sign in with the verified invited contact, or complete invited phone verification.',
  INVITATION_CLOSED:
    'This invitation is closed. Contact the sender for an updated invitation.',
};
export function invitationMessage(code: string) {
  return (
    errors[code] ??
    code
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, (letter) => letter.toUpperCase())
  );
}

export function CounterpartyInvitations({
  contractId,
}: {
  contractId?: string;
}) {
  const [rows, setRows] = useState<Invitation[]>(),
    [options, setOptions] = useState<Options>(),
    [parties, setParties] = useState<{ id: string; displayName: string }[]>([]),
    [selected, setSelected] = useState(contractId ?? ''),
    [version, setVersion] = useState(''),
    [party, setParty] = useState(''),
    [role, setRole] = useState<'BUYER' | 'SELLER'>('BUYER'),
    [terms, setTerms] = useState(''),
    [message, setMessage] = useState(''),
    [personalMessage, setPersonalMessage] = useState(''),
    [recipients, setRecipients] = useState<Recipient[]>([emptyRecipient()]),
    [busy, setBusy] = useState(false),
    [received, setReceived] = useState<
      { invitationId: string; createdAt: string }[]
    >([]);
  const load = useCallback(async () => {
    const [list, choices, partyList, inbox] = await Promise.all([
      scopedGet<Invitation[]>(
        '/api/v1/counterparty-invitations' +
          (contractId ? '?contractId=' + encodeURIComponent(contractId) : ''),
      ),
      scopedGet<Options>('/api/v1/counterparty-invitations/options'),
      scopedGet<{ id: string; displayName: string }[]>('/api/v1/parties'),
      identityRequest<{ invitationId: string; createdAt: string }[]>(
        '/api/v1/counterparty-invitations/received',
      ),
    ]);
    if (list.kind === 'ok') setRows(list.value);
    else
      setMessage(
        list.kind === 'error'
          ? invitationMessage(list.detail)
          : 'Choose an authorized workspace to manage sent invitations.',
      );
    if (choices.kind === 'ok') setOptions(choices.value);
    if (partyList.kind === 'ok') setParties(partyList.value);
    if (inbox.kind === 'ok') setReceived(inbox.value);
  }, [contractId]);
  useEffect(() => {
    void load();
  }, [load]);
  const agreement = options?.agreements.find((row) => row.id === selected);
  async function action(id: string, operation: string, body: unknown = {}) {
    setBusy(true);
    setMessage('');
    try {
      const result = await scopedRequest<{
        url?: string;
        readyForSignature?: boolean;
        reason?: string;
      }>(
        '/api/v1/counterparty-invitations/' +
          encodeURIComponent(id) +
          '/' +
          operation,
        { body, idempotencyKey: crypto.randomUUID() },
      );
      if (result.kind !== 'ok') {
        setMessage(
          result.kind === 'error'
            ? invitationMessage(result.detail)
            : 'This action requires authorization in the agreement workspace.',
        );
        return;
      }
      if (result.value.url) {
        await navigator.clipboard.writeText(result.value.url);
        setMessage(
          'Recipient-bound invitation link copied. Share it only with the invited contact.',
        );
      } else if (operation === 'readiness')
        setMessage(
          result.value.readyForSignature
            ? 'Acceptance and verification checks passed. Continue through governed signature and activation checks.'
            : invitationMessage(
                result.value.reason ?? 'COUNTERPARTY_ACCEPTANCE_REQUIRED',
              ),
        );
      else
        setMessage(
          operation === 'accept-version'
            ? 'Your acceptance of this exact agreement version was recorded.'
            : 'Invitation updated. Delivery and agreement acceptance remain separate.',
        );
      await load();
    } catch {
      setMessage('The action could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const invitations = recipients.map((recipient) => ({
      ...recipient,
      contractId: selected,
      documentVersionId: version,
      initiatorPartyId: party,
      initiatorRole: role,
      proposedRole: role === 'BUYER' ? 'SELLER' : 'BUYER',
      personalMessage,
      termsText: terms,
    }));
    try {
      const bulk = invitations.length > 1;
      const result = await scopedRequest<{
        results?: { status: string; error?: string }[];
        delivery?: { sent: number; failed: number };
      }>(
        bulk
          ? '/api/v1/counterparty-invitations/bulk'
          : '/api/v1/counterparty-invitations',
        {
          body: bulk ? { invitations } : invitations[0],
          idempotencyKey: crypto.randomUUID(),
        },
      );
      if (result.kind !== 'ok') {
        setMessage(
          result.kind === 'error'
            ? invitationMessage(result.detail)
            : 'Your current workspace cannot initiate this invitation.',
        );
        return;
      }
      const refused =
        result.value.results?.filter((row) => row.status === 'REFUSED') ?? [];
      setMessage(
        refused.length
          ? `${invitations.length - refused.length} created; ${refused.length} refused. ${refused.map((row) => invitationMessage(row.error ?? 'INVITATION_UNAVAILABLE')).join(' ')}`
          : 'Invitation records created. Review the delivery status below.',
      );
      await load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="invitation-console"
      aria-label="Counterparty invitations"
    >
      <h2 className="icon-heading">
        <BusinessIcon name="counterparty" />
        Counterparty Invitation & Onboarding
      </h2>
      <p>
        Either party can start the agreement. Invite the other party to review,
        negotiate and accept its exact terms.
      </p>
      {rows ? (
        <dl className="invitation-metrics">
          <div>
            <dt>Created</dt>
            <dd>{rows.length}</dd>
          </div>
          <div>
            <dt>Awaiting claim</dt>
            <dd>{rows.filter((row) => row.status === 'PENDING').length}</dd>
          </div>
          <div>
            <dt>Invitation claimed</dt>
            <dd>{rows.filter((row) => row.status === 'ACCEPTED').length}</dd>
          </div>
        </dl>
      ) : (
        <p role="status">Reading authorized invitation records…</p>
      )}
      <details className="panel">
        <summary className="icon-label">
          <BusinessIcon name="register" />
          Invite your counterparty
        </summary>
        <form
          className="invitation-form"
          onSubmit={(event) => void send(event)}
        >
          <label htmlFor="inv-agreement">Agreement</label>
          <select
            id="inv-agreement"
            required
            value={selected}
            disabled={Boolean(contractId)}
            onChange={(event) => {
              setSelected(event.target.value);
              setVersion('');
            }}
          >
            <option value="">Choose your agreement</option>
            {options?.agreements.map((row) => (
              <option value={row.id} key={row.id}>
                {row.reference} — {row.title}
              </option>
            ))}
          </select>
          <p>
            <Link href="/contracts">Create or revise an agreement</Link> before
            inviting a counterparty. Its document text must be available for
            verified review.
          </p>
          <label htmlFor="inv-version">Agreement version</label>
          <select
            id="inv-version"
            value={version}
            required
            onChange={(event) => setVersion(event.target.value)}
          >
            <option value="">Choose a document version</option>
            {agreement?.documents.map((row) => (
              <option key={row.id} value={row.id}>
                Version {row.number}
              </option>
            ))}
          </select>
          <label htmlFor="inv-party">Your contractual party</label>
          <select
            id="inv-party"
            value={party}
            required
            onChange={(event) => setParty(event.target.value)}
          >
            <option value="">
              Choose your individual or organization party
            </option>
            {parties.map((row) => (
              <option key={row.id} value={row.id}>
                {row.displayName}
              </option>
            ))}
          </select>
          <p>
            <Link href="/parties">Manage parties and verification</Link>
          </p>
          <label htmlFor="inv-role">Your commercial role</label>
          <select
            id="inv-role"
            value={role}
            onChange={(event) =>
              setRole(event.target.value as 'BUYER' | 'SELLER')
            }
          >
            <option value="BUYER">Buyer — invite seller</option>
            <option value="SELLER">Seller — invite buyer</option>
          </select>
          <label htmlFor="inv-terms">
            Exact agreement text for recipient review
          </label>
          <textarea
            id="inv-terms"
            value={terms}
            required
            maxLength={20000}
            rows={6}
            onChange={(event) => setTerms(event.target.value)}
          />
          <p>
            The text must match the selected version. Agreement amounts and
            payment terms remain inside verified review.
          </p>
          {recipients.map((recipient, index) => (
            <fieldset key={index}>
              <legend>Counterparty {index + 1}</legend>
              <label htmlFor={'inv-name-' + index}>Full name</label>
              <input
                id={'inv-name-' + index}
                required
                maxLength={120}
                value={recipient.recipientName}
                onChange={(event) =>
                  setRecipients((rows) =>
                    rows.map((row, position) =>
                      position === index
                        ? { ...row, recipientName: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              <label htmlFor={'inv-business-' + index}>
                Business name (optional)
              </label>
              <input
                id={'inv-business-' + index}
                maxLength={160}
                value={recipient.businessName}
                onChange={(event) =>
                  setRecipients((rows) =>
                    rows.map((row, position) =>
                      position === index
                        ? { ...row, businessName: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              <label htmlFor={'inv-channel-' + index}>Invitation method</label>
              <select
                id={'inv-channel-' + index}
                value={recipient.channel}
                onChange={(event) =>
                  setRecipients((rows) =>
                    rows.map((row, position) =>
                      position === index
                        ? {
                            ...row,
                            channel: event.target.value as 'EMAIL' | 'SMS',
                            contact: '',
                          }
                        : row,
                    ),
                  )
                }
              >
                <option value="EMAIL">Email</option>
                <option value="SMS">
                  SMS — provider configuration required
                </option>
              </select>
              <label htmlFor={'inv-contact-' + index}>
                {recipient.channel === 'EMAIL'
                  ? 'Email address'
                  : 'Phone number, including country code'}
              </label>
              <input
                id={'inv-contact-' + index}
                required
                type={recipient.channel === 'EMAIL' ? 'email' : 'tel'}
                autoComplete={recipient.channel === 'EMAIL' ? 'email' : 'tel'}
                maxLength={254}
                value={recipient.contact}
                onChange={(event) =>
                  setRecipients((rows) =>
                    rows.map((row, position) =>
                      position === index
                        ? { ...row, contact: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              {recipients.length > 1 ? (
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() =>
                    setRecipients((rows) =>
                      rows.filter((_, position) => position !== index),
                    )
                  }
                >
                  Remove counterparty {index + 1}
                </button>
              ) : null}
            </fieldset>
          ))}
          <button
            className="button button--secondary"
            type="button"
            disabled={recipients.length >= 20}
            onClick={() => setRecipients((rows) => [...rows, emptyRecipient()])}
          >
            <BusinessIcon name="create" size="sm" />
            Add another counterparty
          </button>
          <label htmlFor="inv-message">Personal message (optional)</label>
          <textarea
            id="inv-message"
            maxLength={1000}
            rows={3}
            value={personalMessage}
            onChange={(event) => setPersonalMessage(event.target.value)}
          />
          <p>
            Your message is shown after contact verification. Invitation
            notifications contain minimal information.
          </p>
          <p>
            Receiving or claiming this invitation is separate from accepting the
            agreement. It grants no access to unrelated workspace records or
            authority over payments.
          </p>
          <button
            className="button button--primary"
            disabled={busy || !options}
          >
            <BusinessIcon
              name={busy ? 'processing' : 'notification'}
              size="sm"
              className={busy ? 'icon-processing' : undefined}
            />
            {busy ? 'Recording invitation…' : 'Send invitation'}
          </button>
        </form>
      </details>
      <p role="status" aria-live="polite">
        {message}
      </p>
      <div className="invitation-list">
        {rows?.map((row) => (
          <article key={row.id} className="card">
            <h3 className="icon-heading">
              <BusinessIcon
                name={row.proposedRole === 'SELLER' ? 'seller' : 'buyer'}
              />
              {row.recipientName}
            </h3>
            <p>
              {row.recipientMasked} · {row.channel}
            </p>
            <p>
              Invitation: <StatusBadge status={row.status} />
            </p>
            <p>
              Agreement acceptance:{' '}
              {row.counterpartyAccepted
                ? 'Counterparty accepted this version'
                : 'Awaiting counterparty acceptance'}
              ;{' '}
              {row.initiatorAccepted
                ? 'you accepted'
                : 'your acceptance is pending'}
              .
            </p>
            {row.responses.length ? (
              <details>
                <summary>Counterparty decisions and questions</summary>
                <ul>
                  {row.responses.map((response, index) => (
                    <li key={index}>
                      {response.decision.toLowerCase()} ·{' '}
                      {new Date(response.createdAt).toLocaleString()}
                      {response.reason ? <p>{response.reason}</p> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <p>Expires {new Date(row.expiresAt).toLocaleDateString()}</p>
            <ul>
              {row.deliveries.map((delivery) => (
                <li key={delivery.id}>
                  {delivery.channel}:{' '}
                  {delivery.deliveryStatus ??
                    (delivery.status === 'SENT'
                      ? 'Submitted to provider'
                      : delivery.status.toLowerCase())}{' '}
                  · attempts {delivery.attempts}
                </li>
              ))}
            </ul>
            <div className="invitation-actions">
              {row.status === 'PENDING' ? (
                <>
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    onClick={() => void action(row.id, 'share')}
                  >
                    <BusinessIcon name="link" size="sm" />
                    Copy bound link
                  </button>
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    onClick={() => void action(row.id, 'resend')}
                  >
                    Resend
                  </button>
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Revoke this unclaimed invitation?'))
                        void action(row.id, 'revoke');
                    }}
                  >
                    Revoke
                  </button>
                </>
              ) : null}
              {row.status === 'EXPIRED' ? (
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={busy}
                  onClick={() => void action(row.id, 'resend')}
                >
                  Reinvite
                </button>
              ) : null}
              {row.status === 'ACCEPTED' ? (
                <>
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'I have reviewed and accept this exact agreement version. This does not authorize any payment.',
                        )
                      )
                        void action(row.id, 'accept-version', {
                          documentVersionId: row.documentVersionId,
                          documentHash: row.documentHash,
                        });
                    }}
                  >
                    Accept agreement version
                  </button>
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={busy}
                    onClick={() => void action(row.id, 'readiness')}
                  >
                    Check activation prerequisites
                  </button>
                </>
              ) : null}
              {version &&
              version !== row.documentVersionId &&
              selected === row.contractId ? (
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={busy || !terms}
                  onClick={() =>
                    void action(row.id, 'replace', {
                      documentVersionId: version,
                      termsText: terms,
                    })
                  }
                >
                  Invite to revised version
                </button>
              ) : null}
              <Link
                className="icon-label"
                href={
                  '/records/contracts/' + encodeURIComponent(row.contractId)
                }
              >
                <BusinessIcon name="agreement" size="sm" />
                View agreement
              </Link>
            </div>
          </article>
        ))}
      </div>
      {rows?.length === 0 ? (
        <p>No invitations have been created in this authorized view.</p>
      ) : null}
      <button
        className="button button--secondary"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await scopedRequest<{
              recovery: { expired: number; reminders: number };
            }>('/api/v1/counterparty-invitations/recover', {
              body: {},
              idempotencyKey: crypto.randomUUID(),
            });
            setMessage(
              result.kind === 'ok'
                ? `${result.value.recovery.reminders} due reminders queued; ${result.value.recovery.expired} expired invitations recorded.`
                : result.kind === 'error'
                  ? invitationMessage(result.detail)
                  : 'Authorization is required.',
            );
            await load();
          } finally {
            setBusy(false);
          }
        }}
      >
        Recover delivery and due reminders
      </button>
      <h3 className="icon-heading">
        <BusinessIcon name="counterparty" />
        Invitations you have claimed
      </h3>
      {received.length ? (
        <ul>
          {received.map((row) => (
            <li key={row.invitationId}>
              <button
                type="button"
                className="button button--secondary"
                onClick={async () => {
                  const result = await identityRequest(
                    '/api/v1/counterparty-invitations/received',
                    {
                      body: { invitationId: row.invitationId },
                      idempotencyKey: crypto.randomUUID(),
                    },
                  );
                  if (result.kind === 'ok')
                    location.assign('/invitations/claim');
                  else
                    setMessage(
                      'This invitation is unavailable for your identity.',
                    );
                }}
              >
                Review invitation from{' '}
                {new Date(row.createdAt).toLocaleDateString()}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Claim an invitation from its secure link to add it here.</p>
      )}
    </section>
  );
}
