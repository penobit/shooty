// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
});

it('skips definition when the components are already registered', async () => {
  const existing = class extends HTMLElement {};
  vi.spyOn(customElements, 'get').mockReturnValue(existing as CustomElementConstructor);
  const define = vi.spyOn(customElements, 'define');

  // Query suffixes create fresh module instances without clearing the global module cache.
  // @ts-expect-error - side-effect-only custom element modules have no exports
  await import('./fps-counter.ts?already-registered');
  // @ts-expect-error - side-effect-only custom element modules have no exports
  await import('./hud.ts?already-registered');
  // @ts-expect-error - side-effect-only custom element modules have no exports
  await import('./scope.ts?already-registered');
  // @ts-expect-error - side-effect-only custom element modules have no exports
  await import('./menu.ts?already-registered');
  // @ts-expect-error - query suffix bypasses the shared module cache
  await import('./ping-feed.ts?already-registered');

  expect(define).not.toHaveBeenCalled();
});
