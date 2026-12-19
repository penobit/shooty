// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { showToast } from './toast.ts';

afterEach(() => {
  document.querySelector('game-toast')?.remove();
  vi.useRealTimers();
});

it('shows a temporary notice and resets its timer for a new message', () => {
  vi.useFakeTimers();
  showToast('Please ready up');
  const notice = document.querySelector('game-toast');
  expect(notice?.textContent).toBe('Please ready up');
  expect(notice?.getAttribute('role')).toBe('status');
  vi.advanceTimersByTime(3000);
  showToast('Waiting for players');
  vi.advanceTimersByTime(1000);
  expect(notice?.textContent).toBe('Waiting for players');
  vi.advanceTimersByTime(3000);
  expect(document.querySelector('game-toast')).toBeNull();
});
