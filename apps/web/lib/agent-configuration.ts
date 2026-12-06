import type { AgentContextPolicy } from '@assurapay/agent-runtime';
import { configurations } from './configuration-app';
export const workspaceAgentPolicy: AgentContextPolicy = async (
  context,
  agentId,
) => {
  const key = (agentId ?? 'atlas')
    .replace(/agent$/i, '')
    .replaceAll('_', '')
    .toLowerCase();
  const policy = (await configurations.effective(context, 'agent')).find(
    (row) => String(row.payload.agentId).toLowerCase() === key,
  );
  if (!policy) return {};
  return {
    enabled: policy.payload.enabled === true,
    maxRequestsPerMinute: Number(policy.payload.maxRequestsPerMinute),
    maxCostMinorPerInvocation: Number(policy.payload.maxCostMinor),
  };
};
