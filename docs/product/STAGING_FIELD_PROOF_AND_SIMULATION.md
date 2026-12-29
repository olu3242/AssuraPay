# AssuraPay protected staging — field proof and financial simulation

This increment extends the existing contract-scoped commercial journey. It does not replace engine authority or enable real funds.

## Workflow
- Assignment atomically creates the execution work item and its committed-event tracking instance. New execution certificates mark the exact approved and signed authoring document executed in the same transaction; historical records are not rewritten.
- A planner can define mandatory DELIVERY_PHOTO_GEO_V1 evidence with agreed coordinates, radius, and optional sandbox tracking instance.
- An assigned seller selects work, explicitly grants device location permission, takes/selects a JPEG or PNG (2 MB limit), and obtains a server-generated receipt. The server hashes the bytes, checks image structure, device-reported capture time, distance plus accuracy, and the scoped tracking fixture. Positive verification requires a different authorized reviewer. GPS is device-reported; image integrity is not forensic authenticity, malware scanning, hardware attestation, or independent geolocation verification.
- Evidence stays private; authorized reviewers load the receipt in the existing evidence review action. No public link, browser storage key, or upload fallback. Failed storage or proof checks do not authorize commercial settlement.
- Buyer/reviewer and seller receive scoped record-based guidance. AI ranking receives bounded enumerated signals only, never raw photos, GPS, hashes, or uncontrolled document text. The model cannot certify, approve or release.
- Financial QA still requires the existing eligibility, entitlement, approved invoice, funding, reservation, dual release authorization, payment instruction, reconciliation, and closure controls. The simulator returns synthetic acknowledgements only.

## Dedicated environment commissioning (not automated by this change)
Use only AssuraPay's protected Preview and Supabase project gpqetmxkwrgntbfoyabr. No schema migrations, backfills, default funding confirmations, or live provider credentials.

1. In the dedicated project, create **private** bucket `assurapay-field-proof-staging`, for JSON proof envelopes, 3 MB maximum. Use least-privilege server-only credential restricted to this bucket/operations; do not reuse another app's credentials. Keep RLS/authorization and the bucket private. Configure Preview branch-only `ASSURAPAY_FIELD_PROOF_BUCKET` and `ASSURAPAY_FIELD_PROOF_STORAGE_KEY` securely. Storage metadata is verified before every access. Retention, orphan envelope cleanup, and audit procedures must be commissioned before pilot.
2. For an isolated synthetic QA tenant/workspace only, set `PAYMENT_MODE=sandbox`, `LIVE_PAYMENTS_ENABLED=false`. Opt in to the synthetic carrier fixture with `ASSURAPAY_SANDBOX_TRACKING_TENANT`, `ASSURAPAY_SANDBOX_TRACKING_WORKSPACE`, `ASSURAPAY_SANDBOX_TRACKING_INSTANCE`. The fixture is not a carrier integration; absent config fails closed when tracking is required.
3. Opt in to financial simulation only with `ASSURAPAY_SIMULATED_SETTLEMENT_TENANT`, `ASSURAPAY_SIMULATED_SETTLEMENT_WORKSPACE`. Provider key `assurapay-qa-simulator`; synthetic `qa-funding-...` and `qa-recipient-...` references; NGN, maximum 1,000,000 minor units. No external network calls for simulator transactions. No actual custody, funding or payout. Other providers retain existing policy.
4. Live advisory remains disabled unless dedicated provider ownership and an enforceable external budget are verified and the Preview branch is explicitly configured with `ASSURAPAY_WORKSPACE_AI_APPROVAL=dedicated-budget-verified`, the reviewed model, and project-scoped OIDC. Per-request/token limits and process-local throttles are not an aggregate spend guarantee. Do not set approval merely to pass tests.
5. Run independent isolated buyer, seller, certifier, authorizer and payment operator accounts; test phone portrait/landscape, desktop, negative access, exact proof receipts, simulated funding/payment, reconciliation and audit cross-check. Local fixture and emulated browser testing are not hosted real-device certification.

Do not promote the Preview to production based on these code changes alone.
