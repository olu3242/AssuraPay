import type { FlowRelayWorker } from './flow-relay-worker';

/** A timer on this replica is not evidence that a serverless scheduler is running. */
export function relayObservation(
  worker: Pick<FlowRelayWorker, 'started'> | undefined,
  env: Record<string, string | undefined>,
) {
  return {
    worker:
      env.ASSURAPAY_FLOW_RELAY_DISABLED === 'true'
        ? 'DISABLED'
        : worker?.started
          ? 'SCHEDULED_IN_THIS_PROCESS'
          : 'NOT_SCHEDULED_IN_THIS_PROCESS',
    executionModel: env.VERCEL_ENV ? 'REQUEST_LIFETIME' : 'PROCESS_TIMER',
    continuousScheduling: env.VERCEL_ENV
      ? 'EXTERNAL_WORKER_REQUIRED'
      : 'SUPERVISION_REQUIRED',
  };
}
