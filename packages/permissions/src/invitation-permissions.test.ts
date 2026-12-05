import { describe, expect, it } from 'vitest';
import { PERMISSION_CATALOGUE } from './catalogue';
describe('counterparty lookup uses explicit workspace grants', () => {
  it('gives party-directory read to contract authors and workspace administrators', () => {
    for (const role of ['CONTRACT_AUTHOR','WORKSPACE_ADMINISTRATOR']) expect(PERMISSION_CATALOGUE.find(row=>row.role===role)?.permissionKeys).toContain('parties:read');
  });
  it('does not add execution or financial authority to the invitation presentation', () => {
    const author=PERMISSION_CATALOGUE.find(row=>row.role==='CONTRACT_AUTHOR')!;
    expect(author.permissionKeys).not.toContain('authorization-decisions:approve');
    expect(author.permissionKeys).not.toContain('payment-instructions:reverse');
  });
});
