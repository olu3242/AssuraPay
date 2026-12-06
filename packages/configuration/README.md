# Governed configuration foundation

`ConfigurationService` owns immutable, workspace-scoped configuration versions, validation, review, independent approval, effective dates, synthetic impact simulation and activation receipts. The web composition supplies canonical domain adapters for materialization. No arbitrary SQL schema mutation, provider secret storage, custody or financial execution is provided by configuration.

`configuredFlow` derives a version from the canonical FlowOS definition while preserving its event gates and dependencies. Protected financial decisions remain with the existing domain services. Agent configuration can tighten the shared gateway's server ceilings.

The package's tests run through the repository unit suite. Durable publication and forced-RLS proofs are in `apps/web/lib/unified-product.postgres.test.ts`. This is the bounded configuration foundation for catalog engine 10; the catalog's conditional maturity remains explicit.
