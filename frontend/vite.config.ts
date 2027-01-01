import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// La spec de file_handlers admite `icons`, pero vite-plugin-pwa aún no lo tipa
// y Chromium todavía no lo implementa (el icono efectivo lo fija el sistema operativo).
interface FileHandlerWithIcons {
  action: string;
  accept: Record<string, string[]>;
  icons?: Array<{ src: string; sizes: string; type?: string }>;
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'og-image.png'],
      manifest: {
        name: 'Coope Docs — Documentos colaborativos',
        short_name: 'Coope Docs',
        description: 'Crea y comparte documentos con plantillas listas, offline y colaboración en tiempo real.',
        lang: 'es',
        dir: 'ltr',
        theme_color: '#0f1722',
        background_color: '#0f1722',
        display: 'standalone',
        orientation: 'any',
        scope: '/',
        start_url: '/',
        categories: ['productivity', 'utilities'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Nuevo documento en blanco', short_name: 'Nuevo', url: '/?plantilla=free', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Mis documentos', short_name: 'Documentos', url: '/app/documentos', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Catálogo de plantillas', short_name: 'Plantillas', url: '/plantillas/', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'files',
                accept: [
                  'text/plain',
                  'text/markdown',
                  'text/html',
                  'application/pdf',
                  'application/msword',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  // Drive y varios file managers comparten .md/.txt/.pdf con MIME genérico.
                  'application/octet-stream',
                  '.txt',
                  '.md',
                  '.markdown',
                  '.html',
                  '.htm',
                  '.pdf',
                  '.doc',
                  '.docx',
                ],
              },
            ],
          },
        },
        // Desktop-only (Chrome/Edge en PC): Android ignora file_handlers en PWAs.
        // En Android la vía de entrada es share_target (hoja de Compartir; ver /share-target
        // y src/sw.ts). El "Abrir con" nativo requeriría un wrapper TWA/APK aparte.
        file_handlers: [
          {
            action: '/open-file',
            accept: {
              'text/plain': ['.txt', '.md', '.markdown'],
              'text/html': ['.html', '.htm'],
              'application/pdf': ['.pdf'],
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
            },
            // Preparado según la spec: Chromium aún no muestra estos iconos en
            // "Abrir con". En Windows el icono se corrige con scripts/fix-windows-file-icons.ps1.
            icons: [
              { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            ],
          },
        ] as FileHandlerWithIcons[],
        launch_handler: {
          client_mode: 'focus-existing',
        },
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './vitest.setup.ts',
    exclude: ['e2e/**', 'node_modules/**'],
  },
});
