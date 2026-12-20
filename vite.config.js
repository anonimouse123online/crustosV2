import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, rootDir, 'VITE_');
  const backendApiUrl = env.VITE_API_BASE_URL || 'http://localhost:5001/api';

  return {
    plugins: [
      react(),
      {
        name: 'crustos-startup-api-url',
        configureServer(server) {
          server.httpServer?.once('listening', () => {
            console.info(`Crustos backend API: ${backendApiUrl}`);
          });
        },
      },
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  };
});
