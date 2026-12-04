# AssuraPay gap implementation and repository harmonization

Implementation review: December 4, 2026. GitHub baseline: `f3641cb`.

The approved MVP stack is Supabase Auth, Paystack sandbox and Resend. Flutterwave remains deferred. The selected Supabase project is `https://xzxiskrklmwwglobhgay.supabase.co`. Connected accounts cannot administer that project. A different project with the same product name is not a substitute.

## Implementation batches

| Batch | Changes | Tests | Credentials required | Blockers | Next |
| --- | --- | --- | --- | --- | --- |
| Identity and runtime | Confirmed Supabase password login, subject binding, credential-backed persona tooling, migration-directory discovery and dynamic readiness | Adapter, identity, route, migration and readiness tests | Target publishable key, database URL, assertion keys; dedicated browser test project and Mailpit | Target project access and confirmed test identities | Configure the selected project and certify actual registration, confirmation and login |
| FP01 / FP04 | Existing financial engines retained; Paystack replaces the application’s deterministic transfer gateway; assurance gate rechecks certification, entitlement, funding, reservation, holds and independent approvals | Gateway, authorization, performance facts and non-custody tests | Paystack test key; institutional partner for genuine segregated funding | Institution-backed funding and custody confirmation are unavailable | Certify a complete governed sandbox transfer after partner configuration |
| FP02 | Paystack adapter for collection initialization/verification, customers, virtual accounts, account resolution, recipients, transfers, refunds and reconciliation; scoped provider APIs and configuration status | Controlled HTTP adapter tests and amount/reference/status mismatch checks | Paystack sandbox account and test key | Dedicated virtual accounts depend on provider eligibility; refund submission requires a collection-bound approval policy | Verify each operation against the actual sandbox; certify refund policy before enabling submission |
| FP03 | Signed callback endpoints, timestamp/replay checks, durable scoped inbox, duplicate/payload checks, outbox enqueue and provider verification before settlement updates | Signature, replay, inbox and PostgreSQL persistence/isolation tests | Paystack signing secret; Resend signing secret; server-side tenant/workspace bindings | Actual provider callbacks and failure recovery have not been certified | Exercise duplicate, out-of-order, failed and reversed transfers against the sandbox |
| FP05 | Resend transport, escaped branded HTML, stable delivery keys, delivery event tracking and bounded durable retry scheduling; existing SMTP alternative preserved | Resend/Svix, notification retry, SMTP and worker tests | Resend API key, verified sender/domain, optional reply-to | Sender verification and real delivery evidence absent | Send and track actual test email; certify bounce, complaint, outage and retry handling |
| FP06 | Server-only configuration example, sandbox/live separation, dynamic readiness and scoped provider status | Configuration and non-custody tests | Deployment secrets, provider bindings and app URL | Status reports configuration and inbox counts, not provider approval or legal certification | Configure monitoring, alerting and credential rotation in the deployment |
| Browser lifecycle | Structured forms and persisted record views across agreements, planning, delivery, certification, settlement assurance and execution; financial actions require deliberate review | Route coverage, action serialization and desktop/mobile UI preview | Confirmed Supabase test identities and durable browser environment | Preview is not an authenticated buyer/seller certification | Run the full role-based journey against the selected test environment |
| FP07 | Unit/domain checks, local PostgreSQL coverage and UI preview executed; certification results are recorded in generated REOS reports | See validation boundary below and generated certification report | Actual sandbox credentials and mail domain | End-to-end provider certification remains open | Certify buyer/seller funding, approval, settlement, failure, reversal, duplicate callback and outage scenarios |
| FP08 | Explicit institutional custody, settlement, treasury disbursement, bond verification and authorized offset contracts | Interface/type checking and non-custody denial tests | Licensed banking/treasury partner, custody agreement and legal authority | No institutional adapter implementation or formal custody arrangement | Select and integrate an authorized institution; independently certify segregation and settlement |

## Validation boundary

Repository certification is recorded in `../governance/reos/generated/CERTIFICATION_REPORT.md`. It covers local lint, types, domain tests, architecture, dependency, security, execution-contract, governance and build gates. A green report does not imply a configured provider or production authorization.

The workflow preview uses an isolated development runtime. It checks that unsigned mutations are refused, structured fields render, financial review defaults to unchecked and mobile layouts fit. It does not simulate a successful Supabase login or a successful financial settlement.

Local PostgreSQL tests use a disposable loopback-only database with a non-superuser test role. Their results are separate from target Supabase access and the production browser gate. Do not infer target-project schema deployment from a local database result.

Final repository certification passed all 11 gates, including 1,229 tests across 137 files and the production build. Separate application/domain verification passed 1,067 tests; the final desktop/mobile workflow preview passed both scenarios. Focused repository/provider/closure checks also passed 171 tests, and payment/worker/readiness checks passed 75 tests.

PostgreSQL checks passed for the durable callback inbox, all 17 RLS certification tests, all 16 migration tests, the repaired notification retry deadline, and the repaired scorecard date-only round trip. Fresh schema ownership, retirement of old tables and shutdown readiness passed all three targeted rechecks with longer explicit time budgets. The broader initial PostgreSQL run encountered stale failures and test/teardown time limits on this host and was stopped after those cases were independently rechecked. It is not recorded as a complete pass. The disposable database and its temporary credentials were removed.

Signing callbacks reject both an unconfigured provider and an empty signing secret before any callback is recorded, including when the supplied HMAC matches. The application’s signing provider remains explicitly unconfigured.

GitHub repository secret inventory was empty during verification. The authenticated browser gate requires the three Supabase/Mailpit secrets declared in CI; the UI preview does not substitute for that gate.

Financial closure now derives amounts from confirmed entitlements and reconciled settled instructions, checks unresolved payments and persisted disputes, and rejects an account whose totals changed before closure. Browser-supplied totals and dispute-clearance flags do not authorize closure.

## Remaining release conditions

- Configure and access the exact selected Supabase project, apply reviewed migrations and certify its RLS, registration and confirmation flow. Password recovery, MFA and continuous provider-side revocation remain follow-up authentication work.
- Supply Paystack sandbox credentials, obtain approval of AssuraPay’s operating model and certify real provider responses and signed callbacks. Uncertain provider mutations require reconciliation; they are not blindly retried.
- Verify the Resend sender domain, configure signing secrets and certify delivery, delays, failures and bounded retries. Email never grants approval authority.
- Implement the collection-bound refund approval policy. The refund HTTP adapter exists, but the application refuses refund submission until that policy is certified.
- Select a licensed institutional banking/custody partner and implement its contracts. Paystack virtual accounts and merchant balances are not represented as legally segregated escrow. Sovereign and high-value settlement cannot be certified on merchant rails.
- Configure production monitoring, backup/restore and recovery drills, then complete the authenticated buyer/seller browser and provider certification. External signing and institutional custody remain explicitly unavailable rather than returning deterministic confirmations.
- Obtain explicit production authorization after provider approval, legal review, reconciliation and certification. `LIVE_PAYMENTS_ENABLED=false` remains mandatory; this implementation rejects live keys/mode even if someone changes that flag.

## Configuration and callback routing

Use `.env.example` as the canonical variable inventory. Store actual values in ignored local environment files or deployment secrets. Never commit a service-role key, API secret, password or database connection string. Sign-in uses a Supabase publishable key, never the service-role key.

Paystack callbacks are posted to `/api/providers/paystack/webhook`; Resend callbacks use `/api/providers/resend/webhook`. Each endpoint is bound to a tenant/workspace by server-side configuration. A request cannot choose its own workspace. A shared provider account spanning multiple workspaces requires a separately reviewed routing/account-binding design before rollout.

For Paystack, configure the timestamped signing secret in `PAYSTACK_WEBHOOK_SECRET`; a comma-separated rotation set is supported. Legacy signatures require the explicit sandbox-only compatibility flag and are disabled by default. For Resend, use its Svix signing secret in `RESEND_WEBHOOK_SECRET`.

Start the existing durable relay worker alongside the application so accepted callbacks and due notifications are processed. The inbox is durable before acknowledgement, and the queue retains the next notification deadline after successful drains.

## Repository reconciliation

The local implementation was preserved before incorporating five newer GitHub commits through `f3641cb`, including durable flow relay, application styling, persona provisioning and SMTP delivery. Canonical interfaces were extended rather than replacing those upstream changes. Generated REOS artifacts are regenerated from the resulting source.

No main-branch merge, production deployment, live-money activation, Supabase project mutation or provider-account provisioning is implied by this source integration.

Official integration references: [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords), [Paystack webhooks](https://paystack.com/docs/payments/webhooks/), [Paystack transfers](https://paystack.com/docs/transfers/single-transfers/), [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), [Resend webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests).
