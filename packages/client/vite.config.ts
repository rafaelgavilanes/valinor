import { defineConfig } from 'vite';

// In development the game server runs on :8080 and Vite proxies the two things the client needs from it.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/ws': { target: 'ws://localhost:8080', ws: true },
      '/config.json': 'http://localhost:8080',
    },
  },
  build: { target: 'es2022', sourcemap: true },
});
