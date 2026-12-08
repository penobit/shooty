import { defineConfig } from 'vite';
import { lanPlugin } from './server/lan-server.ts';

export default defineConfig({
  plugins: [lanPlugin()],
  server: {
    host: true,
  },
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
