import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEEP_AWAKE_MS, keepAwake } from '../src/store/keepAwake';

describe('keeping the database awake', () => {
  afterEach(() => vi.useRealTimers());

  it('reads the database four times a day, survives a failed read and stops when told', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let reads = 0;
    const store = {
      isInvited: async () => {
        reads++;
        if (reads === 2) throw new Error('fora do ar');
        return false;
      },
    };
    const stop = keepAwake(store);
    expect(reads).toBe(0);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(reads).toBe(4);
    expect(KEEP_AWAKE_MS * 4).toBe(24 * 60 * 60 * 1000);
    // The read that failed was only reported: the next ones went on.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('fora do ar');
    stop();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(reads).toBe(4);
    warn.mockRestore();
  });
});
