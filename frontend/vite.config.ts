import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    // The API that runs in the browser lives in ../core and is tested from here.
    include: ['src/**/*.test.{ts,tsx}', '../core/src/**/*.test.ts'],
    // Stylesheets load as empty strings in tests, except the tokens that lib/theme.test.tsx reads.
    css: { include: [/themes\.css/] },
  },
})
