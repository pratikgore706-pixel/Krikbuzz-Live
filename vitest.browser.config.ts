import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/browser/**/*.browser.ts'], testTimeout: 90_000, hookTimeout: 60_000, fileParallelism: false, expect: { poll: { timeout: 15_000 } } } });
