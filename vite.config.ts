import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  root: './stock-control-complete',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // O app instalado responde as navegações com o index.html guardado. As funções do
        // Netlify (ex.: a volta do Mercado Pago em /.netlify/functions/conecta-mp-retorno)
        // precisam ir sempre ao servidor, senão aparece "Página não encontrada".
        navigateFallbackDenylist: [/^\/\.netlify\//, /^\/api\//],
      },
      includeAssets: ['favicon.ico', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'Broo Stock',
        short_name: 'BrooStock',
        description: 'Gestão inteligente de inventário',
        theme_color: '#3B82F6',
        background_color: '#FFFFFF',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './stock-control-complete/src'),
    },
  },
  server: {
    port: 3000,
    host: true,
  },
  build: {
    outDir: '../dist',
    sourcemap: false,
    minify: 'terser',
    emptyOutDir: true,
  },
})
