import { withTrustScope } from '@assurapay/database';
import { trustStore, requireReadyPersistence } from './persistence';
import { MarketingService } from './marketing';
export async function withMarketing<T>(
  run: (service: MarketingService) => Promise<T> | T,
) {
  const tenantId = process.env.MARKETING_TENANT_ID ?? '',
    workspaceId = process.env.MARKETING_WORKSPACE_ID ?? '',
    secret = process.env.MARKETING_FORM_SECRET ?? '';
  const service = new MarketingService(trustStore, {
    tenantId,
    workspaceId,
    secret,
  });
  await requireReadyPersistence();
  const result = await withTrustScope(
    { tenantId, workspaceId, actorId: 'public-acquisition' },
    async () => await run(service),
  );
  try {
    const worker = await import('./flow-app');
    worker.ensureFlowRelayWorker();
  } catch {
    console.warn(
      JSON.stringify({
        component: 'marketing',
        event: 'worker-unavailable',
        code: 'WORKER_STARTUP_UNAVAILABLE',
      }),
    );
  }
  return result;
}
