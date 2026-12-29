'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Landmark,
  LockKeyhole,
  RotateCcw,
} from 'lucide-react';

/** This is a local illustrative commitment. No API, identity, provider, or money movement is involved. */
const lenses = [
  'Buyers',
  'Sellers',
  'Enterprises',
  'Finance Teams',
  'Institutions',
] as const;
type Lens = (typeof lenses)[number];
type SampleAuditEvent = { role: Lens; action: string };
const sampleAuditStart: SampleAuditEvent[] = [
  { role: 'Enterprises', action: 'Sample terms locked' },
  { role: 'Sellers', action: 'Sample evidence captured' },
];
const checks = [
  ['Specification v3', '24 units · agreed acceptance conditions'],
  ['Packing slip #9918', '24 of 24 units · matched to PO-8841'],
  ['Field photo & GPS', 'Sample site 04 · dock B'],
] as const;

export default function CommitmentSandbox() {
  const [lens, setLens] = useState<Lens>('Buyers');
  const [terms, setTerms] = useState(true);
  const [evidence, setEvidence] = useState(true);
  const [reviewed, setReviewed] = useState<boolean[]>([false, false, false]);
  const [accepted, setAccepted] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [settled, setSettled] = useState(false);
  const [audit, setAudit] = useState<SampleAuditEvent[]>(sampleAuditStart);
  const record = (action: string) =>
    setAudit((events) => [...events, { role: lens, action }]);
  const reset = () => {
    setLens('Buyers');
    setTerms(true);
    setEvidence(true);
    setReviewed([false, false, false]);
    setAccepted(false);
    setAuthorized(false);
    setSettled(false);
    setAudit(sampleAuditStart);
  };
  const invalidate = () => {
    setReviewed([false, false, false]);
    setAccepted(false);
    setAuthorized(false);
    setSettled(false);
    if (accepted || authorized)
      record('Sample acceptance and authorization invalidated');
  };
  const eligible = terms && evidence && accepted;
  const canAccept = terms && evidence && reviewed.every(Boolean);
  return (
    <section
      id="commitment-sandbox"
      className="ap-commitment"
      aria-labelledby="commitment-title"
      data-testid="commitment-sandbox"
    >
      <div className="ap-commitment-top">
        <div>
          <small>#AP-4092 · Sample data</small>
          <h2 id="commitment-title">Commercial equipment rollout</h2>
        </div>
        <button
          type="button"
          className="ap-icon-button"
          onClick={reset}
          aria-label="Reset sandbox"
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div className="ap-commitment-amount">
        <strong>$48,500.00</strong>
        <span>
          {settled
            ? 'Simulated settlement complete'
            : authorized
              ? 'Simulated authorization'
              : accepted
                ? 'Evidence accepted'
                : 'Review pending'}
        </span>
      </div>
      <div
        className="ap-commitment-progress"
        aria-label="Sample commitment status"
      >
        {[
          { label: 'Terms agreed', done: terms },
          { label: 'Delivery verified', done: accepted },
          { label: 'Payment authorized', done: authorized },
          { label: 'Simulated settlement', done: settled },
        ].map((step) => (
          <div key={step.label} data-done={step.done}>
            {step.done ? <CheckCircle2 size={15} /> : <LockKeyhole size={15} />}
            <span>{step.label}</span>
          </div>
        ))}
      </div>
      <label className="ap-commitment-label" htmlFor="commitment-role">
        Interactive role lens <small>One commitment · five views</small>
      </label>
      <select
        id="commitment-role"
        value={lens}
        onChange={(event) => setLens(event.target.value as Lens)}
      >
        {lenses.map((role) => (
          <option key={role}>{role}</option>
        ))}
      </select>
      <details className="ap-delivery-preview">
        <summary className="ap-delivery-preview-top">
          <span>
            {lens === 'Buyers'
              ? 'Review delivery evidence'
              : lens === 'Sellers'
                ? 'Delivery evidence'
                : lens === 'Enterprises'
                  ? 'Commitment terms'
                  : lens === 'Finance Teams'
                    ? 'Release readiness'
                    : 'Audit & external settlement'}
          </span>
          <small>Sample data</small>
          <span aria-hidden="true">⌄</span>
        </summary>
        <div className="ap-delivery-preview-body ap-commitment-body">
          {lens === 'Buyers' && (
            <>
              <p>
                Accept all three matched items before approving the illustrative
                delivery.
              </p>
              {checks.map(([title, detail], index) => (
                <label className="ap-commitment-check" key={title}>
                  <input
                    type="checkbox"
                    checked={reviewed[index]}
                    disabled={!evidence || !terms || accepted}
                    onChange={(event) =>
                      setReviewed((old) =>
                        old.map((item, i) =>
                          i === index ? event.target.checked : item,
                        ),
                      )
                    }
                  />
                  <span>
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </span>
                </label>
              ))}
              <button
                type="button"
                className="ap-button ap-button-primary"
                disabled={!canAccept || accepted}
                onClick={() => {
                  setAccepted(true);
                  record('Sample delivery evidence accepted');
                }}
              >
                {accepted
                  ? 'Sample evidence accepted'
                  : 'Approve sample delivery evidence'}
              </button>
              {!authorized && (
                <p>
                  Payment awaits authorization. Evidence acceptance alone does
                  not release funds.
                </p>
              )}
            </>
          )}
          {lens === 'Sellers' && (
            <>
              <p>
                <ClipboardCheck size={16} /> Sample packing slip, photo and GPS
                evidence {evidence ? 'captured' : 'not captured'}.
              </p>
              <button
                type="button"
                className="ap-button ap-button-secondary"
                disabled={settled}
                onClick={() => {
                  setEvidence(!evidence);
                  record(
                    evidence
                      ? 'Sample evidence cleared'
                      : 'Sample evidence captured',
                  );
                  invalidate();
                }}
              >
                {evidence ? 'Clear sample evidence' : 'Capture sample evidence'}
              </button>
              <p>
                Seller evidence must be reviewed by an authorized buyer or
                verifier.
              </p>
            </>
          )}
          {lens === 'Enterprises' && (
            <>
              <p>
                <FileText size={16} /> Specification v3 · 24 units · photo, GPS
                and packing slip.
              </p>
              <button
                type="button"
                className="ap-button ap-button-secondary"
                disabled={settled}
                onClick={() => {
                  setTerms(!terms);
                  record(
                    terms ? 'Sample terms reopened' : 'Sample terms locked',
                  );
                  invalidate();
                }}
              >
                {terms ? 'Reopen sample terms' : 'Simulate mutual terms lock'}
              </button>
              <p>
                Changing the terms invalidates the sample acceptance and
                authorization.
              </p>
            </>
          )}
          {lens === 'Finance Teams' && (
            <>
              <p>
                Terms {terms ? 'locked' : 'unlocked'} · evidence{' '}
                {accepted ? 'accepted' : 'pending'}.
              </p>
              <p data-testid="sample-payment-eligibility">
                Sample payment eligibility:{' '}
                <strong>{eligible ? 'Eligible' : 'Not eligible'}</strong>
              </p>
              <button
                type="button"
                className="ap-button ap-button-primary"
                disabled={!eligible || authorized}
                onClick={() => {
                  setAuthorized(true);
                  record('Sample release authorization recorded');
                }}
              >
                {authorized
                  ? 'Sample authorization recorded'
                  : 'Simulate release authorization'}
              </button>
              <p>
                Real releases additionally require certified work, funding,
                approvals and all governed checks.
              </p>
            </>
          )}
          {lens === 'Institutions' && (
            <>
              <p>
                <Landmark size={16} /> External settlement rail ·{' '}
                {settled
                  ? 'simulated settlement complete'
                  : authorized
                    ? 'sample attestation prepared'
                    : 'awaiting governed authorization'}
                .
              </p>
              <button
                type="button"
                className="ap-button ap-button-primary"
                disabled={!eligible || !authorized || settled}
                onClick={() => {
                  setSettled(true);
                  record('Simulated external settlement completed');
                }}
              >
                {settled
                  ? 'Sample settlement recorded'
                  : 'Simulate external settlement'}
              </button>
              <h3 className="ap-commitment-audit-title">Sample audit trail</h3>
              <ol
                className="ap-commitment-audit"
                data-testid="sample-audit-trail"
                tabIndex={0}
                aria-label="Sample audit events"
              >
                {audit.map((event, index) => (
                  <li key={index}>
                    <strong>{event.action}</strong>
                    <small>{event.role}</small>
                  </li>
                ))}
              </ol>
              <p>
                Illustrative, browser-local events; not a signed or durable
                audit record. Reset to try a new sample.
              </p>
              <p>No funds are transferred in this example.</p>
            </>
          )}
        </div>
      </details>
      <p className="ap-commitment-custody">
        <LockKeyhole size={15} /> <strong>$0 custody</strong> · AssuraPay does
        not hold funds.
      </p>
      <p className="ap-story-note">
        Interactive sandbox · illustrative records only. No bank connection or
        live transaction.
      </p>
    </section>
  );
}
