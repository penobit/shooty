import { expect, it, vi } from 'vitest';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('./hud', () => {
  loaded.push('hud');
  return {};
});
vi.mock('./ping-feed', () => {
  loaded.push('ping-feed');
  return {};
});
vi.mock('./scope', () => {
  loaded.push('scope');
  return {};
});
vi.mock('./menu', () => {
  loaded.push('menu');
  return {};
});
vi.mock('./fps-counter', () => {
  loaded.push('fps-counter');
  return {};
});
vi.mock('../armor-bar', () => {
  loaded.push('armor-bar');
  return {};
});
vi.mock('../minimap', () => {
  loaded.push('minimap');
  return {};
});

it('registers every HUD component through the component entry point', async () => {
  await import('./index');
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
