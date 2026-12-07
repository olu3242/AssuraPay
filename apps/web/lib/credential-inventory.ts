import { APPROVED_SUPABASE_PROJECT } from '@assurapay/shared';
import {
  authenticationReadiness,
  coreReadiness,
  integrationReadiness,
} from './integration-readiness';
import type { CredentialStatus, PlatformSetupStatus } from './setup-contract';

/** Construct an allowlisted status projection. Never spread environment objects into a response. */
export function credentialInventory(
  env: Record<string, string | undefined>,
): PlatformSetupStatus {
  const credential = (
    name: string,
    label: string,
    purpose: string,
    classification: CredentialStatus['classification'],
    required: boolean,
    valid?: (value: string) => boolean,
  ): CredentialStatus => {
    const value = env[name]?.trim();
    return {
      name,
      label,
      purpose,
      classification,
      required,
      status: !value
        ? 'missing'
        : valid && !valid(value)
          ? 'invalid'
          : 'configured',
    };
  };
  const environment =
    env.VERCEL_ENV === 'production'
      ? 'Production'
      : env.VERCEL_ENV === 'preview'
        ? 'Preview'
        : 'Development';
  const durable =
    environment !== 'Development' ||
    env.ASSURAPAY_PERSISTENCE_ADAPTER === 'postgres';
  const core = coreReadiness(env, durable);
  const auth = authenticationReadiness(env, durable);
  const providers = integrationReadiness(env, durable);
  return {
    environment,
    approvedSupabaseProject: APPROVED_SUPABASE_PROJECT.projectRef,
    livePaymentsEnabled: false,
    credentialGroups: [
      {
        id: 'identity',
        title: 'Identity and application',
        description:
          'Authentication project, application return URL and server assertion signing. Secret values stay in the deployment environment.',
        credentials: [
          credential(
            'SUPABASE_URL',
            'Supabase URL',
            'Canonical authentication project URL',
            'public',
            true,
            (value) => value === APPROVED_SUPABASE_PROJECT.url,
          ),
          credential(
            'SUPABASE_PROJECT_REF',
            'Supabase project',
            'Approved authentication project reference',
            'public',
            true,
            (value) => value === APPROVED_SUPABASE_PROJECT.projectRef,
          ),
          credential(
            'SUPABASE_PUBLISHABLE_KEY',
            'Supabase publishable key',
            'Public client authentication key',
            'public',
            true,
          ),
          credential(
            'APP_BASE_URL',
            'Application URL',
            'Approved signup and recovery return origin',
            'configuration',
            true,
            (value) => {
              try {
                const url = new URL(value);
                return (
                  !url.username &&
                  !url.password &&
                  !value.includes('?') &&
                  !value.includes('#') &&
                  url.pathname === '/' &&
                  (url.protocol === 'https:' ||
                    (url.protocol === 'http:' && url.hostname === 'localhost'))
                );
              } catch {
                return false;
              }
            },
          ),
          credential(
            'IDENTITY_ASSERTION_KEYS',
            'Assertion signing keys',
            'Server-only identity assertion keyring',
            'secret',
            true,
          ),
          credential(
            'IDENTITY_ASSERTION_ACTIVE_KEY_ID',
            'Active signing key reference',
            'Reference to the active key in the server keyring',
            'configuration',
            true,
          ),
        ],
      },
      {
        id: 'database',
        title: 'Database and verified transport',
        description:
          'Runtime database connections use the restricted application role. Migration and operator credentials are not application settings.',
        credentials: [
          credential(
            'DATABASE_URL',
            'Application database connection',
            'Restricted runtime database connection',
            'secret',
            true,
          ),
          credential(
            'ASSURAPAY_HOSTED_DATABASE_URL',
            'Hosted database connection',
            'Approved hosted runtime database connection',
            'secret',
            true,
          ),
          credential(
            'ASSURAPAY_DATABASE_SSL',
            'Database TLS policy',
            'Verify the database server identity',
            'configuration',
            true,
            (value) => value === 'verify-full',
          ),
          credential(
            'ASSURAPAY_DATABASE_CA_CERT',
            'Database CA certificate',
            'Trusted certificate for verified database transport',
            'configuration',
            true,
          ),
        ],
      },
      {
        id: 'payments',
        title: 'Payments — sandbox',
        description:
          'Optional Paystack configuration. Presence does not certify provider approval or settlement. Live payments remain disabled.',
        credentials: [
          credential(
            'PAYSTACK_SECRET_KEY',
            'Paystack test secret key',
            'Server-side sandbox payment API authentication',
            'secret',
            false,
            (value) => value.startsWith('sk_test_'),
          ),
          credential(
            'PAYSTACK_PUBLIC_KEY',
            'Paystack test public key',
            'Sandbox checkout client key, when used',
            'public',
            false,
            (value) => value.startsWith('pk_test_'),
          ),
          credential(
            'PAYSTACK_WEBHOOK_SECRET',
            'Paystack webhook signing reference',
            'Configured signature secret when separate from the API secret',
            'secret',
            false,
          ),
          credential(
            'PAYMENT_MODE',
            'Payment mode',
            'Sandbox execution mode',
            'configuration',
            true,
            (value) => value === 'sandbox',
          ),
          credential(
            'LIVE_PAYMENTS_ENABLED',
            'Live payment lock',
            'Production financial execution remains disabled',
            'configuration',
            true,
            (value) => value === 'false',
          ),
        ],
      },
      {
        id: 'notifications',
        title: 'Transactional email and invitations',
        description:
          'Optional delivery configuration. Sender verification and real delivery require separate provider checks.',
        credentials: [
          credential(
            'RESEND_API_KEY',
            'Resend API key',
            'Server-side transactional email authentication',
            'secret',
            false,
            (value) => value.startsWith('re_'),
          ),
          credential(
            'RESEND_WEBHOOK_SECRET',
            'Resend webhook secret',
            'Email delivery-event signature verification',
            'secret',
            false,
          ),
          credential(
            'EMAIL_FROM',
            'Sender address',
            'Sender configured in the email provider',
            'configuration',
            false,
          ),
          credential(
            'EMAIL_REPLY_TO',
            'Reply-to address',
            'Support reply destination',
            'configuration',
            false,
          ),
          credential(
            'COUNTERPARTY_INVITATION_SECRET',
            'Invitation signing secret',
            'Counterparty invitation verification',
            'secret',
            false,
          ),
        ],
      },
    ],
    checks: [
      { id: 'core', label: 'Core configuration', ...core },
      { id: 'authentication', label: 'Authentication configuration', ...auth },
      {
        id: 'providers',
        label: 'Optional provider configuration',
        ...providers,
      },
    ],
    secretStore: {
      label: 'Vercel project environment settings',
      url: 'https://vercel.com/eduradiusllc/assura-pay-web/settings/environment-variables',
    },
    authorizationBoundary:
      'Platform administration manages setup visibility. Organization membership, business permissions, independent approvals and financial controls remain separately enforced.',
  };
}
