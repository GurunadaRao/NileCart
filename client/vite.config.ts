import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/v1/cart': 'http://localhost:3003',
      '/api/v1/inventory': 'http://localhost:3004',
      '/api/v1/catalog': 'http://localhost:3002',
      '/api/v1/orders': 'http://localhost:3005',
      '/api': 'http://localhost:3001',
      '/health': 'http://localhost:3001',
      '/.well-known': 'http://localhost:3001',
    },
  },
})
