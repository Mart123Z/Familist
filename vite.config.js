import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version + ' du ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })) },
  // Sur GitHub Pages, le site est dans un sous-dossier (/Familist/).
  base: process.env.BASE_PATH || '/',
  // Modules facultatifs de jsPDF (convertir du HTML ou du SVG) : inutiles ici, on ne les embarque pas.
  resolve: {
    alias: Object.fromEntries(['canvg', 'dompurify', 'html2canvas'].map((m) => [m, fileURLToPath(new URL('./src/lib/empty.js', import.meta.url))]))
  },
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Familist',
        short_name: 'Familist',
        description: 'Courses, tâches et menus partagés en famille',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#2457FF',
        theme_color: '#f7f6f2',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/\/__\//, /\/drive\.html/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'polices', expiration: { maxEntries: 20 } }
          }
        ]
      }
    })
  ]
});
