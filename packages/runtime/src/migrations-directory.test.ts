import { mkdtempSync, mkdirSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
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
      mkdirSync(path.join(root, 'deployed-migrations'));
      expect(resolveMigrationsDirectory(path.join(root, 'deployed-migrations'), workspace)).toBe(path.join(root, 'deployed-migrations'));
    } finally {
      if (path.dirname(realpathSync(root)) !== realpathSync(tmpdir()) || !path.basename(root).startsWith('assurapay-runtime-')) throw new Error('TEST_DIRECTORY_OWNERSHIP_INVALID');
      rmSync(root, { recursive: true });
    }
  });

  it('refuses relative deployment configuration and a missing migration set', () => {
    expect(() => resolveMigrationsDirectory('supabase/migrations')).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_ABSOLUTE_REQUIRED');
    expect(() => resolveMigrationsDirectory(undefined, path.parse(process.cwd()).root)).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED');
  });
  it('refuses an absolute missing path and a file named as a migration directory', () => {
    const root=mkdtempSync(path.join(tmpdir(),'assurapay-runtime-'));
    try {
      expect(()=>resolveMigrationsDirectory(path.join(root,'missing'))).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_UNAVAILABLE');
      const file=path.join(root,'file');writeFileSync(file,'not a directory');
      expect(()=>resolveMigrationsDirectory(file)).toThrow('RUNTIME_MIGRATIONS_DIRECTORY_UNAVAILABLE');
    } finally {
      if (path.dirname(realpathSync(root)) !== realpathSync(tmpdir()) || !path.basename(root).startsWith('assurapay-runtime-')) throw new Error('TEST_DIRECTORY_OWNERSHIP_INVALID');
      rmSync(root,{recursive:true});
    }
  });
});
