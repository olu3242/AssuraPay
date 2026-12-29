import type { PrivateProofStorage } from './field-proof';
type Proof = Parameters<PrivateProofStorage['put']>[1];
const MAX_ENVELOPE = 3_000_000;

/** Server only. The dedicated bucket must be configured private; a public bucket is refused
 * even if a valid key is supplied. No signed links, overwrite, direct browser storage access or fallback. */
export function privateFieldStorage(
  env: Record<string, string | undefined> = process.env,
  transport: typeof fetch = fetch,
): PrivateProofStorage {
  async function configuration() {
    const ref = env.SUPABASE_PROJECT_REF;
    const uri = env.SUPABASE_URL;
    const bucket = env.ASSURAPAY_FIELD_PROOF_BUCKET;
    const credential = env.ASSURAPAY_FIELD_PROOF_STORAGE_KEY;
    if (
      env.VERCEL_ENV !== 'preview' ||
      ref !== 'gpqetmxkwrgntbfoyabr' ||
      uri?.replace(/\/$/, '') !== 'https://' + ref + '.supabase.co' ||
      bucket !== 'assurapay-field-proof-staging' ||
      !credential
    )
      throw new Error('FIELD_PROOF_STORAGE_UNCONFIGURED');
    const base = uri.replace(/\/$/, '') + '/storage/v1';
    const headers = {
      apikey: credential,
      Authorization: 'Bearer ' + credential,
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
    };
    if (metadata.id !== bucket || metadata.public !== false)
      throw new Error('FIELD_PROOF_STORAGE_PRIVATE_REQUIRED');
    return { base, bucket, headers };
  }
  async function scoped(key: string) {
    if (!/^v1\/[a-f0-9]{64}\/[a-f0-9]{64}\/[a-f0-9-]{36}\.json$/.test(key))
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
