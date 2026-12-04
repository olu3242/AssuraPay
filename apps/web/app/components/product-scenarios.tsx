'use client';
import { useState } from 'react';
export function ProductScenarios() {
  const [scenario, setScenario] = useState<'equipment' | 'power'>('equipment'),
    [stage, setStage] = useState(0);
  const total = scenario === 'equipment' ? 5000000000 : 300000000000000;
  const confirmed = stage >= 1 ? total : 0,
    entitlement =
      stage >= 2
        ? Math.round(total * (scenario === 'equipment' ? 0.9 : 0.4))
        : 0,
    settled = stage >= 3 ? entitlement : 0;
  const money = (value: number) =>
    new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 0,
    }).format(value / 100);
  return (
    <section>
      <p className="product-status">
        Synthetic, interactive illustration. Figures are not customer results,
        provider confirmations or institutional custody evidence. No payment
        instruction is created.
      </p>
      <label htmlFor="scenario">Scenario</label>
      <select
        id="scenario"
        value={scenario}
        onChange={(event) => {
          setScenario(event.target.value as typeof scenario);
          setStage(0);
        }}
      >
        <option value="equipment">UC001 · ₦50M equipment procurement</option>
        <option value="power">UC002 · ₦3T power-sector programme</option>
      </select>
      <h2>
        {scenario === 'equipment'
          ? 'Progressive funding, verified delivery and retention'
          : 'Historical entitlement and prospective programme expenditure'}
      </h2>
      <label htmlFor="scenario-stage">
        Illustrated stage:{' '}
        {
          [
            'Commitment recorded',
            'External funding confirmed',
            'Delivery and entitlement certified',
            'Independent authorization and settlement',
          ][stage]
        }
      </label>
      <input
        id="scenario-stage"
        type="range"
        min="0"
        max="3"
        value={stage}
        onChange={(event) => setStage(Number(event.target.value))}
      />
      <div className="product-demo-grid">
        {[
          ['Committed', total],
          ['Externally confirmed', confirmed],
          ['Certified entitlement', entitlement],
          ['Actual settlement in this illustration', settled],
          ['Outstanding obligations', total - settled],
          ['Retention / unearned balance', total - entitlement],
        ].map(([name, value]) => (
          <article key={String(name)}>
            <span>{name}</span>
            <strong>{money(Number(value))}</strong>
          </article>
        ))}
      </div>
      <p>
        {stage < 1
          ? 'Exception: committed funding is not confirmed funding.'
          : stage < 2
            ? 'Exception: external funding does not establish contractual entitlement.'
            : stage < 3
              ? 'Exception: certification does not replace independent financial authorization.'
              : 'Illustrated reconciliation records match the simulated settlement; remaining obligations stay visible.'}
      </p>
      {scenario === 'power' ? (
        <p>
          Legitimate historical liabilities are verified against their existing
          contractual basis. They are not made subject to retroactive
          performance conditions. Prospective expenditure follows its agreed
          performance requirements. Settlement requires authorized treasury,
          banking and capital-market institutions.
        </p>
      ) : (
        <p>
          The illustrated 10% retention follows an assumed contract term. It is
          not a universal policy or evidence that AssuraPay holds funds.
        </p>
      )}
    </section>
  );
}
