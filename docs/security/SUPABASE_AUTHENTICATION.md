# Supabase authentication integration

AssuraPay now requires a Supabase-verified password and confirmed email before issuing a local session. The email-only login path is removed. The server uses the documented Auth HTTP endpoints; no SDK or privileged API key is required.

## Deployment

Set server-only SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (sb_publishable_...). HTTPS is required. Configure email/password sign-in, email confirmation, SMTP, Site URL and redirect allowlists in the intended Supabase project. Password registration requires at least 12 characters; configure the provider password policy to match. The approved target is https://gpqetmxkwrgntbfoyabr.supabase.co. Set SUPABASE_PROJECT_REF=gpqetmxkwrgntbfoyabr to bind Auth and database aliases to this project. CLI access is verified; the connected MCP accounts still lack permission. The public key has been verified against Auth settings, and confirmation remains required. See [the provisioning review](../operations/SUPABASE_REMEDIATION.md) for the current baseline and approval boundary.

Registration delegates to Supabase and returns a generic confirmation message without provider tokens. After email confirmation, sign in using email and password. The first successful sign-in provisions the local identity or activates its pending record. Existing local accounts must establish matching, confirmed credentials with the configured provider. Suspended, locked and disabled local identities remain denied.

Identity binding uses a digest of the provider subject. A later subject substitution is refused. User metadata supplies no permissions, tenant, membership or assurance elevation. Authentication remains separate from authorization. Session assurance starts at IAL1_BASIC and expiry is capped by the provider response and eight hours. Historical deterministic sessions no longer resolve; existing users must sign in again.

Passwords, provider access tokens and refresh tokens are neither persisted nor returned. Provider failures and rate limits fail closed with stable, sanitized codes. AssuraPay maintains its own sessions and revocation. Provider-side revocation is not synchronized during an already-issued local session; the local session remains usable until its expiry or local revocation. Password recovery, MFA and continuous provider revocation are follow-up work.

## Validation boundary

Contract tests exercise the real HTTP adapter with controlled responses and the identity service against in-memory persistence. They cover absent credentials, confirmed-email enforcement, provider denial/outage/rate limits, binding, expiry, secret exclusion and legacy-session rejection. These tests do not establish a live Supabase or browser certification. Live verification requires the selected project, a test mailbox and the existing PostgreSQL browser harness.

References: https://supabase.com/docs/guides/auth/passwords and https://supabase.com/docs/reference/javascript/auth-signinwithpassword.

Browser gate configuration: ASSURAPAY_TEST_DATABASE_URL, ASSURAPAY_E2E_SUPABASE_URL, ASSURAPAY_E2E_SUPABASE_PUBLISHABLE_KEY and ASSURAPAY_E2E_MAILPIT_URL. Use a dedicated test project whose confirmation SMTP routes to Mailpit. The tests register unique users, read each actual confirmation email through the Mailpit API and follow only a verification URL on the configured Supabase origin.

December 4 validation: local adapter, identity and route checks cover credential enforcement. Disposable local PostgreSQL testing is separate from the target project. See ../product/HARMONIZATION_REPORT.md and the generated REOS certification report for current evidence. Actual target-project login and authenticated browser certification require its publishable key, database access and test mailbox configuration.
