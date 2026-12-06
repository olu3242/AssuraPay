import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import {
  CounterpartyInvitationService,
  InvitationTokenCodec,
  invitationDigest,
  assertCounterpartyAcceptance,
  type CounterpartyInvitation,
  type InvitationActor,
} from './counterparty-invitations';
import type { RequestContext } from '@assurapay/shared';

const terms =
  'Equipment delivery. NGN 100000 minor units. Inspect before payment.';
const context: RequestContext = {
  actorUserId: 'buyer',
  sessionId: 'real-fixture-session',
  tenantId: 'tenant-a',
  activeWorkspaceId: 'workspace-a',
  memberships: ['workspace-a'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'test',
};
const recipient: InvitationActor = {
  id: 'seller',
  email: 'seller@example.com',
  emailVerifiedAt: '2026-12-01T00:00:00Z',
  status: 'ACTIVE',
};
async function fixture(
  channel: 'EMAIL' | 'SMS' = 'EMAIL',
  expirationHours = 168,
) {
  const store = new InMemoryTrustStore();
  let clock = Date.parse('2026-12-05T12:00:00Z');
  const codec = new InvitationTokenCodec(
    'synthetic-test-invitation-secret-at-least-32-characters',
    'https://assurapay.example',
  );
  const queued: unknown[] = [],
    notices: string[] = [];
  const service = new CounterpartyInvitationService(store, {
    codec,
    expirationHours,
    clock: () => clock,
    queue: async (_tx, _context, notice) => {
      queued.push(notice);
    },
    notifyInitiator: async (_tx, _invitation, state) => {
      notices.push(state);
    },
  });
  await store.append('identities', { id: 'buyer', email: 'buyer@example.com' });
  await store.append('agreements', {
    id: 'agreement-a',
    workspaceId: 'workspace-a',
    ownerUserId: 'buyer',
    title: 'Equipment',
    contractNumber: 'AP-001',
    status: 'DRAFT',
  });
  await store.append('documentVersions', {
    id: 'document-a',
    workspaceId: 'workspace-a',
    contractId: 'agreement-a',
    number: 1,
    contentHash: invitationDigest(terms),
    createdAt: new Date(clock).toISOString(),
  });
  await store.append('parties', {
    id: 'buyer-party',
    workspaceId: 'workspace-a',
    status: 'ACTIVE',
    verificationStatus: 'NOT_STARTED',
  });
  const input = {
    contractId: 'agreement-a',
    documentVersionId: 'document-a',
    initiatorPartyId: 'buyer-party',
    initiatorRole: 'BUYER' as const,
    proposedRole: 'SELLER' as const,
    channel,
    contact: channel === 'EMAIL' ? recipient.email : '+2348012345678',
    recipientName: 'Seller',
    personalMessage: 'Please review.',
    termsText: terms,
  };
  const invitation = await service.create(context, input);
  const raw = new URL(
    (await service.share(context, invitation.id)).url,
  ).hash.slice(1);
  return {
    store,
    service,
    codec,
    invitation,
    raw,
    input,
    queued,
    notices,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}
describe('counterparty onboarding is recipient-bound and financially inert', () => {
  it('uses the configured claim deadline and refuses invalid bounds', async () => {
    const f = await fixture('EMAIL', 1);
    f.advance(3600001);
    expect((await f.service.preview(f.raw)).status).toBe('EXPIRED');
    await expect(f.service.claim(f.raw, recipient)).rejects.toThrow(
      'INVITATION_CLOSED',
    );
    await expect(fixture('EMAIL', 169)).rejects.toThrow(
      'INVITATION_CONFIGURATION_REQUIRED',
    );
  });
  it('locks a phone challenge after five wrong codes, including when the next code is correct', async () => {
    const f = await fixture('SMS');
    const challenge = await f.service.requestPhoneVerification(
      f.raw,
      recipient,
    );
    const message = await f.service.notificationMessage({
      invitationId: f.invitation.id,
      generation: 1,
      channel: 'SMS',
      recipientMasked: '***5678',
      challengeId: challenge.challengeId,
    });
    const code = message.body.match(/\b\d{6}\b/)![0];
    const wrong = code === '000000' ? '111111' : '000000';
    for (let attempt = 0; attempt < 5; attempt++)
      await expect(
        f.service.verifyPhone(f.raw, recipient, challenge.challengeId, wrong),
      ).rejects.toThrow('INVITATION_CONTACT_VERIFICATION_REQUIRED');
    await expect(
      f.service.verifyPhone(f.raw, recipient, challenge.challengeId, code),
    ).rejects.toThrow('INVITATION_CONTACT_VERIFICATION_REQUIRED');
    expect(
      (
        await f.store.list<{ attempts: number }>('invitationContactChallenges')
      )[0].attempts,
    ).toBe(5);
    expect(await f.store.list('invitationClaims')).toEqual([]);
  });
  it('permits the signature prerequisite check only after both acceptances, verification and active assurance exist', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    await f.service.respond(f.raw, recipient, {
      decision: 'ACCEPT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
    });
    await f.service.acceptAsInitiator(
      context,
      f.invitation.id,
      'document-a',
      f.invitation.documentHash,
    );
    const participants = await f.store.list<{ partyId: string }>(
      'agreementParticipants',
    );
    for (const party of await f.store.list<{ id: string }>('parties')) {
      await f.store.replace('parties', {
        ...party,
        workspaceId: 'workspace-a',
        status: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      });
      await f.store.append('verificationResults', {
        id: party.id,
        workspaceId: 'workspace-a',
        partyId: party.id,
        verificationType: 'REPRESENTATIVE_AUTHORITY',
        result: 'VERIFIED',
        reviewStatus: 'NOT_REQUIRED',
      });
    }
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).rejects.toThrow('COUNTERPARTY_TRUST_ASSESSMENT_REQUIRED');
    await f.store.append('trustAssessments', {
      id: 'assessment',
      subjectId: 'agreement-a',
      workspaceId: 'workspace-a',
      counterpartyId: participants[0].partyId,
      status: 'ACTIVE',
    });
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).resolves.toBeUndefined();
    expect(await f.store.list('agreementExecutionCertificates')).toEqual([]);
  });
  it('keeps a claimed agreement bound to its identity after a verified email change', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    expect(
      (
        await f.service.review(f.raw, {
          ...recipient,
          email: 'changed@example.com',
        })
      ).agreement.termsText,
    ).toBe(terms);
    await expect(
      f.service.review(f.raw, { ...recipient, id: 'other' }),
    ).rejects.toThrow('INVITATION_RECIPIENT_MISMATCH');
  });
  it('reports exact stored acceptances and blocks a later amendment at the signature boundary', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    await f.service.respond(f.raw, recipient, {
      decision: 'ACCEPT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
    });
    await f.service.acceptAsInitiator(
      context,
      f.invitation.id,
      'document-a',
      f.invitation.documentHash,
    );
    expect((await f.service.list(context))[0]).toMatchObject({
      initiatorAccepted: true,
      counterpartyAccepted: true,
    });
    await f.service.respond(f.raw, recipient, {
      decision: 'AMENDMENT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
      reason: 'The delivery date must change.',
    });
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).rejects.toThrow('INVITATION_AMENDMENT_REQUIRED');
    expect(await f.store.list('agreementAcceptances')).toHaveLength(2);
  });
  it('does not reuse acceptance when a new version has identical text', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    await f.service.respond(f.raw, recipient, {
      decision: 'ACCEPT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
    });
    await f.store.append('documentVersions', {
      id: 'same-text-new-version',
      workspaceId: 'workspace-a',
      contractId: 'agreement-a',
      number: 2,
      contentHash: f.invitation.documentHash,
      createdAt: new Date().toISOString(),
    });
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).rejects.toThrow('COUNTERPARTY_ACCEPTANCE_REQUIRED');
  });
  it('encrypts contacts, persists only token hashes, and keeps protected terms behind contact verification', async () => {
    const f = await fixture();
    const stored = await f.store.list<CounterpartyInvitation>('invitations');
    expect(JSON.stringify(stored)).not.toContain(recipient.email);
    expect(JSON.stringify(stored)).not.toContain(f.raw);
    expect(stored[0].invitationTokenHash).toBe(invitationDigest(f.raw));
    expect(await f.service.preview(f.raw)).not.toHaveProperty('agreement');
    await expect(
      f.service.review(f.raw, { ...recipient, email: 'wrong@example.com' }),
    ).rejects.toThrow('INVITATION_RECIPIENT_MISMATCH');
    await expect(
      f.service.review(f.raw, { ...recipient, emailVerifiedAt: undefined }),
    ).rejects.toThrow('INVITATION_RECIPIENT_MISMATCH');
    expect((await f.service.review(f.raw, recipient)).agreement.termsText).toBe(
      terms,
    );
  });
  it('atomically consumes one claim and never grants membership or agreement acceptance', async () => {
    const f = await fixture();
    const result = await Promise.allSettled([
      f.service.claim(f.raw, recipient),
      f.service.claim(f.raw, recipient),
    ]);
    expect(result.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    expect(await f.store.list('invitationClaims')).toHaveLength(1);
    expect(await f.store.list('agreementParticipants')).toHaveLength(1);
    expect(await f.store.list('memberships')).toEqual([]);
    expect(await f.store.list('permissionGrants')).toEqual([]);
    expect(await f.store.list('agreementAcceptances')).toEqual([]);
    expect(await f.store.list('paymentInstructions')).toEqual([]);
    expect(f.notices).toEqual(['INVITATION_ACCEPTED']);
    expect(
      (await f.store.list<{ status: string }>('agreements'))[0].status,
    ).toBe('DRAFT');
  });
  it('rejects duplicate active invitations, tampered locators and cross-workspace administration', async () => {
    const f = await fixture();
    await expect(f.service.create(context, f.input)).rejects.toThrow(
      'INVITATION_ALREADY_ACTIVE',
    );
    await expect(
      f.service.preview(f.raw.slice(0, -1) + (f.raw.endsWith('a') ? 'b' : 'a')),
    ).rejects.toThrow('INVITATION_UNAVAILABLE');
    await expect(
      f.service.manage(
        { ...context, activeWorkspaceId: 'other', memberships: ['other'] },
        f.invitation.id,
        'revoke',
      ),
    ).rejects.toThrow('INVITATION_UNAVAILABLE');
    expect(
      await f.service.list({ ...context, tenantId: 'other-tenant' }),
    ).toEqual([]);
    await expect(
      f.service.create(context, { ...f.input, contact: 'buyer@example.com' }),
    ).rejects.toThrow('INVITATION_SELF_DENIED');
  });
  it('rotates resends, expires claims, revokes links, and limits reminders', async () => {
    const f = await fixture();
    await expect(
      f.service.manage(context, f.invitation.id, 'resend'),
    ).rejects.toThrow('INVITATION_RATE_LIMITED');
    f.advance(61000);
    await f.service.manage(context, f.invitation.id, 'resend');
    await expect(f.service.preview(f.raw)).rejects.toThrow(
      'INVITATION_UNAVAILABLE',
    );
    const fresh = new URL(
      (await f.service.share(context, f.invitation.id)).url,
    ).hash.slice(1);
    f.advance(86400001);
    expect(await f.service.recover(context)).toEqual({
      expired: 0,
      reminders: 1,
    });
    expect(await f.service.recover(context)).toEqual({
      expired: 0,
      reminders: 0,
    });
    f.advance(8 * 86400000);
    await expect(f.service.claim(fresh, recipient)).rejects.toThrow(
      'INVITATION_CLOSED',
    );
    expect(await f.service.recover(context)).toEqual({
      expired: 1,
      reminders: 0,
    });
    await f.service.manage(context, f.invitation.id, 'revoke');
    await expect(f.service.preview(fresh)).rejects.toThrow(
      'INVITATION_UNAVAILABLE',
    );
  });
  it('binds both acceptances to exact immutable versions and requires trust/authority before execution', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    await expect(
      f.service.respond(f.raw, recipient, {
        decision: 'ACCEPT',
        documentVersionId: 'other',
        documentHash: f.invitation.documentHash,
      }),
    ).rejects.toThrow('INVITATION_VERSION_MISMATCH');
    await f.service.respond(f.raw, recipient, {
      decision: 'ACCEPT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
    });
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).rejects.toThrow('COUNTERPARTY_ACCEPTANCE_REQUIRED');
    await f.service.acceptAsInitiator(
      context,
      f.invitation.id,
      'document-a',
      f.invitation.documentHash,
    );
    await expect(
      assertCounterpartyAcceptance(
        f.store,
        'agreement-a',
        f.invitation.documentHash,
        'workspace-a',
      ),
    ).rejects.toThrow('COUNTERPARTY_VERIFICATION_REQUIRED');
    expect(await f.store.list('agreementAcceptances')).toHaveLength(2);
    const acceptance = await f.service.review(f.raw, recipient);
    expect(acceptance.acceptance?.documentHash).toBe(f.invitation.documentHash);
    expect(await f.store.list('agreementExecutionCertificates')).toEqual([]);
  });
  it('records amendments, replaces the version and reuses the participant party without reusing acceptance', async () => {
    const f = await fixture();
    await f.service.claim(f.raw, recipient);
    await f.service.respond(f.raw, recipient, {
      decision: 'AMENDMENT',
      documentVersionId: 'document-a',
      documentHash: f.invitation.documentHash,
      reason: 'Change delivery date.',
    });
    await expect(
      f.service.respond(f.raw, recipient, {
        decision: 'ACCEPT',
        documentVersionId: 'document-a',
        documentHash: f.invitation.documentHash,
      }),
    ).rejects.toThrow('INVITATION_AMENDMENT_REQUIRED');
    f.advance(1000);
    const revised = terms + ' Delivery is Friday.';
    await f.store.append('documentVersions', {
      id: 'document-b',
      contractId: 'agreement-a',
      workspaceId: 'workspace-a',
      number: 2,
      contentHash: invitationDigest(revised),
      createdAt: new Date().toISOString(),
    });
    expect(
      (await f.service.review(f.raw, recipient)).agreement.superseded,
    ).toBe(true);
    const next = await f.service.replaceVersion(
      context,
      f.invitation.id,
      'document-b',
      revised,
    );
    const raw = new URL(
      (await f.service.share(context, next.id)).url,
    ).hash.slice(1);
    await expect(f.service.review(f.raw, recipient)).rejects.toThrow(
      'INVITATION_UNAVAILABLE',
    );
    await f.service.claim(raw, recipient);
    expect(await f.store.list('parties')).toHaveLength(2);
    await f.service.respond(raw, recipient, {
      decision: 'ACCEPT',
      documentVersionId: 'document-b',
      documentHash: invitationDigest(revised),
    });
    expect(
      (
        await f.store.list<{ documentVersionId: string }>(
          'agreementAcceptances',
        )
      )[0].documentVersionId,
    ).toBe('document-b');
  });
  it('verifies invited E.164 contact with bounded OTP attempts and never returns the code', async () => {
    const f = await fixture('SMS');
    await expect(f.service.claim(f.raw, recipient)).rejects.toThrow(
      'INVITATION_CONTACT_VERIFICATION_REQUIRED',
    );
    const response = await f.service.requestPhoneVerification(f.raw, recipient);
    expect(response).not.toHaveProperty('code');
    const message = await f.service.notificationMessage({
      invitationId: f.invitation.id,
      generation: 1,
      channel: 'SMS',
      recipientMasked: '***5678',
      challengeId: response.challengeId,
    });
    const code = message.body.match(/\b\d{6}\b/)![0];
    await expect(
      f.service.verifyPhone(
        f.raw,
        { ...recipient, id: 'wrong' },
        response.challengeId,
        code,
      ),
    ).rejects.toThrow('INVITATION_CONTACT_VERIFICATION_REQUIRED');
    await f.service.verifyPhone(f.raw, recipient, response.challengeId, code);
    await f.service.claim(f.raw, recipient);
    expect(await f.store.list('invitationClaims')).toHaveLength(1);
    await expect(
      f.service.verifyPhone(f.raw, recipient, response.challengeId, code),
    ).rejects.toThrow('INVITATION_CONTACT_VERIFICATION_REQUIRED');
    expect(JSON.stringify(await f.store.list('auditRecords'))).not.toContain(
      code,
    );
  });
  it('permits seller initiation and privacy-preserving transactional attribution without creating identities', async () => {
    const f = await fixture();
    await f.service.manage(context, f.invitation.id, 'revoke');
    const invite = await f.service.create(context, {
      ...f.input,
      initiatorRole: 'SELLER',
      proposedRole: 'BUYER',
    });
    expect(invite.proposedRole).toBe('BUYER');
    const raw = new URL(
      (await f.service.share(context, invite.id)).url,
    ).hash.slice(1);
    await f.service.claim(raw, recipient);
    expect(
      (
        await f.store.list<{ marketingConsent: boolean }>(
          'referralAttributions',
        )
      )[0].marketingConsent,
    ).toBe(false);
    expect(await f.store.list('identities')).toHaveLength(1);
    expect(await f.service.received({ ...recipient, id: 'other' })).toEqual([]);
    expect(await f.service.receivedToken(recipient, invite.id)).toBe(raw);
  });
});
