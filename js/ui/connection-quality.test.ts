// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { ConnectionQualityElement } from './connection-quality.ts';

afterEach(() => document.body.replaceChildren());

it('rounds the box and colors only the ping number at the specified thresholds', () => {
  const element = document.createElement('connection-quality') as ConnectionQualityElement;
  document.body.append(element);
  expect(element.style.borderRadius).toBe('6px');
  for (const [ping, color] of [
    [80, ''],
    [81, 'rgb(255, 211, 107)'],
    [100, 'rgb(255, 211, 107)'],
    [101, 'rgb(255, 75, 75)'],
  ] as const) {
    element.setMetrics(ping);
    expect(element.querySelector('span')?.style.color).toBe(color);
    expect(element.textContent).toBe(`PING ${ping} ms`);
  }
});

it('hides unavailable or zero packet loss and displays measured positive loss', () => {
  const element = document.createElement('connection-quality') as ConnectionQualityElement;
  element.setMetrics(null);
  expect(element.textContent).toBe('PING —');
  element.setMetrics(12, 0);
  expect(element.textContent).toBe('PING 12 ms');
  element.setMetrics(12, 2.5);
  expect(element.textContent).toBe('PING 12 ms · PACKET LOSS 2.5%');
});
