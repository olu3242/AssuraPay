import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIFECYCLE_ACTIONS, prepareLifecycleRequest } from './lifecycle-actions';
import { ROUTE_PERMISSION_REQUIREMENTS } from './route-permissions';
import { serializeFields } from '../app/components/lifecycle-console';

describe('customer lifecycle forms reach governed APIs', () => {
  it('every action has an existing POST route with an explicit permission gate', () => {
    for (const action of LIFECYCLE_ACTIONS) {
      const file = path.join(process.cwd(), 'apps/web/app', action.path, 'route.ts');
      expect(existsSync(file), action.path).toBe(true);
      expect(readFileSync(file, 'utf8'), action.path).toMatch(/export\s+async\s+function\s+POST/);
      expect(ROUTE_PERMISSION_REQUIREMENTS[`${action.path}|POST`]?.access, action.path).toBe('permission');
    }
    expect(new Set(LIFECYCLE_ACTIONS.map((action) => action.id)).size).toBe(LIFECYCLE_ACTIONS.length);
  });
  it('encodes record references into the route and keeps authority fields out of the payload', () => {
    const action = LIFECYCLE_ACTIONS.find((entry) => entry.id === 'authorize')!;
    expect(prepareLifecycleRequest(action, { id: 'reference/with/slash', rationale: 'Independent check' })).toEqual({ path: '/api/v1/authorization-decisions/reference%2Fwith%2Fslash/approve', body: { rationale: 'Independent check' } });
    expect(() => prepareLifecycleRequest(action, { id: '' })).toThrow('RECORD_REFERENCE_REQUIRED');
  });
  it('preserves integer minor units, explicit attestations and structured evidence', () => {
    const action = LIFECYCLE_ACTIONS.find((entry) => entry.id === 'submit-evidence')!;
    const body = serializeFields(action.fields, { workItemId: 'work', deliverableId: 'deliverable', files: [{ requirementId: 'requirement', reference: 'secure://evidence', hash: 'sha256', mimeType: 'application/pdf' }] });
    expect(body.files).toEqual([{ requirementId: 'requirement', reference: 'secure://evidence', hash: 'sha256', mimeType: 'application/pdf' }]);
    expect(serializeFields([{ key: 'amountMinor', label: 'Amount', kind: 'number', required: true }, { key: 'authorized', label: 'Authorized', kind: 'boolean' }], { amountMinor: '425000000', authorized: false })).toEqual({ amountMinor: 425000000, authorized: false });
  });
});
