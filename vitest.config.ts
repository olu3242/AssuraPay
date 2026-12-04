import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/*.{test,spec}.ts'],
    /*
     * PostgreSQL suites are excluded from the default run and have their own gate.
     *
     * They require a real database and refuse to fall back to anything — a green run
     * against memory is not evidence of durability. Excluding them keeps `vitest run`
     * meaningful on a machine with no database, while `certify:postgres` fails loudly
     * rather than skipping when the database is missing. Nothing is skipped: the suites
     * either run against PostgreSQL or the gate that owns them fails.
     */
    exclude: [
      '**/node_modules/**',
      '**/*.postgres.test.ts',
      /*
       * The browser suites, which are Playwright's and not vitest's.
       *
       * `include` above matches `.spec.ts` as well as `.test.ts`, so without this the default run collects
       * `e2e/*.spec.ts`, tries to import `@playwright/test`, and fails — which is exactly what happened: the
       * first CI run of the browser harness turned `test:unit`, `test:integration` and `test:e2e` red at once
       * while lint, typecheck and build stayed green. The two runners own disjoint directories, and
       * `certify:browser` is the gate that owns this one.
       */
      'e2e/**',
    ],
  },
  resolve: {
    alias: {
      '@assurapay/configuration': path.resolve(
        __dirname,
        'packages/configuration/src/index.ts',
      ),
      '@assurapay/shared': path.resolve(
        __dirname,
        'packages/shared/src/index.ts',
      ),
      '@assurapay/domain': path.resolve(
        __dirname,
        'packages/domain/src/index.ts',
      ),
      '@assurapay/domain-contracts': path.resolve(
        __dirname,
        'packages/domain-contracts/src/index.ts',
      ),
      '@assurapay/database': path.resolve(
        __dirname,
        'packages/database/src/index.ts',
      ),
      '@assurapay/database-testing': path.resolve(
        __dirname,
        'packages/database-testing/src/index.ts',
      ),
      '@assurapay/runtime': path.resolve(
        __dirname,
        'packages/runtime/src/index.ts',
      ),
      '@assurapay/identity': path.resolve(
        __dirname,
        'packages/identity/src/index.ts',
      ),
      '@assurapay/organizations': path.resolve(
        __dirname,
        'packages/organizations/src/index.ts',
      ),
      '@assurapay/permissions': path.resolve(
        __dirname,
        'packages/permissions/src/index.ts',
      ),
      '@assurapay/parties': path.resolve(
        __dirname,
        'packages/parties/src/index.ts',
      ),
      '@assurapay/legal': path.resolve(
        __dirname,
        'packages/legal/src/index.ts',
      ),
      '@assurapay/governance-core': path.resolve(
        __dirname,
        'packages/governance-core/src/index.ts',
      ),
      '@assurapay/agreement-creation': path.resolve(
        __dirname,
        'packages/agreement-creation/src/index.ts',
      ),
      '@assurapay/agreement-intelligence': path.resolve(
        __dirname,
        'packages/agreement-intelligence/src/index.ts',
      ),
      '@assurapay/performance-blueprint': path.resolve(
        __dirname,
        'packages/performance-blueprint/src/index.ts',
      ),
      '@assurapay/performance-readiness': path.resolve(
        __dirname,
        'packages/performance-readiness/src/index.ts',
      ),
      '@assurapay/progressive-trust': path.resolve(
        __dirname,
        'packages/progressive-trust/src/index.ts',
      ),
      '@assurapay/agreement-atlas': path.resolve(
        __dirname,
        'packages/agreement-atlas/src/index.ts',
      ),
      '@assurapay/notifications': path.resolve(
        __dirname,
        'packages/notifications/src/index.ts',
      ),
      '@assurapay/execution-orchestration': path.resolve(
        __dirname,
        'packages/execution-orchestration/src/index.ts',
      ),
      '@assurapay/flow-orchestration': path.resolve(
        __dirname,
        'packages/flow-orchestration/src/index.ts',
      ),
      '@assurapay/completion-assurance': path.resolve(
        __dirname,
        'packages/completion-assurance/src/index.ts',
      ),
      '@assurapay/settlement-assurance': path.resolve(
        __dirname,
        'packages/settlement-assurance/src/index.ts',
      ),
      '@assurapay/settlement-execution': path.resolve(
        __dirname,
        'packages/settlement-execution/src/index.ts',
      ),
      '@assurapay/enterprise-intelligence': path.resolve(
        __dirname,
        'packages/enterprise-intelligence/src/index.ts',
      ),
      '@assurapay/enterprise-analytics': path.resolve(
        __dirname,
        'packages/enterprise-analytics/src/index.ts',
      ),
      '@assurapay/agent-runtime': path.resolve(
        __dirname,
        'packages/agent-runtime/src/index.ts',
      ),
      '@assurapay/workflow-intelligence': path.resolve(
        __dirname,
        'packages/workflow-intelligence/src/index.ts',
      ),
      '@assurapay/audit-ledger': path.resolve(
        __dirname,
        'packages/audit-ledger/src/index.ts',
      ),
      '@assurapay/reos': path.resolve(__dirname, 'packages/reos/src/index.ts'),
    },
  },
});
