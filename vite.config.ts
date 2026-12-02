import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Actions sets VITE_BASE_PATH to /<repository>/.
// Local development and custom hosts use '/'.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_PATH || '/',
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    manifest: true,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'motion-vendor': ['framer-motion'],
          'icons-vendor': ['lucide-react'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    css: true,
    restoreMocks: true,
  },
});
