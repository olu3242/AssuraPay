# CLAUDE.md — AssuraPay

Working agreement for Claude / Claude Code sessions on this repository.

## Start here — the execution operating system

This repository governs its own AI execution through **REOS**, the Repository
Execution Operating System. Do not start from a previous conversation; start from
repository evidence.

```bash
pnpm repo:next                       # what should I build, and why?
# ... implement exactly that capability ...
pnpm repo:certify                    # lint, types, tests, architecture, deps, security, build
pnpm repo:report --capability=<id>   # record what happened
```

Read `docs/governance/reos/AGENT_PROTOCOL.md` before implementing anything, and
`docs/governance/reos/EXECUTION_CONTRACT.md` before writing code. The authoritative
execution input is `docs/governance/reos/generated/execution-manifest.json`, and
`docs/governance/execution-ledger/INDEX.md` is the history of how the repository
got here.

Capability lifecycle is derived from evidence, never declared:
`missing → planned → implementing → implemented → validated → certified → released`.

Reconciliation findings are enforced by a staged policy in
`docs/governance/reos/governance-policy.json`, currently phase 2: pre-existing
violations are baselined and warn, new ones fail certification. Never baseline a
violation you introduced.

No implementation begins before discovery and dependency resolution.

## Product one-liner

AssuraPay is an Execution Assurance Platform that transforms contractual obligations into governed, evidence-backed execution workflows and orchestrates settlement through certified Financial Providers without ever taking custody of funds.

## Hard constraints — never violate

1. **No custody, ever.** No code path may hold, pool, or have signing authority
   over end-user funds. All money movement happens through the licensed
   certified Financial Provider's own APIs through a Provider Adapter;
   AssuraPay only sends release/hold instructions.
2. **Every release is certified-work-backed.** No unconditional "release now" path exists. Release requires a valid Completion Certificate, Payment Eligibility record, approved Financial Entitlement, funding confirmation, authority approval and no active hold.
3. **Full audit trail.** Every state transition (created, funded-external,
   condition-verified, release-instructed, settled, disputed) is
   append-only and timestamped. Never mutate history in place.
4. **Naira-first, multi-currency-ready.** Default currency ₦ (NGN); design
   money fields as integer minor units (kobo) from day one.

## Canonical aggregate chain

The system is not centered on one mutable god object. The canonical chain is `Contract → PerformanceBlueprint → Milestone → DefinitionOfDonePackage → ExecutionWorkspace → CompletionCertificate → PaymentEligibility → FinancialEntitlement → ReleaseRequest → PaymentInstruction → ReconciliationRecord`. `AssuranceCase` may be used only as a cross-engine read model.

## Domain engines

See `docs/ENGINE_CATALOG.md` for the authoritative 60-engine catalog and `docs/ARCHITECTURE.md` for the six-wave dependency model.

Present the application through six product groups — Trust & Identity, Intelligent Agreements, Execution & Performance, Financial Assurance, Governance & Accountability, and Agentic Intelligence — while retaining the four architectural pillars and engine catalog as the authoritative domain decomposition. Public marketing presents customer outcomes and keeps operational architecture inside the authenticated application. Use `docs/product/EXECUTION_ASSURANCE_MATURITY_MODEL.md` to distinguish the validated prototype, enterprise MVP, and target platform.

## Build conventions

- Next.js 15 (App Router), React 19 + TypeScript + Tailwind. Runtime versions and the lockfile are pinned to audited releases; request APIs and route/page parameters are asynchronous.
- Zod schemas mirror `docs/DATA_SCHEMA.md` exactly — schema doc is source of
  truth; regenerate types from it, don't let them drift.
- No ORM lock-in assumed yet; write data-access behind a repository interface
  so Postgres (via Supabase) can be swapped without touching engine logic.
- Prefer Claude's native capabilities and a small number of composable
  agents over heavy external orchestration platforms, consistent with prior
  Zenith AI builds.
- Every PR touching money-movement logic must include/update tests for the
  non-custody constraint (i.e., assert no code path calls a "hold funds"
  primitive that isn't the external Financial Provider's own escrow/hold API).

## Deliverable pattern

This repo follows the standard Zenith AI package pattern: landing page +
README + package.json + CLAUDE.md + PRD + BRD + architecture + diagram +
AI strategy + GTM + data schema, all production-grade, no stubs.

## Trust foundation boundaries

Keep Engines 01–05 in their bounded workspace packages. Authentication never implies authorization; workspace context requires active membership; authorization denies by default; verification results and published legal policy versions are immutable; sensitive values must be tokenized or masked. Do not extend `AssuraPayService` with new trust-engine logic.
