import { parseArgs } from 'node:util';

export function serverPort(args: string[], envPort?: string): number {
  const { values } = parseArgs({ args, options: { port: { type: 'string' } }, strict: true });
  const value = values.port ?? envPort ?? '5173';
  if (!/^\d+$/.test(value)) throw new Error('Port must be an integer between 1 and 65535');
  const port = Number(value);
  if (port < 1 || port > 65535) throw new Error('Port must be an integer between 1 and 65535');
  return port;
}
