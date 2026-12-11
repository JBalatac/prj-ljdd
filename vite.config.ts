import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Le site est servi sur https://jbalatac.github.io/prj-ljdd/
export default defineConfig({
  base: '/prj-ljdd/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Le jeu du dictionnaire',
        short_name: 'Le jeu du dictionnaire',
        description: 'Dupez vos amis avec de fausses définitions… ou dénichez la vraie.',
        lang: 'fr',
        start_url: '/prj-ljdd/',
        scope: '/prj-ljdd/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f5f7fc',
        theme_color: '#1c2c7a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
})
