import { loadAssertionKeyring, loadGatewayConfig } from '@assurapay/identity';
import { authenticationConfigurationReadiness } from '@assurapay/shared';

export function authenticationReadiness(env: Record<string, string | undefined>, durable: boolean): { ready: boolean; code: string } {
  if (!durable) return { ready: true, code: 'DEVELOPMENT_CONFIGURATION' };
  const configuration = authenticationConfigurationReadiness(env);
  if (!configuration.ready) return { ready: false, code: configuration.code.startsWith('AUTH_CONFIG_') ? 'AUTHENTICATION_PROVIDER_UNCONFIGURED' : 'AUTHENTICATION_CONFIGURATION_REQUIRED' };
  try { loadAssertionKeyring(env); loadGatewayConfig(env); }
  catch { return { ready: false, code: 'AUTHENTICATION_CONFIGURATION_REQUIRED' }; }
  return { ready: true, code: 'AUTHENTICATION_CONFIGURATION_READY' };
}

export function coreReadiness(env: Record<string, string | undefined>, durable: boolean): { ready: boolean; code: string } {
  const authentication = authenticationReadiness(env, durable);
  if (!authentication.ready || !durable) return authentication;
  if (env.LIVE_PAYMENTS_ENABLED === 'true' || (env.PAYMENT_MODE && env.PAYMENT_MODE !== 'sandbox')) return { ready: false, code: 'LIVE_PAYMENTS_NOT_AUTHORIZED' };
  return { ready: true, code: 'CORE_CONFIGURATION_READY' };
}

/** This validates configuration only. It never claims a provider account or domain is certified. */
export function integrationReadiness(env: Record<string, string | undefined>, durable: boolean): { ready: boolean; code: string } {
  const core = coreReadiness(env, durable);
  if (!core.ready || !durable) return core;
  if (env.PAYMENT_PROVIDER && env.PAYMENT_PROVIDER !== 'paystack') return { ready: false, code: 'PAYMENT_PROVIDER_UNSUPPORTED' };
  if (env.EMAIL_PROVIDER && !['resend', 'smtp'].includes(env.EMAIL_PROVIDER)) return { ready: false, code: 'EMAIL_PROVIDER_UNSUPPORTED' };
  if (env.PAYMENT_PROVIDER === 'paystack' && !env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) return { ready: false, code: 'PAYSTACK_SANDBOX_KEY_REQUIRED' };
  if (env.EMAIL_PROVIDER === 'resend' && (!env.RESEND_API_KEY?.startsWith('re_') || !env.EMAIL_FROM)) return { ready: false, code: 'RESEND_CONFIGURATION_REQUIRED' };
  return { ready: true, code: 'CONFIGURATION_READY' };
}
