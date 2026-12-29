import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  runtime: vi.fn(),
  dispose: vi.fn(),
  worker: vi.fn(),
}));
vi.mock('../apps/web/lib/persistence', () => ({
  getPersistenceRuntime: mocks.runtime,
  disposePersistenceRuntime: mocks.dispose,
}));
vi.mock('../apps/web/lib/flow-app', () => ({
  getFlowRelayWorker: mocks.worker,
}));
import { runFlowRelay } from './run-flow-relay';
beforeEach(() => vi.clearAllMocks());
describe('supervised canonical worker entry point', () => {
  it('refuses an incompatible schema without obtaining a worker or touching governed records', async () => {
    mocks.runtime.mockResolvedValue({
      checkReadiness: async () => ({ ready: false }),
    });
    await expect(runFlowRelay(new AbortController().signal)).rejects.toThrow(
      'FLOW_RELAY_SCHEMA_NOT_READY',
    );
    expect(mocks.worker).not.toHaveBeenCalled();
  });
  it('waits for an active pass to finish before closing persistence on shutdown', async () => {
    const controller = new AbortController(),
      order: string[] = [];
    mocks.runtime.mockResolvedValue({
      checkReadiness: async () => ({ ready: true }),
    });
    mocks.worker.mockResolvedValue({
      runOnce: async () => {
        order.push('drain');
        controller.abort();
        await Promise.resolve();
        order.push('complete');
      },
      stop: () => order.push('stop'),
    });
    mocks.dispose.mockImplementation(async () => {
      order.push('dispose');
    });
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      await runFlowRelay(controller.signal);
    } finally {
      log.mockRestore();
    }
    expect(order).toEqual(['drain', 'complete', 'stop', 'dispose']);
  });
  it('logs a sanitized outage while preserving the existing worker and graceful shutdown', async () => {
    const controller = new AbortController();
    mocks.runtime.mockResolvedValue({
      checkReadiness: async () => ({ ready: true }),
    });
    const stop = vi.fn();
    mocks.worker.mockResolvedValue({
      runOnce: async () => {
        controller.abort();
        throw new Error('private connection and provider payload');
      },
      stop,
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await runFlowRelay(controller.signal);
      expect(JSON.stringify(log.mock.calls)).toContain(
        'FLOW_RELAY_DRAIN_FAILED',
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        'private connection',
      );
      expect(stop).toHaveBeenCalledOnce();
      expect(mocks.dispose).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
    }
  });
});
