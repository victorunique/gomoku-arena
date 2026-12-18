import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/property/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      include: ['src/domain/**/*.ts', 'src/engine/**/*.ts', 'src/app/**/*.ts', 'src/platform/**/*.ts', 'src/worker/protocol.ts'],
      exclude: ['src/cli/**/*.ts', 'src/main.ts', 'src/worker/engine.worker.ts'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 75,
        statements: 90,
      },
    },
  },
});
