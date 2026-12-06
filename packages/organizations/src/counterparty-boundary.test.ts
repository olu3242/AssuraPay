import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { OrganizationService } from './index';
it('never converts a counterparty capability into workspace membership', async()=>{
  const store=new InMemoryTrustStore(), token='synthetic-counterparty-capability';
  await store.append('invitations',{id:'invite',purpose:'COUNTERPARTY',workspaceId:'buyer-private-workspace',invitationTokenHash:createHash('sha256').update(token).digest('hex'),status:'PENDING',expiresAt:new Date(Date.now()+60000).toISOString()});
  await expect(new OrganizationService(store).acceptInvitation(token,'seller')).rejects.toThrow('INVITATION_INVALID');
  expect(await store.list('memberships')).toEqual([]);
});
