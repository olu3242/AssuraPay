# Governed workspace advisory — protected Preview

The buyer and seller workspaces present different role-lens copy and a shared,
collapsible assistance card. Role switching grants no additional authority.

## Inference and data boundary

- Existing GET /api/v1/contextual-assistance returns deterministic, permission-scoped findings.
- POST /api/v1/contextual-assistance/rank requires an active verified workspace,
  agreement read permission, and a single-use identity assertion. The body
  cannot specify the actor, workspace, candidates, provider, or prompt.
- The optional user-initiated model operation ranks at most twelve enumerated
  category/status signals. No record ID, title, customer identity, location,
  contract, document, image, payment detail, or free-form input reaches the
  provider. The response is an array of at most three unique valid indices.
  Only original authorized findings and their existing links are returned.
- No model-generated instruction, eligibility decision, certification, approval,
  transfer, or other protected mutation is accepted. When inference is disabled,
  fails, or returns an invalid result, display clearly labeled record guidance.
- Preview only: configure ASSURAPAY_WORKSPACE_AI_MODEL to the reviewed
  openai/gpt-4.1-mini model on the AssuraPay staging branch. The deployment uses
  its own Vercel OIDC token; no static provider key is exposed or shared.
  Production and local runs default to record rules.
- Eight-second timeout, 96 output tokens, twelve candidates, zero automatic
  retries, two requests/minute/workspace and ten requests/minute/process.
  Existing workspace advisor policy may further reduce or disable access.
  Provider cost is estimated upward in USD cents for this advisory-only gateway;
  it is not a financial entitlement or a customer charge. Per-process throttles
  are not a distributed quota. Confirm a project-scoped AI Gateway budget before
  broader pilot enablement. The model provider is restricted to this contract,
  not enabled for Atlas or arbitrary contract-document analysis.
- Assertion consumption uses the existing identity audit machinery. Operational
  telemetry reports only sanitized correlation, model, latency, token counts
  and outcome; no prompt, record data, provider credential or model response.

## Acceptance

The focused tests exercise authorization, cross-workspace isolation, invalid
model outputs, provider input minimization, rate policy, no-inference fallback,
and non-custodial boundaries. Browser coverage includes guided buyer and seller
registration, desktop, portrait and landscape, and a synthetic authorized draft
exercising the provider-disabled path in isolated Supabase Auth CI. Actual
mobile staging, hosted OIDC inference and provider budget remain separate
certification evidence. No migrations or payment-provider changes are required.
