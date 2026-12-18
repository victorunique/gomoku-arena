/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  packageManager: 'npm',
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
  },
  mutate: [
    'src/domain/**/*.ts',
    'src/app/controls.ts',
    'src/app/commands.ts',
    'src/engine/rng.ts',
  ],
  reporters: ['progress', 'clear-text', 'json'],
  coverageAnalysis: 'perTest',
  thresholds: {
    high: 90,
    low: 85,
    break: 85,
  },
  timeoutMS: 15000,
  concurrency: 4,
};
