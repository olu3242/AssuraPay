import { randomUUID } from 'node:crypto';
import type { AuthenticationMethod, UserIdentity, UserSession, PlatformAdministrationAssignment, RequestContext, TrustPersistence } from '@assurapay/shared';
export type { PlatformAdministrationAssignment } from '@assurapay/shared';

export type PlatformAdministrationStatus = {
  isPlatformAdmin: boolean;
  role: 'PLATFORM_ADMIN' | null;
  assignmentId?: string;
  grantedAt?: string;
};
export type PlatformAdministrationProvisionInput = {
  userId: string;
  grantedBy: string;
  authorizationReference: string;
  correlationId: string;
  expiresAt?: string;
};
export type PlatformAdministrationIdentity = UserIdentity;
export class PlatformAdministrationError extends Error {
  constructor(readonly code: 'PLATFORM_ADMIN_REQUIRED' | 'PLATFORM_ADMIN_IDENTITY_NOT_ELIGIBLE' | 'PLATFORM_ADMIN_ASSIGNMENT_INVALID' | 'PLATFORM_ADMIN_AUTHORIZATION_REQUIRED' | 'PLATFORM_ADMIN_REGRANT_AUTHORIZATION_REQUIRED') {
    super(code); this.name = 'PlatformAdministrationError';
  }
}
const denied = (): PlatformAdministrationStatus => ({ isPlatformAdmin: false, role: null });
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 300;
const instant = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
function assignment(value: unknown): value is PlatformAdministrationAssignment {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<PlatformAdministrationAssignment>;
  return typeof row.id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(row.id) && row.role === 'PLATFORM_ADMIN' && ['ACTIVE', 'REVOKED'].includes(row.status ?? '') &&
    instant(row.grantedAt) && text(row.grantedBy) && text(row.authorizationReference) &&
    (row.expiresAt === undefined || (instant(row.expiresAt) && Date.parse(row.expiresAt) > Date.parse(row.grantedAt))) &&
    (row.revokedAt === undefined || instant(row.revokedAt));
}
function active(value: PlatformAdministrationAssignment): boolean {
  return value.status === 'ACTIVE' && !value.revokedAt && !value.revokedBy && Date.parse(value.grantedAt) <= Date.now() &&
    (value.expiresAt === undefined || Date.parse(value.expiresAt) > Date.now());
}
function boundMethod(identity: UserIdentity | undefined, methods: AuthenticationMethod[]): AuthenticationMethod | undefined {
  if (!identity || identity.status !== 'ACTIVE' || identity.credentialResetOperationId || !instant(identity.emailVerifiedAt)) return undefined;
  const verified = methods.filter(row => row.userId === identity.id && row.provider === 'supabase' && row.status === 'VERIFIED');
  if (verified.length !== 1 || !/^[a-f0-9]{64}$/.test(verified[0].providerSubjectReference) || !instant(verified[0].verifiedAt)) return undefined;
  return verified[0];
}

export class PlatformAdministrationService {
  constructor(private readonly store: TrustPersistence) {}

  /** Fresh canonical identity, assignment, provider binding and session reads; no email/claim authority. */
  async status(context: RequestContext): Promise<PlatformAdministrationStatus> {
    return this.store.transaction(async tx => {
      const identity = (await tx.list<PlatformAdministrationIdentity>('identities')).find(row => row.id === context.actorUserId);
      const method = boundMethod(identity, await tx.list<AuthenticationMethod>('authenticationMethods'));
      const grant = identity?.platformAdministration;
      if (!identity || !method || !assignment(grant) || !active(grant)) return denied();
      const session = (await tx.list<UserSession>('sessions')).find(row => row.id === context.sessionId && row.userId === identity.id);
      if (!session || session.status !== 'ACTIVE' || session.revokedAt || !instant(session.expiresAt) || Date.parse(session.expiresAt) <= Date.now() || session.authenticationMethodId !== method.id) return denied();
      return { isPlatformAdmin: true, role: 'PLATFORM_ADMIN', assignmentId: grant.id, grantedAt: grant.grantedAt };
    });
  }

  async require(context: RequestContext): Promise<PlatformAdministrationStatus> {
    const status = await this.status(context);
    if (!status.isPlatformAdmin) throw new PlatformAdministrationError('PLATFORM_ADMIN_REQUIRED');
    return status;
  }

  /** Trusted offline operator entry point only. Never expose this through a user-facing grant route. */
  async provisionForOperator(input: PlatformAdministrationProvisionInput): Promise<{ userId: string; assignment: PlatformAdministrationAssignment; created: boolean }> {
    if (![input.userId, input.grantedBy, input.authorizationReference, input.correlationId].every(text))
      throw new PlatformAdministrationError('PLATFORM_ADMIN_AUTHORIZATION_REQUIRED');
    if (input.expiresAt !== undefined && (!instant(input.expiresAt) || Date.parse(input.expiresAt) <= Date.now()))
      throw new PlatformAdministrationError('PLATFORM_ADMIN_AUTHORIZATION_REQUIRED');
    return this.store.transaction(async tx => {
      // This canonical lookup acquires the persistence adapter's existing identity provisioning lock.
      const identity = (await tx.list<PlatformAdministrationIdentity>('identities')).find(row => row.id === input.userId);
      if (!identity || !boundMethod(identity, await tx.list<AuthenticationMethod>('authenticationMethods')))
        throw new PlatformAdministrationError('PLATFORM_ADMIN_IDENTITY_NOT_ELIGIBLE');
      const current = identity.platformAdministration;
      if (current !== undefined && !assignment(current)) throw new PlatformAdministrationError('PLATFORM_ADMIN_ASSIGNMENT_INVALID');
      if (current && active(current)) return { userId: identity.id, assignment: current, created: false };
      if (current?.authorizationReference === input.authorizationReference.trim()) throw new PlatformAdministrationError('PLATFORM_ADMIN_REGRANT_AUTHORIZATION_REQUIRED');
      const now = new Date().toISOString();
      if (input.expiresAt && Date.parse(input.expiresAt) <= Date.parse(now)) throw new PlatformAdministrationError('PLATFORM_ADMIN_AUTHORIZATION_REQUIRED');
      const granted: PlatformAdministrationAssignment = { id: randomUUID(), role: 'PLATFORM_ADMIN', status: 'ACTIVE', grantedAt: now,
        grantedBy: input.grantedBy.trim(), authorizationReference: input.authorizationReference.trim(), ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) };
      await tx.replace('identities', { ...identity, platformAdministration: granted, updatedAt: now, version: identity.version + 1 });
      await tx.audit({ actorId: input.grantedBy.trim(), aggregateType: 'UserIdentity', aggregateId: identity.id, eventType: 'PlatformAdministratorGranted',
        correlationId: input.correlationId, metadata: { role: granted.role, assignmentId: granted.id, approvalReference: granted.authorizationReference, authorityScope: 'PLATFORM_SETUP_ONLY', businessAuthorityGranted: false } });
      return { userId: identity.id, assignment: granted, created: true };
    });
  }
}
