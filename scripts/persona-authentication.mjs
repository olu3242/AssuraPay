/** Credential-backed provisioning; passwords are supplied through the environment, never CLI output. */
/** @param {{call: (method: string, path: string, body: object) => Promise<{ok: boolean}>, email: string, password?: string, register?: boolean}} input */
export async function authenticatePersonaTester({ call, email, password, register = false }) {
  if (!password) throw new Error('TESTER_PASSWORD_REQUIRED: set ASSURAPAY_TESTER_PASSWORD');
  if (register) {
    const result = await call('POST', '/api/v1/auth/register', { email, password, displayName: 'Persona Tester' });
    if (!result.ok) throw new Error('TESTER_REGISTRATION_FAILED');
    throw new Error('TESTER_CONFIRMATION_REQUIRED: confirm the Supabase email, then rerun without --register');
  }
  const result = await call('POST', '/api/v1/auth/login', { email, password });
  if (!result.ok) throw new Error('TESTER_AUTHENTICATION_FAILED: verify the email and credentials');
}
