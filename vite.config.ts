import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative URLs: the build works from any folder (GitHub Pages project sites included).
  base: './',
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      // Same name as before, so binders already installed to a home screen keep finding it.
      manifestFilename: 'manifest.json',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/**/*.{svg,png}', 'monster-art/*-face.webp'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: "Hero's Codex — D&D 5e",
        short_name: 'Codex',
        description: 'Your D&D 5th Edition heroes, their sheets, spells and battles, in one book.',
        start_url: './index.html',
        scope: './',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#14100b',
        theme_color: '#14100b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // The DM's monsters are fetched on their own, the first time they are opened.
            { name: 'game-data', test: /[/]src[/]data[/](?!monsters)/ },
            { name: 'vendor', test: /node_modules[/](react|react-dom|scheduler|mobx|mobx-react-lite)[/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
