import { createHash } from 'node:crypto';
import type { PrivateProofStorage } from './field-proof';
type Proof = Parameters<PrivateProofStorage['put']>[1];
const MAX_ENVELOPE = 3_000_000;

/** Server only. The dedicated bucket must be configured private; a public bucket is refused
 * even if a valid key is supplied. No signed links, overwrite, direct browser storage access or fallback. */
export function privateFieldStorage(
  env: Record<string, string | undefined> = process.env,
  transport: typeof fetch = fetch,
): PrivateProofStorage {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const qaTenant = env.ASSURAPAY_FIELD_PROOF_QA_TENANT;
  const qaWorkspace = env.ASSURAPAY_FIELD_PROOF_QA_WORKSPACE;
  async function configuration() {
    const ref = env.SUPABASE_PROJECT_REF;
    const uri = env.SUPABASE_URL;
    const bucket = env.ASSURAPAY_FIELD_PROOF_BUCKET;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY;
    const email = env.ASSURAPAY_FIELD_PROOF_STORAGE_EMAIL;
    const password = env.ASSURAPAY_FIELD_PROOF_STORAGE_PASSWORD;
    const principal = env.ASSURAPAY_FIELD_PROOF_STORAGE_USER_ID;
    if (
      env.VERCEL_ENV !== 'preview' ||
      ref !== 'gpqetmxkwrgntbfoyabr' ||
      uri?.replace(/\/$/, '') !== 'https://' + ref + '.supabase.co' ||
      bucket !== 'assurapay-field-proof-staging' ||
      !publicKey?.startsWith('sb_publishable_') ||
      !email || !password || password.length < 24 ||
      !principal || !uuid.test(principal) ||
      !qaTenant || !uuid.test(qaTenant) || !qaWorkspace || !uuid.test(qaWorkspace)
    )
      throw new Error('FIELD_PROOF_STORAGE_UNCONFIGURED');
    const origin = uri.replace(/\/$/, '');
    // Use a normal Auth access token, never a secret/service-role API key.
    // Storage RLS limits this machine principal to the exact QA folder.
    const authorization = await transport(origin + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: publicKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!authorization.ok) throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
    const proof = (await authorization.json()) as {
      user?: { id?: string; email?: string };
      access_token?: string;
    };
    const token = proof.access_token;
    if (!token || token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
      || proof.user?.id !== principal || proof.user.email !== email)
      throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as {
      sub?: string; role?: string; iss?: string; exp?: number;
    };
    // This response comes directly from the pinned provider; Storage verifies
    // the JWT cryptographically and applies its RLS policy on every operation.
    if (claims.sub !== principal || claims.role !== 'authenticated' ||
      claims.iss !== origin + '/auth/v1' || typeof claims.exp !== 'number' ||
      claims.exp <= Date.now() / 1000)
      throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
    const base = origin + '/storage/v1';
    const headers = {
      apikey: publicKey,
      Authorization: 'Bearer ' + token,
    };
    const response = await transport(base + '/bucket/' + bucket, {
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
    const metadata = (await response.json()) as {
      id?: string;
      public?: boolean;
      file_size_limit?: number;
      allowed_mime_types?: string[];
    };
    if (metadata.id !== bucket || metadata.public !== false ||
      typeof metadata.file_size_limit !== 'number' ||
      metadata.file_size_limit < MAX_ENVELOPE || metadata.file_size_limit > 3 * 1024 * 1024 ||
      metadata.allowed_mime_types?.length !== 1 || metadata.allowed_mime_types[0] !== 'application/json')
      throw new Error('FIELD_PROOF_STORAGE_PRIVATE_REQUIRED');
    return { base, bucket, headers };
  }
  async function scoped(key: string) {
    if (!/^v1\/[a-f0-9]{64}\/[a-f0-9]{64}\/[a-f0-9-]{36}\.json$/.test(key))
      throw new Error('FIELD_PROOF_REFERENCE_INVALID');
    if (!qaTenant || !uuid.test(qaTenant) || !qaWorkspace || !uuid.test(qaWorkspace))
      throw new Error('FIELD_PROOF_STORAGE_UNCONFIGURED');
    const folder = createHash('sha256').update(JSON.stringify([qaTenant, qaWorkspace])).digest('hex');
    if (!key.startsWith('v1/' + folder + '/'))
      throw new Error('FIELD_PROOF_REFERENCE_INVALID');
    return configuration();
  }
  return {
    async put(key, proof) {
      try {
        const { base, bucket, headers } = await scoped(key);
        const body = JSON.stringify(proof);
        if (Buffer.byteLength(body) > MAX_ENVELOPE)
          throw new Error('FIELD_PROOF_PHOTO_INVALID');
        const r = await transport(base + '/object/' + bucket + '/' + key, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            'x-upsert': 'false',
          },
          body,
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(12000),
        });
        if (!r.ok) throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
      } catch (error) {
        if (
          error instanceof Error &&
          /^FIELD_PROOF_[A-Z_]+$/.test(error.message)
        )
          throw error;
        throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
      }
    },
    async get(key) {
      try {
        const { base, bucket, headers } = await scoped(key);
        const r = await transport(
          base + '/object/authenticated/' + bucket + '/' + key,
          {
            headers,
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(12000),
          },
        );
        if (!r.ok) throw new Error('FIELD_PROOF_RECEIPT_UNAVAILABLE');
        const length = Number(r.headers.get('content-length') || 0);
        if (length > MAX_ENVELOPE)
          throw new Error('FIELD_PROOF_RECEIPT_INVALID');
        if (!r.body) throw new Error('FIELD_PROOF_RECEIPT_INVALID');
        const reader = r.body.getReader(),
          chunks: Uint8Array[] = [];
        let bytes = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > MAX_ENVELOPE) {
            await reader.cancel();
            throw new Error('FIELD_PROOF_RECEIPT_INVALID');
          }
          chunks.push(value);
        }
        return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Proof;
      } catch (error) {
        if (
          error instanceof Error &&
          /^FIELD_PROOF_[A-Z_]+$/.test(error.message)
        )
          throw error;
        throw new Error('FIELD_PROOF_STORAGE_UNAVAILABLE');
      }
    },
  };
}
