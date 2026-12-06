import { describe, expect, it } from 'vitest';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { migrationExecutionConfig, migrationPlan } from './run-migrations';

describe('controlled canonical migrations', () => {
  const ref = 'gpqetmxkwrgntbfoyabr';
  const env = {
    ASSURAPAY_MIGRATION_DATABASE_URL:
      'postgres://migrator:private@db.' + ref + '.supabase.co/postgres',
    ASSURAPAY_DATABASE_SSL: 'verify-full',
  };
  it('defaults to a deterministic credential-free review plan', () => {
    expect(migrationExecutionConfig([], {}).action).toBe('plan');
    expect(migrationPlan()).toEqual(migrationPlan());
    expect(migrationPlan().migrations.length).toBeGreaterThan(50);
    expect(JSON.stringify(migrationPlan())).not.toContain('private');
  });
  it('rejects a checkout whose SQL bytes differ from the LF deployment contract', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'assurapay-plan-'));
    try {
      writeFileSync(
        path.join(directory, '202601010001_test.sql'),
        'SELECT 1;\r\n',
      );
      expect(() => migrationPlan(directory)).toThrow(
        'MIGRATION_NONCANONICAL_LINE_ENDINGS',
      );
      writeFileSync(
        path.join(directory, '202601010001_test.sql'),
        'SELECT 1;\n',
      );
      expect(migrationPlan(directory).migrations).toHaveLength(1);
    } finally {
      if (
        path.dirname(realpathSync(directory)) !== realpathSync(tmpdir()) ||
        !path.basename(directory).startsWith('assurapay-plan-')
      )
        throw new Error('MIGRATION_TEST_TEMP_OWNERSHIP_REQUIRED');
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it('requires the correct project, verified TLS and the exact reviewed migration set', () => {
    expect(() => migrationExecutionConfig(['--apply'], env)).toThrow(
      'MIGRATION_APPROVED_PROJECT_REQUIRED',
    );
    expect(() =>
      migrationExecutionConfig(['--apply', '--project-ref=' + ref], env),
    ).toThrow('MIGRATION_REVIEWED_PLAN_REQUIRED');
    const args = [
      '--apply',
      '--project-ref=' + ref,
      '--approved-plan=' + migrationPlan().planSha256,
    ];
    expect(() =>
      migrationExecutionConfig(args, {
        ...env,
        ASSURAPAY_DATABASE_SSL: 'require',
      }),
    ).toThrow('MIGRATION_VERIFIED_TLS_REQUIRED');
    expect(migrationExecutionConfig(args, env).action).toBe('apply');
    expect(() =>
      migrationExecutionConfig(args, {
        ...env,
        ASSURAPAY_MIGRATION_DATABASE_URL:
          env.ASSURAPAY_MIGRATION_DATABASE_URL.replace(
            ref,
            'aaaaaaaaaaaaaaaaaaaa',
          ),
      }),
    ).toThrow('SUPABASE_DATABASE_PROJECT_MISMATCH');
  });
  it('restricts operator role selection and requires a session connection', () => {
    const args = ['--check', '--project-ref=' + ref];
    expect(
      migrationExecutionConfig(args, {
        ...env,
        ASSURAPAY_MIGRATION_ROLE: 'assurapay_schema_owner',
      }).migrationRole,
    ).toBe('assurapay_schema_owner');
    expect(() =>
      migrationExecutionConfig(args, {
        ...env,
        ASSURAPAY_MIGRATION_ROLE: 'postgres',
      }),
    ).toThrow('MIGRATION_ROLE_NOT_AUTHORIZED');
    expect(() =>
      migrationExecutionConfig(args, {
        ...env,
        ASSURAPAY_MIGRATION_DATABASE_URL:
          env.ASSURAPAY_MIGRATION_DATABASE_URL.replace(
            '/postgres',
            ':6543/postgres',
          ),
      }),
    ).toThrow('MIGRATION_SESSION_CONNECTION_REQUIRED');
  });
});
