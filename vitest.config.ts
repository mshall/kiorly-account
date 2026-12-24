import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { accountGuidesDir, guidesVitePlugin } from './apps/dev-idp/src/guides-source.ts';

export default defineConfig({
  plugins: [guidesVitePlugin(accountGuidesDir(fileURLToPath(new URL('.', import.meta.url))))],
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
    exclude: ['**/*.node.test.ts', '**/node_modules/**', '**/dist/**', '**/_wt/**'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
