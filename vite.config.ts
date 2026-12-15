import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  if (mode === 'client') {
    return {
      plugins: [tailwindcss()],
      build: {
        outDir: './dist/assets',
        rolldownOptions: {
          input: ['./src/client/styles/main.css'],
          output: {
            assetFileNames: '[name].[ext]',
          },
        },
        emptyOutDir: false,
        copyPublicDir: false,
      },
    };
  }

  // The Worker is bundled into one self-contained file: installations run it
  // straight from the npm package, where hono and partyserver aren't installed.
  return {
    plugins: [tailwindcss()],
    ssr: {
      noExternal: true,
      target: 'webworker',
      // Pick the same package builds wrangler would (e.g. nanoid's browser
      // build, not its node:crypto one).
      resolve: {
        conditions: ['workerd', 'worker', 'browser', 'module', 'import'],
      },
    },
    build: {
      outDir: './dist',
      ssr: true,
      rolldownOptions: {
        input: './src/index.ts',
        external: ['cloudflare:workers'],
        output: {
          entryFileNames: 'index.js',
          format: 'esm',
        },
      },
      emptyOutDir: false,
      copyPublicDir: false,
    },
  };
});
