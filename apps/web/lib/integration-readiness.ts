import { loadAssertionKeyring, loadGatewayConfig } from '@assurapay/identity';
import { validateSupabaseProject } from '@assurapay/shared';

/** This validates configuration only. It never claims a provider account or domain is certified. */
export function integrationReadiness(env: Record<string, string | undefined>, durable: boolean): { ready: boolean; code: string } {
  if (!durable) return { ready: true, code: 'DEVELOPMENT_CONFIGURATION' };
  try {
    const url = new URL(env.SUPABASE_URL ?? '');
    if (url.protocol !== 'https:' || !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) return { ready: false, code: 'AUTHENTICATION_PROVIDER_UNCONFIGURED' };
    if (env.SUPABASE_PROJECT_REF || env.VERCEL_ENV) validateSupabaseProject(env, env.DATABASE_URL);
    loadAssertionKeyring(env);
    loadGatewayConfig(env);
  } catch { return { ready: false, code: 'AUTHENTICATION_CONFIGURATION_REQUIRED' }; }
  if (env.LIVE_PAYMENTS_ENABLED === 'true' || (env.PAYMENT_MODE && env.PAYMENT_MODE !== 'sandbox')) return { ready: false, code: 'LIVE_PAYMENTS_NOT_AUTHORIZED' };
  if (env.PAYMENT_PROVIDER && env.PAYMENT_PROVIDER !== 'paystack') return { ready: false, code: 'PAYMENT_PROVIDER_UNSUPPORTED' };
  if (env.EMAIL_PROVIDER && !['resend', 'smtp'].includes(env.EMAIL_PROVIDER)) return { ready: false, code: 'EMAIL_PROVIDER_UNSUPPORTED' };
  if (env.PAYMENT_PROVIDER === 'paystack' && !env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) return { ready: false, code: 'PAYSTACK_SANDBOX_KEY_REQUIRED' };
  if (env.EMAIL_PROVIDER === 'resend' && (!env.RESEND_API_KEY?.startsWith('re_') || !env.EMAIL_FROM)) return { ready: false, code: 'RESEND_CONFIGURATION_REQUIRED' };
  return { ready: true, code: 'CONFIGURATION_READY' };
}
