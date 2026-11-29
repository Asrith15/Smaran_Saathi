import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'SERVER_')
  const proxy = {
    '/api': {
      target: `http://127.0.0.1:${env.SERVER_PORT || '3001'}`,
      configure(proxy: import('vite').ProxyServer) {
        proxy.on('error', (_error, _req, res) => {
          if ('writeHead' in res && !res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: { message: 'Local API is unavailable.' } }))
          }
        })
      },
    },
  }
  return {
    plugins: [tailwindcss()],
    css: { postcss: {} },
    server: { proxy },
    preview: { proxy },
  }
})
