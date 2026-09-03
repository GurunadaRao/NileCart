import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: true,
    env: {
      DATABASE_URL: 'postgres://bad:bad@localhost:1/none',
      NODE_ENV: 'test',
      INVENTORY_URL: '',
      PAYMENT_URL: '',
    },
  },
});
