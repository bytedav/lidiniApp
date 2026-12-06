import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import fs from 'fs';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  const buildId =
    command === 'build'
      ? process.env.BUILD_ID || process.env.K_REVISION || `b-${Date.now().toString(36)}`
      : 'dev';

  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'lidini-build-version',
        closeBundle() {
          if (command !== 'build') return;
          try {
            const distDir = path.resolve(import.meta.dirname, 'dist');
            if (fs.existsSync(distDir)) {
              fs.writeFileSync(
                path.join(distDir, 'version.json'),
                JSON.stringify({ buildId, builtAt: new Date().toISOString() }),
                'utf8'
              );
            }
          } catch {}
        },
      },
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-push.js',
        ],
        manifest: {
          id: '/',
          name: 'LIDINI - Tiendas Online',
          short_name: 'LIDINI',
          description:
            'Crea y gestiona tu catálogo online con pedidos directos a WhatsApp, reportes, métodos de pago, personalización y cupones.',
          theme_color: '#1e5144',
          background_color: '#eff5f2',
          display: 'standalone',
          start_url: '/dashboard/inicio',
          scope: '/',
          lang: 'es',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: false,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallback: null,
          importScripts: ['/sw-push.js'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/index.html',
            '**/version.json',
            '**/vendor-charts-*.js',
            '**/vendor-flow-*.js',
            '**/vendor-excel-*.js',
            '**/vendor-pdf-*.js',
          ],
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'lidini-pages',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24,
                },
              },
            },
            {
              urlPattern: /^\/assets\/.*\.(?:js|css|woff2?)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'lidini-lazy-assets',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('@supabase/')) {
              return 'vendor-supabase';
            }
            if (id.includes('@radix-ui/')) {
              return 'vendor-radix';
            }
            if (id.includes('@tanstack/')) {
              return 'vendor-tanstack';
            }
            if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) {
              return 'vendor-charts';
            }
            if (id.includes('@xyflow/') || id.includes('/elkjs/')) {
              return 'vendor-flow';
            }
            if (id.includes('/exceljs/')) {
              return 'vendor-excel';
            }
            if (id.includes('/jspdf/') || id.includes('/html2canvas/')) {
              return 'vendor-pdf';
            }
            if (id.includes('/motion/') || id.includes('/framer-motion/')) {
              return 'vendor-motion';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
