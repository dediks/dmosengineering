/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // In-memory PostgreSQL (PGlite) migrations + Argon2id can exceed 5s on busy CI/VPS hosts.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
