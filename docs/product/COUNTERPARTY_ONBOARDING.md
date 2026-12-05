# Counterparty Invitation & Onboarding

Implementation batch INV01–INV10, December 5, 2026. This is a transactional agreement workflow, independent of promotional referrals or marketing consent. Local implementation and database evidence do not establish hosted authentication, real message delivery or production readiness.

## Implementation

| Batch | Changes                                                                                                                                                                                                                                                    | Verification boundary                                                                                                                                                     |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV01 | Buyer or seller initiates an invitation against their own agreement, current document version and canonical Party. Email/E.164 contacts; up to 20 recipients per request, with individual results.                                                         | Domain and API tests cover roles, authorization, duplicates, bounded requests and non-enumeration.                                                                        |
| INV02 | HMAC-authenticated capability, cryptographic nonce, hashed token record, encrypted contact/message and exact-text materialization. Atomic single-use claim, generation rotation, expiry, revocation, reminders and audit/outbox events.                    | Memory and independent PostgreSQL pools test concurrent claims and replay refusal.                                                                                        |
| INV03 | Existing notification engine and Resend transport, dedicated review CTA, stable deduplication, retry horizon, suppression and provider-reference tracking. SMS transport contract is complete; provider adapter selection is deferred by the user.         | Recording transport tests prove submission evidence, failure and suppression. SENT means provider submission, not delivered mail. Real Resend/SMS delivery is unverified. |
| INV04 | Minimal public invitation page; contact-verified private review; fragment exchanged for a Secure HttpOnly cookie; canonical registration/sign-in with return to invitation. Buyer/seller visual cues and existing shell/iconography.                       | API tests cover cookie, origin, recipient and disclosure controls. Public browser checks are separate from the credential-backed journey.                                 |
| INV05 | Claim, clarification, amendment, decline and exact-version acceptance are separate records. Both parties explicitly accept the same immutable version; new versions require new decisions, even for identical text.                                        | Acceptance and signature-boundary refusal tests. No invitation action executes a contract or authorizes payment.                                                          |
| INV06 | Extend canonical invitations, Party, identity, agreement, persistence and notifications. Recipient capabilities authorize only the dedicated agreement DTO. No sender-workspace membership is created.                                                     | Forced-RLS tests under a non-superuser/non-bypass role deny cross-tenant and same-tenant cross-workspace reads. Actor-private inbox directory; immutable history.         |
| INV07 | Invitations in buyer/seller/enterprise navigation and agreement related lists; real delivery/acceptance indicators, resend/revoke/version replacement and status notifications.                                                                            | UI source, permission catalogue, route coverage and API tests.                                                                                                            |
| INV08 | Existing Atlas, Coordinator, Risk, Advisor, Validation and Analytics surface authorized record findings. Existing durable worker handles bounded reminders/expiration. Transactional attribution counts claims, without asserting new-account acquisition. | Assistance tests enforce actor/workspace scope, permissions and effective agent policies. Agents cannot accept or claim.                                                  |
| INV09 | Wrong identity, unverified contact, duplicate/tampered/expired/revoked links, concurrent claims, replacement, SMS challenge binding, immutable acceptance and signature prerequisites.                                                                     | Unit/API and disposable PostgreSQL certification. Full provider-backed browser certification remains open.                                                                |
| INV10 | Source certification, GitHub synchronization, exact-SHA CI and Vercel Preview checks.                                                                                                                                                                      | Record the final SHA and Preview in the execution ledger/release evidence. Hosted migrations and production promotion require a separate release.                         |

## Relationships and trust

The aggregate lives in the existing `invitations` collection with `purpose: COUNTERPARTY`. Administrative workspace invitations use `purpose: WORKSPACE`; their accept path cannot consume counterparty invitations. Claim creates a canonical NOT_STARTED Party and an agreement participant, never a workspace membership, grant, signature, financial instruction or execution certificate. Country is `ZZ` until collected and verified; the invitation does not infer a recipient jurisdiction.

Canonical identity provisioning is serialized across database connections and constrained by unique active email/provider-subject indexes. A verified Supabase subject retains its identity through a verified email change; an email collision or subject replacement is refused. The migration stops for duplicate existing identities and requires review, rather than merging or deleting records.

After claim, the immutable identity binding authorizes review even if that same identity later changes its verified email. Before claim, verified contact must match. Phone challenges are actor/generation bound, last ten minutes, allow five attempts and have a resend cooldown. OTP values are never returned by APIs. Only the authorized sender’s share action returns a recipient-bound link; notification/audit records contain no raw capability.

Acceptance stores identity, Party, role, contract, document ID, content hash and timestamp. Amendment/decline blocks the current version even after a prior acceptance. Digital execution checks the latest version, all invited participants, both sides' acceptances, verified Parties, representative authority and active Progressive Trust assessments. Existing downstream performance, entitlement, funding, hold and approval controls remain authoritative.

## Configuration and operations

Use the approved Supabase project `xzxiskrklmwwglobhgay`. Required server configuration: `COUNTERPARTY_INVITATION_SECRET` (stable, at least 32 random characters), `APP_BASE_URL` (authorized origin), and optional `INVITATION_EXPIRATION_HOURS` (1–168, default 168). Rotating the secret invalidates old capabilities and encrypted records; retain it through recovery and deployment rollback. Missing/invalid configuration fails closed.

Reuse `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, the identity assertion keyring, durable database configuration, `RESEND_API_KEY`, verified `EMAIL_FROM`, and optional `EMAIL_REPLY_TO`. Secrets belong in deployment stores. No SMS secret name is invented before adapter selection. Production payments remain disabled.

Migration: `20261205164033_counterparty_invitation_onboarding.sql`. It adds indexes, restrictive workspace/actor policies and append-only history protection to canonical governed records. It was tested in a disposable local database, not applied to the approved hosted project. Before a hosted release: review duplicate preflight, back up data, apply through the canonical migrator and rerun RLS/identity tests. Roll back application traffic to the prior build if needed; retain restrictive policies and immutable evidence. Do not delete invitation or acceptance history as a rollback technique.

Delivery recovery uses the existing notification queue and durable Flow relay. Initial invitation and OTP failure is explicit and retryable within configured bounds. Reminders are capped at two, at least a day apart; expiry does not create acceptance. Known complaint/bounce suppression takes precedence over resend. Delivery callbacks are the evidence for delivered/bounced status; queue/submission counts cannot substitute for callbacks.

## Acceptance tracker

These are evidence scopes, not a claim that all fourteen production criteria passed.

| Criterion                              | Current evidence / remaining certification                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Buyer invites an unregistered seller   | Implemented; domain/API coverage. Real new-account browser journey open.                                                |
| Seller invites a buyer                 | Locally verified initiation and attribution.                                                                            |
| Email and SMS delivered                | Queue/transport behavior verified. Resend credentials/sender and SMS adapter/delivery open.                             |
| Agreement context preserved            | Secure cookie exchange and canonical return path implemented; credential-backed browser round trip open.                |
| Register / existing sign-in            | Existing Supabase flow reused; identity race and verified-contact-change regressions pass. Hosted account journey open. |
| Verified contact before disclosure     | API/domain checks pass; phone adapter deferred.                                                                         |
| Review / negotiate / accept / decline  | Domain/API decisions and version binding covered. Full browser decision sequence open.                                  |
| Both parties accept same version       | Verified locally; same-text replacement cannot reuse old acceptance.                                                    |
| Duplicate / expired / revoked / replay | Verified locally, including simultaneous independent database claims.                                                   |
| Cross-workspace isolation              | Verified in forced-RLS database tests; no automatic membership.                                                         |
| Accurate sender notifications          | Durable records/deduplication/submission semantics tested. Actual email receipt open.                                   |
| Private conversion measurement         | Verified transactional attribution and private aggregate findings; no inferred new accounts/marketing consent.          |
| Activation only after prerequisites    | Local positive and negative prerequisite checks pass; positive hosted activation journey open.                          |
| Complete browser/database journey      | Database tests pass; authenticated provider-backed browser journey blocked by hosted access/configuration.              |

Primary tests: `counterparty-invitations.test.ts` in agreement creation and web lib; `counterparty-invitations.postgres.test.ts`; notification `invitation-delivery.test.ts`; identity `credential-login.test.ts`; organization `counterparty-boundary.test.ts`; permission `invitation-permissions.test.ts`; web `invitation-client.test.ts` and `invitation-assistance.test.ts`.

GO applies only to certified source and the explicitly observed Preview routes. NO-GO for real SMS delivery, authenticated hosted journey, hosted migration and production financial use until the named dependencies are supplied and those gates pass.
