import { describe, expect, it } from 'vitest';
import { pruneDrafts } from '../../src/lib/recovery-drafts';

describe('recovery retention', () => {
  it('expires old drafts and keeps only the ten newest', () => {
    const now = Date.now();
    const drafts = Array.from({ length: 15 }, (_, i) => ({
      id: `${i}`,
      path: null,
      content: 'diagram',
      updated: now - i,
    }));
    drafts.push({ id: 'expired', path: null, content: 'diagram', updated: now - 8 * 86400000 });
    const result = pruneDrafts(drafts, now);
    expect(result).toHaveLength(10);
    expect(result[0].id).toBe('0');
    expect(result.some((d) => d.id === 'expired')).toBe(false);
  });
});
