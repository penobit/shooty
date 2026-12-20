import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const probeModule = (text: string): string => `package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
)

func main() {
	port := flag.Int("port", 0, "")
	flag.Parse()
	listener, err := net.Listen("tcp", fmt.Sprintf(":%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("SHOOTY_DEV_PORT=%d\\n", listener.Addr().(*net.TCPAddr).Port)
	log.Fatal(http.Serve(listener, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, ${JSON.stringify(text)})
	})))
}
`;

async function body(port: number): Promise<string | undefined> {
  try {
    return await (await fetch(`http://127.0.0.1:${port}/`)).text();
  } catch {
    return undefined;
  }
}

async function waitForBody(port: number, expected: string): Promise<void> {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if ((await body(port)) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`server never served ${expected}`);
}

it('restarts the Go backend on the same port when its source changes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shooty-watch-'));
  const main = join(root, 'main.go');
  try {
    await writeFile(join(root, 'go.mod'), 'module devwatch\n\ngo 1.22\n');
    await writeFile(main, probeModule('one'));
    const server = await startGoServer(0, root);
    try {
      expect(await body(server.port)).toBe('one');
      await writeFile(main, probeModule('two'));
      await waitForBody(server.port, 'two');
      await writeFile(main, 'package main\n\nfunc main() {\n');
      await new Promise((resolve) => setTimeout(resolve, 2000));
      expect(await body(server.port)).toBe('two');
      await writeFile(main, probeModule('three'));
      await waitForBody(server.port, 'three');
    } finally {
      server.stop();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 90000);
