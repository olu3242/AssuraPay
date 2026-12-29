import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('bounded collection validation', () => {
  it('rejects an oversized invalid array before accumulating errors for every element', () => {
    const result = z.array(z.number()).max(5).safeParse(Array(10_000).fill('invalid'));
    expect(result.success).toBe(false);
    if (result.success) throw new Error('OVERSIZED_COLLECTION_ACCEPTED');
    expect(result.error.issues).toHaveLength(1);
    expect(result.error.issues[0].code).toBe('too_big');
  });
});
