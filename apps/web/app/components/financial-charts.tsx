'use client';
import React, { useId, useState } from 'react';
import Link from 'next/link';
import type { FinancialPosition } from '../../lib/financial-reads';

/** Every series is a permission-scoped persisted-record projection, separated by currency. */
export function FinancialCharts({ positions, held }: { positions: FinancialPosition[]; held: ReadonlySet<string> }) {
  const [selected, setSelected] = useState('');
  const titleId = useId();
  const row = positions.find(position => position.currency === selected) ?? positions[0];
  if (!row) return <p>No financial records are available for charts.</p>;
  const stages = [
    { label: 'Entitlement', amount: row.confirmedEntitlementMinor, type: 'financial-entitlements' },
    { label: 'Confirmed funding', amount: row.confirmedCommittedMinor, type: 'funding-commitments' },
    { label: 'Reserved', amount: row.reservedMinor, type: 'fund-reservations' },
    { label: 'Requested', amount: row.requestedForReleaseMinor, type: 'release-requests' },
    { label: 'Authorized', amount: row.authorizedMinor, type: 'release-requests' },
    { label: 'Settled', amount: row.settledMinor, type: 'payment-instructions' },
    { label: 'Reconciled', amount: row.reconciledMinor, type: 'reconciliation-records' },
  ];
  const maximum = Math.max(1, ...stages.map(stage => stage.amount));
  const outcomes = [
    { label: 'Settled', amount: row.settledMinor, color: '#15803d' },
    { label: 'In flight', amount: row.inFlightMinor, color: '#1d4ed8' },
    { label: 'Failed', amount: row.failedMinor, color: '#b91c1c' },
    { label: 'Reversed', amount: row.reversedMinor, color: '#92400e' },
  ];
  const total = outcomes.reduce((sum, item) => sum + item.amount, 0);
  const amounts = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
  let offset = 0;
  const points = row.settledByMonth.map((point, index) => `${25 + index * (330 / Math.max(1, row.settledByMonth.length - 1))},${145 - point.amountMinor / Math.max(1, ...row.settledByMonth.map(item => item.amountMinor)) * 120}`).join(' ');
  return <section className="financial-charts" data-testid="financial-charts" aria-labelledby={titleId}>
    <h2 id={titleId}>Financial execution</h2>
    <label htmlFor={titleId + '-currency'}>Reporting currency</label>
    <select id={titleId + '-currency'} value={row.currency} onChange={event => setSelected(event.target.value)}>{positions.map(position => <option key={position.currency} value={position.currency}>{position.currency}</option>)}</select>
    <p>Exact integer minor units in {row.currency}. Stages describe recorded workflow amounts and overlap; they are not an account balance.</p>
    <p>Commitments awaiting provider confirmation: {amounts(row.awaitingProviderConfirmationMinor)}. These are excluded from confirmed funding.</p>
    <ol className="financial-chevrons" aria-label="Financial control stages">{stages.map(stage => <li key={stage.label}>{stage.label}</li>)}</ol>
    <div className="financial-chart-grid">
      <figure><figcaption>Control-stage waterfall</figcaption><svg viewBox="0 0 420 190" role="img" aria-label={`${row.currency} recorded financial control amounts`}>
        {stages.map((stage, index) => {
          const previous = index ? stages[index - 1].amount : 0;
          const lower = Math.min(previous, stage.amount), upper = Math.max(previous, stage.amount);
          return <g key={stage.label}><rect x={15 + index * 58} y={155 - upper / maximum * 125} width="35" height={Math.max(1, (upper - lower) / maximum * 125)} fill="var(--ap-accent-text, #1d4ed8)" /><text x={32 + index * 58} y="177" textAnchor="middle" fontSize="11">{index + 1}</text></g>;
        })}
      </svg><p>Columns 1–7 follow the stages above; differences show the recorded amount between adjacent controls.</p></figure>
      <figure><figcaption>Payment outcomes</figcaption>{total ? <svg viewBox="0 0 220 180" role="img" aria-label={`${row.currency} payment instruction amounts by current status`}>
        {outcomes.map(item => { const share = item.amount / total * 100; const start = offset; offset += share; return <circle key={item.label} cx="110" cy="85" r="55" fill="none" stroke={item.color} strokeWidth="23" pathLength="100" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={-start} transform="rotate(-90 110 85)" />; })}
      </svg> : <p>No submitted payment outcomes are recorded.</p>}<ul>{outcomes.map(item => <li key={item.label}><span className="financial-legend" style={{ background: item.color }} />{item.label}: {amounts(item.amount)}</li>)}</ul></figure>
      <figure><figcaption>Recorded workflow amounts</figcaption><svg viewBox="0 0 420 190" role="img" aria-label={`${row.currency} workflow amount histogram`}>
        {stages.map((stage, index) => <g key={stage.label}><rect x={15 + index * 58} y={155 - stage.amount / maximum * 125} width="35" height={stage.amount / maximum * 125} fill="var(--ap-accent-text, #1d4ed8)" /><text x={32 + index * 58} y="177" textAnchor="middle" fontSize="11">{index + 1}</text></g>)}
      </svg></figure>
      <figure><figcaption>Currently confirmed settlements by month (UTC)</figcaption>{row.settledByMonth.length ? <><svg viewBox="0 0 380 180" role="img" aria-label={`${row.currency} dated settlement trend`}><polyline points={points} fill="none" stroke="var(--ap-accent-text, #1d4ed8)" strokeWidth="3" /></svg><ul>{row.settledByMonth.map(point => <li key={point.month}>{point.month}: {amounts(point.amountMinor)}</li>)}</ul></> : <p>No dated settlement records are available.</p>}{row.undatedSettlements ? <p>{row.undatedSettlements} settled record(s) lack a reporting timestamp.</p> : null}</figure>
    </div>
    <table><caption>Authoritative control-stage amounts</caption><thead><tr><th scope="col">Stage</th><th scope="col">{row.currency} minor units</th></tr></thead><tbody>{stages.map(stage => <tr key={stage.label}><th scope="row">{held.has(stage.type + ':read') ? <Link href={'/records/' + stage.type}>{stage.label}</Link> : stage.label}</th><td>{amounts(stage.amount)}</td></tr>)}</tbody></table>
    {row.unmatchedReconciliations ? <p role="status">{row.unmatchedReconciliations} unmatched reconciliation record(s) need authorized review.</p> : null}
  </section>;
}
