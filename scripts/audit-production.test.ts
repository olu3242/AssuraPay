import { describe, expect, it } from 'vitest';
import { assessProductionAudit } from './audit-production.mjs';
const clean = { metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } } };
describe('production dependency audit evidence', () => {
  it('accepts a successful complete report with no advisory findings', () => {
    expect(assessProductionAudit(clean, 0)).toEqual(clean.metadata.vulnerabilities);
  });
  it('refuses advisories and failed commands even if another field looks clean', () => {
    for (const severity of ['low', 'moderate', 'high', 'critical']) expect(() => assessProductionAudit({ metadata: { vulnerabilities: { ...clean.metadata.vulnerabilities, [severity]: 1 } } }, 0)).toThrow('DEPENDENCY_AUDIT_FINDINGS');
    expect(() => assessProductionAudit(clean, 1)).toThrow('DEPENDENCY_AUDIT_FINDINGS');
  });
  it('cannot certify missing, partial, invalid or registry-error evidence', () => {
    for (const report of [{}, { error: { code: 'REGISTRY_DOWN' } }, { metadata: { vulnerabilities: { critical: 0 } } }, { metadata: { vulnerabilities: { ...clean.metadata.vulnerabilities, high: -1 } } }]) expect(() => assessProductionAudit(report, 0)).toThrow('DEPENDENCY_AUDIT_UNAVAILABLE');
  });
});
