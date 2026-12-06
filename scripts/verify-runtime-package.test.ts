import { describe, expect, it } from 'vitest';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  REQUIRED_RUNTIME_TRACES,
  verifyRuntimePackage,
} from './verify-runtime-package.mjs';

function fixture(operation: (root: string) => void) {
  const root = mkdtempSync(path.join(tmpdir(), 'assurapay-package-test-'));
  try {
    const migrations = path.join(root, 'supabase', 'migrations');
    mkdirSync(migrations, { recursive: true });
    const file = path.join(migrations, '20261205000001_integrity.sql');
    writeFileSync(file, 'SELECT 1;');
    for (const route of REQUIRED_RUNTIME_TRACES) {
      const trace = path.join(
        root,
        'apps',
        'web',
        '.next',
        'server',
        'app',
        route,
      );
      mkdirSync(path.dirname(trace), { recursive: true });
      writeFileSync(
        trace,
        JSON.stringify({
          version: 1,
          files: [path.relative(path.dirname(trace), file)],
        }),
      );
    }
    operation(root);
  } finally {
    if (
      path.dirname(realpathSync(root)) !== realpathSync(tmpdir()) ||
      !path.basename(root).startsWith('assurapay-package-test-')
    )
      throw Error('TEST_DIRECTORY_OWNERSHIP_INVALID');
    rmSync(root, { recursive: true, force: true });
  }
}
describe('packaged runtime contains the canonical migration set', () => {
  it('resolves and checksums traced migrations without a repository checkout at runtime', () =>
    fixture((root) => {
      expect(verifyRuntimePackage(root)).toMatchObject({
        routesChecked: 4,
        migrationsChecked: 1,
        isolatedRuntimeResolved: true,
      });
    }));
  it('fails when one authentication function omits a migration', () =>
    fixture((root) => {
      const trace = path.join(
        root,
        'apps',
        'web',
        '.next',
        'server',
        'app',
        REQUIRED_RUNTIME_TRACES[0],
      );
      writeFileSync(trace, JSON.stringify({ version: 1, files: [] }));
      expect(() => verifyRuntimePackage(root)).toThrow(
        'RUNTIME_PACKAGE_MIGRATION_MISSING',
      );
    }));
  it('checks every canonical migration rather than just finding a directory', () =>
    fixture((root) => {
      writeFileSync(
        path.join(root, 'supabase', 'migrations', '20261205000002_next.sql'),
        'SELECT 2;',
      );
      expect(() => verifyRuntimePackage(root)).toThrow(
        'RUNTIME_PACKAGE_MIGRATION_MISSING',
      );
      expect(
        JSON.parse(
          readFileSync(
            path.join(
              root,
              'apps',
              'web',
              '.next',
              'server',
              'app',
              REQUIRED_RUNTIME_TRACES[1],
            ),
            'utf8',
          ),
        ).files,
      ).toHaveLength(1);
    }));
});
