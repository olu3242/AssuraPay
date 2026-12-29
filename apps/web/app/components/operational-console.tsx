'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { OperationalSnapshot } from '../../lib/operational-reads';
import { scopedGet } from './scoped-fetch';
export function OperationalConsole() {
  const [snapshot, setSnapshot] = useState<OperationalSnapshot>();
  const [message, setMessage] = useState('Loading operational evidence…');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true);
    try {
      const result = await scopedGet<OperationalSnapshot>('/api/v1/operations');
      if (result.kind === 'ok') {
        setSnapshot(result.value);
        setMessage('');
      } else {
        setSnapshot(undefined);
        setMessage(
          result.kind === 'forbidden'
            ? 'Your active role cannot read workspace operations.'
            : 'Operational evidence is unavailable. Try again or contact support.',
        );
      }
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section
      className="card"
      data-testid="operational-console"
      aria-busy={busy}
    >
      <h2>Operational evidence</h2>
      <button onClick={() => void refresh()} disabled={busy}>
        Refresh evidence
      </button>
      <p role="status">{message}</p>
      {snapshot && (
        <>
          <p>
            Observed {new Date(snapshot.checkedAt).toLocaleString()}. Provider
            connectivity has not been probed by this report.
          </p>
          <h3>Read coverage</h3>
      {snapshot.relay && <p>Relay observation: {snapshot.relay.worker}. Execution model: {snapshot.relay.executionModel}. Continuous scheduling: {snapshot.relay.continuousScheduling}. Last durable drain: {snapshot.relay.lastDrainedAt ? new Date(snapshot.relay.lastDrainedAt).toLocaleString() : 'No recorded drain'}.</p>}
          <ul>
            {Object.entries(snapshot.coverage).map(([name, status]) => (
              <li key={name}>
                {name}:{' '}
                {status === 'OBSERVED'
                  ? 'Observed'
                  : 'Restricted by your permissions'}
              </li>
            ))}
          </ul>
          <h3>Recorded exceptions</h3>
          {snapshot.alerts.length ? (
            <ul>
              {snapshot.alerts.map((alert) => (
                <li key={alert.code}>
                  <strong>
                    {alert.severity}: {alert.code} ({alert.count})
                  </strong>
                  <p>
                    {alert.action}{' '}
                    {alert.href !== '/operations' && <Link href={alert.href}>Open workspace records</Link>}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              No exceptions found in the records your permissions allow.
              Restricted sections and external services remain unverified.
            </p>
          )}
          <h3>Queue and outcome counts</h3>
          <dl>
            {Object.entries(snapshot.metrics).map(([name, count]) => (
              <div key={name}>
                <dt>{name.replace(/([A-Z])/g, ' $1')}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <p>
            <Link href="/execution-orchestration">Open delivery workspace</Link>
          </p>
        </>
      )}
    </section>
  );
}
