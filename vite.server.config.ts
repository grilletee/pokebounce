import { defineConfig } from 'vite';
import { rulesVersion } from './tools/rules-version.ts';

/**
 * The server bundle (sprint 6A, ADR-061 §2): `src/server/edge.ts` and everything it imports (the
 * domain, the data, the meta, online) in ONE file for the Supabase Edge Function. Not committed:
 * `pnpm build:server` makes it before `supabase functions deploy` (the guide and the CI do it).
 */
export default defineConfig({
  define: { __RULES_VERSION__: JSON.stringify(rulesVersion()) },
  build: {
    outDir: 'supabase/functions/api/build',
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    sourcemap: false,
    lib: {
      entry: 'src/server/edge.ts',
      formats: ['es'],
      fileName: () => 'server.js',
    },
  },
});
