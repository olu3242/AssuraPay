# Supabase provisioning and authentication recovery

The canonical project is **AssuraPay, `gpqetmxkwrgntbfoyabr`**, at `https://gpqetmxkwrgntbfoyabr.supabase.co`. Vercel scope is **assura-pay-web / Preview / feat/gap-harmonization**. This supersedes obsolete target references in earlier snapshots; append-only execution history remains intact.

This records post-provisioning evidence before final Preview authentication verification. Subsequent deployment and browser outcomes belong in the execution ledger and exact-revision release evidence.

## Baseline and authorization

On December 5, 2026, the existing Supabase CLI account verified ACTIVE_HEALTHY, PostgreSQL 17.6 and an empty public application schema: no tables, functions or migration history. Auth contained one confirmed user. Both connected MCP accounts denied access; the authorized CLI supplied the database evidence.

The user explicitly authorized the reviewed **58-migration plan**, digest `d67aaa0b038ede5f76b795a266901ca1716ec719651997186bca8a80fe102752`, a restricted Preview runtime role and GitHub CI Auth configuration. [The ordered plan](supabase-migration-plan.json) records every migration ordinal and SHA256 checksum.

The original public-schema dump is retained locally at `artifacts/local-verification/auth-public-before.sql`, SHA256 `b00f958bedc16f70e43e1aa0afed00267262d8dee106accb336a8da88ffba35a`. Auth identity/confirmation fingerprint: `033793f9f6140a883ace977ce18ea397aad42f4dcd8725058600685ce4bc1871`. No addresses, passwords or tokens enter source evidence. Additional schema and data dumps explicitly covering Auth, Storage and public are encrypted with Windows DPAPI CurrentUser; successful decryption reproduced the original bytes, and plaintext copies were removed. Hashes and sizes remain in `auth-encrypted-backup-evidence.json`. Supabase reports no managed backup entries and PITR disabled. Decryption was tested; a complete managed-project restore was not rehearsed.

## Hosted provisioning evidence

All **58 canonical migrations are applied**, with actual checksums in `trust_migration_ledger`. Verification reported compatible, no pending migrations, **117 public tables**, **431 foreign keys** and **533 indexes**. Every public table has forced RLS. Existing Auth counts and fingerprint remained unchanged. Managed Auth, Storage and extension infrastructure was preserved. Thirteen pre-existing NOT VALID constraints were validated; no public constraint remains unvalidated.

The canonical schema ownership check passes for `assurapay_preview`. That LOGIN role owns no application table and has NOSUPERUSER, NOBYPASSRLS, NOCREATEDB and NOCREATEROLE. It receives required canonical DML, append-only audit insertion, read-only migration history and required invoker-function execution. It cannot edit the migration catalog or administer identities, roles or schemas. `assurapay_schema_owner` is a separate NOLOGIN/NOBYPASSRLS DDL role available to the authorized operator. Original public-schema ownership, `pg_database_owner`, was restored after provisioning.

The first attempt rolled back completely because historical reconciliation comments the public schema and requires schema ownership. Before retrying, the CLI verified zero public tables and unchanged Auth records. Temporary public-schema ownership gave the DDL role the required permission; the same reviewed migration bytes then applied through the existing `applyMigrations` runner. No reset or edited historical migration was used.

Live canonical RLS certification passed all nine trust tables, including positive own-workspace access and refusal of unscoped/cross-tenant reads and writes as the actual Preview role. Synthetic fixtures were rolled back in one transaction, with zero residue. The temporary probe-role grant was revoked. Evidence is retained in `auth-hosted-provisioning.json`, `auth-hosted-rls.json` and `auth-hosted-runtime.json` under ignored local verification artifacts.

## Controlled migration command

`pnpm db:migrate --plan` is read-only and credential-free. `--check --project-ref=gpqetmxkwrgntbfoyabr` verifies compatibility. Applying additionally requires `--apply --approved-plan=d67aaa0b038ede5f76b795a266901ca1716ec719651997186bca8a80fe102752`, the correct project, an authorized migration connection in ASSURAPAY_MIGRATION_DATABASE_URL and verify-full TLS. ASSURAPAY_MIGRATION_ROLE may select only `assurapay_schema_owner`; database membership still controls whether SET ROLE succeeds. Use a direct or session connection, not port 6543 transaction pooling. Supply the public CA PEM through ASSURAPAY_DATABASE_CA_CERT. Never deploy the migration credential as the application credential.

The existing runner applies the complete set in one transaction under its transaction-scoped advisory lock. It records actual checksums, refuses divergence, skips matching history and rolls back the whole set on failure. Login, readiness and application startup never apply migrations. Do not substitute db push and fabricate application ledger entries.

Migration checkouts use LF through `.gitattributes`; the controlled command rejects CRLF SQL. Windows and Linux therefore approve the same migration bytes. Existing SQL content is unchanged. Configuration-history, counterparty-identity and browser-access migrations are required by startup compatibility checks.

## Runtime packaging and environment

The original RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED throw site was `packages/runtime/src/migrations-directory.ts`. Its dynamic ancestor lookup did not cause Next.js to package SQL. Root Next configuration now declares the monorepo tracing root and migration includes. The build checks every SQL file in login, registration, session and readiness traces, then verifies hashes and path resolution in an isolated function layout. Explicit directory overrides must exist. Schema checks remain fail closed.

`config/supabase-project.json` is the approved public target contract. Local and Preview use canonical SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_PROJECT_REF. The key returned HTTP 200 from the correct Auth settings; signup and email confirmation are enabled. Canonical/legacy aliases and database references are checked together without returning connection strings. Active documentation and examples point to the correct project.

Vercel branch-specific Preview overrides hold the restricted DATABASE_URL and ASSURAPAY_HOSTED_DATABASE_URL, trusted CA and a pool maximum of one. Shared Vercel Production variables and deployment remain unchanged. Local ignored configuration uses the same database project and a separate local identity signing key. GitHub has the approved Auth URL and publishable key; a real confirmation-email inbox remains required for browser CI.

The runtime uses the actual linked project's session-pooler hostname and retains prepared statements disabled. Session mode avoids the documented Postgres.js/shared-transaction-pooler pipelining limitation. Supabase's CA was downloaded from the HTTPS URL published in the official Studio configuration. Fingerprint SHA256: `807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa`. The driver requires verify-full when a custom CA is supplied, verifies the hostname and rejects invalid certificates. The CA is excluded from public readiness metadata.

The actual restricted runtime reports READY and owns zero tables. A wrong CA is rejected. SSL enforcement is enabled on the project; the session-pooler connection also reports TLS on the upstream database leg. Auth/Storage HTTP infrastructure remains available. Live payments remain disabled.

Infrastructure errors return retryable 503 responses with plain customer wording. Diagnostics retain bounded codes, excluding SQL, paths, credentials and provider bodies. Existing authentication and authorization decisions remain enforced. Local development/start scripts bind to localhost so Next.js constructs the same origin that the browser uses; the default remains port 3000 and an explicit port can override it. This repairs the reproduced same-origin rejection with the earlier all-interface binding, without relaxing origin validation.

Live API verification also found that the audit writer's table-exclusive lock required privileges beyond its append-only grant. The canonical writer now uses a transaction-scoped advisory lock per tenant chain. Concurrent writes retain consecutive positions and valid integrity links while the runtime keeps SELECT/INSERT-only audit access. A dedicated PostgreSQL regression test exercises this exact restricted-role profile; no audit-mutation privilege was added.

## Certification and remaining gates

The repository's eleven gates passed before the additional CA/configuration checks; the final source revision requires its own complete report and exact-SHA CI evidence. PostgreSQL 17 provisioning tests passed 17 cases for the full set, compatibility, Auth preservation, replay, checksum divergence, concurrency and rollback. Broader local durability runs passed functional assertions but exceeded cleanup-hook timing under local load; full PostgreSQL CI remains a separate required signal.

Hosted authentication still requires an approved account/inbox or manual sign-in. The earlier CONFIRM response supplied no account-store location. Auth Site URL and redirects now target the stable branch Preview, with explicit localhost and loopback development redirects; confirmation remains required. The subsequent configuration diff reports no changes. Local production browser checks use localhost because Next.js normalizes loopback request URLs to that hostname; the origin guard remains unchanged. Password recovery and continuous upstream revocation remain additional identity work. SMS adapter selection and real delivery remain deferred by the user. Paystack test credentials, Resend sender/domain delivery and institutional banking are separate commercial gates; no provider confirmation is fabricated.

SB04 has hosted execution evidence. SB05 has schema, constraints, RLS and restricted-runtime evidence; broader concurrency/financial gates remain required. SB08 requires final commit, Preview build and runtime verification. SB09–SB10 and UAT01–UAT10 remain pending until their actual checks pass. Local development, hosted UAT, controlled pilot and production require separate GO decisions. No source/build result authorizes production or live payments.
