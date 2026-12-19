import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { readdir, readFile } from 'node:fs/promises';
import { lanUrls, startLanServer } from './server/lan-server.ts';
import { isTestFile } from './server/dev-file.ts';

const lanPort = Number(process.env.LAN_PORT ?? 0);
const multiplayerProxy = {
  '/lan': { target: 'http://127.0.0.1:0', ws: true },
  '/net': { target: 'http://127.0.0.1:0', ws: true },
};
const startProxiedLan = () => {
  const lan = startLanServer({ port: lanPort, announce: false });
  multiplayerProxy['/lan'].target = `http://127.0.0.1:${lan.port}`;
  multiplayerProxy['/net'].target = `http://127.0.0.1:${lan.port}`;
  return lan;
};
const lanPlugin = (): Plugin => ({
  name: 'tfps-lan',
  configureServer(server) {
    const lan = startProxiedLan();
    server.httpServer?.once('close', () => lan.stop(true));
    server.httpServer?.once('listening', () => {
      const address = server.httpServer?.address();
      if (address && typeof address !== 'string') {
        for (const url of lanUrls(address.port)) console.log(`  LAN multiplayer: ${url}`);
      }
    });
  },
  configurePreviewServer(server) {
    const lan = startProxiedLan();
    server.httpServer?.once('close', () => lan.stop(true));
    server.httpServer?.once('listening', () => {
      const address = server.httpServer?.address();
      if (address && typeof address !== 'string') {
        for (const url of lanUrls(address.port)) console.log(`  LAN multiplayer: ${url}`);
      }
    });
  },
});

const characterPortraits = (): Plugin => ({
  name: 'character-portraits',
  async generateBundle() {
    const directory = 'assets/menu/characters';
    for (const name of await readdir(directory)) {
      if (!name.endsWith('.svg')) continue;
      this.emitFile({
        type: 'asset',
        fileName: `${directory}/${name}`,
        source: await readFile(`${directory}/${name}`),
      });
    }
  },
});

// Only the stateless update coordinator has an HMR boundary. Dependencies can hold
// state or register listeners, so do not let their changes bubble into that boundary.
const safeGameHmr = (): Plugin => ({
  name: 'safe-game-hmr',
  handleHotUpdate({ file, server }) {
    const path = file.replaceAll('\\', '/');
    if (isTestFile(path)) return [];
    if (path.includes('/js/') && path.endsWith('.ts') && !path.endsWith('/js/systems/update.ts')) {
      server.ws.send({ type: 'full-reload' });
      return [];
    }
  },
});

export default defineConfig({
  plugins: [lanPlugin(), characterPortraits(), safeGameHmr()],
  server: {
    host: true,
    proxy: multiplayerProxy,
  },
  preview: { host: true, proxy: multiplayerProxy },
  build: {
    target: 'es2022',
    // Three.js is intentionally a large, cacheable vendor chunk (it is not lazy-loadable
    // because nearly every gameplay system imports it), so raise the warning threshold.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Keep rarely-changing code in its own long-lived chunks. The browser can cache
        // these across game updates, and they are preloaded in parallel with the entry.
        manualChunks(id) {
          if (id.includes('node_modules/three/examples/')) return 'three-addons';
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/peerjs')) return 'peerjs';
          if (id.includes('/js/maps/')) return 'maps';
          return undefined;
        },
      },
    },
  },
});
