import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export type InvitationLocator = {
  v: 1;
  tenantId: string;
  workspaceId: string;
  id: string;
  generation: number;
  nonce: string;
  expiresAt: string;
};
export class InvitationError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'InvitationError';
  }
}
export const invitationDigest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export function invitationRequire(
  value: unknown,
  code = 'INVITATION_UNAVAILABLE',
): asserts value {
  if (!value) throw new InvitationError(code);
}

/** Authentication of a locator happens before it can select a tenancy scope. */
export class InvitationTokenCodec {
  private readonly encryptionKey: Buffer;
  constructor(
    private readonly secret: string,
    readonly baseUrl: string,
  ) {
    invitationRequire(secret.length >= 32, 'INVITATION_CONFIGURATION_REQUIRED');
    const url = new URL(baseUrl);
    invitationRequire(
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' &&
          ['localhost', '127.0.0.1'].includes(url.hostname))) &&
        !url.username &&
        !url.password &&
        url.pathname === '/' &&
        !url.search &&
        !url.hash,
      'INVITATION_CONFIGURATION_REQUIRED',
    );
    this.encryptionKey = createHmac('sha256', secret)
      .update('counterparty-contact-encryption:v1')
      .digest();
  }
  fingerprint(value: string) {
    return createHmac('sha256', this.secret)
      .update('counterparty-contact:v1:' + value)
      .digest('hex');
  }
  encode(locator: InvitationLocator) {
    const payload = Buffer.from(JSON.stringify(locator)).toString('base64url');
    return (
      payload +
      '.' +
      createHmac('sha256', this.secret)
        .update('counterparty-locator:v1:' + payload)
        .digest('base64url')
    );
  }
  decode(token: string): InvitationLocator {
    invitationRequire(typeof token === 'string' && token.length < 2400);
    const [payload, signature, extra] = token.split('.');
    invitationRequire(
      payload && signature && !extra && /^[a-zA-Z0-9_-]{43}$/.test(signature),
    );
    const expected = createHmac('sha256', this.secret)
      .update('counterparty-locator:v1:' + payload)
      .digest();
    invitationRequire(
      timingSafeEqual(expected, Buffer.from(signature, 'base64url')),
    );
    try {
      const input = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as InvitationLocator;
      invitationRequire(
        input.v === 1 &&
          [input.tenantId, input.workspaceId, input.id].every(
            (value) =>
              typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value),
          ) &&
          Number.isSafeInteger(input.generation) &&
          input.generation > 0 &&
          typeof input.nonce === 'string' &&
          /^[a-zA-Z0-9_-]{43}$/.test(input.nonce) &&
          typeof input.expiresAt === 'string' &&
          Number.isFinite(Date.parse(input.expiresAt)),
      );
      return input;
    } catch {
      throw new InvitationError('INVITATION_UNAVAILABLE');
    }
  }
  link(locator: InvitationLocator) {
    return (
      this.baseUrl.replace(/\/$/, '') +
      '/invitations/claim#' +
      this.encode(locator)
    );
  }
  seal(value: string, binding: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(binding));
    return Buffer.concat([
      iv,
      cipher.update(value, 'utf8'),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64url');
  }
  open(value: string, binding: string) {
    try {
      const bytes = Buffer.from(value, 'base64url');
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey,
        bytes.subarray(0, 12),
      );
      decipher.setAAD(Buffer.from(binding));
      decipher.setAuthTag(bytes.subarray(-16));
      return Buffer.concat([
        decipher.update(bytes.subarray(12, -16)),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new InvitationError('INVITATION_DATA_UNAVAILABLE');
    }
  }
}
