import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    host: true, // Разрешает доступ извне (для туннеля)
    port: 5173,
    strictPort: true,
    proxy: {
      // Все запросы, начинающиеся с /api, будут перенаправлены на бэкенд
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        // Если ваш бэкенд НЕ имеет префикса /api, раскомментируйте строку ниже:
        // rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    cssMinify: 'esbuild',
  },
})