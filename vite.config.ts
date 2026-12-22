import { defineConfig } from 'vitest/config';
import { rulesVersion } from './tools/rules-version.ts';

export default defineConfig({
  base: './',
  // Sprint 6A (ADR-061 §4): the rules version the game sends with every run; the server bundle
  // (vite.server.config.ts) gets the same one from the same sources.
  define: { __RULES_VERSION__: JSON.stringify(rulesVersion()) },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
