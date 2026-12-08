import { expect, it, vi } from 'vitest';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('./hud.ts', () => {
  loaded.push('hud');
  return {};
});
vi.mock('./ping-feed.ts', () => {
  loaded.push('ping-feed');
  return {};
});
vi.mock('./scope.ts', () => {
  loaded.push('scope');
  return {};
});
vi.mock('./menu.ts', () => {
  loaded.push('menu');
  return {};
});
vi.mock('./fps-counter.ts', () => {
  loaded.push('fps-counter');
  return {};
});
vi.mock('../armor-bar.ts', () => {
  loaded.push('armor-bar');
  return {};
});
vi.mock('../minimap.ts', () => {
  loaded.push('minimap');
  return {};
});

it('registers every HUD component through the component entry point', async () => {
  await import('./index.ts');
  expect(loaded).toEqual(
    expect.arrayContaining([
      'hud',
      'ping-feed',
      'scope',
      'menu',
      'fps-counter',
      'armor-bar',
      'minimap',
    ]),
  );
});
