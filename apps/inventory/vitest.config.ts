import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: true,
    // Force the in-memory fallback store (no real Postgres/Redis in unit tests).
    env: {
      DATABASE_URL: 'postgres://bad:bad@localhost:1/none',
      REDIS_URL: 'redis://localhost:1',
      NODE_ENV: 'test',
    },
  },
});
