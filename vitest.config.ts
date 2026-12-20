import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'js/**/*.test.ts',
      'tests/**/*.test.ts',
      'server/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    isolate: true, // module state (downed flag, hold actions, scene mocks) must not leak across files
    coverage: {
      include: ['js/**/*.ts', 'server/**/*.ts', 'vite.config.ts'],
      exclude: ['**/*.test.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});
