import type { AssuranceLevel } from './trust';

/** Platform setup authority is separate from workspace roles and grants no business authority. */
export type PlatformAdministrationAssignment = {
  id: string;
  role: 'PLATFORM_ADMIN';
  status: 'ACTIVE' | 'REVOKED';
  grantedAt: string;
  grantedBy: string;
  authorizationReference: string;
  expiresAt?: string;
  revokedAt?: string;
  revokedBy?: string;
};

export type IdentityStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'LOCKED' | 'DISABLED' | 'DELETED';
// `emailVerificationTokenHash` is a digest, never the token: the same treatment
// `UserSession.sessionTokenHash` gets, for the same reason. Both are cleared when the token is
// consumed, so a verification token is single-use by the absence of anything left to match.
export type UserIdentity = { id: string; tenantNeutralSubjectId: string; email: string; phone?: string; displayName: string; legalName?: string; status: IdentityStatus; primaryAuthenticationMethod: string; identityAssuranceLevel: AssuranceLevel; emailVerificationTokenHash?: string; emailVerificationExpiresAt?: string; emailVerifiedAt?: string; phoneVerifiedAt?: string; lastAuthenticatedAt?: string; credentialsChangedAt?: string; credentialEpoch?: number; credentialResetOperationId?: string; credentialRecoveryProofs?: { digest: string; expiresAt: string }[]; createdAt: string; updatedAt: string; version: number; platformAdministration?: PlatformAdministrationAssignment };
export type AuthenticationMethod = { id: string; userId: string; methodType: string; provider: string; providerSubjectReference: string; status: 'PENDING' | 'VERIFIED' | 'REVOKED'; verifiedAt?: string; lastUsedAt?: string; createdAt: string; updatedAt: string };
export type UserSession = { id: string; userId: string; workspaceId?: string; sessionTokenHash: string; authenticationMethodId: string; identityAssuranceLevel: AssuranceLevel; deviceId?: string; ipContext?: string; userAgentContext?: string; issuedAt: string; expiresAt: string; lastSeenAt: string; revokedAt?: string; revokedBy?: string; revocationReason?: string; status: 'ACTIVE' | 'REVOKED' | 'EXPIRED'; createdAt: string };
