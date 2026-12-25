import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the same build works on any web address and in Electron.
  base: './',
  plugins: [react()],
  // content/ is shared with the server, so it sits outside this folder.
  server: { port: 5173, strictPort: true, fs: { allow: ['.', '../content'] } },
  // Phaser alone is over Vite's default 500 kB warning.
  build: { chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
