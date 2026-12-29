import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
const magic = Buffer.from('ASSURAPAY-BACKUP-1\n');

/** Versioned authenticated encryption; key material is never included in the archive. */
export function sealBackup(plaintext, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error('BACKUP_KEY_INVALID');
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(magic);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([magic, nonce, cipher.getAuthTag(), ciphertext]);
}
export function openBackup(archive, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error('BACKUP_KEY_INVALID');
  try {
    if (
      archive.length < magic.length + 28 ||
      !archive.subarray(0, magic.length).equals(magic)
    )
      throw new Error('format');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      archive.subarray(magic.length, magic.length + 12),
    );
    decipher.setAAD(magic);
    decipher.setAuthTag(archive.subarray(magic.length + 12, magic.length + 28));
    return Buffer.concat([
      decipher.update(archive.subarray(magic.length + 28)),
      decipher.final(),
    ]);
  } catch {
    throw new Error('BACKUP_AUTHENTICATION_FAILED');
  }
}

/** The rehearsal cannot be pointed at any hosted project or an existing application database. */
export function verifyRecoveryTargets(source, target) {
  const urls = [source, target].map((value) => new URL(value));
  if (
    urls.some(
      (url) =>
        !['postgres:', 'postgresql:'].includes(url.protocol) ||
        url.hostname !== '127.0.0.1' ||
        !/^\/assurapay_recovery_[a-z0-9]{8,40}$/.test(url.pathname) ||
        url.search ||
        url.hash,
    )
  )
    throw new Error('RECOVERY_ISOLATED_TARGET_REQUIRED');
  if (
    urls[0].origin !== urls[1].origin ||
    urls[0].port !== urls[1].port ||
    urls[0].pathname === urls[1].pathname
  )
    throw new Error('RECOVERY_DISTINCT_DATABASES_REQUIRED');
}
