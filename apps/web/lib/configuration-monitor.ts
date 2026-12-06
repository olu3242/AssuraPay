import type { RequestContext } from '@assurapay/shared';
import { trustStore } from './persistence';
import { configurations } from './configuration-app';
import { configurationId, configuredFlow } from './product-configuration';
export async function monitorConfiguredDeadlines(context: RequestContext) {
  const versions = (await configurations.list(context)).filter(
    (row) => row.kind === 'workflow',
  );
  const flows = (
    await trustStore.list<{
      id: string;
      workspaceId: string;
      flowDefinitionId: string;
      state: string;
    }>('flowInstances')
  ).filter(
    (row) =>
      row.workspaceId === context.activeWorkspaceId &&
      !['COMPLETED', 'FAILED', 'CANCELLED'].includes(row.state),
  );
  const steps = (
    await trustStore.list<{
      id: string;
      workspaceId: string;
      flowInstanceId: string;
      state: string;
      createdAt: string;
    }>('flowStepInstances')
  ).filter(
    (row) =>
      row.workspaceId === context.activeWorkspaceId &&
      ['WAITING_EVENT', 'WAITING_HUMAN'].includes(row.state),
  );
  const alerts = await trustStore.list<{ id: string; workspaceId: string }>(
    'configurationAlerts',
  );
  const due: string[] = [];
  for (const flow of flows) {
    const version = versions.find(
      (row) => configuredFlow(row).id === flow.flowDefinitionId,
    );
    if (!version) continue;
    for (const step of steps.filter((row) => row.flowInstanceId === flow.id)) {
      const id = configurationId(`deadline:${step.id}`);
      if (
        alerts.some(
          (row) =>
            row.id === id && row.workspaceId === context.activeWorkspaceId,
        )
      )
        continue;
      const deadline =
        Date.parse(step.createdAt) +
        Number(version.payload.deadlineHours) * 3600_000;
      if (deadline > Date.now()) {
        due.push(new Date(deadline).toISOString());
        continue;
      }
      await trustStore.transaction(async (tx) => {
        await tx.append('configurationAlerts', {
          id,
          tenantId: context.tenantId,
          workspaceId: context.activeWorkspaceId,
          flowId: flow.id,
          stepId: step.id,
          role: version.payload.escalationRole,
          status: 'OPEN',
          createdAt: new Date().toISOString(),
        });
        await tx.audit({
          actorId: context.actorUserId,
          tenantId: context.tenantId,
          workspaceId: context.activeWorkspaceId,
          aggregateType: 'FlowInstance',
          aggregateId: flow.id,
          eventType: 'ConfiguredDeadlineExceeded',
          correlationId: context.correlationId,
          metadata: {
            stepId: step.id,
            escalationRole: version.payload.escalationRole,
          },
        });
      });
    }
  }
  return due.sort()[0];
}
