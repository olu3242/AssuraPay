# Canonical Data Architecture — AssuraPay

Postgres is the target store. Monetary values use integer minor units and ISO 4217 currencies. Timestamps use UTC. Every tenant-owned table includes `tenant_id`, `workspace_id`, audit timestamps, actor references and an optimistic record version where mutation is allowed.

## 1. Workspace and governance core

- `users`
- `workspaces` (`personal`, `organization`)
- `workspace_memberships`
- `organizations`
- `organization_units`
- `parties`
- `party_verifications`
- `roles`
- `permission_sets`
- `object_permissions`
- `record_access_rules`
- `field_permissions`
- `delegations`
- `authority_rules`

## 2. Configuration and metadata core

- `configuration_profiles`
- `configuration_settings`
- `configuration_assignments`
- `effective_configuration_snapshots`
- `object_definitions`
- `field_definitions`
- `custom_object_definitions`
- `custom_field_definitions`
- `layout_definitions`
- `workflow_definitions`
- `workflow_states`
- `workflow_transitions`
- `rule_definitions`
- `configuration_change_requests`

## 3. Agreement intelligence core

- `contracts`
- `contract_versions`
- `contract_documents`
- `clauses`
- `clause_versions`
- `contract_clause_instances`
- `negotiation_sessions`
- `redlines`
- `approval_requests`
- `approval_decisions`
- `signature_packets`
- `signature_events`
- `contract_risk_assessments`
- `agreement_extractions`

## 4. Performance Blueprint core

- `performance_blueprints`
- `blueprint_versions`
- `scope_items`
- `milestones`
- `deliverables`
- `definition_of_done_packages`
- `acceptance_criteria`
- `evidence_requirements`
- `quality_gates`
- `compliance_gates`
- `risk_gates`
- `dependencies`
- `success_metrics`
- `payment_triggers`
- `performance_baselines`

## 5. Execution assurance core

- `execution_workspaces`
- `work_items`
- `progress_records`
- `evidence_items`
- `evidence_packages`
- `validation_plans`
- `validation_tests`
- `quality_plans`
- `quality_reviews`
- `defects`
- `inspections`
- `inspection_findings`
- `execution_issues`
- `corrective_actions`
- `change_requests`
- `change_impact_assessments`
- `acceptance_requests`
- `acceptance_decisions`
- `completion_eligibility_assessments`
- `completion_certificates`

## 6. Settlement assurance core

- `payment_eligibility_records`
- `financial_entitlements`
- `entitlement_lines`
- `invoices`
- `invoice_lines`
- `funding_commitments`
- `escrow_account_references`
- `fund_reservations`
- `settlement_holds`
- `retention_records`
- `release_requests`
- `release_condition_results`
- `financial_approval_decisions`
- `payment_rails`
- `payment_instructions`
- `payment_transactions`
- `settlement_ledger_entries`
- `reconciliation_records`
- `settlement_disputes`
- `dispute_positions`
- `dispute_decisions`
- `appeals`
- `final_settlement_assessments`
- `final_settlement_statements`
- `financial_closure_certificates`

## 7. Intelligence and AI core

- `kpi_definitions`
- `kpi_results`
- `assurance_scores`
- `forecasts`
- `alerts`
- `ai_prompts`
- `ai_models`
- `ai_policies`
- `ai_recommendations`
- `ai_evaluations`
- `ai_feedback`

## 8. Reliability and audit core

- `audit_events` — append-only and hash-linked where required
- `domain_outbox`
- `consumer_inbox`
- `dead_letter_events`
- `notification_deliveries`
- `webhook_deliveries`
- `integration_connections`
- `provider_callbacks`

No update or delete privilege is granted to normal application roles on append-only audit and ledger tables. Corrections use compensating entries.

## 9. Key aggregate relationships

```text
workspace
  └── contract
       └── contract_version
            └── performance_blueprint
                 └── milestone
                      ├── definition_of_done_package
                      ├── execution_workspace
                      │    ├── work_items
                      │    ├── progress_records
                      │    ├── evidence_package
                      │    ├── validation_tests
                      │    ├── issues/corrective_actions
                      │    └── acceptance_decision
                      └── completion_certificate
                           └── payment_eligibility
                                └── financial_entitlement
                                     ├── invoice
                                     ├── fund_reservation
                                     └── release_request
                                          └── payment_instruction
                                               └── payment_transaction
                                                    └── reconciliation_record
```

## 10. Legacy migration

The former `assurance_requests` table must not remain the universal write model. Migrate it into one of two forms:

1. A compatibility/read projection named `assurance_cases`; or
2. A legacy import table mapped to contract, milestone, condition, release and payment aggregates.

Do not allow new engine logic to mutate all lifecycle state through one status column.

## 11. Governed product documents

Migration `20261204214521_governed_product_configuration.sql` extends the existing forced-RLS `trust_records` boundary. These collections use the canonical `PostgresTrustStore`; no parallel database or browser storage is authoritative.

| Collection                               | Contract and constraints                                                                                                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `configurationVersions`                  | Immutable UUID, tenant/workspace, kind, name, validated payload, content hash, creator, effective dates and optional same-workspace base version. Types and validation: `packages/configuration/src/index.ts`.                                                                          |
| `configurationTransitions`               | Append-only version/from/to/actor/sequence evidence. Unique transition ID per version/from state arbitrates concurrent transitions. Creator cannot independently approve.                                                                                                               |
| `configurationApplications`              | Append-only activation receipt keyed by version ID. Scheduled agreement configuration is materialized once by the existing durable worker when effective; the receipt and canonical template publication commit together.                                                               |
| `configurationAlerts`                    | Workspace deadline finding with flow/step references, escalation role and status. A finding conveys no authority.                                                                                                                                                                       |
| `refundRequests`                         | Original collection reference, safe integer amount in kobo, NGN currency, reason, requester and monotonic REQUESTED → APPROVED → SUBMITTING → SUBMITTED state. Bound monetary facts are immutable. SUBMITTED means a provider accepted an instruction, not confirmed refund settlement. |
| `refundApprovals` / `refundConsumptions` | Immutable independent approver and distributed single-use consumption, each keyed by refund request ID. Consumption commits before network submission; an uncertain result is investigated rather than automatically resent.                                                            |
| `marketingLeads`                         | Server-bound tenant/workspace, validated contact information, qualification intent/segment, consent timestamp and pending/queued notification state. Not a payment account.                                                                                                             |
| `marketingFormUses`                      | Append-only single use of a signed expiring form token. The per-email/day lead ID uses a server HMAC rather than a plaintext email key.                                                                                                                                                 |
| `conversionEvents`                       | Append-only consented event, constrained public path, optional customer segment and timestamp. No contact information, IP address, agreement contents or monetary values. Server-completed funnel events cannot be submitted by public clients.                                         |

Configuration and marketing payloads never store provider credentials. Workspace branding cannot change grants, required performance gates, non-custody or live-payment denial. Financial authorizations retain the approval requirement effective when they were requested.

## 12. Counterparty invitation and agreement participation

Migration `20261205164033_counterparty_invitation_onboarding.sql` extends canonical `trust_records`. Types and invariants are defined in `packages/agreement-creation/src/counterparty-invitations.ts` and `invitation-token.ts`.

| Collection                    | Fields and constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invitations`                 | Existing aggregate distinguished by `purpose: COUNTERPARTY` or administrative `WORKSPACE`. Counterparty record binds tenant/workspace, contract, exact document ID/hash, initiator identity/Party/role, opposite proposed role, channel, masked recipient, HMAC recipient fingerprint, encrypted contact/message, generation, nonce, token hash, deadline and state. One PENDING/ACCEPTED invitation per agreement/contact. Workspace acceptance excludes COUNTERPARTY. |
| `invitationTokens`            | Immutable invitation/generation/token hash/deadline history; raw token is never stored here.                                                                                                                                                                                                                                                                                                                                                                            |
| `invitationClaims`            | Immutable deterministic claim key for invitation/generation; verified identity and claim timestamp arbitrate single consumption atomically.                                                                                                                                                                                                                                                                                                                             |
| `invitationDocuments`         | Immutable contract/document ID/hash and encrypted exact text. Decryption must reproduce canonical DocumentVersion.contentHash.                                                                                                                                                                                                                                                                                                                                          |
| `invitationContactChallenges` | Actor/invitation/generation, hashed and encrypted OTP, ten-minute expiry, bounded attempts, optional verified timestamp. No plaintext OTP in notification/audit bodies.                                                                                                                                                                                                                                                                                                 |
| `agreementParticipants`       | Immutable invitation/contract/identity/canonical Party/role binding. Creates no membership or grants. Replaced invitations reuse the same contract participant Party.                                                                                                                                                                                                                                                                                                   |
| `agreementAcceptances`        | Immutable contract/document ID/hash/identity/Party/role/acceptedAt. Deterministic identity/version key. Invitation claim and signature are separate.                                                                                                                                                                                                                                                                                                                    |
| `invitationResponses`         | Immutable exact-version clarification/amendment/decline evidence. Amendment/decline blocks signing that version, including after prior acceptance. Negotiation comments reuse canonical contractComments.                                                                                                                                                                                                                                                               |
| `invitationReminders`         | Immutable idempotent reminder receipt; at most two per invitation with a daily minimum interval.                                                                                                                                                                                                                                                                                                                                                                        |
| `invitationIdentityLinks`     | Actor-private, untenanted directory of claimed invitation IDs and encrypted capabilities; principal must equal authenticated actor, including under restrictive RLS. No contact or terms in directory.                                                                                                                                                                                                                                                                  |
| `referralAttributions`        | Immutable transactional invitation/claim/identity attribution with marketingConsent=false. Does not establish a new provider account or promotional permission.                                                                                                                                                                                                                                                                                                         |

All counterparty records except the actor-private directory require exact tenant **and** workspace RLS context. Capability authentication precedes scope selection; recipient APIs disclose a dedicated agreement DTO after verified-contact/claimed-identity checks. They do not grant generic sender workspace access. Canonical Party verification starts NOT_STARTED with country `ZZ` (unknown). Digital execution checks latest-version bilateral acceptance, Party/representative verification and Progressive Trust before issuing signatures/certificates.

Identity uniqueness indexes prevent duplicate active normalized email and duplicate Supabase subject hashes in the canonical tenant-neutral plane; both tenant and workspace columns are explicitly NULL in their predicates. Migration preflight refuses existing duplicates for human review. Verified provider-subject matching preserves the canonical identity and agreement relationships after verified email changes. No raw provider subject, password or session token is stored.

## 13. Financial claim caps and credential recovery

Migration `20261206013816_financial_release_entitlement_caps.sql` adds invoker triggers on canonical financial tables, with forced RLS preserved. Live releases aggregate across reservations within both entitlement net payable and milestone budget. Active payment instructions aggregate within their release. Cancellation cannot free an instructed claim, and parent limits cannot be reduced below claims. The upgrade inspects existing history with transaction-only operator SELECT policies and refuses inconsistent history without rewriting it. The policies are removed before commit. See [the reviewed migration plan](operations/financial-migration-plan.json).

The canonical `payment_instructions` table adds `provider_reference_scheme`, exposed as optional `providerReferenceScheme` in the domain contract. New instructions use `workspace-v1`, deriving a merchant-provider reference from workspace and idempotency key; historical instructions without the field retain `legacy-v0` on every retry. The field is server-selected, schema-validated and retained in the canonical relational repository; no second payment store is introduced. An uncertain transfer is resolved through provider verification of reference, amount, currency and recipient before recording acceptance.

Identity JSON adds credential epoch, pending reset operation, credential-change timestamp and bounded one-time recovery proof digests/expiries. Recovery revokes application sessions before the upstream password change and again on completion; an interrupted reset remains fail closed. Verified provider binding preserves identity and grants no additional membership. Raw recovery proofs, provider tokens and passwords are never persisted.

## 14. Platform administration and company setup

The existing canonical identity JSON may contain the server-controlled optional `platformAdministration` extension: `id`, `role: PLATFORM_ADMIN`, `status: ACTIVE | REVOKED`, `grantedAt`, `grantedBy`, `authorizationReference`, optional `expiresAt`, `revokedAt` and `revokedBy`. Permissions owns its validation and operator provisioning. It is not accepted by registration or a public grant endpoint. Platform authorization freshly joins the identity, verified Supabase authentication method and active unexpired application session. Assignment changes reuse the existing identity transaction lock and append-only audit; they create no tenant membership, workspace grant, financial authority or database role. No new table or migration is needed.

Organization configuration retains `businessName`, `industry`, `departments` and `defaultCurrency: NGN`. Optional fields are `legalName`, `registrationNumber`, `email`, `phone`, safe HTTPS `website`, `address` (line1 and optional line2/city/state/postalCode), ISO country, IANA `timeZone`, supported BCP47 `locale` and `fiscalYearStartMonth` (1–12). Existing versioned configuration storage and independent approval govern these values; blank optional form fields are omitted. They do not rename canonical identity or financial records.

Setup DTOs project current workspace identifiers/names, canonical effective keys, scoped membership/role summaries and bounded setup audit metadata. Platform credential DTOs are a fixed allowlist of environment-reference names, purposes, classifications and status only. Credential values and complete environment objects are never serialized or stored as organization configuration.
