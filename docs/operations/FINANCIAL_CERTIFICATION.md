# Financial execution and performance assurance certification

The hosted target remains Supabase `gpqetmxkwrgntbfoyabr`, Vercel `assura-pay-web` Preview and GitHub PR #62. Live payments, production deployment and a main merge remain unauthorized.

The financial candidate is isolated on `feat/financial-performance-certification`, based on PR #62. On December 6, 2026 the owner explicitly authorized the exact 59-migration plan recorded below. The later AH phase restored owning-project access and applied that unchanged plan through a rehearsed canonical management transaction; the hosted ledger is now 59/59 with Auth and financial-history preservation verified. See [authentication convergence](AUTHENTICATION_ENVIRONMENT.md). A candidate Preview cannot be called functional until its exact schema, configuration and authenticated UAT pass. Source branches with older schema contracts require separate compatibility assessment.

## Verified baseline

The read-only FE preflight confirmed 58 canonical migrations, 117 public tables, forced RLS on every public table and the existing single Auth user. `assurapay_preview` remains NOSUPERUSER, NOBYPASSRLS, NOCREATEDB and NOCREATEROLE. No over-entitlement or over-release history was found. The baseline Preview and GitHub source revision were `b4210a39b9e9f5b09ce690260594ff21d73a8cde`.

AC01–AC08 were not complete at the start of this phase. The earlier browser CI gate failed because a confirmation inbox was absent. The new isolated Supabase Auth/Mailpit stack uses real signup, SMTP confirmation and credential login, HTTPS with a trusted local certificate, durable PostgreSQL and a non-superuser database operator. It never changes customer SMTP settings. Seven bootstrap browser cases passed before the additional recovery checks. Final-revision evidence must record subsequent results separately.

## Additive migration review

The proposed migration is `20261206013816_financial_release_entitlement_caps.sql`. The full ordered plan and digest are recorded in [financial-migration-plan.json](financial-migration-plan.json). The original [58-migration approval](supabase-migration-plan.json) remains intact. New hosted execution requires review and authorization of the new digest and passing regression checks.

The migration adds four invoker trigger functions, four triggers and four partial indexes. It adds one payment-reference metadata column with a constant legacy default, creates no application table, changes no historical monetary fact or Auth record, and grants no new permanent runtime privilege. Transaction-only SELECT policies let the authorized migration owner inspect every tenant despite forced RLS; they are removed before commit, and RLS stays enabled and forced throughout. It refuses installation if existing claim totals breach their parents. It enforces:

- Aggregate releases within contractual entitlement, invoice and milestone budget, including releases through different reservations.
- Aggregate active payment instructions within the release amount.
- Refusal of release cancellation while an active payment instruction exists.
- Refusal of reducing entitlement or milestone limits below existing claims.

The parent lock order for release insertion is milestone, entitlement, invoice, then the pre-existing reservation guard. NO KEY UPDATE locks avoid conflicting with foreign-key KEY SHARE locks. Claim aggregates use NUMERIC; partial indexes cover the live-row predicates. The application also rejects invalid minor units, signed-version substitutions, revoked agreement execution certificates, funding/provider mismatches and changed payment limits before contacting the provider. A valid executed agreement version remains the binding authority; a newer version alone does not erase previously earned rights.

The focused PostgreSQL control cases passed: two actual concurrent backends drawing through different reservations with one winning claim, staged partial claims, instruction caps and cancellation refusal, parent-limit refusal, aggregate invoice limits, immutable durable provider-reference schemes, nonowner enforcement and failed-upgrade rollback over hidden inconsistent history. A full final-revision PostgreSQL run remains required before hosted application or financial release certification.

New transfer references include workspace scope. Historical instructions retain the old reference scheme to preserve retries after an uncertain outcome. Adapter contract tests verify lost-response recovery through a provider read of the same reference and exact amount, currency and recipient. They do not establish external Paystack readiness.

## Credential recovery

Recovery requests return a generic acknowledgement. The canonical [Supabase recovery template](../security/templates/recovery.html) carries a recovery-specific one-time token hash in a fragment. The browser clears it immediately; the server exchanges it with Supabase using `type=recovery`. Provider access tokens never reach client persistence or application records. Only a digest is retained for replay protection.

The canonical identity service binds the verified provider subject, revokes existing local sessions and records a pending reset before changing the provider password. Interrupted resets remain pending and refuse new local login. Completion revokes sessions again and advances a credential epoch, so an old-password verification already in flight cannot issue a fresh local session. Recovery grants no workspace membership, persona or financial authority. Expired, invalid and revoked application sessions return a generic 401.

The hosted recovery email template must be installed before hosted recovery UAT. This is separate from the test-only Mailpit configuration. Existing hosted Auth confirmations remain enabled.

## Reproducing local certification

With Docker, Node, the pinned pnpm version and Supabase CLI `2.117.0`, run `pnpm certify:browser:isolated` for the production-build browser gate or `pnpm certify:postgres:isolated` for PostgreSQL regression. The script provisions only the named `assurapay-auth-cert` local stack, a dedicated test database and a non-BYPASSRLS test operator. It overrides inherited hosted aliases, disables live payments and removes external provider credentials from the child environment. Auth confirmation remains enabled and HTTPS uses a trusted local test certificate.

Run these two commands sequentially because both include the canonical disposable browser-database provisioner. Stop the owned stack with `node scripts/auth-test-stack.mjs stop`. Private status, TLS keys and test credentials remain under ignored `artifacts/auth-test-stack/`; they are never release artifacts or Git source.

## Certification boundaries

FE01 requires approved Paystack test credentials, Resend credentials, a verified sender and webhook secrets. The latest Vercel metadata still lacked PAYSTACK_SECRET_KEY, RESEND_API_KEY, RESEND_WEBHOOK_SECRET and EMAIL_FROM. A test key is never replaced by an internally fabricated provider outcome. Paystack collections and merchant balances are not proof of legally segregated custody; the institutional funding adapter remains fail closed until its arrangement is approved.

FE02–FE06 and FE09 reuse canonical commitments, eligibility, entitlement, invoices, reservations, releases, approvals, instructions, refunds and reconciliation. Contract fixtures prove refusal paths and arithmetic; they do not certify a Paystack transfer. UC001 and UC003 require separate real sandbox execution. UC002 remains a synthetic institutional scenario. A historical debt claim requires verified historical contractual/legal entitlement, not newly imposed prospective delivery conditions. No generic legacy-debt payment exception or invented certificate is introduced.

FE07 reuses the ten contextual agents and durable flow relay; recommendations carry their authorized source records and no financial authority. FE08 must retain permission-scoped figures, currency separation and explicit unavailable/empty states. FE10 requires exact-SHA source, PostgreSQL, API and browser evidence, followed by a Preview-only deployment. Local development, hosted UAT, controlled pilot and production retain separate decisions.

Primary references: [Supabase password recovery](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail), [Supabase local configuration](https://supabase.com/docs/guides/local-development/cli/config), [Paystack webhooks](https://paystack.com/docs/payments/webhooks/), [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html).
