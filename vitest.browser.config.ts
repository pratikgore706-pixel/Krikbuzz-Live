import { defineConfig } from 'vitest/config';
/** Real browser tests. They need a build first: `npm run build && npm run test:browser`. */
export default defineConfig({ test: { include: ['tests/browser/**/*.browser.ts'], testTimeout: 90_000, hookTimeout: 60_000, fileParallelism: false, expect: { poll: { timeout: 15_000 } } } });
