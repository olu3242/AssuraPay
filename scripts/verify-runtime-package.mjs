import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMigrationsDirectory } from '../packages/runtime/src/migrations-directory.ts';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
export const REQUIRED_RUNTIME_TRACES = Object.freeze([
  'api/v1/auth/login/route.js.nft.json',
  'api/v1/auth/register/route.js.nft.json',
  'api/v1/auth/session/route.js.nft.json',
  'api/health/ready/route.js.nft.json',
]);

/** Verify real build artifacts, then resolve the migration set in an isolated function layout. */
export function verifyRuntimePackage(root = repositoryRoot) {
  const migrationDirectory = path.join(root, 'supabase', 'migrations');
  const names = readdirSync(migrationDirectory)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (!names.length) throw new Error('RUNTIME_PACKAGE_MIGRATIONS_REQUIRED');
  const files = names.map((name) => path.join(migrationDirectory, name));
  const hashes = files.map((file) =>
    createHash('sha256').update(readFileSync(file)).digest('hex'),
  );
  const packaged = mkdtempSync(path.join(tmpdir(), 'assurapay-package-'));
  try {
    for (const route of REQUIRED_RUNTIME_TRACES) {
      const traceFile = path.join(
        root,
        'apps',
        'web',
        '.next',
        'server',
        'app',
        route,
      );
      if (!existsSync(traceFile))
        throw new Error('RUNTIME_PACKAGE_TRACE_REQUIRED: ' + route);
      const trace = JSON.parse(readFileSync(traceFile, 'utf8'));
      if (!Array.isArray(trace.files))
        throw new Error('RUNTIME_PACKAGE_TRACE_INVALID');
      const traced = new Set(
        trace.files.map((file) => path.resolve(path.dirname(traceFile), file)),
      );
      for (const file of files)
        if (!traced.has(file))
          throw new Error(
            'RUNTIME_PACKAGE_MIGRATION_MISSING: ' +
              path.basename(file) +
              ' in ' +
              route,
          );
    }
    const bundledMigrations = path.join(packaged, 'supabase', 'migrations');
    const workingDirectory = path.join(packaged, 'apps', 'web');
    mkdirSync(bundledMigrations, { recursive: true });
    mkdirSync(workingDirectory, { recursive: true });
    for (const file of files)
      copyFileSync(file, path.join(bundledMigrations, path.basename(file)));
    const resolved = resolveMigrationsDirectory(undefined, workingDirectory);
    if (resolved !== bundledMigrations)
      throw new Error('RUNTIME_PACKAGE_RESOLUTION_MISMATCH');
    for (let index = 0; index < names.length; index++) {
      const actual = createHash('sha256')
        .update(readFileSync(path.join(resolved, names[index])))
        .digest('hex');
      if (actual !== hashes[index])
        throw new Error('RUNTIME_PACKAGE_CHECKSUM_MISMATCH');
    }
    return {
      routesChecked: REQUIRED_RUNTIME_TRACES.length,
      migrationsChecked: names.length,
      migrationSetSha256: createHash('sha256')
        .update(
          names.map((name, index) => name + ':' + hashes[index]).join('\n'),
        )
        .digest('hex'),
      isolatedRuntimeResolved: true,
    };
  } finally {
    if (
      path.dirname(realpathSync(packaged)) !== realpathSync(tmpdir()) ||
      !path.basename(packaged).startsWith('assurapay-package-')
    )
      throw new Error('RUNTIME_PACKAGE_TEMP_OWNERSHIP_INVALID');
    rmSync(packaged, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    console.log(
      'RUNTIME_PACKAGE_VERIFIED ' + JSON.stringify(verifyRuntimePackage()),
    );
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : 'RUNTIME_PACKAGE_VERIFICATION_FAILED',
    );
    process.exitCode = 1;
  }
}
