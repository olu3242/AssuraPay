'use client';

import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { sampleWorkflowGuidance } from '../../../lib/sample-workflow-guidance';
import Image from 'next/image';
import {
  evaluateSampleDeliveryProof,
  sampleDeliveryProof,
  SAMPLE_DELIVERY_POLICY,
  SAMPLE_SCENARIOS,
  type SampleScenario,
} from '../../../lib/delivery-proof-preview';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Landmark,
  LockKeyhole,
  RotateCcw,
  Sparkles,
  ChevronDown,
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
type SampleAuditEvent = { role: Lens | 'Sample automation'; action: string };
const sampleAuditStart: SampleAuditEvent[] = [
  { role: 'Enterprises', action: 'Sample terms locked' },
  { role: 'Sellers', action: 'Sample evidence captured' },
  { role: 'Sample automation', action: 'Automated delivery checks passed' },
];
const checks = [
  ['Specification v3', '24 units · agreed acceptance conditions'],
  ['Packing slip #9918', 'Compare submitted quantity with PO-8841'],
  ['Field photo & GPS', 'Review photo contents and agreed delivery location'],
] as const;

export type CommitmentSandboxHandle = { openBuyerReview: () => void };

export default function CommitmentSandbox({
  ref,
}: {
  ref?: Ref<CommitmentSandboxHandle>;
}) {
  const [lens, setLens] = useState<Lens>('Buyers');
  const reviewPanel = useRef<HTMLDetailsElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      openBuyerReview: () => {
        setLens('Buyers');
        if (reviewPanel.current) {
          reviewPanel.current.open = true;
          reviewPanel.current.scrollIntoView({
            block: 'start',
            behavior: 'auto',
          });
          reviewPanel.current
            .querySelector('summary')
            ?.focus({ preventScroll: true });
        }
      },
    }),
    [],
  );

  const [terms, setTerms] = useState(true);
  const [evidence, setEvidence] = useState(true);
  const [scenario, setScenario] = useState<SampleScenario>('matching');
  const [trackingRequired, setTrackingRequired] = useState(true);
  const [reviewed, setReviewed] = useState<boolean[]>([false, false, false]);
  const [accepted, setAccepted] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [settled, setSettled] = useState(false);
  const [audit, setAudit] = useState<SampleAuditEvent[]>(sampleAuditStart);
  const record = (action: string, role: SampleAuditEvent['role'] = lens) =>
    setAudit((events) => [...events, { role, action }]);
  const reset = () => {
    setLens('Buyers');
    setTerms(true);
    setEvidence(true);
    setScenario('matching');
    setTrackingRequired(true);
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
  const proof = evidence ? sampleDeliveryProof(scenario) : null;
  const policy = { ...SAMPLE_DELIVERY_POLICY, trackingRequired };
  const evaluation = evaluateSampleDeliveryProof(policy, proof);
  const automatedPass = terms && evaluation.passes;
  const eligible = automatedPass && accepted;
  const canAccept = automatedPass && reviewed.every(Boolean);
  const guidance = sampleWorkflowGuidance({
    terms,
    evidence,
    evaluation,
    reviewed,
    accepted,
    authorized,
    settled,
  });
  const recordAutomaticChecks = (passes: boolean) =>
    record(
      passes
        ? 'Automated delivery checks passed'
        : 'Automated delivery checks blocked',
      'Sample automation',
    );
  const proofChecks = (
    <div className="ap-proof-checks" data-testid="sample-automated-checks">
      <h3>Automated delivery checks</h3>
      <p role="status">
        {!terms
          ? 'Lock terms to run checks.'
          : automatedPass
            ? 'All required sample checks passed.'
            : 'Blocked — resolve required evidence before approval.'}
      </p>
      {evaluation.checks.map((check) => (
        <div
          className="ap-proof-check"
          key={check.id}
          data-status={check.status}
        >
          <strong>{check.label}</strong>
          <span>
            {check.status === 'PASS'
              ? 'Passed'
              : check.status === 'FAIL'
                ? 'Blocked'
                : 'Not required'}
          </span>
          <small>{check.detail}</small>
        </div>
      ))}
      {proof && (
        <figure className="ap-proof-photo">
          <Image
            src="/images/acquisition-delivery.webp"
            alt="Illustrative equipment delivery, not a verified field photograph"
            width={1536}
            height={1024}
            unoptimized
          />
          <figcaption>
            Sample image · fingerprint check only. A human must review photo
            contents.
          </figcaption>
        </figure>
      )}
    </div>
  );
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
          { label: 'Evidence captured', done: evidence },
          { label: 'Automated checks', done: automatedPass },
          { label: 'Delivery accepted', done: accepted },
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
      <details
        id="ai-native"
        className="ap-sandbox-guidance"
        data-testid="sample-ai-guidance"
      >
        <summary>
          <Sparkles size={17} aria-hidden="true" />
          <span>
            <strong>AI-native assistance</strong>
            <small>{guidance.title}</small>
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="ap-sandbox-guidance-body" aria-live="polite">
          <p>{guidance.explanation}</p>
          {guidance.blockers.length > 0 && (
            <ul>
              {guidance.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          )}
          {guidance.owner && (
            <button
              className="ap-button ap-button-secondary"
              type="button"
              onClick={() => {
                setLens(guidance.owner!);
                if (reviewPanel.current) reviewPanel.current.open = true;
              }}
            >
              Open {guidance.owner} view
            </button>
          )}
          <small>
            Rules-based sandbox preview, not a model inference. No approvals or
            payments are executed by assistance.
          </small>
        </div>
      </details>
      <details ref={reviewPanel} className="ap-delivery-preview">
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
                Review the automated checks, then confirm all three acceptance
                items.
              </p>
              <div
                className="ap-sample-order"
                data-testid="sample-order-review"
              >
                <h3>Order PO-8841</h3>
                <table aria-label="Sample commercial order line items">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Ordered / received</th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Commercial compressor units</td>
                      <td>
                        {SAMPLE_DELIVERY_POLICY.orderedQuantity} /{' '}
                        {proof?.deliveredQuantity ?? 0}
                      </td>
                      <td>$48,500.00</td>
                    </tr>
                  </tbody>
                </table>
                <div className="ap-sample-receipts">
                  <span>
                    {proof ? 'Sample photo attached' : 'Photo missing'}
                  </span>
                  <span>
                    {proof
                      ? `Packing slip #${proof.packingSlip}`
                      : 'Packing slip missing'}
                  </span>
                </div>
              </div>
              {proofChecks}
              {checks.map(([title, detail], index) => (
                <label className="ap-commitment-check" key={title}>
                  <input
                    type="checkbox"
                    checked={reviewed[index]}
                    disabled={!automatedPass || accepted}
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
                <ClipboardCheck size={16} /> Sample packing slip, photo,
                geocoded check-in and shipment tracking. Evidence{' '}
                {evidence ? 'captured' : 'not captured'}.
              </p>
              <label
                className="ap-commitment-label"
                htmlFor="sample-proof-scenario"
              >
                Sample delivery scenario
              </label>
              <select
                id="sample-proof-scenario"
                data-testid="sample-proof-scenario"
                value={scenario}
                disabled={evidence || settled}
                onChange={(event) =>
                  setScenario(event.target.value as SampleScenario)
                }
              >
                {SAMPLE_SCENARIOS.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ap-button ap-button-secondary"
                disabled={settled || (!terms && !evidence)}
                onClick={() => {
                  setEvidence(!evidence);
                  record(
                    evidence
                      ? 'Sample evidence cleared'
                      : 'Sample evidence captured',
                  );
                  invalidate();
                  if (!evidence)
                    recordAutomaticChecks(
                      evaluateSampleDeliveryProof(
                        policy,
                        sampleDeliveryProof(scenario),
                      ).passes,
                    );
                }}
              >
                {evidence ? 'Clear sample evidence' : 'Capture sample evidence'}
              </button>
              {proofChecks}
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
              <label className="ap-commitment-check">
                <input
                  type="checkbox"
                  checked={trackingRequired}
                  disabled={terms || settled}
                  onChange={(event) => {
                    setTrackingRequired(event.target.checked);
                    record(
                      event.target.checked
                        ? 'Sample tracking requirement added'
                        : 'Sample tracking requirement waived',
                    );
                    invalidate();
                  }}
                />
                <span>
                  <strong>Require sample shipment tracking</strong>
                  <small>Change only while terms are unlocked.</small>
                </span>
              </label>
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
                  if (!terms && evidence)
                    recordAutomaticChecks(evaluation.passes);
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
              <p>
                Automated verification:{' '}
                <strong>{automatedPass ? 'Passed' : 'Blocked'}</strong>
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
      <p className="ap-story-note">
        Illustrative records only · No live transaction.
      </p>
    </section>
  );
}
