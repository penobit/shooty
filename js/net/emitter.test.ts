import { describe, expect, it, vi } from 'vitest';
import { Emitter } from './emitter.ts';

interface Events {
  score: (team: number, points: number) => void;
  reset: () => void;
}

describe('Emitter', () => {
  it('passes arguments to subscribers and supports unsubscribe', () => {
    const emitter = new Emitter<Events>();
    const listener = vi.fn();
    const unsubscribe = emitter.on('score', listener);

    emitter.emit('score', 1, 3);
    expect(listener).toHaveBeenCalledExactlyOnceWith(1, 3);

    unsubscribe();
    emitter.emit('score', 0, 2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('continues notifying subscribers when one throws', () => {
    const emitter = new Emitter<Events>();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const next = vi.fn();
    emitter.on('reset', () => {
      throw new Error('listener failure');
    });
    emitter.on('reset', next);

    try {
      expect(() => emitter.emit('reset')).not.toThrow();
      expect(next).toHaveBeenCalledOnce();
      expect(error).toHaveBeenCalledOnce();
    } finally {
      error.mockRestore();
    }
  });

  it('clears all subscriptions', () => {
    const emitter = new Emitter<Events>();
    const listener = vi.fn();
    emitter.on('score', listener);
    emitter.clear();

    emitter.emit('score', 1, 1);
    expect(listener).not.toHaveBeenCalled();
  });
});
