import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FinancialCharts } from '../app/components/financial-charts';
import { computePositions } from './financial-reads';

describe('permission-scoped financial dashboard charts', () => {
  it('renders actual positions, exact units and accessible tables without unauthorized drill-down', () => {
    const positions = computePositions({ commitments: [{ id: 'funding', workspaceId: 'w', currency: 'NGN', committedAmountMinor: 100, status: 'CONFIRMED' }], reservations: [], releases: [], instructions: [], reconciliations: [] });
    const html = renderToStaticMarkup(createElement(FinancialCharts, { positions, held: new Set<string>() }));
    expect(html).toContain('Authoritative control-stage amounts');
    expect(html).toContain('Exact integer minor units in NGN');
    expect(html).toContain('Control-stage waterfall');
    expect(html).not.toContain('href=');
    expect(html).not.toMatch(/NaN|Infinity/);
  });
  it('offers a record link only when its actual read permission is present', () => {
    const positions = computePositions({ commitments: [{ id: 'funding', workspaceId: 'w', currency: 'NGN', committedAmountMinor: 100, status: 'CONFIRMED' }], reservations: [], releases: [], instructions: [], reconciliations: [] });
    const html = renderToStaticMarkup(createElement(FinancialCharts, { positions, held: new Set(['funding-commitments:read']) }));
    expect(html).toContain('href="/records/funding-commitments"');
    expect(html).not.toContain('href="/records/payment-instructions"');
  });
});
