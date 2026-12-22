import { defineConfig } from 'vite'

const page = (name: string) => new URL(`./${name}`, import.meta.url).pathname

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
      '/audio': { target: 'http://127.0.0.1:8080' },
      '/music': { target: 'http://127.0.0.1:8080' },
      '/avatar-assets': { target: 'http://127.0.0.1:8080' },
      '/vrma-assets': { target: 'http://127.0.0.1:8080' },
      '/inject': { target: 'http://127.0.0.1:8080' },
      '/health': { target: 'http://127.0.0.1:8080' },
      '/api': { target: 'http://127.0.0.1:8080' },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: page('index.html'),
        admin: page('admin.html'),
      },
    },
  },
})