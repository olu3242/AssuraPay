import { describe, expect, it } from 'vitest';
import {
  authenticationContinuation,
  authenticationReturnPath,
  authenticationSession,
  authenticationSignInPath,
} from './authentication-return';
import { SETUP_SECTIONS } from './setup-contract';

const identitySession = {
  id: 'session-current',
  userId: 'user-current',
  status: 'ACTIVE',
};

describe('bounded authentication continuation', () => {
  it('preserves only the approved Setup paths and existing invitation claim', () => {
    for (const path of [
      '/setup',
      ...SETUP_SECTIONS.map((section) => `/setup/${section}`),
      '/invitations/claim',
    ]) {
      expect(authenticationReturnPath(path)).toBe(path);
      expect(authenticationSignInPath(path)).toBe(
        `/auth/sign-in?next=${encodeURIComponent(path)}`,
      );
    }
  });

  it.each([
    undefined,
    null,
    1,
    {},
    ['/setup'],
    '',
    ' /setup',
    '/setup ',
    '/Setup',
    '/setup/',
    '/setup/unknown',
    '/setup/company/extra',
    '/setup?admin=true',
    '/setup/company#credentials',
    '/setup\\company',
    '\\setup',
    '//attacker.example/setup',
    'https://attacker.example/setup',
    '/%2f%2fattacker.example',
    '/setup%2fcompany',
    '/setup/../security',
    '/setup\n',
    '/invitations/claim?token=untrusted',
    '/workspace/admin',
    '/start',
  ])('refuses unapproved or ambiguous destination %j', (path) => {
    expect(authenticationReturnPath(path)).toBeUndefined();
    expect(authenticationSignInPath(path)).toBe('/auth/sign-in');
    expect(
      authenticationContinuation(path, {
        ...identitySession,
        activeWorkspaceId: 'workspace-current',
      }),
    ).toBeUndefined();
  });

  it('waits for explicitly activated server session context before resuming Setup', () => {
    expect(
      authenticationContinuation('/setup/company', identitySession),
    ).toBeUndefined();
    expect(
      authenticationContinuation('/setup/company', {
        ...identitySession,
        workspaceId: 'unconfirmed-alias',
      }),
    ).toBeUndefined();
    expect(
      authenticationContinuation('/setup/company', {
        ...identitySession,
        activeWorkspaceId: 'workspace-current',
      }),
    ).toBe('/setup/company');
  });

  it('preserves invitation acquisition without demanding an existing workspace', () => {
    expect(
      authenticationContinuation('/invitations/claim', identitySession),
    ).toBe('/invitations/claim');
    expect(
      authenticationContinuation('/invitations/claim', null),
    ).toBeUndefined();
  });

  it.each([
    null,
    [],
    {},
    { ...identitySession, id: '' },
    { ...identitySession, userId: '' },
    { ...identitySession, status: 'REVOKED' },
    { ...identitySession, activeWorkspaceId: '' },
    { ...identitySession, activeWorkspaceId: 1 },
  ])('refuses an absent or malformed refreshed session %j', (session) => {
    expect(authenticationSession(session)).toBeNull();
    expect(authenticationContinuation('/setup', session)).toBeUndefined();
    expect(
      authenticationContinuation('/invitations/claim', session),
    ).toBeUndefined();
  });

  it('leaves the existing default start journey in place without a next destination', () => {
    expect(authenticationSession(identitySession)).toEqual(identitySession);
    expect(
      authenticationContinuation(undefined, {
        ...identitySession,
        activeWorkspaceId: 'workspace-current',
      }),
    ).toBeUndefined();
  });
});
