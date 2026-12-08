// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { getSoloPingFeed } from './ping-feed.ts';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it('keeps the newest five pings, fades them, and removes them after five seconds', () => {
  vi.useFakeTimers();
  const feed = document.createElement('game-ping-feed');
  document.body.append(feed);
  expect(getSoloPingFeed()).toBe(feed);
  for (let i = 0; i < 6; i++) getSoloPingFeed()?.show(`target ${i}`);
  expect(feed.childElementCount).toBe(5);
  expect(feed.firstElementChild?.textContent).toBe('You marked target 1');
  vi.advanceTimersByTime(4400);
  expect(feed.querySelectorAll('.fade')).toHaveLength(5);
  vi.advanceTimersByTime(600);
  expect(feed.childElementCount).toBe(0);
  getSoloPingFeed()?.show('again');
  getSoloPingFeed()?.clear();
  expect(feed.childElementCount).toBe(0);
  feed.remove();
  expect(getSoloPingFeed()).toBeNull();
});
