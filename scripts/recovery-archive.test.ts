import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  sealBackup,
  openBackup,
  verifyRecoveryTargets,
} from './recovery-archive.mjs';
describe('encrypted recovery archives', () => {
  it('round trips bytes with distinct nonces and rejects tampering, truncation and the wrong key', () => {
    const key = randomBytes(32),
      bytes = Buffer.from('private financial and identity snapshot');
    const archive = sealBackup(bytes, key);
    expect(archive.includes(bytes)).toBe(false);
    expect(openBackup(archive, key)).toEqual(bytes);
    expect(sealBackup(bytes, key)).not.toEqual(archive);
    const changed = Buffer.from(archive);
    changed[changed.length - 1] ^= 1;
    for (const corrupt of [
      changed,
      archive.subarray(0, 12),
      Buffer.from('unrecognized format'),
    ])
      expect(() => openBackup(corrupt, key)).toThrow(
        'BACKUP_AUTHENTICATION_FAILED',
      );
    expect(() => openBackup(archive, randomBytes(32))).toThrow(
      'BACKUP_AUTHENTICATION_FAILED',
    );
    expect(() => sealBackup(bytes, randomBytes(16))).toThrow(
      'BACKUP_KEY_INVALID',
    );
  });
  it('refuses a hosted, shared, identical or injected restore target', () => {
    const source =
      'postgres://operator@127.0.0.1:5432/assurapay_recovery_source123';
    const target =
      'postgres://operator@127.0.0.1:5432/assurapay_recovery_target123';
    expect(() => verifyRecoveryTargets(source, target)).not.toThrow();
    for (const unsafe of [
      source,
      target.replace('127.0.0.1', 'gpqetmxkwrgntbfoyabr.supabase.co'),
      target.replace('target123', 'target123?options=bad'),
      target.replace('assurapay_recovery_target123', 'postgres'),
      target.replace(':5432/', ':5433/'),
    ])
      expect(() => verifyRecoveryTargets(source, unsafe)).toThrow();
  });
});
