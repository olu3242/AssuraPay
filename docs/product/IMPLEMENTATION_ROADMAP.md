# Implementation Roadmap

The roadmap advances AssuraPay through the maturity gates defined in `EXECUTION_ASSURANCE_MATURITY_MODEL.md`.

## Delivery verification — December 5, 2026

| Phase | Verified state | Remaining release dependency |
| --- | --- | --- |
| SB01–SB08 | Supabase `gpqetmxkwrgntbfoyabr` has 58 canonical migrations; baseline Preview uses `b4210a39b9e9f5b09ce690260594ff21d73a8cde` | The additive financial migration needs separate reviewed authorization |
| AC01–AC08 | Real isolated Supabase Auth, confirmation SMTP, login and recovery have positive local evidence | Target-project test account/inbox and hosted recovery-template convergence |
| FE01–FE10 | Financial gateway, claim caps, retry contracts, ten-agent checks and persona reporting are under final regression | Provider credentials, hosted migration, actual sandbox scenarios and exact-SHA Preview certification |
| OP01–OP10 | Pending | Operational resilience, security and recovery evidence |
| PC01–PC10 | Pending | Hosted financial UAT and institutional arrangements |
| PR01–PR10 | Production unauthorized; live payments disabled | Explicit production approval and all preceding gates |

See [financial certification](../operations/FINANCIAL_CERTIFICATION.md) for control evidence and boundaries. Source implementation is separate from provider approval, custody arrangements and hosted lifecycle certification.

## Gap implementation — December 4, 2026

The historical stage labels below are planning milestones. Current source includes durable PostgreSQL repositories, Supabase credential authentication, protected lifecycle forms, Paystack sandbox adapters, Resend delivery and durable callback processing.

See [HARMONIZATION_REPORT.md](HARMONIZATION_REPORT.md) for the FP01–FP08 implementation, validation boundaries, required credentials and remaining release conditions. Source implementation is distinct from live provider and production certification.

The approved Supabase target is `https://gpqetmxkwrgntbfoyabr.supabase.co`; connected accounts currently lack access. Paystack and Resend remain unconfigured without their secrets and verified accounts. The collection-bound refund policy is now implemented with independent approval and durable single-use consumption. Institutional custody, sovereign settlement, full authenticated buyer/seller browser certification and production recovery drills remain open. Live payments are disabled.

The main browser gate uses a dedicated Supabase test project with SMTP routed to Mailpit. It reads the actual confirmation email and follows the provider verification link. Local UI preview and disposable PostgreSQL testing do not substitute for that gate.

## Unified product and conversion phase

See [UNIFIED_PRODUCT_IMPLEMENTATION.md](UNIFIED_PRODUCT_IMPLEMENTATION.md) for B01–B10, CF01–CF10 and CV01–CV10, the six product groups, eight persona themes, versioned configuration, private scenario illustrations and conversion funnel. The public landing is for acquisition; internal architecture and operating workspaces require sign-in. Reviewed configuration remains bounded by canonical domain controls.

## Release and iconography — December 5, 2026

See [RELEASE_ICONOGRAPHY_CERTIFICATION.md](RELEASE_ICONOGRAPHY_CERTIFICATION.md) for RC01–RC08, IC01–IC10, the exact CI failure and Vercel naming mismatch. Public Preview readiness does not establish hosted identity or provider certification.

## Counterparty invitation — December 5, 2026

Counterparty Invitation & Onboarding is implemented in source using canonical identity, agreement, Party, notification and governed-record services. See [COUNTERPARTY_ONBOARDING.md](COUNTERPARTY_ONBOARDING.md) for INV01–INV10 and the fourteen-criterion evidence tracker. The SMS provider interface is implemented; adapter selection is deferred by user decision. Hosted Supabase/Mailpit journeys, actual Resend/SMS delivery and hosted migration remain release gates.

## Stage 1 — Execution Assurance Prototype

**Status: Functionally proven; hardening continues.**

- Monorepo and application shell established.
- Execution-assurance domain loop implemented and tested.
- Deterministic settlement-preparation foundation implemented.
- Intelligence, KPI, dashboard, projection, and governed AI foundations implemented.
- Demonstration UI and bounded APIs available.

## Stage 2 — Enterprise Execution Platform MVP

**Status: Next delivery milestone.**

1. Implement authentication, tenant context, RBAC, ABAC, delegation, and segregation of duties.
2. Replace file-backed persistence with PostgreSQL/Supabase repositories and migrations.
3. Add transactional outbox, immutable assurance ledger, idempotent consumers, replay, and dead-letter handling.
4. Implement the Financial Provider Registry, Provider Certification, and Tenant Provider Configuration.
5. Build certified Provider Adapters and the policy-driven Provider Routing Engine.
6. Add authenticated provider callbacks, settlement-state handling, reconciliation, returns, and reversals.
7. Expand the UI and APIs into complete role-aware enterprise workflows.
8. Add observability, security hardening, backup and recovery, deployment automation, and production certification.

## Stage 3 — Enterprise Financial Execution Platform

**Status: Target state.**

1. Complete the four platform pillars: Execution Assurance, Settlement Assurance, Intelligence, and Trust.
2. Deliver the full agreement-to-reconciliation lifecycle across the 60 bounded engines.
3. Support multi-provider, multi-jurisdiction, multi-currency routing and resilient settlement operations.
4. Deliver portfolio intelligence, forecasting, counterparty performance, governed AI recommendations, and enterprise reporting.
5. Certify the platform for regulated enterprise, marketplace, cross-border, and later public-sector use cases.
