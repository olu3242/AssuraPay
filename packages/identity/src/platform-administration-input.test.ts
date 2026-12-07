import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { IdentityService } from './index';

describe('registration cannot assign platform authority', () => {
  it('ignores a caller-supplied platform assignment', async () => {
    const store = new InMemoryTrustStore();
    const input = { email: 'owner@example.test', displayName: 'Owner', correlationId: 'register', platformAdministration: { role: 'PLATFORM_ADMIN', status: 'ACTIVE' } };
    const registered = await new IdentityService(store).register(input);
    expect(registered.identity).not.toHaveProperty('platformAdministration');
    expect((await store.list('identities'))[0]).not.toHaveProperty('platformAdministration');
  });
});
