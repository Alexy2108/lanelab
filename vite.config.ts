import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { run as buildData } from './scripts/build-data.ts'

const root = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }

/** En dev, régénère `src/generated` dès qu'un fichier de `data/` change. */
function lanelabData(): Plugin {
  const dataDir = resolve(root, 'data') + sep
  return {
    name: 'lanelab-data',
    apply: 'serve',
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const schedule = (file: string) => {
        if (!resolve(file).startsWith(dataDir)) return
        clearTimeout(timer)
        timer = setTimeout(() => {
          try {
            buildData({ root, prod: false, quiet: true })
          } catch (e) {
            server.config.logger.warn(`[lanelab-data] ${(e as Error).message}`)
          }
        }, 200)
      }
      server.watcher.add(dataDir)
      server.watcher.on('add', schedule).on('change', schedule).on('unlink', schedule)
    },
  }
}

// GitHub Pages sert l'app sous /lanelab/. LANELAB_BASE permet un autre chemin.
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages sert le site sous /lanelab/ ; `vite preview` doit servir le build au même endroit.
  base: process.env.LANELAB_BASE ?? (command === 'build' || isPreview ? '/lanelab/' : '/'),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    lanelabData(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // Les icônes du manifeste sont déjà dans `icons/*.png` ci-dessous : sans ceci, elles seraient
      // précachées deux fois.
      includeManifestIcons: false,
      manifest: {
        name: 'Lanelab',
        short_name: 'Lanelab',
        description: 'Tes fiches de matchups League of Legends, lisibles en 20 secondes.',
        lang: 'fr',
        display: 'standalone',
        background_color: '#0b0c0f',
        theme_color: '#0b0c0f',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tout le contenu est dans les chunks JS : on précache l'app, les polices, les icônes de l'app
        // et les icônes Riot (WebP seulement : un PNG oublié dans public/img ne part pas dans le cache).
        // `data/*.json` (pour un futur overlay) n'est pas utilisé par l'app, donc pas précaché.
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'icons/*.png', 'img/*/*.webp'],
        // Les icônes de sorts (865) ne partent pas dans le précache : elles sont gardées à la
        // première lecture (ci-dessous), et l'app montre la touche tant qu'une icône manque.
        globIgnores: ['data/**', 'img/spells/**'],
        runtimeCaching: [
          {
            urlPattern: /\/img\/spells\/[^/?]+\.webp(\?.*)?$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lanelab-spells',
              // L'adresse change avec la version Data Dragon : les anciennes icônes sortent d'elles-mêmes.
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // Dès la première visite, la page passe sous le contrôle du service worker :
        // tout ce qu'elle charge ensuite vient du cache, même si le réseau tombe.
        // Une mise à jour attend toujours le clic sur « Recharger » (pas de skipWaiting).
        clientsClaim: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'overlay/*.test.ts'],
    environment: 'node',
  },
}))
