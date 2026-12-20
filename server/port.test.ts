import { describe, expect, it } from 'vitest';
import { serverPort } from './port.ts';

describe('serverPort', () => {
  it('uses the flag before the environment and default', () => {
    expect(serverPort(['--port', '1234'], '4321')).toBe(1234);
    expect(serverPort(['--port=1234'])).toBe(1234);
    expect(serverPort([], '4321')).toBe(4321);
    expect(serverPort([])).toBe(5173);
  });

  it('rejects invalid ports and arguments', () => {
    for (const value of ['', '0', '65536', '-1', '1.5', 'abc']) {
      expect(() => serverPort(['--port', value])).toThrow();
    }
    expect(() => serverPort(['--port'])).toThrow();
    expect(() => serverPort(['--unknown'])).toThrow();
    expect(() => serverPort([], 'invalid')).toThrow();
  });
});
