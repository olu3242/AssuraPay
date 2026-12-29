import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PRODUCT_PILLARS,
  PERSONA_THEMES, personaPresentation,
  CONTEXTUAL_AGENTS,
  productPillarForPath,
} from './product-model';
describe('conversion and operational boundaries', () => {
  it('keeps a requested commercial palette even when only admin access is held', () => {
    expect(personaPresentation('/workspace/buyer', ['admin'])).toBe('buyer');
    expect(personaPresentation('/workspace/seller', ['admin'])).toBe('seller');
    expect(personaPresentation('/settings', ['admin'])).toBe('admin');
    expect(personaPresentation('/workspace/unknown', [])).toBeUndefined();
  });
  it('keeps the canonical section active across module and record navigation', () => {
    expect(productPillarForPath('/settlements')).toBe('financial');
    expect(productPillarForPath('/records/invoices/id')).toBe('financial');
    expect(productPillarForPath('/records/milestones/id')).toBe('execution');
    expect(productPillarForPath('/configuration')).toBe('governance');
  });
  it('keeps the public root free of operational client modules and unsupported claims', () => {
    const layout = readFileSync('apps/web/app/layout.tsx', 'utf8'),
      page = readFileSync('apps/web/app/page.tsx', 'utf8'),
      landing = readFileSync(
        'apps/web/app/components/conversion-landing.tsx',
        'utf8',
      );
    expect(layout).not.toContain('AppNavigation');
    expect(layout).not.toContain('PersonaThemeProvider');
    expect(page).toContain('AssuraPayLanding');
    expect(readFileSync('apps/web/app/pilot/page.tsx', 'utf8')).toContain(
      'ConversionLanding',
    );
    const referenceLanding = readFileSync(
      'apps/web/src/components/assurapay/AssuraPayLanding.tsx',
      'utf8',
    );
    expect(referenceLanding).toContain(
      'interactive example runs entirely in your browser',
    );
    expect(referenceLanding).toContain(
      'A live pilot requires verified access and approved providers.',
    );
    for (const internal of [
      'PerformanceAssuranceGateway',
      'COMMERCIAL_COMMITMENT_FLOW',
      'CONTEXTUAL_AGENTS',
      'database schema',
      'Agent OS',
      'Configuration OS',
    ]) {
      expect(landing).not.toContain(internal);
      expect(referenceLanding).not.toContain(internal);
    }
    expect(landing).toContain('Pilot enquiries open');
    expect(landing).toContain('No live transaction');
  });
  it('retains the requested groups, identities and contextual agents without granting authority', () => {
    expect(PRODUCT_PILLARS).toHaveLength(6);
    expect(Object.keys(PERSONA_THEMES)).toHaveLength(8);
    expect(CONTEXTUAL_AGENTS).toHaveLength(10);
    const guard = readFileSync('apps/web/lib/protected-page.ts', 'utf8');
    expect(guard).toContain('resolveSession');
    expect(guard).toContain("redirect('/auth/sign-in')");
  });
});
