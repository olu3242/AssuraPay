import type { RequestContext } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';
import { trustStore } from './persistence';
import { configurations } from './configuration-app';
import { RECORD_TYPES } from './record-reads';
import { CONTEXTUAL_AGENTS } from './product-model';
type Row = {
  id: string;
  workspaceId: string;
  status?: string;
  dueDate?: string;
  title?: string;
  matched?: boolean;
};
export async function contextualAssistance(
  context: RequestContext,
  permissions: readonly string[],
) {
  requireActiveWorkspace(context);
  const policies = await configurations.effective(context, 'agent');
  const sources: Record<string, string[]> = {
    atlas: ['contracts'],
    blueprint: ['performance-blueprints'],
    dod: ['definition-of-done-packages'],
    evidence: ['execution-workspaces'],
    validation: ['completion-certificates'],
    risk: ['contracts'],
    settlement: ['funding-commitments', 'payment-instructions'],
    analytics: ['reconciliation-records'],
    advisor: ['financial-entitlements'],
    coordinator: ['milestones', 'release-requests'],
  };
  const findings = [];
  for (const agent of CONTEXTUAL_AGENTS) {
    const policy = policies.find((row) => row.payload.agentId === agent.id);
    if (policy?.payload.enabled === false) continue;
    for (const id of sources[agent.id]) {
      const type = RECORD_TYPES.find((row) => row.id === id);
      if (!type || !permissions.includes(type.permissionKey)) continue;
      const records = (await trustStore.list<Row>(type.collection)).filter(
        (row) => row.workspaceId === context.activeWorkspaceId,
      );
      for (const record of records) {
        const overdue =
          record.dueDate &&
          Date.parse(record.dueDate) < Date.now() &&
          !['COMPLETED', 'CLOSED', 'SETTLED', 'CERTIFIED'].includes(
            record.status ?? '',
          );
        const unresolved =
          record.matched === false ||
          [
            'FAILED',
            'REVERSED',
            'REQUESTED',
            'PENDING',
            'SUBMITTED',
            'DRAFT',
          ].includes(record.status ?? '');
        if (!overdue && !unresolved) continue;
        findings.push({
          agentId: agent.id,
          recordId: record.id,
          title: record.title ?? type.title,
          reason: overdue
            ? 'Review the recorded delivery deadline.'
            : record.matched === false
              ? 'Review the unmatched reconciliation.'
              : `Review the recorded ${record.status?.toLowerCase()} state.`,
          href: `/records/${type.id}/${record.id}`,
          basis:
            'Deterministic record finding; no model inference or protected action.',
        });
        if (findings.length >= 50) return findings;
      }
    }
  }
  return findings;
}
