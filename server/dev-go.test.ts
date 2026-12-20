import { expect, it } from 'vitest';
import { startGoServer } from './dev-go.ts';

it('starts the Go backend on an available port', async () => {
  const server = await startGoServer(0);
  try {
    expect(server.port).toBeGreaterThan(0);
    const response = await fetch(`http://127.0.0.1:${server.port}/lan/rooms`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  } finally {
    server.stop();
  }
}, 30000);
