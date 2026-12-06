import { describe, expect, it } from 'vitest';
import {
  applyMigrations,
  readMigrations,
  verifySchemaCompatibility,
} from '@assurapay/database';
import { createTestDatabaseInstance, migrationsDirectory } from './index';

describe('Supabase PostgreSQL 17 migration compatibility', () => {
  it('preserves existing Auth records and extensions through canonical provisioning and replay', async () => {
    const db = await createTestDatabaseInstance();
    const createdRoles: string[] = [];
    try {
      for (const role of ['anon', 'authenticated']) {
        const existing =
          await db.sql`SELECT 1 FROM pg_roles WHERE rolname=${role}`;
        if (!existing.length) {
          await db.sql.unsafe(
            `CREATE ROLE ${role} NOLOGIN; GRANT ${role} TO CURRENT_USER`,
          );
          createdRoles.push(role);
        }
      }
      await db.sql
        .unsafe(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;`);
      await db.sql
        .unsafe(`CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email_confirmed_at timestamptz);
        INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001', '2026-12-05T00:00:00Z');
        CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;`);
      const before = await db.sql`SELECT * FROM auth.users ORDER BY id`;
      const applied = await applyMigrations(db.sql, migrationsDirectory(), {
        appliedBy: 'supabase-compatibility-rehearsal',
      });
      expect(applied).toHaveLength(
        readMigrations(migrationsDirectory()).length,
      );
      expect(applied.every((row) => row.applied)).toBe(true);
      expect(await db.sql`SELECT * FROM auth.users ORDER BY id`).toEqual(
        before,
      );
      expect(
        (await verifySchemaCompatibility(db.sql, migrationsDirectory()))
          .compatible,
      ).toBe(true);
      expect(
        await db.sql`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)`,
      ).toEqual([]);
      expect(
        await db.sql`SELECT r.rolname,c.relname FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE r.rolname IN ('anon','authenticated') AND n.nspname='public' AND c.relkind IN ('r','p')
          AND (has_table_privilege(r.oid,c.oid,'SELECT') OR has_table_privilege(r.oid,c.oid,'INSERT') OR has_table_privilege(r.oid,c.oid,'UPDATE'))`,
      ).toEqual([]);
      expect(
        await db.sql`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon',p.oid,'EXECUTE')`,
      ).toEqual([]);
      const reader = await db.provisionProbeRole!();
      if (!/^probe_db_[a-z0-9]+$/.test(reader)) throw new Error('CATALOG_PROBE_ROLE_INVALID');
      await db.sql.unsafe(`GRANT SELECT ON trust_migration_ledger TO "${reader}"`);
      const read = await db.sql.begin(async tx => {
        await tx.unsafe(`SET LOCAL ROLE "${reader}"`);
        return tx<{ n: number }[]>`SELECT count(*)::int AS n FROM trust_migration_ledger`;
      });
      expect(read[0].n).toBe(applied.length);
      const attemptCatalogWrite = () => db.sql.begin(async tx => {
        await tx.unsafe(`SET LOCAL ROLE "${reader}"`);
        await tx`INSERT INTO trust_migration_ledger (migration_id,checksum,applied_by,execution_ms,ordinal)
          VALUES ('unauthorized_probe','test','unprivileged-reader',0,999)`;
      });
      await expect(attemptCatalogWrite()).rejects.toMatchObject({ code: '42501' });
      // Even an accidental INSERT grant cannot bypass the owner-only RLS policy.
      await db.sql.unsafe(`GRANT INSERT ON trust_migration_ledger TO "${reader}"`);
      await expect(attemptCatalogWrite()).rejects.toMatchObject({ code: '42501' });
      expect(
        (await applyMigrations(db.sql, migrationsDirectory())).every(
          (row) => !row.applied,
        ),
      ).toBe(true);
      expect(await db.sql`SELECT * FROM auth.users ORDER BY id`).toEqual(
        before,
      );
      expect(
        await db.sql`SELECT extname FROM pg_extension WHERE extnamespace='extensions'::regnamespace ORDER BY extname`,
      ).toEqual([{ extname: 'pgcrypto' }, { extname: 'uuid-ossp' }]);
    } finally {
      try {
        for (const role of createdRoles)
          await db.sql.unsafe(`DROP OWNED BY ${role}; DROP ROLE ${role}`);
      } finally {
        await db.dispose();
      }
    }
  });
});
