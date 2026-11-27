import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:3001', '/p': 'http://127.0.0.1:3001', '/v': 'http://127.0.0.1:3001', '/c': 'http://127.0.0.1:3001' } },
});
