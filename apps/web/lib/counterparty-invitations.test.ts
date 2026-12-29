import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { CounterpartyInvitationService, InvitationTokenCodec, invitationDigest } from '@assurapay/agreement-creation';
import { NotificationEngine, createRecordingTransport } from '@assurapay/notifications';
import type { TrustPersistence, RequestContext } from '@assurapay/shared';
const mocks=vi.hoisted(()=>({authorize:vi.fn(),state:{store:undefined as unknown as TrustPersistence,service:undefined as unknown as CounterpartyInvitationService,codec:undefined as unknown as InvitationTokenCodec,notifications:undefined as unknown as NotificationEngine}}));
vi.mock('./trust-app',()=>({authorizedContextForRoute:mocks.authorize,errorResponse:()=>Response.json({error:'DENIED'},{status:403})}));
vi.mock('./persistence',()=>({trustStore:{list:<T>(name:string)=>mocks.state.store.list<T>(name),append:<T>(name:string,value:T)=>mocks.state.store.append(name,value),replace:<T extends{id:string}>(name:string,value:T)=>mocks.state.store.replace(name,value),audit:(value:Parameters<TrustPersistence['audit']>[0])=>mocks.state.store.audit(value),emit:(value:Parameters<TrustPersistence['emit']>[0])=>mocks.state.store.emit(value),transaction:<T>(operation:(tx:TrustPersistence)=>Promise<T>)=>mocks.state.store.transaction(operation)}}));
vi.mock('./flow-app',()=>({getCounterpartyInvitationService:()=>mocks.state.service,notificationEngine:{deliverPending:(context:RequestContext)=>mocks.state.notifications.deliverPending(context),deliverForEvent:(scope:Parameters<NotificationEngine['deliverForEvent']>[0],id?:string)=>mocks.state.notifications.deliverForEvent(scope,id),using:(store:TrustPersistence)=>mocks.state.notifications.using(store)}}));
vi.mock('./invitation-delivery',()=>({counterpartyInvitationCodec:()=>mocks.state.codec}));
import { POST as createInvitation } from '../app/api/v1/counterparty-invitations/route';
import { POST as invitationAction } from '../app/api/v1/invitation-participation/[action]/route';
import { GET as reviewInvitation } from '../app/api/v1/invitation-participation/route';
import { publicInvitationSession, invitationInput, bulkInvitations } from './counterparty-invitations';
const origin='https://assurapay.example',terms='Delivery of equipment. NGN 100000 minor units. Governed payment terms.';
const owner:RequestContext={actorUserId:'buyer',sessionId:'fixture',activeWorkspaceId:'workspace-a',tenantId:'tenant-a',memberships:['workspace-a'],identityAssuranceLevel:'IAL1_BASIC',correlationId:'test'};
const guest:RequestContext={actorUserId:'seller',sessionId:'fixture-seller',memberships:[],identityAssuranceLevel:'IAL1_BASIC',correlationId:'test-seller'};
const input={contractId:'agreement',documentVersionId:'document',initiatorPartyId:'buyer-party',initiatorRole:'BUYER',proposedRole:'SELLER',channel:'EMAIL',contact:'seller@example.com',recipientName:'Seller',termsText:terms};
function request(path:string,body?:unknown,token?:string){return new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',...(token?{cookie:'assurapay_counterparty_invitation='+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function invite(){const response=await createInvitation(request('/api/v1/counterparty-invitations',input));expect(response.status).toBe(201);const {invitation}=await response.json();return new URL((await mocks.state.service.share(owner,invitation.id)).url).hash.slice(1);}
beforeEach(async()=>{
  vi.clearAllMocks();mocks.authorize.mockResolvedValue(owner);
  const store=new InMemoryTrustStore(),codec=new InvitationTokenCodec('synthetic-api-invitation-secret-at-least-32-characters',origin);
  mocks.state.store=store;mocks.state.codec=codec;
  const transport=createRecordingTransport();const notifications=new NotificationEngine(store,transport,{resolve:notice=>mocks.state.service.notificationMessage(notice)});mocks.state.notifications=notifications;
  mocks.state.service=new CounterpartyInvitationService(store,{codec,queue:(tx,scope,notice)=>notifications.using(tx).queueInvitation(scope,notice),notifyInitiator:(tx,invitation,state,actorId)=>notifications.using(tx).queueInvitationStatus({tenantId:invitation.tenantId,workspaceId:invitation.workspaceId,actorId,correlationId:'test'},invitation.initiatorId,invitation.id+':'+invitation.generation,state)});
  for(const [id,email]of [['buyer','buyer@example.com'],['seller','seller@example.com']])await store.append('identities',{id,email,status:'ACTIVE',emailVerifiedAt:new Date().toISOString(),createdAt:new Date().toISOString()});
  await store.append('parties',{id:'buyer-party',workspaceId:'workspace-a',status:'ACTIVE',displayName:'Buyer'});
  await store.append('agreements',{id:'agreement',workspaceId:'workspace-a',ownerUserId:'buyer',title:'Equipment',contractNumber:'AP-001',status:'DRAFT'});
  await store.append('documentVersions',{id:'document',workspaceId:'workspace-a',contractId:'agreement',number:1,contentHash:invitationDigest(terms),createdAt:new Date().toISOString()});
});
describe('invitation HTTP boundary over canonical services',()=>{
  it('exchanges a fragment capability for a secure cookie without disclosing protected agreement or account state',async()=>{
    const token=await invite();mocks.authorize.mockClear();
    const response=await publicInvitationSession(request('/api/public/invitations/session',{token}));expect(response.status).toBe(200);
    const body=await response.json();expect(Object.keys(body).sort()).toEqual(['channel','expiresAt','proposedRole','recipientMasked','status']);expect(JSON.stringify(body)).not.toContain(terms);expect(body).not.toHaveProperty('accountExists');
    expect(response.headers.get('set-cookie')).toContain('HttpOnly; Secure; SameSite=Lax');expect(response.headers.get('referrer-policy')).toBe('no-referrer');expect(response.headers.get('cache-control')).toContain('no-store');expect(mocks.authorize).not.toHaveBeenCalled();
  });
  it('rejects cross-origin exchange and mutation before consuming identity assertions',async()=>{
    const response=await createInvitation(new Request(origin+'/api/v1/counterparty-invitations',{method:'POST',headers:{origin:'https://foreign.example','content-type':'application/json'},body:JSON.stringify(input)}));expect(response.status).toBe(403);expect(mocks.authorize).not.toHaveBeenCalled();
    const exchanged=await publicInvitationSession(new Request(origin+'/api/public/invitations/session',{method:'POST',headers:{origin:'https://foreign.example'},body:JSON.stringify({token:'invalid'})}));expect(exchanged.status).toBe(403);
  });
  it('requires the route funnel and lets a verified recipient claim without joining any workspace',async()=>{
    const token=await invite();mocks.authorize.mockResolvedValue(guest);mocks.authorize.mockClear();
    const response=await invitationAction(request('/api/v1/invitation-participation/claim',{},token),{params:Promise.resolve({action:'claim'})});expect(response.status).toBe(201);expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(await response.json()).toEqual({invitationAccepted:true,agreementAccepted:false});expect(guest.memberships).toEqual([]);expect(guest.activeWorkspaceId).toBeUndefined();expect(await mocks.state.store.list('memberships')).toEqual([]);
    expect((await reviewInvitation(request('/api/v1/invitation-participation',undefined,token))).status).toBe(200);
    expect((await invitationAction(request('/api/v1/invitation-participation/claim',{},token),{params:Promise.resolve({action:'claim'})})).status).not.toBe(201);
  });
  it('refuses wrong identities and cannot turn request fields into tenancy or financial authority',async()=>{
    expect(invitationInput.safeParse({...input,tenantId:'foreign',actorUserId:'seller',financialAuthority:true}).success).toBe(false);
    const token=await invite();mocks.authorize.mockResolvedValue({...guest,actorUserId:'buyer'});
    expect((await reviewInvitation(request('/api/v1/invitation-participation',undefined,token))).status).toBe(403);
    mocks.authorize.mockRejectedValue(Error('AUTHORITY_DENIED'));const response=await createInvitation(request('/api/v1/counterparty-invitations',input));expect(response.status).toBe(403);
  });
  it('returns bounded bulk results without exposing whether recipient accounts exist',async()=>{
    const response=await bulkInvitations(request('/api/v1/counterparty-invitations/bulk',{invitations:[input,{...input,contact:'new@example.com',recipientName:'New recipient'}]}),owner);expect(response.status).toBe(207);
    const body=await response.json();expect(body.results.map((row:{status:string})=>row.status)).toEqual(['CREATED','CREATED']);expect(JSON.stringify(body)).not.toContain('accountExists');
    expect((await bulkInvitations(request('/api/v1/counterparty-invitations/bulk',{invitations:Array(21).fill(input)}),owner)).status).toBe(400);
  });
});
