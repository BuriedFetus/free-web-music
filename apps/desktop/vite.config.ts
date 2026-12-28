import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The page inside the application's window. app/main.mjs serves dist/ as app://studio/.
export default defineConfig({
  plugins: [react()],
  base: './',
  optimizeDeps: { exclude: ['@fwm/engine'] },
  // Keep the audio worklet a real file (as in the harness).
  build: { chunkSizeWarningLimit: 4000, assetsInlineLimit: (file: string) => (file.endsWith('worklet.js') ? false : undefined) },
});
