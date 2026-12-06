import { afterEach, expect, it, vi } from 'vitest';
import { identityRequest } from '../app/components/scoped-fetch';
afterEach(()=>vi.unstubAllGlobals());
it('mints an identity-only assertion for a new recipient with no workspace and sends a fresh mutation',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({userId:'recipient'})).mockResolvedValueOnce(Response.json({assertion:'synthetic-single-use-assertion'})).mockResolvedValueOnce(Response.json({invitationAccepted:true,agreementAccepted:false}));vi.stubGlobal('fetch',fetcher);
  expect(await identityRequest('/api/v1/invitation-participation/claim',{body:{},idempotencyKey:'synthetic-request-id'})).toMatchObject({kind:'ok',value:{agreementAccepted:false}});
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({});expect(fetcher.mock.calls[2][1].headers['x-assurapay-identity-assertion']).toBe('synthetic-single-use-assertion');
});
