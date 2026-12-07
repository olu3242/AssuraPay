'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusinessIcon } from './business-icon';
import { StatusBadge } from './status-badge';
import { identityRequest } from './scoped-fetch';

type Preview = {
  proposedRole: 'BUYER' | 'SELLER';
  recipientMasked: string;
  channel: 'EMAIL' | 'SMS';
  expiresAt: string;
  status: string;
};
type Review = {
  invitedBy?: string;
  invitation: { id: string; status: string; claimedBy?: string };
  agreement: {
    title: string;
    reference: string;
    documentVersionId: string;
    documentHash: string;
    termsText: string;
    superseded: boolean;
  };
  personalMessage: string;
  responses: {
    id: string;
    decision: string;
    reason: string;
    createdAt: string;
  }[];
  acceptance?: { acceptedAt: string };
};
export function InvitationRecipient() {
  const token = useRef<string | undefined>(undefined);
  const [preview, setPreview] = useState<Preview>(),
    [review, setReview] = useState<Review>(),
    [signedIn, setSignedIn] = useState(false),
    [message, setMessage] = useState('Checking your invitation…'),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(''),
    [acknowledged, setAcknowledged] = useState(false),
    [challenge, setChallenge] = useState(''),
    [code, setCode] = useState('');
  useEffect(() => {
    let current = true;
    token.current ??=
      location.hash.length > 1 ? location.hash.slice(1) : undefined;
    if (location.hash) history.replaceState(null, '', '/invitations/claim');
    void (async () => {
      try {
        const response = await fetch(
          '/api/public/invitations/session',
          token.current
            ? {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ token: token.current }),
                cache: 'no-store',
              }
            : { cache: 'no-store' },
        );
        if (!current) return;
        if (!response.ok) {
          setMessage(
            'This invitation is unavailable. Open the complete secure link or ask the sender for an updated invitation.',
          );
          return;
        }
        setPreview(await response.json());
        token.current = undefined;
        setMessage('Verify the invited contact to review the agreement.');
        const session = await fetch('/api/v1/auth/session', {
          cache: 'no-store',
        });
        if (current) setSignedIn(session.ok);
      } catch {
        if (current)
          setMessage(
            'Invitation services are temporarily unavailable. Please try again.',
          );
      }
    })();
    return () => {
      current = false;
    };
  }, []);
  const loadReview = useCallback(async () => {
    setBusy(true);
    try {
      const result = await identityRequest<Review>(
        '/api/v1/invitation-participation',
      );
      if (result.kind === 'ok') {
        setReview(result.value);
        setMessage(
          result.value.agreement.superseded
            ? 'The sender has prepared a newer version. Ask for an updated invitation.'
            : 'Contact verified. Review the exact agreement version below.',
        );
      } else
        setMessage(
          result.kind === 'signed-out'
            ? 'Sign in or register to verify your invited contact.'
            : 'Use the invited verified email, or complete phone verification, before protected details can be shown.',
        );
    } finally {
      setBusy(false);
    }
  }, []);
  async function act(action: string, body: unknown = {}) {
    setBusy(true);
    setMessage('');
    try {
      const result = await identityRequest<{
        challengeId?: string;
        delivery?: { sent: number; failed: number };
      }>('/api/v1/invitation-participation/' + action, {
        body,
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.kind !== 'ok') {
        setMessage(
          result.kind === 'error'
            ? result.detail === 'INVITATION_VERSION_MISMATCH'
              ? 'The agreement changed. Request an invitation to its current version.'
              : result.detail === 'INVITATION_AMENDMENT_REQUIRED'
                ? 'Your amendment request needs a revised agreement before acceptance.'
                : 'The action was refused. Verify the invited contact and use a current invitation.'
            : 'A verified sign-in is required.',
        );
        return;
      }
      if (result.value.challengeId) {
        setChallenge(result.value.challengeId);
        setMessage(
          (result.value.delivery?.sent ?? 0) > 0
            ? 'Verification message submitted to the provider. Enter the code when it arrives.'
            : 'Phone verification delivery is unavailable. Ask the sender for an email invitation or try again when SMS delivery is configured.',
        );
        return;
      }
      setMessage(
        action === 'claim'
          ? 'Invitation claimed. Agreement acceptance is a separate decision.'
          : action === 'respond'
            ? 'Your decision for this exact agreement version was recorded.'
            : 'Contact verification recorded.',
      );
      if (action !== 'decline') await loadReview();
      else setReview(undefined);
    } catch {
      setMessage('The action could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main
      className="invitation-landing"
      data-persona={preview?.proposedRole === 'BUYER' ? 'buyer' : 'seller'}
    >
      <div className="invitation-intro">
        <p className="eyebrow icon-label">
          <BusinessIcon
            name={preview?.proposedRole === 'BUYER' ? 'buyer' : 'seller'}
          />
          Commercial invitation
        </p>
        <h1>You’ve been invited to do business.</h1>
        <p className="lead">
          Review your invitation and establish your commercial relationship with
          confidence.
        </p>
        <p>
          Opening or claiming an invitation creates no contractual or financial
          obligation.
        </p>
      </div>
      <section className="card invitation-summary" aria-label="Your invitation">
        <h2 className="icon-heading">
          <BusinessIcon name="counterparty" />
          Your invitation
        </h2>
        {preview ? (
          <>
            <dl className="record-fields">
              <div>
                <dt>Proposed role</dt>
                <dd>{preview.proposedRole === 'BUYER' ? 'Buyer' : 'Seller'}</dd>
              </div>
              <div>
                <dt>Invited contact</dt>
                <dd>{preview.recipientMasked}</dd>
              </div>
              <div>
                <dt>Invitation status</dt>
                <dd>
                  <StatusBadge status={preview.status} />
                </dd>
              </div>
              <div>
                <dt>Claim deadline</dt>
                <dd>{new Date(preview.expiresAt).toLocaleDateString()}</dd>
              </div>
            </dl>
            <p>
              Contact verification protects agreement details. Your proposed
              role does not grant workspace permissions.
            </p>
            {signedIn ? (
              <button
                type="button"
                className="button button--primary"
                disabled={busy}
                onClick={() => void loadReview()}
              >
                <BusinessIcon name="inspection" size="sm" />
                Verify and review invitation
              </button>
            ) : (
              <div className="invitation-actions">
                <Link
                  className="button button--primary"
                  href={
                    '/auth/register?next=/invitations/claim&persona=' +
                    preview.proposedRole.toLowerCase()
                  }
                >
                  <BusinessIcon name="register" size="sm" />
                  Create an account
                </Link>
                <Link
                  className="button button--secondary"
                  href={
                    '/auth/sign-in?next=/invitations/claim&persona=' +
                    preview.proposedRole.toLowerCase()
                  }
                >
                  <BusinessIcon name="login" size="sm" />
                  Already have an account? Sign in
                </Link>
              </div>
            )}
            {signedIn && preview.channel === 'SMS' ? (
              <div className="invitation-form">
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void act('request-otp')}
                >
                  Verify invited phone
                </button>
                {challenge ? (
                  <>
                    <label htmlFor="inv-otp">Verification code</label>
                    <input
                      id="inv-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                    <button
                      className="button button--secondary"
                      disabled={busy || code.length !== 6}
                      type="button"
                      onClick={() =>
                        void act('verify-otp', { challengeId: challenge, code })
                      }
                    >
                      Confirm code
                    </button>
                  </>
                ) : null}
                <p>
                  SMS availability depends on the sender’s configured provider.
                </p>
              </div>
            ) : null}
          </>
        ) : (
          <p>Use the secure invitation link from your business partner.</p>
        )}
      </section>
      <p role="status" aria-live="polite">
        {message}
      </p>
      {review ? (
        <section className="card invitation-review">
          <p className="eyebrow">Verified agreement review</p>
          <h2>{review.agreement.title}</h2>
          {review.invitedBy ? <p>Invited by: {review.invitedBy}</p> : null}
          <p>Reference: {review.agreement.reference}</p>
          {review.personalMessage ? (
            <blockquote>{review.personalMessage}</blockquote>
          ) : null}
          <h3>Exact agreement version</h3>
          <pre className="invitation-terms">{review.agreement.termsText}</pre>
          <details>
            <summary>Version integrity</summary>
            <p className="invitation-fingerprint">
              {review.agreement.documentHash}
            </p>
          </details>
          {!review.invitation.claimedBy ? (
            <div className="invitation-actions">
              <button
                type="button"
                className="button button--primary"
                disabled={busy || review.agreement.superseded}
                onClick={() => void act('claim')}
              >
                Claim invitation
              </button>
              <label htmlFor="inv-decline-reason">
                Reason for declining the invitation
              </label>
              <textarea
                id="inv-decline-reason"
                value={reason}
                maxLength={2000}
                onChange={(event) => setReason(event.target.value)}
              />
              <button
                type="button"
                className="button button--secondary"
                disabled={busy || !reason.trim()}
                onClick={() => void act('decline', { reason })}
              >
                Decline invitation
              </button>
            </div>
          ) : (
            <>
              <p>
                Invitation claimed. Review and decide on the agreement
                separately.
              </p>
              {review.acceptance ? (
                <p role="status">
                  Your acceptance was recorded on{' '}
                  {new Date(review.acceptance.acceptedAt).toLocaleDateString()}.
                </p>
              ) : (
                <>
                  <label className="lifecycle-check">
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      onChange={(event) =>
                        setAcknowledged(event.target.checked)
                      }
                    />
                    I have reviewed and accept this exact agreement version on
                    my own behalf or with the required representative authority.
                  </label>
                  <button
                    className="button button--primary"
                    disabled={
                      busy || !acknowledged || review.agreement.superseded
                    }
                    type="button"
                    onClick={() =>
                      void act('respond', {
                        decision: 'ACCEPT',
                        documentVersionId: review.agreement.documentVersionId,
                        documentHash: review.agreement.documentHash,
                      })
                    }
                  >
                    <BusinessIcon name="agreement" size="sm" />
                    Accept agreement version
                  </button>
                </>
              )}
              <label htmlFor="inv-response-reason">
                Question, proposed amendment or decline reason
              </label>
              <textarea
                id="inv-response-reason"
                value={reason}
                maxLength={2000}
                rows={4}
                onChange={(event) => setReason(event.target.value)}
              />
              <div className="invitation-actions">
                {[
                  ['CLARIFICATION', 'Request clarification'],
                  ['AMENDMENT', 'Request amendment'],
                  ['DECLINE', 'Decline agreement'],
                ].map(([decision, label]) => (
                  <button
                    key={decision}
                    type="button"
                    className="button button--secondary"
                    disabled={
                      busy || !reason.trim() || review.agreement.superseded
                    }
                    onClick={() =>
                      void act('respond', {
                        decision,
                        reason,
                        documentVersionId: review.agreement.documentVersionId,
                        documentHash: review.agreement.documentHash,
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          <h3>Recorded responses</h3>
          {review.responses.length ? (
            <ul>
              {review.responses.map((row) => (
                <li key={row.id}>
                  <strong>{row.decision.toLowerCase()}</strong>: {row.reason}
                </li>
              ))}
            </ul>
          ) : (
            <p>No response has been recorded.</p>
          )}
          <p>
            Agreement activation still requires applicable verification,
            authority, assurance, approval and signature checks. Payment
            controls remain in force.
          </p>
        </section>
      ) : null}
    </main>
  );
}
