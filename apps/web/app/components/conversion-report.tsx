'use client';
import { useEffect, useState } from 'react';
import { scopedGet } from './scoped-fetch';
type Report = {
  leadCount: number;
  events: Record<string, number>;
  leads: {
    id: string;
    name: string;
    organization: string;
    intent: string;
    notificationStatus: string;
  }[];
};
export function ConversionReport() {
  const [result, setResult] = useState<Report>();
  const [status, setStatus] = useState(
    'Loading authorized conversion reporting…',
  );
  useEffect(() => {
    let cancelled = false;
    void scopedGet<Report>('/api/v1/conversions').then((response) => {
      if (cancelled) return;
      if (response.kind === 'ok') {
        setResult(response.value);
        setStatus('');
      } else
        setStatus(
          'Conversion reporting is unavailable or your role does not permit access.',
        );
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <section>
      <p role="status">{status}</p>
      {result ? (
        <>
          <div className="product-demo-grid">
            <article>
              Recorded enquiries<strong>{result.leadCount}</strong>
            </article>
            {Object.entries(result.events).map(([event, count]) => (
              <article key={event}>
                {event.replaceAll('_', ' ')}
                <strong>{count}</strong>
              </article>
            ))}
          </div>
          <p>
            Counts come from consented events and recorded enquiries. Funnel
            events contain no visitor identity, agreement contents or financial
            records.
          </p>
          <ul>
            {result.leads.map((row) => (
              <li key={row.id}>
                {row.organization} · {row.intent} · notification{' '}
                {row.notificationStatus} · {row.id}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
