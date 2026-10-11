import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    server: {
      // The browser only ever talks to its own origin; Vite forwards /api to the backend.
      proxy: {
        '/api': env.VITE_API_PROXY_TARGET || 'http://localhost:3000',
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test-setup.ts',
      include: ['src/**/*.test.{ts,tsx}'],
      // Stylesheets load as empty strings in tests, except the tokens that lib/theme.test.tsx reads.
      css: { include: [/themes\.css/] },
    },
  }
})
