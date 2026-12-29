import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@assurapay/runtime', () => ({ createPersistenceRuntime: mocks.create, requirePersistenceReady: vi.fn() }));
import { getPersistenceRuntime, disposePersistenceRuntime } from './persistence';
afterEach(async () => { await disposePersistenceRuntime(); vi.clearAllMocks(); });
describe('persistence initialization outage recovery', () => {
  it('shares a failed initialization and retries the validated runtime on a later request', async () => {
    let fail!: (error: Error) => void;
    mocks.create.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
    const first = getPersistenceRuntime(), concurrent = getPersistenceRuntime();
    expect(first).toBe(concurrent);
    fail(new Error('PERSISTENCE_CONNECTION_UNAVAILABLE'));
    await expect(first).rejects.toThrow('PERSISTENCE_CONNECTION_UNAVAILABLE');
    const runtime = { dispose: vi.fn() };
    mocks.create.mockResolvedValueOnce(runtime);
    expect(await getPersistenceRuntime()).toBe(runtime);
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });
  it('retains one healthy runtime until explicit shutdown', async () => {
    const runtime = { dispose: vi.fn() };
    mocks.create.mockResolvedValueOnce(runtime);
    expect(await getPersistenceRuntime()).toBe(runtime);
    expect(await getPersistenceRuntime()).toBe(runtime);
    expect(mocks.create).toHaveBeenCalledOnce();
    await disposePersistenceRuntime();
    expect(runtime.dispose).toHaveBeenCalledOnce();
  });
});
