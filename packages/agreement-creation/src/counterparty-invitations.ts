import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { RequestContext, TrustPersistence } from '@assurapay/shared';
import { PartyService } from '@assurapay/parties';
import { requireActiveWorkspace } from '@assurapay/shared';
import {
  InvitationError,
  InvitationTokenCodec,
  invitationDigest,
  invitationRequire,
  type InvitationLocator,
} from './invitation-token';
export * from './invitation-token';

export type CounterpartyRole = 'BUYER' | 'SELLER';
export type InvitationState =
  'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REVOKED' | 'REPLACED';
export type CounterpartyInvitation = {
  id: string;
  purpose: 'COUNTERPARTY';
  tenantId: string;
  workspaceId: string;
  contractId: string;
  documentVersionId: string;
  documentHash: string;
  initiatorId: string;
  initiatorPartyId: string;
  initiatorRole: CounterpartyRole;
  proposedRole: CounterpartyRole;
  recipientName: string;
  businessName?: string;
  recipientHash: string;
  recipientMasked: string;
  sealedContact: string;
  sealedMessage?: string;
  channel: 'EMAIL' | 'SMS';
  status: InvitationState;
  generation: number;
  nonce: string;
  invitationTokenHash: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  claimedBy?: string;
  claimedAt?: string;
  replacementId?: string;
};
export type InvitationActor = {
  id: string;
  email: string;
  emailVerifiedAt?: string;
  status: string;
};
export type AgreementParticipant = {
  id: string;
  tenantId: string;
  workspaceId: string;
  contractId: string;
  invitationId: string;
  identityId: string;
  partyId: string;
  role: CounterpartyRole;
  createdAt: string;
};
export type AgreementAcceptance = {
  id: string;
  tenantId: string;
  workspaceId: string;
  contractId: string;
  documentVersionId: string;
  documentHash: string;
  identityId: string;
  partyId: string;
  role: CounterpartyRole;
  acceptedAt: string;
};
type IdentityLink = {
  id: string;
  userId: string;
  invitationId: string;
  accessSeal: string;
  createdAt: string;
};
type Doc = {
  id: string;
  workspaceId: string;
  contractId: string;
  number: number;
  contentHash: string;
  createdAt: string;
};
type Contract = {
  id: string;
  workspaceId: string;
  ownerUserId: string;
  title: string;
  contractNumber: string;
  status: string;
};
type ResponseRecord = {
  id: string;
  tenantId: string;
  workspaceId: string;
  invitationId: string;
  contractId: string;
  documentVersionId: string;
  actorId: string;
  decision: string;
  reason: string;
  createdAt: string;
};
type PhoneChallenge = {
  id: string;
  tenantId: string;
  workspaceId: string;
  invitationId: string;
  actorId: string;
  generation: number;
  codeHash: string;
  codeSeal: string;
  attempts: number;
  expiresAt: string;
  verifiedAt?: string;
  createdAt: string;
};
export type InvitationEventScope = {
  tenantId: string;
  workspaceId: string;
  actorId: string;
  correlationId: string;
};
export type InvitationNotice = {
  invitationId: string;
  generation: number;
  channel: 'EMAIL' | 'SMS';
  recipientMasked: string;
  recipientFingerprint?: string;
  challengeId?: string;
  reminder?: number;
};
export type InvitationOptions = {
  codec: InvitationTokenCodec;
  queue: (
    store: TrustPersistence,
    context: InvitationEventScope,
    notice: InvitationNotice,
  ) => Promise<void>;
  notifyInitiator: (
    store: TrustPersistence,
    invitation: CounterpartyInvitation,
    state: string,
    actorId: string,
  ) => Promise<void>;
  clock?: () => number;
  expirationHours?: number;
};
const clockOf = (options: InvitationOptions) => options.clock?.() ?? Date.now();
const live = (invitation: CounterpartyInvitation) =>
  !['REVOKED', 'REPLACED'].includes(invitation.status);
export function normalizeInvitationContact(
  channel: 'EMAIL' | 'SMS',
  raw: string,
) {
  invitationRequire(
    typeof raw === 'string' && raw.length <= 254,
    'INVITATION_CONTACT_INVALID',
  );
  const contact = raw.trim().toLowerCase();
  invitationRequire(
    channel === 'EMAIL'
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)
      : /^\+[1-9]\d{7,14}$/.test(contact),
    'INVITATION_CONTACT_INVALID',
  );
  return contact;
}
export function invitationContext(
  invitation: CounterpartyInvitation,
  actorId: string,
): InvitationEventScope {
  return {
    actorId,
    tenantId: invitation.tenantId,
    workspaceId: invitation.workspaceId,
    correlationId: randomUUID(),
  };
}

/** One agreement workflow over the existing invitation, identity, party and notification repositories. */
export class CounterpartyInvitationService {
  constructor(
    private readonly store: TrustPersistence,
    readonly options: InvitationOptions,
  ) {
    invitationRequire(
      Number.isInteger(options.expirationHours ?? 168) &&
        (options.expirationHours ?? 168) >= 1 &&
        (options.expirationHours ?? 168) <= 168,
      'INVITATION_CONFIGURATION_REQUIRED',
    );
  }
  private expiresAt() {
    return new Date(
      clockOf(this.options) + (this.options.expirationHours ?? 168) * 3600000,
    ).toISOString();
  }
  private stamp() {
    return new Date(clockOf(this.options)).toISOString();
  }
  private locator(invitation: CounterpartyInvitation): InvitationLocator {
    return {
      v: 1,
      tenantId: invitation.tenantId,
      workspaceId: invitation.workspaceId,
      id: invitation.id,
      generation: invitation.generation,
      nonce: invitation.nonce,
      expiresAt: invitation.expiresAt,
    };
  }
  private async entries(store = this.store) {
    return (await store.list<CounterpartyInvitation>('invitations')).filter(
      (row) => row.purpose === 'COUNTERPARTY',
    );
  }
  private async audit(
    store: TrustPersistence,
    invitation: CounterpartyInvitation,
    actorId: string,
    eventType: string,
    metadata: Record<string, unknown> = {},
  ) {
    const context = invitationContext(invitation, actorId);
    await store.audit({
      tenantId: invitation.tenantId,
      workspaceId: invitation.workspaceId,
      actorId,
      eventType,
      aggregateType: 'CounterpartyInvitation',
      aggregateId: invitation.id,
      correlationId: context.correlationId,
      metadata: {
        contractId: invitation.contractId,
        generation: invitation.generation,
        ...metadata,
      },
    });
    await store.emit({
      tenantId: invitation.tenantId,
      workspaceId: invitation.workspaceId,
      eventType,
      eventVersion: 1,
      aggregateType: 'CounterpartyInvitation',
      aggregateId: invitation.id,
      correlationId: context.correlationId,
      payload: {
        invitationId: invitation.id,
        contractId: invitation.contractId,
        state: invitation.status,
      },
    });
  }
  private async currentDocument(
    store: TrustPersistence,
    contractId: string,
    workspaceId: string,
  ) {
    const documents = (await store.list<Doc>('documentVersions')).filter(
      (row) => row.contractId === contractId && row.workspaceId === workspaceId,
    );
    documents.sort(
      (a, b) =>
        b.number - a.number ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id),
    );
    invitationRequire(documents[0], 'INVITATION_DOCUMENT_REQUIRED');
    return documents[0];
  }
  private async owned(context: RequestContext, id: string, store = this.store) {
    requireActiveWorkspace(context);
    const invitation = (await this.entries(store)).find(
      (row) =>
        row.id === id &&
        row.workspaceId === context.activeWorkspaceId &&
        row.tenantId === context.tenantId &&
        row.initiatorId === context.actorUserId,
    );
    invitationRequire(invitation);
    return invitation;
  }
  private async located(raw: string, store = this.store) {
    const locator = this.options.codec.decode(raw);
    const invitation = (await this.entries(store)).find(
      (row) =>
        row.id === locator.id &&
        row.tenantId === locator.tenantId &&
        row.workspaceId === locator.workspaceId &&
        row.generation === locator.generation &&
        row.invitationTokenHash === invitationDigest(raw),
    );
    invitationRequire(invitation && live(invitation));
    return invitation;
  }
  private isPending(invitation: CounterpartyInvitation) {
    return (
      invitation.status === 'PENDING' &&
      Date.parse(invitation.expiresAt) > clockOf(this.options)
    );
  }
  private async verifyRecipient(
    invitation: CounterpartyInvitation,
    actor: InvitationActor,
    store = this.store,
  ) {
    invitationRequire(
      actor.status === 'ACTIVE' &&
        actor.emailVerifiedAt &&
        actor.id !== invitation.initiatorId,
      'INVITATION_RECIPIENT_MISMATCH',
    );
    if (invitation.claimedBy) {
      invitationRequire(
        invitation.claimedBy === actor.id,
        'INVITATION_RECIPIENT_MISMATCH',
      );
      return;
    }
    if (invitation.channel === 'EMAIL')
      invitationRequire(
        this.options.codec.fingerprint(actor.email.trim().toLowerCase()) ===
          invitation.recipientHash,
        'INVITATION_RECIPIENT_MISMATCH',
      );
    else {
      const challenge = (
        await store.list<PhoneChallenge>('invitationContactChallenges')
      ).find(
        (row) =>
          row.invitationId === invitation.id &&
          row.actorId === actor.id &&
          row.generation === invitation.generation &&
          row.verifiedAt,
      );
      invitationRequire(challenge, 'INVITATION_CONTACT_VERIFICATION_REQUIRED');
    }
  }
  private safe(invitation: CounterpartyInvitation) {
    const {
      sealedContact: _contact,
      sealedMessage: _message,
      nonce: _nonce,
      invitationTokenHash: _hash,
      recipientHash: _recipientHash,
      ...safe
    } = invitation;
    return {
      ...safe,
      status:
        invitation.status === 'PENDING' && !this.isPending(invitation)
          ? ('EXPIRED' as const)
          : invitation.status,
    };
  }
  async list(context: RequestContext, contractId?: string) {
    requireActiveWorkspace(context);
    const entries = (await this.entries()).filter(
      (row) =>
        row.tenantId === context.tenantId &&
        row.workspaceId === context.activeWorkspaceId &&
        row.initiatorId === context.actorUserId &&
        (!contractId || row.contractId === contractId),
    );
    const deliveries = await this.store.list<{
      id: string;
      subjectId: string;
      status: string;
      attempts: number;
      providerMessageId?: string;
      deliveryStatus?: string;
      channel: string;
    }>('notifications');
    const acceptances = await this.store.list<AgreementAcceptance>(
      'agreementAcceptances',
    );
    const responses = await this.store.list<ResponseRecord>(
      'invitationResponses',
    );
    const participants = await this.store.list<AgreementParticipant>(
      'agreementParticipants',
    );
    return entries.map((row) => ({
      ...this.safe(row),
      responses: responses
        .filter((response) => response.invitationId === row.id)
        .map(({ decision, reason, createdAt }) => ({
          decision,
          reason,
          createdAt,
        })),
      initiatorAccepted: acceptances.some(
        (acceptance) =>
          acceptance.contractId === row.contractId &&
          acceptance.documentVersionId === row.documentVersionId &&
          acceptance.documentHash === row.documentHash &&
          acceptance.identityId === row.initiatorId,
      ),
      counterpartyAccepted: acceptances.some(
        (acceptance) =>
          acceptance.contractId === row.contractId &&
          acceptance.documentVersionId === row.documentVersionId &&
          acceptance.documentHash === row.documentHash &&
          participants.some(
            (participant) =>
              participant.invitationId === row.id &&
              participant.identityId === acceptance.identityId,
          ),
      ),
      deliveries: deliveries
        .filter((delivery) => delivery.subjectId === row.id)
        .map(({ id, status, deliveryStatus, attempts, channel }) => ({
          id,
          status,
          deliveryStatus,
          attempts,
          channel,
        })),
    }));
  }
  async create(
    context: RequestContext,
    input: {
      contractId: string;
      documentVersionId: string;
      initiatorPartyId: string;
      initiatorRole: CounterpartyRole;
      proposedRole: CounterpartyRole;
      channel: 'EMAIL' | 'SMS';
      contact: string;
      recipientName: string;
      businessName?: string;
      personalMessage?: string;
      termsText: string;
    },
  ) {
    requireActiveWorkspace(context);
    invitationRequire(
      ['BUYER', 'SELLER'].includes(input.initiatorRole) &&
        ['BUYER', 'SELLER'].includes(input.proposedRole) &&
        input.initiatorRole !== input.proposedRole &&
        ['EMAIL', 'SMS'].includes(input.channel),
      'INVITATION_INPUT_INVALID',
    );
    invitationRequire(
      input.recipientName.trim().length > 0 &&
        input.recipientName.length <= 120 &&
        (input.businessName?.length ?? 0) <= 160 &&
        (input.personalMessage?.length ?? 0) <= 1000 &&
        input.termsText.length <= 20000,
      'INVITATION_INPUT_INVALID',
    );
    const contact = normalizeInvitationContact(input.channel, input.contact),
      recipientHash = this.options.codec.fingerprint(contact);
    return this.store.transaction(async (tx) => {
      const contract = (await tx.list<Contract>('agreements')).find(
        (row) =>
          row.id === input.contractId &&
          row.workspaceId === context.activeWorkspaceId &&
          row.ownerUserId === context.actorUserId &&
          !['EXECUTED', 'ACTIVE'].includes(row.status),
      );
      invitationRequire(contract, 'INVITATION_AGREEMENT_UNAVAILABLE');
      const party = (
        await tx.list<{ id: string; workspaceId: string; status: string }>(
          'parties',
        )
      ).find(
        (row) =>
          row.id === input.initiatorPartyId &&
          row.workspaceId === context.activeWorkspaceId &&
          row.status === 'ACTIVE',
      );
      invitationRequire(party, 'INVITATION_PARTY_REQUIRED');
      const document = await this.currentDocument(
        tx,
        contract.id,
        context.activeWorkspaceId,
      );
      invitationRequire(
        document.id === input.documentVersionId &&
          document.contentHash === invitationDigest(input.termsText),
        'INVITATION_VERSION_MISMATCH',
      );
      const existing = await this.entries(tx);
      for (const row of existing.filter(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          row.status === 'PENDING' &&
          !this.isPending(row),
      ))
        await tx.replace('invitations', {
          ...row,
          status: 'EXPIRED',
          updatedAt: this.stamp(),
        });
      invitationRequire(
        !existing.some(
          (row) =>
            row.workspaceId === context.activeWorkspaceId &&
            row.contractId === contract.id &&
            row.recipientHash === recipientHash &&
            (this.isPending(row) || row.status === 'ACCEPTED'),
        ),
        'INVITATION_ALREADY_ACTIVE',
      );
      invitationRequire(
        !existing.some(
          (row) =>
            row.contractId === contract.id &&
            row.workspaceId === context.activeWorkspaceId &&
            live(row) &&
            row.initiatorRole !== input.initiatorRole,
        ),
        'INVITATION_INITIATOR_ROLE_CONFLICT',
      );
      const today = this.stamp().slice(0, 10),
        recent = existing.filter(
          (row) =>
            row.workspaceId === context.activeWorkspaceId &&
            row.createdAt.startsWith(today),
        );
      invitationRequire(
        recent.length < 100 &&
          recent.filter((row) => row.initiatorId === context.actorUserId)
            .length < 20 &&
          recent.filter((row) => row.recipientHash === recipientHash).length <
            5,
        'INVITATION_RATE_LIMITED',
      );
      const identity = (
        await tx.list<{ id: string; email: string }>('identities')
      ).find((row) => row.id === context.actorUserId);
      invitationRequire(
        input.channel !== 'EMAIL' ||
          !identity ||
          identity.email.toLowerCase() !== contact,
        'INVITATION_SELF_DENIED',
      );
      const id = randomUUID(),
        stamp = this.stamp();
      const invitation: CounterpartyInvitation = {
        id,
        purpose: 'COUNTERPARTY',
        tenantId: context.tenantId,
        workspaceId: context.activeWorkspaceId,
        contractId: contract.id,
        documentVersionId: document.id,
        documentHash: document.contentHash,
        initiatorId: context.actorUserId,
        initiatorPartyId: input.initiatorPartyId,
        initiatorRole: input.initiatorRole,
        proposedRole: input.proposedRole,
        recipientName: input.recipientName.trim(),
        businessName: input.businessName?.trim(),
        recipientHash,
        recipientMasked:
          input.channel === 'EMAIL'
            ? contact[0] + '***@' + contact.split('@')[1]
            : '***' + contact.slice(-4),
        sealedContact: this.options.codec.seal(contact, id),
        sealedMessage: input.personalMessage
          ? this.options.codec.seal(input.personalMessage, id + ':message')
          : undefined,
        channel: input.channel,
        status: 'PENDING',
        generation: 1,
        nonce: randomBytes(32).toString('base64url'),
        invitationTokenHash: '',
        expiresAt: this.expiresAt(),
        createdAt: stamp,
        updatedAt: stamp,
      };
      invitation.invitationTokenHash = invitationDigest(
        this.options.codec.encode(this.locator(invitation)),
      );
      await tx.append('invitations', invitation);
      const contentId = invitationDigest(
        context.activeWorkspaceId + ':' + document.id,
      );
      if (
        !(await tx.list<{ id: string }>('invitationDocuments')).some(
          (row) => row.id === contentId,
        )
      )
        await tx.append('invitationDocuments', {
          id: contentId,
          tenantId: context.tenantId,
          workspaceId: context.activeWorkspaceId,
          documentVersionId: document.id,
          contractId: contract.id,
          documentHash: document.contentHash,
          sealedText: this.options.codec.seal(input.termsText, document.id),
          createdAt: stamp,
        });
      await tx.append('invitationTokens', {
        id: id + ':1',
        tenantId: context.tenantId,
        workspaceId: context.activeWorkspaceId,
        invitationId: id,
        tokenHash: invitation.invitationTokenHash,
        generation: 1,
        expiresAt: invitation.expiresAt,
        createdAt: stamp,
      });
      await this.options.queue(
        tx,
        invitationContext(invitation, context.actorUserId),
        {
          invitationId: id,
          generation: 1,
          channel: invitation.channel,
          recipientMasked: invitation.recipientMasked,
          recipientFingerprint: invitation.recipientHash,
        },
      );
      await this.audit(
        tx,
        invitation,
        context.actorUserId,
        'CounterpartyInvitationCreated',
      );
      return this.safe(invitation);
    });
  }
  async share(context: RequestContext, id: string) {
    const invitation = await this.owned(context, id);
    invitationRequire(this.isPending(invitation), 'INVITATION_CLOSED');
    await this.audit(
      this.store,
      invitation,
      context.actorUserId,
      'CounterpartyInvitationLinkRequested',
    );
    return {
      url: this.options.codec.link(this.locator(invitation)),
      expiresAt: invitation.expiresAt,
    };
  }
  async manage(
    context: RequestContext,
    id: string,
    action: 'resend' | 'revoke',
  ) {
    return this.store.transaction(async (tx) => {
      const invitation = await this.owned(context, id, tx);
      invitationRequire(
        ['PENDING', 'EXPIRED'].includes(invitation.status),
        'INVITATION_CLOSED',
      );
      if (action === 'revoke') {
        const updated = {
          ...invitation,
          status: 'REVOKED' as const,
          updatedAt: this.stamp(),
        };
        await tx.replace('invitations', updated);
        await this.audit(
          tx,
          updated,
          context.actorUserId,
          'CounterpartyInvitationRevoked',
        );
        return this.safe(updated);
      }
      invitationRequire(
        clockOf(this.options) - Date.parse(invitation.updatedAt) >= 60000 &&
          invitation.generation < 6,
        'INVITATION_RATE_LIMITED',
      );
      const updated = {
        ...invitation,
        status: 'PENDING' as const,
        generation: invitation.generation + 1,
        nonce: randomBytes(32).toString('base64url'),
        expiresAt: this.expiresAt(),
        updatedAt: this.stamp(),
      };
      updated.invitationTokenHash = invitationDigest(
        this.options.codec.encode(this.locator(updated)),
      );
      await tx.replace('invitations', updated);
      await tx.append('invitationTokens', {
        id: id + ':' + updated.generation,
        tenantId: updated.tenantId,
        workspaceId: updated.workspaceId,
        invitationId: id,
        generation: updated.generation,
        tokenHash: updated.invitationTokenHash,
        expiresAt: updated.expiresAt,
        createdAt: this.stamp(),
      });
      await this.options.queue(
        tx,
        invitationContext(invitation, context.actorUserId),
        {
          invitationId: id,
          generation: updated.generation,
          channel: updated.channel,
          recipientMasked: updated.recipientMasked,
          recipientFingerprint: updated.recipientHash,
        },
      );
      await this.audit(
        tx,
        updated,
        context.actorUserId,
        'CounterpartyInvitationResent',
      );
      return this.safe(updated);
    });
  }
  async preview(raw: string) {
    const invitation = await this.located(raw);
    return {
      proposedRole: invitation.proposedRole,
      recipientMasked: invitation.recipientMasked,
      channel: invitation.channel,
      expiresAt: invitation.expiresAt,
      status: this.safe(invitation).status,
    };
  }
  async requestPhoneVerification(raw: string, actor: InvitationActor) {
    return this.store.transaction(async (tx) => {
      const invitation = await this.located(raw, tx);
      invitationRequire(
        this.isPending(invitation) &&
          invitation.channel === 'SMS' &&
          actor.status === 'ACTIVE' &&
          actor.emailVerifiedAt,
        'INVITATION_UNAVAILABLE',
      );
      const prior = (
        await tx.list<PhoneChallenge>('invitationContactChallenges')
      ).filter(
        (row) =>
          row.invitationId === invitation.id &&
          row.generation === invitation.generation,
      );
      invitationRequire(
        prior.length < 3 &&
          prior.every(
            (row) => clockOf(this.options) - Date.parse(row.createdAt) >= 60000,
          ),
        'INVITATION_RATE_LIMITED',
      );
      const id = randomUUID(),
        code = randomInt(100000, 1000000).toString(),
        stamp = this.stamp();
      await tx.append('invitationContactChallenges', {
        id,
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        invitationId: invitation.id,
        actorId: actor.id,
        generation: invitation.generation,
        codeHash: this.options.codec.fingerprint(id + ':' + code),
        codeSeal: this.options.codec.seal(code, id),
        attempts: 0,
        expiresAt: new Date(clockOf(this.options) + 10 * 60000).toISOString(),
        createdAt: stamp,
      });
      await this.options.queue(tx, invitationContext(invitation, actor.id), {
        invitationId: invitation.id,
        generation: invitation.generation,
        channel: 'SMS',
        recipientMasked: invitation.recipientMasked,
        recipientFingerprint: invitation.recipientHash,
        challengeId: id,
      });
      await this.audit(
        tx,
        invitation,
        actor.id,
        'InvitationContactChallengeRequested',
      );
      return { challengeId: id, expiresInSeconds: 600 };
    });
  }
  async verifyPhone(
    raw: string,
    actor: InvitationActor,
    challengeId: string,
    code: string,
  ) {
    const passed = await this.store.transaction(async (tx) => {
      const invitation = await this.located(raw, tx);
      const challenge = (
        await tx.list<PhoneChallenge>('invitationContactChallenges')
      ).find(
        (row) =>
          row.id === challengeId &&
          row.invitationId === invitation.id &&
          row.actorId === actor.id &&
          row.generation === invitation.generation,
      );
      invitationRequire(
        challenge &&
          this.isPending(invitation) &&
          !challenge.verifiedAt &&
          challenge.attempts < 5 &&
          Date.parse(challenge.expiresAt) > clockOf(this.options),
        'INVITATION_CONTACT_VERIFICATION_REQUIRED',
      );
      const valid =
        /^\d{6}$/.test(code) &&
        this.options.codec.fingerprint(challengeId + ':' + code) ===
          challenge.codeHash;
      await tx.replace('invitationContactChallenges', {
        ...challenge,
        attempts: challenge.attempts + 1,
        verifiedAt: valid ? this.stamp() : undefined,
      });
      await this.audit(
        tx,
        invitation,
        actor.id,
        valid
          ? 'InvitationContactVerified'
          : 'InvitationContactVerificationFailed',
      );
      return valid;
    });
    invitationRequire(passed, 'INVITATION_CONTACT_VERIFICATION_REQUIRED');
    return { verified: true };
  }
  async claim(raw: string, actor: InvitationActor) {
    return this.store.transaction(async (tx) => {
      const invitation = await this.located(raw, tx);
      invitationRequire(this.isPending(invitation), 'INVITATION_CLOSED');
      await this.verifyRecipient(invitation, actor, tx);
      const stamp = this.stamp();
      const priorParticipant = (
        await tx.list<AgreementParticipant>('agreementParticipants')
      ).find(
        (row) =>
          row.workspaceId === invitation.workspaceId &&
          row.contractId === invitation.contractId &&
          row.identityId === actor.id,
      );
      invitationRequire(
        !priorParticipant || priorParticipant.role === invitation.proposedRole,
        'INVITATION_PARTICIPANT_ROLE_CONFLICT',
      );
      let partyId = priorParticipant?.partyId;
      await tx.append('invitationClaims', {
        id: invitation.id + ':' + invitation.generation,
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        invitationId: invitation.id,
        actorId: actor.id,
        consumedAt: stamp,
      });
      if (!partyId)
        partyId = (
          await new PartyService(tx, []).createInvitedParty({
            invitationId: invitation.id,
            actorId: actor.id,
            correlationId: randomUUID(),
          })
        ).id;
      await tx.append('agreementParticipants', {
        id: randomUUID(),
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        contractId: invitation.contractId,
        invitationId: invitation.id,
        identityId: actor.id,
        partyId,
        role: invitation.proposedRole,
        createdAt: stamp,
      });
      await tx.append('invitationIdentityLinks', {
        id: invitationDigest(actor.id + ':' + invitation.id),
        userId: actor.id,
        invitationId: invitation.id,
        accessSeal: this.options.codec.seal(
          raw,
          actor.id + ':' + invitation.id,
        ),
        createdAt: stamp,
      });
      await tx.append('referralAttributions', {
        id: invitation.id,
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        invitationId: invitation.id,
        initiatorId: invitation.initiatorId,
        acquisitionSource: 'TRANSACTIONAL_INVITATION',
        linkedIdentityId: actor.id,
        marketingConsent: false,
        createdAt: stamp,
      });
      const updated = {
        ...invitation,
        status: 'ACCEPTED' as const,
        claimedBy: actor.id,
        claimedAt: stamp,
        updatedAt: stamp,
      };
      await tx.replace('invitations', updated);
      await this.audit(tx, updated, actor.id, 'CounterpartyInvitationClaimed');
      await this.options.notifyInitiator(
        tx,
        updated,
        'INVITATION_ACCEPTED',
        actor.id,
      );
      return { invitationAccepted: true, agreementAccepted: false };
    });
  }
  async received(actor: InvitationActor) {
    return (await this.store.list<IdentityLink>('invitationIdentityLinks'))
      .filter((row) => row.userId === actor.id)
      .map((row) => ({
        invitationId: row.invitationId,
        createdAt: row.createdAt,
      }));
  }
  async replaceVersion(
    context: RequestContext,
    id: string,
    documentVersionId: string,
    termsText: string,
  ) {
    return this.store.transaction(async (tx) => {
      const previous = await this.owned(context, id, tx);
      invitationRequire(live(previous), 'INVITATION_CLOSED');
      const document = await this.currentDocument(
        tx,
        previous.contractId,
        previous.workspaceId,
      );
      invitationRequire(
        document.id === documentVersionId &&
          document.id !== previous.documentVersionId &&
          document.contentHash === invitationDigest(termsText),
        'INVITATION_VERSION_MISMATCH',
      );
      await tx.replace('invitations', {
        ...previous,
        status: 'REPLACED',
        updatedAt: this.stamp(),
      });
      const service = new CounterpartyInvitationService(tx, this.options);
      const next = await service.create(context, {
        contractId: previous.contractId,
        documentVersionId,
        initiatorPartyId: previous.initiatorPartyId,
        initiatorRole: previous.initiatorRole,
        proposedRole: previous.proposedRole,
        channel: previous.channel,
        contact: this.options.codec.open(previous.sealedContact, previous.id),
        recipientName: previous.recipientName,
        businessName: previous.businessName,
        termsText,
      });
      await tx.replace('invitations', {
        ...previous,
        status: 'REPLACED',
        replacementId: next.id,
        updatedAt: this.stamp(),
      });
      await this.audit(
        tx,
        previous,
        context.actorUserId,
        'CounterpartyInvitationVersionReplaced',
        { replacementId: next.id, documentVersionId },
      );
      return next;
    });
  }
  async declineInvitation(raw: string, actor: InvitationActor, reason: string) {
    invitationRequire(
      reason.trim().length > 0 && reason.length <= 2000,
      'INVITATION_RESPONSE_INVALID',
    );
    return this.store.transaction(async (tx) => {
      const invitation = await this.located(raw, tx);
      invitationRequire(this.isPending(invitation), 'INVITATION_CLOSED');
      await this.verifyRecipient(invitation, actor, tx);
      const updated = {
        ...invitation,
        status: 'DECLINED' as const,
        updatedAt: this.stamp(),
      };
      await tx.replace('invitations', updated);
      await tx.append('invitationResponses', {
        id: randomUUID(),
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        invitationId: invitation.id,
        contractId: invitation.contractId,
        documentVersionId: invitation.documentVersionId,
        actorId: actor.id,
        decision: 'INVITATION_DECLINED',
        reason: reason.trim(),
        createdAt: this.stamp(),
      });
      await this.audit(tx, updated, actor.id, 'CounterpartyInvitationDeclined');
      await this.options.notifyInitiator(
        tx,
        updated,
        'INVITATION_DECLINED',
        actor.id,
      );
      return { declined: true, agreementAccepted: false };
    });
  }
  async recover(
    context: RequestContext,
    mode: 'owner' | 'workspace' = 'owner',
  ) {
    requireActiveWorkspace(context);
    return this.store.transaction(async (tx) => {
      const entries = (await this.entries(tx)).filter(
        (row) =>
          row.workspaceId === context.activeWorkspaceId &&
          (mode === 'workspace' || row.initiatorId === context.actorUserId) &&
          row.status === 'PENDING',
      );
      let expired = 0,
        reminders = 0;
      for (const invitation of entries) {
        if (!this.isPending(invitation)) {
          const updated = {
            ...invitation,
            status: 'EXPIRED' as const,
            updatedAt: this.stamp(),
          };
          await tx.replace('invitations', updated);
          await this.audit(
            tx,
            updated,
            context.actorUserId,
            'CounterpartyInvitationExpired',
          );
          expired++;
          continue;
        }
        const prior = (
          await tx.list<{ invitationId: string; createdAt: string }>(
            'invitationReminders',
          )
        ).filter((row) => row.invitationId === invitation.id);
        if (
          prior.length >= 2 ||
          clockOf(this.options) - Date.parse(invitation.updatedAt) < 86400000 ||
          prior.some(
            (row) =>
              clockOf(this.options) - Date.parse(row.createdAt) < 86400000,
          )
        )
          continue;
        const reminder = prior.length + 1;
        await tx.append('invitationReminders', {
          id: invitation.id + ':' + reminder,
          tenantId: invitation.tenantId,
          workspaceId: invitation.workspaceId,
          invitationId: invitation.id,
          createdAt: this.stamp(),
        });
        await this.options.queue(
          tx,
          invitationContext(invitation, context.actorUserId),
          {
            invitationId: invitation.id,
            generation: invitation.generation,
            channel: invitation.channel,
            recipientMasked: invitation.recipientMasked,
            recipientFingerprint: invitation.recipientHash,
            reminder,
          },
        );
        await this.audit(
          tx,
          invitation,
          context.actorUserId,
          'CounterpartyInvitationReminderQueued',
        );
        reminders++;
      }
      return { expired, reminders };
    });
  }
  async receivedToken(actor: InvitationActor, id: string) {
    const link = (
      await this.store.list<IdentityLink>('invitationIdentityLinks')
    ).find((row) => row.userId === actor.id && row.invitationId === id);
    invitationRequire(link);
    return this.options.codec.open(link.accessSeal, actor.id + ':' + id);
  }
  async review(raw: string, actor: InvitationActor) {
    const invitation = await this.located(raw);
    await this.verifyRecipient(invitation, actor);
    invitationRequire(
      this.isPending(invitation) || invitation.status === 'ACCEPTED',
      'INVITATION_CLOSED',
    );
    const document = await this.currentDocument(
      this.store,
      invitation.contractId,
      invitation.workspaceId,
    );
    const content = (
      await this.store.list<{
        documentVersionId: string;
        sealedText: string;
        documentHash: string;
      }>('invitationDocuments')
    ).find(
      (row) =>
        row.documentVersionId === invitation.documentVersionId &&
        row.documentHash === invitation.documentHash,
    );
    const contract = (await this.store.list<Contract>('agreements')).find(
      (row) =>
        row.id === invitation.contractId &&
        row.workspaceId === invitation.workspaceId,
    );
    invitationRequire(content && contract);
    const text = this.options.codec.open(
      content.sealedText,
      invitation.documentVersionId,
    );
    invitationRequire(
      invitationDigest(text) === invitation.documentHash,
      'INVITATION_VERSION_MISMATCH',
    );
    const initiator = (
      await this.store.list<{
        id: string;
        workspaceId: string;
        displayName: string;
      }>('parties')
    ).find(
      (row) =>
        row.id === invitation.initiatorPartyId &&
        row.workspaceId === invitation.workspaceId,
    );
    return {
      invitation: this.safe(invitation),
      invitedBy: initiator?.displayName,
      agreement: {
        id: contract.id,
        title: contract.title,
        reference: contract.contractNumber,
        documentVersionId: invitation.documentVersionId,
        documentHash: invitation.documentHash,
        termsText: text,
        superseded: document.id !== invitation.documentVersionId,
      },
      personalMessage: invitation.sealedMessage
        ? this.options.codec.open(
            invitation.sealedMessage,
            invitation.id + ':message',
          )
        : '',
      responses: (
        await this.store.list<ResponseRecord>('invitationResponses')
      ).filter((row) => row.invitationId === invitation.id),
      acceptance: (
        await this.store.list<AgreementAcceptance>('agreementAcceptances')
      ).find(
        (row) =>
          row.identityId === actor.id &&
          row.contractId === invitation.contractId &&
          row.documentVersionId === invitation.documentVersionId,
      ),
    };
  }
  async respond(
    raw: string,
    actor: InvitationActor,
    input: {
      decision: 'ACCEPT' | 'DECLINE' | 'AMENDMENT' | 'CLARIFICATION';
      documentVersionId: string;
      documentHash: string;
      reason?: string;
    },
  ) {
    return this.store.transaction(async (tx) => {
      const invitation = await this.located(raw, tx);
      await this.verifyRecipient(invitation, actor, tx);
      invitationRequire(
        invitation.status === 'ACCEPTED' && invitation.claimedBy === actor.id,
        'INVITATION_CLAIM_REQUIRED',
      );
      const document = await this.currentDocument(
        tx,
        invitation.contractId,
        invitation.workspaceId,
      );
      invitationRequire(
        input.documentVersionId === document.id &&
          input.documentHash === document.contentHash &&
          document.id === invitation.documentVersionId,
        'INVITATION_VERSION_MISMATCH',
      );
      invitationRequire(
        ['ACCEPT', 'DECLINE', 'AMENDMENT', 'CLARIFICATION'].includes(
          input.decision,
        ) &&
          (input.reason?.length ?? 0) <= 2000 &&
          (input.decision === 'ACCEPT' || input.reason?.trim()),
        'INVITATION_RESPONSE_INVALID',
      );
      const participant = (
        await tx.list<AgreementParticipant>('agreementParticipants')
      ).find(
        (row) =>
          row.invitationId === invitation.id && row.identityId === actor.id,
      );
      invitationRequire(participant);
      if (input.decision === 'ACCEPT')
        await this.accept(
          tx,
          invitation,
          actor.id,
          participant.partyId,
          participant.role,
          document,
        );
      else {
        await tx.append('invitationResponses', {
          id: randomUUID(),
          tenantId: invitation.tenantId,
          workspaceId: invitation.workspaceId,
          invitationId: invitation.id,
          contractId: invitation.contractId,
          documentVersionId: document.id,
          actorId: actor.id,
          decision: input.decision,
          reason: input.reason!.trim(),
          createdAt: this.stamp(),
        });
        await tx.append('contractComments', {
          id: randomUUID(),
          workspaceId: invitation.workspaceId,
          contractId: invitation.contractId,
          body: input.reason!.trim(),
          authorId: actor.id,
          status: 'OPEN',
          createdAt: this.stamp(),
        });
      }
      await this.audit(
        tx,
        invitation,
        actor.id,
        'CounterpartyAgreementResponseRecorded',
        { decision: input.decision, documentVersionId: document.id },
      );
      await this.options.notifyInitiator(
        tx,
        invitation,
        input.decision,
        actor.id,
      );
      return { decision: input.decision, agreementExecuted: false };
    });
  }
  private async accept(
    tx: TrustPersistence,
    invitation: CounterpartyInvitation,
    actorId: string,
    partyId: string,
    role: CounterpartyRole,
    document: Doc,
  ) {
    const responses = (
      await tx.list<ResponseRecord>('invitationResponses')
    ).filter(
      (row) =>
        row.contractId === invitation.contractId &&
        row.documentVersionId === document.id,
    );
    invitationRequire(
      !responses.some((row) => ['DECLINE', 'AMENDMENT'].includes(row.decision)),
      'INVITATION_AMENDMENT_REQUIRED',
    );
    const id = invitationDigest(
      invitation.workspaceId +
        ':' +
        invitation.contractId +
        ':' +
        document.id +
        ':' +
        actorId,
    );
    if (
      !(await tx.list<AgreementAcceptance>('agreementAcceptances')).some(
        (row) => row.id === id,
      )
    )
      await tx.append('agreementAcceptances', {
        id,
        tenantId: invitation.tenantId,
        workspaceId: invitation.workspaceId,
        contractId: invitation.contractId,
        documentVersionId: document.id,
        documentHash: document.contentHash,
        identityId: actorId,
        partyId,
        role,
        acceptedAt: this.stamp(),
      });
  }
  async acceptAsInitiator(
    context: RequestContext,
    id: string,
    documentVersionId: string,
    documentHash: string,
  ) {
    return this.store.transaction(async (tx) => {
      const invitation = await this.owned(context, id, tx),
        document = await this.currentDocument(
          tx,
          invitation.contractId,
          invitation.workspaceId,
        );
      invitationRequire(
        document.id === documentVersionId &&
          document.contentHash === documentHash,
        'INVITATION_VERSION_MISMATCH',
      );
      await this.accept(
        tx,
        invitation,
        context.actorUserId,
        invitation.initiatorPartyId,
        invitation.initiatorRole,
        document,
      );
      await this.audit(
        tx,
        invitation,
        context.actorUserId,
        'InitiatorAgreementVersionAccepted',
        { documentVersionId },
      );
      return { accepted: true, agreementExecuted: false };
    });
  }
  async nextDue(context: RequestContext) {
    requireActiveWorkspace(context);
    const pending = (await this.entries()).filter(
      (row) =>
        row.workspaceId === context.activeWorkspaceId &&
        row.tenantId === context.tenantId &&
        row.status === 'PENDING',
    );
    const reminders = await this.store.list<{
      invitationId: string;
      createdAt: string;
    }>('invitationReminders');
    const due: string[] = [];
    for (const invitation of pending) {
      due.push(invitation.expiresAt);
      const sent = reminders
        .filter((row) => row.invitationId === invitation.id)
        .map((row) => row.createdAt)
        .sort();
      if (sent.length < 2)
        due.push(
          new Date(
            Math.max(
              Date.parse(invitation.updatedAt),
              Date.parse(sent.at(-1) ?? invitation.updatedAt),
            ) + 86400000,
          ).toISOString(),
        );
    }
    return due.sort()[0];
  }
  async readiness(context: RequestContext, id: string) {
    const invitation = await this.owned(context, id);
    try {
      await assertCounterpartyAcceptance(
        this.store,
        invitation.contractId,
        invitation.documentHash,
        invitation.workspaceId,
      );
      return { readyForSignature: true, agreementExecuted: false };
    } catch (error) {
      return {
        readyForSignature: false,
        reason:
          error instanceof Error
            ? error.message
            : 'COUNTERPARTY_ACCEPTANCE_REQUIRED',
        agreementExecuted: false,
      };
    }
  }
  async analytics(context: RequestContext) {
    const invitations = await this.list(context),
      claims = (
        await this.store.list<{ invitationId: string }>('referralAttributions')
      ).filter((row) =>
        invitations.some((invitation) => invitation.id === row.invitationId),
      );
    return {
      invited: invitations.length,
      linked: claims.length,
      pending: invitations.filter((row) => row.status === 'PENDING').length,
      expired: invitations.filter((row) => row.status === 'EXPIRED').length,
      basis:
        'Recorded transactional invitations and linked identities; not a claim of new provider accounts.',
    };
  }
  async notificationMessage(notice: InvitationNotice) {
    return resolveInvitationNotification(
      this.store,
      this.options.codec,
      notice,
      () => clockOf(this.options),
    );
  }
}

/** Existing signature/execution services call this too; invitation UI cannot bypass it. */
export async function assertCounterpartyAcceptance(
  store: TrustPersistence,
  contractId: string,
  documentHash: string,
  workspaceId: string,
) {
  const invitations = (
    await store.list<CounterpartyInvitation>('invitations')
  ).filter(
    (row) =>
      row.purpose === 'COUNTERPARTY' &&
      row.contractId === contractId &&
      row.workspaceId === workspaceId,
  );
  if (!invitations.length) return;
  const documents = (await store.list<Doc>('documentVersions'))
    .filter(
      (row) => row.contractId === contractId && row.workspaceId === workspaceId,
    )
    .sort(
      (a, b) =>
        b.number - a.number ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id),
    );
  invitationRequire(
    documents[0]?.contentHash === documentHash,
    'COUNTERPARTY_ACCEPTANCE_REQUIRED',
  );
  const currentId = documents[0].id;
  const responses = await store.list<ResponseRecord>('invitationResponses');
  invitationRequire(
    !responses.some(
      (row) =>
        row.workspaceId === workspaceId &&
        row.contractId === contractId &&
        row.documentVersionId === currentId &&
        ['DECLINE', 'AMENDMENT'].includes(row.decision),
    ),
    'INVITATION_AMENDMENT_REQUIRED',
  );
  const required = invitations.filter(live);
  invitationRequire(
    required.length &&
      required.every(
        (row) =>
          row.status === 'ACCEPTED' &&
          row.documentHash === documentHash &&
          row.documentVersionId === currentId,
      ),
    'COUNTERPARTY_ACCEPTANCE_REQUIRED',
  );
  const acceptances = (
    await store.list<AgreementAcceptance>('agreementAcceptances')
  ).filter(
    (row) =>
      row.workspaceId === workspaceId &&
      row.contractId === contractId &&
      row.documentHash === documentHash &&
      row.documentVersionId === currentId,
  );
  const participants = (
    await store.list<AgreementParticipant>('agreementParticipants')
  ).filter(
    (row) =>
      row.workspaceId === workspaceId &&
      row.contractId === contractId &&
      required.some((invitation) => invitation.id === row.invitationId),
  );
  invitationRequire(
    participants.length === required.length &&
      participants.every((row) =>
        acceptances.some(
          (acceptance) =>
            acceptance.identityId === row.identityId &&
            acceptance.partyId === row.partyId,
        ),
      ) &&
      required.every((row) =>
        acceptances.some(
          (acceptance) =>
            acceptance.identityId === row.initiatorId &&
            acceptance.partyId === row.initiatorPartyId,
        ),
      ),
    'COUNTERPARTY_ACCEPTANCE_REQUIRED',
  );
  const partyIds = new Set([
    ...participants.map((row) => row.partyId),
    ...required.map((row) => row.initiatorPartyId),
  ]);
  const parties = await store.list<{
    id: string;
    workspaceId: string;
    status: string;
    verificationStatus: string;
  }>('parties');
  const results = await store.list<{
    partyId: string;
    workspaceId: string;
    verificationType: string;
    result: string;
    expiresAt?: string;
    reviewStatus: string;
  }>('verificationResults');
  const assessments = await store.list<{
    subjectId: string;
    counterpartyId: string;
    workspaceId: string;
    status: string;
  }>('trustAssessments');
  invitationRequire(
    [...partyIds].every(
      (id) =>
        parties.some(
          (row) =>
            row.id === id &&
            row.workspaceId === workspaceId &&
            row.status === 'ACTIVE' &&
            row.verificationStatus === 'VERIFIED',
        ) &&
        results.some(
          (row) =>
            row.partyId === id &&
            row.workspaceId === workspaceId &&
            row.verificationType === 'REPRESENTATIVE_AUTHORITY' &&
            row.result === 'VERIFIED' &&
            ['APPROVED', 'NOT_REQUIRED'].includes(row.reviewStatus) &&
            (!row.expiresAt || Date.parse(row.expiresAt) > Date.now()),
        ),
    ),
    'COUNTERPARTY_VERIFICATION_REQUIRED',
  );
  invitationRequire(
    participants.every((row) =>
      assessments.some(
        (assessment) =>
          assessment.subjectId === contractId &&
          assessment.counterpartyId === row.partyId &&
          assessment.workspaceId === workspaceId &&
          assessment.status === 'ACTIVE',
      ),
    ),
    'COUNTERPARTY_TRUST_ASSESSMENT_REQUIRED',
  );
}

export async function resolveInvitationNotification(
  store: TrustPersistence,
  codec: InvitationTokenCodec,
  notice: InvitationNotice,
  clock: () => number = Date.now,
) {
  const invitation = (await store.list<CounterpartyInvitation>('invitations'))
    .filter((row) => row.purpose === 'COUNTERPARTY')
    .find(
      (row) =>
        row.id === notice.invitationId && row.generation === notice.generation,
    );
  invitationRequire(
    invitation &&
      invitation.status === 'PENDING' &&
      Date.parse(invitation.expiresAt) > clock(),
    'INVITATION_CLOSED',
  );
  const to = codec.open(invitation.sealedContact, invitation.id);
  if (notice.challengeId) {
    const challenge = (
      await store.list<PhoneChallenge>('invitationContactChallenges')
    ).find(
      (row) =>
        row.id === notice.challengeId &&
        row.invitationId === invitation.id &&
        !row.verifiedAt &&
        Date.parse(row.expiresAt) > clock(),
    );
    invitationRequire(challenge, 'INVITATION_CONTACT_VERIFICATION_REQUIRED');
    return {
      to,
      subject: 'Verify your invited contact',
      body:
        'AssuraPay verification code: ' +
        codec.open(challenge.codeSeal, challenge.id) +
        '. Expires in 10 minutes. Do not share this code.',
    };
  }
  const initiator = (
    await store.list<{ id: string; workspaceId: string; displayName: string }>(
      'parties',
    )
  ).find(
    (row) =>
      row.id === invitation.initiatorPartyId &&
      row.workspaceId === invitation.workspaceId,
  );
  const inviterName =
    initiator?.displayName?.replace(/[\r\n]/g, ' ').slice(0, 160) ||
    'A business partner';
  const link = codec.link({
      v: 1,
      tenantId: invitation.tenantId,
      workspaceId: invitation.workspaceId,
      id: invitation.id,
      generation: invitation.generation,
      nonce: invitation.nonce,
      expiresAt: invitation.expiresAt,
    }),
    expires = invitation.expiresAt.slice(0, 10);
  return {
    to,
    subject: 'You have been invited to do business through AssuraPay',
    actionUrl: notice.channel === 'EMAIL' ? link : undefined,
    body:
      notice.channel === 'SMS'
        ? `AssuraPay: ${inviterName} has invited you to review a proposed business agreement. Verify your contact here: ${link}. Expires ${expires}.`
        : `Hello ${invitation.recipientName},\n\n${inviterName} has invited you to review a proposed commercial agreement through AssuraPay.\nYour proposed role: ${invitation.proposedRole.toLowerCase()}.\nInvitation reference: ${invitation.id}.\n\nVerify your contact and review: ${link}\n\nYou can register or sign in, review, request changes, accept or decline. Expires ${expires}. Receiving an invitation creates no contractual or financial obligation.\n\nAssuraPay\nDo business with confidence.`,
  };
}
