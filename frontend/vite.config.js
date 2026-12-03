import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development, requests to /api are proxied to the backend service.
// Change BACKEND_URL (or set it in your shell) once the backend is running.
// 127.0.0.1 (not localhost): Node may resolve localhost to IPv6 ::1, but the
// backend listens on IPv4 127.0.0.1 only.
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: BACKEND_URL, changeOrigin: true },
    },
  },
});
