import { existsSync } from 'node:fs';
import path from 'node:path';

/** Resolve a stated deployment path, or find the repository migration set from a workspace. */
export function resolveMigrationsDirectory(
  configured: string | undefined,
  workingDirectory: string = process.cwd(),
): string {
  if (configured?.trim()) {
    if (!path.isAbsolute(configured.trim())) throw new Error('RUNTIME_MIGRATIONS_DIRECTORY_ABSOLUTE_REQUIRED');
    return path.normalize(configured.trim());
  }
  let directory = path.resolve(workingDirectory);
  for (;;) {
    const candidate = path.join(directory, 'supabase', 'migrations');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED');
    directory = parent;
  }
}
