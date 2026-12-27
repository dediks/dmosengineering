import { defineConfig, logHandlers } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
  logger: logHandlers.compose(logHandlers.node(), {
    entrypoint: './src/lib/logging/astro-destination.ts',
    config: { level: 'warn' },
  }),
  devToolbar: {
    enabled: false,
  },
  build: {
    inlineStylesheets: 'never',
  },
  server: {
    host: '127.0.0.1',
    port: 4321,
  },
  security: {
    checkOrigin: true,
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      assetsInlineLimit: 0,
    },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              // Isolate heavy Three.js runtime layers into immutable vendor chunks so
              // scene tweaks only invalidate ~13 kB of app code and every chunk stays
              // comfortably below Vite's 500 kB guardrail.
              codeSplitting: {
                groups: [
                  {
                    name: 'three-core',
                    test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js/,
                    priority: 30,
                  },
                  {
                    name: 'three-webgl',
                    test: /node_modules[\\/]three[\\/]build[\\/]three\.module\.js/,
                    priority: 20,
                  },
                  {
                    name: 'three-addons',
                    test: /node_modules[\\/]three[\\/]examples[\\/]jsm[\\/]/,
                    priority: 10,
                  },
                ],
              },
            },
          },
        },
      },
    },
    server: {
      host: '127.0.0.1',
    },
    preview: {
      host: '127.0.0.1',
    },
  },
});
