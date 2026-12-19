import { describe, expect, it, vi } from 'vitest';
import { createUpdateHandler } from './hot-update.ts';

describe('hot update handler', () => {
  it('switches the running loop to the replacement without calling the previous update', () => {
    const original = vi.fn();
    const replacement = vi.fn();
    const handler = createUpdateHandler(original);

    handler.run(0.01);
    handler.replace(replacement);
    handler.run(0.02);

    expect(original).toHaveBeenCalledOnce();
    expect(original).toHaveBeenCalledWith(0.01);
    expect(replacement).toHaveBeenCalledOnce();
    expect(replacement).toHaveBeenCalledWith(0.02);
  });
});
