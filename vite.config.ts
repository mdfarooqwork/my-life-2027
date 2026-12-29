import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/', name: 'My Life 2027', short_name: 'My Life', description: 'Personal life planner and private journal',
        start_url: '/planner', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#43163a',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Planner', url: '/planner', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Journal', url: '/journal', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
      },
      // Only the app itself is cached here. Personal records live in IndexedDB, never in this cache.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/*latin-{wght,standard}*.woff2'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
