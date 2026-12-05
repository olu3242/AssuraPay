import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, PostgresTrustStore, withTrustScope, createPostgresPool } from '@assurapay/database';
import { OrganizationService } from '@assurapay/organizations';
import { ContractAuthoringEngine, CounterpartyInvitationService, InvitationTokenCodec, invitationDigest, type CounterpartyInvitation, type InvitationActor, type InvitationOptions } from '@assurapay/agreement-creation';
import { NotificationEngine, createRecordingTransport } from '@assurapay/notifications';
import { IdentityService } from '@assurapay/identity';
import type { RequestContext } from '@assurapay/shared';
import { createTestDatabaseInstance, migrationsDirectory, requireTestDatabaseUrl, type TestDatabase } from './index';

requireTestDatabaseUrl();
let database: TestDatabase;
beforeAll(async()=>{
  database=await createTestDatabaseInstance();
  const [role]=await database.sql<{rolsuper:boolean;rolbypassrls:boolean}[]>`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
  expect(role.rolsuper).toBe(false);expect(role.rolbypassrls).toBe(false);
  await applyMigrations(database.sql,migrationsDirectory());
},120000);
afterAll(async()=>{await database?.dispose();});
const terms='Equipment supply. Amount: NGN 100000 minor units. Delivery before payment approval.';
async function fixture() {
  const store=new PostgresTrustStore(database.sql), tenantId=randomUUID(), buyer=randomUUID(), seller=randomUUID();
  const codec=new InvitationTokenCodec('synthetic-postgres-invitation-secret-at-least-32-characters','https://assurapay.example');
  const transport=createRecordingTransport();let service: CounterpartyInvitationService;
  const notification=new NotificationEngine(store,transport,{resolve:notice=>service.notificationMessage(notice)});
  const options: InvitationOptions={codec,queue:(tx,scope,notice)=>notification.using(tx).queueInvitation(scope,notice),notifyInitiator:(tx,invitation,state,actorId)=>notification.using(tx).queueInvitationStatus({tenantId,workspaceId:invitation.workspaceId,actorId,correlationId:randomUUID()},buyer,invitation.id+':'+invitation.generation,state)};
  service=new CounterpartyInvitationService(store,options);
  const workspace=await withTrustScope({tenantId,actorId:buyer},()=>new OrganizationService(store).createWorkspace({tenantId,ownerUserId:buyer,workspaceType:'ORGANIZATION',name:'Inviter business',slug:'business-'+randomUUID(),defaultCurrency:'NGN',countryCode:'NG',timezone:'Africa/Lagos',correlationId:randomUUID()}));
  const context: RequestContext={tenantId,activeWorkspaceId:workspace.id,actorUserId:buyer,sessionId:'verified-session-fixture',memberships:[workspace.id],identityAssuranceLevel:'IAL1_BASIC',correlationId:randomUUID()};
  const actor: InvitationActor={id:seller,email:seller+'@example.com',emailVerifiedAt:new Date().toISOString(),status:'ACTIVE'};
  const ownerScope={tenantId,workspaceId:workspace.id,actorId:buyer}, recipientScope={...ownerScope,actorId:seller};
  const created=await withTrustScope(ownerScope,()=>store.transaction(async tx=>{
    for(const [id,email] of [[buyer,buyer+'@example.com'],[seller,actor.email]])await tx.append('identities',{id,email,displayName:id,status:'ACTIVE',emailVerifiedAt:new Date().toISOString(),createdAt:new Date().toISOString()});
    const stamp=new Date().toISOString(),partyId=randomUUID();await tx.append('parties',{id:partyId,workspaceId:workspace.id,partyType:'ORGANIZATION',legalName:'Inviter business',displayName:'Inviter business',countryCode:'NG',status:'ACTIVE',verificationStatus:'NOT_STARTED',createdAt:stamp,updatedAt:stamp,version:1});
    const authoring=new ContractAuthoringEngine(tx);
    const agreement=await authoring.create(context,{contractNumber:'INV-'+randomUUID(),title:'Equipment supply',contractType:'PROCUREMENT',ownerUserId:buyer});
    const template=await authoring.createTemplateVersion(context,{templateKey:'INV-'+randomUUID(),variableSchema:[],content:terms});await authoring.publishTemplate(context,template.id);
    const draft=await authoring.createDraft(context,agreement.id,template.id,'protected-equipment-document',terms);
    const invitation=await new CounterpartyInvitationService(tx,options).create(context,{contractId:agreement.id,documentVersionId:draft.documentVersionId,initiatorPartyId:partyId,initiatorRole:'BUYER',proposedRole:'SELLER',channel:'EMAIL',contact:actor.email,recipientName:'Invited seller',termsText:terms});
    return {agreement,invitation};
  }));
  const raw=await withTrustScope(ownerScope,async()=>new URL((await service.share(context,created.invitation.id)).url).hash.slice(1));
  return {store,service,options,transport,notification,context,actor,ownerScope,recipientScope,raw,...created};
}
describe('integration: durable counterparty onboarding under forced RLS',()=>{
  it('links concurrent verified first sign-ins to one canonical identity and preserves the provider binding after email changes',async()=>{
    // Deterministic credential proofs exercise persistence, not live Supabase authentication.
    const subject=randomUUID(),email=randomUUID()+'@example.com';
    let verifiedEmail=email;
    const provider={authenticate:async()=>({provider:'supabase',subject,email:verifiedEmail,emailVerified:true,expiresAt:new Date(Date.now()+3600000).toISOString()})};
    const pool=createPostgresPool({databaseUrl:database.url,max:2});
    try {
      const services=[new IdentityService(new PostgresTrustStore(database.sql),provider),new IdentityService(new PostgresTrustStore(pool.sql),provider)];
      const results=await Promise.all(services.map(service=>service.login({email,password:'synthetic-credential-proof',rawSessionToken:randomUUID(),correlationId:randomUUID()})));
      expect(new Set(results.map(row=>row.session.userId)).size).toBe(1);
      verifiedEmail=randomUUID()+'@example.com';
      const changed=await services[0].login({email:verifiedEmail,password:'synthetic-credential-proof',rawSessionToken:randomUUID(),correlationId:randomUUID()});
      expect(changed.session.userId).toBe(results[0].session.userId);
    } finally {await pool.dispose();}
  });
  it('recovers across pools, queues actual delivery evidence and exposes no plaintext capability in records',async()=>{
    const f=await fixture();
    await withTrustScope(f.ownerScope,async()=>{
      expect(await f.notification.deliverPending(f.context)).toEqual({sent:1,failed:0});
      expect(f.transport.sent[0].body).toContain('/invitations/claim#');
      const records=await f.store.list<{status:string;deliveryStatus?:string}>('notifications');expect(records[0].status).toBe('SENT');expect(records[0].deliveryStatus).toBeUndefined();
      const stored=await f.store.list<CounterpartyInvitation>('invitations');expect(JSON.stringify(stored)).not.toContain(f.actor.email);expect(JSON.stringify(stored)).not.toContain(f.raw);
    });
    const pool=createPostgresPool({databaseUrl:database.url,max:2});
    try { const service=new CounterpartyInvitationService(new PostgresTrustStore(pool.sql),f.options);const reviewed=await withTrustScope(f.recipientScope,()=>service.review(f.raw,f.actor));expect(reviewed.agreement.termsText).toBe(terms); }
    finally { await pool.dispose(); }
  });
  it('allows exactly one concurrent claim across independent pools and creates no workspace membership',async()=>{
    const f=await fixture(), pool=createPostgresPool({databaseUrl:database.url,max:2});
    try {
      const second=new CounterpartyInvitationService(new PostgresTrustStore(pool.sql),f.options);
      const results=await Promise.allSettled([withTrustScope(f.recipientScope,()=>f.service.claim(f.raw,f.actor)),withTrustScope(f.recipientScope,()=>second.claim(f.raw,f.actor))]);
      expect(results.filter(row=>row.status==='fulfilled')).toHaveLength(1);
      await withTrustScope(f.recipientScope,async()=>{expect((await f.store.list<{invitationId:string}>('invitationClaims')).filter(row=>row.invitationId===f.invitation.id)).toHaveLength(1);expect((await f.store.list<{userId:string}>('memberships')).filter(row=>row.userId===f.actor.id)).toEqual([]);expect((await f.store.list<{userId:string}>('permissionGrants')).filter(row=>row.userId===f.actor.id)).toEqual([]);});
      await withTrustScope({actorId:f.actor.id},async()=>{expect(await f.service.received(f.actor)).toHaveLength(1);expect(await f.service.receivedToken(f.actor,f.invitation.id)).toBe(f.raw);});
      await withTrustScope(f.ownerScope,async()=>{expect(await f.store.list('invitationIdentityLinks')).toEqual([]);});
    } finally { await pool.dispose(); }
  });
  it('denies wrong identities and both cross-tenant and same-tenant cross-workspace record reads',async()=>{
    const f=await fixture();
    await expect(withTrustScope(f.recipientScope,()=>f.service.claim(f.raw,{...f.actor,email:'wrong@example.com'}))).rejects.toThrow('INVITATION_RECIPIENT_MISMATCH');
    for(const scope of [{tenantId:randomUUID(),workspaceId:randomUUID(),actorId:f.actor.id},{...f.ownerScope,workspaceId:randomUUID()}])await withTrustScope(scope,async()=>{expect(await f.store.list('invitations')).toEqual([]);expect(await f.store.list('invitationDocuments')).toEqual([]);});
    await withTrustScope({actorId:randomUUID()},async()=>expect(await f.store.list('invitationIdentityLinks')).toEqual([]));
  });
  it('keeps exact-version acceptances and consumed claims append-only',async()=>{
    const f=await fixture();await withTrustScope(f.recipientScope,()=>f.service.claim(f.raw,f.actor));
    await withTrustScope(f.recipientScope,()=>f.service.respond(f.raw,f.actor,{decision:'ACCEPT',documentVersionId:f.invitation.documentVersionId,documentHash:f.invitation.documentHash}));
    await withTrustScope(f.ownerScope,()=>f.service.acceptAsInitiator(f.context,f.invitation.id,f.invitation.documentVersionId,f.invitation.documentHash));
    await withTrustScope(f.ownerScope,async()=>{
      const acceptances=(await f.store.list<{id:string;contractId:string;documentHash:string}>('agreementAcceptances')).filter(row=>row.contractId===f.agreement.id);expect(acceptances).toHaveLength(2);expect(acceptances.every(row=>row.documentHash===invitationDigest(terms))).toBe(true);
      await expect(f.store.replace('agreementAcceptances',{...acceptances[0],documentHash:'0'.repeat(64)})).rejects.toMatchObject({code:'PERSISTENCE_HISTORY_IMMUTABLE'});
      await expect(f.service.readiness(f.context,f.invitation.id)).resolves.toMatchObject({readyForSignature:false,reason:'COUNTERPARTY_VERIFICATION_REQUIRED'});
    });
  });
});
