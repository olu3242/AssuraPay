import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getFlowRelayWorker } from '../apps/web/lib/flow-app';
import {
  getPersistenceRuntime,
  disposePersistenceRuntime,
} from '../apps/web/lib/persistence';
import {
  operationalCode,
  operationalCorrelation,
} from '../apps/web/lib/operational-telemetry';

/** A supervised process entry point for the existing leased worker, without a second engine. */
export async function runFlowRelay(signal: AbortSignal) {
  const runtime = await getPersistenceRuntime();
  let worker: Awaited<ReturnType<typeof getFlowRelayWorker>>;
  try {
    const readiness = await runtime.checkReadiness();
    if (!readiness.ready) throw new Error('FLOW_RELAY_SCHEMA_NOT_READY');
    worker = await getFlowRelayWorker();
    if (!worker) throw new Error('FLOW_RELAY_DURABLE_QUEUE_REQUIRED');
    let lastHeartbeat = 0;
    while (!signal.aborted) {
      try {
        const check = await runtime.checkReadiness();
        if (!check.ready) throw new Error('FLOW_RELAY_PERSISTENCE_UNAVAILABLE');
        await worker.runOnce();
        if (Date.now() - lastHeartbeat >= 60_000) {
          console.info(
            JSON.stringify({
              component: 'flow-relay',
              event: 'worker.heartbeat',
              checkedAt: new Date().toISOString(),
              correlationId: operationalCorrelation(),
            }),
          );
          lastHeartbeat = Date.now();
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            component: 'flow-relay',
            event: 'worker.pass-failed',
            code: operationalCode(error),
            correlationId: operationalCorrelation(),
          }),
        );
      }
      await delay(5_000, undefined, { signal }).catch((error) => {
        if (error?.name !== 'AbortError') throw error;
      });
    }
  } finally {
    worker?.stop();
    await disposePersistenceRuntime();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const controller = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => controller.abort());
  runFlowRelay(controller.signal).catch(async (error) => {
    console.error(
      JSON.stringify({
        component: 'flow-relay',
        event: 'worker.start-failed',
        code: operationalCode(error, 'FLOW_RELAY_START_FAILED'),
      }),
    );
    await disposePersistenceRuntime();
    process.exitCode = 1;
  });
}
