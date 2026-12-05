// Printable sheet: how long text steps down in size.
import { describe, expect, it } from 'vitest';
import { sizeStep, TRAIT_STEPS } from '../features/print/layout';

describe('text sizes', () => {
  it('steps a personality trait down a size past each length threshold', () => {
    expect(sizeStep('short', TRAIT_STEPS)).toBe(0);
    expect(sizeStep('x'.repeat(300), TRAIT_STEPS)).toBe(1);
    expect(sizeStep('x'.repeat(500), TRAIT_STEPS)).toBe(2);
    expect(sizeStep('', TRAIT_STEPS)).toBe(0);
  });
});
