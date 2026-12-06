import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

/** Resolve a stated deployment path, or find the repository migration set from a workspace. */
export function resolveMigrationsDirectory(
  configured: string | undefined,
  workingDirectory: string = process.cwd(),
): string {
  if (configured?.trim()) {
    if (!path.isAbsolute(configured.trim())) throw new Error('RUNTIME_MIGRATIONS_DIRECTORY_ABSOLUTE_REQUIRED');
    const directory = path.normalize(configured.trim());
    if (!existsSync(directory) || !statSync(directory).isDirectory()) throw new Error('RUNTIME_MIGRATIONS_DIRECTORY_UNAVAILABLE');
    return directory;
  }
  let directory = path.resolve(workingDirectory);
  for (;;) {
    const candidate = path.join(directory, 'supabase', 'migrations');
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED');
    directory = parent;
  }
}
