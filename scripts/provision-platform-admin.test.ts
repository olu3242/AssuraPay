import { describe, expect, it } from 'vitest';
import {
  platformAdministratorCommand,
  platformAdministratorRuntime,
} from './provision-platform-admin';
const reviewed = [
  '--identity-id=00000000-0000-4000-8000-000000000001',
  '--subject-reference=' + 'a'.repeat(64),
  '--authorization-reference=owner-request:approved-platform-setup',
];
describe('platform administrator operator command review boundary', () => {
  it('defaults to read-only review and binds apply to an explicit identity digest', () => {
    expect(platformAdministratorCommand(reviewed).apply).toBe(false);
    expect(() =>
      platformAdministratorCommand([...reviewed, '--apply']),
    ).toThrow('PLATFORM_ADMIN_REVIEWED_IDENTITY_REQUIRED');
    expect(
      platformAdministratorCommand([
        ...reviewed,
        '--apply',
        '--approved-identity=' + 'b'.repeat(64),
      ]).apply,
    ).toBe(true);
  });
  it('refuses ambiguous, malformed and unknown authority inputs', () => {
    expect(() =>
      platformAdministratorCommand([...reviewed, '--identity-id=other']),
    ).toThrow();
    expect(() =>
      platformAdministratorCommand([...reviewed, '--role=SUPERUSER']),
    ).toThrow();
    expect(() =>
      platformAdministratorCommand(
        reviewed.filter((arg) => !arg.startsWith('--subject-reference=')),
      ),
    ).toThrow();
    expect(() =>
      platformAdministratorCommand([
        ...reviewed,
        '--approved-identity=invalid',
      ]),
    ).toThrow();
  });
  it('requires decoded schema checks, verified transport and a hosted approved project', () => {
    const env = {
      ASSURAPAY_DEPLOYMENT: 'production',
      ASSURAPAY_PERSISTENCE_ADAPTER: 'postgres',
      SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co',
      DATABASE_URL:
        'postgres://runtime:test-only@db.gpqetmxkwrgntbfoyabr.supabase.co/postgres',
      ASSURAPAY_DATABASE_SSL: 'verify-full',
    };
    expect(platformAdministratorRuntime(env).verifyMigrations).toBe(true);
    for (const value of ['false', 'FALSE', ' false ']) {
      expect(() =>
        platformAdministratorRuntime({
          ...env,
          ASSURAPAY_VERIFY_MIGRATIONS: value,
        }),
      ).toThrow();
      expect(() =>
        platformAdministratorRuntime({
          ...env,
          ASSURAPAY_VERIFY_SCHEMA: value,
        }),
      ).toThrow();
    }
    expect(() =>
      platformAdministratorRuntime({
        ...env,
        DATABASE_URL: 'postgres://runtime:test-only@localhost/postgres',
      }),
    ).toThrow();
    expect(() =>
      platformAdministratorRuntime({
        ...env,
        ASSURAPAY_DATABASE_SSL: 'require',
      }),
    ).toThrow();
  });
});
