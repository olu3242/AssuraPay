import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveMigrationsDirectory } from './migrations-directory';

describe('deployment migration directory', () => {
  it('finds the same migration set from the repository and the Next.js workspace', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'assurapay-runtime-'));
    try {
      const migrations = path.join(root, 'supabase', 'migrations');
      mkdirSync(migrations, { recursive: true });
      const workspace = path.join(root, 'apps', 'web');
      mkdirSync(workspace, { recursive: true });
      expect(resolveMigrationsDirectory(undefined, root)).toBe(migrations);
      expect(resolveMigrationsDirectory(undefined, workspace)).toBe(migrations);
      expect(resolveMigrationsDirectory(path.join(root, 'deployed-migrations'), workspace)).toBe(path.join(root, 'deployed-migrations'));
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it('refuses relative deployment configuration and a missing migration set', () => {
    expect(() => resolveMigrationsDirectory('supabase/migrations')).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_ABSOLUTE_REQUIRED');
    expect(() => resolveMigrationsDirectory(undefined, path.parse(process.cwd()).root)).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED');
  });
});
