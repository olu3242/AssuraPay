import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTrustScope } from '@assurapay/database';
import type { AuthenticationMethod, UserIdentity } from '@assurapay/identity';
import { PlatformAdministrationService } from '@assurapay/permissions';
import {
  createPersistenceRuntime,
  loadPersistenceConfig,
} from '@assurapay/runtime';
import {
  APPROVED_SUPABASE_PROJECT,
  canonicalJson,
  validateSupabaseProject,
} from '@assurapay/shared';

export type PlatformAdministratorCommand = {
  userId: string;
  subjectReference: string;
  authorizationReference: string;
  approvedIdentityHash?: string;
  apply: boolean;
};

/** This operator-only command is never imported by an HTTP handler or client bundle. */
export function platformAdministratorCommand(
  args: string[],
): PlatformAdministratorCommand {
  const known = [
    '--identity-id=',
    '--subject-reference=',
    '--authorization-reference=',
    '--approved-identity=',
  ];
  if (
    args.some(
      (arg) =>
        arg !== '--apply' && !known.some((prefix) => arg.startsWith(prefix)),
    )
  )
    throw new Error('PLATFORM_ADMIN_COMMAND_INVALID');
  const value = (prefix: string) => {
    const matches = args.filter((arg) => arg.startsWith(prefix));
    if (matches.length > 1) throw new Error('PLATFORM_ADMIN_COMMAND_INVALID');
    return matches[0]?.slice(prefix.length).trim();
  };
  const userId = value('--identity-id=') ?? '';
  const subjectReference = value('--subject-reference=') ?? '';
  const authorizationReference = value('--authorization-reference=') ?? '';
  const approvedIdentityHash = value('--approved-identity=');
  if (
    !/^[a-f0-9-]{36}$/i.test(userId) ||
    !/^[a-f0-9]{64}$/.test(subjectReference) ||
    !/^[a-zA-Z0-9:._/-]{8,200}$/.test(authorizationReference)
  )
    throw new Error('PLATFORM_ADMIN_REVIEW_INPUT_REQUIRED');
  if (
    approvedIdentityHash !== undefined &&
    !/^[a-f0-9]{64}$/.test(approvedIdentityHash)
  )
    throw new Error('PLATFORM_ADMIN_REVIEW_INPUT_REQUIRED');
  const apply = args.includes('--apply');
  if (apply && !approvedIdentityHash)
    throw new Error('PLATFORM_ADMIN_REVIEWED_IDENTITY_REQUIRED');
  return {
    userId,
    subjectReference,
    authorizationReference,
    approvedIdentityHash,
    apply,
  };
}

export function platformAdministratorRuntime(
  env: Record<string, string | undefined>,
) {
  // This hosted-only command applies durable rules when a CLI omits host system variables.
  const hostedEnvironment = {
    ...env,
    ASSURAPAY_DEPLOYMENT: 'persistent-preview',
    VERCEL_ENV: 'preview',
  };
  const config = loadPersistenceConfig(hostedEnvironment);
  // Hosted semantics deliberately reject localhost even from a local operator process.
  validateSupabaseProject(hostedEnvironment, config.databaseUrl);
  if (
    env.SUPABASE_URL?.trim() !== APPROVED_SUPABASE_PROJECT.url ||
    config.adapter !== 'postgres' ||
    config.ssl !== 'verify-full' ||
    !config.verifyMigrations ||
    !config.verifySchema
  )
    throw new Error('PLATFORM_ADMIN_VERIFIED_RUNTIME_REQUIRED');
  return config;
}

async function main() {
  const command = platformAdministratorCommand(process.argv.slice(2));
  const config = platformAdministratorRuntime(process.env);
  const runtime = await createPersistenceRuntime({ config });
  try {
    if (
      runtime.adapter !== 'postgres' ||
      !(await runtime.checkReadiness()).ready
    )
      throw new Error('PLATFORM_ADMIN_VERIFIED_RUNTIME_REQUIRED');
    const result = await withTrustScope({ actorId: command.userId }, () =>
      runtime.store.transaction(async (tx) => {
        // The store takes the canonical identity provisioning lock before this read.
        const identity = (await tx.list<UserIdentity>('identities')).find(
          (row) => row.id === command.userId,
        );
        const methods = (
          await tx.list<AuthenticationMethod>('authenticationMethods')
        ).filter(
          (row) =>
            row.userId === command.userId &&
            row.provider === 'supabase' &&
            row.status === 'VERIFIED',
        );
        if (
          !identity ||
          identity.status !== 'ACTIVE' ||
          !identity.emailVerifiedAt ||
          methods.length !== 1 ||
          methods[0].providerSubjectReference !== command.subjectReference
        )
          throw new Error('PLATFORM_ADMIN_VERIFIED_IDENTITY_REQUIRED');
        const identityHash = createHash('sha256')
          .update(canonicalJson(identity))
          .digest('hex');
        if (!command.apply)
          return {
            action: 'REVIEW_ONLY',
            userId: identity.id,
            identityHash,
            verifiedBinding: true,
            projectRef: APPROVED_SUPABASE_PROJECT.projectRef,
          };
        if (identityHash !== command.approvedIdentityHash)
          throw new Error('PLATFORM_ADMIN_REVIEW_STALE');
        const provisioned = await new PlatformAdministrationService(
          tx,
        ).provisionForOperator({
          userId: identity.id,
          grantedBy: 'owner-authorized-operator',
          authorizationReference: command.authorizationReference,
          correlationId: randomUUID(),
        });
        return {
          action: provisioned.created ? 'GRANTED' : 'ALREADY_GRANTED',
          userId: identity.id,
          assignmentId: provisioned.assignment.id,
          role: provisioned.assignment.role,
          projectRef: APPROVED_SUPABASE_PROJECT.projectRef,
        };
      }),
    );
    console.log(JSON.stringify(result));
  } finally {
    await runtime.dispose();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  void main().catch((error) => {
    const candidate = error instanceof Error ? error.message.split(':')[0] : '';
    const diagnosticCode = /^[A-Z][A-Z0-9_]{3,99}$/.test(candidate)
      ? candidate
      : 'OPERATOR_CHECK_FAILED';
    console.error(
      JSON.stringify({
        code: 'PLATFORM_ADMIN_PROVISIONING_REFUSED',
        diagnosticCode,
      }),
    );
    process.exitCode = 1;
  });
}
