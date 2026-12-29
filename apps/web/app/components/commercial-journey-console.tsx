'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { JOURNEY_STAGES } from '../../lib/commercial-journey-stages';
import type { CommercialJourney } from '../../lib/commercial-journey';
import { scopedGet, type ScopedResult } from './scoped-fetch';

type ContractOption = { id: string; contractNumber?: string; title?: string };
const displayStatus = (value?: string) =>
  value ? value.replace(/_/g, ' ').toLowerCase() : 'Recorded';

function failure(kind: Exclude<ScopedResult<unknown>['kind'], 'ok'>) {
  if (kind === 'forbidden')
    return 'You do not have access to these records in the active workspace.';
  if (kind === 'signed-out') return 'Sign in to view your commercial journey.';
  if (kind === 'not-found')
    return 'This commitment was not found in the active workspace.';
  return 'The journey could not be loaded. Refresh to try again.';
}

export function CommercialJourneyConsole({
  initialContract,
}: {
  initialContract: string;
}) {
  const [options, setOptions] = useState<ScopedResult<ContractOption[]>>();
  const [selected, setSelected] = useState(initialContract);
  const [result, setResult] = useState<ScopedResult<CommercialJourney>>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    void scopedGet<ContractOption[]>('/api/v1/contracts').then((value) => {
      if (!current) return;
      setOptions(value);
      if (value.kind === 'ok')
        setSelected((id) => id || value.value[0]?.id || '');
    });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    setResult(undefined);
    if (selected && options?.kind === 'ok') {
      void scopedGet<CommercialJourney>(
        `/api/v1/contracts/${encodeURIComponent(selected)}/journey`,
      ).then((value) => {
        if (current) setResult(value);
      });
    }
    return () => {
      current = false;
    };
  }, [selected, options, revision]);
  if (!options) return <p role="status">Loading commitments…</p>;
  if (options.kind !== 'ok')
    return (
      <section className="card">
        <p role="alert">{failure(options.kind)}</p>
        <Link href="/start">Return to workspace</Link>
      </section>
    );
  if (!options.value.length && !selected)
    return (
      <section className="card">
        <h2>No commitments yet</h2>
        <p>Start with an agreement or accept a counterparty invitation.</p>
        <Link className="button button--primary" href="/contracts">
          Open agreements
        </Link>
      </section>
    );

  const journey = result?.kind === 'ok' ? result.value : undefined;
  return (
    <section className="journey-console" data-testid="commercial-journey">
      <section className="card journey-selector">
        <div>
          <label htmlFor="journey-contract">Choose a commitment</label>
          <select
            id="journey-contract"
            value={selected}
            onChange={(event) => {
              setResult(undefined);
              setSelected(event.target.value);
            }}
          >
            {selected &&
              !options.value.some((item) => item.id === selected) && (
                <option value={selected}>Requested commitment</option>
              )}
            {options.value.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.contractNumber, item.title]
                  .filter(Boolean)
                  .join(' · ') || item.id}
              </option>
            ))}
          </select>
        </div>
        <button
          className="button button--secondary"
          type="button"
          onClick={() => {
            setResult(undefined);
            setRevision((value) => value + 1);
          }}
        >
          Refresh journey
        </button>
      </section>
      {!result && <p role="status">Loading linked records…</p>}
      {result && result.kind !== 'ok' && (
        <p role="alert">{failure(result.kind)}</p>
      )}
      {journey && (
        <>
          <section className="card journey-heading">
            <h2>{journey.contract.label}</h2>
            <p>
              Contract status:{' '}
              <strong>{displayStatus(journey.contract.status)}</strong>
            </p>
            <p>
              Record status is shown as stored. A recorded item is not proof
              that the next step is authorized. AssuraPay never holds funds.
            </p>
          </section>
          <div className="journey-stages" aria-label="Commercial lifecycle">
            {JOURNEY_STAGES.map((stage, index) => (
              <details
                key={stage.title}
                className="card journey-stage"
                open={index === 0 ? true : undefined}
              >
                <summary>
                  <span className="journey-step">{index + 1}</span>
                  <strong>{stage.title}</strong>
                </summary>
                <p>{stage.detail}</p>
                {stage.types.map((type) => {
                  const entry = journey.types.find(
                    (item) => item.type === type,
                  );
                  if (!entry) return null;
                  return (
                    <div key={type} className="journey-record-group">
                      <h3>{entry.title}</h3>
                      {entry.coverage !== 'visible' && (
                        <p>
                          {entry.coverage === 'restricted'
                            ? 'Restricted by your permissions.'
                            : 'Partial coverage: some related records may be restricted.'}
                        </p>
                      )}
                      {entry.records?.length === 0 && (
                        <p>No linked records visible.</p>
                      )}
                      {entry.records && entry.records.length > 0 && (
                        <ul>
                          {entry.records.map((record) => (
                            <li key={record.id}>
                              <Link
                                href={`/records/${type}/${encodeURIComponent(record.id)}`}
                              >
                                {record.label}
                              </Link>
                              <span className="journey-status">
                                {displayStatus(record.status)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {entry.truncated && (
                        <p>
                          Showing the first 25 linked records. Open individual
                          records for related items.
                        </p>
                      )}
                    </div>
                  );
                })}
                <Link
                  className="button button--secondary"
                  href={`${stage.href}?contract=${encodeURIComponent(journey.contract.id)}`}
                >
                  {stage.tools}
                </Link>
              </details>
            ))}
          </div>
          <details className="card journey-stage">
            <summary>
              <strong>Workflow automation & approvals</strong>
            </summary>
            {journey.automation.coverage === 'restricted' ? (
              <p>Workflow tracking is restricted by your permissions.</p>
            ) : (
              <>
                {journey.automation.flows.length === 0 && (
                  <p>No linked commercial workflow instances are recorded.</p>
                )}
                {journey.automation.flows.map((flow) => (
                  <div className="journey-record-group" key={flow.id}>
                    <h3>Workflow {flow.id}</h3>
                    <p>Status: {displayStatus(flow.state)}</p>
                    <ul>
                      {flow.steps.map((step) => (
                        <li key={step.title}>
                          <span>{step.title}</span>
                          <span className="journey-status">
                            {displayStatus(step.state)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {journey.automation.truncated && (
                  <p>Showing the first 25 workflow instances.</p>
                )}
              </>
            )}
            <p>
              The flow waits for committed engine events and required human
              decisions. It does not authorize a payment.
            </p>
            <Link className="button button--secondary" href="/approvals">
              Open approvals
            </Link>
          </details>
        </>
      )}
    </section>
  );
}
