/** Keep credentials, SQL, paths and provider payloads out of operational logs. */
export function operationalCode(
  error: unknown,
  fallback = 'FLOW_RELAY_DRAIN_FAILED',
): string {
  const message = error instanceof Error ? error.message : '';
  return (
    /^(?:FLOW_|PERSISTENCE_|RUNTIME_|PROVIDER_|PAYSTACK_|NOTIFICATION_|CONFIGURATION_)[A-Z0-9_]{1,80}(?=:|$)/.exec(
      message,
    )?.[0] ?? fallback
  );
}

export function operationalCorrelation(value?: string | null): string {
  return value && /^[A-Za-z0-9_-]{1,80}$/.test(value)
    ? value
    : globalThis.crypto.randomUUID();
}

export type RelayTelemetry = {
  event: 'worker.pass' | 'worker.workspace-failed' | 'worker.claim-failed';
  code?: string;
  correlationId: string;
  durationMs?: number;
  claimed?: number;
  drained?: number;
  failed?: number;
  deadLettered?: number;
};

export function emitRelayTelemetry(record: RelayTelemetry): void {
  const output = JSON.stringify({
    component: 'flow-relay',
    observedAt: new Date().toISOString(),
    ...record,
  });
  if (record.code) console.error(output);
  else console.info(output);
}
