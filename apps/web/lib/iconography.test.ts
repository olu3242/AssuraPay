import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BusinessIcon,
  ICON_REGISTRY,
  ICON_SIZES,
} from '../app/components/business-icon';
import { StatusBadge } from '../app/components/status-badge';
import {
  PERSONA_ICONS,
  RECORD_ICONS,
  PILLAR_ICONS,
  AGENT_ICONS,
  statusPresentation,
} from './iconography';
import { PERSONA_WORKSPACES } from './persona-workspaces';
import { PRODUCT_PILLARS, CONTEXTUAL_AGENTS } from './product-model';
import { RECORD_TYPES } from './record-reads';

describe('business icon semantics and accessibility', () => {
  it('covers every reachable persona, pillar, agent and canonical record', () => {
    for (const [ids, map] of [
      [PERSONA_WORKSPACES.map((row) => row.id), PERSONA_ICONS],
      [PRODUCT_PILLARS.map((row) => row.id), PILLAR_ICONS],
      [CONTEXTUAL_AGENTS.map((row) => row.id), AGENT_ICONS],
      [RECORD_TYPES.map((row) => row.id), RECORD_ICONS],
    ] as const) {
      expect(Object.keys(map).sort()).toEqual([...ids].sort());
      for (const name of Object.values(map))
        expect(ICON_REGISTRY).toHaveProperty(name);
    }
    expect(PERSONA_ICONS).toEqual({
      buyer: 'buyer',
      seller: 'seller',
      enterprise: 'enterprise',
      finance: 'finance',
      verifier: 'inspection',
      disputes: 'dispute',
      compliance: 'compliance',
      admin: 'configuration',
    });
  });
  it('hides decorative glyphs and names informative glyphs once', () => {
    const decorative = renderToStaticMarkup(
      createElement(BusinessIcon, { name: 'buyer' }),
    );
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain('role="img"');
    const labelled = renderToStaticMarkup(
      createElement(BusinessIcon, { name: 'inspection', label: 'Inspection' }),
    );
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Inspection"');
    expect(labelled).not.toContain('aria-hidden="true"');
    for (const [size, dimension] of Object.entries(ICON_SIZES)) {
      const html = renderToStaticMarkup(
        createElement(BusinessIcon, {
          name: 'document',
          size: size as keyof typeof ICON_SIZES,
        }),
      );
      expect(html).toContain(`width="${dimension}"`);
      expect(html).toContain('stroke-width="1.8"');
    }
  });
  it('never presents a submitted instruction, approval or reconciliation as settlement', () => {
    for (const status of [
      'SUBMITTED',
      'REQUESTED',
      'APPROVED',
      'RECONCILED',
      'PROCESSING',
      'REVERSED',
    ]) {
      expect(statusPresentation(status).kind).not.toBe('settled');
      expect(
        renderToStaticMarkup(createElement(StatusBadge, { status })),
      ).not.toContain('Settlement confirmed');
    }
    expect(
      renderToStaticMarkup(createElement(StatusBadge, { status: 'SETTLED' })),
    ).toContain('Settlement confirmed');
    expect(
      renderToStaticMarkup(createElement(StatusBadge, { status: 'BLOCKED' })),
    ).toContain('Blocked</span>');
  });
  it('limits motion to processing and honors reduced motion and stable financial approvals', () => {
    expect(
      renderToStaticMarkup(
        createElement(StatusBadge, { status: 'PROCESSING' }),
      ),
    ).toContain('icon-processing');
    expect(
      renderToStaticMarkup(createElement(StatusBadge, { status: 'APPROVED' })),
    ).not.toContain('icon-processing');
    const css = readFileSync(
      path.join(__dirname, '../app/components/iconography.css'),
      'utf8',
    );
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(
      /\.icon-financial-approval[\s\S]*?animation: none !important/,
    );
    expect(css).toMatch(/data-status-kind='blocked'/);
  });
});
