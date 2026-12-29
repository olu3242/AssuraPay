import { AiGatewayEngine, type ModelProvider } from '@assurapay/agent-runtime';
import type { RequestContext } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';
import type {
  AdvisorySignal,
  ContextualFinding,
} from './contextual-assistance';
import { workspaceAgentPolicy } from './agent-configuration';
import { operationalCorrelation } from './operational-telemetry';

export const WORKSPACE_ADVISORY_CONTRACT = 'workspace-finding-priority/1';
const MAX_CANDIDATES = 12;
const MODEL = 'openai/gpt-4.1-mini';
const AGENTS = new Set([
  'atlas',
  'blueprint',
  'dod',
  'evidence',
  'validation',
  'risk',
  'settlement',
  'analytics',
  'advisor',
  'coordinator',
]);
const SIGNALS: ReadonlySet<AdvisorySignal> = new Set([
  'invitation-pending',
  'invitation-expired',
  'invitation-delivery-failed',
  'invitation-review',
  'deadline-overdue',
  'reconciliation-unmatched',
  'record-failed',
  'record-reversed',
  'record-requested',
  'record-pending',
  'record-submitted',
  'record-draft',
  'field-proof-review',
  'field-proof-recapture',
]);

export type AdvisoryResult = {
  source: 'live-model' | 'record-rules';
  status: 'ranked' | 'no-findings' | 'not-configured' | 'unavailable';
  findings: ContextualFinding[];
  model?: string;
};

type Candidate = { index: number; category: string; signal: AdvisorySignal };

/** Only enumerated categories and transient indices cross the provider boundary.
 * Private document text, photos, IDs, addresses, amounts, titles and free-form input never leave AssuraPay.
 */
export function advisoryCandidates(findings: readonly ContextualFinding[]) {
  const scoped = findings
    .filter((f) => AGENTS.has(f.agentId) && SIGNALS.has(f.signal))
    .slice(0, MAX_CANDIDATES);
  return {
    scoped,
    candidates: scoped.map((f, index): Candidate => ({
      index,
      category: f.agentId,
      signal: f.signal,
    })),
  };
}

export function validatedOrder(output: unknown, count: number): number[] {
  if (!output || typeof output !== 'object' || Array.isArray(output))
    throw new Error('AI_ADVISORY_INVALID_OUTPUT');
  const value = output as { order?: unknown };
  if (
    Object.keys(value).length !== 1 ||
    !Array.isArray(value.order) ||
    value.order.length !== Math.min(count, 3) ||
    !value.order.every((x) => Number.isInteger(x) && x >= 0 && x < count) ||
    new Set(value.order).size !== value.order.length
  )
    throw new Error('AI_ADVISORY_INVALID_OUTPUT');
  return value.order as number[];
}

/** Explicitly staging-only and OIDC-only. Never borrows another application's API key. */
export function configuredAdvisoryModel(
  env: Record<string, string | undefined>,
): string | null {
  return env.VERCEL_ENV === 'preview' &&
    env.ASSURAPAY_WORKSPACE_AI_APPROVAL === 'dedicated-budget-verified' &&
    env.ASSURAPAY_WORKSPACE_AI_MODEL === MODEL &&
    Boolean(env.VERCEL_OIDC_TOKEN)
    ? MODEL
    : null;
}

/** Narrow provider adapter: only the advisory contract, no tools or arbitrary instructions.
 * Bounded prompt, completion limit, single request, abort, no redirect, no retries.
 */
export function advisoryProvider(
  token: () => string,
  transport: typeof fetch = fetch,
): ModelProvider {
  return {
    id: 'vercel-ai-gateway-workspace-advisory',
    async invoke(input) {
      if (
        input.model !== MODEL ||
        input.outputContract !== WORKSPACE_ADVISORY_CONTRACT ||
        input.prompt.length > 3000
      ) {
        throw new Error('AI_ADVISORY_REQUEST_REFUSED');
      }
      // Revalidate the serialized boundary at the provider itself, so no future caller
      // can accidentally pass a free-form prompt or record metadata.
      const parsed = JSON.parse(input.prompt) as { candidates?: unknown };
      if (
        !parsed ||
        Object.keys(parsed).length !== 1 ||
        !Array.isArray(parsed.candidates) ||
        parsed.candidates.length < 1 ||
        parsed.candidates.length > MAX_CANDIDATES ||
        !parsed.candidates.every(
          (c, i) =>
            c &&
            typeof c === 'object' &&
            Object.keys(c).length === 3 &&
            c.index === i &&
            AGENTS.has(c.category) &&
            SIGNALS.has(c.signal),
        )
      ) {
        throw new Error('AI_ADVISORY_REQUEST_REFUSED');
      }
      const response = await transport(
        'https://ai-gateway.vercel.sh/v1/chat/completions',
        {
          method: 'POST',
          redirect: 'error',
          cache: 'no-store',
          headers: {
            authorization: `Bearer ${token()}`,
            'content-type': 'application/json',
          },
          signal: AbortSignal.timeout(input.timeoutMs),
          body: JSON.stringify({
            model: input.model,
            messages: [
              {
                role: 'system',
                content:
                  'Prioritize existing commercial workflow review findings by urgency. Never decide eligibility, approval, certification or payment. Return only JSON {"order":[indices]} with exactly min(3, candidate count) distinct valid indices. Do not invent a finding.',
              },
              { role: 'user', content: input.prompt },
            ],
            response_format: { type: 'json_object' },
            max_tokens: 96,
            temperature: 0,
          }),
        },
      );
      if (!response.ok) throw new Error('AI_ADVISORY_PROVIDER_UNAVAILABLE');
      const body = (await response.json()) as {
        model?: string;
        choices?: Array<{
          finish_reason?: string;
          message?: { content?: string };
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = body.choices?.[0];
      const inputTokens = body.usage?.prompt_tokens;
      const outputTokens = body.usage?.completion_tokens;
      if (
        choice?.finish_reason !== 'stop' ||
        typeof choice.message?.content !== 'string' ||
        !Number.isSafeInteger(inputTokens) ||
        !Number.isSafeInteger(outputTokens) ||
        inputTokens! < 0 ||
        inputTokens! > 3000 ||
        outputTokens! < 0 ||
        outputTokens! > 96
      ) {
        throw new Error('AI_ADVISORY_INVALID_RESPONSE');
      }
      // Gateway rates checked against the live catalog. Accounting here is a conservative
      // upward-rounded USD-cent estimate, not a settlement amount or customer charge.
      const costMinor = Math.ceil(
        (inputTokens! * 0.0000004 + outputTokens! * 0.0000016) * 100,
      );
      return {
        output: JSON.parse(choice.message.content) as unknown,
        inputTokens: inputTokens!,
        outputTokens: outputTokens!,
        costMinor,
      };
    },
  };
}

let gateway: AiGatewayEngine | undefined;
const globalWindow: number[] = [];

/** A dedicated advisory-only policy does not expand the capabilities of Atlas or other agents.
 * This in-process throttle is defense in depth, not a distributed spend cap.
 */
function getGateway(): AiGatewayEngine {
  gateway ??= new AiGatewayEngine(
    [advisoryProvider(() => process.env.VERCEL_OIDC_TOKEN ?? '')],
    {
      allowedModels: [MODEL],
      maxRequestsPerMinute: 2,
      maxCostMinorPerInvocation: 1,
      retries: 0,
    },
    workspaceAgentPolicy,
  );
  return gateway;
}

type RankInvocation = (
  context: RequestContext,
  prompt: string,
) => Promise<{
  output: unknown;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}>;

/** No domain write path, no model-generated actions; returned links and text originate from authorized records only. */
export async function prioritizeWorkspaceFindings(
  context: RequestContext,
  findings: readonly ContextualFinding[],
  options: { model: string | null; invoke?: RankInvocation } = {
    model: configuredAdvisoryModel(process.env),
  },
): Promise<AdvisoryResult> {
  requireActiveWorkspace(context);
  const fallback = findings.slice(0, 3);
  const { scoped, candidates } = advisoryCandidates(findings);
  if (!scoped.length)
    return {
      source: 'record-rules',
      status: 'no-findings',
      findings: fallback,
    };
  if (options.model !== MODEL)
    return {
      source: 'record-rules',
      status: 'not-configured',
      findings: fallback,
    };
  const correlationId = operationalCorrelation(context.correlationId);
  try {
    const invoke =
      options.invoke ??
      (async (ctx, prompt) => {
        const token = process.env.VERCEL_OIDC_TOKEN;
        if (!token) throw new Error('AI_ADVISORY_NOT_CONFIGURED');
        // Zero or sub-cent workspace allowance must refuse before any billable dispatch.
        const policy = await workspaceAgentPolicy(ctx, 'advisor');
        if (
          policy.enabled === false ||
          (policy.maxCostMinorPerInvocation !== undefined &&
            (!Number.isSafeInteger(policy.maxCostMinorPerInvocation) ||
              policy.maxCostMinorPerInvocation < 1))
        ) {
          throw new Error('AI_ADVISORY_POLICY_REFUSED');
        }
        const cutoff = Date.now() - 60_000;
        while (globalWindow.length && globalWindow[0] < cutoff)
          globalWindow.shift();
        if (globalWindow.length >= 10)
          throw new Error('AI_ADVISORY_RATE_LIMIT');
        globalWindow.push(Date.now());
        return getGateway().invoke(ctx, {
          model: MODEL,
          prompt,
          outputContract: WORKSPACE_ADVISORY_CONTRACT,
          timeoutMs: 8000,
          agentId: 'advisor',
        });
      });
    const result = await invoke(context, JSON.stringify({ candidates }));
    if (
      result.provider !== 'vercel-ai-gateway-workspace-advisory' ||
      result.model !== MODEL
    )
      throw new Error('AI_ADVISORY_PROVIDER_MISMATCH');
    const order = validatedOrder(result.output, scoped.length);
    console.info(
      JSON.stringify({
        component: 'workspace-advisory',
        event: 'ranking.completed',
        correlationId,
        model: MODEL,
        latencyMs: result.latencyMs,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      }),
    );
    return {
      source: 'live-model',
      status: 'ranked',
      model: MODEL,
      findings: order.map((i) => scoped[i]),
    };
  } catch {
    // No provider errors, prompts, secrets or record metadata are logged or returned.
    console.warn(
      JSON.stringify({
        component: 'workspace-advisory',
        event: 'ranking.unavailable',
        correlationId,
        code: 'AI_ADVISORY_UNAVAILABLE',
      }),
    );
    return {
      source: 'record-rules',
      status: 'unavailable',
      findings: fallback,
    };
  }
}
